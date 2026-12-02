"""LessonBlueprint state-machine contract models."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator

ControlMode = Literal["guided", "self_directed", "hybrid"]
ScenarioType = Literal["exam", "skill", "paper", "general"]
TargetDepth = Literal["overview", "apply", "mastery"]
CurriculumPositioning = Literal["interleaved_transfer", "blocked_drill"]
PracticePreference = Literal["dual_track", "practice_session", "homework_pack", "oral_teachback", "none"]
PlanMode = Literal["multi_lesson_syllabus", "rolling_single"]
MilestoneStatus = Literal["pending", "active", "completed", "skipped"]
NonEmptyText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class LearningContract(BaseModel):
    """Surface-flexibility + bottom-line verification agreement ('表层迎合，底层立约')."""

    target_depth: TargetDepth = "apply"
    surface_style: str = "concise, collaborative, concrete analogies"
    verification_rule: str = (
        "Require own-words explanation or counterexample before advancing mastery."
    )
    session_frequency_note: str = "Recommended >= 3 sessions/week (P7)."
    agreed_by_learner: bool = True
    practice_preference: PracticePreference = "dual_track"

    @model_validator(mode="after")
    def _require_practice_for_depth(self) -> LearningContract:
        if self.target_depth != "overview" and self.practice_preference == "none":
            raise ValueError("达到应用或掌握目标时，请选择一种练习方式。")
        return self


class LessonMilestone(BaseModel):
    """A verifiable step in the course plan."""

    lesson_index: int = Field(ge=1)
    title: NonEmptyText
    focus_concepts: list[NonEmptyText] = Field(min_length=1)
    status: MilestoneStatus = "pending"


class CoursePlan(BaseModel):
    """The syllabus or sequential lesson record for one learner and course."""

    plan_id: str
    learner_id: str
    topic: str
    plan_mode: PlanMode
    rationale: NonEmptyText
    milestones: list[LessonMilestone] = Field(min_length=1)
    current_lesson_index: int = Field(default=1, ge=1)
    created_at: datetime = Field(default_factory=_utc_now)
    updated_at: datetime = Field(default_factory=_utc_now)

    @model_validator(mode="after")
    def _validate_sequence(self) -> CoursePlan:
        indices = [milestone.lesson_index for milestone in self.milestones]
        if indices != list(range(1, len(indices) + 1)):
            raise ValueError("课程计划的节次须从 1 开始连续排列。")
        if self.current_lesson_index not in indices:
            raise ValueError("当前节次须对应课程计划中的里程碑。")
        if self.plan_mode == "multi_lesson_syllabus" and not 3 <= len(indices) <= 5:
            raise ValueError("多节课程大纲须包含 3–5 节课。")
        return self


class StageSpec(BaseModel):
    """Single stage in the runtime-compiled LessonBlueprint state machine."""

    stage_id: str
    title: str
    objective: str
    target_concepts: list[str] = Field(default_factory=list)
    bound_card_ids: list[str] = Field(
        default_factory=list,
        max_length=3,
        description="1-2 micro-skill cards from knowledge-base (never full KB).",
    )
    fallback_card_ids: list[str] = Field(
        default_factory=list,
        max_length=2,
        description="Hot-swap rescue cards when consecutive failures >= 2.",
    )
    exit_criteria: str
    task_class: str = "core_concept"
    is_transfer_variant: bool = False
    max_turns_hint: int = Field(default=8, ge=1, le=30)
    duration_minutes: int | None = Field(default=None, ge=1)


class LessonBlueprint(BaseModel):
    """Structured LessonBlueprint compiled by Designer AI and enforced by Harness."""

    schema_version: str = "1.0"
    blueprint_id: str
    topic: str
    scenario: ScenarioType = "paper"
    paradigm_template: str = "cognitive_apprenticeship"
    control_mode: ControlMode = "guided"
    positioning: CurriculumPositioning = "interleaved_transfer"
    element_interactivity: Literal["low", "medium", "high"] = "high"
    contract: LearningContract = Field(default_factory=LearningContract)
    stages: list[StageSpec] = Field(default_factory=list, min_length=1)
    source_doc_ids: list[str] = Field(default_factory=list)
    plan_id: str | None = None
    lesson_index: int = Field(default=1, ge=1)
    adaptation_diff: list[NonEmptyText] = Field(default_factory=list, max_length=2)
    override_reason: str | None = Field(
        default=None,
        description="Required when Designer overrides default paradigm stages.",
    )
    created_at: datetime = Field(default_factory=_utc_now)
