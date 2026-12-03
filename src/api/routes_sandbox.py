"""Local approval routes and server-derived performance evidence for the classroom sandbox."""

from __future__ import annotations

from contextlib import contextmanager
from typing import TYPE_CHECKING, Iterator

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from ..harness.models.assessment_report import ProposedMasteryUpdate
from ..harness.models.session import SessionState
from ..harness.models.ui_events import CommandApprovalPayload, EvidenceLoggedPayload, UIEvent
from ..harness.sandbox import SandboxExercise, SandboxPermissionError, SandboxResult

if TYPE_CHECKING:
    from ..harness.runtime import LearningHarnessRuntime


class SandboxRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BindWorkspace(SandboxRequest):
    workspace_dir: str = Field(min_length=1, max_length=1024)


class RequestCommand(SandboxRequest):
    command: str = Field(min_length=1, max_length=200)
    cwd: str = Field(default=".", min_length=1, max_length=1024)
    pattern: str | None = Field(default=None, min_length=1, max_length=255)
    max_results: int | None = Field(default=None, strict=True, ge=1, le=64)
    rel_path: str | None = Field(default=None, min_length=1, max_length=1024)
    start_line: int | None = Field(default=None, strict=True, ge=1)
    limit: int | None = Field(default=None, strict=True, ge=1, le=150)


class ApprovalToken(SandboxRequest):
    approval_token: str = Field(min_length=1, max_length=128)


class ApproveCommand(ApprovalToken):
    prediction: str | None = Field(default=None, max_length=255)


class CodeSubmission(SandboxRequest):
    block_id: str = Field(min_length=1, max_length=128)
    code: str = Field(min_length=1, max_length=4096)


class CommandSubmission(SandboxRequest):
    receipt_id: str = Field(min_length=1, max_length=128)


