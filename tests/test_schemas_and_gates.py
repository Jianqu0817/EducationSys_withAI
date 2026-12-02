"""Tests for the 4 frozen JSON schemas and P2/P15/P16/P17 pedagogical hard gates."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest
from pydantic import ValidationError

from src.harness.gates import EvidenceGate, ForbiddenPhraseGuard, IsolatedAssessorInput, SanitizedTurn
from src.harness.models import (
    AssessmentReport,
    LearnerProfile,
    LearnerState,
    LessonBlueprint,
    ProposedMasteryUpdate,
    RevisionDirective,
    StageSpec,
    UIEvent,
)

SCHEMAS_DIR = Path(__file__).resolve().parents[1] / "schemas"


def test_exported_schemas_validate_canonical_models() -> None:
    learner = LearnerState(profile=LearnerProfile(learner_id="u1", display_name="Alice"))
    blueprint = LessonBlueprint(
        blueprint_id="bp_1",
        topic="Self-Attention",
        stages=[
            StageSpec(
                stage_id="s1",
                title="Probe",
                objective="Check baseline",
                bound_card_ids=["GD_001"],
                exit_criteria="Predict bottleneck",
            )
        ],
    )
    report = AssessmentReport(
        report_id="rep_1",
        session_id="sess_1",
        blueprint_id="bp_1",
        tone_score=4.6,
        structure_score=2.0,
        directive=RevisionDirective(
            action="Require counterexample",
            trigger_condition="On self-report",
            acceptance_check="Own-words explanation",
        ),
    )
    event = UIEvent(
        event_id="ev_1",
        seq=1,
        session_id="sess_1",
        type="stage_change",
        payload={"stage_id": "s1", "stage_index": 0},
    )

    assert report.pseudo_effective_flag is True  # P16: high tone + low structure

    pairs = [
        ("learner_state.schema.json", learner.model_dump(mode="json")),
        ("lesson_blueprint.schema.json", blueprint.model_dump(mode="json")),
        ("assessment_report.schema.json", report.model_dump(mode="json")),
        ("ui_events.schema.json", event.model_dump(mode="json")),
    ]
    for filename, instance in pairs:
        schema = json.loads((SCHEMAS_DIR / filename).read_text(encoding="utf-8"))
        jsonschema.validate(instance=instance, schema=schema)


def test_p2_evidence_gate_blocks_self_report_and_short_quotes() -> None:
    self_rep = ProposedMasteryUpdate(
        concept_id="c1",
        concept_name="Softmax Scaling",
        proposed_status="mastered",
        evidence_type="self_report",
        evidence_quote="我懂了！",
    )
    dec1 = EvidenceGate.evaluate_update(self_rep)
    assert dec1.gate_passed is False
    assert dec1.final_status == "tentative"

    short_quote = ProposedMasteryUpdate(
        concept_id="c1",
        concept_name="Softmax Scaling",
        proposed_status="mastered",
        evidence_type="explain_in_own_words",
        evidence_quote="好",
    )
    dec2 = EvidenceGate.evaluate_update(short_quote)
    assert dec2.gate_passed is False
    assert dec2.final_status == "tentative"

    valid_perf = ProposedMasteryUpdate(
        concept_id="c1",
        concept_name="Softmax Scaling",
        proposed_status="mastered",
        evidence_type="explain_in_own_words",
        evidence_quote="因为点积随维度增大方差变大，除以根号dk可以避免softmax饱和。",
        solo_level=4,
    )
    dec3 = EvidenceGate.evaluate_update(valid_perf)
    assert dec3.gate_passed is True
    assert dec3.final_status == "mastered"


def test_p15_forbidden_phrase_guard() -> None:
    bad_text = "你真棒！讲完这里了，请问听懂了吗？下次细心点哦。"
    violations = ForbiddenPhraseGuard.scan(bad_text)
    rule_ids = {v.rule_id for v in violations}
    assert "P10_NO_GENERIC_PRAISE" in rule_ids
    assert "P15_NO_GENERIC_CHECK" in rule_ids
    assert "P15_NO_VAGUE_WARNING" in rule_ids

    good_text = "你准确抓住了点积方差随 d_k 线性放大的因果链。现在试着用反例检验一下：如果 d_k=1 会怎样？"
    assert ForbiddenPhraseGuard.scan(good_text) == []


def test_p17_isolated_assessor_forbids_extra_context_fields() -> None:
    with pytest.raises(ValidationError):
        IsolatedAssessorInput(
            session_id="s1",
            blueprint_id="bp1",
            topic="Attention",
            target_depth="apply",
            sanitized_turns=[SanitizedTurn(role="user", content="hello")],
            teacher_system_prompt="SECRET PROMPT",  # type: ignore[call-arg]
        )
