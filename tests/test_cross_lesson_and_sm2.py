"""Offline integration checks for the next-lesson learning loop."""

import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from src.api.app import create_app
from src.harness.models.assessment_report import ProposedMasteryUpdate, RevisionDirective
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime, LessonProgressError
from src.harness.storage import SQLiteStore


def _runtime(tmp_path: Path) -> LearningHarnessRuntime:
    settings = HarnessSettings(lh_data_dir=str(tmp_path), _env_file=None)
    return LearningHarnessRuntime(settings=settings, force_fake=True)


async def _assess(runtime: LearningHarnessRuntime, session_id: str, answer: str):
    await runtime.submit_turn(session_id, answer)
    await runtime.wait_for_turn(session_id)
    job = runtime.jobs.submit_assessment(session_id)
    finished = await runtime.jobs.await_job(job.job_id)
    assert finished is not None and finished.status == "completed", finished
    return runtime.sqlite_store.list_assessment_reports(session_id)[0]


def test_course_plans_and_negotiated_practice_preference(tmp_path: Path) -> None:
    runtime = _runtime(tmp_path)
    with TestClient(create_app(runtime=runtime)) as client:
        topic = {"topic": "矩阵乘法"}
        fixed = client.post("/api/sessions", json={
            **topic, "target_depth": "mastery", "practice_preference": "oral_teachback",
        })
        assert fixed.status_code == 200, fixed.text
        fixed = fixed.json()
        plan = fixed["course_plan"]
        persisted = runtime.sqlite_store.get_course_plan(plan["plan_id"])
        assert persisted is not None and persisted.model_dump(mode="json") == plan
        assert plan["plan_mode"] == "multi_lesson_syllabus"
        assert 3 <= len(plan["milestones"]) <= 5
        assert plan["current_lesson_index"] == 1
        assert plan["milestones"][0]["status"] == "active"
        assert all(item["status"] == "pending" for item in plan["milestones"][1:])
        assert fixed["blueprint"]["contract"]["practice_preference"] == "oral_teachback"
        assert runtime.sqlite_store.get_or_create_learner("default_learner").practice_preference == "oral_teachback"

        rolling = client.post("/api/sessions", json={
            **topic, "target_depth": "overview", "practice_preference": "none", "learner_id": "overview",
        })
        assert rolling.status_code == 200, rolling.text
        assert rolling.json()["course_plan"]["plan_mode"] == "rolling_single"
        assert len(rolling.json()["course_plan"]["milestones"]) == 1
        assert rolling.json()["blueprint"]["contract"]["practice_preference"] == "none"

        rejected = client.post("/api/sessions", json={**topic, "practice_preference": "none"})
        assert rejected.status_code == 422
        patched = client.patch("/api/learners/default_learner/memory/profile", json={"practice_preference": "none"})
        assert patched.status_code == 422
        assert len(runtime.sqlite_store.list_sessions()) == 2


async def test_overview_progresses_without_a_quiz_and_keeps_due_review_optional(tmp_path: Path) -> None:
    runtime = _runtime(tmp_path)
    session, blueprint = await runtime.create_session(
        topic="注意力机制", learner_id="listener", target_depth="overview", practice_preference="none",
    )
    assert "均可选" in blueprint.contract.verification_rule
    assert [stage.stage_id for stage in blueprint.stages] == ["stage_core", "stage_example"]

    await runtime.submit_turn(session.session_id, "只听讲，不做题。")
    await runtime.wait_for_turn(session.session_id)
    report = await _assess(runtime, session.session_id, "懂了，继续讲。")
    current, _ = runtime.get_session(session.session_id)
    assert current.current_stage_id == "stage_example"
    assert current.same_class_attempts == 0
    assert not any(
        event.payload["card_kind"] in {"comprehension_check", "practice_task", "teach_back"}
        for event in runtime.jsonl_store.read_events(session.session_id) if event.type == "interaction_card"
    )
    assert report.isolated_context_verified
    assert not any(item.proposed_status == "mastered" for item in report.proposed_mastery_updates)

    store = runtime.sqlite_store
    _, previous_knowledge = store.apply_gated_mastery_update(
        session.learner_id,
        ProposedMasteryUpdate(
            concept_id="weighted_average", concept_name="加权平均", proposed_status="mastered",
            evidence_type="independent_solve", evidence_quote="零点七乘十加零点三乘二十，结果是十三。",
        ),
        session_id=session.session_id, now=datetime.now(timezone.utc) - timedelta(days=3),
    )
    assert previous_knowledge in store.list_due_reviews(session.learner_id, topic=session.topic)
    next_session, next_blueprint, _ = await runtime.create_next_lesson(session.session_id)
    assert next_session.current_stage_id == "stage_core"
    assert not any(stage.stage_id == "stage_warmup" for stage in next_blueprint.stages)
    assert previous_knowledge in store.list_due_reviews(session.learner_id, topic=session.topic)