@contextmanager
def _sandbox_request() -> Iterator[None]:
    try:
        yield
    except SandboxPermissionError as exc:
        raise HTTPException(403, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc


def _active_exercise(events: list[UIEvent], block_id: str) -> tuple[UIEvent, SandboxExercise]:
    private_events: dict[str, UIEvent] = {}
    cleared_pages = set()
    for event in reversed(events):
        payload = event.payload
        if event.is_internal and payload.get("kind") == "sandbox_exercise" and payload.get("block_id") == block_id:
            private_events[payload["board_event_id"]] = event
        if event.type != "whiteboard_patch":
            continue
        page = payload.get("page_id")
        if payload.get("action") == "clear_page":
            cleared_pages.add(page)
        block = payload.get("block") or {}
        if block.get("element_id") != block_id:
            continue
        registration = private_events.get(event.event_id)
        if page not in cleared_pages and block.get("kind") == "code_sandbox" and registration:
            return event, SandboxExercise.model_validate(registration.payload["exercise"])
        break
    raise HTTPException(404, "本课找不到可提交的代码练习。")


def _record_evidence(
    rt: LearningHarnessRuntime,
    session: SessionState,
    events: list[UIEvent],
    evidence_turn_id: str,
    update: ProposedMasteryUpdate,
) -> bool:
    if any(event.type == "evidence_logged" and event.turn_id == evidence_turn_id for event in events):
        return False
    decision, _ = rt.sqlite_store.apply_gated_mastery_update(
        session.learner_id, update, session_id=session.session_id, turn_id=evidence_turn_id, topic=session.topic,
    )
    payload = EvidenceLoggedPayload(
        concept_id=update.concept_id, concept_name=update.concept_name, requested_status=update.proposed_status,
        final_status=decision.final_status, evidence_type=update.evidence_type, evidence_quote=update.evidence_quote,
        gate_passed=decision.gate_passed, gate_reason=decision.reason,
    )
    rt._append_event(session.session_id, evidence_turn_id, "evidence_logged", payload.model_dump(mode="json"))
    return True


def _record_feedback(
    rt: LearningHarnessRuntime,
    session: SessionState,
    events: list[UIEvent],
    key: str,
    identifier: str,
    result: SandboxResult,
) -> None:
    feedback = {
        "kind": "sandbox_feedback", key: identifier, "verified": result.verified,
        "passed": result.passed, "total": result.total,
    }
    previous = next(
        (event.payload for event in reversed(events) if event.is_internal
         and event.payload.get("kind") == "sandbox_feedback"),
        None,
    )
    if previous != feedback:
        rt._append_event(session.session_id, None, "internal_thought", feedback)


def _same_workspace_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin is not None and origin != f"{request.url.scheme}://{request.url.netloc}":
        raise HTTPException(403, "请在当前本机课堂中管理目录和命令审批。")


def create_sandbox_router(rt: LearningHarnessRuntime) -> APIRouter:
    router = APIRouter(prefix="/api/sessions/{session_id}", dependencies=[Depends(_same_workspace_origin)])
    sandbox = rt.sandbox

    def session_for(session_id: str) -> SessionState:
        session = rt.sqlite_store.get_session(session_id)
        if session is None:
            raise HTTPException(404, "找不到这门课程。")
        return session

    @router.get("/sandbox/workspace")
    async def get_workspace(session_id: str) -> dict[str, str | None]:
        session_for(session_id)
        return {"workspace_dir": sandbox.workspace(session_id)}

    @router.put("/sandbox/workspace")
    async def bind_workspace(session_id: str, request: BindWorkspace) -> dict[str, str | None]:
        session_for(session_id)
        with _sandbox_request():
            return {"workspace_dir": await run_in_threadpool(sandbox.bind, session_id, request.workspace_dir)}

    @router.delete("/sandbox/workspace")
    async def unbind_workspace(session_id: str) -> dict[str, str | None]:
        session_for(session_id)
        sandbox.unbind(session_id)
        return {"workspace_dir": None}

    @router.get("/sandbox/pending")
    async def pending_commands(session_id: str, response: Response) -> dict[str, list[dict[str, str | int]]]:
        session_for(session_id)
        response.headers["Cache-Control"] = "no-store"
        return {"pending": sandbox.pending(session_id)}

    @router.post("/sandbox/request-command")
    async def request_command(
        session_id: str, request: RequestCommand, response: Response,
    ) -> dict[str, str | int]:
        session_for(session_id)
        with _sandbox_request():
            preview = await run_in_threadpool(
                sandbox.request_command, session_id, **request.model_dump(exclude_none=True),
            )
            payload = CommandApprovalPayload.model_validate(preview).model_dump(mode="json")
            rt._append_event(session_id, None, "command_approval_request", payload)
            response.headers["Cache-Control"] = "no-store"
            return preview

    @router.post("/sandbox/approve-command")
    async def approve_command(
        session_id: str, request: ApproveCommand, response: Response,
    ) -> dict[str, str | int | bool | None]:
        session_for(session_id)
        with _sandbox_request():
            response.headers["Cache-Control"] = "no-store"
            return await run_in_threadpool(
                sandbox.approve_command, session_id, request.approval_token, request.prediction,
            )

    @router.post("/sandbox/reject-command", status_code=204)
    async def reject_command(session_id: str, request: ApprovalToken) -> Response:
        session_for(session_id)
        with _sandbox_request():
            sandbox.reject_command(session_id, request.approval_token)
        return Response(status_code=204)

    @router.post("/sandbox-result", response_model=SandboxResult)
    async def sandbox_result(session_id: str, submission: CodeSubmission | CommandSubmission) -> SandboxResult:
        session = session_for(session_id)
        events = rt.jsonl_store.read_events(session_id)
        with _sandbox_request():
            if isinstance(submission, CommandSubmission):
                receipt = sandbox.consume_receipt(session_id, submission.receipt_id)
                result = SandboxResult(
                    verified=receipt.passed, passed=int(receipt.passed), total=1,
                    message="已用实际命令输出核对你的预测。" if receipt.passed else "实际列表未显示你预测的项目。",
                )
                if result.verified:
                    result.evidence_recorded = _record_evidence(
                        rt, session, events, "sandbox_workspace_directory_listing",
                        ProposedMasteryUpdate(
                            concept_id="workspace_directory_listing", concept_name="本机目录列表（ls）",
                            proposed_status="tentative", evidence_type="independent_solve",
                            evidence_quote="ls：执行前提交的项目名预测与实际列表相符。",
                        ),
                    )
                _record_feedback(rt, session, events, "request_id", receipt.request_id, result)
                return result

            board_event, exercise = _active_exercise(events, submission.block_id)
            result = exercise.verify(submission.code)
            if result.verified:
                result.evidence_recorded = _record_evidence(
                    rt, session, events, f"sandbox_{board_event.event_id}",
                    ProposedMasteryUpdate(
                        concept_id=exercise.concept_id, concept_name=exercise.concept_name,
                        proposed_status="mastered", evidence_type="independent_solve",
                        evidence_quote=submission.code.strip()[:500],
                    ),
                )
                if not result.evidence_recorded:
                    result.message = "服务端核验用例全部通过；本题证据已记录。"
            _record_feedback(rt, session, events, "block_id", submission.block_id, result)
            return result

    return router
