"""AG-UI-aligned streaming event envelope and classroom domain UI events."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Literal, NotRequired, TypedDict

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .learner_state import EvidenceType, MasteryStatus

UIEventType = Literal[
    # AG-UI lifecycle & streaming events
    "run_started",
    "text_message_start",
    "text_message_content",
    "text_message_end",
    "internal_thought",
    "tool_call_start",
    "tool_call_args",
    "tool_call_end",
    "tool_call_result",
    "run_finished",
    "run_error",
    # EducationSys classroom & harness events
    "stage_change",
    "stage_directive",
    "source_highlight",
    "whiteboard_patch",
    "command_approval_request",
    "tool_progress",
    "interaction_card",
    "evidence_logged",
    "memory_updated",
    "side_chat_updated",
    "compaction_applied",
]


INTERNAL_EVENT_TYPES = frozenset({
    "internal_thought", "tool_call_start", "tool_call_args", "tool_call_end", "tool_call_result",
})


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class StageChangePayload(BaseModel):
    """Advances or updates the lesson state machine progress bar."""

    stage_id: str
    stage_title: str
    stage_index: int = Field(..., ge=0)
    total_stages: int = Field(..., ge=1)
    control_mode: Literal["guided", "self_directed", "hybrid"] = "guided"
    reason: str = ""


class SourceHighlightPayload(BaseModel):
    """Triggers left-pane source scroll & highlight at an attached source anchor."""

    doc_id: str
    anchor_id: str
    quote: str
    page: int | None = None
    tier: Literal["tier1", "tier2", "tier3"] = "tier1"
    title: str | None = None
    source_url: str | None = None


class PointerTarget(BaseModel):
    target_id: str = Field(min_length=1, description="Existing block element_id or SVG id/data-board-id.")
    style: Literal["pointer_stick", "chalk_circle", "chalk_underline", "pulse_focus"] = "pointer_stick"
    label: str = ""


class StageDirectivePayload(BaseModel):
    """Cue for the teacher's expression, pose, or pointer, independent of lesson progression."""

    emotion: str = Field(min_length=1, description="E.g. neutral, warm, focused, curious, encouraging, or empathetic.")
    pose: str = Field(min_length=1, description="E.g. idle, explain, point, or think; use a character's specific poses when available.")
    pointer: PointerTarget | None = None
    beat_index: int = Field(default=0, ge=0)
    recommended_layout: Literal["stage", "studio"] | None = None


class BoardBlock(TypedDict):
    """A single addressable board element with data for its renderer."""

    element_id: Annotated[str, Field(min_length=1)]
    kind: Literal["markdown_math", "comparison_table", "mermaid_diagram", "svg_figure",
                  "chart_spec", "concept_graph", "code_block", "code_sandbox", "pdf_figure", "markdown_doc"]
    title: NotRequired[Annotated[str, Field(default="")]]
    data: Annotated[dict[str, Any], Field(description=(
        "markdown_math: {markdown, latex?, caption?}; comparison_table: {columns, rows}; "
        "mermaid_diagram: {source}; svg_figure: {svg, alt?}; "
        "chart_spec: {type: bar|line|scatter, labels?, series: [{name, values?, points?}]}; "
        "bar/line use labels and numeric values, scatter uses series[].points: [{x, y}] with numeric x and y. "
        "Optional axis titles: x_label, y_label. "
        "concept_graph: {nodes, edges}; code_block: {code, language}. "
        "markdown_doc: {markdown, subtitle?, collapsible?, default_expanded?}; "
        "code_sandbox: {session_id, instructions, starter_code, function_name, assertions}; "
        "pdf_figure: {image_url, doc_id, page, bbox, caption}; page is one-based and bbox is "
        "[x0, y0, x1, y1] normalized from the page’s top-left."
    ))]


class MarkdownDocData(BaseModel):
    markdown: str = Field(min_length=1)
    subtitle: str | None = None
    collapsible: bool | None = None
    default_expanded: bool | None = None


