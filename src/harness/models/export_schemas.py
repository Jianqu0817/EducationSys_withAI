"""Export the 4 frozen JSON Schema contracts into schemas/ (Single Source of Truth)."""

from __future__ import annotations

import json
from pathlib import Path

from .assessment_report import AssessmentReport
from .learner_state import LearnerState
from .lesson_blueprint import LessonBlueprint
from .ui_events import UIEvent

SCHEMA_MODELS = {
    "learner_state.schema.json": LearnerState,
    "lesson_blueprint.schema.json": LessonBlueprint,
    "assessment_report.schema.json": AssessmentReport,
    "ui_events.schema.json": UIEvent,
}


def export_all_schemas(output_dir: Path | None = None) -> list[Path]:
    """Generate formatted JSON Schema files for all 4 core contracts."""
    if output_dir is None:
        output_dir = Path(__file__).resolve().parents[3] / "schemas"
    output_dir.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for filename, model_cls in SCHEMA_MODELS.items():
        schema = model_cls.model_json_schema()
        schema["$schema"] = "https://json-schema.org/draft/2020-12/schema"
        target = output_dir / filename
        target.write_text(json.dumps(schema, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
        written.append(target)
    return written


if __name__ == "__main__":
    paths = export_all_schemas()
    for p in paths:
        print(f"Exported: {p}")
