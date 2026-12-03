"""Check simulation request budgets without calling the model."""
from __future__ import annotations

import argparse
import asyncio
import json

from src.harness.providers.anthropic_provider import AnthropicProvider
from src.harness.providers.base import ModelSlot, ProviderMessage
from src.harness.providers.registry import HarnessSettings, ProviderRegistry

SIM_MODEL = "glm-5.3-flash"


def continuation_settings() -> HarnessSettings:
    """Retain the simulation's fixed role models; let project settings supply the cap."""
    return HarnessSettings(
        llm_model=SIM_MODEL,
        llm_strong_model=SIM_MODEL,
        llm_cheap_model=SIM_MODEL,
        llm_vision_model=SIM_MODEL,
        fake_provider=False,
        mock_mode=False,
        lh_worker_concurrency=1,
    )


async def dry_run(settings: HarnessSettings) -> dict:
    """Intercept the real provider's SDK boundary before it can do any I/O."""
    registry = ProviderRegistry(settings)
    roles = {
        "teacher": registry.get_fast_provider(),
        "designer_and_assessor": registry.get_provider(ModelSlot.STRONG),
        "student_and_memory": registry.get_provider(ModelSlot.CHEAP),
        "vision": registry.get_provider(ModelSlot.VISION),
    }

    class CapturedBeforeNetwork(Exception):
        pass

    def capture(**kwargs):
        receipts[role] = {"model": kwargs["model"], "max_tokens": kwargs["max_tokens"]}
        raise CapturedBeforeNetwork

    receipts = {}
    for role, (provider, model) in roles.items():
        if not isinstance(provider, AnthropicProvider):
            raise ValueError(f"{role}: continuation requires the Anthropic-compatible provider")
        provider._client.messages.stream = capture
        try:
            async for _ in provider.stream(messages=[ProviderMessage(role="user", content="budget check")], model=model):
                pass
        except CapturedBeforeNetwork:
            pass
        if receipts.get(role) != {"model": SIM_MODEL, "max_tokens": settings.lh_anthropic_max_tokens}:
            raise ValueError(f"{role}: request budget/model does not match the continuation settings")
    return {"mode": "offline_request_kwargs", "requests": receipts}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--expect", type=int, help="Require this configured output cap")
    args = parser.parse_args()
    settings = continuation_settings()
    if args.expect is not None and settings.lh_anthropic_max_tokens != args.expect:
        parser.error(f"configured cap {settings.lh_anthropic_max_tokens}, expected {args.expect}")
    print(json.dumps(asyncio.run(dry_run(settings)), ensure_ascii=False))


if __name__ == "__main__":
    main()
