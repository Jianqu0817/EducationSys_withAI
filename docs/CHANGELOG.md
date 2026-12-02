# Learning Harness 变更日志

## 2026-12-02 · 从教学法资料库到可运行的一对一课堂

**对照基线：** `feat/p2-harness-core-foundation` 工作区相对 `bd7662b`（V1.1 资料与工程骨架）。以下按功能归并未提交改动；它们不是逐条 Git 提交，也不是同一个 EXE 的发布说明。[逐文件清单](records/2026-12-02/files.md)列出本次快照的修改与新增。

### 用户现在能做什么

| 工作内容 | 交付的行为与边界 | 实现或用法 |
|---|---|---|
| 持久课堂与任务恢复（T1） | 学习者的提问先落盘；会话可恢复，SSE 可按序号续接。启动时重新排队未完成的评估和记忆提炼任务。 | [运行时](../src/harness/runtime.py) · [数据与接口指南](HARNESS_GUIDE.md) |
| 四层记忆与模型配置（T2） | 画像、知识与误区、命题关系、用户偏好分层存储。新偏好可新增、合并或替代；置顶项优先，其他条目的排序权重随时间降低。教师按主题召回记忆。提示词支持本地覆写；用量按模型、输入和输出 token 分项估算，未配置单价的零估算不等于免费。 | [SQLite 存储](../src/harness/storage/sqlite_store.py) · [提示词投影](../src/harness/projection.py) · [模型单价](../src/harness/providers/registry.py) |
| 先访谈，再备课 | `CourseWorkspace` 把草稿和已有课程列在同一处；新课通过多轮对话明确目标、材料与起点，确认后才编译蓝图。此流程在传统桌面工作台可用。当前 React/WebView 与 CLI 的主题建课入口直接创建会话，不能当作已接入访谈。 | [工作台](../src/harness/course_workspace.py) · [访谈](../src/agents/intake.py) |
| 输出隔离与联网资料（A / B） | 学习者看自然台词、题卡和板书；模型返回的思考、工具记录及必要原文留在系统记录。前沿课题经访谈确认可先取材；已开的课也可主动查资料。论文入库的是摘要，网页入库的是正文摘录；两者带来源等级、日期和段落锚点。 | [分流器](../src/harness/output_filter.py) · [联网取材](../src/grounding/research.py) · [课程文档](../src/grounding/document_store.py) |
| 课堂演出与小Z（V1 / V2） | 教师可分页写公式、表格、Mermaid、SVG、图表、概念图及代码，按元素 ID 指点。工作台和沉浸课堂保留同一会话；舞台按节拍演出，工作台直接展示最新内容。小Z有六套教学立绘和工作台头像；角色改变语气与演出，不改变掌握判据。 | [课堂指南](../web/README.md) · [小Z设定](persona_zhipu_xiaoz.md) · [事件契约](../schemas/ui_events.schema.json) |
| 独立评估与 Golden20（P2-1） | 评估器独立读取可见课堂证据，分开评语气、结构与 MRBench 八维，核对上节指令。无效报告只修复一次；仍失败则报错，不写替代报告。20 条黄金对话保留在原数据集，专家标注只用于事后对照。 | [评估技能](../skills/assessor.md) · [校准入口](../eval/run_golden_eval.py) |
| 跨课节与复习（P1-1） | 教研员生成 3–5 节固定课表或单节滚动计划。下一课依据上节评估与误区生成 1–2 条调整说明，到期概念前置为 4 分钟提取热身。同课同时最多一条开放改课指令。复习间隔按 1 → 3 → 7 → 21 天推进，错误或新误区回到 1 天。 | [课程计划](../src/harness/models/lesson_blueprint.py) · [跨课节验收](../tests/test_cross_lesson_and_sm2.py) |
| 强回合练习与模拟学生（P1-2 / P2-2） | 同一时刻只做一道题：先独立作答、得到不揭答案的评语、再修订，结题才显示解法并记证据。后续变式参考已做题目。作业提供首题相同的 15/60 分钟版，或 3 分钟口头复述。三种模拟学生实际经过两节课、评估和记忆链路。 | [练习师](../src/agents/practitioner.py) · [模拟入口](../eval/run_sim_loop.py) |
| 纯白工作台与 Windows 原生窗口（UI-1／UI-2） | 同窗切换工作台与沉浸课堂，侧边追问不暂停演出。记忆中心支持 L4 编辑、置顶和删除；到期复习读取实际队列。WebView2 原生单窗口、设置脱敏、角色资源覆写及单文件打包完成；保留 Tk 回退。 | [UI 交付与维护记录](records/2026-12-02/ui-workbench.md) · [课堂与桌面指南](../web/README.md) |

