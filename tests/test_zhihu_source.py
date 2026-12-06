"""Offline regression tests for the Zhihu official HTTP and CLI search source."""

from __future__ import annotations

import asyncio
import json
import os
import sys
import time
from pathlib import Path

import httpx
import pytest

from src.grounding import zhihu
from src.grounding.zhihu import (
    DEFAULT_AUTHOR,
    EMPTY_EXCERPT,
    EXCERPT_PREFIX,
    ZHIHU_SEARCH_ENDPOINT,
    ZhihuSourceError,
    search_zhihu,
)

FAKE_SECRET = "mock-zhihu-secret-do-not-leak-987654"


def _sample_official_payload() -> dict:
    return {
        "Code": 0,
        "Message": "success",
        "Data": {
            "HasMore": False,
            "SearchHashId": "hash-demo-001",
            "Items": [
                {
                    "Title": "什么是 <em>RAG</em> &amp; <em>评测</em> 方法？",
                    "ContentType": "Article",
                    "ContentID": "123456789",
                    "ContentText": "本文介绍了主流 <em>RAG</em> 评测框架<br/>包括 RAGAS &quot;忠实度&quot; 指标。",
                    "Url": "https://zhuanlan.zhihu.com/p/123456789?utm_medium=openapi_platform",
                    "AuthorName": "  张三  ",
                },
                {
                    "Title": "  向量检索的 <em>余弦</em> 相似度  ",
                    "ContentType": "Answer",
                    "ContentID": "987654321",
                    "ContentText": "   ",
                    "Url": "http://www.zhihu.com/question/100/answer/200",
                    "AuthorName": "   ",
                },
                {
                    "Title": "无效链接条目应被跳过",
                    "ContentText": "这段不应出现",
                    "Url": "javascript:alert(1)",
                    "AuthorName": "测试",
                },
                {
                    "Title": "   ",
                    "ContentText": "缺少标题也应被跳过",
                    "Url": "https://www.zhihu.com/question/300",
                    "AuthorName": "测试",
                },
            ],
        },
    }


async def test_http_search_success_headers_query_normalization_and_single_request():
    recorded: list[httpx.Request] = []
    before_ts = int(time.time())

    def handler(request: httpx.Request) -> httpx.Response:
        recorded.append(request)
        return httpx.Response(200, json=_sample_official_payload())

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        results = await search_zhihu(
            "  RAG 评测  ",
            "http",
            count=5,
            access_secret=FAKE_SECRET,
            http_client=client,
        )

    after_ts = int(time.time())

    # Strictly a single request to the official endpoint; never fetches result URLs.
    assert len(recorded) == 1
    req = recorded[0]
    assert req.method == "GET"
    assert f"{req.url.scheme}://{req.url.host}{req.url.path}" == ZHIHU_SEARCH_ENDPOINT
    assert req.url.params["Query"] == "RAG 评测"
    assert req.url.params["Count"] == "5"
    assert req.headers["Authorization"] == f"Bearer {FAKE_SECRET}"
    assert req.headers["Content-Type"] == "application/json"
    ts = int(req.headers["X-Request-Timestamp"])
    assert before_ts <= ts <= after_ts + 1

    assert len(results) == 2
    for item in results:
        assert set(item.keys()) == {"title", "author", "excerpt", "url"}
        assert all(isinstance(v, str) for v in item.values())

    assert results[0] == {
        "title": "什么是 RAG & 评测 方法？",
        "author": "张三",
        "excerpt": f'{EXCERPT_PREFIX}本文介绍了主流 RAG 评测框架 包括 RAGAS "忠实度" 指标。',
        "url": "https://zhuanlan.zhihu.com/p/123456789?utm_medium=openapi_platform",
    }
    assert results[1] == {
        "title": "向量检索的 余弦 相似度",
        "author": DEFAULT_AUTHOR,
        "excerpt": EMPTY_EXCERPT,
        "url": "http://www.zhihu.com/question/100/answer/200",
    }


