"""Tests for JSONL event/transcript persistence and SQLite WAL L1-L4 Learner Memory."""

from __future__ import annotations

from pathlib import Path

from src.harness.models import CanonicalMessage, ProposedMasteryUpdate, UIEvent
from src.harness.storage import JsonlSessionStore, SQLiteStore


def test_jsonl_append_replay_and_corrupt_line_tolerance(tmp_path: Path) -> None:
    store = JsonlSessionStore(tmp_path)
    sid = "sess_jsonl"
    store.append_message(
        CanonicalMessage(message_id="m1", session_id=sid, role="user", content="Hi")
    )
    # Inject a corrupt line manually
    msg_file = store.session_dir(sid) / "messages.jsonl"
    with msg_file.open("a", encoding="utf-8") as fh:
        fh.write("{broken json line\n")
    store.append_message(
        CanonicalMessage(message_id="m2", session_id=sid, role="assistant", content="Hello")
    )
    msgs = store.read_messages(sid)
    assert [m.message_id for m in msgs] == ["m1", "m2"]

    for seq in (1, 2, 3):
        store.append_event(
            UIEvent(event_id=f"e{seq}", seq=seq, session_id=sid, type="text_message_content", payload={"n": seq})
        )
    replayed = store.read_events(sid, after_seq=1)
    assert [e.seq for e in replayed] == [2, 3]


def test_sqlite_4_layer_memory_and_storage_p2_enforcement(tmp_path: Path) -> None:
    db = SQLiteStore(tmp_path / "test.db")
    lid = "learner_01"
    db.get_or_create_learner(lid, display_name="Jianqu", background="CS undergrad")
    db.update_profile(lid, {"cognitive_style_summary": "Prefers analogies before math."})

    # Attempt P2 bypass via storage layer -> MUST still cap at tentative
    dec_bad, ks_bad = db.apply_gated_mastery_update(
        lid,
        ProposedMasteryUpdate(
            concept_id="qkv_scale",
            concept_name="QKV Scaling",
            proposed_status="mastered",
            evidence_type="self_report",
            evidence_quote="嗯嗯我懂了",
        ),
        session_id="s1",
    )
    assert dec_bad.gate_passed is False
    assert ks_bad.status == "tentative"

    # Valid performance evidence promotes to mastered
    dec_ok, ks_ok = db.apply_gated_mastery_update(
        lid,
        ProposedMasteryUpdate(
            concept_id="qkv_scale",
            concept_name="QKV Scaling",
            proposed_status="mastered",
            evidence_type="counterexample",
            evidence_quote="如果不除以sqrt(d_k)，高维点积方差放大导致softmax梯度趋近于零。",
            solo_level=4,
        ),
        session_id="s1",
    )
    assert dec_ok.gate_passed is True
    assert ks_ok.status == "mastered"

    # L3 Proposition Graph
    p1 = db.upsert_proposition(lid, statement="Dot-product variance grows linearly with d_k", domain_tag="transformer")
    p2 = db.upsert_proposition(lid, statement="Dividing by sqrt(d_k) keeps softmax gradients healthy", domain_tag="transformer")
    db.add_reasoning_chain(lid, premise_prop_ids=[p1.prop_id], conclusion_prop_id=p2.prop_id, justification="Unit variance")

    # L4 User-editable & deletable Insights
    ins1 = db.add_user_insight(
        lid,
        category="effective_analogy",
        summary="Library search query/key analogy clicked quickly.",
        evidence_quote="用图书馆检索目录来比喻 Query/Key 我一下子就通了",
    )
    ins2 = db.add_user_insight(
        lid,
        category="friction_trigger",
        summary="Temporary note to delete",
        evidence_quote="这里有点快",
    )
    db.update_user_insight(lid, ins1.insight_id, summary="Library search analogy works very well.", pinned=True)
    db.delete_user_insight(lid, ins2.insight_id)

    state = db.get_full_learner_state(lid)
    assert state.profile.cognitive_style_summary == "Prefers analogies before math."
    assert state.knowledge_states["qkv_scale"].status == "mastered"
    assert len(state.proposition_graph.propositions) == 2
    assert len(state.proposition_graph.chains) == 1
    assert len(state.user_insights) == 1
    assert state.user_insights[0].user_edited is True
    assert state.user_insights[0].pinned is True
