# 工作区变更文件清单

快照：2026-12-02（上海，UI-1／UI-2 交付归档） · 分支 `feat/p2-harness-core-foundation` · 对照提交 `bd7662b`。

**共 154 个文件**：3 个已跟踪文件有修改，151 个新增（尚未跟踪）。
覆盖 `git status --porcelain=v1 --untracked-files=all` 列出的全部路径，含本次补写的文档与日志；同一文件历次修改合并为一行。文件为“新增”仅表示不在对照提交中，不判断作者或制作日期。

行为变化和本地打包产物见[项目变更日志](../../CHANGELOG.md)；逐项回归结果见 [pytest 记录](pytest.txt)，UI 与原生客户端见[交付记录](ui-workbench.md)及[验证日志](ui-verification.txt)。
本页只列工程交付物。未更改的 V1.1 基线资产、被忽略的本地数据、已安装依赖和构建输出不计入文件数。

## 仓库入口与配置（4）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`.env.example`](../../../.env.example) | 修改 | 后端模型槽位、数据目录、并发与联网资料的配置模板。 |
| [`.gitignore`](../../../.gitignore) | 修改 | 排除本地课堂数据、SQLite 辅助文件、依赖及编译缓存。 |
| [`README.md`](../../../README.md) | 修改 | 保留 V1.1 基线资料入口，新增当前课堂、后端和变更记录导航。 |
| [`pyproject.toml`](../../../pyproject.toml) | 新增 | 声明 Python 3.12、后端与桌面依赖、开发依赖和 learnharness 命令入口。 |

## 使用文档与归档（8）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`docs/CHANGELOG.md`](../../CHANGELOG.md) | 新增 | 按功能记录本轮开发、验收结果与桌面包状态。 |
| [`docs/HARNESS_GUIDE.md`](../../HARNESS_GUIDE.md) | 新增 | 后端运行、数据、接口、练习与离线评测手册。 |
| [`docs/persona_zhipu_xiaoz.md`](../../persona_zhipu_xiaoz.md) | 新增 | 智谱娘（小Z）设定、课堂措辞示例、立绘与教杆演出参考。 |
| [`docs/records/2026-12-02/files.md`](files.md) | 新增 | 当前工作区相对于基线的逐文件索引。 |
| [`docs/records/2026-12-02/pytest.txt`](pytest.txt) | 新增 | 本次 Python 全量回归的测试项、状态与汇总。 |
| [`docs/records/2026-12-02/ui-workbench.md`](ui-workbench.md) | 新增 | UI 两单的功能变更、代码入口、EXE 与接续说明。 |
| [`docs/records/2026-12-02/ui-verification.txt`](ui-verification.txt) | 新增 | 最终前端构建、核心测试、浏览器联调与原生窗口检查记录。 |
| [`web/README.md`](../../../web/README.md) | 新增 | Web、Windows 桌面、离线回放、真实 API 与打包说明。 |

## 模型、契约与 Schema（12）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`schemas/assessment_report.schema.json`](../../../schemas/assessment_report.schema.json) | 新增 | 独立评估报告的导出契约。 |
| [`schemas/learner_state.schema.json`](../../../schemas/learner_state.schema.json) | 新增 | 学习者状态和证据的导出契约。 |
| [`schemas/lesson_blueprint.schema.json`](../../../schemas/lesson_blueprint.schema.json) | 新增 | 课节蓝图和学习契约的导出契约。 |
| [`schemas/ui_events.schema.json`](../../../schemas/ui_events.schema.json) | 新增 | 课堂事件及各类载荷的导出契约。 |
| [`src/harness/models/__init__.py`](../../../src/harness/models/__init__.py) | 新增 | Python 包入口：src.harness.models。 |
| [`src/harness/models/assessment_report.py`](../../../src/harness/models/assessment_report.py) | 新增 | 评估报告、八维评分、否决条件、证据建议与单点指令。 |
| [`src/harness/models/course_intake.py`](../../../src/harness/models/course_intake.py) | 新增 | 持久化课前访谈草稿、对话和已确认条件。 |
| [`src/harness/models/export_schemas.py`](../../../src/harness/models/export_schemas.py) | 新增 | 从 Pydantic 导出四份 JSON Schema。 |
| [`src/harness/models/learner_state.py`](../../../src/harness/models/learner_state.py) | 新增 | L1–L4 数据模型、练习偏好与复习字段。 |
| [`src/harness/models/lesson_blueprint.py`](../../../src/harness/models/lesson_blueprint.py) | 新增 | 学习契约、课程计划、里程碑、课节蓝图与调整说明。 |
| [`src/harness/models/session.py`](../../../src/harness/models/session.py) | 新增 | 会话、消息、费用、作业状态与服务端私有练习记录。 |
| [`src/harness/models/ui_events.py`](../../../src/harness/models/ui_events.py) | 新增 | AG-UI 消息、可见性、板书块与舞台指令契约。 |

