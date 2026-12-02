"""Run the live no-attachment lesson: python -m eval.run_e2e_vlm."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from eval.run_sim_loop import _evaluate
from src.harness.course_workspace import CourseWorkspace
from src.harness.providers.base import ModelSlot
from src.harness.providers.registry import HarnessSettings
from src.harness.runtime import LearningHarnessRuntime

OUTPUT = Path(__file__).with_name("reports") / "e2e_vlm_latest.json"
INTAKE = (
    "我想学 VLM 端侧推理优化，已经了解 Transformer、量化和 KV cache。"
    "我的目标是能区分视觉 token 数、权重位宽和 KV cache 如何影响首 token 延迟与峰值内存，"
    "并能给一台手机设计一个最小的对照实验。没有教材，请联网找论文，优先用论文摘要，"
    "做一节能动手应用的论文深读课。"
)
TURNS = (
    "如果同一台手机上只把输入图片的视觉 token 数减半，哪些计算和内存成本会下降？先讲最有把握的一条。",
    "我会固定提示词、机型和权重位宽，只改变视觉 token 数，同时记录首 token 延迟和峰值内存。"
    "如果首 token 更快但峰值内存变化小，我该怎样区分图像编码器和语言模型预填充的影响？",
)


class VlmProtocolError(RuntimeError):
    """The live run did not reach a required domain milestone."""


async def validate_lesson(runtime: LearningHarnessRuntime) -> dict:
    registry = runtime.registry
    if registry.force_fake:
        raise VlmProtocolError("VLM 必须使用真实模型；请关闭 FAKE_PROVIDER。")
    workspace = CourseWorkspace(runtime, learner_id="eval_vlm_no_material")
    course_id = workspace.new_course()
    await workspace.send(course_id, INTAKE)
    draft = workspace.store.get_intake(course_id)
    if draft is None or draft.source_doc_ids or not draft.ready or not draft.decision.get("needs_web_research"):
        raise VlmProtocolError("无教材访谈未完成或未识别已明确授权的学术检索。")

    return await complete_confirmed_lesson(runtime, workspace, course_id)


async def complete_confirmed_lesson(
    runtime: LearningHarnessRuntime, workspace: CourseWorkspace, course_id: str,
) -> dict:
    """Continue a live course from its confirmed intake, without redoing earlier stages."""
    registry = runtime.registry
    providers = {
        "teacher": registry.get_fast_provider(),
        "intake_designer_assessor": registry.get_provider(ModelSlot.STRONG),
        "research": registry.get_provider(ModelSlot.CHEAP),
    }

    await workspace.prepare(course_id)
    session, blueprint = runtime.get_session(course_id)
    draft = workspace.store.get_intake(course_id)
    if not session.source_doc_ids or session.source_doc_ids != blueprint.source_doc_ids:
        raise VlmProtocolError("备课没有绑定检索资料，或蓝图与课堂资料不一致。")
    documents = [runtime.grounding.get_document(doc_id) for doc_id in session.source_doc_ids]
    sources = [
        {
            "doc_id": doc.doc_id, "title": doc.title, "url": doc.source_url, "tier": doc.tier,
            "source_kind": doc.source_kind, "published_at": doc.published_at, "retrieved_at": doc.retrieved_at,
        }
        for doc in documents if doc and doc.source_url and doc.chunks
    ]
    if not any(source["source_kind"] in {"arxiv", "openalex"} for source in sources):
        raise VlmProtocolError("没有将可读的学术论文摘要绑定到课堂。")

    transcript = []
    for student_text in TURNS:
        teacher_deltas = []
        await workspace.send(course_id, student_text, teacher_deltas.append)
        teacher_text = "".join(teacher_deltas).strip()
        if not teacher_text or teacher_text == "这轮没有生成可显示的讲解。你可以重试。":
            raise VlmProtocolError("课堂没有生成可见教学回应。")
        transcript.append({"student": student_text, "teacher": teacher_text})

    session, _ = runtime.get_session(course_id)
    report = await _evaluate(runtime, session, consolidate=False)
    events = runtime.jsonl_store.read_events(course_id)
    return {
        "mode": "live",
        "check": "No-material VLM workflow smoke test with live model and research.",
        "recorded_at": datetime.now(timezone.utc).isoformat(),
        "models": {role: {"provider": provider.provider_name, "model": model} for role, (provider, model) in providers.items()},
        "session_id": course_id,
        "topic": blueprint.topic,
        "initial_source_doc_ids": [],
        "research_sources": sources,
        "research_overview": draft.decision["research_overview"],
        "blueprint": {"blueprint_id": blueprint.blueprint_id, "source_doc_ids": blueprint.source_doc_ids},
        "turns": transcript,
        "source_highlights": [
            event.payload for event in events if event.type == "source_highlight" and not event.is_internal
        ],
        "assessment": report.model_dump(mode="json"),
        "recorded_session_usage": runtime.sqlite_store.get_session_usage_summary(course_id),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=OUTPUT)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="learnharness-e2e-vlm-") as data_dir:
        try:
            result = asyncio.run(validate_lesson(LearningHarnessRuntime(settings=HarnessSettings(lh_data_dir=data_dir))))
        except VlmProtocolError as error:
            parser.exit(1, f"{error} 未写入正式报告。\n")
        except Exception as error:
            # Upstream or job errors may include provider request details.
            parser.exit(1, f"VLM 链路未完成：{type(error).__name__}；未写入正式报告。\n")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"VLM 端侧推理优化：联网取材 → 建课 → 2 轮课堂 → 独立评估，报告：{args.output.resolve()}")


if __name__ == "__main__":
    main()