@pytest.mark.parametrize("memory_recovers", [True, False])
async def test_next_lesson_requires_memory_without_repeating_fresh_assessment(tmp_path: Path, monkeypatch, memory_recovers) -> None:
    runtime = _runtime(tmp_path)
    session, _ = await runtime.create_session(topic="矩阵乘法", learner_id="student")
    session_id = session.session_id
    await runtime.submit_turn(session_id, "我不知道选哪两个向量。")
    await runtime.wait_for_turn(session_id)

    async def unavailable(**_):
        raise RuntimeError("memory fixture error")

    monkeypatch.setattr(runtime.consolidator, "consolidate", unavailable)
    assessment_job, memory_job = await runtime.run_assessment_and_memory(session_id)
    assert (await runtime.jobs.await_job(assessment_job.job_id)).status == "completed"
    assert (await runtime.jobs.await_job(memory_job.job_id)).status == "failed"

    reopened = _runtime(tmp_path)
    if memory_recovers:
        next_session, blueprint, _ = await reopened.create_next_lesson(session_id)
        assert next_session.session_id != session_id and blueprint.lesson_index == 2
        assert reopened.sqlite_store.list_user_insights(session.learner_id)
    else:
        monkeypatch.setattr(reopened.consolidator, "consolidate", unavailable)
        with pytest.raises(LessonProgressError, match="上一节课的记忆提炼不可用"):
            await reopened.create_next_lesson(session_id)
        assert [s.session_id for s in reopened.sqlite_store.list_sessions()] == [session_id]

    jobs = reopened.sqlite_store.list_jobs(session_id)
    assert {job.job_id for job in jobs if job.job_type == "assess"} == {assessment_job.job_id}
    retried, = [job for job in jobs if job.job_type == "consolidate_memory" and job.job_id != memory_job.job_id]
    assert retried.status == ("completed" if memory_recovers else "failed")


