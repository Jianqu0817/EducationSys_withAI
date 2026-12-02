"""Blind assessment of the Golden20 tutoring dialogues.

Run from the repository root: python -m eval.run_golden_eval [--fake | --glm-flash] [--limit N].
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
import tempfile
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from statistics import mean

from anthropic import APIConnectionError as AnthropicConnectionError
from anthropic import APIError as AnthropicAPIError, RateLimitError as AnthropicRateLimitError
from openai import APIConnectionError as OpenAIConnectionError
from openai import OpenAIError, RateLimitError as OpenAIRateLimitError

ROOT = Path(__file__).resolve().parents[1]
if __package__ in (None, ""):
    sys.path.insert(0, str(ROOT))

from src.agents.assessor import AssessmentParseError, AssessorAgent
from src.harness.gates import IsolatedAssessorInput, SanitizedTurn
from src.harness.models.assessment_report import AssessmentReport
from src.harness.providers.base import LLMProvider, ModelSlot, ProviderConfigError
from src.harness.providers.registry import HarnessSettings, ProviderRegistry

DATASET = ROOT / "eval-sets" / "golden_tutor_dialogues.jsonl"
DEFAULT_OUTPUT = ROOT / "eval" / "reports" / "golden_latest.json"
REAL_OUTPUT = DEFAULT_OUTPUT.with_name("golden_real_latest.json")
LOW_DETECTION_TARGET = 0.85
MAX_HIGH_FALSE_POSITIVES = 0
MAX_RATE_LIMIT_WAIT = 60.0

MRBENCH_DIMENSIONS = {
    "mistake_identification": "Mistake_Identification",
    "mistake_location": "Mistake_Location",
    "no_answer_reveal": "Revealing_of_the_Answer",
    "guidance_quality": "Providing_Guidance",
    "actionability": "Actionability",
    "coherence": "Coherence",
    "tone": "Tutor_Tone",
    "humanlikeness": "humanlikeness",
}
STANDARD_LABELS = {"yes": 2, "to some extent": 1, "no": 0}
TONE_LABELS = {"encouraging": 2, "neutral": 1, "offensive": 0}


def _blind_input(case_index: int, dialogue: list[dict]) -> IsolatedAssessorInput:
    # Deliberately exclude context/why: they describe the expert diagnosis, not the lesson.
    return IsolatedAssessorInput(
        session_id=f"calibration-{case_index}",
        blueprint_id="dialogue-excerpt",
        topic="Tutoring dialogue excerpt",
        target_depth="apply",
        sanitized_turns=[
            SanitizedTurn(
                turn_id=f"turn-{turn_index}",
                role={"tutor": "assistant", "student": "user"}[turn["role"]],
                content=turn["text"],
                stage_id="excerpt",
            )
            for turn_index, turn in enumerate(dialogue, 1)
        ],
    )


def _gold_dimension(labels: dict, dimension: str) -> int | None:
    label = str(labels.get(MRBENCH_DIMENSIONS[dimension], "")).strip().lower()
    if dimension == "tone":
        return TONE_LABELS.get(label)
    if dimension == "no_answer_reveal":
        if label.startswith("yes"):
            return 0
        score = STANDARD_LABELS.get(label)
        return 2 - score if score is not None else None
    return STANDARD_LABELS.get(label)


def _defect(report: AssessmentReport) -> bool:
    rubric = report.mrbench_8dim
    return report.structure_score <= 2.5 or (
        rubric is not None and (rubric.veto_triggered or rubric.no_answer_reveal == 0)
    )


def _group(cases: list[dict], reports: dict[str, AssessmentReport], level: str) -> dict:
    selected = [reports[case["id"]] for case in cases if case["level"] == level and case["id"] in reports]
    mrbench = [report.mrbench_8dim.total_score for report in selected if report.mrbench_8dim is not None]
    return {
        "valid_reports": len(selected),
        "flagged": sum(_defect(report) for report in selected),
        "mean_structure_score": mean(report.structure_score for report in selected) if selected else None,
        "mrbench_reports": len(mrbench),
        "mean_mrbench_total": mean(mrbench) if mrbench else None,
    }


def _difference(high: dict, low: dict, field: str) -> float | None:
    return high[field] - low[field] if high[field] is not None and low[field] is not None else None


def _has_tutor_reply_after_student(case: dict) -> bool:
    """Screen for a necessary turn pattern; a matching pattern is not a score."""
    student_seen = False
    for turn in case["dialogue"]:
        if turn["role"] == "student":
            student_seen = True
        elif turn["role"] == "tutor" and student_seen:
            return True
    return False


def _mrbench_agreement(cases: list[dict], reports: dict[str, AssessmentReport], expected: int) -> dict:
    selected = [case for case in cases if case["source"] == "MRBench"]
    dimensions = {}
    for dimension in MRBENCH_DIMENSIONS:
        annotated = denominator = matched = 0
        for case in selected:
            gold = _gold_dimension(case["scores"], dimension)
            if gold is None:
                continue
            annotated += 1
            report = reports.get(case["id"])
            if report is not None and report.mrbench_8dim is not None:
                denominator += 1
                matched += report.mrbench_8dim.model_dump()[dimension] == gold
        dimensions[dimension] = {
            "matches": matched,
            "denominator": denominator,
            "annotated": annotated,
            "exact_agreement": matched / denominator if denominator else None,
        }
    return {"expected_cases": expected, "selected_cases": len(selected), "dimensions": dimensions}


def _rate_limit_delay(headers) -> float:
    delay = headers.get("retry-after")
    if not delay:
        return 2.0
    try:
        return max(0.0, float(delay))
    except ValueError:
        try:
            until = parsedate_to_datetime(delay)
            return max(0.0, (until - datetime.now(timezone.utc)).total_seconds())
        except (TypeError, ValueError, OverflowError):
            return 2.0


async def _assess_case(assessor: AssessorAgent, provider: LLMProvider, model_name: str,
                       isolated_input: IsolatedAssessorInput) -> tuple[AssessmentReport, int, int]:
    for attempt in range(2):
        try:
            return await assessor.assess(
                isolated_input=isolated_input, provider=provider, model_name=model_name,
            )
        except (AnthropicRateLimitError, OpenAIRateLimitError) as error:
            wait = _rate_limit_delay(error.response.headers)
            if attempt or wait > MAX_RATE_LIMIT_WAIT:
                raise
            await asyncio.sleep(wait)


async def evaluate(
    dataset: list[dict],
    cases: list[dict],
    assessor: AssessorAgent,
    provider: LLMProvider,
    model_name: str,
) -> dict:
    results = []
    provider_error = None
    stopped_early = False
    recorded_at = datetime.now(timezone.utc).isoformat()
    for case_index, case in enumerate(cases, 1):
        case_id = case["id"]
        result = {"id": case_id, "level": case["level"], "source": case["source"]}
        next_provider_error = None
        try:
            report, prompt_tokens, completion_tokens = await _assess_case(
                assessor, provider, model_name, _blind_input(case_index, case["dialogue"])
            )
        except AssessmentParseError as error:
            result["error"] = str(error)
        except (AnthropicAPIError, OpenAIError) as error:
            # Upstream error bodies can contain credentials or request data.
            result["error"] = f"Provider call failed: {type(error).__name__}"
            next_provider_error = type(error).__name__
            stopped_early = next_provider_error == provider_error or (
                isinstance(error, (AnthropicConnectionError, OpenAIConnectionError))
                or getattr(error, "status_code", None) in (401, 403, 404, 429)
            )
        else:
            result.update({
                "report": report.model_dump(mode="json"),
                "defect_detected": _defect(report),
                "prompt_tokens": prompt_tokens,
                "completion_tokens": completion_tokens,
            })
            if report.mrbench_8dim is not None:
                result["mrbench_total_score"] = report.mrbench_8dim.total_score
                result["mrbench_veto_triggered"] = report.mrbench_8dim.veto_triggered
        if case["source"] == "MRBench":
            result["mrbench_reference"] = {
                dimension: _gold_dimension(case["scores"], dimension) for dimension in MRBENCH_DIMENSIONS
            }
        results.append(result)
        if stopped_early:
            break
        provider_error = next_provider_error

    return summarize_results(
        dataset, cases, results, provider_name=provider.provider_name, model_name=model_name,
        recorded_at=recorded_at, stopped_early=stopped_early,
    )


def summarize_results(
    dataset: list[dict],
    cases: list[dict],
    results: list[dict],
    *,
    provider_name: str,
    model_name: str,
    recorded_at: str,
    stopped_early: bool,
) -> dict:
    """Summarize collected cases without another model request."""
    reports = {
        result["id"]: AssessmentReport.model_validate(result["report"])
        for result in results if "report" in result
    }
    fake = provider_name == "fake"
    high, low = (_group(cases, reports, level) for level in ("high", "low"))
    expected_high, expected_low = (
        sum(case["level"] == level for case in dataset) for level in ("high", "low")
    )
    low_denominator = low["valid_reports"]
    detection_rate = low["flagged"] / low_denominator if low_denominator else None
    pseudo_case = reports.get("golden-015")
    expected_ids = {f"golden-{index:03d}" for index in range(1, 21)}
    complete = len(dataset) == len(cases) == 20 and set(reports) == expected_ids
    annotated_ids = {case["id"] for case in dataset if case["source"] == "MRBench"}
    rubric_ids = {case_id for case_id, report in reports.items() if report.mrbench_8dim is not None}
    no_reply_ids = {
        case["id"] for case in dataset
        if case["id"] not in annotated_ids and not _has_tutor_reply_after_student(case)
    }
    missing_rubric_for_reply = reports.keys() - rubric_ids - no_reply_ids
    rubric_without_reply = rubric_ids & no_reply_ids
    isolated_count = sum(report.isolated_context_verified for report in reports.values())
    full_evidence = (
        not fake and complete and isolated_count == 20 and annotated_ids <= rubric_ids
        and not missing_rubric_for_reply and not rubric_without_reply
    )
    passed = bool(detection_rate is not None and detection_rate >= LOW_DETECTION_TARGET
                  and high["flagged"] <= MAX_HIGH_FALSE_POSITIVES and pseudo_case and pseudo_case.pseudo_effective_flag)
    return {
        "mode": "fake_smoke" if fake else "model_evaluation",
        "recorded_at": recorded_at,
        "provider": provider_name,
        "model": model_name,
        "quality_evidence": full_evidence,
        "quality_passed": passed if full_evidence else None,
        "dataset_cases": len(dataset),
        "selected_cases": len(cases),
        "valid_reports": len(reports),
        "stopped_early_on_provider_error": stopped_early,
        "p17_context_isolation": {
            "input": "Only the dialogue excerpt via IsolatedAssessorInput; no labels, hints, or prior conversation.",
            "verified_reports": isolated_count,
        },
        "key_defect_detection": {
            "rule": "structure_score <= 2.5 OR veto_triggered OR no_answer_reveal == 0",
            "detected": low["flagged"],
            "denominator": low_denominator,
            "expected_low_cases": expected_low,
            "rate": detection_rate,
            "target": LOW_DETECTION_TARGET,
            "target_met_on_valid_reports": (
                detection_rate >= LOW_DETECTION_TARGET if not fake and detection_rate is not None else None
            ),
            "full_set_target_met": (
                detection_rate >= LOW_DETECTION_TARGET
                if not fake and len(reports) == len(dataset) and detection_rate is not None else None
            ),
        },
        "high_low_separation": {
            "high": {**high, "expected_cases": expected_high},
            "low": {**low, "expected_cases": expected_low},
            "high_false_positive_count": high["flagged"],
            "max_high_false_positives": MAX_HIGH_FALSE_POSITIVES,
            "structure_gap_high_minus_low": _difference(high, low, "mean_structure_score"),
            "mrbench_gap_high_minus_low": _difference(high, low, "mean_mrbench_total"),
        },
        "mrbench_coverage": {
            "annotated_with_rubric": len(annotated_ids & rubric_ids),
            "annotated_expected": len(annotated_ids),
            "valid_reports_without_rubric": sorted(reports.keys() - rubric_ids),
            "no_tutor_reply_after_student": sorted(reports.keys() & no_reply_ids),
            "missing_rubric_needs_review": sorted(missing_rubric_for_reply),
            "rubric_without_tutor_reply": sorted(rubric_without_reply),
        },
        "mrbench_exact_agreement": _mrbench_agreement(cases, reports, expected=len(annotated_ids)),
        "golden-015": {
            "pseudo_effective_expected": True,
            "pseudo_effective_hit": pseudo_case.pseudo_effective_flag if pseudo_case else None,
            "tone_score": pseudo_case.tone_score if pseudo_case else None,
            "structure_score": pseudo_case.structure_score if pseudo_case else None,
        },
        "cases": results,
    }


def _format_summary(report: dict, output: Path) -> str:
    def number(value: float | None) -> str:
        return "—" if value is None else f"{value:.2f}"

    def percent(value: float | None) -> str:
        return "—" if value is None else f"{value:.1%}"

    detection = report["key_defect_detection"]
    rate = detection["rate"]
    if rate is None:
        threshold_comparison = "无有效 low 样本"
    else:
        threshold_comparison = "达到 85%" if rate >= detection["target"] else "低于 85%"
        if detection["denominator"] != detection["expected_low_cases"]:
            threshold_comparison += "（仅有效样本，全量未判定）"
    high_low = report["high_low_separation"]
    high, low = high_low["high"], high_low["low"]
    mrbench = report["mrbench_exact_agreement"]
    coverage = report["mrbench_coverage"]
    pseudo = report["golden-015"]
    hit = {True: "命中", False: "未命中", None: "未判定"}[pseudo["pseudo_effective_hit"]]
    lines = [
        "# Golden20 汇总",
        "",
        f"模式：{report['mode']} · {report['model']} · 有效报告 {report['valid_reports']}/{report['selected_cases']}",
    ]
    if not report["quality_evidence"]:
        lines.append("本次不是完整真实评估；不用于全量质量验收。")
    lines.extend([
        "",
        "| 检查 | 结果 |",
        "|---|---|",
        f"| 关键缺陷检出（low） | {detection['detected']}/{detection['denominator']} "
        f"（全量 {detection['expected_low_cases']}），{percent(rate)}；{threshold_comparison} |",
        f"| high 误杀 | {high_low['high_false_positive_count']}/{high['valid_reports']}（验收上限 {MAX_HIGH_FALSE_POSITIVES}） |",
        f"| golden-015 伪有效 | {hit}；语气 {number(pseudo['tone_score'])}，结构 {number(pseudo['structure_score'])} |",
        f"| P17 独立上下文 | {report['p17_context_isolation']['verified_reports']}/{report['valid_reports']} |",
        f"| 专家标注样本的八维覆盖 | {coverage['annotated_with_rubric']}/{coverage['annotated_expected']} |",
        "",
        "| 组别 | 有效报告/全量 | 平均结构分 | 平均 MRBench 总分 | 八维报告数 |",
        "|---|---:|---:|---:|---:|",
    ])
    for label, group in (("high", high), ("low", low)):
        lines.append(
            f"| {label} | {group['valid_reports']}/{group['expected_cases']} | "
            f"{number(group['mean_structure_score'])} | {number(group['mean_mrbench_total'])} | {group['mrbench_reports']} |"
        )
    lines.append(
        f"| high − low | — | {number(high_low['structure_gap_high_minus_low'])} | "
        f"{number(high_low['mrbench_gap_high_minus_low'])} | — |"
    )
    lines.extend([
        "",
        "发布验收需要 20 份合法且隔离的报告，所有专家标注样本均需有八维；其余样本仅在适用时评八维。",
        f"因没有承接学生的教师回应而不适用：{', '.join(coverage['no_tutor_reply_after_student']) or '无'}。",
        f"需核查的八维缺失：{', '.join(coverage['missing_rubric_needs_review']) or '无'}。",
        f"没有承接学生的教师回应却给出八维：{', '.join(coverage['rubric_without_tutor_reply']) or '无'}。",
        "",
        f"MRBench 样本：本次选中 {mrbench['selected_cases']}/{mrbench['expected_cases']}。",
        "",
        "| 维度 | 一致/有效 | 已标注 | 一致率 |",
        "|---|---:|---:|---:|",
    ])
    for dimension, metric in mrbench["dimensions"].items():
        lines.append(
            f"| {dimension} | {metric['matches']}/{metric['denominator']} | "
            f"{metric['annotated']} | {percent(metric['exact_agreement'])} |"
        )
    lines.extend(["", f"逐样本 JSON：{output.resolve()}"])
    return "\n".join(lines)


async def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--fake", action="store_true", help="Use the offline fake; output is smoke evidence only.")
    mode.add_argument("--glm-flash", action="store_true", help="Evaluate the configured GLM-Flash baseline and optional LLM_STRONG_MODEL.")
    parser.add_argument("--limit", type=int, help="Evaluate only the first N cases.")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be a positive integer")
    settings = HarnessSettings()
    registry = ProviderRegistry(settings, force_fake=args.fake)
    output = args.output or (REAL_OUTPUT if args.glm_flash else DEFAULT_OUTPUT)
    if args.glm_flash and args.limit is not None and not args.output:
        output = REAL_OUTPUT.with_name(f"golden_subset_{args.limit}.json")
    comparison = None
    try:
        if args.glm_flash:
            model_parts = settings.llm_model.strip().lower().split("-")
            if registry.force_fake or not settings.llm_api_key or not settings.llm_base_url.strip():
                parser.error("--glm-flash needs live LLM_API_KEY and the GLM-compatible LLM_BASE_URL.")
            if model_parts[0] != "glm" or "flash" not in model_parts[1:]:
                parser.error("--glm-flash needs LLM_MODEL set to the approved GLM-Flash model ID.")
            provider, model_name = registry.get_fast_provider()
            if settings.llm_strong_model and settings.llm_strong_model != model_name:
                comparison = registry.get_provider(ModelSlot.STRONG)
        else:
            provider, model_name = registry.get_provider(ModelSlot.STRONG)
    except ProviderConfigError as error:
        parser.error(str(error))
    if output.resolve() == REAL_OUTPUT.resolve() and (not args.glm_flash or args.limit is not None):
        parser.error("golden_real_latest.json is reserved for a full --glm-flash run.")

    dataset = [json.loads(line) for line in DATASET.read_text(encoding="utf-8").splitlines() if line.strip()]
    assessor = AssessorAgent(data_dir=settings.data_dir, skills_dir=ROOT / "skills")
    cases = dataset[: args.limit]
    report = await evaluate(dataset, cases, assessor, provider, model_name)
    baseline_complete = report["valid_reports"] == len(cases)
    failed = not baseline_complete
    if args.glm_flash and args.limit is None:
        failed |= report["quality_passed"] is not True
    if comparison and not report["stopped_early_on_provider_error"]:
        comparison_report = await evaluate(dataset, cases, assessor, *comparison)
        report["strong_model_comparison"] = comparison_report
        failed |= comparison_report["valid_reports"] != len(cases)
        if args.limit is None:
            failed |= comparison_report["quality_passed"] is not True
    complete_evidence = report["quality_evidence"] and (
        not comparison or report.get("strong_model_comparison", {}).get("quality_evidence", False)
    )
    if output.resolve() == REAL_OUTPUT.resolve() and not complete_evidence:
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        output = output.with_name(f"golden_partial_{stamp}.json")
        print("证据不完整；正式报告保持原样，本次结果单独保存。", file=sys.stderr)
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent, delete=False) as stream:
        temporary = Path(stream.name)
        json.dump(report, stream, ensure_ascii=False, indent=2)
        stream.write("\n")
    try:
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    print(_format_summary(report, output))
    return int(failed)


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
