"""Official Zhihu search grounding source over HTTP API and zhihu-cli.

Only parses official ``zhihu_search`` excerpts (``ContentText``) and never
fetches full content from returned Zhihu URLs.
"""

from __future__ import annotations

import asyncio
import html
import json
import os
import re
import shutil
import sys
import time
from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path
from typing import Any, Literal
from urllib.parse import urlsplit

import httpx

ZHIHU_SEARCH_ENDPOINT = "https://developer.zhihu.com/api/v1/content/zhihu_search"
DEFAULT_COUNT = 10
MAX_COUNT = 10
DEFAULT_AUTHOR = "知乎用户"
EXCERPT_PREFIX = "【知乎摘要】"
EMPTY_EXCERPT = "【知乎摘要】暂无摘要内容"

CliRunner = Callable[[list[str], float], Awaitable[tuple[int, str | bytes, str | bytes]]]

_HTML_TAG_RE = re.compile(r"</?[A-Za-z][^>]*>")
_BR_TAG_RE = re.compile(r"<br\s*/?>", re.IGNORECASE)

_BUSINESS_ERROR_MESSAGES: dict[int, str] = {
    10001: "知乎搜索参数无效，请检查搜索词后重试。",
    20001: "知乎鉴权失败，请检查 Access Secret 是否有效。",
    30001: "知乎搜索请求过于频繁，请稍后再试。",
    30002: "知乎开放平台搜索额度已耗尽，请查看个人中心用量或稍后重试。",
    90001: "知乎搜索服务暂时异常，请稍后重试。",
}

_CLI_EXIT_LABELS: dict[int, str] = {
    2: "知乎 CLI 参数错误",
    3: "知乎 CLI 鉴权缺失或无效",
    4: "知乎搜索频率受限或额度已耗尽",
    5: "知乎 CLI 网络错误或请求超时",
    6: "知乎服务端或协议异常",
    7: "系统密钥链不可用",
    8: "知乎 CLI 安装或完整性异常",
}

_CLI_EXIT_FALLBACKS: dict[int, str] = {
    2: "知乎 CLI 参数错误，请检查搜索词和数量设置。",
    3: "知乎 CLI 鉴权缺失或无效，请先配置有效的 Access Secret。",
    4: "知乎搜索频率受限或额度已耗尽，请稍后再试。",
    5: "知乎 CLI 网络错误或请求超时，请检查网络后重试。",
    6: "知乎服务端或协议异常，请稍后重试。",
    7: "系统密钥链不可用，请通过环境变量 ZHIHU_ACCESS_SECRET 提供凭证。",
    8: "知乎 CLI 安装异常，请重新安装或修复后重试。",
}


