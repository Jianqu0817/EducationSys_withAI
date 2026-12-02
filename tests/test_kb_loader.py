"""Tests for on-demand knowledge-base loading against the real 250-card MANIFEST.yaml."""

from __future__ import annotations

import pytest

from src.harness.kb_loader import PedagogyKBLoader


def test_kb_loader_indexes_all_250_cards_and_enforces_budget() -> None:
    loader = PedagogyKBLoader()
    index = loader.get_index()
    assert len(index) == 250

    paper_teacher_cards = loader.filter_index(target_role="teacher", scenario="paper", limit=5)
    assert 1 <= len(paper_teacher_cards) <= 5

    loaded = loader.load_cards([c.card_id for c in paper_teacher_cards[:2]], max_cards=3)
    assert len(loaded) == 2
    assert all(len(c.content) > 50 for c in loaded)

    with pytest.raises(ValueError, match="Context-budget violation"):
        loader.load_cards([c.card_id for c in index[:5]], max_cards=3)

    rules = loader.get_conflict_rules()
    assert "P2. 证据门控" in rules
    assert "P17. 评估隔离红线" in rules
