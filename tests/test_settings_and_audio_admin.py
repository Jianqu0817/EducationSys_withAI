"""Local settings probes, credential clearing, and audio cache administration."""

import asyncio
import json
import logging
from pathlib import Path

import httpx
import pytest
from dotenv import dotenv_values
from fastapi.testclient import TestClient
from openai.resources.chat.completions import AsyncCompletions
from openai.types.chat import ChatCompletion

from src.api import app as api
from src.harness.providers.registry import HarnessSettings, ProviderRegistry
from src.harness.runtime import _ActiveTurn


def test_llm_probe_is_local_and_never_echoes_credentials(tmp_path, monkeypatch, caplog):
    saved_key, draft_key, native_key = "saved-test-secret", "draft-test-secret", "native-test-secret"
    settings = HarnessSettings(
        lh_data_dir=str(tmp_path), llm_base_url="https://provider.test/v1", llm_model="saved-model",
        llm_api_key=saved_key, anthropic_api_key=native_key, minimax_api_key="minimax-test-secret", _env_file=None,
    )
    sent = []

    async def openai_completion(resource, *, model, messages, max_tokens):
        client = resource._client
        sent.append((str(client.base_url).rstrip("/"), client.api_key, model, max_tokens, messages[0]["content"]))
        if client.api_key == draft_key:
            logging.getLogger("openai._base_client").debug("Raw upstream detail: %s", draft_key)
            raise RuntimeError(f"upstream echoed {draft_key}")
        if model == "slow":
            await asyncio.sleep(60)
        if model == "not-a-chat-api":
            return "<html>not a model endpoint</html>"
        return ChatCompletion(
            id="fixture", object="chat.completion", created=0, model=model,
            choices=[{"index": 0, "message": {"role": "assistant", "content": "OK"}, "finish_reason": "stop"}],
        )

    async def anthropic_completion(provider, *, model, messages):
        client = provider._client
        sent.append((str(client.base_url).rstrip("/"), client.api_key, model, provider.max_tokens, messages[0].content))

    monkeypatch.setattr(AsyncCompletions, "create", openai_completion)
    monkeypatch.setattr(api.AnthropicProvider, "complete", anthropic_completion)
    caplog.set_level(logging.DEBUG)
    route = "/api/settings/test-llm"
    monkeypatch.chdir(tmp_path)
    app = api.create_app(settings=settings, force_fake=True)
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        initial_mode = settings.fake_provider
        denied = client.post(route, content=draft_key, headers={"Origin": "https://elsewhere.test"})
        invalid = client.post(route, json={"api_key": {"secret": draft_key}})
        unsafe = client.post(route, json={"base_url": f"https://user:{draft_key}@provider.test/v1"})
        capped = client.post(route, json={"max_tokens": 65, "api_key": draft_key})
        assert [result.status_code for result in [denied, invalid, unsafe, capped]] == [403, 422, 422, 422]
        for endpoint in ("https://other-provider.test/v1", "https://provider.test:8443/api/anthropic"):
            cross_origin = client.post(route, json={"base_url": endpoint})
            assert cross_origin.status_code == 422 and "新服务的 API Key" in cross_origin.json()["detail"]
        assert sent == []

        saved = client.post(route)
        sensitive_model = f"draft-model-{draft_key}-{saved_key}-minimax-test-secret"
        failed = client.post(route, json={"api_key": draft_key, "model": sensitive_model, "max_tokens": 5})
        compatible = client.post(route, json={"base_url": "https://provider.test/api/anthropic", "model": "glm"})
        native = client.post(route, json={"provider_kind": "anthropic", "base_url": "https://api.anthropic.com"})
        replacement = client.post(route, json={"base_url": "https://other-provider.test/v1", "api_key": "replacement-fixture"})
        settings.llm_base_url = ""
        default_openai = client.post(route)
        settings.llm_base_url = "https://provider.test/v1"
        assert sent == [
            ("https://provider.test/v1", saved_key, "saved-model", 8, "Reply with OK."),
            ("https://provider.test/v1", draft_key, sensitive_model, 5, "Reply with OK."),
            ("https://provider.test/api/anthropic", saved_key, "glm", 8, "Reply with OK."),
            ("https://api.anthropic.com", native_key, "saved-model", 8, "Reply with OK."),
            ("https://other-provider.test/v1", "replacement-fixture", "saved-model", 8, "Reply with OK."),
            ("https://api.openai.com/v1", saved_key, "saved-model", 8, "Reply with OK."),
        ]
        assert all(result.status_code == 200 and result.json()["ok"]
                   for result in [saved, compatible, native, replacement, default_openai])
        assert failed.status_code == 200 and set(failed.json()) == {"ok", "latency_ms", "model", "message"}
        assert failed.json()["ok"] is False and failed.json()["model"] == "draft-model-•••-•••-•••"

        wrong_api = client.post(route, json={"model": "not-a-chat-api"})
        assert wrong_api.status_code == 200 and wrong_api.json()["ok"] is False

        def shortened_timeout(seconds):
            assert seconds == 10
            return asyncio.timeout(0.02)

        monkeypatch.setattr(api, "timeout", shortened_timeout)
        timed_out = client.post(route, json={"model": "slow"})
        assert timed_out.status_code == 200 and timed_out.json()["ok"] is False
        assert "超时" in timed_out.json()["message"]
        assert settings.fake_provider == initial_mode and app.state.runtime.registry.force_fake
        assert not (tmp_path / ".env").exists()

    for key in (saved_key, draft_key, native_key, "minimax-test-secret"):
        assert key not in caplog.text
        assert all(key not in result.text for result in (denied, invalid, unsafe, capped, failed))