async def test_http_search_uses_env_secret_and_handles_empty_items(monkeypatch):
    monkeypatch.setenv("ZHIHU_ACCESS_SECRET", f"  {FAKE_SECRET}  ")
    seen_auth: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_auth.append(request.headers["Authorization"])
        if request.url.params["Query"] == "none_items":
            return httpx.Response(200, json={"Code": 0, "Message": "success", "Data": {"Items": None}})
        return httpx.Response(200, json={"Code": 0, "Message": "success", "Data": {"Items": []}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        empty_list = await search_zhihu("empty_items", "api", http_client=client)
        none_items = await search_zhihu("none_items", "HTTP", http_client=client)

    assert empty_list == []
    assert none_items == []
    assert seen_auth == [f"Bearer {FAKE_SECRET}", f"Bearer {FAKE_SECRET}"]


async def test_http_search_missing_secret_raises(monkeypatch):
    monkeypatch.delenv("ZHIHU_ACCESS_SECRET", raising=False)
    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("向量检索", "http")
    assert exc_info.value.code == "AUTH_REQUIRED"
    assert exc_info.value.transport == "http"
    assert "Access Secret" in str(exc_info.value)


async def test_http_search_http_500_raises_and_hides_secret():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(500, text=f"internal error echoing {FAKE_SECRET}")

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ZhihuSourceError) as exc_info:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)

    assert exc_info.value.transport == "http"
    assert exc_info.value.status_code == 500
    assert exc_info.value.code == "UPSTREAM_ERROR"
    assert FAKE_SECRET not in str(exc_info.value)


async def test_http_search_timeout_and_network_error_hide_secret():
    def timeout_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout(f"timed out with {FAKE_SECRET}", request=request)

    def connect_handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"failed with Bearer {FAKE_SECRET}", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(timeout_handler)) as client:
        with pytest.raises(ZhihuSourceError) as timeout_exc:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)
    assert timeout_exc.value.code == "TIMEOUT"
    assert timeout_exc.value.transport == "http"
    assert FAKE_SECRET not in str(timeout_exc.value)

    async with httpx.AsyncClient(transport=httpx.MockTransport(connect_handler)) as client:
        with pytest.raises(ZhihuSourceError) as net_exc:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)
    assert net_exc.value.code == "NETWORK_ERROR"
    assert net_exc.value.transport == "http"
    assert FAKE_SECRET not in str(net_exc.value)


@pytest.mark.parametrize("biz_code", [10001, 20001, 30001, 30002, 90001])
async def test_http_search_business_error_codes_on_http_200(biz_code: int):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"Code": biz_code, "Message": f"upstream detail {FAKE_SECRET}", "Data": {"Items": []}},
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        with pytest.raises(ZhihuSourceError) as exc_info:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)

    assert exc_info.value.code == str(biz_code)
    assert exc_info.value.transport == "http"
    assert exc_info.value.status_code == 200
    assert FAKE_SECRET not in str(exc_info.value)


async def test_http_search_invalid_json_and_non_object_payload():
    def bad_json_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, text="<html>not json</html>")

    def list_json_handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=["unexpected", "list"])

    async with httpx.AsyncClient(transport=httpx.MockTransport(bad_json_handler)) as client:
        with pytest.raises(ZhihuSourceError) as exc_bad:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)
    assert exc_bad.value.code == "INVALID_JSON"

    async with httpx.AsyncClient(transport=httpx.MockTransport(list_json_handler)) as client:
        with pytest.raises(ZhihuSourceError) as exc_list:
            await search_zhihu("向量检索", "http", access_secret=FAKE_SECRET, http_client=client)
    assert exc_list.value.code == "INVALID_PAYLOAD"


async def test_cli_search_success_matches_http_output_and_argv():
    payload = _sample_official_payload()
    invocations: list[tuple[list[str], float]] = []

    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        invocations.append((list(argv), timeout))
        return 0, json.dumps(payload, ensure_ascii=False), ""

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json=payload))
    ) as client:
        http_results = await search_zhihu(
            "RAG 评测",
            "http",
            count=3,
            access_secret=FAKE_SECRET,
            http_client=client,
        )

    cli_results = await search_zhihu(
        "  RAG 评测  ",
        "cli",
        count=3,
        cli_path="/mock/bin/zhihu-cli",
        timeout=7.5,
        cli_runner=fake_runner,
    )

    assert len(invocations) == 1
    argv, seen_timeout = invocations[0]
    assert argv == ["/mock/bin/zhihu-cli", "search", "zhihu", "--query", "RAG 评测", "--count", "3"]
    assert seen_timeout == 7.5
    assert all(FAKE_SECRET not in arg for arg in argv)
    assert cli_results == http_results
    assert all(item["excerpt"].startswith(EXCERPT_PREFIX) for item in cli_results)


