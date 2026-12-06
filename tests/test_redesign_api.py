"""Contract checks against the real application with isolated local data."""
import json
import sys
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.harness.models import ProposedMasteryUpdate
from src.harness.providers.registry import HarnessSettings


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    settings = HarnessSettings(lh_data_dir=str(tmp_path / "data"), zhihu_cli_path=sys.executable,
                               zhihu_access_secret="local-test-value", _env_file=None)
    with TestClient(create_app(settings=settings, force_fake=True), base_url="http://127.0.0.1",
                    client=("127.0.0.1", 50000)) as running:
        yield running


def make_session(client, **options):
    response = client.post("/api/sessions", json={"topic": "缩放点积注意力", "scenario": "general", **options})
    session = response.raise_for_status().json()["session"]
    assert session["persona_id"] == "zhipu_xiaoz"
    return "/api/sessions/" + session["session_id"]


def test_catalog_sources_and_due_flags(client, tmp_path):
    runtime = client.app.state.runtime
    status = client.get("/api/zhihu/status").raise_for_status()
    assert status.json() == {"cli_available": True, "has_access_secret": True, "default_transport": "cli"}
    assert "local-test-value" not in status.text and sys.executable not in status.text

    catalog = client.get("/api/galaxies").raise_for_status().json()
    assert [galaxy["id"] for galaxy in catalog["galaxies"]] == ["ai", "game-theory", "chips", "cognition"]
    assert catalog["zhihu_cli_available"] is True
    topic = catalog["galaxies"][0]["topics"][0]
    assert topic["sourceExcerpt"] and not topic["dueReview"]
    runtime.sqlite_store.apply_gated_mastery_update("due-learner", ProposedMasteryUpdate(
        concept_id="scale", concept_name="缩放点积", proposed_status="mastered",
        evidence_type="independent_solve", evidence_quote="先用各向量对应元素相乘相加，再除以向量维度的平方根。",
        solo_level=4,
    ), session_id="earlier-lesson", topic=topic["title"], now=datetime.now(timezone.utc) - timedelta(days=90))
    assert client.get("/api/galaxies?learner_id=due-learner").json()["galaxies"][0]["topics"][0]["dueReview"]
    assert not client.get("/api/galaxies").json()["galaxies"][0]["topics"][0]["dueReview"]
    runtime.settings.zhihu_cli_path = str(tmp_path / "missing-zhihu-cli")
    assert client.get("/api/zhihu/status").json()["cli_available"] is False
    assert client.get("/api/galaxies").json()["zhihu_cli_available"] is False


def test_route_actions_and_notes_reuse_durable_lesson_state(client):
    path = make_session(client)
    initial = client.get(path + "/pedagogy-route").raise_for_status().json()
    assert initial["steps"] and initial["active_step_id"] == initial["steps"][0]["id"]
    assert not initial["branch_triggered"] and initial["loop_count"] == 0
    assert client.post(path + "/pedagogy-action", json={"action": "skip"}).status_code == 422
    for action in ("advance", "remediate"):
        response = client.post(path + "/pedagogy-action", json={"action": action}).raise_for_status().json()
        client.portal.call(client.app.state.runtime.wait_for_turn, path.rsplit("/", 1)[1])
        assert response["turn_id"]
    route = client.get(path + "/pedagogy-route").raise_for_status().json()
    assert route["branch_triggered"] and route["loop_count"] >= 1
    assert client.get("/api/sessions/missing/pedagogy-route").status_code == 404
    runtime = client.app.state.runtime
    client.portal.call(runtime._emit_event, path.rsplit("/", 1)[1], None, "whiteboard_patch", {
        "action": "upsert_block", "page_id": "page_1", "block": {
            "element_id": "variance", "kind": "markdown_math", "title": "点积方差",
            "data": {"markdown": r"方差为 $d_k$。"},
        },
    })
    notes = client.get(path + "/notes").raise_for_status().json()
    assert notes["route"] == route
    assert notes["board_pages"][0]["blocks"][0]["markdown"] == "方差为 $d_k$。"
    assert notes["messages"] and notes["board_events"] and notes["board_pages"]
    assert {event["type"] for event in notes["board_events"]} == {"whiteboard_patch"}
    assert all(message["role"] in {"assistant", "user"} for message in notes["messages"])
    assert "mastered" not in client.get(path + "/stream").text

    result = json.dumps({
        "new_stage_index": route["current_stage_index"], "new_stage_id": route["current_stage_id"],
        "hint_level": 2, "hint_stage_name": "hint", "using_fallback_card": True, "needs_macro_replan": False,
    })
    for attempt in ("fallback-start", "fallback-continued"):
        client.portal.call(runtime._emit_event, path.rsplit("/", 1)[1], None, "tool_call_result", {
            "tool_call_id": attempt, "name": "log_learning_signal", "result": result,
        })
    updated = client.get(path + "/pedagogy-route").raise_for_status().json()
    assert updated["loop_count"] == route["loop_count"] + 1


def test_board_explanations_use_side_chat_and_course_sources(client):
    runtime = client.app.state.runtime
    bound = runtime.grounding.ingest_text(title="注意力论文摘录", text="维度决定点积方差，缩放可以控制方差。")
    runtime.grounding.ingest_text(title="另一节课的摘录", text="缩放点积方差重复很多次。")
    path = make_session(client, source_doc_ids=[bound.doc_id])
    payload = {"element_id": "variance", "title": "点积方差", "snippet": "控制方差"}
    sources = client.post(path + "/board-explain", json={**payload, "mode": "source"}).raise_for_status().json()["sources"]
    assert {source["doc_id"] for source in sources} == {bound.doc_id}
    assert sources[0]["anchor_id"] == bound.chunks[0].anchor_id
    assert client.post(make_session(client) + "/board-explain", json={**payload, "mode": "source"}).json() == {"sources": []}
    for mode in ("why", "analogy"):
        assert client.post(path + "/board-explain", json={**payload, "mode": mode}).raise_for_status().json()["answer"]
    assert len(client.get(path + "/side-chats").raise_for_status().json()["side_chats"]) == 2
    notes = client.get(path + "/notes").raise_for_status().json()
    assert {source["doc_id"] for source in notes["sources"]} == {bound.doc_id}
    assert "source_path" not in notes["sources"][0]


def test_ui_theme_persists_and_keeps_legacy_polarity(client):
    assert client.get("/api/settings").json()["ui_theme"] == "zhihu_sky"
    for theme, polarity in [("warm_paper", "light"), ("deep_space", "dark")]:
        saved = client.patch("/api/settings", json={"ui_theme": theme}).raise_for_status().json()
        assert (saved["ui_theme"], saved["theme"]) == (theme, polarity)
        assert client.get("/api/settings").json()["ui_theme"] == theme
    assert client.patch("/api/settings", json={"ui_theme": "invalid"}).status_code == 422
    unchanged = client.patch("/api/settings", json={"theme": "dark"}).raise_for_status().json()
    assert unchanged["ui_theme"] == "deep_space"
    legacy = client.patch("/api/settings", json={"theme": "light"}).raise_for_status().json()
    assert (legacy["ui_theme"], legacy["theme"]) == ("zhihu_sky", "light")
