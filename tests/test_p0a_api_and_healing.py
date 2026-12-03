"""P0-A: intake and uploads, teacher tool recovery, and live board context."""

import json

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.harness.projection import build_dynamic_system_prompt
from src.harness.providers.base import StreamDelta
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime


@pytest.fixture
def runtime(tmp_path):
    return LearningHarnessRuntime(settings=HarnessSettings(lh_data_dir=str(tmp_path), _env_file=None), force_fake=True)


def test_intake_messages_and_prepare(runtime):
    with TestClient(create_app(runtime=runtime)) as client:
        draft = client.post("/api/courses/intake").raise_for_status().json()
        url = f"/api/courses/intake/{draft['course_id']}"
        assert draft["opening"] and client.get(url).json()["phase"] == "intake"
        assert client.post(url + "/prepare").status_code == 409
        first = client.post(url + "/messages", json={"message": "我想学特征值"}).raise_for_status().json()
        assert not first["decision"]["ready"]
        goal = "我想能用二维矩阵判断哪个方向只发生缩放"
        second = client.post(url + "/messages", json={"message": goal}).raise_for_status().json()
        assert second["view"]["phase"] == "ready"
        decision = second["decision"]
        assert decision["ready"] and not decision["needs_web_research"]
        assert decision["goal"] == goal and decision["level"]
        assert client.post(url + "/prepare", json={"persona_id": "missing", "scene_id": "clean_white"}).status_code == 422
        prepared = client.post(url + "/prepare").raise_for_status().json()
        assert (prepared["session"]["persona_id"], prepared["session"]["scene_id"]) == ("zhipu_xiaoz", "clean_white")
        reopened = client.get("/api/sessions/" + draft["course_id"]).json()["session"]
        assert (reopened["persona_id"], reopened["scene_id"]) == ("zhipu_xiaoz", "clean_white")
        assert prepared["session_id"] == prepared["session"]["session_id"] == draft["course_id"]
        assert prepared["blueprint"]["stages"] and client.get(url).json()["phase"] == "lesson"


def test_multipart_upload_binds_draft_and_session(runtime):
    with TestClient(create_app(runtime=runtime)) as client:
        draft = client.post("/api/courses/intake").raise_for_status().json()["course_id"]
        session = client.post("/api/sessions", json={"topic": "矩阵"}).raise_for_status().json()["session"]["session_id"]
        for field, owner, name in [("course_id", draft, "讲义.md"), ("session_id", session, "例题.txt")]:
            response = client.post("/api/grounding/upload", data={field: owner},
                                   files={"file": (name, "矩阵使向量发生变换。".encode(), "text/plain")})
            material = response.raise_for_status().json()
            assert material["title"] == name and material["chunk_count"] > 0
            assert client.get("/api/grounding/" + material["doc_id"]).json()["chunks"]
            view = client.get(f"/api/courses/intake/{draft}" if field == "course_id" else f"/api/sessions/{session}").json()
            assert material["doc_id"] in (view if field == "course_id" else view["session"])["source_doc_ids"]
        assert client.post("/api/grounding/upload", files={"file": ("bad.exe", b"data")}).status_code == 415


async def test_teacher_tool_healing_and_missing_pointer_feedback(runtime, monkeypatch):
    session, _ = await runtime.create_session(topic="矩阵")
    provider, _ = runtime.registry.get_provider()
    monkeypatch.setattr(provider, "provider_name", "fixture")
    feedback = []

    async def stream(*, messages, **_):
        if messages[-1].role == "tool":
            feedback.append(json.loads(messages[-1].content))
            yield StreamDelta(text_delta="继续看矩阵的变换。")
            return
        calls = [
            ("patch_whiteboard", {"nodes": json.dumps([{"id": "basis", "label": "基向量"}])}),
            ("patch_whiteboard", {"action": "upsert_block", "block": json.dumps({
                "element_id": "matrix-board", "kind": "markdown_math", "data": {"markdown": "$A$"},
            })}),
            ("direct_stage", {"emotion": "focused", "pose": "point", "pointer_target_id": "BOARD:MATRIX-BOARD", "beat_index": "2"}),
            ("direct_stage", {"emotion": "focused", "pose": "point", "pointer_target_id": "missing"}),
        ]
        for index, (name, args) in enumerate(calls):
            yield StreamDelta(tool_call_index=index, tool_name=name, tool_args_delta=json.dumps(args))

    monkeypatch.setattr(provider, "stream", stream)
    await runtime.submit_turn(session.session_id, "画一个图说明矩阵变换")
    await runtime.wait_for_turn(session.session_id)
    events = runtime.jsonl_store.read_events(session.session_id)
    assert any(e.type == "whiteboard_patch" and e.payload["nodes"][0]["id"] == "basis" for e in events if e.payload.get("nodes"))
    directive, = [e.payload for e in events if e.type == "stage_directive"]
    assert directive["pointer"]["target_id"] == "matrix-board" and directive["beat_index"] == 2
    assert feedback[0]["error"] and "matrix-board" in feedback[0]["valid_element_ids"]
    assert events[-1].type == "run_finished"


async def test_dynamic_prompt_exposes_board_targets(runtime):
    session, blueprint = await runtime.create_session(topic="矩阵")
    prompt = build_dynamic_system_prompt(
        teacher_skill_prompt="老师", blueprint=blueprint, session=session, kb_loader=runtime.kb_loader,
        learner=runtime.sqlite_store.get_full_learner_state(session.learner_id),
        board_target_ids=["matrix-board", "basis-node"],
    )
    assert any("matrix-board" in line and "basis-node" in line for line in prompt.splitlines())
