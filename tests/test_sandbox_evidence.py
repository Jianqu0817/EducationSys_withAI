"""Local approval and server-verified practice, using only synthetic workspace data."""

import json
from functools import partial

from fastapi.testclient import TestClient

from src.api.app import create_app
from src.harness.providers.registry import HarnessSettings


def _client(app):
    return TestClient(app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000))


def _new_session(client):
    created = client.post("/api/sessions", json={"topic": "初等 Python 函数", "scenario": "skill"})
    assert created.status_code == 200
    return created.json()["session"]["session_id"]


def test_workspace_rejects_escape_unapproved_token_and_other_origin(tmp_path):
    workspace = tmp_path / "practice"
    workspace.mkdir()
    with _client(create_app(settings=HarnessSettings(lh_data_dir=str(tmp_path / "data")), force_fake=True)) as client:
        base = f"/api/sessions/{_new_session(client)}/sandbox"
        request = f"{base}/request-command"
        assert client.post(request, json={"command": "ls"}).status_code == 403
        assert client.put(f"{base}/workspace", json={"workspace_dir": str(workspace)}).status_code == 200
        for cwd in ("../", str(tmp_path), ".. /"):
            assert client.post(request, json={"command": "ls", "cwd": cwd}).status_code == 403
        assert client.post(request, json={"command": "ls; pwd"}).status_code == 422
        assert client.get(f"{base}/pending", headers={"Origin": "http://127.0.0.1:5174"}).status_code == 403
        assert client.post(f"{base}/approve-command", json={"approval_token": "forged"}).status_code == 403


def test_approved_child_directory_runs_once_and_validates_prior_prediction(tmp_path):
    workspace = tmp_path / "practice"
    lesson = workspace / "lesson"
    lesson.mkdir(parents=True)
    (lesson / "example.txt").write_text("fixture", encoding="utf-8")
    app = create_app(settings=HarnessSettings(lh_data_dir=str(tmp_path / "data")), force_fake=True)
    with _client(app) as client:
        session = _new_session(client)
        base = f"/api/sessions/{session}/sandbox"
        assert client.put(f"{base}/workspace", json={"workspace_dir": str(workspace)}).status_code == 200
        requested = client.post(f"{base}/request-command", json={"command": "ls", "cwd": "lesson"}).json()
        token = requested["approval_token"]
        assert client.get(f"{base}/pending").json()["pending"][0]["approval_token"] == token
        event = app.state.runtime.jsonl_store.read_events(session)[-1]
        assert event.type == "command_approval_request" and token not in event.model_dump_json()

        approval = {"approval_token": token, "prediction": "example.txt"}
        result = client.post(f"{base}/approve-command", json=approval).json()
        assert result["returncode"] == 0 and result["stdout"].splitlines() == ["example.txt"]
        assert client.post(f"{base}/approve-command", json=approval).status_code == 403
        assert client.get(f"{base}/pending").json() == {"pending": []}
        receipt = {"receipt_id": result["receipt_id"]}
        submission = client.post(f"{base}-result", json=receipt).json()
        assert submission["verified"] and submission["evidence_recorded"]
        assert client.post(f"{base}-result", json=receipt).status_code == 403
        knowledge = app.state.runtime.sqlite_store.get_full_learner_state("default_learner").knowledge_states
        assert knowledge["workspace_directory_listing"].status == "tentative"


def test_code_requires_durable_teacher_cases_then_writes_mastery_once(tmp_path):
    settings = HarnessSettings(lh_data_dir=str(tmp_path))
    app = create_app(settings=settings, force_fake=True)
    with _client(app) as client:
        session_id = _new_session(client)
        rt = app.state.runtime
        session, blueprint = rt.get_session(session_id)
        concept = blueprint.stages[0].target_concepts[0]
        raw, _ = client.portal.call(partial(
            rt._execute_teacher_tool, session=session, blueprint=blueprint, turn_id="teaching_turn",
            tool_name="blackboard_put_sandbox", arguments_json=json.dumps({
                "title": "数值翻倍", "instructions": "返回输入值的两倍。", "function_name": "twice",
                "starter_code": "def twice(value):\n    pass", "concept_id": concept, "concept_name": concept,
                "public_cases": [{"args": [2], "expected": 4}],
                "cases": [{"args": [-3], "expected": -6}],
            }),
        ))
        block_id = json.loads(raw)["element_id"]

    restarted = create_app(settings=settings, force_fake=True)
    with _client(restarted) as client:
        url = f"/api/sessions/{session_id}/sandbox-result"
        assert client.post(url, json={"block_id": block_id, "passed": True}).status_code == 422
        wrong = {"block_id": block_id, "code": "def twice(value):\n    return 4"}
        observed = client.post(url, json=wrong).json()
        assert observed["passed"] == 1 and observed["total"] == 2 and not observed["evidence_recorded"]
        answer = {**wrong, "code": "def twice(value):\n    return value * 2"}
        assert client.post(url, json=answer).json()["evidence_recorded"]
        replay = client.post(url, json=answer).json()
        assert replay["verified"] and not replay["evidence_recorded"]
        learner = restarted.state.runtime.sqlite_store.get_full_learner_state("default_learner")
        assert learner.knowledge_states[concept].status == "mastered"
        assert len([row for row in learner.evidence_records if row.concept_id == concept]) == 1
