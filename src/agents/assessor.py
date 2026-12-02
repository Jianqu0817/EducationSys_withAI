"""Independent Assessor AI operating strictly in isolated context (P17)."""

from __future__ import annotations

import json
import re
import uuid
from pathlib import Path
from typing import Any

from pydantic import ValidationError

from ..harness.gates import IsolatedAssessorInput
from ..harness.models.assessment_report import AssessmentReport
from ..harness.providers.base import LLMProvider, ModelSlot, ProviderMessage
from ._prompts import load_skill_prompt


class AssessmentParseError(RuntimeError):
    """The assessor failed to produce a valid report after one repair attempt."""


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fenced = re.fullmatch(r"```(?:json)?\s*(.*?)\s*```", cleaned, re.DOTALL)
    raw = json.loads(fenced.group(1) if fenced else cleaned)
    if not isinstance(raw, dict):
        raise ValueError("Expected a single JSON object.")
    return raw


def _parse_report(text: str, isolated_input: IsolatedAssessorInput) -> AssessmentReport:
    raw = _extract_json(text)
    raw["report_id"] = raw.get("report_id") or f"rep_{uuid.uuid4().hex[:8]}"
    raw["session_id"] = isolated_input.session_id
    raw["blueprint_id"] = isolated_input.blueprint_id
    raw["isolated_context_verified"] = True
    report = AssessmentReport.model_validate(raw)
    if isolated_input.active_directive is None:
        if report.previous_directive_passed is not None or report.previous_directive_note:
            raise ValueError("No active directive: omit previous_directive_passed and previous_directive_note.")
    elif not report.previous_directive_note.strip():
        raise ValueError("An active directive requires previous_directive_note with evidence or why it was not assessable.")
    learner_quotes = [turn.content for turn in isolated_input.sanitized_turns if turn.role in ("user", "student")]
    for index, update in enumerate(report.proposed_mastery_updates):
        if update.proposed_status == "mastered" and not (
            update.evidence_quote.strip() and any(update.evidence_quote.strip() in quote for quote in learner_quotes)
        ):
            raise ValueError(f"proposed_mastery_updates.{index}.evidence_quote must quote a learner turn verbatim.")
    return report


def _error_description(error: ValueError) -> str:
    if isinstance(error, ValidationError):
        return "; ".join(
            f"{'.'.join(map(str, item['loc']))}: {item['msg']}"
            for item in error.errors(include_input=False, include_url=False)
        )
    return str(error)


class AssessorAgent:
    """Evaluates tutoring evidence in a fresh isolated LLM call (no teacher/designer history)."""

    def __init__(self, skills_dir: Path | None = None, *, data_dir: Path | None = None) -> None:
        self.skills_dir = skills_dir
        self.data_dir = data_dir

    def _load_skill(self) -> str:
        return load_skill_prompt(
            "assessor.md",
            data_dir=self.data_dir,
            skills_dir=self.skills_dir,
            fallback="OUTPUT_ROLE: ISOLATED_ASSESSOR\nProduce AssessmentReport JSON.",
        )

    async def assess(
        self,
        *,
        isolated_input: IsolatedAssessorInput,
        provider: LLMProvider,
        model_name: str,
    ) -> tuple[AssessmentReport, int, int]:
        user_payload = isolated_input.model_dump_json()
        system_prompt = self._load_skill()
        error_description = ""
        prompt_tokens = completion_tokens = 0

        for attempt in range(2):
            # Both calls start fresh: the repair adds only the error, not the rejected response.
            system_content = system_prompt
            if error_description:
                system_content += (
                    "\n\nThe previous report was invalid. Regenerate only the corrected JSON from the supplied input."
                    f"\nValidation error: {error_description}"
                )
            result = await provider.complete(
                messages=[
                    ProviderMessage(role="system", content=system_content),
                    ProviderMessage(role="user", content=user_payload),
                ],
                model=model_name,
                slot=ModelSlot.STRONG,
                temperature=0.1,
            )
            prompt_tokens += result.prompt_tokens
            completion_tokens += result.completion_tokens
            try:
                return _parse_report(result.content, isolated_input), prompt_tokens, completion_tokens
            except ValueError as error:
                error_description = _error_description(error)
                if attempt == 1:
                    raise AssessmentParseError(f"Invalid assessment report after one repair: {error_description}") from error
