"""Background Memory Consolidator extracting L1 cognitive style, L3 propositions, and L4 user insights."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, Field

from ..harness.models.learner_state import InsightCategory, UserInsight
from ..harness.models.session import CanonicalMessage
from ..harness.providers.base import LLMProvider, ModelSlot, ProviderMessage
from ._prompts import load_skill_prompt


class ExtractedProposition(BaseModel):
    statement: str
    domain_tag: str = "general"


class ExtractedInsight(BaseModel):
    op: Literal["add", "merge", "supersede"] = "add"
    insight_id: str | None = None
    category: InsightCategory = "cognitive_style"
    summary: str
    evidence_quote: str
    confidence: float = Field(default=0.75, ge=0.0, le=1.0)


class MemoryConsolidationResult(BaseModel):
    cognitive_style_summary: str = ""
    propositions: list[ExtractedProposition] = Field(default_factory=list)
    insights: list[ExtractedInsight] = Field(default_factory=list)


def _extract_json(text: str) -> dict[str, Any]:
    cleaned = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", cleaned, re.DOTALL)
    if fence:
        cleaned = fence.group(1)
    else:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end != -1 and end > start:
            cleaned = cleaned[start : end + 1]
    return json.loads(cleaned)


class MemoryConsolidatorAgent:
    """Runs asynchronously to deepen transparent 4-layer user understanding."""

    def __init__(self, skills_dir: Path | None = None, *, data_dir: Path | None = None) -> None:
        self.skills_dir = skills_dir
        self.data_dir = data_dir

    def _load_skill(self) -> str:
        return load_skill_prompt(
            "memory_consolidator.md",
            data_dir=self.data_dir,
            skills_dir=self.skills_dir,
            fallback="OUTPUT_ROLE: MEMORY_CONSOLIDATOR\nExtract L1/L3/L4 user understanding JSON.",
        )

    async def consolidate(
        self,
        *,
        messages: list[CanonicalMessage],
        provider: LLMProvider,
        model_name: str,
        existing_insights: list[UserInsight] | None = None,
    ) -> tuple[MemoryConsolidationResult, int, int]:
        learner_msgs = [m for m in messages if m.role in ("user", "assistant")]
        transcript = "\n".join(f"{m.role.upper()}: {m.content[:350]}" for m in learner_msgs[-12:])
        current_insights = [
            {"insight_id": insight.insight_id, "summary": insight.summary}
            for insight in (existing_insights or [])
        ]
        snapshot = json.dumps(current_insights, ensure_ascii=False)
        result = await provider.complete(
            messages=[
                ProviderMessage(role="system", content=self._load_skill()),
                ProviderMessage(role="user", content=f"Current L4 insights: {snapshot}"),
                ProviderMessage(role="user", content=transcript or "(empty transcript)"),
            ],
            model=model_name,
            slot=ModelSlot.CHEAP,
            temperature=0.2,
        )
        try:
            raw = _extract_json(result.content)
            parsed = MemoryConsolidationResult.model_validate(raw)
        except Exception:
            parsed = MemoryConsolidationResult()
        return parsed, result.prompt_tokens, result.completion_tokens