## 教学角色与提示词（13）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`skills/assessor.md`](../../../skills/assessor.md) | 新增 | LICC、SOLO、ICAP、MRBench 和指令验收标尺。 |
| [`skills/designer.md`](../../../skills/designer.md) | 新增 | 教研员的蓝图设计与材料使用规则。 |
| [`skills/memory_consolidator.md`](../../../skills/memory_consolidator.md) | 新增 | 记忆提炼及新增、合并、替代操作规范。 |
| [`skills/practitioner.md`](../../../skills/practitioner.md) | 新增 | 单轴变式、独立作答、修订和评分纪律。 |
| [`skills/teacher.md`](../../../skills/teacher.md) | 新增 | 教师的讲解、按需装卡、证据门控与黑板演出规则。 |
| [`src/agents/__init__.py`](../../../src/agents/__init__.py) | 新增 | Python 包入口：src.agents。 |
| [`src/agents/_prompts.py`](../../../src/agents/_prompts.py) | 新增 | 按优先级加载本地提示词覆写与内置技能。 |
| [`src/agents/assessor.py`](../../../src/agents/assessor.py) | 新增 | 隔离评估调用、报告校验、一次修复与明确失败。 |
| [`src/agents/designer.py`](../../../src/agents/designer.py) | 新增 | 选择课表模式、编译当前蓝图和下一课调整，插入到期热身。 |
| [`src/agents/intake.py`](../../../src/agents/intake.py) | 新增 | 访谈目标、起点、材料和是否需要联网取材。 |
| [`src/agents/memory_consolidator.py`](../../../src/agents/memory_consolidator.py) | 新增 | 把有证据的课堂内容提炼为画像摘要、命题及 L4 操作。 |
| [`src/agents/practitioner.py`](../../../src/agents/practitioner.py) | 新增 | 控制变式出题、只评语指导、修订后结题和作业生成。 |
| [`src/agents/teacher.py`](../../../src/agents/teacher.py) | 新增 | 教师技能加载与可用课堂工具声明。 |