async def test_cli_binary_resolution_order_and_subprocess_exec(monkeypatch, tmp_path: Path):
    explicit_bin = tmp_path / "explicit-zhihu-cli.exe"
    env_bin = tmp_path / "env-zhihu-cli.exe"
    if os.name == "nt":
        installed = tmp_path / "ZhihuCLI" / "current" / "zhihu-cli.exe"
    elif sys.platform == "darwin":
        monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
        installed = tmp_path / "Library/Application Support/zhihu-cli/current/zhihu-cli"
    else:
        installed = tmp_path / "zhihu-cli/current/zhihu-cli"
    installed.parent.mkdir(parents=True)
    for binary in (explicit_bin, env_bin, installed):
        binary.write_text("stub", encoding="utf-8")
        binary.chmod(0o755)

    monkeypatch.setenv("ZHIHU_CLI_PATH", str(env_bin))
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.delenv("ZHIHU_CLI_HOME", raising=False)
    monkeypatch.setenv("XDG_DATA_HOME", str(tmp_path))
    monkeypatch.setattr(zhihu.shutil, "which", lambda name: "/usr/local/bin/zhihu-cli" if name == "zhihu-cli" else None)

    assert zhihu._resolve_cli_binary(str(explicit_bin), allow_virtual=False) == str(explicit_bin)
    assert zhihu._resolve_cli_binary(None, allow_virtual=False) == str(env_bin)

    monkeypatch.delenv("ZHIHU_CLI_PATH", raising=False)
    assert zhihu._resolve_cli_binary(None, allow_virtual=False) == "/usr/local/bin/zhihu-cli"

    monkeypatch.setattr(zhihu.shutil, "which", lambda name: None)
    assert zhihu._resolve_cli_binary(None, allow_virtual=False) == str(installed)

    # Verify real create_subprocess_exec path without spawning an actual binary.
    captured_argv: list[str] = []
    captured_env: dict[str, str] | None = None

    class FakeProc:
        returncode = 0

        async def communicate(self) -> tuple[bytes, bytes]:
            return json.dumps(_sample_official_payload(), ensure_ascii=False).encode("utf-8"), b""

    async def fake_exec(*args, stdout=None, stderr=None, env=None):
        captured_argv.extend(args)
        nonlocal captured_env
        captured_env = env
        return FakeProc()

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_exec)
    results = await search_zhihu("RAG", "cli", count=4, access_secret=FAKE_SECRET)

    assert len(results) == 2
    assert captured_argv == [str(installed), "search", "zhihu", "--query", "RAG", "--count", "4"]
    assert all(FAKE_SECRET not in arg for arg in captured_argv)
    assert captured_env is not None and captured_env["ZHIHU_ACCESS_SECRET"] == FAKE_SECRET


async def test_cli_search_exit_3_auth_required_json():
    err_payload = {
        "ok": False,
        "error": {
            "source": "cli",
            "code": "AUTH_REQUIRED",
            "message": "请登录知乎数据开放平台并申请新 Access Secret",
            "action_url": "https://developer.zhihu.com/profile",
        },
    }

    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return 3, json.dumps(err_payload, ensure_ascii=False), ""

    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("RAG", "cli", cli_runner=fake_runner)

    assert exc_info.value.code == "AUTH_REQUIRED"
    assert exc_info.value.transport == "cli"
    assert "鉴权" in str(exc_info.value)
    assert "https://developer.zhihu.com/profile" in str(exc_info.value)


async def test_cli_search_exit_4_rate_limit_and_secret_redaction():
    err_payload = {
        "ok": False,
        "error": {
            "source": "cli",
            "code": "RATE_LIMITED",
            "message": f"触发频率限制或配额耗尽（token={FAKE_SECRET}）",
        },
    }

    async def json_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return 4, "", json.dumps(err_payload, ensure_ascii=False)

    with pytest.raises(ZhihuSourceError) as exc_json:
        await search_zhihu("RAG", "cli", access_secret=FAKE_SECRET, cli_runner=json_runner)
    assert exc_json.value.code == "RATE_LIMITED"
    assert exc_json.value.transport == "cli"
    assert FAKE_SECRET not in str(exc_json.value)

    async def plain_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return 4, "", "too many requests"

    with pytest.raises(ZhihuSourceError) as exc_plain:
        await search_zhihu("RAG", "cli", cli_runner=plain_runner)
    assert exc_plain.value.code == "CLI_EXIT_4"
    assert "频率" in str(exc_plain.value) or "额度" in str(exc_plain.value)


