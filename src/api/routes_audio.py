"""Local workbench endpoints for speech playback, voice previews, and cache management."""

from __future__ import annotations

import logging
from collections.abc import AsyncGenerator, Iterator
from pathlib import Path
from stat import S_ISREG

from anyio import CancelScope
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse, Response, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from starlette.types import Send

from ..grounding.persona_registry import PersonaRegistry
from ..grounding.tts_minimax import (
    SynthesisError,
    cache_file,
    stream_mp3,
    synthesis_payload,
    synthesis_url,
)
from ..harness.providers.registry import HarnessSettings

logger = logging.getLogger(__name__)


class TtsRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=9999)
    emotion: str = "neutral"
    persona_id: str = "zhipu_xiaoz"
    voice_id: str | None = None


class _AudioStreamResponse(StreamingResponse):
    def __init__(self, first: bytes, stream: AsyncGenerator[bytes, None]) -> None:
        async def body() -> AsyncGenerator[bytes, None]:
            yield first
            async for chunk in stream:
                yield chunk

        super().__init__(body(), media_type="audio/mpeg")
        self.audio_stream = stream

    async def stream_response(self, send: Send) -> None:
        try:
            await super().stream_response(send)
        except SynthesisError as error:
            # Headers are committed. Do not send a final body: Uvicorn closes the truncated response.
            logger.warning("MiniMax audio stream interrupted: %s", error)
        finally:
            with CancelScope(shield=True):
                await self.audio_stream.aclose()


def create_audio_router(
    settings: HarnessSettings, data_dir: Path, personas: PersonaRegistry | None = None,
) -> APIRouter:
    router = APIRouter(prefix="/api/audio", tags=["audio"])
    cache_dir = data_dir / "tts_cache"

    def cached_mp3s() -> Iterator[tuple[Path, int]]:
        if cache_dir.is_symlink() or cache_dir.is_junction() or not cache_dir.is_dir():
            return
        for path in cache_dir.iterdir():
            if path.suffix != ".mp3":
                continue
            try:
                metadata = path.stat(follow_symlinks=False)
            except FileNotFoundError:
                continue
            if S_ISREG(metadata.st_mode):
                yield path, metadata.st_size

    @router.get("/cache-stats")
    async def cache_stats() -> dict[str, int]:
        sizes = [size for _, size in cached_mp3s()]
        return {"files": len(sizes), "total_bytes": sum(sizes)}

    @router.delete("/cache")
    async def clear_cache() -> dict[str, int]:
        deleted_files = freed_bytes = 0
        for path, size in cached_mp3s():
            try:
                path.unlink()
            except FileNotFoundError:
                continue
            deleted_files += 1
            freed_bytes += size
        return {"deleted_files": deleted_files, "freed_bytes": freed_bytes}

    async def audio_response(request: TtsRequest) -> Response:
        api_key = settings.minimax_api_key.get_secret_value().strip()
        voice_id = (
            request.voice_id
            or settings.minimax_persona_voice_ids.get(request.persona_id, "").strip()
            or (record.voice.minimax_voice_id if personas and (record := personas.get(request.persona_id)) else "")
            or settings.minimax_voice_id.strip()
        )
        if voice_id:
            payload = synthesis_payload(settings.minimax_tts_model, voice_id, request.emotion, request.text)
            path = cache_file(data_dir, payload)
            if path.is_file():
                return FileResponse(path, media_type="audio/mpeg")
        if not api_key:
            raise HTTPException(503, "尚未配置 MiniMax API Key，请在设置 → 语音与音效中填写。")
        if not voice_id:
            raise HTTPException(503, "尚未填写 MiniMax 音色 ID，请在设置 → 语音与音效中选择音色。")
        try:
            url = synthesis_url(settings.minimax_base_url, settings.minimax_group_id)
            stream = stream_mp3(url, api_key, payload, path)
            # Wait for the first bytes before committing the HTTP status; upstream auth errors stay visible.
            first = await anext(stream)
        except SynthesisError as error:
            raise HTTPException(502, str(error)) from None

        return _AudioStreamResponse(first, stream)

    @router.post("/tts")
    async def tts(request: TtsRequest) -> Response:
        return await audio_response(request)

    @router.post("/test")
    async def test_voice(request: TtsRequest | None = None) -> Response:
        return await audio_response(request or TtsRequest(text="你好，我是小Z。我们从一个小例子开始吧。"))

    return router
