"""Checks for the MiniMax request contract, MP3 cache, and BYOK guidance."""

import asyncio
import json
import secrets

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from src.api.app import create_app
from src.grounding import tts_minimax
from src.harness.providers.registry import HarnessSettings


def test_emotion_parameters_and_group_id():
    aliases = {
        "neutral": ("calm", 0.96, -1), "pointing": ("calm", 1.0, 0), "point_board": ("calm", 1.0, 0),
        "thinking": ("calm", 0.92, 0), "curious": ("calm", 0.92, 0), "happy": ("happy", 1.0, 0),
        "encouraging": ("happy", 1.0, 0), "sigh": ("sad", 0.90, -1), "empathetic": ("sad", 0.90, -1),
    }
    for emotion, expected in aliases.items():
        voice = tts_minimax.synthesis_payload("speech-2.8-turbo", "example_voice", emotion, "你好")["voice_setting"]
        assert (voice["emotion"], voice["speed"], voice["pitch"]) == expected
    url = tts_minimax.synthesis_url("https://api.minimaxi.com/", "team + 1")
    assert url.path == "/v1/t2a_v2" and url.params["GroupId"] == "team + 1"
    assert tts_minimax.synthesis_url("https://api.minimax.io", "").query == b""


def test_stream_then_cache_hit_without_key(tmp_path, monkeypatch):
    settings = HarnessSettings(lh_data_dir=str(tmp_path), minimax_api_key=secrets.token_urlsafe(),
                               minimax_voice_id="example_voice", _env_file=None)
    requests = []

    def upstream(request):
        requests.append(request.url)
        assert request.headers["Authorization"] == f"Bearer {settings.minimax_api_key.get_secret_value()}"
        body = json.loads(request.content)
        assert body["stream"] and body["audio_setting"]["format"] == "mp3"
        assert body["stream_options"]["exclude_aggregated_audio"]
        return httpx.Response(200, headers={"Content-Type": "text/event-stream"}, content=(
            b'data: {"data":{"status":1,"audio":"494433"}}\n\n'
            b'data: {"data":{"status":1,"audio":"ffee"}}\n\n'
            b'data: {"data":{"status":2,"audio":"494433ffee"}}\n\n'
        ))

    class StubClient(httpx.AsyncClient):
        def __init__(self, **kwargs):
            super().__init__(transport=httpx.MockTransport(upstream), **kwargs)

    monkeypatch.setattr(tts_minimax.httpx, "AsyncClient", StubClient)
    text = "你好，小Z。"
    payload = {"text": text, "emotion": "neutral", "persona_id": "zhipu_xiaoz"}
    cache_path = tts_minimax.cache_file(tmp_path, tts_minimax.synthesis_payload(
        settings.minimax_tts_model, "example_voice", "neutral", text,
    ))
    with TestClient(create_app(settings=settings, force_fake=True), base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        response = client.post("/api/audio/tts", json=payload).raise_for_status()
        assert response.headers["content-type"] == "audio/mpeg"
        assert response.content == b"ID3\xff\xee"
        assert cache_path.read_bytes() == response.content
        client.app.state.runtime.settings.minimax_api_key = SecretStr("")
        assert client.post("/api/audio/tts", json=payload).raise_for_status().content == response.content
    assert len(requests) == 1


def test_audio_routes_tell_user_when_key_is_missing(tmp_path):
    settings = HarnessSettings(lh_data_dir=str(tmp_path), minimax_api_key="", _env_file=None)
    with TestClient(create_app(settings=settings, force_fake=True), base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        for response in (client.post("/api/audio/tts", json={"text": "你好"}), client.post("/api/audio/test")):
            assert response.status_code == 503
            assert "MiniMax API Key" in response.json()["detail"]


def test_pitch_changes_cache_identity(tmp_path):
    payload = tts_minimax.synthesis_payload("speech-2.8-turbo", "example_voice", "neutral", "你好")
    higher = {**payload, "voice_setting": {**payload["voice_setting"], "pitch": 1}}
    assert tts_minimax.cache_file(tmp_path, payload) != tts_minimax.cache_file(tmp_path, higher)


def test_roles_use_bound_voice_then_default_and_preview_can_override(tmp_path, monkeypatch):
    settings = HarnessSettings(
        lh_data_dir=str(tmp_path), _env_file=None, minimax_api_key=secrets.token_urlsafe(),
        minimax_voice_id="default_voice",
        minimax_persona_voice_ids={"zhipu_xiaoz": "xiaoz_voice", "mentor_warm": "warm_voice"},
    )
    voices = []

    async def synthesize(_url, _key, payload, _path):
        voices.append(payload["voice_setting"]["voice_id"])
        yield b"ID3"

    monkeypatch.setattr("src.api.routes_audio.stream_mp3", synthesize)
    with TestClient(create_app(settings=settings, force_fake=True), base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
        for route, persona in (("tts", "zhipu_xiaoz"), ("test", "mentor_warm"), ("tts", "professor_logic")):
            response = client.post(f"/api/audio/{route}", json={"text": "同一句话", "persona_id": persona})
            assert response.raise_for_status().content == b"ID3"
        response = client.post("/api/audio/test", json={
            "text": "同一句话", "persona_id": "zhipu_xiaoz", "voice_id": "override_voice",
        })
        assert response.raise_for_status().content == b"ID3"
    assert voices == ["xiaoz_voice", "warm_voice", "default_voice", "override_voice"]


@pytest.mark.parametrize("before_audio", [True, False])
def test_upstream_failure_never_caches_or_finishes_stream(tmp_path, monkeypatch, caplog, before_audio):
    settings = HarnessSettings(lh_data_dir=str(tmp_path), minimax_api_key=secrets.token_urlsafe(),
                               minimax_voice_id="example_voice", _env_file=None)

    def upstream(_request):
        partial = b'data: {"data":{"status":1,"audio":"494433"}}\n\n'
        failure = b'data: {"base_resp":{"status_code":1004}}\n\n'
        return httpx.Response(200, content=(b"" if before_audio else partial) + failure)

    class StubClient(httpx.AsyncClient):
        def __init__(self, **kwargs):
            super().__init__(transport=httpx.MockTransport(upstream), **kwargs)

    monkeypatch.setattr(tts_minimax.httpx, "AsyncClient", StubClient)
    app = create_app(settings=settings, force_fake=True)
    if before_audio:
        with TestClient(app, base_url="http://localhost", client=("127.0.0.1", 50000)) as client:
            response = client.post("/api/audio/tts", json={"text": "同一句话"})
            assert response.status_code == 502
            assert "鉴权失败" in response.json()["detail"]
    else:
        async def drive_asgi():
            sent = []
            scope = {
                "type": "http",
                "asgi": {"version": "3.0", "spec_version": "2.4"},
                "method": "POST",
                "scheme": "http",
                "path": "/api/audio/tts",
                "query_string": b"",
                "headers": [(b"host", b"localhost"), (b"content-type", b"application/json")],
                "client": ("127.0.0.1", 40000),
                "server": ("localhost", 80),
            }

            async def receive():
                return {"type": "http.request", "body": b'{"text":"hello"}', "more_body": False}

            async def send(message):
                sent.append(message)

            await app(scope, receive, send)
            return sent

        start, chunk = asyncio.run(drive_asgi())
        assert start["type"] == "http.response.start" and start["status"] == 200
        assert chunk == {"type": "http.response.body", "body": b"ID3", "more_body": True}
        assert "鉴权失败" in caplog.text
    assert not list((tmp_path / "tts_cache").glob("*.mp3"))
