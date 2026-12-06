"""Attach public Zhihu sources to a course through the normal grounding store."""
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, HttpUrl, ValidationError, field_validator

from ..grounding.document_store import SourceForm
from ..grounding.zhihu import EMPTY_EXCERPT, ZhihuSourceError, search_zhihu
from ..harness.course_workspace import CourseNotFoundError, CourseStateError, CourseWorkspace


class ZhihuMaterial(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    url: HttpUrl
    title: str = Field(default="", max_length=400)
    author: str | None = Field(default=None, max_length=160)
    excerpt: str = Field(min_length=1, max_length=20000)
    form: SourceForm

    @field_validator("url")
    @classmethod
    def public_content_url(cls, value: HttpUrl) -> HttpUrl:
        if (value.scheme != "https" or value.host not in {"zhihu.com", "www.zhihu.com", "zhuanlan.zhihu.com"}
                or value.username or value.password or value.port != 443 or value.path in {None, "/"}):
            raise ValueError("请输入知乎原帖的 HTTPS 链接。")
        return value


def create_zhihu_router(workspace: CourseWorkspace) -> APIRouter:
    router = APIRouter()
    runtime = workspace.runtime

    @router.get("/api/zhihu/search")
    async def search(query: str = Query(min_length=1, max_length=140),
                     transport: Literal["cli", "api"] = "cli") -> dict:
        if not query.strip():
            raise HTTPException(422, "请输入搜索词。")
        try:
            hits = await search_zhihu(query, transport,
                                      access_secret=runtime.settings.zhihu_access_secret.get_secret_value() or None,
                                      cli_path=runtime.settings.zhihu_cli_path or None)
        except ZhihuSourceError as exc:
            if exc.code in {"RATE_LIMITED", "30001", "30002", "CLI_EXIT_4"}:
                raise HTTPException(429, "知乎搜索已限流或额度已用尽，可粘贴原段。") from exc
            if exc.code in {"AUTH_REQUIRED", "AUTH_INVALID", "20001", "CLI_EXIT_3", "CLI_NOT_FOUND"}:
                raise HTTPException(503, "知乎搜索尚未就绪，请检查服务端的知乎 CLI 或开放平台凭据，也可粘贴原段。") from exc
            raise HTTPException(502, "知乎搜索暂不可用，可粘贴原段。") from exc
        results = []
        for hit in hits:
            if hit["excerpt"] == EMPTY_EXCERPT:
                continue
            try:
                results.append(ZhihuMaterial(**hit, form="summary"))
            except ValidationError:
                continue
        return {"results": results}

    @router.post("/api/courses/{course_id}/materials/zhihu")
    async def attach(course_id: str, material: ZhihuMaterial) -> dict:
        try:
            doc = workspace.attach_material(course_id, lambda: runtime.grounding.ingest_text(
                title=material.title or "知乎摘录", text=material.excerpt, source_url=str(material.url),
                source_kind="zhihu", author=material.author or None, source_form=material.form,
                tier="tier3" if material.form == "summary" else "tier1",
            ))
        except CourseNotFoundError as exc:
            raise HTTPException(404, str(exc)) from exc
        except CourseStateError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"doc_id": doc.doc_id, "title": doc.title, "chunk_count": len(doc.chunks)}

    return router
