"""Private, resumable pre-lesson conversation; never mixed into the assessor transcript."""

from datetime import datetime, timezone
from typing import Any

from pydantic import BaseModel, Field


class CourseIntake(BaseModel):
    course_id: str
    learner_id: str
    title: str = "新课程"
    history: list[dict[str, str]] = Field(default_factory=list)
    source_doc_ids: list[str] = Field(default_factory=list)
    decision: dict[str, Any] | None = None
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

    @property
    def ready(self) -> bool:
        return bool(self.decision and self.decision["ready"])