def test_clear_api_keys_and_save_presentation_preferences(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    keys = ("llm_api_key", "anthropic_api_key", "minimax_api_key")
    env = tmp_path / ".env"
    env.write_text("UNRELATED=preserve\n" + "".join(f"{key.upper()}=previous-secret\n" for key in keys), encoding="utf-8")
    settings = HarnessSettings(
        lh_data_dir=str(tmp_path / "data"), llm_base_url="", **{key: "previous-secret" for key in keys},
        minimax_base_url="https://api.minimax.io?key=previous-secret",
    )
    prefs = {"default_view_mode": "studio", "typewriter_speed": "off", "auto_advance_speed": "slow"}
    app = api.create_app(settings=settings, force_fake=True)
    with TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        initial = client.get("/api/settings").json()
        assert [initial[field] for field in prefs] == ["stage", "normal", "normal"]
        assert initial["minimax_base_url"] == ""
        assert all(initial[f"has_{key}"] for key in keys)
        invalid = client.patch("/api/settings", json={"minimax_tts_model": "   "})
        assert invalid.status_code == 422 and "语音模型" in invalid.json()["detail"]
        same_origin = client.patch("/api/settings", json={"llm_base_url": "https://api.openai.com:443/alternate"})
        assert same_origin.status_code == 200 and same_origin.json()["has_llm_api_key"]
        switched = client.patch("/api/settings", json={"llm_base_url": "https://provider.test/v1", "llm_api_key": " "})
        assert switched.status_code == 200 and switched.json()["has_llm_api_key"]
        assert dotenv_values(env)["LLM_API_KEY"] == "previous-secret"
        original_set_key = api.set_key

        def write_except_key(path, key, *args, **kwargs):
            if key == "LLM_API_KEY":
                raise OSError("fixture write failure")
            return original_set_key(path, key, *args, **kwargs)

        new_connection = {"llm_base_url": "https://replacement.test/v1", "llm_api_key": "replacement-fixture"}
        with monkeypatch.context() as fail_write:
            fail_write.setattr(api, "set_key", write_except_key)
            assert client.patch("/api/settings", json=new_connection).status_code == 500
        assert settings.llm_base_url == dotenv_values(env)["LLM_BASE_URL"] == "https://provider.test/v1"
        assert dotenv_values(env)["LLM_API_KEY"] == "previous-secret"
        replacement = client.patch("/api/settings", json=new_connection)
        assert replacement.status_code == 200 and settings.llm_base_url == new_connection["llm_base_url"]
        assert dotenv_values(env)["LLM_API_KEY"] == "replacement-fixture"
        response = client.patch("/api/settings", json={
            **prefs, **{f"clear_{key}": True for key in keys},
            "llm_base_url": "https://other-provider.test/v1", "llm_api_key": "discarded-replacement",
        })
        assert response.status_code == 200
        assert all(not response.json()[f"has_{key}"] and not getattr(settings, key) for key in keys)
        assert "discarded-replacement" not in response.text
        assert {field: response.json()[field] for field in prefs} == prefs

    assert dotenv_values(env) == {
        "UNRELATED": "preserve", "LLM_BASE_URL": "https://other-provider.test/v1",
        **{key.upper(): "" for key in keys},
    }
    assert all(f'{key.upper()}=""' in env.read_text(encoding="utf-8").splitlines() for key in keys)
    saved = json.loads((settings.data_dir / "settings.json").read_text(encoding="utf-8"))
    assert {field: saved[field] for field in prefs} == prefs


def test_audio_cache_admin_only_removes_regular_mp3s(tmp_path):
    cache_dir = tmp_path / "tts_cache"
    cache_dir.mkdir()
    (cache_dir / "short.mp3").write_bytes(b"123")
    (cache_dir / "long.mp3").write_bytes(b"12345")
    (cache_dir / "inflight.tmp").write_bytes(b"keep")
    (cache_dir / "folder.mp3").mkdir()
    nested = cache_dir / "folder.mp3" / "nested.mp3"
    nested.write_bytes(b"keep")
    settings = HarnessSettings(lh_data_dir=str(tmp_path), _env_file=None)
    with TestClient(api.create_app(settings=settings, force_fake=True), base_url="http://[::1]", client=("::1", 50000)) as client:
        assert client.delete("/api/audio/cache", headers={"Origin": "https://elsewhere.test"}).status_code == 403
        assert client.get("/api/audio/cache-stats").json() == {"files": 2, "total_bytes": 8}
        assert client.delete("/api/audio/cache").json() == {"deleted_files": 2, "freed_bytes": 8}
        assert client.get("/api/audio/cache-stats").json() == {"files": 0, "total_bytes": 0}

    assert nested.read_bytes() == (cache_dir / "inflight.tmp").read_bytes() == b"keep"


@pytest.fixture
def mode_client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    for key in HarnessSettings.model_fields:
        monkeypatch.delenv(key.upper(), raising=False)
    (tmp_path / ".env").write_text("UNRELATED=preserve\nFAKE_PROVIDER=true\n", encoding="utf-8")
    settings = HarnessSettings(lh_data_dir=str(tmp_path / "data"), fake_provider=True, _env_file=None)

    async def no_network(*args, **kwargs):
        raise AssertionError("Mode switching must not send an API request")

    monkeypatch.setattr(httpx.AsyncClient, "send", no_network)
    monkeypatch.setattr(api, "_run_llm_probe", no_network)
    with TestClient(api.create_app(settings=settings, force_fake=True), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 50000)) as client:
        yield client


