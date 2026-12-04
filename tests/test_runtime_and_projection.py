"""Tests for persistent turn runtime, 409 lock, disconnect/replay, abort/repair, compaction, side-chat, and P17 jobs."""

from __future__ import annotations

import asyncio
from pathlib import Path

import pytest

from src.harness.models import CanonicalMessage, CompactionMarker, SideChatExchange, ToolCallItem
from src.harness.projection import CompactionManager, to_llm_messages
from src.harness.providers.fake_provider import FakeLLMProvider
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime, SessionBusyError
from src.harness.state_machine import LessonStateMachine


@pytest.mark.asyncio
async def test_durable_turn_409_lock_disconnect_replay_and_abort(tmp_path: Path) -> None:
    settings = HarnessSettings(lh_data_dir=str(tmp_path), fake_provider=True)
    runtime = LearningHarnessRuntime(settings=settings, force_fake=True)
    # Slow fake provider slightly so we can test 409 busy lock and abort
    runtime.registry._fake.chunk_delay_sec = 0.03  # type: ignore[attr-defined]

    session, _ = await runtime.create_session(topic="Attention Mechanism", learner_id="l_rt")
    sid = session.session_id

    # 1. Submit turn -> immediate write-ahead persistence of user message
    await runtime.submit_turn(sid, "为什么论文里要除以 sqrt(d_k)？")
    saved_msgs = runtime.jsonl_store.read_messages(sid)
    assert any(m.role == "user" and "sqrt(d_k)" in m.content for m in saved_msgs)

    # 2. Competing concurrent turn raises SessionBusyError (409)
    with pytest.raises(SessionBusyError):
        await runtime.submit_turn(sid, "concurrent turn")

    # 3. Disconnect early from stream -> background turn MUST still complete!
    seen_before_disconnect = []
    async for ev in runtime.subscribe_stream(sid, after_seq=0):
        seen_before_disconnect.append(ev)
        if ev.type == "text_message_content":
            break  # simulate browser disconnect

    await runtime.wait_for_turn(sid)
    replayed = runtime.jsonl_store.read_events(sid, after_seq=seen_before_disconnect[-1].seq)
    assert any(ev.type == "run_finished" and not ev.payload.get("aborted") for ev in replayed)
    assert any(ev.type == "source_highlight" for ev in (seen_before_disconnect + replayed))

    # 4. Abort mid-turn preserves partial output
    turn2_id = await runtime.submit_turn(sid, "请展开讲一下")
    async for ev in runtime.subscribe_stream(sid, after_seq=0):
        if ev.turn_id == turn2_id and ev.type == "text_message_content":
            break
    aborted = await runtime.abort_turn(sid)
    assert aborted is True
    msgs_after_abort = runtime.jsonl_store.read_messages(sid)
    assert any(m.partial is True for m in msgs_after_abort)


@pytest.mark.asyncio
async def test_side_chat_non_blocking_watermark_and_p17_assessment_job(tmp_path: Path) -> None:
    settings = HarnessSettings(lh_data_dir=str(tmp_path), fake_provider=True)
    runtime = LearningHarnessRuntime(settings=settings, force_fake=True)
    runtime.registry._fake.chunk_delay_sec = 0.02  # type: ignore[attr-defined]

    session, _ = await runtime.create_session(topic="Attention", learner_id="l_side")
    sid = session.session_id

    # Start main turn, concurrently ask a side question -> MUST NOT block or 409
    await runtime.submit_turn(sid, "我懂了")
    side = await runtime.ask_side_question(sid, "这里的 d_k 具体指哪个维度？", selected_quote="large values of d_k")
    assert side.delivered_to_main is False
    await runtime.wait_for_turn(sid)

    # Next main turn consumes undelivered side chat and sets watermark
    await runtime.submit_turn(sid, "因为点积方差会变大导致softmax梯度消失，所以要除以根号dk。")
    await runtime.wait_for_turn(sid)
    side_after = runtime.jsonl_store.read_side_chats(sid)
    assert side_after[0].delivered_to_main is True

    # Run isolated P17 Assessor + Memory Consolidator background jobs
    j_assess, j_mem = await runtime.run_assessment_and_memory(sid)
    res_a = await runtime.jobs.await_job(j_assess.job_id)
    res_m = await runtime.jobs.await_job(j_mem.job_id)
    assert res_a is not None and res_a.status == "completed"
    assert res_m is not None and res_m.status == "completed"

    learner_state = runtime.sqlite_store.get_full_learner_state("l_side")
    assert len(learner_state.user_insights) >= 1
    assert len(learner_state.proposition_graph.propositions) >= 1


