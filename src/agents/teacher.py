"""Teacher AI agent definition: structured classroom tools and skill loader."""

from __future__ import annotations

from pathlib import Path
from typing import TYPE_CHECKING, Any

from ..harness.models.ui_events import StageDirectivePayload, WhiteboardPatchPayload
from ..harness.providers.base import ToolDefinition
from ..harness.sandbox import SandboxCase
from ._prompts import load_skill_prompt

if TYPE_CHECKING:
    from ..grounding.document_store import GroundingService


def _direct_stage_parameters() -> dict[str, Any]:
    schema = StageDirectivePayload.model_json_schema()
    properties = schema["properties"]
    del properties["pointer"]
    pointer_properties = schema.pop("$defs")["PointerTarget"]["properties"]
    properties.update({f"pointer_{name}": options for name, options in pointer_properties.items()})
    return schema


def _whiteboard_tool_parameters() -> dict[str, Any]:
    schema = WhiteboardPatchPayload.model_json_schema()
    block_properties = schema["$defs"]["BoardBlock"]["properties"]
    for dedicated_kind in ("pdf_figure", "code_sandbox"):
        block_properties["kind"]["enum"].remove(dedicated_kind)
    data = block_properties["data"]
    data["description"] = data["description"].split(" code_sandbox:", 1)[0]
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
            "Append concept nodes/edges or manage pages and blocks. Pass objects and arrays as JSON values, "
            "not quoted JSON. Use a stable element_id and specify page_id after opening a new page. "
            "For a PDF crop, use blackboard_put_figure instead. "
            'Example: {"action":"upsert_block","block":{"element_id":"formula","kind":"markdown_math","data":{"markdown":"$x^2$"}}}'
        ),
        parameters=_whiteboard_tool_parameters(),
    ),
    ToolDefinition(
        name="direct_stage",
        description=(
            "Set the teacher's emotion and pose without advancing the lesson. Point only at an existing block "
            "or SVG data-board-id on the current page; omit pointer fields when not pointing. "
            'Example: {"emotion":"focused","pose":"point","pointer_target_id":"formula","beat_index":1}'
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


_CASE_LIST = {"type": "array", "minItems": 1, "maxItems": 6, "items": SandboxCase.model_json_schema()}
SANDBOX_EXERCISE_TOOL = ToolDefinition(
    name="blackboard_put_sandbox",
    description=(
        "Give the learner a Python function to implement. Put a stub (not the solution) on the board. "
        "Provide public_cases for the displayed asserts and separate private cases for independent verification. "
        "Use distinct inputs across all cases. "
        "Use a small pure function with scalar inputs/results, arithmetic, comparisons and conditionals. "
        "Never include hidden verification cases in the instructions."
    ),
    parameters={
        "type": "object", "properties": {
            "title": {"type": "string"}, "instructions": {"type": "string"},
            "concept_id": {"type": "string"}, "concept_name": {"type": "string"},
            "starter_code": {"type": "string"}, "function_name": {"type": "string"},
            "public_cases": _CASE_LIST, "cases": _CASE_LIST,
        }, "required": ["title", "instructions", "starter_code", "function_name", "public_cases",
                        "concept_id", "concept_name", "cases"],
    },
)
WORKSPACE_COMMAND_TOOL = ToolDefinition(
    name="request_workspace_command",
    description="Ask the learner to approve one read-only operation inside their bound course directory. "
                "This only requests approval; do not claim the command ran.",
    parameters={"type": "object", "properties": {
        "command": {"type": "string", "description": "Allowed workspace operation: pwd or ls."},
        "cwd": {"type": "string", "description": "Relative subdirectory of the bound course folder.", "default": "."},
    }, "required": ["command"]},
)


def teacher_tools_for_sources(grounding: GroundingService, source_doc_ids: list[str]) -> list[ToolDefinition]:
    """Advertise the figure tool only for a lesson that has a renderable PDF."""
    if not source_doc_ids:
        return TEACHER_TOOLS
    from ..harness.tools_pdf import BLACKBOARD_PUT_FIGURE_TOOL, pdf_source_ids

    pdf_ids = pdf_source_ids(grounding, source_doc_ids)
    if not pdf_ids:
        return TEACHER_TOOLS
    tool = BLACKBOARD_PUT_FIGURE_TOOL.model_copy(deep=True)
    tool.parameters["properties"]["doc_id"]["enum"] = pdf_ids
    return [*TEACHER_TOOLS, tool]


def load_teacher_skill(skills_dir: Path | None = None, *, data_dir: Path | None = None) -> str:
    return load_skill_prompt(
        "teacher.md",
        data_dir=data_dir,
        skills_dir=skills_dir,
        fallback="OUTPUT_ROLE: TEACHER_TUTOR\nTeach step-by-step without spoiling answers.",
    )