@pytest.mark.parametrize("connection,provider_name", [
    ({"llm_base_url": "https://provider.test/v1", "llm_api_key": "fixture-openai-key"}, "openai_compat"),
    ({"llm_base_url": "https://provider.test/api/anthropic", "llm_api_key": "fixture-compatible-key"}, "anthropic"),
    ({"llm_base_url": "https://api.anthropic.com", "anthropic_api_key": "fixture-native-key"}, "anthropic"),
])
def test_explicit_real_mode_routes_immediately_and_survives_reload(mode_client, tmp_path, connection, provider_name):
    rt = mode_client.app.state.runtime
    registry = rt.registry
    response = mode_client.patch("/api/settings", json={
        **connection, "llm_model": "fixture-model", "fake_provider": False,
    })
    assert response.status_code == 200 and response.json()["fake_provider"] is False
    assert rt.registry is registry  # Existing agents share this registry; do not replace it.
    assert not rt.settings.fake_provider and not registry.force_fake
    assert mode_client.get("/api/health").json()["fake_provider"] is False
    assert dotenv_values(tmp_path / ".env")["FAKE_PROVIDER"] == "false"
    reloaded = ProviderRegistry(HarnessSettings(_env_file=tmp_path / ".env"))
    assert not reloaded.force_fake
    for current in (registry, reloaded):
        for resolve in (current.get_fast_provider, current.get_provider):
            provider, model = resolve()
            assert provider.provider_name == provider_name and model == "fixture-model"
            asyncio.run(provider._client.close())

    # Returning to simulation is also explicit and durable.
    enabled = mode_client.patch("/api/settings", json={"fake_provider": True})
    assert enabled.status_code == 200 and enabled.json()["fake_provider"] is True
    assert registry.force_fake and rt.settings.fake_provider
    assert ProviderRegistry(HarnessSettings(_env_file=tmp_path / ".env")).force_fake


