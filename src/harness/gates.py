"""Code-level pedagogical hard gates (CONFLICT_PRIORITY P2, P15, P17)."""

from __future__ import annotations

import re
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from .models.assessment_report import ProposedMasteryUpdate
from .models.learner_state import MasteryStatus

PERFORMANCE_EVIDENCE_TYPES: frozenset[str] = frozenset(
    {
        "explain_in_own_words",
        "counterexample",
        "transfer_task",
        "independent_solve",
        "teach_back",
        "solo_relational_plus",
    }
)

MIN_EVIDENCE_QUOTE_CHARS = 8


_NON_ATTEMPT = re.compile(
    r"(?>(?>[嗯啊哦]|好的?|是|可以|ok|yes|(?:我)?(?:已经?|完全)?"
    r"(?:懂[了啦]?|明白了|理解了|会了|知道了)|(?:这个?)?(?:很|太)?简单)+)"
    r"|(?:请|能不能)?(?:直接)?(?:告诉我|给我|展示|公布|揭晓|揭示|说出)(?:参考|正确)?(?:答案|解法|解析)(?:吧|吗)?",
    re.IGNORECASE,
)


def is_non_attempt(text: str) -> bool:
    compact = "".join(char for char in text.casefold() if char.isalnum())
    return not compact or _NON_ATTEMPT.fullmatch(compact) is not None


class GateDecision(BaseModel):
    """Result of evaluating a candidate mastery update through P2 Evidence Gate."""

    concept_id: str
    requested_status: MasteryStatus
    final_status: MasteryStatus
    gate_passed: bool
    reason: str


class EvidenceGate:
    """P2 Evidence Gate: self-reports or weak quotes can NEVER write `mastered`."""

    @staticmethod
    def evaluate_update(update: ProposedMasteryUpdate) -> GateDecision:
        quote = (update.evidence_quote or "").strip()

        if update.proposed_status != "mastered":
            if update.evidence_type == "self_report" and update.proposed_status == "unseen":
                return GateDecision(
                    concept_id=update.concept_id,
                    requested_status=update.proposed_status,
                    final_status="tentative",
                    gate_passed=True,
                    reason="Self-report capped at tentative (P2).",
                )
            return GateDecision(
                concept_id=update.concept_id,
                requested_status=update.proposed_status,
                final_status=update.proposed_status,
                gate_passed=True,
                reason="Non-mastered update accepted.",
            )

        # Requesting `mastered` -> strict P2 enforcement
        if update.evidence_type == "self_report":
            return GateDecision(
                concept_id=update.concept_id,
                requested_status="mastered",
                final_status="tentative",
                gate_passed=False,
                reason="P2 blocked: self-report ('我懂了') cannot promote to mastered; capped at tentative.",
            )

        if update.evidence_type not in PERFORMANCE_EVIDENCE_TYPES:
            return GateDecision(
                concept_id=update.concept_id,
                requested_status="mastered",
                final_status="tentative",
                gate_passed=False,
                reason=f"P2 blocked: evidence_type '{update.evidence_type}' is insufficient for mastered; capped at tentative.",
            )

        if len(quote) < MIN_EVIDENCE_QUOTE_CHARS:
            return GateDecision(
                concept_id=update.concept_id,
                requested_status="mastered",
                final_status="tentative",
                gate_passed=False,
                reason=f"P2 blocked: evidence_quote too short (<{MIN_EVIDENCE_QUOTE_CHARS} chars); capped at tentative.",
            )

        return GateDecision(
            concept_id=update.concept_id,
            requested_status="mastered",
            final_status="mastered",
            gate_passed=True,
            reason=f"P2 passed via performance evidence '{update.evidence_type}'.",
        )


class GuardViolation(BaseModel):
    """P15 / P10 forbidden phrasing violation."""

    rule_id: str
    matched_text: str
    suggestion: str


class ForbiddenPhraseGuard:
    """P15 & P10 deterministic text scanner for teacher responses."""

    _RULES: tuple[tuple[str, re.Pattern[str], str], ...] = (
        (
            "P15_NO_GENERIC_CHECK",
            re.compile(r"(有什么问题吗|听懂了吗|懂了吧|明白了吗|清楚了吗)[？?]?"),
            "Replace with a specific comprehension check (explain in own words / counterexample).",
        ),
        (
            "P15_NO_VAGUE_WARNING",
            re.compile(r"(下次)?(细心点|认真点|注意审题)"),
            "Replace vague admonition with a concrete error example or boundary check.",
        ),
        (
            "P10_NO_GENERIC_PRAISE",
            re.compile(r"(?:^|[，。！\s])(你?真棒|太棒了|你真聪明|好聪明|非常棒)[！!。]?"),
            "Praise specific reasoning behaviors instead of generic templates.",
        ),
    )

    @classmethod
    def scan(cls, text: str) -> list[GuardViolation]:
        """Scan teacher prose and return any P15/P10 violations."""
        violations: list[GuardViolation] = []
        for rule_id, pattern, suggestion in cls._RULES:
            for match in pattern.finditer(text or ""):
                violations.append(
                    GuardViolation(
                        rule_id=rule_id,
                        matched_text=match.group(0).strip(),
                        suggestion=suggestion,
                    )
                )
        return violations


class SanitizedTurn(BaseModel):
    """Minimal turn record visible to IsolatedAssessorInput (no internal prompts/scratchpads)."""

    model_config = ConfigDict(extra="forbid")

    turn_id: str | None = None
    role: str
    content: str
    stage_id: str | None = None


class IsolatedAssessorInput(BaseModel):
    """P17 Context Isolation contract: forbids planner/teacher chat history or internal prompts."""

    model_config = ConfigDict(extra="forbid")

    session_id: str
    blueprint_id: str
    topic: str
    target_depth: str
    stage_objectives: dict[str, str] = Field(default_factory=dict)
    sanitized_turns: list[SanitizedTurn] = Field(default_factory=list)
    prior_knowledge_snapshot: dict[str, Any] = Field(default_factory=dict)
    active_directive: dict[str, str] | None = None