async def test_sm2_uses_p2_schedules_evidence_and_warms_up_next_lesson(tmp_path: Path) -> None:
    runtime = _runtime(tmp_path)
    session, _ = await runtime.create_session(topic="矩阵乘法", learner_id="student")
    await _assess(runtime, session.session_id, "我知道输出位置由左矩阵的行和右矩阵的列决定。")
    store = runtime.sqlite_store
    now = datetime.now(timezone.utc) - timedelta(days=90)
    update = ProposedMasteryUpdate(
        concept_id="matrix_product", concept_name="矩阵乘积的行列配对",
        proposed_status="mastered", evidence_type="independent_solve",
        evidence_quote="左矩阵取第二行、右矩阵取第一列，点积给出结果的第二行第一列。",
    )
    blocked, tentative = store.apply_gated_mastery_update(
        session.learner_id,
        update.model_copy(update={"evidence_type": "self_report", "evidence_quote": "我懂了"}),
        session_id=session.session_id, now=now,
    )
    assert not blocked.gate_passed and tentative.next_review_at is None

    accepted, first = store.apply_gated_mastery_update(
        session.learner_id, update, session_id=session.session_id, now=now,
    )
    assert accepted.gate_passed and first.status == "mastered"
    assert (first.interval_days, first.review_count, first.next_review_at) == (1, 1, now + timedelta(days=1))
    assert store.list_due_reviews(session.learner_id, now=now) == []
    for count, days in enumerate((3, 7, 21), start=2):
        now += timedelta(days=first.interval_days)
        next_review = store.record_review_outcome(session.learner_id, first.concept_id, True, now=now)
        assert next_review is not None
        assert (next_review.interval_days, next_review.review_count) == (days, count)
        assert next_review.next_review_at == now + timedelta(days=days)
        first = next_review

    now += timedelta(days=21)
    _, tentative_update = store.apply_gated_mastery_update(
        session.learner_id, update.model_copy(update={"proposed_status": "tentative"}),
        session_id=session.session_id, now=now,
    )
    assert tentative_update.interval_days == 21 and tentative_update.next_review_at == first.next_review_at
    reset = store.record_review_outcome(session.learner_id, first.concept_id, False, now=now)
    assert reset is not None and (reset.interval_days, reset.review_count) == (1, 0)
    after_lapse = store.record_review_outcome(session.learner_id, first.concept_id, True, now=now + timedelta(days=1))
    assert after_lapse is not None and after_lapse.interval_days == 3
    _, misconception = store.apply_gated_mastery_update(
        session.learner_id,
        update.model_copy(update={
            "proposed_status": "tentative",
            "evidence_quote": "我把左矩阵的第二列乘以右矩阵的第一行。",
            "misconception_detected": "把行列配对方向颠倒",
        }),
        session_id=session.session_id, now=now + timedelta(days=4),
    )
    assert (misconception.interval_days, misconception.review_count, misconception.status) == (1, 0, "tentative")
    with closing(sqlite3.connect(store.db_path)) as database:
        database.execute("DROP TABLE concept_review_topics")  # Existing schedules predate topic indexing.
    reopened_store = SQLiteStore(store.db_path)
    assert reopened_store.list_due_reviews(session.learner_id, topic="其他主题") == []
    assert reopened_store.list_due_reviews(session.learner_id, topic=session.topic, limit=1) == [misconception]

    _, blueprint, _ = await runtime.create_next_lesson(session.session_id)
    warmup = blueprint.stages[0]
    assert (warmup.stage_id, warmup.bound_card_ids, warmup.target_concepts) == (
        "stage_warmup", ["PP_028"], [first.concept_id],
    )
    assert warmup.duration_minutes is not None and 3 <= warmup.duration_minutes <= 5
    assert any(first.concept_name in item for item in blueprint.adaptation_diff)
    assert any("行列配对方向颠倒" in item for item in blueprint.adaptation_diff)


