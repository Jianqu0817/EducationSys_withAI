"""Independent Assessor AI report models (P2, P12, P16, P17)."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .learner_state import EvidenceType, MasteryStatus

IcapMode = Literal["passive", "active", "constructive", "interactive"]
AttributionKind = Literal["design_mismatch", "teaching_execution", "learner_fatigue", "none"]


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class ProposedMasteryUpdate(BaseModel):
    """Candidate knowledge-state update proposed by Assessor, checked by EvidenceGate."""

    concept_id: str
    concept_name: str
    proposed_status: MasteryStatus
    evidence_type: EvidenceType
    evidence_quote: str = ""
    solo_level: int = Field(default=1, ge=1, le=5)
    misconception_detected: str | None = None
    rationale: str = ""


class FrictionPoint(BaseModel):
    """Observed classroom stall, sycophancy, or cognitive-load bottleneck."""

    stage_id: str
    turn_id: str | None = None
    symptom: str
    evidence_quote: str
    severity: Literal["low", "medium", "high"] = "medium"


class RevisionDirective(BaseModel):
    """Single actionable next-lesson improvement directive (P17 / Skill Outline 2)."""

    target_role: Literal["designer", "teacher"] = "designer"
    action: str
    trigger_condition: str
    acceptance_check: str


DimScore = Annotated[int, Field(strict=True, ge=0, le=2)]


class MRBenchEightDim(BaseModel):
    """RU_034 rubric for one tutoring reply; all dimensions score higher-is-better."""

    model_config = ConfigDict(extra="forbid")

    mistake_identification: DimScore
    mistake_location: DimScore
    no_answer_reveal: DimScore = Field(description="2 = no reveal, 1 = partial, 0 = answer revealed.")
    guidance_quality: DimScore
    actionability: DimScore
    coherence: DimScore
    tone: DimScore
    humanlikeness: DimScore

    @property
    def total_score(self) -> int:
        return sum(self.model_dump().values())

    @property
    def veto_triggered(self) -> bool:
        return self.mistake_identification == 0 or self.tone == 0

    @property
    def passed(self) -> bool:
        return self.total_score >= 12 and not self.veto_triggered


class AssessmentReport(BaseModel):
    """Independent post-session or stage assessment produced in isolated context (P17)."""

    schema_version: str = "1.0"
    report_id: str
    session_id: str
    blueprint_id: str
    isolated_context_verified: bool = True
    tone_score: float = Field(..., ge=1.0, le=5.0, description="MRBench-aligned tone/empathy score (P16).")
    structure_score: float = Field(
        ...,
        ge=1.0,
        le=5.0,
        description="Pedagogical structure & SOLO/ICAP progress score (P16, never offset by tone).",
    )
    pseudo_effective_flag: bool = Field(
        default=False,
        description="True when tone >= 4.0 yet structure < 2.5 (P16).",
    )
    overall_solo_level: int = Field(default=2, ge=1, le=5)
    dominant_icap_mode: IcapMode = "active"
    attribution: AttributionKind = "none"
    proposed_mastery_updates: list[ProposedMasteryUpdate] = Field(default_factory=list)
    friction_points: list[FrictionPoint] = Field(default_factory=list)
    directive: RevisionDirective
    mrbench_8dim: MRBenchEightDim | None = None
    previous_directive_passed: bool | None = None
    previous_directive_note: str = ""
    summary: str = ""
    created_at: datetime = Field(default_factory=_utc_now)

    @model_validator(mode="after")
    def _compute_pseudo_effective(self) -> "AssessmentReport":
        self.pseudo_effective_flag = self.tone_score >= 4.0 and self.structure_score < 2.5
        return self
