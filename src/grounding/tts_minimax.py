"""MiniMax T2A v2 MP3 streaming and the local synthesis cache."""

from __future__ import annotations

import hashlib
import json
from collections.abc import AsyncGenerator
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any

import httpx

MINIMAX_ENDPOINTS = frozenset({
    "https://api.minimaxi.com",
    "https://api.minimax.cn",
    "https://api.minimax.io",
})

_NEUTRAL = ("calm", 0.96, -1)
_POINTING = ("calm", 1.0, 0)
_THINKING = ("calm", 0.92, 0)
_HAPPY = ("happy", 1.0, 0)
_SIGH = ("sad", 0.90, -1)
_EMOTIONS = {
    "neutral": _NEUTRAL,
    "pointing": _POINTING,
    "point_board": _POINTING,
    "thinking": _THINKING,
    "curious": _THINKING,
    "happy": _HAPPY,
    "encouraging": _HAPPY,
    "sigh": _SIGH,
    "empathetic": _SIGH,
}

class SynthesisError(RuntimeError):
    """A synthesis failure with a message safe to return to the workbench."""


def synthesis_url(base_url: str, group_id: str) -> httpx.URL:
    base_url = base_url.strip().rstrip("/")
    if base_url not in MINIMAX_ENDPOINTS:
        raise SynthesisError("请选择 MiniMax 官方语音节点。")
    url = httpx.URL(f"{base_url}/v1/t2a_v2")
    return url.copy_merge_params({"GroupId": group_id}) if group_id else url


def synthesis_payload(model: str, voice_id: str, emotion: str, text: str) -> dict[str, Any]:
    voice_emotion, speed, pitch = _EMOTIONS.get(emotion, _NEUTRAL)
    return {
        "model": model,
        "text": text,
        "stream": True,
        "stream_options": {"exclude_aggregated_audio": True},
        "voice_setting": {
            "voice_id": voice_id, "emotion": voice_emotion, "speed": speed, "pitch": pitch,
        },
        "audio_setting": {"format": "mp3"},
    }


def cache_file(data_dir: Path, payload: dict[str, Any]) -> Path:
    digest = hashlib.sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8"))
    return data_dir / "tts_cache" / f"{digest.hexdigest()}.mp3"


def _save_cache(path: Path, audio: bytearray) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as temp:
        temp_path = Path(temp.name)
        try:
            temp.write(audio)
            temp.close()
            temp_path.replace(path)
        finally:
            temp.close()
            temp_path.unlink(missing_ok=True)


def _decode_frame(raw: str, has_audio: bool) -> tuple[bytes, bool]:
    try:
        frame = json.loads(raw)
        code = (frame.get("base_resp") or {}).get("status_code", 0)
        if code == 1004:
            raise SynthesisError("MiniMax 鉴权失败，请核对 API Key、节点和 GroupId。")
        if code != 0:
            raise SynthesisError(f"MiniMax 未能合成语音（错误码 {int(code)}）。")
        data = frame.get("data") or {}
        finished = data.get("status") == 2
        # Some deployments still include the complete audio in their last frame.
        audio = b"" if finished and has_audio else bytes.fromhex(data.get("audio") or "")
        return audio, finished
    except (ValueError, TypeError, AttributeError) as error:
        raise SynthesisError("MiniMax 返回了无效的语音数据。") from error


async def stream_mp3(url: httpx.URL, api_key: str, payload: dict[str, Any], path: Path) -> AsyncGenerator[bytes, None]:
    audio = bytearray()
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            async with client.stream(
                "POST", url, json=payload, headers={"Authorization": f"Bearer {api_key}"},
            ) as response:
                response.raise_for_status()
                async for line in response.aiter_lines():
                    line = line.strip()
                    if line.startswith("data:"):
                        line = line.removeprefix("data:").strip()
                    if not line.startswith("{"):
                        continue
                    chunk, finished = _decode_frame(line, bool(audio))
                    if chunk:
                        audio.extend(chunk)
                        yield chunk
                    if finished and audio:
                        _save_cache(path, audio)
                        return
        raise SynthesisError("MiniMax 语音流未完整结束。")
    except httpx.HTTPStatusError as error:
        status = error.response.status_code
        if status in (401, 403):
            raise SynthesisError("MiniMax 鉴权失败，请核对 API Key、节点和 GroupId。") from None
        raise SynthesisError(f"MiniMax 语音节点请求失败（HTTP {status}）。") from None
    except httpx.RequestError:
        raise SynthesisError("无法连接 MiniMax 语音节点，请检查网络和节点设置。") from None
