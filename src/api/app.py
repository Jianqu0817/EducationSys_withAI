"""FastAPI AG-UI SSE server exposing LearningHarnessRuntime, Memory, and Grounding APIs."""

from __future__ import annotations

import json
import re
import sys
from contextlib import asynccontextmanager
from email import policy
from email.parser import BytesParser
from io import BytesIO
from pathlib import Path
from typing import Any, AsyncIterator, Literal
from urllib.parse import urlsplit
from uuid import uuid4

from dotenv import set_key
from fastapi import Depends, FastAPI, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError
from pypdf.errors import PyPdfError

from ..agents.designer import BlueprintCompilationError, CoursePlanExhaustedError
from ..agents.intake import IntakeDecisionError
from ..agents.practitioner import PracticeProtocolError

from ..grounding.document_store import EmptyMaterialError, SensitivePathError
from ..grounding.research import ResearchUnavailableError
from ..harness.course_workspace import OPENING, CourseNotFoundError, CourseStateError, CourseWorkspace
from ..harness.models.learner_state import InsightCategory
from ..harness.models.lesson_blueprint import ControlMode, PracticePreference, ScenarioType, TargetDepth
from ..harness.output_filter import sanitize_user_text
from ..harness.personas import DEFAULT_PERSONA, DEFAULT_SCENE, PresentationChoiceError
from ..harness.projection import learner_blueprint, project_view
from ..harness.providers.base import ProviderConfigError
from ..harness.providers.registry import HarnessSettings
from ..harness.runtime import LearningHarnessRuntime, LessonProgressError, SessionBusyError, SessionNotFoundError
from ..grounding.tts_minimax import MINIMAX_ENDPOINTS
from .mock_scenario import stream_mock_paper_events
from .routes_pdf import create_pdf_router
from .routes_audio import create_audio_router


class CreateSessionRequest(BaseModel):
    topic: str
    learner_id: str = "default_learner"
    scenario: ScenarioType = "paper"
    target_depth: TargetDepth = "apply"
    control_mode: ControlMode = "guided"
    persona_id: str = DEFAULT_PERSONA
    scene_id: str = DEFAULT_SCENE
    practice_preference: PracticePreference | None = None
    source_doc_ids: list[str] = Field(default_factory=list)
    display_name: str = "Learner"
    background: str = ""


class CreatePracticeRequest(BaseModel):
    source_session_id: str | None = None
    topic: str = ""
    learner_id: str = "default_learner"
    persona_id: str = DEFAULT_PERSONA


class PrepareIntakeRequest(BaseModel):
    persona_id: str
    scene_id: str


class SubmitTurnRequest(BaseModel):
    message: str = Field(..., min_length=1)


class SideChatRequest(BaseModel):
    question: str = Field(..., min_length=1)
    selected_quote: str | None = None
    anchor_message_id: str | None = None


class ControlModeRequest(BaseModel):
    control_mode: ControlMode


class UpdateProfileRequest(BaseModel):
    display_name: str | None = None
    background: str | None = None
    target_depth: TargetDepth | None = None
    preferred_control_mode: ControlMode | None = None
    practice_preference: PracticePreference | None = None
    pace_preference: str | None = None
    cognitive_style_summary: str | None = None
    style_notes: list[str] | None = None


class CreateInsightRequest(BaseModel):
    category: InsightCategory = "preference"
    summary: str = Field(..., min_length=1)
    evidence_quote: str = "(user-added)"
    confidence: float = Field(default=0.95, ge=0.0, le=1.0)
    pinned: bool = True


class UpdateInsightRequest(BaseModel):
    summary: str | None = None
    pinned: bool | None = None


class CourseResearchRequest(BaseModel):
    query: str = Field(min_length=1)
    prefer_academic: bool = True
    max_sources: int = Field(default=5, ge=1, le=5)


class GroundingIngestRequest(BaseModel):
    title: str = "Untitled Source"
    text: str | None = None
    file_path: str | None = None


