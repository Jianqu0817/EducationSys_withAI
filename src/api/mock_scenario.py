"""A paper deep-read demo shared by the mock SSE endpoint and offline classroom replay."""

from __future__ import annotations

import asyncio
from typing import AsyncIterator

from ..harness.models.ui_events import PointerTarget, StageDirectivePayload, UIEvent, UIEventType, WhiteboardPatchPayload
from ..harness.svg_sanitizer import sanitize_svg


_ATTENTION_SVG = """<svg viewBox="0 38 760 216" xmlns="http://www.w3.org/2000/svg" font-family="sans-serif">
  <defs>
    <marker id="attention-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto">
      <path d="M 0 0 L 8 4 L 0 8 Z" fill="#91D2BC"/>
    </marker>
  </defs>
  <g data-board-id="score-product">
    <rect x="18" y="54" width="208" height="119" rx="11" fill="#173D34" stroke="#91D2BC"/>
    <text x="36" y="84" fill="#91D2BC" font-size="14">01  计算匹配</text>
    <text x="36" y="120" fill="#F5EBD8" font-size="26" font-weight="700">QKᵀ</text>
    <text x="36" y="151" fill="#F5EBD8" font-size="15">点积 · 得到原始分数</text>
  </g>
  <path d="M 236 112 H 266" fill="none" stroke="#91D2BC" stroke-width="2" marker-end="url(#attention-arrow)"/>
  <g data-board-id="score-scale">
    <rect x="276" y="54" width="208" height="119" rx="11" fill="#294638" stroke="#E4BC77"/>
    <text x="294" y="84" fill="#E4BC77" font-size="14">02  缩放分数</text>
    <text x="294" y="120" fill="#F5EBD8" font-size="26" font-weight="700">÷ √dₖ</text>
    <text x="294" y="151" fill="#F5EBD8" font-size="15">让分数落入合适的范围</text>
  </g>
  <path d="M 494 112 H 524" fill="none" stroke="#91D2BC" stroke-width="2" marker-end="url(#attention-arrow)"/>
  <g data-board-id="score-softmax">
    <rect x="534" y="54" width="208" height="119" rx="11" fill="#173D34" stroke="#91D2BC"/>
    <text x="552" y="84" fill="#91D2BC" font-size="14">03  分配权重</text>
    <text x="552" y="120" fill="#F5EBD8" font-size="26" font-weight="700">Softmax</text>
    <text x="552" y="151" fill="#F5EBD8" font-size="15">用权重对 V 加权求和</text>
  </g>
  <path d="M 18 202 H 742" stroke="#518674"/>
  <text x="18" y="232" fill="#F5EBD8" font-size="17">缩放保留分数排序，改变分数之间的差距。</text>
</svg>"""


