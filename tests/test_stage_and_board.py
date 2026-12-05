"""Focused checks for the stage, board, and surface-style public contracts."""

import json
from pathlib import Path
from xml.etree import ElementTree as ET

import jsonschema
import pytest
from httpx import ASGITransport, AsyncClient

from src.api.app import create_app
from src.harness.models import ProposedMasteryUpdate, WhiteboardPatchPayload
from src.harness.projection import build_dynamic_system_prompt, current_board_target_ids
from src.harness.providers.base import StreamDelta
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime
from src.harness.svg_sanitizer import sanitize_svg

_SCHEMA = Path(__file__).resolve().parents[1] / "schemas" / "ui_events.schema.json"


@pytest.fixture
def classroom(tmp_path):
    (tmp_path / "personas.json").write_text(json.dumps({
        "personas": [{"id": "professor_logic", "voice": "先写公理，再展开推导。"}],
    }), encoding="utf-8")
    return LearningHarnessRuntime(settings=HarnessSettings(lh_data_dir=str(tmp_path), _env_file=None), force_fake=True)


def api(runtime):
    return AsyncClient(transport=ASGITransport(app=create_app(runtime=runtime)), base_url="http://test")


def sse_events(response):
    assert response.is_success and response.headers["content-type"].startswith("text/event-stream")
    validator = jsonschema.Draft202012Validator(json.loads(_SCHEMA.read_text(encoding="utf-8")))
    events = [json.loads(line[6:]) for line in response.text.splitlines() if line.startswith("data: ")]
    for event in events:
        validator.validate(event)
    return events


def test_svg_keeps_fragment_targets_and_removes_active_content():
    image = sanitize_svg("""<svg xmlns:xlink="http://www.w3.org/1999/xlink" onload="bad">
      <script>bad</script><foreignObject/><iframe/><animate/><style>@import "external";</style>
      <g id="shape" data-board-id="matrix" onclick="bad()" style="bad"><text>Q&nbsp;K</text></g>
      <use xlink:href="#shape"/><use xlink:href="https://bad.example/shape"/>
      <rect fill="url(https://bad.example/paint)"/><path marker-end="url(#shape)"/>
    </svg>""")
    assert ET.fromstring(image).tag == "{http://www.w3.org/2000/svg}svg"
    assert all(value in image for value in ('id="shape"', 'data-board-id="matrix"', 'href="#shape"', 'url(#shape)', "Q K"))
    assert all(value not in image for value in ("bad", "script", "foreignObject", "iframe", "animate", "style"))
    with pytest.raises(ValueError, match="SVG 格式有误"):
        sanitize_svg("<svg>")


async def test_live_turn_persists_and_streams_sanitized_board_and_stage(classroom, monkeypatch):
    async with api(classroom) as client:
        created = await client.post("/api/sessions", json={"topic": "矩阵"})
        sid = created.json()["session"]["session_id"]
        provider, _ = classroom.registry.get_provider()
        async def stream(*, tools, **_):
            stage_tool = next(tool for tool in tools if tool.name == "direct_stage")
            assert set(stage_tool.parameters["properties"]) == {
                "emotion", "pose", "pointer_target_id", "pointer_style", "pointer_label", "beat_index", "recommended_layout",
            }
            for index, (name, args) in enumerate([
                ("direct_stage", []),
                ("patch_whiteboard", {"action": "upsert_block", "block": {
                    "element_id": "figure", "kind": "svg_figure", "title": "矩阵示意",
                    "data": {"svg": '<svg onload="bad"><g id="matrix"/></svg>'},
                }}),
                ("direct_stage", {"emotion": "focused", "pose": "point", "pointer_target_id": "matrix",
                                  "pointer_style": "chalk_circle", "pointer_label": "矩阵", "recommended_layout": "stage"}),
            ]):
                yield StreamDelta(tool_call_index=index, tool_name=name, tool_args_delta=json.dumps(args))

        monkeypatch.setattr(provider, "stream", stream)
        turn = await client.post(f"/api/sessions/{sid}/turns", json={"message": "看图"})
        assert turn.status_code == 202
        events = sse_events(await client.get(f"/api/sessions/{sid}/stream"))

    diagrams = [e for e in events if e["type"] in ("whiteboard_patch", "stage_directive")]
    assert [e["type"] for e in diagrams] == ["whiteboard_patch", "stage_directive"]
    assert "onload" not in diagrams[0]["payload"]["block"]["data"]["svg"]
    assert diagrams[0]["payload"]["note"] == "矩阵示意"
    block = WhiteboardPatchPayload.model_validate(diagrams[0]["payload"]).block
    assert isinstance(block, dict) and block["kind"] == "svg_figure"
    assert diagrams[1]["payload"]["pointer"] == {"target_id": "matrix", "style": "chalk_circle", "label": "矩阵"}
    assert [e.model_dump(mode="json") for e in classroom.jsonl_store.read_events(sid)
            if e.type in ("whiteboard_patch", "stage_directive")] == diagrams
    assert events[-1]["type"] == "run_finished"


