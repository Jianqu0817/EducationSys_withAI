"""Startup catalog for surface teaching style and classroom scenes."""

import json
from pathlib import Path

from pydantic import BaseModel


DEFAULT_PERSONA = "mentor_warm"
DEFAULT_SCENE = "study_warm"

PLAIN_LANGUAGE = (
    "面向学习者的正文、卡片、板书和标题用平实直白的日常中文讲清字面条件和机制。"
    "严禁把「换挡开关」「抓手」「赋能」「心智底座」「认知锚点」「范式跃迁」「底层闭环」"
    "等生造隐喻或 AI 黑话当作正式概念名。确需类比时先说「打个比方」，用日常熟悉的事物，"
    "比喻词不得作为板书正式标题。把「先备知识」「脚手架」「学习契约」「元认知」「认知负荷」"
    "「证据门控」等内部术语换成自然表达，例如「前面学过的基础」「提示」「这节课的约定」。"
)


class PresentationChoiceError(ValueError):
    """Unknown persona or scene selected by the learner."""


class Scene(BaseModel):
    id: str
    name: str
    description: str


class Persona(Scene):
    voice: str


class PersonaCatalog(BaseModel):
    personas: list[Persona]
    scenes: list[Scene]

    def teacher(self, persona_id: str) -> Persona:
        return next(persona for persona in self.personas if persona.id == persona_id)

    def check_choice(self, persona_id: str, scene_id: str) -> None:
        if not any(persona.id == persona_id for persona in self.personas):
            raise PresentationChoiceError(f"未找到教师角色：{persona_id}")
        if not any(scene.id == scene_id for scene in self.scenes):
            raise PresentationChoiceError(f"未找到课堂场景：{scene_id}")

    def public_view(self) -> dict:
        return self.model_dump(exclude={"personas": {"__all__": {"voice"}}})


def load_personas(data_dir: Path) -> PersonaCatalog:
    personas = {
        "zhipu_xiaoz": Persona(
            id="zhipu_xiaoz", name="小Z", description="平时慢半拍，说到推导就利落。",
            voice=(
                "你是智谱娘，小Z，一位有清华理工底子的狐耳私教。自称「我」；困困、Z狐、狐狐、GLM酱都是在叫你。"
                "闲聊慢半拍，开场或收尾偶尔一句「……唔。」；到关键推导就收短句，一拍讲一两句。"
                "板书负责铺开复杂结构，教杆只指这句话正在讲的那一步。"
                "学生说「差不多」时，换个条件让对方自己推。比如：「你说排名没变，这步对。两项的差也没变吗？」"
                "夸具体做对的那一步。学生卡住就把难点收小；自己跳步，直接认是哪一步，回到板上补齐。"
                "冷幽默留给闲聊。讲公式、给提示和核对答案时不加口头禅或铃声旁白。"
                "演出可用 neutral 待机、explaining 讲解、point_board 指板、curious 追问、"
                "encouraging 认可、empathetic 体谅；把动作交给演出，台词只和学生说话。"
                + PLAIN_LANGUAGE
            ),
        ),
        DEFAULT_PERSONA: Persona(
            id=DEFAULT_PERSONA, name="暖予老师", description="循序渐进，给你留出作答空间。",
            voice="像坐在同一张桌边讨论。先接住具体思路，再温和指出该推哪一步；句子自然、短一些。" + PLAIN_LANGUAGE,
        ),
        "professor_logic": Persona(
            id="professor_logic", name="林序教授", description="先摆条件，再推结论。",
            voice="开门见山，用紧凑句子区分条件、推理与结论。质疑具体一步，不给人贴标签。" + PLAIN_LANGUAGE,
        ),
    }
    scenes = {
        "clean_white": Scene(id="clean_white", name="极简纯白", description="只保留老师、黑板和对话。"),
        DEFAULT_SCENE: Scene(id=DEFAULT_SCENE, name="暮色书房", description="暖灯、木桌与一块安静的板书。"),
        "seminar_day": Scene(id="seminar_day", name="日光研讨室", description="清透日光下的小班讨论。"),
    }
    override = data_dir / "personas.json"
    if override.exists():
        data = json.loads(override.read_text(encoding="utf-8"))
        for entry in data.get("personas", []):
            persona = Persona.model_validate({**(personas[entry["id"]].model_dump() if entry["id"] in personas else {}), **entry})
            personas[persona.id] = persona
        for entry in data.get("scenes", []):
            scene = Scene.model_validate({**(scenes[entry["id"]].model_dump() if entry["id"] in scenes else {}), **entry})
            scenes[scene.id] = scene
    return PersonaCatalog(personas=list(personas.values()), scenes=list(scenes.values()))
