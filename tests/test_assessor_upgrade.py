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


@pytest.mark.parametrize("has_active_directive", [True, False])
async def test_assessor_repairs_with_validation_error_and_the_same_isolated_input(
    tmp_path: Path, has_active_directive: bool,
) -> None:
    directive = {
        "action": "Solicit a reason",
        "trigger_condition": "Before advancing",
        "acceptance_check": "Learner gives a reason",
    }
    input_data = IsolatedAssessorInput(
        session_id="s1", blueprint_id="b1", topic="Fractions", target_depth="apply",
        sanitized_turns=[SanitizedTurn(turn_id="t1", stage_id="stage_probe", role="user", content="因为分母不能为零")],
        active_directive=directive if has_active_directive else None,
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
    assert report.previous_directive_passed is (True if has_active_directive else None)
    assert report.previous_directive_note == (valid["previous_directive_note"] if has_active_directive else "")
    assert report.pseudo_effective_flag is True
    first_call, repair_call = provider.calls
    assert [m.role for m in first_call] == [m.role for m in repair_call] == ["system", "user"]
    assert json.loads(first_call[1].content) == json.loads(repair_call[1].content) == input_data.model_dump()
    assert "structure_score" in repair_call[0].content
    assert "REJECTED_RAW_OUTPUT" not in repair_call[0].content
    for messages in (first_call, repair_call):
        schema, _ = json.JSONDecoder().raw_decode(messages[0].content.split("Output JSON Schema:\n", 1)[1])
        update = schema["$defs"]["ProposedMasteryUpdate"]["properties"]
        assert update["proposed_status"]["enum"] == ["unseen", "tentative", "mastered"]
        assert "independent_solve" in update["evidence_type"]["enum"]
        assert schema["$defs"]["MRBenchEightDim"]["type"] == "object"
        assert {"report_id", "session_id", "blueprint_id", "isolated_context_verified", "created_at"}.isdisjoint(
            schema["properties"]
        )
        assert set(schema["required"]) <= schema["properties"].keys()


@pytest.fixture
def assessor_case() -> tuple[IsolatedAssessorInput, dict]:
    input_data = IsolatedAssessorInput(
        session_id="s1", blueprint_id="b1", topic="Fractions", target_depth="apply",
        sanitized_turns=[
            SanitizedTurn(turn_id="t0", stage_id="stage_probe", role="assistant", content="分母不能为零，否则除法无定义"),
            SanitizedTurn(turn_id="t1", stage_id="stage_probe", role="user", content="因为分母不能为零"),
        ],
    )
    valid = {
        "tone_score": 4.5,
        "structure_score": 2,
        "directive": {
            "action": "Solicit a reason",
            "trigger_condition": "Before advancing",
            "acceptance_check": "Learner gives a reason",
        },
        "proposed_mastery_updates": [{
            "concept_id": "fractions",
            "concept_name": "Fractions",
            "proposed_status": "mastered",
            "evidence_type": "explain_in_own_words",
            "evidence_quote": "因为分母不能为零",
        }],
    }
    return input_data, valid


@pytest.mark.parametrize("invalid_field", ["proposed_status", "evidence_type", "mrbench_8dim"])
async def test_assessor_repairs_schema_violations_without_coercing_them(
    tmp_path: Path, assessor_case: tuple[IsolatedAssessorInput, dict], invalid_field: str,
) -> None:
    input_data, valid = assessor_case
    invalid = json.loads(json.dumps(valid))
    if invalid_field == "mrbench_8dim":
        invalid[invalid_field] = [2] * 8
    else:
        invalid["proposed_mastery_updates"][0][invalid_field] = "INVALID_ENUM"
    provider = ScriptedAssessorProvider(json.dumps(invalid), json.dumps(valid))
    report, _, _ = await AssessorAgent(data_dir=tmp_path).assess(
        isolated_input=input_data, provider=provider, model_name="fixture",
    )
    assert len(provider.calls) == 2
    assert invalid_field in provider.calls[1][0].content.split("Validation error:", 1)[1]
    assert report.proposed_mastery_updates[0].proposed_status == "mastered"
    assert report.proposed_mastery_updates[0].evidence_type == "explain_in_own_words"
    assert report.mrbench_8dim is None


@pytest.mark.parametrize("previous_fields", [
    {},
    {"previous_directive_passed": True},
    {"previous_directive_passed": False},
    {"previous_directive_passed": None, "previous_directive_note": "无上次指令"},
    {"previous_directive_passed": True, "previous_directive_note": "无上次指令"},
    {"previous_directive_passed": False, "previous_directive_note": "不适用"},
    {"previous_directive_passed": "不适用", "previous_directive_note": "无上次指令"},
    {"previous_directive_passed": "N/A", "previous_directive_note": None},
])
async def test_assessor_normalizes_inapplicable_directive_fields_without_repair(
    tmp_path: Path, assessor_case: tuple[IsolatedAssessorInput, dict], previous_fields: dict,
) -> None:
    input_data, valid = assessor_case
    provider = ScriptedAssessorProvider(json.dumps({**valid, **previous_fields}))
    report, prompt_tokens, completion_tokens = await AssessorAgent(data_dir=tmp_path).assess(
        isolated_input=input_data, provider=provider, model_name="fixture",
    )
    assert report.previous_directive_passed is None
    assert report.previous_directive_note == ""
    assert report.tone_score == valid["tone_score"]
    assert report.structure_score == valid["structure_score"]
    assert report.proposed_mastery_updates[0].evidence_quote == "因为分母不能为零"
    assert len(provider.calls) == 1
    assert (prompt_tokens, completion_tokens) == (5, 7)
    assert json.loads(provider.calls[0][1].content) == input_data.model_dump()


@pytest.mark.parametrize(("passed", "note"), [
    (True, "t1: 因为分母不能为零"),
    (False, "t0: 老师直接给出了理由，没有先追问学生"),
    (None, "本轮没有触发该指令，无法评估"),
])
async def test_assessor_preserves_applicable_directive_fields(
    tmp_path: Path, assessor_case: tuple[IsolatedAssessorInput, dict], passed: bool | None, note: str,
) -> None:
    input_data, valid = assessor_case
    input_data = input_data.model_copy(update={"active_directive": valid["directive"]})
    valid.update(previous_directive_passed=passed, previous_directive_note=note)
    provider = ScriptedAssessorProvider(json.dumps(valid))
    report, _, _ = await AssessorAgent(data_dir=tmp_path).assess(
        isolated_input=input_data, provider=provider, model_name="fixture",
    )
    assert report.previous_directive_passed is passed
    assert report.previous_directive_note == note
    assert len(provider.calls) == 1


@pytest.mark.parametrize("passed", [True, False, None])
@pytest.mark.parametrize("note_fields", [{}, {"previous_directive_note": ""}, {"previous_directive_note": " \n\t"}])
@pytest.mark.parametrize("repair_succeeds", [True, False])
async def test_assessor_requires_note_for_active_directive_even_after_repair(
    tmp_path: Path, assessor_case: tuple[IsolatedAssessorInput, dict],
    passed: bool | None, note_fields: dict, repair_succeeds: bool,
) -> None:
    input_data, valid = assessor_case
    input_data = input_data.model_copy(update={"active_directive": valid["directive"]})
    invalid = {**valid, "previous_directive_passed": passed, **note_fields}
    note = "t1: 因为分母不能为零" if passed is not None else "本轮没有触发该指令，无法评估"
    repaired = {**invalid, "previous_directive_note": note}
    provider = ScriptedAssessorProvider(json.dumps(invalid), json.dumps(repaired if repair_succeeds else invalid))
    agent = AssessorAgent(data_dir=tmp_path)
    if repair_succeeds:
        report, prompt_tokens, completion_tokens = await agent.assess(
            isolated_input=input_data, provider=provider, model_name="fixture",
        )
        assert report.previous_directive_passed is passed
        assert report.previous_directive_note == note
        assert (prompt_tokens, completion_tokens) == (10, 14)
    else:
        with pytest.raises(AssessmentParseError, match="requires previous_directive_note"):
            await agent.assess(isolated_input=input_data, provider=provider, model_name="fixture")
    assert len(provider.calls) == 2
    assert "requires previous_directive_note" in provider.calls[1][0].content
    for messages in provider.calls:
        assert [message.role for message in messages] == ["system", "user"]
        assert json.loads(messages[1].content) == input_data.model_dump()


@pytest.mark.parametrize("has_active_directive", [True, False])
@pytest.mark.parametrize("evidence_quote", ["", " \n", "学生已经独立解出了所有分数题", "分母不能为零，否则除法无定义"])
async def test_assessor_rejects_mastery_without_verbatim_learner_evidence(
    tmp_path: Path, assessor_case: tuple[IsolatedAssessorInput, dict],
    has_active_directive: bool, evidence_quote: str,
) -> None:
    input_data, invalid = assessor_case
    if has_active_directive:
        input_data = input_data.model_copy(update={"active_directive": invalid["directive"]})
    invalid.update(previous_directive_passed=True, previous_directive_note="t1: 因为分母不能为零")
    invalid["proposed_mastery_updates"][0]["evidence_quote"] = evidence_quote
    provider = ScriptedAssessorProvider(json.dumps(invalid), json.dumps(invalid))
    with pytest.raises(AssessmentParseError, match="must quote a learner turn verbatim"):
        await AssessorAgent(data_dir=tmp_path).assess(
            isolated_input=input_data, provider=provider, model_name="fixture",
        )
    assert len(provider.calls) == 2
    assert "evidence_quote" in provider.calls[1][0].content