async def test_board_blocks_target_current_page_and_survive_replay(classroom):
    session, blueprint = await classroom.create_session(topic="Newton's second law")

    async def patch(args):
        result, _ = await classroom._execute_teacher_tool(
            session=session, blueprint=blueprint, turn_id="board-turn", tool_name="patch_whiteboard",
            arguments_json=json.dumps(args),
        )
        return json.loads(result)

    block = {"element_id": "notes", "kind": "markdown_doc", "title": "课堂笔记",
             "data": {"markdown": "# 牛顿第二定律\n\n$$F=ma$$\n\n|量|意义|\n|---|---|\n|m|质量|"}}
    receipt = await patch({"action": "new_page", "page_id": "page_3", "page_title": "板块模型", "block": block})
    assert receipt["ok"] and (receipt["page_id"], receipt["element_id"]) == ("page_3", "notes")
    assert "notes" in current_board_target_ids(classroom.jsonl_store.read_events(session.session_id))
    pointing, _ = await classroom._execute_teacher_tool(
        session=session, blueprint=blueprint, turn_id="board-turn", tool_name="direct_stage",
        arguments_json=json.dumps({"emotion": "focused", "pose": "point", "pointer_target_id": "notes"}),
    )
    assert "error" not in json.loads(pointing)
    formula = {"element_id": "formula", "kind": "markdown_math", "data": {"markdown": "$a=F/m$"}}
    implicit = await patch({"action": "upsert_block", "block": formula})
    assert implicit["page_id"] == "page_3"
    normalized = await patch({"page_id": "page_3", "block": {**formula, "element_id": "missing-action"}})
    assert normalized["action"] == "upsert_block" and normalized["page_id"] == "page_3"
    legacy = await patch({"action": "append_graph", "block": {**formula, "element_id": "legacy-block"}})
    assert legacy["action"] == "upsert_block"
    explicit = await patch({"action": "upsert_block", "page_id": "page_1", "block": formula})
    assert explicit["page_id"] == "page_1" and classroom._teaching_page(session.session_id) == "page_3"

    events = classroom.jsonl_store.read_events(session.session_id)
    validator = jsonschema.Draft202012Validator(json.loads(_SCHEMA.read_text(encoding="utf-8")))
    for event in events:
        validator.validate(event.model_dump(mode="json"))
    replayed = LearningHarnessRuntime(settings=classroom.settings, force_fake=True)
    assert replayed._teaching_page(session.session_id) == "page_3"
    assert set(current_board_target_ids(replayed.jsonl_store.read_events(session.session_id))) == {
        "notes", "formula", "missing-action", "legacy-block",
    }


@pytest.mark.parametrize("args", [
    {"action": "upsert_block", "page_id": "missing"},
    {"action": "focus_page", "page_id": "missing"},
    {"action": "clear_page", "page_id": "missing"},
    {"action": "new_page"},
    {"action": "clear_page", "page_id": "page_1"},
    {"action": "focus_page", "page_id": "page_1"},
])
async def test_board_rejects_unrenderable_commands_without_persisting_success(classroom, args):
    session, blueprint = await classroom.create_session(topic="Invalid board commands")
    args = {**args, "block": {"element_id": "notes", "kind": "markdown_math", "data": {"markdown": "$F=ma$"}}}
    before = classroom.jsonl_store.read_events(session.session_id)
    result, _ = await classroom._execute_teacher_tool(
        session=session, blueprint=blueprint, turn_id="invalid-board", tool_name="patch_whiteboard",
        arguments_json=json.dumps(args),
    )
    assert "error" in json.loads(result)
    assert classroom.jsonl_store.read_events(session.session_id) == before