def test_projection_repairs_dangling_tool_calls_and_applies_compaction() -> None:
    history = [
        CanonicalMessage(message_id="m1", session_id="s1", role="user", content="Old turn 1"),
        CanonicalMessage(message_id="m2", session_id="s1", role="assistant", content="Old reply 1"),
        CanonicalMessage(
            message_id="m3",
            session_id="s1",
            role="assistant",
            content="Calling tool...",
            tool_calls=[ToolCallItem(tool_call_id="tc_dangling", name="highlight_source", arguments_json="{}")],
        ),
        CanonicalMessage(message_id="m4", session_id="s1", role="user", content="Latest turn"),
    ]
    compactions = [
        CompactionMarker(
            compaction_id="cmp_1",
            session_id="s1",
            cutoff_message_id="m2",
            cutoff_index=1,
            summary_text="Covered intro.",
        )
    ]
    side_chats = [
        SideChatExchange(
            exchange_id="sc_1",
            session_id="s1",
            question="What is d_k?",
            answer="Key vector dimension.",
        )
    ]
    projected = to_llm_messages(
        system_prompt="SYS",
        history=history,
        compactions=compactions,
        undelivered_side_chats=side_chats,
    )
    contents = [m.content for m in projected]
    assert not any("Old turn 1" in c for c in contents)
    assert any("Covered intro." in c for c in contents)
    assert any(m.role == "tool" and m.tool_call_id == "tc_dangling" for m in projected)
    assert any("[Side Question Reference" in c for c in contents)


@pytest.mark.parametrize("cutoff_index", [2, 3])
@pytest.mark.parametrize("known_message_id", [True, False])
def test_projection_restores_tool_group_split_by_existing_compaction(cutoff_index, known_message_id) -> None:
    history = [
        CanonicalMessage(message_id="old", session_id="s1", role="user", content="Earlier lesson"),
        CanonicalMessage(message_id="question", session_id="s1", role="user", content="Explain this"),
        CanonicalMessage(message_id="calls", session_id="s1", role="assistant", visibility="internal", tool_calls=[
            ToolCallItem(tool_call_id="board", name="patch_whiteboard"),
            ToolCallItem(tool_call_id="signal", name="log_learning_signal"),
        ]),
        CanonicalMessage(message_id="r1", session_id="s1", role="tool", tool_call_id="board", content="Board saved"),
        CanonicalMessage(message_id="r2", session_id="s1", role="tool", tool_call_id="signal", content="Signal saved"),
        CanonicalMessage(message_id="latest", session_id="s1", role="user", content="Continue"),
    ]
    marker = CompactionMarker(
        compaction_id="cmp_split", session_id="s1", cutoff_index=cutoff_index,
        cutoff_message_id=history[cutoff_index].message_id if known_message_id else "missing",
        summary_text="Earlier lesson summary",
    )
    original = [message.model_dump() for message in history]
    projected = to_llm_messages(system_prompt="SYS", history=history, compactions=[marker], undelivered_side_chats=[])
    assert [message.role for message in projected] == ["system", "system", "assistant", "tool", "tool", "user"]
    assert [message.content for message in projected if message.role == "tool"] == ["Board saved", "Signal saved"]
    assert [message.model_dump() for message in history] == original
    assert marker.cutoff_index == cutoff_index


