"""Prepare a manual image-generation handoff without making any provider calls."""

from typing import Protocol


EXPRESSION_LABELS = {
    "neutral": "待机：身体放松，目光自然，双手垂下或放在身前",
    "explaining": "讲解：专注沉稳，单手在胸前比划",
    "point_board": "指板：抬手，用细教杆指向画面一侧的黑板位置",
    "curious": "追问：微微歪头，眉眼带一点疑问",
    "encouraging": "认可：轻点头，短促而真诚地微笑",
    "empathetic": "体谅：眉眼放松，收起教杆，姿态舒展",
}


class ImageGenProvider(Protocol):
    def generate_sprites(self, name: str, appearance: str) -> str: ...


class ManualPromptOnlyProvider:
    def generate_sprites(self, name: str, appearance: str) -> str:
        expressions = "\n".join(f"- {key}.png：{label}" for key, label in EXPRESSION_LABELS.items())
        return (
            f"为一对一互动课堂绘制同一个成年教师「{name}」的六张立绘。\n"
            f"外观及画风：{appearance}\n\n"
            "先生成 neutral 作为造型基准，再以同一张参考图生成其他五张。"
            "脸型、发型、服装、配色、光线、镜头高度、人物大小和脚下基准点始终一致；"
            "只改变表情与动作。统一 1024 × 1536、膝上构图、透明底 PNG，头顶留白，"
            "人物与手势完整入画。不画背景、文字、边框或黑板。六张须是独立文件，不要拼图。\n\n"
            f"按以下文件名保存：\n{expressions}"
        )