## 后端运行时、资料与宿主（31）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`src/__init__.py`](../../../src/__init__.py) | 新增 | Python 包入口：src。 |
| [`src/api/__init__.py`](../../../src/api/__init__.py) | 新增 | Python 包入口：src.api。 |
| [`src/api/app.py`](../../../src/api/app.py) | 新增 | FastAPI 会话、SSE、学习记忆、资料、作业、设置及静态资源入口。 |
| [`src/api/mock_scenario.py`](../../../src/api/mock_scenario.py) | 新增 | 可通过 SSE 回放的论文示范课剧本。 |
| [`src/grounding/__init__.py`](../../../src/grounding/__init__.py) | 新增 | Python 包入口：src.grounding。 |
| [`src/grounding/document_store.py`](../../../src/grounding/document_store.py) | 新增 | 本地和检索资料入库、段落锚点与摘录。 |
| [`src/grounding/research.py`](../../../src/grounding/research.py) | 新增 | 生成检索词、学术和网页检索、来源筛选、提取与入库。 |
| [`src/harness/__init__.py`](../../../src/harness/__init__.py) | 新增 | Python 包入口：src.harness。 |
| [`src/harness/cli.py`](../../../src/harness/cli.py) | 新增 | 命令行授课、练习、评估、续课、服务与桌面入口。 |
| [`src/harness/course_workspace.py`](../../../src/harness/course_workspace.py) | 新增 | 传统工作台的草稿、访谈、确认备课与课堂操作。 |
| [`src/harness/desktop.py`](../../../src/harness/desktop.py) | 新增 | 传统 Tk 课程选择、访谈与课堂窗口。 |
| [`src/harness/gates.py`](../../../src/harness/gates.py) | 新增 | 证据门控、禁用措辞观察、练习非作答判断和 P17 隔离输入。 |
| [`src/harness/kb_loader.py`](../../../src/harness/kb_loader.py) | 新增 | 从只读知识库按角色、情境和环节筛选教学卡片。 |
| [`src/harness/output_filter.py`](../../../src/harness/output_filter.py) | 新增 | 按流分隔思考和正文，清理面向学习者的内部标识。 |
| [`src/harness/personas.py`](../../../src/harness/personas.py) | 新增 | 默认教师与场景目录、本地覆写及角色语气。 |
| [`src/harness/projection.py`](../../../src/harness/projection.py) | 新增 | 模型与学习者双投影、主题记忆召回和上下文压缩。 |
| [`src/harness/providers/__init__.py`](../../../src/harness/providers/__init__.py) | 新增 | Python 包入口：src.harness.providers。 |
| [`src/harness/providers/anthropic_provider.py`](../../../src/harness/providers/anthropic_provider.py) | 新增 | Anthropic 兼容协议的流、思考与工具适配。 |
| [`src/harness/providers/base.py`](../../../src/harness/providers/base.py) | 新增 | 模型消息、文本及思考增量、工具调用和用量接口。 |
| [`src/harness/providers/fake_provider.py`](../../../src/harness/providers/fake_provider.py) | 新增 | 用于零费用结构回归的确定性模型响应。 |
| [`src/harness/providers/openai_compat.py`](../../../src/harness/providers/openai_compat.py) | 新增 | OpenAI 兼容协议的流、思考与工具适配。 |
| [`src/harness/providers/registry.py`](../../../src/harness/providers/registry.py) | 新增 | 选择模型槽位、加载配置并按用量估算费用。 |
| [`src/harness/runtime.py`](../../../src/harness/runtime.py) | 新增 | 编排课堂回合、后台作业、课节衔接、工具和练习。 |
| [`src/harness/state_machine.py`](../../../src/harness/state_machine.py) | 新增 | 执行环节切换、提示阶梯、迁移保护和连续失败切卡。 |
| [`src/harness/storage/__init__.py`](../../../src/harness/storage/__init__.py) | 新增 | Python 包入口：src.harness.storage。 |
| [`src/harness/storage/jsonl_store.py`](../../../src/harness/storage/jsonl_store.py) | 新增 | 会话元数据、消息、事件、侧聊与压缩记录的本地日志。 |
| [`src/harness/storage/sqlite_store.py`](../../../src/harness/storage/sqlite_store.py) | 新增 | WAL 存储；记忆、计划、指令、题目、排程、报告、费用和任务状态。 |
| [`src/harness/svg_sanitizer.py`](../../../src/harness/svg_sanitizer.py) | 新增 | 把模型 SVG 限制为静态图元和文档内引用，保留指点标识。 |
| [`src/harness/webview_desktop.py`](../../../src/harness/webview_desktop.py) | 新增 | 为 React 桌面窗口启动本机 API，并管理其生命周期。 |
| [`tools/build_glm_flash.py`](../../../tools/build_glm_flash.py) | 新增 | 在独立暂存目录构建 Windows 单文件包。 |
| [`tools/glm_flash_launcher.py`](../../../tools/glm_flash_launcher.py) | 新增 | Windows 试用入口，选择 WebView、传统 Tk 或 CLI。 |

## 评测与可复核结果（5）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`eval/reports/golden_latest.json`](../../../eval/reports/golden_latest.json) | 新增 | Golden20 离线逐样本报告与汇总。 |
| [`eval/reports/sim_latest.json`](../../../eval/reports/sim_latest.json) | 新增 | 小Z三人设两课离线轨迹与指标。 |
| [`eval/run_golden_eval.py`](../../../eval/run_golden_eval.py) | 新增 | 盲评 Golden20，输出分级、误杀、八维一致率和伪有效专项。 |
| [`eval/run_sim_loop.py`](../../../eval/run_sim_loop.py) | 新增 | 执行 6＋4 轮两节课闭环，汇总教学信号与用量。 |
| [`eval/sim_student.py`](../../../eval/sim_student.py) | 新增 | 敷衍型、卡壳型、进阶型模拟学习者及其发言来源。 |

