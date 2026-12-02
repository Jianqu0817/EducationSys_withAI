"""Teacher AI agent definition: structured classroom tools and skill loader."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..harness.models.ui_events import StageDirectivePayload, WhiteboardPatchPayload
from ..harness.providers.base import ToolDefinition
from ._prompts import load_skill_prompt


def _direct_stage_parameters() -> dict[str, Any]:
    schema = StageDirectivePayload.model_json_schema()
    properties = schema["properties"]
    del properties["pointer"]
    pointer_properties = schema.pop("$defs")["PointerTarget"]["properties"]
    properties.update({f"pointer_{name}": options for name, options in pointer_properties.items()})
    return schema


TEACHER_TOOLS: list[ToolDefinition] = [
    ToolDefinition(
        name="highlight_source",
        description="Highlight a relevant quote in the attached source materials and scroll to its location.",
        parameters={
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Keywords to locate in attached documents."},
                "quote": {"type": "string", "description": "Short verbatim excerpt if already known."},
            },
            "required": ["query"],
        },
    ),
    ToolDefinition(
        name="research_topic",
        description=(
            "Find public sources for a question not answered by course materials. Use topic keywords only, "
            "not private learner details or uploaded text. Respect requests not to search online."
        ),
        parameters={
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "The specific topic or missing evidence to look up."},
                "prefer_academic": {"type": "boolean", "default": True},
            },
            "required": ["query"],
        },
    ),
    ToolDefinition(
        name="patch_whiteboard",
        description=(
            "Append legacy concept nodes/edges or manage pages and blocks. For upsert_block, supply a block "
            "with a stable element_id; use SVG data-board-id for pointer targets inside its drawing. "
            "After opening another page, specify its page_id on subsequent patches."
        ),
        parameters=WhiteboardPatchPayload.model_json_schema(),
    ),
    ToolDefinition(
        name="direct_stage",
        description=(
            "Set the teacher's emotion and pose for a teaching beat. Optionally point at an existing "
            "board block or SVG submodule; write the target to the board first. This never advances the lesson."
        ),
        parameters=_direct_stage_parameters(),
    ),
    ToolDefinition(
        name="emit_interaction_card",
        description="Display a structured micro-interaction card (comprehension check, hint ladder, contract, or teach-back).",
        parameters={
            "type": "object",
            "properties": {
                "card_kind": {
                    "type": "string",
                    "enum": ["learning_contract", "comprehension_check", "hint_ladder", "practice_task", "teach_back"],
                },
                "title": {"type": "string"},
                "prompt": {"type": "string"},
                "options": {"type": "array", "items": {"type": "string"}},
                "concept_id": {"type": "string"},
            },
            "required": ["card_kind", "title", "prompt"],
        },
    ),
    ToolDefinition(
        name="advance_stage",
        description="Advance the LessonBlueprint state machine to the next stage when exit criteria are satisfied.",
        parameters={
            "type": "object",
            "properties": {
                "reason": {"type": "string", "description": "Evidence-backed reason exit criteria are met."},
            },
            "required": ["reason"],
        },
    ),
    ToolDefinition(
        name="log_learning_signal",
        description="Record a check attempt (succeeded/failed) for P6 accuracy & P13 hint-ladder tracking.",
        parameters={
            "type": "object",
            "properties": {
                "succeeded": {"type": "boolean"},
                "is_transfer_variant": {"type": "boolean"},
                "note": {"type": "string"},
            },
            "required": ["succeeded"],
        },
    ),
]


def load_teacher_skill(skills_dir: Path | None = None, *, data_dir: Path | None = None) -> str:
    return load_skill_prompt(
        "teacher.md",
        data_dir=data_dir,
        skills_dir=skills_dir,
        fallback="OUTPUT_ROLE: TEACHER_TUTOR\nTeach step-by-step without spoiling answers.",
    )