class PresentationSettings(BaseModel):
    theme: Literal["light", "dark"] = "light"
    font_scale: float = Field(default=1.0, ge=0.9, le=1.3)
    default_persona_id: str = "zhipu_xiaoz"
    default_scene_id: str = "clean_white"
    tts_enabled: bool = False
    sfx_enabled: bool = False
    white_noise: bool = False
    speech_volume: float = Field(default=0.8, ge=0, le=1)
    speech_muted: bool = False


class SettingsPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    theme: Literal["light", "dark"] | None = None
    font_scale: float | None = Field(default=None, ge=0.9, le=1.3)
    default_persona_id: str | None = None
    default_scene_id: str | None = None
    tts_enabled: bool | None = None
    sfx_enabled: bool | None = None
    white_noise: bool | None = None
    speech_volume: float | None = Field(default=None, ge=0, le=1)
    speech_muted: bool | None = None
    llm_model: str | None = Field(default=None, min_length=1)
    llm_strong_model: str | None = None
    llm_cheap_model: str | None = None
    llm_vision_model: str | None = None
    llm_base_url: str | None = None
    lh_anthropic_max_tokens: int | None = Field(default=None, ge=1)
    llm_api_key: SecretStr | None = None
    anthropic_api_key: SecretStr | None = None
    minimax_api_key: SecretStr | None = None
    minimax_group_id: str | None = None
    minimax_base_url: str | None = None
    minimax_tts_model: str | None = Field(default=None, min_length=1)
    minimax_voice_id: str | None = None
    minimax_persona_voice_ids: dict[str, str] | None = None


_MODEL_SETTINGS = (
    "llm_model", "llm_strong_model", "llm_cheap_model", "llm_vision_model", "llm_base_url", "lh_anthropic_max_tokens",
    "minimax_group_id", "minimax_base_url", "minimax_tts_model", "minimax_voice_id", "minimax_persona_voice_ids",
)
_KEY_SETTINGS = ("llm_api_key", "anthropic_api_key", "minimax_api_key")
_LOOPBACK_ORIGIN = r"^https?://(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$"


_MAX_UPLOAD_BYTES = 25 * 1024 * 1024
_UPLOAD_BODY_LIMIT = _MAX_UPLOAD_BYTES + 64 * 1024
_UPLOAD_EXTENSIONS = {".pdf", ".md", ".txt"}
_MULTIPART_UPLOAD_SCHEMA = {
    "requestBody": {
        "required": True,
        "content": {"multipart/form-data": {"schema": {
            "type": "object",
            "required": ["file"],
            "properties": {
                "file": {"type": "string", "format": "binary"},
                "course_id": {"type": "string"},
                "session_id": {"type": "string"},
            },
        }}},
    },
}


async def _read_grounding_upload(request: Request) -> tuple[UploadFile, dict[str, str]]:
    content_type = request.headers.get("content-type", "")
    if content_type.split(";", 1)[0].strip().lower() != "multipart/form-data":
        raise HTTPException(415, "请使用 multipart/form-data 上传资料。")

    # Keep the file and its MIME envelope bounded without an optional multipart dependency.
    prefix = f"Content-Type: {content_type}\r\n\r\n".encode("latin-1")
    body = bytearray(prefix)
    async for chunk in request.stream():
        if len(body) + len(chunk) > len(prefix) + _UPLOAD_BODY_LIMIT:
            raise HTTPException(413, "资料不能超过 25 MB。")
        body.extend(chunk)
    multipart = BytesParser(policy=policy.default).parsebytes(body)
    if not multipart.is_multipart() or multipart.defects:
        raise HTTPException(400, "上传表单格式不正确。")

    file: tuple[str, bytes] | None = None
    fields: dict[str, str] = {}
    for part in multipart.iter_parts():
        name = part.get_param("name", header="content-disposition")
        if name not in ("file", "course_id", "session_id"):
            continue
        payload = part.get_payload(decode=True)
        filename = part.get_filename()
        if part.get_content_disposition() != "form-data" or payload is None:
            raise HTTPException(400, "上传表单格式不正确。")
        if name == "file":
            if file is not None or not filename:
                raise HTTPException(400, "请上传一份资料。")
            if len(payload) > _MAX_UPLOAD_BYTES:
                raise HTTPException(413, "资料不能超过 25 MB。")
            title = filename.replace("\\", "/").rsplit("/", 1)[-1].strip()
            file = title, payload
        else:
            if name in fields or filename is not None:
                raise HTTPException(400, "上传表单格式不正确。")
            try:
                fields[name] = payload.decode("utf-8").strip()
            except UnicodeDecodeError as exc:
                raise HTTPException(400, "上传表单格式不正确。") from exc
    if file is None:
        raise HTTPException(400, "请上传一份资料。")
    title, payload = file
    return UploadFile(file=BytesIO(payload), filename=title, size=len(payload)), fields