## 测试（17）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`tests/test_api_and_grounding.py`](../../../tests/test_api_and_grounding.py) | 新增 | API、附加资料、路径保护及示范流。 |
| [`tests/test_assessor_upgrade.py`](../../../tests/test_assessor_upgrade.py) | 新增 | 八维契约、非法报告重试上限与隔离修复。 |
| [`tests/test_course_workspace.py`](../../../tests/test_course_workspace.py) | 新增 | 课程选择、访谈、确认准备与历史恢复。 |
| [`tests/test_cross_lesson_and_sm2.py`](../../../tests/test_cross_lesson_and_sm2.py) | 新增 | 计划与偏好、SM-2、指令闭环、续课 API。 |
| [`tests/test_intake_agent.py`](../../../tests/test_intake_agent.py) | 新增 | 真实目标证据、材料输入与访谈到备课的交接。 |
| [`tests/test_kb_loader.py`](../../../tests/test_kb_loader.py) | 新增 | 索引读取、筛卡及运行时装卡边界。 |
| [`tests/test_memory_and_recovery.py`](../../../tests/test_memory_and_recovery.py) | 新增 | 异常中断作业恢复、热覆写与计费、记忆合并与主题召回。 |
| [`tests/test_output_visibility.py`](../../../tests/test_output_visibility.py) | 新增 | 跨块分流、用户与诊断视图及原文保留。 |
| [`tests/test_practice_and_sim.py`](../../../tests/test_practice_and_sim.py) | 新增 | 防泄题、修订与结题、作业偏好、三人设模拟闭环。 |
| [`tests/test_runtime_and_projection.py`](../../../tests/test_runtime_and_projection.py) | 新增 | 回合生命周期、并发锁、侧边追问、双投影与环节门控。 |
| [`tests/test_schemas_and_gates.py`](../../../tests/test_schemas_and_gates.py) | 新增 | 导出契约、证据门控、评估隔离和禁用措辞检查。 |
| [`tests/test_stage_and_board.py`](../../../tests/test_stage_and_board.py) | 新增 | SVG 清洗、舞台与板书落盘、角色隔离与示范流。 |
| [`tests/test_storage_and_memory.py`](../../../tests/test_storage_and_memory.py) | 新增 | JSONL 回放及 SQLite 分层记忆。 |
| [`tests/test_web_research.py`](../../../tests/test_web_research.py) | 新增 | 资料去重、拒绝内网、备课与课中挂载资料。 |
| [`tests/test_webview_host.py`](../../../tests/test_webview_host.py) | 新增 | 静态应用、本地角色覆写、设置保存与密钥不回传。 |
| [`web/tests/beat-player.test.mjs`](../../../web/tests/beat-player.test.mjs) | 新增 | 节拍编排、显式事件同步与自然断句。 |
| [`web/tests/pointer-overlay.test.mjs`](../../../web/tests/pointer-overlay.test.mjs) | 新增 | 教杆目标解析、可见区域裁切和指向轨迹。 |