def build_mock_paper_events(session_id: str = "mock_paper_session") -> list[UIEvent]:
    """Build beat-ordered events: put ink on the board before pointing at it."""
    turn_id = "mock_turn_1"
    message_id = "msg_mock_1"
    events: list[UIEvent] = []

    def add(event_type: UIEventType, **payload) -> None:
        seq = len(events) + 1
        events.append(UIEvent(
            event_id=f"ev_m{seq}", seq=seq, session_id=session_id,
            turn_id=turn_id, type=event_type, payload=payload,
        ))

    def board(**patch) -> None:
        add("whiteboard_patch", **WhiteboardPatchPayload(**patch).model_dump(mode="json"))

    def beat(index: int, text: str, *, emotion: str = "focused", pose: str = "explain",
             pointer: PointerTarget | None = None, layout: str | None = None) -> None:
        cue = StageDirectivePayload(emotion=emotion, pose=pose, pointer=pointer,
                                    beat_index=index, recommended_layout=layout)
        add("stage_directive", **cue.model_dump(mode="json"))
        add("text_message_content", message_id=message_id, delta=text)

    add("run_started", session_id=session_id, turn_id=turn_id, scenario="paper")
    add("stage_change", stage_id="stage_qkv", stage_title="缩放点积注意力", stage_index=1,
        total_stages=3, control_mode="guided", reason="进入论文第 3.2.1 节。")
    add("source_highlight", doc_id="doc_attention_2017", anchor_id="doc_attention_2017#p4:c2",
        quote="We suspect that for large values of d_k, the dot products grow large in magnitude, "
              "pushing the softmax function into regions where it has extremely small gradients.",
        page=4, tier="tier1")
    add("text_message_start", message_id=message_id, role="assistant")
    board(action="upsert_block", page_title="缩放点积注意力", block={
        "element_id": "attention-flow", "kind": "svg_figure", "title": "注意力如何把分数变成权重",
        "data": {"svg": sanitize_svg(_ATTENTION_SVG), "alt": "QK 转成分数，缩放后用 Softmax 得到权重。"},
    })
    beat(0, "今天只拆一个根号。把它从黑板中间擦掉，变的是排名，还是每个词分到的权重？",
         emotion="neutral", pose="idle", layout="stage")
    beat(1, "\n\n看左边，点积是把一项项乘积加起来。按论文的假设，每项的方差都是 1，又彼此独立，加 dₖ 项，方差就是 dₖ。",
         pose="point", pointer=PointerTarget(target_id="score-product", label="点积的方差"))
    beat(2, "\n\n看教杆尖：分数除以 √dₖ，方差就除以 dₖ。刚才加到了 dₖ，这一步正好把它拉回 1。",
         pose="point", pointer=PointerTarget(target_id="score-scale", style="chalk_circle", label="缩放分数"))
    board(action="upsert_block", block={
        "element_id": "attention-compare", "kind": "comparison_table", "title": "做不做缩放，差在哪？",
        "data": {
            "columns": ["输入方式", "点积分数的方差¹", "Softmax 的表现"],
            "rows": [
                ["不缩放", "dₖ", "分数差容易拉大，权重容易集中"],
                ["除以 √dₖ", "1", "分数差更稳定，较不易饱和"],
            ],
            "caption": "¹ 假设 Q、K 分量相互独立，均值为 0、方差为 1。",
        },
    })
    beat(3, "\n\n两行里都是同一个词排第一。别只看名次，看它领先了多少。",
         pose="point", pointer=PointerTarget(target_id="attention-compare", style="chalk_underline", label="比较两行"))
    board(action="new_page", page_id="page_2", page_title="换例验收")
    board(action="upsert_block", page_id="page_2", block={
        "element_id": "attention-transfer", "kind": "markdown_math", "title": "把分数差拉大",
        "data": {"markdown": "比较两组原始分数：**[1, 2]** 与 **[10, 20]**。\n\n排序相同，差距不同。"},
    })
    board(action="upsert_block", page_id="page_2", block={
        "element_id": "attention-weights", "kind": "chart_spec", "title": "分数 [1, 2]：缩放前后的注意力权重",
        "data": {
            "type": "bar", "labels": ["第一个 Key", "第二个 Key"], "y_label": "Softmax 权重",
            "series": [
                {"name": "未缩放 · [1, 2]", "values": [0.269, 0.731]},
                {"name": "dₖ=4 · [0.5, 1]", "values": [0.378, 0.622]},
            ],
        },
    })
    beat(4, "\n\n换两组数，两次都是第二项大。现在想比它分到的权重，你要看哪两个数的差？", emotion="curious", pose="think")
    add("text_message_end", message_id=message_id, guard_violations=0)
    add("interaction_card", card_kind="comprehension_check", card_id="card_mock_check",
        title="用新例子验真", prompt="分别对 [1, 2] 和 [10, 20] 做 Softmax，哪一组把更多权重给较大的数？为什么？",
        options=[], hint_level=0, concept_id="scaled_dot_product_attention")
    student_id = "msg_mock_student"
    student_answer = "第二组分数差是 10，不是 1。取指数以后，大分数比小分数高得更多，分走的权重也更多。"
    add("text_message_start", message_id=student_id, role="user", simulated=True)
    add("text_message_content", message_id=student_id, delta=student_answer)
    add("text_message_end", message_id=student_id)
    add("evidence_logged", concept_id="scaled_dot_product_attention",
        concept_name="Scaled Dot-Product Attention", requested_status="tentative", final_status="tentative",
        evidence_type="explain_in_own_words", gate_passed=True, simulated=True, evidence_quote=student_answer,
        gate_reason="示范学生用新例子说明了分数差与权重集中的关系。")

    board(action="new_page", page_id="page_3", page_title="实现与复核")
    board(action="upsert_block", page_id="page_3", block={
        "element_id": "attention-code", "kind": "code_block", "title": "用 Python 复算图中的权重",
        "data": {
            "language": "python",
            "code": """from math import exp, sqrt

def attention_weights(scores, d_k):
    scale, largest = sqrt(d_k), max(scores)
    terms = [exp((score - largest) / scale) for score in scores]
    total = sum(terms)
    return [term / total for term in terms]

print(attention_weights([1, 2], 4))
""",
        },
    })
    board(action="upsert_block", page_id="page_3", block={
        "element_id": "attention-steps", "kind": "mermaid_diagram", "title": "一行分数如何变成权重",
        "data": {
            "source": """flowchart LR
    A["原始分数"] --> B["减去本行最大值"]
    B --> C["除以维度的平方根"]
    C --> D["取指数并归一化"]""",
        },
    })
    board(action="upsert_block", page_id="page_3", block={
        "element_id": "attention-shift", "kind": "concept_graph", "title": "减最大值不会改变权重",
        "data": {
            "nodes": [
                {"id": "shift", "label": "每项减去同一个数"},
                {"id": "differences", "label": "分数差不变"},
                {"id": "weights", "label": "Softmax 权重不变"},
            ],
            "edges": [
                {"from": "shift", "to": "differences", "label": "相减时抵消"},
                {"from": "differences", "to": "weights", "label": "归一化后保持不变"},
            ],
        },
    })
    message_id = "msg_mock_2"
    add("text_message_start", message_id=message_id, role="assistant")
    beat(5, "你抓到分数差了，这一步说得准。看代码：同减一个数，差不动；同除一个正数，差会跟着缩放。",
         emotion="encouraging", pose="idle")
    add("text_message_end", message_id=message_id, guard_violations=0)
    add("run_finished", turn_id=turn_id, aborted=False, stage_id="stage_qkv")
    return events


async def stream_mock_paper_events(delay_sec: float = 0.08) -> AsyncIterator[UIEvent]:
    """Async generator streaming the mock Paper Deep-Read scenario."""
    for ev in build_mock_paper_events():
        if delay_sec > 0:
            await asyncio.sleep(delay_sec)
        yield ev
