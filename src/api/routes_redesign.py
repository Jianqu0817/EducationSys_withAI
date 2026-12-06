"""Data adapters for the redesigned classroom."""

from copy import deepcopy
from typing import Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from ..grounding.zhihu import ZhihuSourceError, _resolve_cli_binary
from ..harness.projection import learner_blueprint, project_view
from ..harness.runtime import LearningHarnessRuntime, LessonProgressError, SessionBusyError, SessionNotFoundError, _learner_replay
from ..harness.output_filter import sanitize_user_text
from ..harness.state_machine import StepOutcome
from .redesign_catalog import GALAXIES


REMEDIATE = "刚才这一步我没太懂。请用一个日常例子重新讲解当前难点，并说明例子和原理怎么对应。"
ADVANCE = "请继续讲下一部分。"
REMEDIATION_TOOL = "classroom_remediation"


class PedagogyAction(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["advance", "remediate"]


class BoardQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    element_id: str = Field(min_length=1, max_length=256)
    title: str = Field(default="", max_length=500)
    snippet: str = Field(default="", max_length=3000)
    mode: Literal["why", "analogy", "source"]


def summarize_board(events):
    """Project the current board's headings and source markup for the notes API."""
    pages = {}
    active = "page_1"
    for event in events:
        patch = event.payload
        action = patch.get("action", "append_graph")
        page_id = patch.get("page_id") or active
        block = patch.get("block")
        if action == "focus_page":
            if page_id in pages:
                active = page_id
            continue
        if action == "clear_page":
            if page_id in pages:
                pages[page_id]["blocks"].clear()
            continue
        if action not in {"new_page", "upsert_block", "append_graph"}:
            continue
        if not block and action != "new_page":
            continue
        page = pages.setdefault(page_id, {"id": page_id, "title": "", "blocks": {}})
        if patch.get("page_title"):
            page["title"] = patch["page_title"]
        if action == "new_page":
            active = page_id
        if block:
            data = block["data"]
            page["blocks"][block["element_id"]] = {
                "element_id": block["element_id"], "kind": block["kind"], "title": block.get("title", ""),
                "markdown": data.get("markdown"), "latex": data.get("latex"), "caption": data.get("caption"),
            }
    return [{**page, "blocks": list(page["blocks"].values())} for page in pages.values()]


def create_redesign_router(runtime: LearningHarnessRuntime) -> APIRouter:
    router = APIRouter()

    def get_session(session_id):
        try:
            return runtime.get_session(session_id)
        except SessionNotFoundError as exc:
            raise HTTPException(404, "课程不存在。") from exc

    def events(session_id):
        return runtime.jsonl_store.read_events(session_id)

    def status():
        try:
            _resolve_cli_binary(runtime.settings.zhihu_cli_path or None, allow_virtual=False)
            available = True
        except (ZhihuSourceError, OSError):
            available = False
        return {
            "cli_available": available,
            "has_access_secret": bool(runtime.settings.zhihu_access_secret.get_secret_value().strip()),
            "default_transport": "cli",
        }

    @router.get("/api/zhihu/status")
    async def zhihu_status():
        return status()

    @router.get("/api/galaxies")
    async def galaxies(learner_id: str = Query(default="default_learner", min_length=1, max_length=120)):
        result = deepcopy(GALAXIES)
        for galaxy in result:
            for topic in galaxy["topics"]:
                topic["dueReview"] = bool(runtime.sqlite_store.list_due_reviews(learner_id, topic=topic["title"], limit=1))
        return {"galaxies": result, "zhihu_cli_available": status()["cli_available"]}

    def route(session, blueprint, history):
        stages = learner_blueprint(blueprint)["stages"]
        active = min(max(0, session.current_stage_index), len(stages) - 1)
        count = sum(event.type == "tool_progress" and event.payload.get("tool_name") == REMEDIATION_TOOL
                    for event in history)
        changes = [event.payload["stage_index"] for event in history if event.type == "stage_change"
                   and isinstance(event.payload.get("stage_index"), int)]
        count += sum(after < before for before, after in zip(changes, changes[1:]))
        fallback_active = False
        for event in history:
            if event.type == "stage_change":
                fallback_active = False
            if event.type != "tool_call_result" or event.payload.get("name") != "log_learning_signal":
                continue
            try:
                outcome = StepOutcome.model_validate_json(event.payload.get("result") or "")
            except ValidationError:
                continue
            if outcome.using_fallback_card and not fallback_active:
                count += 1
            fallback_active = outcome.using_fallback_card
        if session.using_fallback_card and not fallback_active:
            count += 1
        gate_kinds = {"verification", "independent_verification", "transfer", "transfer_check", "assessment"}
        steps = [{
            "id": stage["stage_id"], "step": index + 1,
            "kind": "assess" if stage["task_class"] in gate_kinds else "practice" if stage["is_transfer_variant"] else "teach",
            "title": stage["title"], "subtitle": stage["objective"],
            "mechanism_tag": stage["exit_criteria"], "is_gate": stage["task_class"] in gate_kinds,
        } for index, stage in enumerate(stages)]
        return {
            "pedagogy_strategy_name": {"guided": "老师引导", "self_directed": "自主探索", "hybrid": "老师与我共同推进"}[session.control_mode],
            "learner_diagnosis": "这一步已切换为补充讲解。" if session.using_fallback_card else "按当前课程路线学习。",
            "steps": steps, "active_step_id": session.current_stage_id or steps[active]["id"], "active_index": active,
            "branch_triggered": bool(count), "loop_count": count, "current_stage_index": session.current_stage_index,
            "current_stage_id": session.current_stage_id, "control_mode": session.control_mode,
            "using_fallback_card": session.using_fallback_card, "consecutive_failures": session.consecutive_failures,
            "hint_level": session.hint_level, "needs_macro_replan": session.needs_macro_replan,
            "adaptation_diff": [sanitize_user_text(line) for line in blueprint.adaptation_diff],
            "loopback_edge": {"fromStepId": steps[active]["id"], "toStepId": steps[max(0, active - 1)]["id"],
                              "label": "补充讲解", "replanDesc": "用新例子复习当前难点。"},
            "bypass_edge": {"fromStepId": steps[0]["id"], "toStepId": steps[-1]["id"], "label": "随作答调整路线"},
        }

    @router.get("/api/sessions/{session_id}/pedagogy-route")
    async def pedagogy_route(session_id: str):
        session, blueprint = get_session(session_id)
        return route(session, blueprint, events(session_id))

    @router.post("/api/sessions/{session_id}/pedagogy-action", status_code=202)
    async def pedagogy_action(session_id: str, request: PedagogyAction):
        session, _ = get_session(session_id)
        if session.kind != "teaching":
            raise HTTPException(409, "请在授课课堂使用教学路线操作。")
        try:
            turn_id = await runtime.submit_turn(session_id, REMEDIATE if request.action == "remediate" else ADVANCE)
        except SessionBusyError as exc:
            raise HTTPException(409, "老师正在回复，请稍后再试。") from exc
        if request.action == "remediate":
            # Record the requested explanation through the existing event envelope. No mastery
            # evidence, stage changes or fallback-card decisions are written by this endpoint.
            await runtime._emit_event(session_id, turn_id, "tool_progress", {
                "tool_name": REMEDIATION_TOOL, "status": "done", "label": "已请求换个例子", "round_index": 0,
            })
        return {"turn_id": turn_id, "status": "accepted"}

    @router.post("/api/sessions/{session_id}/board-explain")
    async def board_explain(session_id: str, request: BoardQuestion):
        session, _ = get_session(session_id)
        title = request.title or "这块板书"
        if request.mode == "source":
            chunks = runtime.grounding.search_chunks(session.source_doc_ids, f"{title} {request.snippet}", limit=3)
            sources = []
            for chunk in chunks:
                doc = runtime.grounding.get_document(chunk.doc_id)
                if doc:
                    sources.append({"doc_id": doc.doc_id, "title": doc.title, "source_url": doc.source_url,
                                    "anchor_id": chunk.anchor_id, "page": chunk.page, "quote": chunk.text,
                                    "source_kind": doc.source_kind, "source_form": doc.source_form})
            return {"sources": sources}
        question = (f"请用熟悉的日常例子解释板书「{title}」，说明对应关系。" if request.mode == "analogy"
                    else f"我没懂板书「{title}」，请解释这一步的条件和推理。")
        try:
            exchange = await runtime.ask_side_question(session_id, question, selected_quote=request.snippet or None)
        except LessonProgressError as exc:
            raise HTTPException(409, str(exc)) from exc
        return {"answer": sanitize_user_text(exchange.answer)}

    @router.get("/api/sessions/{session_id}/notes")
    async def notes(session_id: str):
        session, blueprint = get_session(session_id)
        history = events(session_id)
        board_events = [item for item in _learner_replay(history) if item.type == "whiteboard_patch"]
        board_pages = summarize_board(board_events)
        view = project_view(session=session, blueprint=blueprint,
                            messages=runtime.jsonl_store.read_messages(session_id), side_chats=[])
        reports = runtime.sqlite_store.list_assessment_reports(session_id)
        documents = (runtime.grounding.get_document(doc_id) for doc_id in session.source_doc_ids)
        return {
            "title": sanitize_user_text(session.topic),
            "route": route(session, blueprint, history),
            "board_events": [item.model_dump(mode="json") for item in board_events],
            "board_pages": board_pages,
            "messages": view["messages"],
            "sources": [doc.model_dump(mode="json", exclude={"source_path"}) for doc in documents if doc],
            "assessment_summary": sanitize_user_text(reports[0].summary or "") if reports else None,
        }

    return router
