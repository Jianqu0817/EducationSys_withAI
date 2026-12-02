"""On-demand pedagogy knowledge-base loader (MANIFEST index filtering + bounded card loading)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field


class CardIndexEntry(BaseModel):
    """Compact index metadata from knowledge-base/MANIFEST.yaml."""

    card_id: str
    path: str
    title: str
    target_role: str | list[str] = "teacher"
    category: str = ""
    scenarios: list[str] = Field(default_factory=list)
    mastery_level: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    index_summary: str = ""


class LoadedCard(BaseModel):
    """Full markdown content of a single on-demand pedagogy card."""

    entry: CardIndexEntry
    content: str


class PedagogyKBLoader:
    """Loads CONFLICT_PRIORITY rules and on-demand cards from knowledge-base/ without context bloat."""

    def __init__(self, kb_root: Path | None = None) -> None:
        if kb_root is None:
            kb_root = Path(__file__).resolve().parents[2] / "knowledge-base"
        self.kb_root = Path(kb_root)
        self._manifest_cache: list[CardIndexEntry] | None = None
        self._conflict_rules_cache: str | None = None

    def get_index(self) -> list[CardIndexEntry]:
        """Load and cache all card index entries from MANIFEST.yaml."""
        if self._manifest_cache is not None:
            return self._manifest_cache
        manifest_path = self.kb_root / "MANIFEST.yaml"
        if not manifest_path.exists():
            return []
        raw: dict[str, Any] = yaml.safe_load(manifest_path.read_text(encoding="utf-8")) or {}
        cards = [CardIndexEntry.model_validate(item) for item in raw.get("cards", [])]
        self._manifest_cache = cards
        return cards

    def filter_index(
        self,
        *,
        target_role: str | None = None,
        scenario: str | None = None,
        mastery_level: str | None = None,
        tags: list[str] | None = None,
        category: str | None = None,
        limit: int = 15,
    ) -> list[CardIndexEntry]:
        """Pre-filter compact index entries before Designer/Teacher selects 1-2 cards."""
        results: list[CardIndexEntry] = []
        tag_set = {t.lower() for t in (tags or [])}
        for entry in self.get_index():
            if target_role:
                roles = (
                    [entry.target_role]
                    if isinstance(entry.target_role, str)
                    else entry.target_role
                )
                if target_role not in roles and "all" not in roles:
                    continue
            if scenario and scenario not in entry.scenarios:
                continue
            if mastery_level and mastery_level not in entry.mastery_level:
                continue
            if category and category != entry.category:
                continue
            if tag_set and not (tag_set & {t.lower() for t in entry.tags}):
                continue
            results.append(entry)
            if len(results) >= limit:
                break
        return results

    def load_cards(self, card_ids: list[str], *, max_cards: int = 3) -> list[LoadedCard]:
        """Load full markdown text for at most `max_cards` IDs (never dump all 250 cards)."""
        if len(card_ids) > max_cards:
            raise ValueError(
                f"Context-budget violation: requested {len(card_ids)} cards, max allowed is {max_cards}."
            )
        by_id = {c.card_id: c for c in self.get_index()}
        loaded: list[LoadedCard] = []
        for cid in card_ids:
            entry = by_id.get(cid)
            if entry is None:
                continue
            card_path = self.kb_root / entry.path
            if card_path.exists():
                loaded.append(
                    LoadedCard(
                        entry=entry,
                        content=card_path.read_text(encoding="utf-8"),
                    )
                )
        return loaded

    def get_conflict_rules(self) -> str:
        """Read runtime P1-P17 conflict arbitration matrix."""
        if self._conflict_rules_cache is not None:
            return self._conflict_rules_cache
        path = self.kb_root / "CONFLICT_PRIORITY.md"
        if not path.exists():
            return ""
        self._conflict_rules_cache = path.read_text(encoding="utf-8")
        return self._conflict_rules_cache
