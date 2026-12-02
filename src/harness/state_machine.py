"""LessonBlueprint deterministic state machine (P1, P6, P9, P13)."""

from __future__ import annotations

from datetime import datetime, timezone

from pydantic import BaseModel

from .models.lesson_blueprint import ControlMode, LessonBlueprint, StageSpec
from .models.session import SessionState

HINT_LADDER_NAMES = (
    "none",
    "pump",
    "hint",
    "prompt",
    "assertion_with_teachback",
)


class StepOutcome(BaseModel):
    """State transition summary after recording a check/attempt or stage advance."""

    stage_changed: bool = False
    new_stage_index: int
    new_stage_id: str
    hint_level: int
    hint_stage_name: str
    using_fallback_card: bool
    needs_macro_replan: bool
    same_class_success_rate: float | None = None
    note: str = ""


class LessonStateMachine:
    """Enforces LessonBlueprint stage transitions, P6 80% gate, P9 boundary, and P13 hint ladder."""

    @staticmethod
    def current_stage(blueprint: LessonBlueprint, session: SessionState) -> StageSpec:
        idx = max(0, min(session.current_stage_index, len(blueprint.stages) - 1))
        return blueprint.stages[idx]

    @staticmethod
    def set_control_mode(session: SessionState, mode: ControlMode) -> SessionState:
        return session.model_copy(
            update={"control_mode": mode, "updated_at": datetime.now(timezone.utc)}
        )

    @staticmethod
    def record_attempt(
        blueprint: LessonBlueprint,
        session: SessionState,
        *,
        succeeded: bool,
        is_transfer_variant: bool = False,
    ) -> tuple[SessionState, StepOutcome]:
        """Record an exercise/check attempt with P6 transfer-variant protection & P13 hint ladder."""
        stage = LessonStateMachine.current_stage(blueprint, session)
        attempts = session.same_class_attempts
        successes = session.same_class_successes
        failures = session.consecutive_failures
        hint_level = session.hint_level
        using_fallback = session.using_fallback_card
        needs_replan = session.needs_macro_replan
        replan_reason = session.macro_replan_reason
        note = ""

        # P6: First attempt on a transfer variant is logged as migration attempt, not failure regression.
        if is_transfer_variant and not succeeded:
            note = "P6: First transfer-variant struggle does not penalize same-class mastery rate."
            hint_level = min(4, hint_level + 1)
        else:
            attempts += 1
            if succeeded:
                successes += 1
                failures = 0
                hint_level = 0
                note = "Attempt succeeded; hint ladder reset."
            else:
                failures += 1
                hint_level = min(4, hint_level + 1)
                if failures >= 2 and stage.fallback_card_ids and not using_fallback:
                    using_fallback = True
                    note = "Consecutive failures >= 2: hot-swapped fallback rescue card."
                elif failures >= 4:
                    needs_replan = True
                    replan_reason = (
                        f"P9 escalation: {failures} consecutive failures on stage '{stage.stage_id}'."
                    )
                    note = replan_reason
                else:
                    note = f"Hint ladder escalated to level {hint_level} ({HINT_LADDER_NAMES[hint_level]})."

        updated = session.model_copy(
            update={
                "same_class_attempts": attempts,
                "same_class_successes": successes,
                "consecutive_failures": failures,
                "hint_level": hint_level,
                "using_fallback_card": using_fallback,
                "needs_macro_replan": needs_replan,
                "macro_replan_reason": replan_reason,
                "updated_at": datetime.now(timezone.utc),
            }
        )
        rate = (successes / attempts) if attempts > 0 else None
        return updated, StepOutcome(
            stage_changed=False,
            new_stage_index=updated.current_stage_index,
            new_stage_id=stage.stage_id,
            hint_level=updated.hint_level,
            hint_stage_name=HINT_LADDER_NAMES[updated.hint_level],
            using_fallback_card=updated.using_fallback_card,
            needs_macro_replan=updated.needs_macro_replan,
            same_class_success_rate=rate,
            note=note,
        )

    @staticmethod
    def can_advance_stage(
        blueprint: LessonBlueprint,
        session: SessionState,
        *,
        force: bool = False,
    ) -> tuple[bool, str]:
        if force or session.control_mode == "self_directed":
            return True, "Allowed by self_directed mode or explicit override."
        if session.same_class_attempts == 0:
            return True, "No blocked drill metric; advancing on completion."
        rate = session.same_class_successes / session.same_class_attempts
        if rate >= 0.8:
            return True, f"P6 same-class accuracy {rate:.0%} >= 80%."
        return False, f"P6 gate: same-class accuracy {rate:.0%} < 80%; continue scaffolding."

    @staticmethod
    def advance_stage(
        blueprint: LessonBlueprint,
        session: SessionState,
        *,
        reason: str = "",
        force: bool = False,
    ) -> tuple[SessionState, StepOutcome]:
        allowed, check_note = LessonStateMachine.can_advance_stage(blueprint, session, force=force)
        if not allowed:
            stage = LessonStateMachine.current_stage(blueprint, session)
            return session, StepOutcome(
                stage_changed=False,
                new_stage_index=session.current_stage_index,
                new_stage_id=stage.stage_id,
                hint_level=session.hint_level,
                hint_stage_name=HINT_LADDER_NAMES[session.hint_level],
                using_fallback_card=session.using_fallback_card,
                needs_macro_replan=session.needs_macro_replan,
                note=check_note,
            )

        next_idx = min(session.current_stage_index + 1, len(blueprint.stages) - 1)
        changed = next_idx != session.current_stage_index
        next_stage = blueprint.stages[next_idx]
        updated = session.model_copy(
            update={
                "current_stage_index": next_idx,
                "current_stage_id": next_stage.stage_id,
                "hint_level": 0,
                "consecutive_failures": 0,
                "same_class_attempts": 0,
                "same_class_successes": 0,
                "using_fallback_card": False,
                "updated_at": datetime.now(timezone.utc),
            }
        )
        return updated, StepOutcome(
            stage_changed=changed,
            new_stage_index=next_idx,
            new_stage_id=next_stage.stage_id,
            hint_level=0,
            hint_stage_name=HINT_LADDER_NAMES[0],
            using_fallback_card=False,
            needs_macro_replan=updated.needs_macro_replan,
            note=reason or check_note,
        )
