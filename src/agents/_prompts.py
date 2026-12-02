"""Resolve local prompt overrides at the point of use."""

from pathlib import Path

from ..harness.providers.registry import HarnessSettings


def load_skill_prompt(
    name: str,
    *,
    data_dir: Path | None,
    skills_dir: Path | None,
    fallback: str,
) -> str:
    local_root = data_dir if data_dir is not None else HarnessSettings().data_dir
    default_root = skills_dir or (Path(__file__).resolve().parents[2] / "skills")
    for root in (local_root / "prompts", default_root):
        try:
            return (root / name).read_text(encoding="utf-8")
        except FileNotFoundError:
            continue
    return fallback