def test_only_saving_key_does_not_exit_fake_mode(mode_client, tmp_path):
    rt = mode_client.app.state.runtime
    # Also cover --fake startup, where the settings flag itself need not be true.
    rt.settings.fake_provider = False
    response = mode_client.patch("/api/settings", json={"llm_api_key": "fixture-saved-key"})
    assert response.status_code == 200 and response.json()["fake_provider"] is True
    assert rt.registry.force_fake and rt.settings.fake_provider is False
    assert dotenv_values(tmp_path / ".env")["FAKE_PROVIDER"] == "true"
    assert rt.registry.get_fast_provider()[1] == "fake-strong"
    assert mode_client.patch("/api/settings", json={"fake_provider": False}).status_code == 200
    assert not rt.registry.force_fake and not rt.settings.fake_provider


@pytest.mark.parametrize("connection", [
    {},
    {"llm_api_key": "fixture-discarded-key", "clear_llm_api_key": True},
    {"llm_base_url": "https://api.anthropic.com", "llm_api_key": "fixture-wrong-provider-key"},
    {"llm_base_url": "https://provider.test/api/anthropic", "anthropic_api_key": "fixture-wrong-provider-key"},
])
def test_real_mode_requires_proposed_credentials_without_writing(mode_client, tmp_path, connection):
    rt = mode_client.app.state.runtime
    before = (tmp_path / ".env").read_bytes()
    response = mode_client.patch("/api/settings", json={**connection, "fake_provider": False, "theme": "dark"})
    assert response.status_code == 422 and "API Key" in response.json()["detail"]
    assert "fixture-" not in response.text
    assert rt.settings.fake_provider and rt.registry.force_fake
    assert not rt.settings.llm_api_key and not rt.settings.anthropic_api_key
    assert (tmp_path / ".env").read_bytes() == before
    assert not (rt.data_dir / "settings.json").exists()


@pytest.mark.parametrize("failure_point", ["set_key", "replace"])
def test_mode_write_failure_leaves_disk_and_runtime_unchanged(mode_client, tmp_path, monkeypatch, failure_point):
    rt = mode_client.app.state.runtime
    env = tmp_path / ".env"
    before = env.read_bytes()
    original_set_key, original_replace = api.set_key, Path.replace

    def fail_mode_write(path, key, *args, **kwargs):
        if key == "FAKE_PROVIDER":
            raise OSError("fixture-write-secret")
        return original_set_key(path, key, *args, **kwargs)

    def fail_env_replace(path, target):
        if target == env:
            raise OSError("fixture-write-secret")
        return original_replace(path, target)

    if failure_point == "set_key":
        monkeypatch.setattr(api, "set_key", fail_mode_write)
    else:
        monkeypatch.setattr(Path, "replace", fail_env_replace)
    response = mode_client.patch("/api/settings", json={
        "fake_provider": False, "llm_api_key": "fixture-new-key", "llm_model": "fixture-new-model",
    })
    assert response.status_code == 500 and "fixture-" not in response.text
    assert env.read_bytes() == before
    assert rt.settings.fake_provider and rt.registry.force_fake
    assert not rt.settings.llm_api_key and rt.settings.llm_model == "gpt-4o-mini"


@pytest.mark.parametrize("start_fake", [True, False])
def test_active_turn_blocks_mode_switch_until_finished(mode_client, tmp_path, start_fake):
    rt = mode_client.app.state.runtime
    assert mode_client.patch("/api/settings", json={
        "fake_provider": start_fake, "llm_api_key": "fixture-saved-key",
    }).status_code == 200
    before = (tmp_path / ".env").read_bytes()
    finished = None

    async def hold_turn():
        nonlocal finished
        finished = asyncio.Event()
        rt._active_turns["fixture-session"] = _ActiveTurn(
            turn_id="fixture-turn", task=asyncio.create_task(finished.wait()),
        )

    async def finish_turn():
        finished.set()
        await rt._active_turns["fixture-session"].task

    mode_client.portal.call(hold_turn)
    patch = {"fake_provider": not start_fake, "llm_model": "fixture-next-model", "theme": "dark"}
    try:
        response = mode_client.patch("/api/settings", json=patch)
        assert response.status_code == 409
        assert rt.settings.fake_provider is start_fake and rt.registry.force_fake is start_fake
        assert (tmp_path / ".env").read_bytes() == before
        assert rt.settings.llm_model == "gpt-4o-mini"
        assert not (rt.data_dir / "settings.json").exists()
    finally:
        mode_client.portal.call(finish_turn)
    # Runtime retains completed tasks; they must not prevent a later mode change.
    response = mode_client.patch("/api/settings", json=patch)
    assert response.status_code == 200 and response.json()["fake_provider"] is not start_fake