## Web 工程与课堂界面（41）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`web/.env.example`](../../../web/.env.example) | 新增 | Web 回放模式及开发服务器 API 代理的配置示例。 |
| [`web/index.html`](../../../web/index.html) | 新增 | Vite 页面入口。 |
| [`web/package-lock.json`](../../../web/package-lock.json) | 新增 | npm 依赖版本锁定。 |
| [`web/package.json`](../../../web/package.json) | 新增 | 前端依赖和开发、构建、测试命令。 |
| [`web/public/book.svg`](../../../web/public/book.svg) | 新增 | 课堂应用书本图标。 |
| [`web/src/app/App.tsx`](../../../web/src/app/App.tsx) | 新增 | 连接课程、布局、角色、侧栏与设置的应用壳。 |
| [`web/src/app/SourceReader.tsx`](../../../web/src/app/SourceReader.tsx) | 新增 | 课程原文、文档摘录和来源链接。 |
| [`web/src/app/classroom.css`](../../../web/src/app/classroom.css) | 新增 | 课堂壳、表单和跨屏布局样式。 |
| [`web/src/app/classroomStore.ts`](../../../web/src/app/classroomStore.ts) | 新增 | Zustand 管理回合、节拍、对话与板书状态。 |
| [`web/src/app/connection.ts`](../../../web/src/app/connection.ts) | 新增 | 公开 API 请求、SSE 解析与会话读取。 |
| [`web/src/app/dialog.tsx`](../../../web/src/app/dialog.tsx) | 新增 | 课堂模态窗口与抽屉容器。 |
| [`web/src/app/main.tsx`](../../../web/src/app/main.tsx) | 新增 | React 应用挂载入口。 |
| [`web/src/app/paperLesson.json`](../../../web/src/app/paperLesson.json) | 新增 | 与后端示范剧本配套的离线课堂事件。 |
| [`web/src/app/protocol.ts`](../../../web/src/app/protocol.ts) | 新增 | 课堂协议类型与离线可选角色、场景。 |
| [`web/src/components/classroom/BeatPlayer.ts`](../../../web/src/components/classroom/BeatPlayer.ts) | 新增 | 组合流式文本和事件，按拍推进。 |
| [`web/src/components/classroom/ClassSetup.tsx`](../../../web/src/components/classroom/ClassSetup.tsx) | 新增 | 课程选择、主题以及角色和场景选择。 |
| [`web/src/components/classroom/GalgameDialogBox.tsx`](../../../web/src/components/classroom/GalgameDialogBox.tsx) | 新增 | 打字台词、单拍推进和自动连播。 |
| [`web/src/components/classroom/GalgameStageView.tsx`](../../../web/src/components/classroom/GalgameStageView.tsx) | 新增 | 沉浸式课堂舞台布局。 |
| [`web/src/components/classroom/RightDrawer.tsx`](../../../web/src/components/classroom/RightDrawer.tsx) | 新增 | 课堂资料、记录、评估等侧栏交互。 |
| [`web/src/components/classroom/StudioView.tsx`](../../../web/src/components/classroom/StudioView.tsx) | 新增 | 工作台布局、输入区和互动卡。 |
| [`web/src/components/classroom/Transcript.tsx`](../../../web/src/components/classroom/Transcript.tsx) | 新增 | 学习者可见的多轮对话记录。 |
| [`web/src/dashboard/MemoryCenter.tsx`](../../../web/src/dashboard/MemoryCenter.tsx) | 新增 | 分层展示学习记忆与学习者可操作的偏好条目。 |
| [`web/src/dashboard/SettingsDialog.tsx`](../../../web/src/dashboard/SettingsDialog.tsx) | 新增 | 课堂外观、角色、模型等设置界面。 |
| [`web/src/dashboard/dashboard.css`](../../../web/src/dashboard/dashboard.css) | 新增 | 记忆和设置等面板样式。 |
| [`web/src/dashboard/memory.ts`](../../../web/src/dashboard/memory.ts) | 新增 | 学习者记忆的界面类型与数据请求。 |
| [`web/src/review/ReviewQueue.tsx`](../../../web/src/review/ReviewQueue.tsx) | 新增 | 读取和展示到期复习项。 |
| [`web/src/theme/AvatarRenderer.tsx`](../../../web/src/theme/AvatarRenderer.tsx) | 新增 | 按角色包、姿势和表情选择立绘或头像。 |
| [`web/src/theme/PointerOverlay.tsx`](../../../web/src/theme/PointerOverlay.tsx) | 新增 | 教杆与粉笔标记叠层，跟随黑板目标。 |
| [`web/src/theme/avatar.css`](../../../web/src/theme/avatar.css) | 新增 | 立绘、姿态与头像裁切样式。 |
| [`web/src/theme/galgame-dialog.css`](../../../web/src/theme/galgame-dialog.css) | 新增 | 沉浸式对话框样式。 |
| [`web/src/theme/galgame.css`](../../../web/src/theme/galgame.css) | 新增 | 沉浸舞台的布局与视觉样式。 |
| [`web/src/theme/pointer.css`](../../../web/src/theme/pointer.css) | 新增 | 教杆、光点、圈注和下划线动效。 |
| [`web/src/theme/pointerGeometry.ts`](../../../web/src/theme/pointerGeometry.ts) | 新增 | 板书目标定位、裁切与缓动几何计算。 |
| [`web/src/theme/tokens.css`](../../../web/src/theme/tokens.css) | 新增 | 课堂设计的色彩、字体与间距变量。 |
| [`web/src/whiteboard/BlackboardStage.tsx`](../../../web/src/whiteboard/BlackboardStage.tsx) | 新增 | 分页黑板、块渲染分派及导出入口。 |
| [`web/src/whiteboard/blackboard.css`](../../../web/src/whiteboard/blackboard.css) | 新增 | 黑板、分页和块级展示样式。 |
| [`web/src/whiteboard/boardDiagrams.tsx`](../../../web/src/whiteboard/boardDiagrams.tsx) | 新增 | 声明式图表和概念图渲染。 |
| [`web/src/whiteboard/boardMarkup.tsx`](../../../web/src/whiteboard/boardMarkup.tsx) | 新增 | 富文本公式、Mermaid、SVG 等板书呈现。 |
| [`web/src/whiteboard/boardState.ts`](../../../web/src/whiteboard/boardState.ts) | 新增 | 板书页、内容块及概念图状态更新。 |
| [`web/tsconfig.json`](../../../web/tsconfig.json) | 新增 | TypeScript 编译与类型检查配置。 |
| [`web/vite.config.ts`](../../../web/vite.config.ts) | 新增 | Vite、React、Tailwind 与本机 API 代理。 |

