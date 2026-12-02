"""Durable session, canonical message, compaction, side-chat, usage, and background job models."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

from ..personas import DEFAULT_PERSONA, DEFAULT_SCENE
from .lesson_blueprint import ControlMode, ScenarioType


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ToolCallItem(BaseModel):
    """Tool invocation stored on an assistant CanonicalMessage."""

    tool_call_id: str
    name: str
    arguments_json: str = "{}"


class CanonicalMessage(BaseModel):
    """Durable message record stored in messages.jsonl."""

    message_id: str
    session_id: str
    turn_id: str | None = None
    role: Literal["user", "assistant", "tool", "system_event"]
    content: str = ""
    visibility: Literal["user", "internal"] = "user"
    internal_thought: str = ""
    tool_calls: list[ToolCallItem] = Field(default_factory=list)
    tool_call_id: str | None = None
    tool_name: str | None = None
    partial: bool = False
    stage_id: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime = Field(default_factory=_utc_now)


class CompactionMarker(BaseModel):
    """Marks that messages up to cutoff_message_id are summarized in summary_text."""

    compaction_id: str
    session_id: str
    cutoff_message_id: str
    cutoff_index: int = Field(..., ge=0)
    summary_text: str
    token_estimate_before: int = 0
    created_at: datetime = Field(default_factory=_utc_now)


class SideChatExchange(BaseModel):
    """Non-blocking side-question exchange with delivery watermark for main-turn injection."""

    exchange_id: str
    session_id: str
    anchor_message_id: str | None = None
    selected_quote: str | None = None
    question: str
    answer: str
    delivered_to_main: bool = False
    delivered_turn_id: str | None = None
    created_at: datetime = Field(default_factory=_utc_now)


class UsageRecord(BaseModel):
    """Per-call LLM token and estimated cost ledger record."""

    usage_id: str
    session_id: str
    turn_id: str | None = None
    role_slot: Literal["strong", "cheap", "vision"] = "strong"
    agent_name: str = "teacher"
    provider_name: str = "openai_compat"
    model_name: str = "unknown"
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0
    estimated_cost_usd: float = 0.0
    created_at: datetime = Field(default_factory=_utc_now)


class JobRecord(BaseModel):
    """Persistent background worker job status and delivery ledger."""

    job_id: str
    session_id: str
    job_type: Literal["assess", "consolidate_memory", "grounding_index"]
    status: Literal["queued", "running", "completed", "failed", "aborted"] = "queued"
    payload: dict[str, Any] = Field(default_factory=dict)
    result: dict[str, Any] | None = None
    error: str | None = None
    delivered: bool = False
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)


PracticePhase = Literal["awaiting_attempt", "awaiting_revision", "closed"]
PracticeOutcome = Literal["passed", "partial", "failed"]


class PracticeProblem(BaseModel):
    """Server-only record. Learner projection must use only problem_id and prompt."""

    problem_id: str
    session_id: str
    source_session_id: str | None = None
    learner_id: str
    concept_id: str
    concept_name: str
    variant_axis: str
    prompt: str
    hidden_solution: str
    hidden_rubric: str
    attempt_count: int = Field(default=0, ge=0)
    revision_requested: bool = False
    status: Literal["active", "concluded"] = "active"
    outcome: PracticeOutcome | None = None
    attempt_turn_id: str | None = None
    first_attempt: str | None = None
    feedback: str | None = None
    created_at: datetime = Field(default_factory=_utc_now)

    @property
    def phase(self) -> PracticePhase:
        if self.status == "concluded":
            return "closed"
        return "awaiting_revision" if self.revision_requested else "awaiting_attempt"


class SessionState(BaseModel):
    """Mutable session runtime metadata persisted in meta.json and SQLite."""

    session_id: str
    learner_id: str
    blueprint_id: str
    topic: str
    kind: Literal["teaching", "practice"] = "teaching"
    active_problem_id: str | None = None
    practice_source_session_id: str | None = None
    scenario: ScenarioType = "paper"
    control_mode: ControlMode = "guided"
    persona_id: str = DEFAULT_PERSONA
    scene_id: str = DEFAULT_SCENE
    current_stage_index: int = 0
    current_stage_id: str = ""
    hint_level: int = Field(default=0, ge=0, le=4)
    consecutive_failures: int = 0
    same_class_attempts: int = 0
    same_class_successes: int = 0
    using_fallback_card: bool = False
    needs_macro_replan: bool = False
    macro_replan_reason: str | None = None
    source_doc_ids: list[str] = Field(default_factory=list)
    active_turn_id: str | None = None
    turn_count: int = 0
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)
