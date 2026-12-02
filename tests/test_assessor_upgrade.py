"""Focused regression coverage for the independent assessor contract."""

from __future__ import annotations

import json
from pathlib import Path

import jsonschema
import pytest
from pydantic import ValidationError

from src.agents.assessor import AssessmentParseError, AssessorAgent
from src.harness.gates import IsolatedAssessorInput, SanitizedTurn
from src.harness.models.assessment_report import AssessmentReport, MRBenchEightDim, RevisionDirective
from src.harness.providers.base import LLMProvider, ProviderMessage, StreamDelta


class ScriptedAssessorProvider(LLMProvider):
    def __init__(self, *responses: str) -> None:
        self.responses = iter(responses)
        self.calls: list[list[ProviderMessage]] = []

    async def stream(self, *, messages: list[ProviderMessage], **kwargs):
        self.calls.append(messages)
        yield StreamDelta(text_delta=next(self.responses), prompt_tokens=5, completion_tokens=7)


def test_mrbench_totals_vetoes_and_strict_dimension_values() -> None:
    all_two = dict.fromkeys(MRBenchEightDim.model_fields, 2)
    rubric = MRBenchEightDim(**all_two)
    assert rubric.total_score == 16
    assert rubric.passed
    report = AssessmentReport(
        report_id="r1", session_id="s1", blueprint_id="b1", tone_score=4.5, structure_score=4.5,
        directive=RevisionDirective(action="Ask why", trigger_condition="On an answer", acceptance_check="A reason"),
        mrbench_8dim=rubric,
        previous_directive_passed=True,
        previous_directive_note="t1: the learner explained the reason.",
    )
    schema_path = Path(__file__).resolve().parents[1] / "schemas" / "assessment_report.schema.json"
    schema = json.loads(schema_path.read_text(encoding="utf-8"))
    jsonschema.validate(report.model_dump(mode="json"), schema)
    for veto in ("mistake_identification", "tone"):
        rubric = MRBenchEightDim(**{**all_two, veto: 0})
        assert rubric.total_score == 14
        assert rubric.veto_triggered
        assert not rubric.passed
    for invalid in (-1, 3, "2", True, 1.5):
        with pytest.raises(ValidationError):
            MRBenchEightDim(**{**all_two, "tone": invalid})


async def test_assessor_stops_after_two_invalid_outputs(tmp_path: Path) -> None:
    provider = ScriptedAssessorProvider("not JSON", '["REJECTED_RAW_OUTPUT"]')
    input_data = IsolatedAssessorInput(session_id="s1", blueprint_id="b1", topic="Fractions", target_depth="apply")
    with pytest.raises(AssessmentParseError, match="Expected a single JSON object"):
        await AssessorAgent(data_dir=tmp_path).assess(
            isolated_input=input_data, provider=provider, model_name="fixture",
        )
    assert len(provider.calls) == 2
    assert "Validation error:" in provider.calls[1][0].content


async def test_assessor_repairs_with_validation_error_and_the_same_isolated_input(tmp_path: Path) -> None:
    directive = {
        "action": "Solicit a reason",
        "trigger_condition": "Before advancing",
        "acceptance_check": "Learner gives a reason",
    }
    input_data = IsolatedAssessorInput(
        session_id="s1", blueprint_id="b1", topic="Fractions", target_depth="apply",
        sanitized_turns=[SanitizedTurn(turn_id="t1", stage_id="stage_probe", role="user", content="因为分母不能为零")],
        active_directive=directive,
    )
    valid = {
        "tone_score": 4.5,
        "structure_score": 2,
        "directive": {
            "target_role": "teacher",
            "action": "Ask about another fraction",
            "trigger_condition": "Next fraction",
            "acceptance_check": "Learner explains",
        },
        "previous_directive_passed": True,
        "previous_directive_note": "t1: 因为分母不能为零",
    }
    invalid = {**valid, "structure_score": "REJECTED_RAW_OUTPUT"}
    provider = ScriptedAssessorProvider(json.dumps(invalid), json.dumps(valid))
    report, prompt_tokens, completion_tokens = await AssessorAgent(data_dir=tmp_path).assess(
        isolated_input=input_data, provider=provider, model_name="fixture",
    )

    assert (prompt_tokens, completion_tokens) == (10, 14)
    assert report.session_id == "s1" and report.blueprint_id == "b1" and report.isolated_context_verified
    assert report.previous_directive_passed is True
    assert report.pseudo_effective_flag is True
    first_call, repair_call = provider.calls
    assert [m.role for m in first_call] == [m.role for m in repair_call] == ["system", "user"]
    assert json.loads(first_call[1].content) == json.loads(repair_call[1].content) == input_data.model_dump()
    assert "structure_score" in repair_call[0].content
    assert "REJECTED_RAW_OUTPUT" not in repair_call[0].content