## 角色、场景与画面证据（23）

| 文件 | 状态 | 用途 |
|---|---|---|
| [`web/evidence/stage.webp`](../../../web/evidence/stage.webp) | 新增 | 小Z沉浸舞台的阶段验收截图。 |
| [`web/evidence/studio.webp`](../../../web/evidence/studio.webp) | 新增 | 小Z专注工作台的阶段验收截图。 |
| [`web/evidence/ui1-drawer.png`](../../../web/evidence/ui1-drawer.png) | 新增 | UI-1 资料抽屉与独立追问实测截图。 |
| [`web/evidence/ui1-stage.png`](../../../web/evidence/ui1-stage.png) | 新增 | UI-1 小Z纯白舞台、SVG 板书和教杆实测截图。 |
| [`web/evidence/ui1-workbench.png`](../../../web/evidence/ui1-workbench.png) | 新增 | UI-1 工作台、真实 FastAPI 假模型回合及互动卡截图。 |
| [`web/public/assets/personas/mentor_warm/character.json`](../../../web/public/assets/personas/mentor_warm/character.json) | 新增 | 暖予老师：角色包清单、表情与头像映射。 |
| [`web/public/assets/personas/mentor_warm/encouraging.webp`](../../../web/public/assets/personas/mentor_warm/encouraging.webp) | 新增 | 暖予老师：鼓励立绘。 |
| [`web/public/assets/personas/mentor_warm/neutral.webp`](../../../web/public/assets/personas/mentor_warm/neutral.webp) | 新增 | 暖予老师：待机立绘。 |
| [`web/public/assets/personas/mentor_warm/portrait.webp`](../../../web/public/assets/personas/mentor_warm/portrait.webp) | 新增 | 暖予老师：工作台头像。 |
| [`web/public/assets/personas/professor_logic/character.json`](../../../web/public/assets/personas/professor_logic/character.json) | 新增 | 林序教授：角色包清单、表情与头像映射。 |
| [`web/public/assets/personas/professor_logic/focused.webp`](../../../web/public/assets/personas/professor_logic/focused.webp) | 新增 | 林序教授：专注立绘。 |
| [`web/public/assets/personas/professor_logic/neutral.webp`](../../../web/public/assets/personas/professor_logic/neutral.webp) | 新增 | 林序教授：待机立绘。 |
| [`web/public/assets/personas/professor_logic/portrait.webp`](../../../web/public/assets/personas/professor_logic/portrait.webp) | 新增 | 林序教授：工作台头像。 |
| [`web/public/assets/personas/zhipu_xiaoz/character.json`](../../../web/public/assets/personas/zhipu_xiaoz/character.json) | 新增 | 小Z：角色包清单、表情与头像映射。 |
| [`web/public/assets/personas/zhipu_xiaoz/portrait.webp`](../../../web/public/assets/personas/zhipu_xiaoz/portrait.webp) | 新增 | 小Z：工作台头像。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/curious.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/curious.webp) | 新增 | 小Z：追问立绘。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/empathetic.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/empathetic.webp) | 新增 | 小Z：安抚立绘。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/encouraging.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/encouraging.webp) | 新增 | 小Z：鼓励立绘。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/explaining.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/explaining.webp) | 新增 | 小Z：讲解立绘。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/neutral.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/neutral.webp) | 新增 | 小Z：待机立绘。 |
| [`web/public/assets/personas/zhipu_xiaoz/sprites/point_board.webp`](../../../web/public/assets/personas/zhipu_xiaoz/sprites/point_board.webp) | 新增 | 小Z：指板立绘。 |
| [`web/public/assets/scenes/seminar_day.webp`](../../../web/public/assets/scenes/seminar_day.webp) | 新增 | 日光研讨室背景插画。 |
| [`web/public/assets/scenes/study_warm.webp`](../../../web/public/assets/scenes/study_warm.webp) | 新增 | 暮色书房背景插画。 |
