# 跨任务长期记忆与用户画像打通方案（含 GPT / Codex 执行文档）

> 归档日期：2026-12-03  
> 现状说明：经核查工作区，[SETTINGS_UI_UPGRADE_GPT_SPEC.md](file:///d:/Hackson/docs/SETTINGS_UI_UPGRADE_GPT_SPEC.md) 中的设置界面升级已落地完成（含 `SettingsDialog.tsx`、`test-llm`、`audio/cache` 及 `tests/test_settings_and_audio_admin.py`），本方案不重复包含设置中心改造，专注打通 **跨任务长期画像（L1–L4 跨学科持久演进）**。

---

## 一、现状盘点与 4 个真实断点

系统目前已有一套按 `learner_id` 持久化在本地 SQLite 的 4 层记忆底座（[learner_state.py](file:///d:/Hackson/src/harness/models/learner_state.py)、[sqlite_store.py](file:///d:/Hackson/src/harness/storage/sqlite_store.py)）和透明编辑 UI（[MemoryCenter.tsx](file:///d:/Hackson/web/src/dashboard/MemoryCenter.tsx)），但在**换学科 / 跨任务切换**时存在 4 个断点：

1. **换学科时，通用长期画像会被关键词过滤丢弃（[projection.py](file:///d:/Hackson/src/harness/projection.py#L49-L111)）**：
   - `format_learner_memory_compact()` 对所有未置顶的 L4 `user_insights` 都按 `topic` 关键词重合度过滤。用户在「Transformer 论文」课里沉淀的 `cognitive_style`、`preference`、`friction_trigger`、`effective_analogy`，在新建「高中物理」或「动态规划」时只要未手动置顶就会直接被过滤掉。
   - 同时，`profile.background`、`profile.style_notes` 完全未注入该函数；`profile.cognitive_style_summary` 被排在候选列表末尾（第 104–105 行），极易被 `1200` 字符预算截断。
2. **后台记忆整合会覆盖旧画像，而非跨任务增量融合（[memory_consolidator.py](file:///d:/Hackson/src/agents/memory_consolidator.py#L66-L90)、[runtime.py](file:///d:/Hackson/src/harness/runtime.py#L436-L461)）**：
   - `MemoryConsolidatorAgent.consolidate()` 只读取单节课最后 12 条对话和 `existing_insights`，看不到当前 L1 `profile`（旧 `cognitive_style_summary`、`background`、`style_notes`）。一旦返回非空 `cognitive_style_summary`，`runtime.py` 第 458 行直接整段覆盖旧画像，且不会增量沉淀用户在闲聊中透露的专业背景或风格细则。
3. **缺少跨任务近期学习履历（`recent_topics`）**：
   - 新任务开课时，访谈员 / 教研员 / 老师不知道用户最近在平台学过哪些主题，错失“用学生已有强项或刚学过的领域打比方”的跨学科私教联动。
4. **跨任务静默触发整合不足（[runtime.py](file:///d:/Hackson/src/harness/runtime.py)）**：
   - 目前仅在手动点「课后评估」或「进入下一课」时提交 `consolidate_memory`。如果学生在一门课学了 4–5 轮直接去建一门新主题课程，旧课暴露的长期偏好与背景就会白白流失。

---

## 二、改造方案（4 项精准增强，零 Schema 破坏）

| 序号 | 改造模块 | 核心设计 |
| :--- | :--- | :--- |
| **1** | **分层记忆召回**（[projection.py](file:///d:/Hackson/src/harness/projection.py) + 调用方） | 把 `format_learner_memory_compact()` 拆成两段预算：<br>① **跨任务常驻画像区（永不因换学科被过滤，优先占用预算前段）**：基本头部（称呼、`preferred_control_mode`、`pace_preference`）、`profile.background`、`profile.cognitive_style_summary`、`profile.style_notes`（前 4 条）、`recent_topics`（最近 ≤4 门已学主题，不含当前课）、以及 `pinned=True` 或 `category in {"cognitive_style", "preference", "friction_trigger", "effective_analogy"}` 的通用 L4 洞察（按 `(pinned, confidence)` 降序取前 5 条）；<br>② **主题相关性区（按 `topic` 关键词匹配）**：L2 概念掌握状态、未解决误区、L3 命题图谱、`interest_topic / goal_context` 类洞察。<br>默认预算 `max_chars` 适当提到 `1500`；继续严格遵守 `include_profile_target_depth=False` 时不向 `IntakeAgent` / `DesignerAgent` 注入旧 `target_depth` 或旧 `learning_goals`（防把上节课目标当成新课意愿）。 |
| **2** | **增量画像演进**（[memory_consolidator.py](file:///d:/Hackson/src/agents/memory_consolidator.py) + [memory_consolidator.md](file:///d:/Hackson/skills/memory_consolidator.md) + [runtime.py](file:///d:/Hackson/src/harness/runtime.py)） | `consolidate()` 接收 `current_profile: LearnerProfile | None = None`，将当前 `background / cognitive_style_summary / style_notes` 一起传给模型。`MemoryConsolidationResult` 新增可选字段 `background_addition: str = ""` 与 `style_notes_add: list[str] = Field(default_factory=list)`。技能提示词明确要求“在已有画像基础上融合更新，没有新证据就留空，严禁凭空覆盖”。`runtime.py` 写回时：`cognitive_style_summary` 非空才更新；`background_addition` 以去重追加方式并入 `background`（不抹掉用户手写内容）；`style_notes_add` 去重追加且上限保留 8 条。 |
| **3** | **跨任务静默触发整合**（[sqlite_store.py](file:///d:/Hackson/src/harness/storage/sqlite_store.py) + [runtime.py](file:///d:/Hackson/src/harness/runtime.py)） | `SQLiteStore` 新增 `list_recent_learner_topics(learner_id, *, exclude_session_id=None, limit=4)` 与 `find_unconsolidated_session(learner_id, *, exclude_session_id=None)`（跳过 `practice` 会话与已有 `queued/running/completed` `consolidate_memory` 任务的会话）。在 `create_session()` 与 `interview_course()` 中，若检测到上一门未整合旧课的可见用户消息数 `>= 3`，异步触发一次 `submit_memory_consolidation(prev_session_id)`（不阻塞当前开课，复用 `_learner_memory_locks` 防并发写冲突）。 |
| **4** | **前端跨任务透明提示**（[MemoryCenter.tsx](file:///d:/Hackson/web/src/dashboard/MemoryCenter.tsx)） | 在 L1 学习画像卡片头部或说明处补一句明确提示（“学习背景、认知风格与沟通偏好会在新建其他学科课程时自动延续，可随时编辑”），无额外结构改动。 |

---

## 三、给 GPT / Codex 的可直接执行提示词

```markdown
你正在 `d:\Hackson` 执行「跨任务长期记忆与用户画像打通」工程改造。
请先阅读相关源码确认真实字段与调用关系，再严格按文件边界实施。

### 一、允许修改的文件边界（严禁越界）
- 后端：
  - `src/harness/projection.py`
  - `src/harness/storage/sqlite_store.py`
  - `src/agents/memory_consolidator.py`
  - `src/agents/designer.py`（仅在调用 `format_learner_memory_compact` 时透传 `recent_topics`）
  - `src/harness/runtime.py`
  - `skills/memory_consolidator.md`（仅补充增量融合输出字段说明）
  - `tests/test_cross_task_memory.py`（新建，严格 ≤ 3 个高信号测试）
- 前端：
  - `web/src/dashboard/MemoryCenter.tsx`（仅加一句 L1 跨课延续说明）
- **严禁修改**：`schemas/`、`src/harness/models/`、`knowledge-base/`、`src/agents/assessor.py`、`src/agents/intake.py`、`src/api/app.py`、`web/src/dashboard/SettingsDialog.tsx`。

### 二、具体改造要求

#### 1. 分层跨任务召回（`src/harness/projection.py`）
- 扩展 `format_learner_memory_compact` 签名（保持原有调用完全向后兼容）：
  ```python
  def format_learner_memory_compact(
      learner: LearnerState,
      *,
      topic: str = "",
      max_chars: int = 1500,
      include_profile_target_depth: bool = True,
      recent_topics: list[str] | None = None,
  ) -> str:
  ```
- 分两段组织记忆并在预算内优先保留**跨任务常驻画像区**：
  1. **常驻画像区（不走 `topic` 关键词过滤）**：
     - 头部行：`Learner: {display_name} ({learner_id}), {target_depth可选}control={preferred_control_mode}, pace={pace_preference}`
     - 若 `profile.background` 非空：`- Background: {profile.background}`
     - 若 `profile.cognitive_style_summary` 非空：`- Cognitive style: {profile.cognitive_style_summary}`
     - 若 `profile.style_notes` 非空：`- Style notes: {"；".join(profile.style_notes[:4])}`
     - 若 `recent_topics` 非空：`- Recent topics: {"、".join(recent_topics[:4])}`
     - 通用型 L4 洞察（`not insight.deleted` 且 (`insight.pinned` 或 `insight.category in {"cognitive_style", "preference", "friction_trigger", "effective_analogy"}`)），按 `(insight.pinned, insight.confidence)` 降序，常驻区最多写入前 5 条：`- L4 [{insight.category}]: {insight.summary}`。
     - **红线**：当 `include_profile_target_depth=False` 时，绝不能注入 `profile.target_depth` 或 `profile.learning_goals`（守住开课独立定目标原则）。
  2. **主题相关区（按原有 `_memory_keywords(topic)` 过滤与匹配度排序）**：
     - 仅在有 `topic` 匹配（或 `topic` 为空）时纳入：L2 `knowledge_states`、未解决 `misconceptions`、L3 `propositions`、以及未在常驻区输出过的其余 L4 洞察（`interest_topic`、`goal_context`）。
- 修改 `build_dynamic_system_prompt(...)` 增加可选参数 `recent_topics: list[str] | None = None`，透传给 `format_learner_memory_compact(...)`。

#### 2. SQLite 跨任务查询辅助（`src/harness/storage/sqlite_store.py`）
- 新增两个简洁查询方法：
  1. `list_recent_learner_topics(self, learner_id: str, *, exclude_session_id: str | None = None, limit: int = 4) -> list[str]`：
     - 按 `updated_at DESC` 查 `sessions` 表（`kind != 'practice'`），排除 `exclude_session_id`，对 `topic.strip()` 去重后返回最多 `limit` 个主题。
  2. `find_unconsolidated_session(self, learner_id: str, *, exclude_session_id: str | None = None) -> str | None`：
     - 查找该学习者最近 1 个 `kind != 'practice'`、非 `exclude_session_id`、且在 `jobs` 表中不存在 `job_type = 'consolidate_memory'` 且 `status IN ('queued', 'running', 'completed')` 记录的 `session_id`。

#### 3. 增量画像融合（`src/agents/memory_consolidator.py` + `skills/memory_consolidator.md`）
- `MemoryConsolidationResult` 新增可选字段（向后兼容旧模型输出）：
  - `background_addition: str = ""`
  - `style_notes_add: list[str] = Field(default_factory=list)`
- `MemoryConsolidatorAgent.consolidate(...)` 新增 `current_profile: LearnerProfile | None = None` 参数：
  - 将已有 `display_name / background / cognitive_style_summary / style_notes` 作为 `Current L1 profile` JSON 上下文传给模型。
- 更新 `skills/memory_consolidator.md`：
  - 指导模型在保留已有 L1 画像的基础上做**跨任务增量融合**（例如合并新旧认知特征为精炼一句 `cognitive_style_summary`；仅当对话中出现学习者明确自述的职业/学历/先备领域时才填 `background_addition`；仅当出现新的稳定交互习惯时才补充 `style_notes_add`；无新证据则留空，禁止覆盖抹掉既有背景或编造信息）。

#### 4. 运行时串联与跨任务静默触发（`src/harness/runtime.py` + `src/agents/designer.py`）
- 在 `runtime.py` 中：
  1. `interview_course`、`create_session`（经 `designer.compile_lesson` 透传）、`build_dynamic_system_prompt` 三处统一传入 `recent_topics = self.sqlite_store.list_recent_learner_topics(learner_id, exclude_session_id=session_id)`。
  2. `_memory_consolidation` 后台任务调用 `self.consolidator.consolidate(...)` 时传入 `current_profile=self.sqlite_store.get_or_create_learner(session.learner_id)`；写回 L1 时：
     - `cognitive_style_summary` 非空时更新；
     - `background_addition` 非空且不已被原 `profile.background` 包含时，使用 `"；".join(...)` 增量拼接（总长控制在合理范围且不覆盖用户原有描述）；
     - `style_notes_add` 与现有 `profile.style_notes` 去重合并，最多保留最新 8 条。
  3. 抽出轻量私有方法 `self._maybe_consolidate_prior_session(learner_id, exclude_session_id=...)`：调用 `find_unconsolidated_session`，读取其 `visibility == "user"` 的历史消息，若 `role == "user"` 的消息数 `>= 3`（且非 mock/测试未禁止），调用 `self.jobs.submit_memory_consolidation(prev_id)` 静默排队；在 `interview_course`（传入 `course_id` 时）和 `create_session`（`session_id` 就绪后）各调用一次。注意仅针对有有效 `session_id` 的旧会话，不得阻塞当前响应。

#### 5. 前端提示（`web/src/dashboard/MemoryCenter.tsx`）
- 在 `ProfileView` 顶部保留原有展示结构，仅新增一行简短静态提示说明（`study-muted` 样式）：`背景、认知风格与沟通偏好会在新建其他学科课程时自动延续，可随时编辑。`

### 三、工程纪律与验收
- **禁止防御性膨胀**：不要添加多余的 `getattr` / `isinstance` / `except Exception: pass` 兜底套壳。
- **禁止过度测试**：新增 `tests/test_cross_task_memory.py` **严格限制为 3 个高信号测试**：
  1. 跨学科召回测试（上一门课的 `background / cognitive_style / preference` 在完全不同 `topic` 的新课下依然出现在 `format_learner_memory_compact` 中，而无关学科 L2/L3 概念被过滤，且 `include_profile_target_depth=False` 不泄露旧目标）；
  2. 增量整合测试（已存在 `background` 和 `style_notes` 时，整合只做增量合并而不覆盖丢失原有背景）；
  3. 跨任务静默触发测试（存在 `>= 3` 轮用户发言且未整合的旧课时，新建其他主题课程会自动为旧课排队 `consolidate_memory`；`< 3` 轮或已整合过的旧课不会重复触发）。
- **验证命令**：
  - `uv run pytest -q`
  - `cd web && npm run typecheck && npm test && npm run build`
```