class ZhihuSourceError(RuntimeError):
    """User-facing Zhihu search failure whose message never exposes secrets."""

    def __init__(
        self,
        message: str,
        *,
        code: str | None = None,
        transport: str | None = None,
        status_code: int | None = None,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.transport = transport
        self.status_code = status_code


def _redact_secret(text: str, *secrets: str | None) -> str:
    cleaned = text
    candidates = [s.strip() for s in secrets if isinstance(s, str) and s.strip()]
    env_secret = os.environ.get("ZHIHU_ACCESS_SECRET", "").strip()
    if env_secret:
        candidates.append(env_secret)
    for secret in dict.fromkeys(candidates):
        cleaned = cleaned.replace(secret, "[REDACTED]")
    return cleaned


def _normalize_query(query: str) -> str:
    if not isinstance(query, str) or not query.strip():
        raise ZhihuSourceError("请输入有效的知乎搜索关键词。", code="INVALID_QUERY")
    return query.strip()


def _normalize_transport(transport: str) -> Literal["http", "cli"]:
    if not isinstance(transport, str):
        raise ZhihuSourceError("不支持的知乎检索方式，仅支持 http（api）或 cli。", code="INVALID_TRANSPORT")
    normalized = transport.strip().lower()
    if normalized in {"http", "api"}:
        return "http"
    if normalized == "cli":
        return "cli"
    raise ZhihuSourceError(
        "不支持的知乎检索方式，仅支持 http（api）或 cli。",
        code="INVALID_TRANSPORT",
        transport=normalized or None,
    )


def _normalize_count(count: int) -> int:
    if isinstance(count, bool) or not isinstance(count, int):
        raise ZhihuSourceError("返回条数 count 必须为整数。", code="INVALID_COUNT")
    if count <= 0:
        return DEFAULT_COUNT
    if count > MAX_COUNT:
        return MAX_COUNT
    return count


def _normalize_timeout(timeout: float) -> float:
    if isinstance(timeout, bool) or not isinstance(timeout, (int, float)) or timeout <= 0:
        raise ZhihuSourceError("超时时间 timeout 必须大于 0 秒。", code="INVALID_TIMEOUT")
    return float(timeout)


def _clean_html_text(raw: Any) -> str:
    if not isinstance(raw, str):
        return ""
    without_br = _BR_TAG_RE.sub(" ", raw)
    without_tags = _HTML_TAG_RE.sub("", without_br)
    unescaped = html.unescape(without_tags)
    return " ".join(unescaped.split())


def _format_excerpt(raw: Any) -> str:
    cleaned = _clean_html_text(raw)
    if not cleaned:
        return EMPTY_EXCERPT
    if cleaned.startswith(EXCERPT_PREFIX):
        return cleaned
    return f"{EXCERPT_PREFIX}{cleaned}"


def _valid_http_url(raw: Any) -> str | None:
    if not isinstance(raw, str):
        return None
    candidate = raw.strip()
    if not candidate or any(ch.isspace() for ch in candidate):
        return None
    try:
        parsed = urlsplit(candidate)
    except ValueError:
        return None
    if parsed.scheme.lower() not in {"http", "https"}:
        return None
    if not parsed.hostname or parsed.username or parsed.password:
        return None
    return candidate


def _raise_business_error(raw_code: Any, *, transport: str, status_code: int | None = None) -> None:
    if isinstance(raw_code, bool) or not isinstance(raw_code, int):
        raise ZhihuSourceError(
            "知乎接口返回的业务状态码格式异常。",
            code="INVALID_PAYLOAD",
            transport=transport,
            status_code=status_code,
        )
    if raw_code == 0:
        return
    message = _BUSINESS_ERROR_MESSAGES.get(raw_code, f"知乎搜索失败（业务错误码 {raw_code}）。")
    raise ZhihuSourceError(
        message,
        code=str(raw_code),
        transport=transport,
        status_code=status_code,
    )


def _parse_zhihu_payload(
    payload: Any,
    *,
    transport: str,
    status_code: int | None = None,
) -> list[dict[str, str]]:
    if not isinstance(payload, dict):
        raise ZhihuSourceError(
            "知乎接口返回的数据格式异常。",
            code="INVALID_PAYLOAD",
            transport=transport,
            status_code=status_code,
        )
    if "Code" not in payload:
        raise ZhihuSourceError(
            "知乎接口响应缺少业务状态码。",
            code="INVALID_PAYLOAD",
            transport=transport,
            status_code=status_code,
        )
    _raise_business_error(payload.get("Code"), transport=transport, status_code=status_code)

    data = payload.get("Data")
    if data is None:
        return []
    if not isinstance(data, dict):
        raise ZhihuSourceError(
            "知乎接口返回的 Data 字段格式异常。",
            code="INVALID_PAYLOAD",
            transport=transport,
            status_code=status_code,
        )
    items = data.get("Items")
    if items is None:
        return []
    if not isinstance(items, list):
        raise ZhihuSourceError(
            "知乎接口返回的 Items 字段格式异常。",
            code="INVALID_PAYLOAD",
            transport=transport,
            status_code=status_code,
        )

    results: list[dict[str, str]] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        title = _clean_html_text(item.get("Title"))
        url = _valid_http_url(item.get("Url"))
        if not title or not url:
            continue
        author = _clean_html_text(item.get("AuthorName")) or DEFAULT_AUTHOR
        excerpt = _format_excerpt(item.get("ContentText"))
        results.append(
            {
                "title": title,
                "author": author,
                "excerpt": excerpt,
                "url": url,
            }
        )
    return results


def _resolve_http_secret(access_secret: str | None) -> str:
    raw = os.environ.get("ZHIHU_ACCESS_SECRET", "") if access_secret is None else access_secret
    secret = raw.strip() if isinstance(raw, str) else ""
    if not secret:
        raise ZhihuSourceError(
            "未配置知乎 Access Secret，请先设置 ZHIHU_ACCESS_SECRET 或传入有效凭证。",
            code="AUTH_REQUIRED",
            transport="http",
        )
    return secret


def _http_status_error(status_code: int) -> ZhihuSourceError:
    if status_code in {401, 403}:
        return ZhihuSourceError(
            "知乎鉴权失败，请检查 Access Secret 是否有效。",
            code="AUTH_INVALID",
            transport="http",
            status_code=status_code,
        )
    if status_code == 429:
        return ZhihuSourceError(
            "知乎搜索请求过于频繁或额度受限，请稍后再试。",
            code="RATE_LIMITED",
            transport="http",
            status_code=status_code,
        )
    if status_code == 400:
        return ZhihuSourceError(
            "知乎搜索请求参数无效，请检查搜索词后重试。",
            code="BAD_REQUEST",
            transport="http",
            status_code=status_code,
        )
    if status_code >= 500:
        return ZhihuSourceError(
            f"知乎搜索服务暂时不可用（HTTP {status_code}），请稍后重试。",
            code="UPSTREAM_ERROR",
            transport="http",
            status_code=status_code,
        )
    return ZhihuSourceError(
        f"知乎搜索请求失败（HTTP {status_code}）。",
        code="HTTP_ERROR",
        transport="http",
        status_code=status_code,
    )


async def _search_via_http(
    query: str,
    *,
    count: int,
    access_secret: str | None,
    timeout: float,
    http_client: httpx.AsyncClient | None,
) -> list[dict[str, str]]:
    secret = _resolve_http_secret(access_secret)
    params = {"Query": query, "Count": str(count)}
    headers = {
        "Authorization": f"Bearer {secret}",
        "X-Request-Timestamp": str(int(time.time())),
        "Content-Type": "application/json",
    }

    try:
        if http_client is not None:
            response = await http_client.get(
                ZHIHU_SEARCH_ENDPOINT,
                params=params,
                headers=headers,
                timeout=timeout,
            )
        else:
            async with httpx.AsyncClient(timeout=timeout, follow_redirects=False) as client:
                response = await client.get(
                    ZHIHU_SEARCH_ENDPOINT,
                    params=params,
                    headers=headers,
                )
    except httpx.TimeoutException:
        raise ZhihuSourceError(
            "知乎搜索请求超时，请稍后重试。",
            code="TIMEOUT",
            transport="http",
        ) from None
    except httpx.HTTPError:
        raise ZhihuSourceError(
            "连接知乎搜索服务失败，请检查网络后重试。",
            code="NETWORK_ERROR",
            transport="http",
        ) from None

    if response.status_code < 200 or response.status_code >= 300:
        raise _http_status_error(response.status_code)

    try:
        payload = response.json()
    except ValueError:
        raise ZhihuSourceError(
            "知乎接口返回了无法解析的 JSON 响应。",
            code="INVALID_JSON",
            transport="http",
            status_code=response.status_code,
        ) from None

    return _parse_zhihu_payload(payload, transport="http", status_code=response.status_code)


def _match_executable(candidate: str) -> str | None:
    cleaned = candidate.strip()
    if not cleaned:
        return None
    path = Path(cleaned)
    if path.is_file() and (os.name == "nt" or os.access(path, os.X_OK)):
        return str(path.resolve())
    return shutil.which(cleaned)


def _resolve_cli_binary(cli_path: str | None, *, allow_virtual: bool) -> str:
    if cli_path is not None:
        cleaned = cli_path.strip()
        if not cleaned:
            raise ZhihuSourceError(
                "未提供有效的知乎 CLI 路径。",
                code="CLI_NOT_FOUND",
                transport="cli",
            )
        if allow_virtual:
            return cleaned
        found = _match_executable(cleaned)
        if found:
            return found
        raise ZhihuSourceError(
            "未找到指定的知乎 CLI 可执行文件，请检查 cli_path 配置。",
            code="CLI_NOT_FOUND",
            transport="cli",
        )

    env_path = os.environ.get("ZHIHU_CLI_PATH", "").strip()
    if env_path:
        if allow_virtual:
            return env_path
        found = _match_executable(env_path)
        if found:
            return found
        raise ZhihuSourceError(
            "未找到环境变量 ZHIHU_CLI_PATH 指定的知乎 CLI，请检查配置。",
            code="CLI_NOT_FOUND",
            transport="cli",
        )

    from_path = shutil.which("zhihu-cli")
    if from_path:
        return from_path

    install_home = os.environ.get("ZHIHU_CLI_HOME", "").strip()
    local_app_data = os.environ.get("LOCALAPPDATA", "").strip()
    if install_home:
        installed = Path(install_home) / "current" / ("zhihu-cli.exe" if os.name == "nt" else "zhihu-cli")
    elif os.name == "nt" and local_app_data:
        installed = Path(local_app_data) / "ZhihuCLI" / "current" / "zhihu-cli.exe"
    elif sys.platform == "darwin":
        installed = Path.home() / "Library/Application Support/zhihu-cli/current/zhihu-cli"
    else:
        data_home = os.environ.get("XDG_DATA_HOME") or Path.home() / ".local/share"
        installed = Path(data_home) / "zhihu-cli/current/zhihu-cli"
    if installed.is_absolute() and (found := _match_executable(str(installed))):
        return found

    if allow_virtual:
        return "zhihu-cli"

    raise ZhihuSourceError(
        "未找到知乎 CLI（zhihu-cli），请先安装或配置 ZHIHU_CLI_PATH。",
        code="CLI_NOT_FOUND",
        transport="cli",
    )


def _decode_stream(data: str | bytes) -> str:
    if isinstance(data, bytes):
        return data.decode("utf-8", errors="replace")
    return data


def _try_parse_json_object(text: str) -> dict[str, Any] | None:
    stripped = text.strip()
    if not stripped:
        return None
    try:
        parsed = json.loads(stripped)
        if isinstance(parsed, dict):
            return parsed
    except ValueError:
        pass
    for line in reversed(stripped.splitlines()):
        candidate = line.strip()
        if not candidate.startswith("{"):
            continue
        try:
            parsed = json.loads(candidate)
            if isinstance(parsed, dict):
                return parsed
        except ValueError:
            continue
    return None


def _raise_cli_error(
    returncode: int,
    stdout: str,
    stderr: str,
    *,
    secret: str | None = None,
) -> None:
    parsed = _try_parse_json_object(stdout) or _try_parse_json_object(stderr)
    if parsed is not None:
        if isinstance(parsed.get("error"), dict):
            err = parsed["error"]
            raw_code = str(err.get("code") or "").strip() or f"CLI_EXIT_{returncode}"
            raw_msg = _redact_secret(str(err.get("message") or "").strip(), secret)
            action_url = _valid_http_url(err.get("action_url"))
            label = _CLI_EXIT_LABELS.get(returncode)
            if raw_msg:
                message = f"{label}：{raw_msg}" if label else raw_msg
            else:
                message = _CLI_EXIT_FALLBACKS.get(returncode, f"知乎 CLI 执行失败（退出码 {returncode}）。")
            if action_url and action_url not in message:
                message = f"{message}（操作地址：{action_url}）"
            raise ZhihuSourceError(message, code=raw_code, transport="cli")
        if "Code" in parsed and parsed.get("Code") != 0:
            _raise_business_error(parsed.get("Code"), transport="cli")

    fallback = _CLI_EXIT_FALLBACKS.get(returncode, f"知乎 CLI 执行失败（退出码 {returncode}）。")
    raise ZhihuSourceError(fallback, code=f"CLI_EXIT_{returncode}", transport="cli")


async def _run_cli_subprocess(
    argv: Sequence[str],
    timeout: float,
    *,
    access_secret: str | None = None,
) -> tuple[int, str, str]:
    env: dict[str, str] | None = None
    if isinstance(access_secret, str) and access_secret.strip():
        env = dict(os.environ)
        env["ZHIHU_ACCESS_SECRET"] = access_secret.strip()

    try:
        proc = await asyncio.create_subprocess_exec(
            *argv,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=env,
        )
    except FileNotFoundError:
        raise ZhihuSourceError(
            "未找到知乎 CLI 可执行文件，请先安装或检查路径配置。",
            code="CLI_NOT_FOUND",
            transport="cli",
        ) from None
    except OSError:
        raise ZhihuSourceError(
            "无法启动知乎 CLI，请检查可执行文件路径与权限。",
            code="CLI_EXEC_ERROR",
            transport="cli",
        ) from None

    try:
        stdout_bytes, stderr_bytes = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except TimeoutError:
        try:
            proc.kill()
        except ProcessLookupError:
            pass
        try:
            await proc.communicate()
        except Exception:
            pass
        raise ZhihuSourceError(
            "知乎 CLI 搜索超时，请稍后重试。",
            code="TIMEOUT",
            transport="cli",
        ) from None

    returncode = proc.returncode if proc.returncode is not None else -1
    return returncode, _decode_stream(stdout_bytes), _decode_stream(stderr_bytes)


async def _search_via_cli(
    query: str,
    *,
    count: int,
    access_secret: str | None,
    cli_path: str | None,
    timeout: float,
    cli_runner: CliRunner | None,
) -> list[dict[str, str]]:
    binary = _resolve_cli_binary(cli_path, allow_virtual=cli_runner is not None)
    argv = [binary, "search", "zhihu", "--query", query, "--count", str(count)]

    if cli_runner is not None:
        try:
            returncode, raw_stdout, raw_stderr = await cli_runner(argv, timeout)
        except TimeoutError:
            raise ZhihuSourceError(
                "知乎 CLI 搜索超时，请稍后重试。",
                code="TIMEOUT",
                transport="cli",
            ) from None
        except ZhihuSourceError:
            raise
        except OSError:
            raise ZhihuSourceError(
                "无法执行知乎 CLI，请检查可执行文件路径与权限。",
                code="CLI_EXEC_ERROR",
                transport="cli",
            ) from None
        stdout = _decode_stream(raw_stdout)
        stderr = _decode_stream(raw_stderr)
    else:
        returncode, stdout, stderr = await _run_cli_subprocess(
            argv,
            timeout,
            access_secret=access_secret,
        )

    if returncode != 0:
        _raise_cli_error(returncode, stdout, stderr, secret=access_secret)

    try:
        payload = json.loads(stdout)
    except ValueError:
        raise ZhihuSourceError(
            "知乎 CLI 返回了无法解析的 JSON 输出。",
            code="INVALID_JSON",
            transport="cli",
        ) from None

    if isinstance(payload, dict) and payload.get("ok") is False and isinstance(payload.get("error"), dict):
        _raise_cli_error(1, stdout, stderr, secret=access_secret)

    return _parse_zhihu_payload(payload, transport="cli")


async def search_zhihu(
    query: str,
    transport: str = "http",
    *,
    count: int = DEFAULT_COUNT,
    access_secret: str | None = None,
    cli_path: str | None = None,
    timeout: float = 10.0,
    http_client: httpx.AsyncClient | None = None,
    cli_runner: CliRunner | None = None,
) -> list[dict[str, str]]:
    """Search Zhihu official index via HTTP API or ``zhihu-cli`` and return normalized excerpts.

    Each returned item always contains exactly four string fields:
    ``title``, ``author``, ``excerpt`` (explicitly prefixed as an excerpt, not full text),
    and ``url``.
    """
    normalized_query = _normalize_query(query)
    normalized_transport = _normalize_transport(transport)
    normalized_count = _normalize_count(count)
    normalized_timeout = _normalize_timeout(timeout)

    if normalized_transport == "http":
        return await _search_via_http(
            normalized_query,
            count=normalized_count,
            access_secret=access_secret,
            timeout=normalized_timeout,
            http_client=http_client,
        )

    return await _search_via_cli(
        normalized_query,
        count=normalized_count,
        access_secret=access_secret,
        cli_path=cli_path,
        timeout=normalized_timeout,
        cli_runner=cli_runner,
    )


__all__ = [
    "DEFAULT_AUTHOR",
    "DEFAULT_COUNT",
    "EMPTY_EXCERPT",
    "EXCERPT_PREFIX",
    "MAX_COUNT",
    "ZHIHU_SEARCH_ENDPOINT",
    "CliRunner",
    "ZhihuSourceError",
    "search_zhihu",
]