class WhiteboardPatchPayload(BaseModel):
    """Update a board page while retaining legacy incremental concept-map operations."""

    model_config = ConfigDict(json_schema_extra={"allOf": [{
        "if": {"properties": {"action": {"const": "upsert_block"}}, "required": ["action"]},
        "then": {"properties": {"block": {"type": "object"}}, "required": ["block"]},
    }]})

    operation: Literal["add_node", "update_node", "highlight_node", "add_edge", "remove_node"] = "add_node"
    nodes: list[dict[str, Any]] = Field(default_factory=list)
    edges: list[dict[str, Any]] = Field(default_factory=list)
    note: str = ""
    page_id: str = Field(default="page_1", min_length=1)
    page_title: str = ""
    action: Literal["append_graph", "upsert_block", "new_page", "focus_page", "clear_page"] = "append_graph"
    block: BoardBlock | None = None

    @model_validator(mode="after")
    def require_upsert_block(self) -> WhiteboardPatchPayload:
        if self.action == "upsert_block" and self.block is None:
            raise ValueError("upsert_block 需要 block。")
        return self


class SandboxBoardData(BaseModel):
    session_id: str
    instructions: str = Field(min_length=1, max_length=4000)
    starter_code: str = Field(min_length=1, max_length=8000)
    function_name: str
    assertions: list[Annotated[str, Field(min_length=1, max_length=500)]] = Field(min_length=1, max_length=12)


class CommandApprovalPayload(BaseModel):
    """Public notice; only the local approval endpoint supplies the one-use token."""
    request_id: str
    command: str
    cwd: str
    risk: Literal["read_only"]
    expires_in: int


class ToolProgressPayload(BaseModel):
    tool_name: str
    status: Literal["running", "done", "error"]
    label: str
    round_index: int = Field(default=1, ge=1)


class InteractionCardPayload(BaseModel):
    """Structured micro-interaction card (contract, anti-fake-understanding quiz, hint ladder, homework)."""

    card_kind: Literal["learning_contract", "comprehension_check", "hint_ladder", "practice_task", "teach_back"]
    card_id: str
    title: str
    prompt: str
    options: list[str] = Field(default_factory=list)
    hint_level: int = Field(default=0, ge=0, le=4)
    concept_id: str | None = None


class EvidenceLoggedPayload(BaseModel):
    """Notifies UI when a concept receives evidence (and whether EvidenceGate passed or blocked)."""

    concept_id: str
    concept_name: str
    requested_status: MasteryStatus
    final_status: MasteryStatus
    evidence_type: EvidenceType
    evidence_quote: str
    gate_passed: bool
    gate_reason: str = ""


class UIEvent(BaseModel):
    """Unified AG-UI SSE event envelope persisted in events.jsonl and streamed to clients."""

    schema_version: str = "1.0"
    event_id: str
    seq: int = Field(..., ge=0)
    session_id: str
    turn_id: str | None = None
    timestamp: datetime = Field(default_factory=_utc_now)
    type: UIEventType
    visibility: Literal["user", "internal"] = "user"
    payload: dict[str, Any] = Field(default_factory=dict)

    @classmethod
    def model_json_schema(cls, **kwargs: Any) -> dict[str, Any]:
        schema = super().model_json_schema(**kwargs)
        schema["allOf"] = []
        for event_type, payload_type in (
            ("whiteboard_patch", WhiteboardPatchPayload),
            ("stage_directive", StageDirectivePayload),
            ("command_approval_request", CommandApprovalPayload),
            ("tool_progress", ToolProgressPayload),
        ):
            payload_schema = payload_type.model_json_schema(**kwargs)
            schema.setdefault("$defs", {}).update(payload_schema.pop("$defs", {}))
            schema["allOf"].append({
                "if": {"properties": {"type": {"const": event_type}}, "required": ["type"]},
                "then": {"properties": {"payload": payload_schema}, "required": ["payload"]},
            })
        return schema

    @property
    def is_internal(self) -> bool:
        # Old event logs did not carry visibility flags on tool diagnostics.
        return self.visibility == "internal" or self.type in INTERNAL_EVENT_TYPES
