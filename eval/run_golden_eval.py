"""Blind assessment of the Golden20 tutoring dialogues with the configured strong model.

Run from the repository root: python eval/run_golden_eval.py [--fake] [--limit N].
"""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path
from statistics import mean

from anthropic import APIError as AnthropicAPIError
from openai import OpenAIError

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
LOW_DETECTION_TARGET = 0.85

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


async def evaluate(
    dataset: list[dict],
    cases: list[dict],
    assessor: AssessorAgent,
    provider: LLMProvider,
    model_name: str,
) -> dict:
    reports: dict[str, AssessmentReport] = {}
    results = []
    fake = provider.provider_name == "fake"
    for case_index, case in enumerate(cases, 1):
        case_id = case["id"]
        result = {"id": case_id, "level": case["level"], "source": case["source"]}
        try:
            report, prompt_tokens, completion_tokens = await assessor.assess(
                isolated_input=_blind_input(case_index, case["dialogue"]),
                provider=provider,
                model_name=model_name,
            )
        except AssessmentParseError as error:
            result["error"] = str(error)
        except (AnthropicAPIError, OpenAIError) as error:
            # Upstream error bodies can contain credentials or request data.
            result["error"] = f"Provider call failed: {type(error).__name__}"
        else:
            reports[case_id] = report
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

    high, low = (_group(cases, reports, level) for level in ("high", "low"))
    expected_high, expected_low = (
        sum(case["level"] == level for case in dataset) for level in ("high", "low")
    )
    low_denominator = low["valid_reports"]
    detection_rate = low["flagged"] / low_denominator if low_denominator else None
    pseudo_case = reports.get("golden-015")
    return {
        "mode": "fake_smoke" if fake else "model_evaluation",
        "provider": provider.provider_name,
        "model": model_name,
        "quality_evidence": not fake,
        "dataset_cases": len(dataset),
        "selected_cases": len(cases),
        "valid_reports": len(reports),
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
                detection_rate >= LOW_DETECTION_TARGET if not fake and low_denominator == expected_low else None
            ),
        },
        "high_low_separation": {
            "high": {**high, "expected_cases": expected_high},
            "low": {**low, "expected_cases": expected_low},
            "high_false_positive_count": high["flagged"],
            "structure_gap_high_minus_low": _difference(high, low, "mean_structure_score"),
            "mrbench_gap_high_minus_low": _difference(high, low, "mean_mrbench_total"),
        },
        "mrbench_exact_agreement": _mrbench_agreement(
            cases, reports, expected=sum(case["source"] == "MRBench" for case in dataset)
        ),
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
    pseudo = report["golden-015"]
    hit = {True: "命中", False: "未命中", None: "未判定"}[pseudo["pseudo_effective_hit"]]
    lines = [
        "# Golden20 汇总",
        "",
        f"模式：{report['mode']} · 有效报告 {report['valid_reports']}/{report['selected_cases']}",
    ]
    if not report["quality_evidence"]:
        lines.append("离线假后端，仅结构回归；以下数值不用于验收评估模型。")
    lines.extend([
        "",
        "| 检查 | 结果 |",
        "|---|---|",
        f"| 关键缺陷检出（low） | {detection['detected']}/{detection['denominator']} "
        f"（全量 {detection['expected_low_cases']}），{percent(rate)}；{threshold_comparison} |",
        f"| high 误杀 | {high_low['high_false_positive_count']}/{high['valid_reports']} |",
        f"| golden-015 伪有效 | {hit}；语气 {number(pseudo['tone_score'])}，结构 {number(pseudo['structure_score'])} |",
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
    parser.add_argument("--fake", action="store_true", help="Use the offline fake; output is smoke evidence only.")
    parser.add_argument("--limit", type=int, help="Evaluate only the first N cases.")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args()
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be a positive integer")
    settings = HarnessSettings()
    try:
        provider, model_name = ProviderRegistry(settings, force_fake=args.fake).get_provider(ModelSlot.STRONG)
    except ProviderConfigError as error:
        parser.error(str(error))

    dataset = [json.loads(line) for line in DATASET.read_text(encoding="utf-8").splitlines() if line.strip()]
    assessor = AssessorAgent(data_dir=settings.data_dir, skills_dir=ROOT / "skills")
    report = await evaluate(dataset, dataset[: args.limit], assessor, provider, model_name)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(_format_summary(report, args.output))
    return int(report["valid_reports"] != report["selected_cases"])


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
