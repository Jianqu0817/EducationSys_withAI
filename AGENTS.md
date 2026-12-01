# AGENTS.md — EducationSys_withAI 多人多 Agent 协作指令

> **致所有接入本仓库的 AI Coding Agent**：在开始任何开发、修改或提交前，请先阅读本文件与根目录下的 [COLLABORATION.md](./COLLABORATION.md)。

---

## 1. 项目一句话定位与现状

- **目标**：面向 18–30 岁成人的、全自动闭环、纯 Prompt 驱动的 1对1 自适应交互教学系统（覆盖学科考试、技能实操、论文深读、通识探索四大场景）。
- **核心架构**：`教研员 AI（规划）` + `老师 AI（备课/作业/执教）` + `独立评估器 AI（课后无偏见评课）` + `Learning Harness（状态机与证据门控引擎）` + `沉浸式前端交互工作台`。
- **已有资产（V1.1 已完工，切勿重复造轮子）**：
  - `knowledge-base/`：250 张机检通过的教学法原子卡片，含总索引 `MANIFEST.yaml`、术语表 `GLOSSARY.md`、17 条冲突裁决铁律 `CONFLICT_PRIORITY.md`。
  - `eval-sets/golden_tutor_dialogues.jsonl`：20 段带专家与 MRBench 8 维标注的黄金评测对话集。
  - `tools/`：知识库解析、校验（`validate_kb.py`）与索引重建（`rebuild_manifest.py`）脚本。
  - 顶层设计文档：`AI教学设计系统_项目交接文档.md`、`专家共创_Skill编写指南与大纲.md`。

---

## 2. 团队 5 人（2:3）模块边界与目录所有权

团队采用 **「2 底座 : 3 前端/HCI/附加功能」** 分工。**每个 Agent 必须先向所属人类确认自己负责哪个分块，严禁越界修改他人独占目录**：

| 分块 | 角色 | 独占目录（仅本块可写） | 核心职责 |
| :--- | :--- | :--- | :--- |
| **块 1** | AI 教法与 Skill 编排 | `skills/`、`src/agents/`、`eval/` | 教研员/老师/评估器三套 Skill、AI 结构化交互动作输出、Golden 集校准 |
| **块 2** | Harness 引擎与后端 API | `schemas/`、`src/harness/`、`src/api/`、`src/grounding/` | 4 份核心契约 Schema、状态机与证据门控、按需装卡、SSE + UI Event Stream API |
| **块 3** | 核心课堂工作台与微交互 | `web/src/app/`、`web/src/workspace/`、`web/src/components/classroom/` | 建课立约向导、左文右对话双栏溯源联动、课堂微交互（进度条/提示阶梯/防敷衍弹窗） |
| **块 4** | 交互白板与多模态 | `web/src/whiteboard/`、`web/src/multimodal/`、`web/src/theme/` | AI 边讲边画白板与概念图共建、语音/截图圈画提问、课堂情绪微动效 |
| **块 5** | 附加功能与产品交付 | `web/src/dashboard/`、`web/src/addons/`、`web/src/review/`、`docs/` | 课后学情与证据看板、知识星图/间隔复习闪卡/手账导出、互动微练场、工程治理 |

> **共享目录修改规则**：
> - `schemas/`：由 **块 2** 维护，任何字段增删改必须走独立 PR 并获受影响上下游确认。
> - `web/src/components/ui/`：公共 UI 组件，修改前须在群内同步并走 PR，避免破坏他人页面。
> - `knowledge-base/`：全队只读基线资产；确需增改卡片时，**必须**通过 `tools/validate_kb.py`（0 FAIL）并运行 `tools/rebuild_manifest.py` 后走 PR 合入。

---

## 3. 契约先行与前后端解耦规范

1. **4 份核心协议 Schema（位于 `schemas/`）**：
   - `learner_state.schema.json`：分层学习者模型（画像 + `unseen/tentative/mastered` 知识状态与误区 + 情景记忆）
   - `lesson_blueprint.schema.json`：课程蓝图状态机（`control_mode` + 环节目标 + 预绑定卡片 ID + 退出条件 + `override_reason`）
   - `assessment_report.schema.json`：独立评估器报告（含 `evidence_quote` / `evidence_type` 证据门控 + SOLO/ICAP 双维 + 摩擦点）
   - `ui_events.schema.json`：**前端结构化渲染事件流协议**（AI 不仅流式吐文本，还通过事件驱动前端交互）：
     - `stage_change`：推进课堂状态机进度条
     - `source_highlight`：左侧原文/PDF 高亮并滚动定位
     - `whiteboard_patch`：白板新增/修改/高亮概念节点与连线
     - `interaction_card`：弹出学习契约卡、防敷衍小测、提示阶梯或作业卡
     - `evidence_logged`：知识点获得真实表现证据，触发状态更新提示
2. **前端 Mock 并行开发**：前端 3 个分块（块 3/4/5）在后端就绪前统一基于 `MOCK_MODE=true` 消费标准示范课事件流 JSON，严禁等待后端接口完成后再开工。

---

## 4. 不可违背的业务与工程红线

1. **严守教学底线（`knowledge-base/CONFLICT_PRIORITY.md` P1–P17）**：
   - **P2 证据门控**：学生自称“懂了”最高只能标 `tentative`，无真实表现证据（`evidence_quote`）**代码层强制禁止写入 `mastered`**。
   - **P3 信源分层**：Tier 1（用户原始材料）> Tier 2（本库知识）> Tier 3（公网搜索）。
   - **P9 宏/微适配不越权**：老师 AI 课中不私自改课程大纲；教研员不预设逐字话术。
   - **P17 评估隔离红线**：独立评估器 AI 必须开启全新干净上下文，**严禁复用教研规划或课堂对话上下文**。
2. **按需装卡，禁止撑爆上下文**：绝对不要把 250 张卡片全塞进 Prompt；底座仅挂 `CONFLICT_PRIORITY.md` 铁律，课前预过滤索引，课中只挂载当前环节 1–2 张微技能卡 + 突发急救卡热插拔。
3. **以评测行为变化为准**：修改任何 Skill / Prompt 后，必须跑 `eval-sets/golden_tutor_dialogues.jsonl` 或模拟学生回归校验，禁止无数据凭感觉调优。
4. **密钥零入库**：严禁将任何 API Key、GitHub Token 提交到仓库或日志中；一律使用本地 `.env`（仓库仅提交 `.env.example`）。

---

## 5. Git 与 PR 工作流

1. **Windows 克隆必做（防长路径报错）**：
   ```powershell
   git config --global core.longpaths true
   ```
   *(若无需下载 `books/` 下 200MB+ 原始 PDF，可使用 `git clone --filter=blob:none --sparse` 按需检出。)*
2. **分支规范**：
   - 保护 `main`，**禁止直接向 `main` 推送**。
   - 从 `main` 切出功能分支：`feat/p<1-5>-<简述>` 或 `fix/p<1-5>-<简述>`（例如 `feat/p3-dual-pane-workspace`、`feat/p2-ui-event-stream`）。
3. **PR 提交与验收要求**：
   - 一个 PR 只做一件事，严禁混入他人目录改动或临时日志。
   - **后端/AI PR**：必须附带单测输出、Schema 校验结果或 Golden 集评测对比。
   - **前端/交互 PR**：必须附带交互截图或操作录屏/GIF。
   - 至少获得 **1 名上下游对接方** Review 通过后，由人类确认合并。

---

> 完整版 5 人详细职责表、架构流图、功能优先级（P0/P1/P2）与 M0–M3 里程碑请查阅 [COLLABORATION.md](./COLLABORATION.md)。