### 本次可核对的记录

| 对象 | 命令或证据 | 结果 |
|---|---|---|
| Python 全量回归 | `.venv\Scripts\pytest.exe -v tests` · [逐项日志](records/2026-12-02/pytest.txt) | **47/47 通过，28.33 秒。** 使用隔离的临时数据目录。 |
| Web 源码 | 在 `web/` 执行 `npm run typecheck && npm run build && npm test` · [构建与联调日志](records/2026-12-02/ui-verification.txt) | **类型检查、生产构建、2 项纯逻辑测试通过。** 实测 Vite 离线回放、FastAPI 假模型会话、SSE 断线续接及三种 SVG 图表。 |
| Windows 单文件 | [原生窗口验收](records/2026-12-02/ui-verification.txt) · [最终 EXE](../dist/GLM-5.3-Flash-WebView.exe) | **实机单个 WebView2 窗口，布局往返及关窗释放端口通过。** `--legacy-tk` 回退通过。测试使用隔离数据及假模型。 |
| Golden20 | `.venv\Scripts\python.exe eval/run_golden_eval.py --fake --output eval/reports/golden_latest.json` · [逐题报告](../eval/reports/golden_latest.json) | **20/20 份合法报告**；低质检出 0/8，高质误杀 0/7。两组平均结构分均为 3.00，MRBench 均为 12/16；`golden-015` 未命中。真实模型是否达到 ≥85% 检出率尚未验证。 |
| 小Z模拟课堂 | `.venv\Scripts\python.exe eval/run_sim_loop.py --fake --persona all --teacher-persona zhipu_xiaoz --output eval/reports/sim_latest.json` · [分人设报告](../eval/reports/sim_latest.json) | **3 人 ×（6＋4）＝30 轮**；每人 4,640 个模拟 token，总费用 $0。敷衍型触发 5 次换例小测、仍为 tentative；卡壳型首课启用急救卡。P15 违规与尝试写入 mastered 被 P2 拒绝的次数均为 0。 |
| 当前界面与历史画面 | [工作台](../web/evidence/ui1-workbench.png) · [沉浸课堂](../web/evidence/ui1-stage.png) · [资料抽屉](../web/evidence/ui1-drawer.png) | UI-1 实测截图；[V2 原舞台](../web/evidence/stage.webp)和[原专注工作台](../web/evidence/studio.webp)供对照。 |

两个 `latest.json` 会在指定相同输出路径时被覆盖。上表保留本次离线结果；比较真实模型时请另取文件名。

### 打包与本地数据

本地交付包为 `dist/GLM-5.3-Flash-WebView.exe`，使用本批的 `web/dist`；`LearningHarness.exe`、`GLM-5.3-Flash.exe`、`GLM-5.3-Flash-学习工作台.exe` 是未覆盖的历史试用包。构建输出不入 Git，其他工作区用[启动与打包步骤](../web/README.md)重建。

工程回归记录放在本目录，学习者的原始课堂记录则在本地数据目录。逐文件清单不收录真实 `.env`、课程数据库、个人对话、依赖缓存或构建目录；[后端指南](HARNESS_GUIDE.md)给出开发者在本机查阅运行记录的入口。
