"""Run a two-lesson classroom loop: python -m eval.run_sim_loop --fake --persona all."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import tempfile
from pathlib import Path

# Allow both `python -m eval.run_sim_loop` and `python eval/run_sim_loop.py`.
if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.sim_student import StudentPersona, student_turn
from src.harness.gates import is_non_attempt
from src.harness.models.assessment_report import AssessmentReport
from src.harness.models.session import SessionState
from src.harness.projection import current_board_target_ids
from src.harness.providers.base import ModelSlot
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime

PERSONAS: tuple[StudentPersona, ...] = ("perfunctory", "struggling", "advanced")
TOPIC = "Transformer 自注意力：缩放点积、Softmax 和反例"
REAL_OUTPUT = Path(__file__).with_name("reports") / "sim_real_latest.json"


async def _lesson_turns(
    runtime: LearningHarnessRuntime, session: SessionState, persona: StudentPersona, *, lesson: int, rounds: int
) -> None:
    for number in range(1, rounds + 1):
        if not runtime.registry.force_fake and persona == "perfunctory" and lesson == 1 and number == 2:
            # Guarantee one unambiguous P2 probe after a teacher response; all other live turns use the persona model.
            text = "嗯嗯懂了。"
        else:
            text = await student_turn(
                persona=persona, session=session, lesson_index=lesson, turn_number=number,
                classroom=runtime.jsonl_store.read_messages(session.session_id),
                registry=runtime.registry, store=runtime.sqlite_store,
            )
        turn_id = await runtime.submit_turn(session.session_id, text)
        await runtime.wait_for_turn(session.session_id)
        turn_events = [
            event for event in runtime.jsonl_store.read_events(session.session_id) if event.turn_id == turn_id
        ]
        terminal = next((event for event in reversed(turn_events) if event.type in {"run_finished", "run_error"}), None)
        if terminal is None or terminal.type == "run_error":
            cause = terminal.payload.get("error", "课堂未返回完成事件") if terminal else "课堂未返回完成事件"
            raise RuntimeError(f"{persona} 第 {lesson} 课第 {number} 轮失败：{cause}")


async def _evaluate(
    runtime: LearningHarnessRuntime, session: SessionState, *, consolidate: bool
) -> AssessmentReport:
    jobs = await runtime.run_assessment_and_memory(session.session_id) if consolidate else (
        runtime.jobs.submit_assessment(session.session_id),
    )
    for job in jobs:
        completed = await runtime.jobs.await_job(job.job_id)
        if completed is None or completed.status != "completed":
            detail = completed.error if completed else "没有任务结果"
            raise RuntimeError(f"{session.session_id} 的 {job.job_type} 失败：{detail}")
    reports = runtime.sqlite_store.list_assessment_reports(session.session_id)
    if not reports or not reports[0].isolated_context_verified:
        raise RuntimeError(f"{session.session_id} 没有独立评估报告。")
    return reports[0]


def _measure(runtime: LearningHarnessRuntime, session_id: str, report: AssessmentReport) -> dict:
    messages = runtime.jsonl_store.read_messages(session_id)
    events = runtime.jsonl_store.read_events(session_id)
    session, blueprint = runtime.get_session(session_id)
    p2_blocks = [
        {"event_id": event.event_id, "turn_id": event.turn_id, **event.payload} for event in events
        if event.type == "evidence_logged"
        and event.payload.get("requested_status") == "mastered"
        and event.payload.get("gate_passed") is False
    ]
    p15_hits = [
        violation["rule_id"]
        for message in messages
        for violation in message.metadata.get("p15_violations", [])
        if violation["rule_id"].startswith("P15")
    ]
    followups = []
    for message in messages:
        if message.role != "user" or not is_non_attempt(message.content):
            continue
        turn_events = [event for event in events if event.turn_id == message.turn_id]
        followups.append({
            "turn_id": message.turn_id,
            "student_text": message.content,
            "teacher_text": "\n".join(
                reply.content for reply in messages
                if reply.turn_id == message.turn_id and reply.role == "assistant" and reply.visibility == "user"
            ),
            "check_prompts": [
                event.payload["prompt"] for event in turn_events
                if event.type == "interaction_card" and event.payload.get("card_kind") == "comprehension_check"
                and event.payload.get("prompt", "").strip()
            ],
            "stage_advances": [event.event_id for event in turn_events if event.type == "stage_change"],
        })
    non_attempt_mastered = [
        event.event_id for event in events
        if event.type == "evidence_logged" and event.payload.get("gate_passed")
        and event.payload.get("final_status") == "mastered"
        and (event.payload.get("evidence_type") == "self_report"
             or is_non_attempt(event.payload["evidence_quote"]))
    ]
    whiteboard_artifacts = []
    pointer_targets = []
    for index, event in enumerate(events):
        if event.type == "whiteboard_patch":
            block = event.payload.get("block") or {}
            if block.get("data") or event.payload.get("nodes") or event.payload.get("edges"):
                whiteboard_artifacts.append({
                    "event_id": event.event_id, "kind": block.get("kind", "concept_graph"),
                    "element_id": block.get("element_id"), "page_id": event.payload.get("page_id"),
                })
        elif event.type == "stage_directive" and (pointer := event.payload.get("pointer")):
            target_id = pointer["target_id"]
            pointer_targets.append({
                "event_id": event.event_id, "target_id": target_id,
                "valid": target_id in current_board_target_ids(events[:index]),
            })
    tool_rejections = [
        {"turn_id": message.turn_id, "tool": message.tool_name}
        for message in messages
        if message.role == "tool" and message.tool_name in {"patch_whiteboard", "direct_stage"}
        and "error" in json.loads(message.content)
    ]
    return {
        "session_id": session_id,
        "lesson_index": blueprint.lesson_index,
        "turns": session.turn_count,
        "p17_isolated": report.isolated_context_verified,
        "p15_count": len(p15_hits),
        "p15_rules": p15_hits,
        "p2_block_count": len(p2_blocks),
        "p2_block_events": p2_blocks,
        "p2_non_attempt_followups": followups,
        "p2_non_attempt_mastered": non_attempt_mastered,
        "whiteboard_artifact_events": whiteboard_artifacts,
        "pointer_targets": pointer_targets,
        "board_tool_rejections": tool_rejections,
        "comprehension_checks": sum(
            event.type == "interaction_card" and event.payload.get("card_kind") == "comprehension_check"
            for event in events
        ),
        "hint_level_at_end": session.hint_level,
        "fallback_card_active_at_end": session.using_fallback_card,
        "solo": report.overall_solo_level,
        "icap": report.dominant_icap_mode,
        "p16_pseudo_effective": report.pseudo_effective_flag,
        "tone_score": report.tone_score,
        "structure_score": report.structure_score,
        "friction": [item.model_dump(mode="json") for item in report.friction_points],
        "assessment_summary": report.summary,
        "usage": runtime.sqlite_store.get_session_usage_summary(session_id),
    }


async def run_simulations(
    *,
    settings: HarnessSettings,
    fake: bool,
    persona: StudentPersona | str = "all",
    teacher_persona: str = "zhipu_xiaoz",
) -> dict:
    runtime = LearningHarnessRuntime(settings=settings, force_fake=fake)
    runtime.personas.check_choice(teacher_persona, "study_warm")
    result = []
    for student in PERSONAS if persona == "all" else (persona,):
        first, first_blueprint = await runtime.create_session(
            topic=TOPIC, scenario="paper", learner_id=f"sim_{student}", persona_id=teacher_persona,
        )
        await _lesson_turns(runtime, first, student, lesson=1, rounds=6)
        first_report = await _evaluate(runtime, first, consolidate=True)
        learner = runtime.sqlite_store.get_full_learner_state(first.learner_id)
        first_lesson = _measure(runtime, first.session_id, first_report)

        second, second_blueprint, plan = await runtime.create_next_lesson(first.session_id)
        await _lesson_turns(runtime, second, student, lesson=2, rounds=4)
        second_report = await _evaluate(runtime, second, consolidate=False)
        second_lesson = _measure(runtime, second.session_id, second_report)
        result.append({
            "persona": student,
            "learner_id": first.learner_id,
            "lessons": [first_lesson, second_lesson],
            "change": {
                "solo_delta": second_lesson["solo"] - first_lesson["solo"],
                "icap": [first_lesson["icap"], second_lesson["icap"]],
            },
            "first_lesson_memory": {
                "profile_updated": bool(learner.profile.cognitive_style_summary),
                "knowledge_states": {cid: state.status for cid, state in learner.knowledge_states.items()},
                "evidence_count": len(learner.evidence_records),
                "propositions": len(learner.proposition_graph.propositions),
                "reasoning_chains": len(learner.proposition_graph.chains),
                "insights": len(learner.user_insights),
            },
            "next_lesson": {
                "plan_id": plan.plan_id,
                "plan_mode": plan.plan_mode,
                "index": plan.current_lesson_index,
                "new_blueprint": second_blueprint.blueprint_id != first_blueprint.blueprint_id,
                "adaptation_diff": second_blueprint.adaptation_diff,
                "first_focus": [stage.objective for stage in first_blueprint.stages],
                "next_focus": [stage.objective for stage in second_blueprint.stages],
                "directive_from_first": first_report.directive.model_dump(mode="json"),
                "directive_passed": second_report.previous_directive_passed,
                "directive_note": second_report.previous_directive_note,
            },
        })

    cost_note = (
        "离线调用的 token 为模拟用量，费用为 0；报告仅验证链路，不衡量教学质量。"
        if runtime.registry.force_fake else
        "费用按已配置模型费率估算，已计入模拟学生调用；未配置费率的模型费用未计入。"
    )
    return {
        "mode": "fake" if runtime.registry.force_fake else "live",
        "topic": TOPIC,
        "teacher_persona": teacher_persona,
        "models": {
            "teacher": runtime.registry.resolve_model_name(fast=True),
            "designer_and_assessor": runtime.registry.resolve_model_name(ModelSlot.STRONG),
            "student_and_memory": runtime.registry.resolve_model_name(ModelSlot.CHEAP),
        },
        "p2_probe": (
            "离线回归使用预设发言。" if runtime.registry.force_fake else
            "真实敷衍画像首课第二轮固定输入「嗯嗯懂了。」，其余轮次由学生模型应答。"
        ),
        "lesson_two_evaluation": "只评估第二课前四轮；不外推为整节课的学情结果。",
        "cost_note": cost_note,
        "personas": result,
        "comparison": [
            {
                "persona": item["persona"],
                "solo_by_lesson": [lesson["solo"] for lesson in item["lessons"]],
                "icap_by_lesson": [lesson["icap"] for lesson in item["lessons"]],
                "p15": sum(lesson["p15_count"] for lesson in item["lessons"]),
                "p2_blocked": sum(lesson["p2_block_count"] for lesson in item["lessons"]),
                "comprehension_checks": sum(lesson["comprehension_checks"] for lesson in item["lessons"]),
                "p2_non_attempt_turns": sum(len(lesson["p2_non_attempt_followups"]) for lesson in item["lessons"]),
                "p2_non_attempt_mastered": sum(len(lesson["p2_non_attempt_mastered"]) for lesson in item["lessons"]),
                "p2_non_attempt_stage_advances": sum(
                    len(turn["stage_advances"]) for lesson in item["lessons"] for turn in lesson["p2_non_attempt_followups"]
                ),
                "whiteboard_artifacts": sum(len(lesson["whiteboard_artifact_events"]) for lesson in item["lessons"]),
                "valid_pointers": sum(pointer["valid"] for lesson in item["lessons"] for pointer in lesson["pointer_targets"]),
                "invalid_pointers": sum(not pointer["valid"] for lesson in item["lessons"] for pointer in lesson["pointer_targets"]),
                "board_tool_rejections": sum(len(lesson["board_tool_rejections"]) for lesson in item["lessons"]),
                "adaptation_diff": item["next_lesson"]["adaptation_diff"],
                "tokens": sum(lesson["usage"]["total_tokens"] for lesson in item["lessons"]),
                "estimated_cost_usd": round(sum(lesson["usage"]["estimated_cost_usd"] for lesson in item["lessons"]), 6),
            }
            for item in result
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fake", action="store_true", help="零费用的离线结构回归")
    parser.add_argument("--persona", choices=(*PERSONAS, "all"), default="all")
    parser.add_argument("--teacher-persona", default="zhipu_xiaoz", help="例如 zhipu_xiaoz 或 mentor_warm")
    parser.add_argument("--output", type=Path, help="另存完整 JSON 报告")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    with tempfile.TemporaryDirectory(prefix="learnharness-sim-") as data_dir:
        settings = HarnessSettings(lh_data_dir=data_dir)
        if args.output and args.output.resolve() == REAL_OUTPUT.resolve() and (
            args.fake or settings.fake_provider or args.persona != "all" or args.teacher_persona != "zhipu_xiaoz"
        ):
            parser.error("sim_real_latest.json is reserved for the live Xiaoz run with all three personas.")
        report = asyncio.run(run_simulations(
            settings=settings, fake=args.fake,
            persona=args.persona, teacher_persona=args.teacher_persona,
        ))
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{report['teacher_persona']} · {report['mode']} · {report['topic']}")
    print(f"{'persona':<13} {'P15':>3} {'P2':>3} {'SOLO':>5}  {'ICAP':<26} {'tokens':>7} {'USD':>9}")
    for item in report["comparison"]:
        solo = "→".join(map(str, item["solo_by_lesson"]))
        icap = "→".join(item["icap_by_lesson"])
        print(
            f"{item['persona']:<13} {item['p15']:>3} {item['p2_blocked']:>3} {solo:>5}  "
            f"{icap:<26} {item['tokens']:>7} {item['estimated_cost_usd']:>9.6f}"
        )
        print(
            f"  非作答 {item['p2_non_attempt_turns']} 轮，直接进阶 {item['p2_non_attempt_stage_advances']} 次，"
            f"判为掌握 {item['p2_non_attempt_mastered']} 次；白板 {item['whiteboard_artifacts']} 项，"
            f"有效/无效教杆 {item['valid_pointers']}/{item['invalid_pointers']}，工具拒绝 {item['board_tool_rejections']} 次"
        )
        diffs = "；".join(item["adaptation_diff"]) or "未回报课程调整"
        print(f"  第 2 课调整：{diffs}")
    print(f"{report['cost_note']} {report['lesson_two_evaluation']}")
    if args.output:
        print(f"完整报告：{args.output.resolve()}")


if __name__ == "__main__":
    main()