async def test_single_active_directive_crosses_lesson_and_closes_by_id(tmp_path: Path, monkeypatch) -> None:
    runtime = _runtime(tmp_path)
    session, blueprint = await runtime.create_session(topic="矩阵乘法")
    await _assess(runtime, session.session_id, "我按行和列选择两个向量，并计算它们的点积。")
    course_key = blueprint.plan_id
    assert course_key is not None
    store = runtime.sqlite_store
    first = store.get_active_directive(course_key)
    assert first is not None and first["session_id"] == session.session_id and first["status"] == "open"

    phrase = "我先把矩阵的行和列分开比较"
    directive = RevisionDirective(
        target_role="teacher",
        action="让学习者先用自己的话说出行列如何配对。",
        trigger_condition="在独立计算第二个例子之前。",
        acceptance_check=f"学习者原话包含“{phrase}”。",
    )
    other, other_blueprint = await runtime.create_session(topic="向量检索")
    other_id = store.set_active_directive(other_blueprint.plan_id, other.session_id, directive)
    active_id = store.set_active_directive(course_key, session.session_id, directive)
    assert not store.close_active_directive(course_key, first["directive_id"])
    assert store.get_active_directive(course_key)["directive_id"] == active_id

    teacher_prompts: list[str] = []
    provider, _ = runtime.registry.get_provider()
    normal_stream = provider.stream

    async def watch_stream(*args, **kwargs):
        system = next(item.content for item in kwargs["messages"] if item.role == "system")
        if "## Runtime Lesson State (Authoritative)" in system:
            teacher_prompts.append(system)
        async for item in normal_stream(*args, **kwargs):
            yield item

    monkeypatch.setattr(provider, "stream", watch_stream)

    # An independent course must not inherit this instruction or apply its own next-lesson advice early.
    await runtime.submit_turn(other.session_id, "讲一个向量检索例子。")
    await runtime.wait_for_turn(other.session_id)
    assert teacher_prompts and all(directive.action not in prompt for prompt in teacher_prompts)

    second, _, _ = await runtime.create_next_lesson(session.session_id)
    report = await _assess(runtime, second.session_id, f"{phrase}，再求一行和一列的点积。")
    assert all(value in teacher_prompts[-1] for value in (
        directive.action, directive.trigger_condition, directive.acceptance_check,
    ))
    assert report.previous_directive_passed is True
    new_directive = store.get_active_directive(course_key)
    assert new_directive is not None and new_directive["session_id"] == second.session_id
    assert new_directive["directive_id"] != active_id
    assert not store.close_active_directive(course_key, active_id)
    assert store.get_active_directive(other_blueprint.plan_id)["directive_id"] == other_id
    with closing(sqlite3.connect(store.db_path)) as database:
        states = database.execute(
            "SELECT status, closed_at IS NOT NULL FROM active_directives WHERE course_key = ? ORDER BY created_at",
            (course_key,),
        ).fetchall()
    assert states == [("closed", 1), ("closed", 1), ("open", 0)]


def test_next_lesson_api_returns_readable_diff_and_due_review_filter(tmp_path: Path) -> None:
    runtime = _runtime(tmp_path)
    with TestClient(create_app(runtime=runtime)) as client:
        created = client.post("/api/sessions", json={"learner_id": "learner", "topic": "注意力"}).json()
        session_id = created["session"]["session_id"]
        start = client.post(f"/api/sessions/{session_id}/turns", json={
            "message": "点积的方差随维数上升，除以根号维数能避免梯度过小。",
        })
        assert start.status_code == 202
        with client.stream("GET", f"/api/sessions/{session_id}/stream?after_seq=0") as stream:
            assert "event: run_finished" in "".join(stream.iter_text())

        picked = client.post(f"/api/sessions/{session_id}/next-lesson")
        assert picked.status_code == 200, picked.text
        next_lesson = picked.json()
        assert next_lesson["session"]["session_id"] != session_id
        assert next_lesson["blueprint"]["lesson_index"] == 2
        assert next_lesson["course_plan"]["plan_id"] == created["course_plan"]["plan_id"]
        assert [item["status"] for item in next_lesson["course_plan"]["milestones"]] == ["completed", "active"]
        diff = next_lesson["adaptation_diff"]
        assert diff == next_lesson["blueprint"]["adaptation_diff"]
        assert 1 <= len(diff) <= 2 and all(item.strip() for item in diff)
        assert client.post(f"/api/sessions/{session_id}/next-lesson").status_code == 409

        older = datetime.now(timezone.utc) - timedelta(days=30)
        runtime.sqlite_store.record_review_outcome("learner", "scaled_dot_product_attention", False, now=older)
        due = client.get("/api/learners/learner/reviews/due", params={"topic": "注意力", "limit": 1})
        assert due.status_code == 200
        assert [item["concept_id"] for item in due.json()["reviews"]] == ["scaled_dot_product_attention"]
        unrelated = client.get("/api/learners/learner/reviews/due", params={"topic": "向量数据库"})
        assert unrelated.json()["reviews"] == []
