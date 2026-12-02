"""Teacher tool for placing a region of an attached PDF on the board."""

from __future__ import annotations

from ..grounding.document_store import GroundingService, SensitivePathError
from ..grounding.pdf_vision import PdfBounds, PdfVisionService, resolve_pdf_source
from .models.ui_events import WhiteboardPatchPayload
from .providers.base import ToolDefinition


BLACKBOARD_PUT_FIGURE_TOOL = ToolDefinition(
    name="blackboard_put_figure",
    description=(
        "Crop an exact figure, table, or formula region from an attached PDF onto the board. "
        "Use only a known document, page, and region; do not guess where the figure is."
    ),
    parameters={
        "type": "object",
        "properties": {
            "doc_id": {"type": "string", "description": "ID of the attached PDF."},
            "page": {"type": "integer", "minimum": 1, "description": "One-based PDF page number."},
            "bbox": {
                "type": "array",
                "items": {"type": "number", "minimum": 0, "maximum": 1},
                "minItems": 4,
                "maxItems": 4,
                "description": "[x0, y0, x1, y1] with the origin at the top-left of the page.",
            },
            "caption": {"type": "string", "description": "A short caption explaining what the crop shows."},
            "board_id": {"type": "string", "minLength": 1, "description": "Stable board element ID, if needed."},
        },
        "required": ["doc_id", "page", "bbox", "caption"],
    },
)


def pdf_source_ids(grounding: GroundingService, source_doc_ids: list[str]) -> list[str]:
    available = []
    for doc_id in source_doc_ids:
        try:
            resolve_pdf_source(grounding, doc_id)
        except (FileNotFoundError, SensitivePathError, ValueError):
            continue
        available.append(doc_id)
    return available


def blackboard_put_figure(
    service: PdfVisionService,
    *,
    doc_id: str,
    page: int,
    bbox: PdfBounds,
    caption: str,
    board_id: str | None = None,
) -> WhiteboardPatchPayload:
    snapshot = service.crop_region(doc_id, page, bbox)
    return WhiteboardPatchPayload(
        action="upsert_block",
        note=caption,
        block={
            "element_id": board_id or f"pdf_figure_{snapshot['snapshot_id'][:16]}",
            "kind": "pdf_figure",
            "data": {
                "image_url": snapshot["image_url"],
                "doc_id": doc_id,
                "page": snapshot["page"],
                "bbox": snapshot["bbox"],
                "caption": caption,
            },
        },
    )