def _public_base_url(value: str) -> str:
    """A provider endpoint is public configuration, but URL credentials are not."""
    if not value:
        return ""
    try:
        url = urlsplit(value)
        if url.scheme in ("http", "https") and url.hostname and not (
            url.username is not None or url.password is not None or url.query or url.fragment
        ):
            return value
    except ValueError:
        pass
    return ""


def _local_settings_request(request: Request) -> None:
    origin = request.headers.get("origin")
    if request.url.hostname not in ("127.0.0.1", "localhost", "::1") or (
        origin is not None and not re.fullmatch(_LOOPBACK_ORIGIN, origin)
    ):
        raise HTTPException(403, "请从本机工作台管理设置。")


def _static_file(root: Path, path: str) -> Path | None:
    file = (root / path).resolve()
    return file if file.is_relative_to(root.resolve()) and file.is_file() else None


def create_app(
    *,
    runtime: LearningHarnessRuntime | None = None,
    settings: HarnessSettings | None = None,
    force_fake: bool = False,
) -> FastAPI:
    """Create FastAPI application backed by a LearningHarnessRuntime."""
    rt = runtime or LearningHarnessRuntime(settings=settings, force_fake=force_fake)
    workspace = CourseWorkspace(rt)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        rt.jobs.reconcile_pending_jobs()
        yield

    app = FastAPI(
        lifespan=lifespan,
        title="EducationSys_withAI Learning Harness API",
        version="0.1.0",
        description="AG-UI SSE streaming runtime, 4-layer Learner Memory, and Tier 1 Grounding API.",
    )
    app.state.runtime = rt
    app.include_router(create_pdf_router(rt))
    app.include_router(create_audio_router(rt.settings, rt.data_dir), dependencies=[Depends(_local_settings_request)])

    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=_LOOPBACK_ORIGIN,
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    async def health() -> dict[str, Any]:
        return {
            "status": "ok",
            "fake_provider": rt.registry.force_fake,
            "data_dir": str(rt.data_dir),
            "kb_cards_indexed": len(rt.kb_loader.get_index()),
        }

    @app.get("/api/personas")
    async def personas() -> dict[str, Any]:
        return rt.personas.public_view()

    # -------- Local Workbench Configuration --------
    preferences_file = rt.data_dir / "settings.json"
    dotenv_file = Path.cwd() / ".env"

    def read_preferences() -> PresentationSettings:
        if not preferences_file.is_file():
            return PresentationSettings()
        return PresentationSettings.model_validate_json(preferences_file.read_text(encoding="utf-8"))

    def settings_view() -> dict[str, Any]:
        models = {key: getattr(rt.settings, key) for key in _MODEL_SETTINGS}
        models["llm_base_url"] = _public_base_url(models["llm_base_url"])
        return {
            **read_preferences().model_dump(),
            **models,
            **{f"has_{key}": bool(getattr(rt.settings, key)) for key in _KEY_SETTINGS},
            "fake_provider": rt.registry.force_fake,
        }

    @app.get("/api/settings")
    async def get_settings(request: Request) -> dict[str, Any]:
        _local_settings_request(request)
        return settings_view()

    @app.patch("/api/settings")
    async def patch_settings(request: Request) -> dict[str, Any]:
        _local_settings_request(request)
        try:
            patch = SettingsPatch.model_validate(await request.json())
        except ValueError:
            # Do not let validation errors echo credential input.
            raise HTTPException(422, "设置格式不正确。") from None

        updates = patch.model_dump(exclude_none=True)
        if updates.get("llm_base_url") and not _public_base_url(updates["llm_base_url"]):
            raise HTTPException(422, "模型服务地址须为 HTTP(S) URL，不能包含凭据、查询或片段。")
        if "minimax_base_url" in updates and updates["minimax_base_url"] not in MINIMAX_ENDPOINTS:
            raise HTTPException(422, "请选择 MiniMax 国内或国际服务节点。")
        previous = read_preferences()
        prefs = {key: updates[key] for key in PresentationSettings.model_fields if key in updates}
        updated = previous.model_copy(update=prefs)
        try:
            rt.personas.check_choice(
                updated.default_persona_id,
                updated.default_scene_id,
            )
        except PresentationChoiceError:
            raise HTTPException(422, "请选择已安装的教师和课堂背景。") from None

        try:
            for key in (*_MODEL_SETTINGS, *_KEY_SETTINGS):
                if key not in updates:
                    continue
                value = updates[key]
                if key in _KEY_SETTINGS:
                    persisted = value.get_secret_value()
                elif key == "minimax_persona_voice_ids":
                    value = {persona: voice.strip() for persona, voice in value.items() if voice.strip()}
                    persisted = json.dumps(value, ensure_ascii=False)
                else:
                    persisted = str(value)
                set_key(dotenv_file, key.upper(), persisted, encoding="utf-8")
                setattr(rt.settings, key, value)
            if prefs:
                temporary = preferences_file.with_suffix(".tmp")
                fields = updated.model_fields_set | {"theme", "font_scale", "default_persona_id", "default_scene_id"}
                temporary.write_text(updated.model_dump_json(include=fields, indent=2) + "\n", encoding="utf-8")
                temporary.replace(preferences_file)
        except OSError:
            raise HTTPException(500, "无法写入本机设置。") from None
        return settings_view()

    # -------- Course Intake --------
    @app.post("/api/courses/intake")
    async def new_course_intake() -> dict[str, Any]:
        course_id = workspace.new_course()
        return {"course_id": course_id, "opening": OPENING, "view": workspace.view(course_id)}

    @app.get("/api/courses/intake/{course_id}")
    async def get_course_intake(course_id: str) -> dict[str, Any]:
        try:
            return workspace.view(course_id)
        except CourseNotFoundError as exc:
            raise HTTPException(404, str(exc)) from exc

    @app.post("/api/courses/intake/{course_id}/messages")
    async def send_course_intake_message(course_id: str, req: SubmitTurnRequest) -> dict[str, Any]:
        if not req.message.strip():
            raise HTTPException(422, "请先写下想说的内容。")
        try:
            await workspace.send(course_id, req.message, intake_only=True)
        except CourseNotFoundError as exc:
            raise HTTPException(404, str(exc)) from exc
        except CourseStateError as exc:
            raise HTTPException(409, str(exc)) from exc
        except ProviderConfigError as exc:
            raise HTTPException(503, str(exc)) from exc
        except IntakeDecisionError as exc:
            raise HTTPException(502, str(exc)) from exc
        view = workspace.view(course_id)
        return {"view": view, "decision": view["decision"]}

    @app.post("/api/courses/intake/{course_id}/prepare")
    async def prepare_course_intake(course_id: str, req: PrepareIntakeRequest | None = None) -> dict[str, Any]:
        prefs = read_preferences()
        try:
            session_id = await workspace.prepare(
                course_id, persona_id=req.persona_id if req else prefs.default_persona_id,
                scene_id=req.scene_id if req else prefs.default_scene_id,
            )
        except PresentationChoiceError as exc:
            raise HTTPException(422, str(exc)) from exc
        except CourseNotFoundError as exc:
            raise HTTPException(404, str(exc)) from exc
        except CourseStateError as exc:
            raise HTTPException(409, str(exc)) from exc
        except (ResearchUnavailableError, ProviderConfigError) as exc:
            raise HTTPException(503, str(exc)) from exc
        except BlueprintCompilationError as exc:
            raise HTTPException(502, str(exc)) from exc
        session, blueprint = rt.get_session(session_id)
        return {"session_id": session_id, "session": session.model_dump(mode="json"),
                "blueprint": learner_blueprint(blueprint)}

    # -------- Sessions & Turns --------
    @app.post("/api/sessions")
    async def create_session(req: CreateSessionRequest) -> dict[str, Any]:
        try:
            session, blueprint = await rt.create_session(**req.model_dump())
        except (PresentationChoiceError, ValidationError) as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        plan = rt.sqlite_store.get_course_plan(blueprint.plan_id)
        return {"session": session.model_dump(mode="json"), "blueprint": learner_blueprint(blueprint),
                "course_plan": plan.model_dump(mode="json") if plan else None}

    @app.post("/api/sessions/practice")
    async def practice_session(req: CreatePracticeRequest) -> dict[str, Any]:
        try:
            session, blueprint, problem = await rt.create_practice_session(**req.model_dump())
        except SessionNotFoundError as exc:
            raise HTTPException(404, "找不到来源课堂。") from exc
        except (LessonProgressError, PresentationChoiceError) as exc:
            raise HTTPException(422, str(exc)) from exc
        except PracticeProtocolError as exc:
            raise HTTPException(502, str(exc)) from exc
        return {"session": session.model_dump(mode="json"), "blueprint": learner_blueprint(blueprint), "problem": problem}

    @app.post("/api/sessions/{session_id}/next-lesson")
    async def next_lesson(session_id: str) -> dict[str, Any]:
        try:
            session, blueprint, plan = await rt.create_next_lesson(session_id)
        except SessionNotFoundError as exc:
            raise HTTPException(404, "找不到来源课堂。") from exc
        except (LessonProgressError, CoursePlanExhaustedError) as exc:
            raise HTTPException(409, str(exc)) from exc
        except BlueprintCompilationError as exc:
            raise HTTPException(502, str(exc)) from exc
        view = learner_blueprint(blueprint)
        return {"session": session.model_dump(mode="json"), "blueprint": view,
                "adaptation_diff": view["adaptation_diff"], "course_plan": plan.model_dump(mode="json")}

    @app.get("/api/sessions/{session_id}/homework-pack")
    async def homework(session_id: str) -> dict[str, Any]:
        try:
            return await rt.generate_homework_pack(session_id)
        except LessonProgressError as exc:
            raise HTTPException(409, str(exc)) from exc
        except SessionNotFoundError as exc:
            raise HTTPException(404, "找不到课堂。") from exc
        except PracticeProtocolError as exc:
            raise HTTPException(502, str(exc)) from exc

    @app.get("/api/sessions")
    async def list_sessions() -> dict[str, Any]:
        sessions = rt.sqlite_store.list_sessions()
        return {"sessions": [s.model_dump(mode="json") for s in sessions]}

    @app.get("/api/sessions/{session_id}")
    async def get_session(session_id: str) -> dict[str, Any]:
        try:
            session, blueprint = rt.get_session(session_id)
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
        messages = rt.jsonl_store.read_messages(session_id)
        side_chats = rt.jsonl_store.read_side_chats(session_id)
        view = project_view(
            session=session,
            blueprint=blueprint,
            messages=messages,
            side_chats=side_chats,
        )
        if session.kind == "practice":
            view["problem"] = rt.practitioner.active_problem(session)
        elif blueprint.plan_id:
            view["course_plan"] = rt.sqlite_store.get_course_plan(blueprint.plan_id)
        view["usage"] = rt.sqlite_store.get_session_usage_summary(session_id)
        return view

    @app.patch("/api/sessions/{session_id}/mode")
    async def update_mode(session_id: str, req: ControlModeRequest) -> dict[str, Any]:
        try:
            updated = rt.update_control_mode(session_id, req.control_mode)
            return {"session": updated.model_dump(mode="json")}
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

    @app.post("/api/sessions/{session_id}/turns", status_code=202)
    async def submit_turn(session_id: str, req: SubmitTurnRequest) -> dict[str, Any]:
        try:
            turn_id = await rt.submit_turn(session_id, req.message)
            return {"session_id": session_id, "turn_id": turn_id, "status": "accepted"}
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
        except SessionBusyError as exc:
            raise HTTPException(status_code=409, detail=str(exc))

    @app.get("/api/sessions/{session_id}/stream")
    async def stream_session(
        session_id: str,
        after_seq: int = Query(default=0, ge=0),
        stop_on_terminal: bool = Query(default=True),
        include_internal: bool = Query(default=False),
    ) -> StreamingResponse:
        try:
            rt.get_session(session_id)
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

        async def event_gen():
            async for ev in rt.subscribe_stream(
                session_id, after_seq=after_seq, stop_on_terminal=stop_on_terminal, include_internal=include_internal
            ):
                yield f"id: {ev.seq}\nevent: {ev.type}\ndata: {ev.model_dump_json()}\n\n"

        return StreamingResponse(event_gen(), media_type="text/event-stream")

    @app.post("/api/sessions/{session_id}/abort")
    async def abort_turn(session_id: str) -> dict[str, Any]:
        aborted = await rt.abort_turn(session_id)
        return {"session_id": session_id, "aborted": aborted}

    # -------- Non-Blocking Side Questions --------
    @app.post("/api/sessions/{session_id}/side-chats")
    async def create_side_chat(session_id: str, req: SideChatRequest) -> dict[str, Any]:
        try:
            ex = await rt.ask_side_question(
                session_id,
                req.question,
                selected_quote=req.selected_quote,
                anchor_message_id=req.anchor_message_id,
            )
            return {"exchange": {**ex.model_dump(mode="json"), "answer": sanitize_user_text(ex.answer)}}
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
        except LessonProgressError as exc:
            raise HTTPException(409, str(exc)) from exc

    @app.get("/api/sessions/{session_id}/side-chats")
    async def list_side_chats(session_id: str) -> dict[str, Any]:
        try:
            rt.get_session(session_id)
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
        items = rt.jsonl_store.read_side_chats(session_id)
        return {"side_chats": [{**s.model_dump(mode="json"), "answer": sanitize_user_text(s.answer)} for s in items]}

    # -------- Post-Session Assessment, Memory Consolidation & Compaction --------
    @app.post("/api/sessions/{session_id}/assess")
    async def assess_session(session_id: str, wait: bool = Query(default=False)) -> dict[str, Any]:
        try:
            rt.get_session(session_id)
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")
        try:
            j_assess, j_mem = await rt.run_assessment_and_memory(session_id)
        except LessonProgressError as exc:
            raise HTTPException(409, str(exc)) from exc
        if wait:
            j_assess = await rt.jobs.await_job(j_assess.job_id) or j_assess
            j_mem = await rt.jobs.await_job(j_mem.job_id) or j_mem
        return {
            "assessment_job": j_assess.model_dump(mode="json"),
            "memory_job": j_mem.model_dump(mode="json"),
        }

    @app.get("/api/sessions/{session_id}/reports")
    async def list_reports(session_id: str) -> dict[str, Any]:
        reports = rt.sqlite_store.list_assessment_reports(session_id)
        return {"reports": [r.model_dump(mode="json") for r in reports]}

    @app.post("/api/sessions/{session_id}/compact")
    async def compact_session(session_id: str) -> dict[str, Any]:
        try:
            cid = await rt.force_compact(session_id)
            return {"session_id": session_id, "compaction_id": cid}
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail=f"Session '{session_id}' not found")

    # -------- 4-Layer Transparent Learner Memory --------
    @app.get("/api/learners/{learner_id}/reviews/due")
    async def due_reviews(learner_id: str, topic: str = "", limit: int = Query(3, ge=1)) -> dict[str, Any]:
        reviews = rt.sqlite_store.list_due_reviews(learner_id, topic=topic, limit=limit)
        return {"reviews": [concept.model_dump(mode="json") for concept in reviews]}

    @app.get("/api/learners/{learner_id}/memory")
    async def get_learner_memory(learner_id: str) -> dict[str, Any]:
        state = rt.sqlite_store.get_full_learner_state(learner_id)
        return state.model_dump(mode="json")

    @app.patch("/api/learners/{learner_id}/memory/profile")
    async def update_learner_profile(learner_id: str, req: UpdateProfileRequest) -> dict[str, Any]:
        patch = {k: v for k, v in req.model_dump().items() if v is not None}
        try:
            updated = rt.sqlite_store.update_profile(learner_id, patch)
        except ValidationError as exc:
            raise HTTPException(422, exc.errors(include_input=False)[0]["msg"]) from exc
        return {"profile": updated.model_dump(mode="json")}

    @app.post("/api/learners/{learner_id}/memory/insights")
    async def add_learner_insight(learner_id: str, req: CreateInsightRequest) -> dict[str, Any]:
        ins = rt.sqlite_store.add_user_insight(
            learner_id,
            category=req.category,
            summary=req.summary,
            evidence_quote=req.evidence_quote,
            confidence=req.confidence,
            pinned=req.pinned,
            user_edited=True,
        )
        return {"insight": ins.model_dump(mode="json")}

    @app.patch("/api/learners/{learner_id}/memory/insights/{insight_id}")
    async def patch_learner_insight(
        learner_id: str, insight_id: str, req: UpdateInsightRequest
    ) -> dict[str, Any]:
        updated = rt.sqlite_store.update_user_insight(
            learner_id, insight_id, summary=req.summary, pinned=req.pinned
        )
        if updated is None:
            raise HTTPException(status_code=404, detail="Insight not found")
        return {"insight": updated.model_dump(mode="json")}

    @app.delete("/api/learners/{learner_id}/memory/insights/{insight_id}")
    async def delete_learner_insight(learner_id: str, insight_id: str) -> dict[str, Any]:
        ok = rt.sqlite_store.delete_user_insight(learner_id, insight_id)
        if not ok:
            raise HTTPException(status_code=404, detail="Insight not found")
        return {"deleted": True, "insight_id": insight_id}

    @app.post("/api/sessions/{session_id}/research")
    async def research_session(session_id: str, req: CourseResearchRequest) -> dict[str, Any]:
        try:
            session, _ = rt.get_session(session_id)
            dossier = await rt.research_for_course(
                session_id, req.query, session.topic, prefer_academic=req.prefer_academic, max_sources=req.max_sources
            )
        except SessionNotFoundError:
            raise HTTPException(status_code=404, detail="Session not found")
        except ResearchUnavailableError as exc:
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        return dossier.model_dump(mode="json")

    # -------- Tier 1 Grounding --------
    @app.post("/api/grounding/ingest")
    async def ingest_grounding(req: GroundingIngestRequest) -> dict[str, Any]:
        try:
            if req.file_path:
                doc = rt.grounding.ingest_file(req.file_path, title=req.title)
            elif req.text:
                doc = rt.grounding.ingest_text(title=req.title, text=req.text)
            else:
                raise HTTPException(status_code=400, detail="Provide either text or file_path.")
            return {"doc_id": doc.doc_id, "title": doc.title, "chunk_count": len(doc.chunks)}
        except SensitivePathError as exc:
            raise HTTPException(status_code=403, detail=str(exc))
        except FileNotFoundError as exc:
            raise HTTPException(status_code=404, detail=str(exc))

    @app.post("/api/grounding/upload", openapi_extra=_MULTIPART_UPLOAD_SCHEMA)
    async def upload_grounding(request: Request) -> dict[str, Any]:
        file, fields = await _read_grounding_upload(request)
        try:
            title = file.filename or ""
            suffix = Path(title).suffix.lower()
            if suffix not in _UPLOAD_EXTENSIONS:
                raise HTTPException(415, "请选择 PDF、Markdown 或 TXT 材料。")
            course_id, session_id = fields.get("course_id"), fields.get("session_id")
            if course_id and session_id and course_id != session_id:
                raise HTTPException(400, "只可绑定一门课程或课堂。")
            target_id = session_id or course_id
            target_workspace = workspace
            if session_id:
                session = rt.sqlite_store.get_session(session_id)
                if session is None:
                    raise HTTPException(404, "找不到课堂。")
                if session.learner_id != workspace.learner_id:
                    target_workspace = CourseWorkspace(rt, learner_id=session.learner_id)

            uploads_dir = rt.data_dir / "uploads"
            uploads_dir.mkdir(parents=True, exist_ok=True)
            path = uploads_dir / f"{uuid4().hex}{suffix}"
            path.write_bytes(await file.read())
        finally:
            await file.close()
        try:
            if target_id:
                # attach resolves the target and holds the course edit lock before ingesting.
                doc = target_workspace.attach(target_id, path, title=title)
            else:
                doc = rt.grounding.ingest_file(path, title=title, require_text=True)
        except CourseNotFoundError as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(404, str(exc)) from exc
        except CourseStateError as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(409, str(exc)) from exc
        except SensitivePathError as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(403, str(exc)) from exc
        except EmptyMaterialError as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(422, str(exc)) from exc
        except (PyPdfError, ValueError) as exc:
            path.unlink(missing_ok=True)
            raise HTTPException(422, "无法读取资料中的文字，请检查文件。") from exc
        return {"doc_id": doc.doc_id, "title": doc.title, "chunk_count": len(doc.chunks)}

    @app.get("/api/grounding/{doc_id}")
    async def get_grounding(doc_id: str) -> dict[str, Any]:
        doc = rt.grounding.get_document(doc_id)
        if doc is None:
            raise HTTPException(status_code=404, detail=f"Document '{doc_id}' not found")
        return doc.model_dump(mode="json")

    # -------- Frontend Parallel Mock Stream --------
    @app.get("/api/mock/stream")
    async def mock_stream(delay_ms: int = Query(default=60, ge=0, le=1000)) -> StreamingResponse:
        async def gen():
            async for ev in stream_mock_paper_events(delay_sec=delay_ms / 1000.0):
                yield f"id: {ev.seq}\nevent: {ev.type}\ndata: {ev.model_dump_json()}\n\n"

        return StreamingResponse(gen(), media_type="text/event-stream")

    # Register the build and persona overrides after every API route.
    web_root = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parents[2])) / "web"
    dist = web_root / "dist"
    public_assets = web_root / "public" / "assets"
    user_personas = rt.data_dir / "personas"

    @app.get("/assets/{path:path}", include_in_schema=False)
    async def web_asset(path: str) -> FileResponse:
        if path.startswith("personas/"):
            persona_path = path.removeprefix("personas/")
            suffix = Path(persona_path).suffix.lower()
            if not any(part.startswith(".") for part in Path(persona_path).parts) and suffix in (
                ".json", ".webp", ".png", ".jpg", ".jpeg", ".gif", ".avif", ".svg",
            ):
                override = _static_file(user_personas, persona_path)
                if override is not None:
                    return FileResponse(
                        override, headers={"Cache-Control": "no-cache", "Content-Security-Policy": "sandbox",
                                           "X-Content-Type-Options": "nosniff"},
                    )
        file = _static_file(public_assets, path) or _static_file(dist / "assets", path)
        if file is None:
            raise HTTPException(404, "Asset not found")
        return FileResponse(file)

    @app.get("/", include_in_schema=False)
    @app.get("/{path:path}", include_in_schema=False)
    async def workbench(path: str = "") -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "API route not found")
        index = dist / "index.html"
        if not index.is_file():
            raise HTTPException(404, "前端尚未构建，请在 web 目录运行 npm run build。")
        return FileResponse((_static_file(dist, path) if path else None) or index)

    return app


app = create_app()