async def test_persona_changes_surface_style_without_changing_rules_or_evidence(classroom):
    async with api(classroom) as client:
        catalog = (await client.get("/api/personas")).json()
        assert {p["id"] for p in catalog["personas"]} == {"zhipu_xiaoz", "mentor_warm", "professor_logic"}
        assert {"id": "seminar_day", "name": "日光研讨室", "description": "清透日光下的小班讨论。"} in catalog["scenes"]
        assert all("voice" not in p for p in catalog["personas"])
        response = await client.post("/api/sessions", json={
            "topic": "矩阵", "persona_id": "professor_logic", "scene_id": "seminar_day",
        })
    session, blueprint = classroom.get_session(response.json()["session"]["session_id"])
    assert (session.persona_id, session.scene_id) == ("professor_logic", "seminar_day")
    options = dict(teacher_skill_prompt="Teacher", blueprint=blueprint, session=session,
                   learner=classroom.sqlite_store.get_full_learner_state(session.learner_id), kb_loader=classroom.kb_loader)
    warm, logic, xiaoz = [build_dynamic_system_prompt(**options, persona=classroom.personas.teacher(id_))
                          for id_ in ("mentor_warm", "professor_logic", "zhipu_xiaoz")]
    assert len({prompt.split("## 教师表层风格")[0] for prompt in (warm, logic, xiaoz)}) == 1
    assert "小Z" in xiaoz and "小Z" not in warm and "小Z" not in logic
    assert classroom.kb_loader.get_conflict_rules() in logic
    assert "先写公理，再展开推导" in logic and "先写公理，再展开推导" not in warm
    decision, _ = classroom.sqlite_store.apply_gated_mastery_update(session.learner_id, ProposedMasteryUpdate(
        concept_id="matrix", concept_name="矩阵", proposed_status="mastered",
        evidence_type="self_report", evidence_quote="我理解矩阵点积了。",
    ), session_id=session.session_id)
    assert decision.final_status == "tentative"


async def test_mock_sse_puts_diagrams_before_pointer_beats_and_turns_the_page(classroom):
    async with api(classroom) as client:
        events = sse_events(await client.get("/api/mock/stream?delay_ms=0"))
    assert {"stage_change", "source_highlight", "whiteboard_patch", "interaction_card", "evidence_logged"} <= {
        e["type"] for e in events
    }
    cues = [(i, e["payload"]) for i, e in enumerate(events) if e["type"] == "stage_directive"]
    assert [cue["beat_index"] for _, cue in cues] == list(range(6))
    assert all(events[i + 1]["type"] == "text_message_content" for i, _ in cues)
    board = [(i, e["payload"]) for i, e in enumerate(events) if e["type"] == "whiteboard_patch"]
    assert board[0][0] < cues[0][0] and board[0][1]["block"]["kind"] == "svg_figure"
    svg = board[0][1]["block"]["data"]["svg"]
    targets = [cue["pointer"]["target_id"] for _, cue in cues if cue["pointer"]]
    assert targets == ["score-product", "score-scale", "attention-compare"]
    assert all(f'data-board-id="{target}"' in svg for target in targets[:2])
    assert any(i < cues[3][0] and patch["block"]["element_id"] == targets[-1]
               for i, patch in board if patch["block"])
    assert [(patch["page_id"], patch["block"]["kind"]) for _, patch in board if patch["block"]] == [
        ("page_1", "svg_figure"), ("page_1", "comparison_table"),
        ("page_2", "markdown_math"), ("page_2", "chart_spec"),
        ("page_3", "code_block"), ("page_3", "mermaid_diagram"), ("page_3", "concept_graph"),
    ]
    assert [patch["page_id"] for _, patch in board if patch["action"] == "new_page"] == ["page_2", "page_3"]
    student, = [e for e in events if e["type"] == "text_message_start" and e["payload"]["role"] == "user"]
    student_id = student["payload"]["message_id"]
    answer, stop = [e for e in events if e["payload"].get("message_id") == student_id and e != student]
    evidence, = [e for e in events if e["type"] == "evidence_logged"]
    assert student["payload"]["simulated"] and evidence["payload"]["simulated"]
    assert stop["type"] == "text_message_end" and stop["seq"] < evidence["seq"]
    assert answer["payload"]["delta"] == evidence["payload"]["evidence_quote"]