def test_projection_drops_orphans_and_repairs_results_before_next_turn() -> None:
    history = [
        CanonicalMessage(message_id="orphan", session_id="s1", role="tool", tool_call_id="unknown", content="Orphan"),
        CanonicalMessage(message_id="calls", session_id="s1", role="assistant", tool_calls=[
            ToolCallItem(tool_call_id="first", name="patch_whiteboard"),
            ToolCallItem(tool_call_id="second", name="direct_stage"),
        ]),
        CanonicalMessage(message_id="event", session_id="s1", role="system_event", content="internal event"),
        CanonicalMessage(message_id="r2", session_id="s1", role="tool", visibility="internal", tool_call_id="second", content="Done"),
        CanonicalMessage(message_id="unrelated", session_id="s1", role="tool", tool_call_id="unknown", content="Unrelated"),
        CanonicalMessage(message_id="latest", session_id="s1", role="user", content="New question"),
        CanonicalMessage(message_id="late", session_id="s1", role="tool", tool_call_id="first", content="Late result"),
    ]
    projected = to_llm_messages(system_prompt="SYS", history=history, compactions=[], undelivered_side_chats=[])
    assert [message.role for message in projected] == ["system", "assistant", "tool", "tool", "user"]
    assert [(message.tool_call_id, message.content) for message in projected if message.role == "tool"] == [
        ("first", "[Interrupted tool call recovered cleanly]"), ("second", "Done"),
    ]


@pytest.mark.asyncio
@pytest.mark.parametrize("keep_recent", [2, 3])
async def test_compaction_keeps_parallel_tool_calls_with_their_results(keep_recent) -> None:
    history = [
        CanonicalMessage(message_id="old", session_id="s1", role="user", content="Earlier question"),
        CanonicalMessage(message_id="reply", session_id="s1", role="assistant", content="Earlier explanation"),
        CanonicalMessage(message_id="calls", session_id="s1", role="assistant", tool_calls=[
            ToolCallItem(tool_call_id="first", name="patch_whiteboard"),
            ToolCallItem(tool_call_id="second", name="direct_stage"),
        ]),
        CanonicalMessage(message_id="r1", session_id="s1", role="tool", tool_call_id="first", content="Done"),
        CanonicalMessage(message_id="r2", session_id="s1", role="tool", tool_call_id="second", content="Done"),
        CanonicalMessage(message_id="latest", session_id="s1", role="user", content="Continue"),
    ]
    marker = await CompactionManager(keep_recent_messages=keep_recent).compact(
        session_id="s1", history=history, compactions=[], provider=FakeLLMProvider(), model_name="fake-cheap",
    )
    assert marker is not None
    assert marker.cutoff_message_id == "reply"
    assert marker.cutoff_index == 1
    # Repeating compaction must not pay to summarize an empty segment before the same tool group.
    repeated = await CompactionManager(keep_recent_messages=keep_recent).compact(
        session_id="s1", history=history, compactions=[marker], provider=FakeLLMProvider(), model_name="fake-cheap",
    )
    assert repeated is None


@pytest.mark.asyncio
async def test_compaction_skips_when_no_complete_tool_group_can_be_summarized() -> None:
    history = [
        CanonicalMessage(message_id="calls", session_id="s1", role="assistant", tool_calls=[
            ToolCallItem(tool_call_id="first", name="patch_whiteboard"),
        ]),
        CanonicalMessage(message_id="result", session_id="s1", role="tool", tool_call_id="first", content="Done"),
        CanonicalMessage(message_id="latest", session_id="s1", role="user", content="Continue"),
    ]
    marker = await CompactionManager(keep_recent_messages=2).compact(
        session_id="s1", history=history, compactions=[], provider=FakeLLMProvider(), model_name="fake-cheap",
    )
    assert marker is None


@pytest.mark.asyncio
async def test_state_machine_p6_transfer_protection_and_p13_hint_ladder(tmp_path: Path) -> None:
    settings = HarnessSettings(lh_data_dir=str(tmp_path), fake_provider=True)
    runtime = LearningHarnessRuntime(settings=settings, force_fake=True)
    session, bp = await runtime.create_session(topic="Attention", learner_id="l_sm")

    # P6: First transfer-variant struggle does not penalize same-class attempts
    s1, out1 = LessonStateMachine.record_attempt(bp, session, succeeded=False, is_transfer_variant=True)
    assert s1.same_class_attempts == 0
    assert out1.hint_level == 1

    # Two consecutive same-class failures hot-swap fallback card
    s2, _ = LessonStateMachine.record_attempt(bp, s1, succeeded=False, is_transfer_variant=False)
    s3, out3 = LessonStateMachine.record_attempt(bp, s2, succeeded=False, is_transfer_variant=False)
    assert out3.using_fallback_card is True
    assert out3.hint_level == 3
