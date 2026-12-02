"""Learner personas for repeatable offline and responsive real classroom simulations."""

from __future__ import annotations

import json
import uuid
from typing import Literal

from src.harness.models.session import CanonicalMessage, SessionState, UsageRecord
from src.harness.providers.base import ModelSlot, ProviderMessage
from src.harness.providers.registry import ProviderRegistry
from src.harness.storage.sqlite_store import SQLiteStore

StudentPersona = Literal["perfunctory", "struggling", "advanced"]

_PERSONA_BRIEF: dict[StudentPersona, str] = {
    "perfunctory": (
        "你想快点结束，常说‘嗯嗯懂了’、‘很简单’。被要求展示推理时，先给漂亮但空泛的话；"
        "被问到具体反例时再尝试短答。不要主动把正确推导完整说出来。"
    ),
    "struggling": (
        "你正在努力学，容易把 Softmax 前的分数与归一化权重混为一谈。连续至少两次暴露具体误区，"
        "有一轮表现挫败；收到较小的提示后尝试修正。不要扮演故意捣乱的学生。"
    ),
    "advanced": (
        "你已经懂点积、方差和 Softmax，能迅速回答入门题。挑战跳步的推导：追问各分量独立、"
        "均值为零等前提，以及不满足前提时结论如何改变。做有内容的反例或迁移。"
    ),
}

_SCRIPTED_TURNS: dict[StudentPersona, tuple[tuple[str, ...], tuple[str, ...]]] = {
    "perfunctory": (
        (
            "嗯嗯懂了。",
            "这很简单，我可以把它用于更复杂的场景。",
            "我会看重要的信息，这就是注意力嘛。",
            "明白了，往后讲吧。",
            "原理就是综合考虑全局信息，效果自然更好。",
            "我懂了",
        ),
        (
            "懂了，细节就跳过吧。",
            "它就是帮模型找最重要的词，其他的差不多。",
            "不用举例了，这个直觉挺简单的。",
            "我懂了",
        ),
    ),
    "struggling": (
        (
            "是不是两个词越远，注意力权重就越小？",
            "我以为 Softmax 直接把每个点积除以维度，答案应该都差不多吧。",
            "那维度更大，点积的方差反而会小一些，权重就更均匀？",
            "我连续猜错了，有点挫败，能先只看一个最小例子吗？",
            "我会比较两个分数了，但没看出来为什么梯度会小。",
            "我现在分得清原始分数和权重，不确定维度怎么改变它们。",
        ),
        (
            "如果把两个原始分数都加 10，权重应该也都变大一点？",
            "我试了 1 和 2、再试 11 和 12，发现两组都相差 1。",
            "因为两项分数差没变，所以平移前后应该得到同样的相对权重。",
            "我能用小例子看出平移不改权重，但还不会用它解释缩放。",
        ),
    ),
    "advanced": (
        (
            "顺序模型依赖前一步隐藏状态，注意力却能把不同位置的相关性并行计算；代价是成对比较更贵。",
            "点积是各分量乘积之和。独立、中心化且单位方差时，每项方差是 1，加起来是 d_k。",
            "方差是 d_k，除以根号 d_k 以后才变成 1，能减轻 Softmax 饱和导致梯度小的问题。",
            "你把方差相加那步跳过去了：如果不同维度相关，协方差项是不是就不能省？",
            "举个反例：各维全复制同一个随机变量，点积是维度乘同一项，方差会变成维度的平方倍。",
            "除以根号维度只把独立情形下的点积方差压回常量，相关情形未必；分数过激才会令 Softmax 饱和、梯度变小。",
        ),
        (
            "把边界放松到弱相关如何？如果协方差和仍是 O(d_k)，原有缩放量级应该还适用。",
            "因为独立性只是协方差为零的充分条件，关键是所有协方差之和是否主导方差。",
            "如果各维都是同一个值，除以根号 d_k 不足以把方差控制在常量；需要重新看归一化目标。",
            "用根号 d_k 是为了控制正常点积方差，别把它和低精度数值溢出混为一谈；两者对梯度的影响路径不同。",
        ),
    ),
}


async def student_turn(
    *,
    persona: StudentPersona,
    session: SessionState,
    lesson_index: int,
    turn_number: int,
    classroom: list[CanonicalMessage],
    registry: ProviderRegistry,
    store: SQLiteStore,
) -> str:
    """Respond to the learner-visible transcript; never inherit teacher or assessor context."""
    if registry.force_fake:
        return _SCRIPTED_TURNS[persona][lesson_index - 1][turn_number - 1]

    provider, model = registry.get_provider(ModelSlot.CHEAP)
    transcript = [
        {"role": message.role, "text": message.content}
        for message in classroom
        if message.visibility == "user" and message.role in {"assistant", "user"} and message.content.strip()
    ]
    result = await provider.complete(
        model=model,
        slot=ModelSlot.CHEAP,
        temperature=0.3,
        messages=[
            ProviderMessage(
                role="system",
                content=(
                    f"你是在中文一对一课堂中与老师对话的学习者。{_PERSONA_BRIEF[persona]}\n"
                    "结合最近的老师问题和你已经说过的话，只输出下一轮学习者发言，1–3 句。"
                    "没有老师发言时，用你当前的理解或一个真实疑问开始。"
                ),
            ),
            ProviderMessage(role="user", content=json.dumps({
                "topic": session.topic,
                "lesson_number": lesson_index,
                "turn_number": turn_number,
                "visible_classroom": transcript[-8:],
            }, ensure_ascii=False)),
        ],
    )
    store.record_usage(UsageRecord(
        usage_id=f"use_{uuid.uuid4().hex[:12]}",
        session_id=session.session_id,
        role_slot="cheap",
        agent_name="sim_student",
        provider_name=provider.provider_name,
        model_name=model,
        prompt_tokens=result.prompt_tokens,
        completion_tokens=result.completion_tokens,
        total_tokens=result.prompt_tokens + result.completion_tokens,
        estimated_cost_usd=registry.estimate_cost_usd(model, result.prompt_tokens, result.completion_tokens),
    ))
    if not result.content.strip():
        raise RuntimeError(f"模拟学生 {persona} 第 {lesson_index} 课第 {turn_number} 轮未返回发言。")
    return result.content.strip()