@pytest.mark.parametrize(
    ("exit_code", "expected_keyword"),
    [
        (2, "参数"),
        (5, "网络"),
        (6, "服务端"),
        (7, "密钥链"),
        (8, "安装"),
    ],
)
async def test_cli_search_exit_code_mappings(exit_code: int, expected_keyword: str):
    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return exit_code, "", "failed"

    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("RAG", "cli", cli_runner=fake_runner)
    assert exc_info.value.code == f"CLI_EXIT_{exit_code}"
    assert exc_info.value.transport == "cli"
    assert expected_keyword in str(exc_info.value)


async def test_cli_search_exit_0_business_code_20001():
    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return 0, json.dumps({"Code": 20001, "Message": "invalid auth", "Data": {}}), ""

    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("RAG", "cli", cli_runner=fake_runner)

    assert exc_info.value.code == "20001"
    assert exc_info.value.transport == "cli"
    assert "鉴权" in str(exc_info.value)


async def test_cli_search_binary_not_found(monkeypatch, tmp_path: Path):
    monkeypatch.delenv("ZHIHU_CLI_PATH", raising=False)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "empty-localappdata"))
    monkeypatch.setattr(zhihu.shutil, "which", lambda name: None)

    with pytest.raises(ZhihuSourceError) as exc_auto:
        await search_zhihu("RAG", "cli")
    assert exc_auto.value.code == "CLI_NOT_FOUND"
    assert exc_auto.value.transport == "cli"

    with pytest.raises(ZhihuSourceError) as exc_explicit:
        await search_zhihu("RAG", "cli", cli_path=str(tmp_path / "missing-zhihu-cli.exe"))
    assert exc_explicit.value.code == "CLI_NOT_FOUND"
    assert exc_explicit.value.transport == "cli"


async def test_cli_search_subprocess_timeout_kills_process(monkeypatch, tmp_path: Path):
    fake_bin = tmp_path / "zhihu-cli.exe"
    fake_bin.write_text("stub", encoding="utf-8")
    fake_bin.chmod(0o755)

    class HangingProc:
        returncode = None
        killed = False

        async def communicate(self) -> tuple[bytes, bytes]:
            if not self.killed:
                await asyncio.sleep(10)
            return b"", b""

        def kill(self) -> None:
            self.killed = True
            self.returncode = -9

    proc = HangingProc()

    async def fake_exec(*args, stdout=None, stderr=None, env=None):
        return proc

    monkeypatch.setattr(asyncio, "create_subprocess_exec", fake_exec)

    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("RAG", "cli", cli_path=str(fake_bin), timeout=0.05)

    assert proc.killed is True
    assert exc_info.value.code == "TIMEOUT"
    assert exc_info.value.transport == "cli"


async def test_cli_search_invalid_stdout_json():
    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        return 0, "not-valid-json", ""

    with pytest.raises(ZhihuSourceError) as exc_info:
        await search_zhihu("RAG", "cli", cli_runner=fake_runner)

    assert exc_info.value.code == "INVALID_JSON"
    assert exc_info.value.transport == "cli"


async def test_parameter_validation_and_count_normalization():
    with pytest.raises(ZhihuSourceError) as empty_q:
        await search_zhihu("   ", "http")
    assert empty_q.value.code == "INVALID_QUERY"

    with pytest.raises(ZhihuSourceError) as bad_transport:
        await search_zhihu("RAG", "grpc")
    assert bad_transport.value.code == "INVALID_TRANSPORT"

    with pytest.raises(ZhihuSourceError) as bad_timeout:
        await search_zhihu("RAG", "http", timeout=0)
    assert bad_timeout.value.code == "INVALID_TIMEOUT"

    seen_counts: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_counts.append(request.url.params["Count"])
        return httpx.Response(200, json={"Code": 0, "Message": "success", "Data": {"Items": []}})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        for requested in (-3, 0, 1, 7, 10, 99):
            await search_zhihu(
                "RAG",
                "  API  ",
                count=requested,
                access_secret=FAKE_SECRET,
                http_client=client,
            )

    assert seen_counts == ["10", "10", "1", "7", "10", "10"]

    cli_counts: list[str] = []

    async def fake_runner(argv: list[str], timeout: float) -> tuple[int, str, str]:
        cli_counts.append(argv[argv.index("--count") + 1])
        return 0, json.dumps({"Code": 0, "Message": "success", "Data": {"Items": []}}), ""

    for requested in (0, 25, 4):
        await search_zhihu("RAG", "  CLI ", count=requested, cli_runner=fake_runner)

    assert cli_counts == ["10", "10", "4"]
