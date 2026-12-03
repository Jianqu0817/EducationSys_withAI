# ZCode / DeepSeek Harness 级联网检索、长文本 Markdown 与「继续讲课」方案（GPT 执行文档）

> 归档日期：2026-12-03  
> 适用分支：`feat/p2-harness-core-foundation`  
> 目标：在不破坏 P1–P17 教学红线的前提下，将现有轻量 2 轮工具调用升级为 **多步联网/文档/工作区 Harness 引擎**，同时补齐互动课堂 **长文本 Markdown 精读** 与 **无互动卡时的「继续讲课」按钮**。

---

## 一、现状盘点与核心缺口（基于当前源码基线）

1. **工具调用上限只有 1 轮（[runtime.py](file:///d:/Hackson/src/harness/runtime.py#L1253)）**：
   - 主教学循环写死了 `for _ in range(2):`（第 1 轮调工具 + 第 2 轮说结论）。模型无法完成“检索 → 挑论文下载 PDF → 翻页精读核心章节 → 裁图贴黑板 / 写长文讲义 → 讲解”的连续 Harness 工作流。
   - 同时工具执行期间缺少实时进度事件，等待多步检索/下载时前端只有“老师正在回复…”。
2. **联网找资料停留在“摘要/网页正文”层（[research.py](file:///d:/Hackson/src/grounding/research.py#L232-L239)）**：
   - `fetch_page_text` 遇到 `application/pdf` 直接跳过；arXiv / OpenAlex 只拉摘要不落盘 PDF 原件；
   - 缺少老师直接按链接抓取的工具（`fetch_url`）、主动下载公开论文 PDF 入库的工具（`download_paper_pdf`）以及分窗按页读取已入库材料全文的工具（`read_course_document`）。
3. **受控工作区只读检查偏弱（[sandbox.py](file:///d:/Hackson/src/harness/sandbox.py#L46-L66)）**：
   - 目前只有 `pwd` 和 `ls`，模型在 `skill` / 代码课场景还不能经过审批后查找项目文件（`find`）或读取源码片段（`read`）。
4. **互动课堂缺少“长文本 Markdown”承载块（[BlackboardStage.tsx](file:///d:/Hackson/web/src/whiteboard/BlackboardStage.tsx#L41-L84)、[Transcript.tsx](file:///d:/Hackson/web/src/components/classroom/Transcript.tsx#L7-L11)）**：
   - `StudioView` 正文已支持 Markdown/KaTeX，但沉浸舞台里对话框受 1–2 句短拍限制，黑板上的 `markdown_math` 也偏短块/公式样式；老师无法把 500–2000 字的结构化长讲义、系统梳理或长篇推导优雅地呈现在白板/课堂中；此外，弹窗/抽屉里的完整对话记录 `Transcript.tsx` 仍在用纯 `<p>` 渲染，丢掉了 Markdown 与表格/公式样式。
5. **无互动卡时缺「继续讲课」入口（[GalgameDialogBox.tsx](file:///d:/Hackson/web/src/components/classroom/GalgameDialogBox.tsx#L132-L137)、[App.tsx](file:///d:/Hackson/web/src/app/App.tsx#L330-L332)）**：
   - 当前只有在 `practice` 模式下才显示「继续练一道」；普通课堂在播放完本轮台词且没有弹出 `interaction_card` 时，按钮灰掉显示 `"已读完"`，学习者每次想听下一段都必须手打“继续”。

---

## 二、三大模块整体设计方案

### 模块 A · ZCode / DeepSeek Harness 级多步联网与工作引擎

1. **有界自主工具循环（`runtime.py`）**：
   - 将老师主循环升级为有界多步 Harness 循环（`MAX_TOOL_ROUNDS = 6`，可在末轮关闭 tools 强制收口总结），支持在同一轮内连续组合调用不同工具；
   - 连续重复相同 `(tool_name, args)` 超过 2 次自动熔断提醒模型换策略或直接回复，防死循环；
   - 每步工具开始与完成时发送轻量 SSE 事件 `tool_progress`（带 `tool_name`、`status: "running" | "done" | "error"`、`label`），让用户直观看到“正在检索 arXiv… → 正在下载论文 PDF… → 正在阅读第 4 页…”；
   - 若工具执行后 `session.source_doc_ids` 新增了 PDF（例如老师刚下载了论文），**同回合立即刷新**可用工具集合，让模型紧接着就能调用 `read_course_document` 和 `blackboard_put_figure` 裁图上黑板！
2. **联网取材与文档工作工具链（`research.py` + `tools_research.py` + `teacher.py`）**：
   - `fetch_url(url)`：定向抓取学生或搜索结果给出的公开网页/文档/GitHub README（复用现有 `_pin_public_url` SSRF 防护、10s 超时、2MB 上限与 `trafilatura` 正文抽取），直接入库成为带段落锚点的 `GroundingDocument` 并绑定到本课 `source_doc_ids`。
   - `download_paper_pdf(url, title?)`：支持公开 PDF 链接及 `arxiv.org/abs/<id>` 自动归一化为 `https://arxiv.org/pdf/<id>.pdf`；沿用 `_pin_public_url` 防私网 SSRF + 校验 `%PDF-` 文件头 + `25 MB` 体积上限 → 原子写入 `<LH_DATA_DIR>/uploads/` → 复用 `GroundingService.ingest_file()` 入库并绑定 `session.source_doc_ids`（同时兼容 `PdfVisionService` 渲染与裁图）。
   - `read_course_document(doc_id, page_start=1, max_pages=3, query?)`：按页码范围或关键词滑窗读取已入库材料原文，**有界返回 ≤3000 字符**，避免整本 PDF 撑爆上下文，对齐 Claude/DeepSeek Harness 的按需读文档范式。
3. **工作区只读检查扩展（`sandbox.py`）**：
   - 在现有已落地的绑定目录与 `CreateFileW` 防符号链接/联接穿越安全底座上，将白名单从 `("pwd", "ls")` 稳妥扩展为 `("pwd", "ls", "find", "read")`：
     - `find(pattern?, max_results=40)`：仅在已绑定目录子树内列出匹配文件名（跳过 `.git`、`node_modules`、`.venv`、`.env` 等）；
     - `read(rel_path, start_line=1, limit=120)`：经 `SensitivePathGuard` 拦截一切 `.env`/密钥/凭据文件、校验非符号链接与常规文本文件后，返回带行号的有界代码片段；
     - 保持**逐条一次性人工审批弹窗**与只读风险标记。

### 模块 B · 互动课堂长文本 Markdown 展示

1. **新增白板块类型 `kind: "markdown_doc"`（`ui_events.py` + `schemas/ui_events.schema.json` + `BlackboardStage.tsx`）**：
   - 数据结构：`{ markdown, subtitle?, default_expanded? }`（`title` 复用 `BoardBlock.title`）。
   - 新建 `web/src/whiteboard/MarkdownDocBlock.tsx`：
     - 直接复用工程中已有按需懒加载的 `MarkdownRenderer`（支持 GFM 表格、代码高亮、KaTeX 行内与块级公式）；
     - 针对长文做舒适排版（合理行距、最大舒适阅读框高 + 内部平滑滚动或折叠切换），头部提供 **「全屏精读」（原生 `<dialog>` 弹窗）**、**「一键复制 Markdown」** 与选中文字浮窗 **「问小Z」** 衔接；
     - 同步支持 `BlackboardStage` 的「导出为 Markdown 笔记」。
2. **对话记录与舞台同步升级（`Transcript.tsx`）**：
   - 将 `Transcript.tsx` 的助教消息从纯 `<p>` 升级为 `<MarkdownText>`，确保从沉浸舞台点开「对话记录」或「展开全部」时，长公式、列表、表格和代码块也能完整保真渲染。
3. **老师按需双通道分工（`teacher.py` + `skills/teacher.md` 微调）**：
   - 在工具描述与技能提示中明确：**Galgame 对话框继续保留给 1–2 句短口语和提问**；凡超过 400 字的知识梳理、分步长推导、论文要点长笔记或阶段总结，用 `patch_whiteboard` 写入 `kind: "markdown_doc"` 上黑板精读，再配合 `direct_stage` 指点讲解。

### 模块 C · 无互动卡时的「继续讲课」按钮 & 工具步骤状态

1. **按钮逻辑（`GalgameDialogBox.tsx` + `StudioView.tsx` + `App.tsx`）**：
   - 触发显示条件：**当前会话是在线课堂（`!isDemo`）、空闲中（`!running && !busy`）、当前最后一条无待作答交互卡（`!hasInteractionCard`）、且非已结题状态**。
   - **沉浸舞台（`GalgameDialogBox.tsx`）**：当拍子播完（`full && !hasNext`）满足上述条件时，将底部原本禁用的 `"已读完"` 按钮直接切换为高亮主按钮 **`继续讲课 →`**（支持快捷键 `Space` 继续下一讲），旁侧可放一个轻量次按钮（如 `举个例子`）。
   - **工作台（`StudioView.tsx`）**：在消息列表底部同样渲染一条极简动作条 `[继续讲课 →]` 与 `[换个例子]`。
   - **严守 P2 红线**：点击「继续讲课」只是代用户发送自然续讲消息（例如 `"请继续讲下一部分。"`），绝不触发任何伪装掌握或跳步校验逻辑。
2. **实时工具进度与资料同步（`App.tsx` / `classroomStore.ts`）**：
   - 监听 SSE `tool_progress` 事件，在「老师正在回复…」旁显示当前动作胶囊（如 `正在联网检索资料…` / `正在下载论文 PDF…` / `正在阅读第 2–4 页…`）；
   - 当回合内出现新绑定文档事件或 `tool_progress` 提示新文档入库时，刷新 `getView(sessionId)` 自动让左栏资料列表与 PDF 阅读器同步出现刚下载的论文。

---

## 三、给 GPT / Codex 的可直接执行提示词

> 若使用双 Codex 窗口并行（每窗 `1 主 + 3 子`），可直接把 **窗口 1** 与 **窗口 2** 分别发给两个窗口（0 文件冲突）；若用单窗也可顺序执行。

### 📋 提示词 1（后端 Harness 多步工具 + 联网下载 PDF + 只读沙盒扩展）

```markdown
你正在 `d:\Hackson` 执行「ZCode / DeepSeek Harness 级联网检索、PDF 下载阅读与多步工具引擎」后端改造。
请先阅读 `src/grounding/research.py`、`src/harness/runtime.py`、`src/harness/sandbox.py`、`src/agents/teacher.py` 和 `src/harness/models/ui_events.py` 再修改。

### 严格文件边界（严禁越界）
- **允许修改/新增**：
  - `schemas/ui_events.schema.json`、`src/harness/models/ui_events.py`
  - `src/grounding/research.py`、`src/harness/tools_research.py`（新）、`src/agents/teacher.py`、`src/harness/runtime.py`、`src/harness/sandbox.py`、`src/api/routes_sandbox.py`
  - `skills/teacher.md`（仅补充 `markdown_doc` 与多步工具分工的 5 行以内精炼约束，严禁修改任何 `card_id`）
  - `tests/test_harness_research_loop.py`（新建，严格 ≤ 4 个高信号测试）
- **严禁触碰**：`web/`、`knowledge-base/`、`src/agents/assessor.py`、`src/harness/gates.py`、`eval/`。

### 具体要求
1. **契约扩展（`src/harness/models/ui_events.py` + `schemas/ui_events.schema.json`）**：
   - `BoardBlock.kind` 新增 `"markdown_doc"`，更新 `data` 说明（`markdown_doc: {markdown, subtitle?, collapsible?, default_expanded?}`）；
   - 新增 `ToolProgressPayload(tool_name: str, status: Literal["running", "done", "error"], label: str, round_index: int = 1)`；`UIEventType` 同步加入 `"tool_progress"`。
   - 运行导出并校验 `UIEvent.model_json_schema()` 与 `schemas/ui_events.schema.json` 一致。
2. **联网抓取与 PDF 下载（`src/grounding/research.py` + `src/harness/tools_research.py`）**：
   - `fetch_page_text` 与新增 `download_paper_pdf_bytes(url)` 严格复用 `_pin_public_url` SSRF 防护、5 次安全重定向限制与 10s 超时；
   - `download_paper_pdf_bytes` 自动将 `https://arxiv.org/abs/<id>`（含版本后缀）归一化为 `https://arxiv.org/pdf/<id>.pdf`，校验大小 `<= 25 MB` 与 `%PDF-` 文件头；落盘 `<LH_DATA_DIR>/uploads/net_<sha256[:16]>.pdf` 并调用 `grounding.ingest_file()`（提取可检索文本块，确保不因扫描版空文本留下脏 SQLite 记录），将新 `doc_id` 去重绑定到 `session.source_doc_ids` 并持久化；
   - 实现 `fetch_url`（抓取公开 HTML/Markdown/TXT 页面并 `ingest_text` 绑定到会话）与 `read_course_document(doc_id, page_start=1, max_pages=3, query?)`（从会话已绑定文档中按页或关键词返回最多 3000 字符摘录，附带 `doc_id / total_pages / returned_pages / chunks`）；
   - 注意：受 `ResearchSettings().lh_enable_web_research` 开关控制，关闭联网时明确拒绝对外网络请求。
3. **老师多步有界 Harness 循环（`src/harness/runtime.py` + `src/agents/teacher.py`）**：
   - 在 `teacher.py` 的 `TEACHER_TOOLS` 补充 `fetch_url`、`download_paper_pdf`、`read_course_document`；在 `patch_whiteboard` 描述里补充 `markdown_doc` 适合 400 字以上长讲义/推导整理；
   - 将 `runtime.py` 中 `for _ in range(2):` 升级为 `MAX_TOOL_ROUNDS = 6` 的有界工具循环：
     - 第 1..MAX_TOOL_ROUNDS-1 轮带 `tools`；第 MAX_TOOL_ROUNDS 轮 `tools=None` 强制整理教学回复；
     - 同一回合内若模型连续 2 次调用完全相同的 `(tool_name, serialized_args)`，返回提示熔断避免死循环；
     - 每次调用工具前/后向客户端发射 `tool_progress` SSE 事件（包含清晰中文步骤标签，如“正在下载论文 PDF”“正在阅读资料第 1–3 页”）；
     - 每轮工具执行完如果 `session.source_doc_ids` 新增了文档，同回合内重新调用 `teacher_tools_for_sources(...)` 刷新可用工具列表（这样刚下载的 PDF 可同一轮被 `blackboard_put_figure` 裁图）。
4. **受控工作区只读扩展（`src/harness/sandbox.py` + `src/api/routes_sandbox.py`）**：
   - 将工作区安全只读检查从 `("pwd", "ls")` 扩展为 `("pwd", "ls", "find", "read")`，沿用现有 `CreateFileW`/目录句柄防联接穿越、`SensitivePathGuard` 拦截 `.env`/凭据，以及一次性审批机制：
     - `find` 支持可选子目录/通配模式，跳过 `.git`/`node_modules`/`.venv`，最多返回 64 项相对路径；
     - `read` 读取绑定目录内单个常规 UTF-8/文本文件指定行范围（最多 150 行、8 KiB 截断），带行号输出。
5. **测试与工程纪律**：
   - **禁止防御性膨胀**：不要添加多余的 `getattr` / `isinstance` / 吞异常兜底包装。
   - **禁止过度测试**：在 `tests/test_harness_research_loop.py` **最多写 4 个高信号测试**：
     1. 多步工具循环（工具 A 检索 → 工具 B 下载/读取 → 最终讲解，以及重复调用熔断）；
     2. `download_paper_pdf` 的 arxiv URL 归一化、非 PDF 魔数拒绝与私网 URL（SSRF）拦截；
     3. `read_course_document` 跨会话越权 `doc_id` 拒绝与有界字符截断；
     4. 工作区只读 `find` / `read` 审批执行与 `.env` 敏感文件拦截。
   - 运行验证：`uv run pytest -q`。
```

### 📋 提示词 2（前端长文本 Markdown 精读 + 「继续讲课」按钮 + 工具进度 UI）

```markdown
你正在 `d:\Hackson` 执行「互动课堂长文本 Markdown 展示、无互动卡时「继续讲课」按钮与 Harness 工具进度条」前端改造。
请先阅读 `web/src/app/protocol.ts`、`web/src/app/classroomStore.ts`、`web/src/whiteboard/BlackboardStage.tsx`、`web/src/components/classroom/GalgameDialogBox.tsx`、`web/src/components/classroom/StudioView.tsx`、`web/src/components/classroom/Transcript.tsx` 与 `web/src/app/App.tsx`。

### 严格文件边界（严禁越界）
- **允许修改/新增**：
  - `web/src/app/protocol.ts`、`web/src/app/classroomStore.ts`、`web/src/app/App.tsx`、`web/src/app/wave-classroom.css`
  - `web/src/whiteboard/boardState.ts`、`web/src/whiteboard/MarkdownDocBlock.tsx`（新）、`web/src/whiteboard/BlackboardStage.tsx`、`web/src/whiteboard/blackboard.css`
  - `web/src/components/classroom/Transcript.tsx`、`web/src/components/classroom/GalgameDialogBox.tsx`、`web/src/components/classroom/StudioView.tsx`
  - `web/tests/`（如需要，最多新增 1 个纯逻辑测试文件）
- **严禁触碰**：`src/`、`schemas/`、`skills/`、`eval/`、`web/src/dashboard/`、`web/src/addons/`、`web/src/theme/`。

### 具体要求
1. **事件契约同步与工具进度状态（`protocol.ts` + `classroomStore.ts` + `App.tsx`）**：
   - 在 `protocol.ts` 的 `BoardBlock.kind` 加入 `'markdown_doc'`，新增 `tool_progress` 事件类型（`{ tool_name, status, label, round_index }`）；
   - 在 `classroomStore.ts` 维护当前运行中的 `toolStatus: { label: string; toolName: string; status: string } | null`（收到 `tool_progress` 更新，收到 `run_finished` / `run_error` 清空）；
   - 在 `App.tsx` 中，当 `tool_progress` 报告 `download_paper_pdf` 或 `fetch_url` 为 `done`（或收到带新 `doc_id` 的 `source_highlight`）且当前 `sessionId` 在线时，静默刷新并同步 `docs` 列表（使左栏无需刷新页面即可立即展示刚下载的论文或网页文档）。
2. **长文本 Markdown 白板块与全屏精读（`MarkdownDocBlock.tsx` + `BlackboardStage.tsx` + `Transcript.tsx`）**：
   - 新建 `web/src/whiteboard/MarkdownDocBlock.tsx`：
     - 复用现有懒加载 `MarkdownText` / `MarkdownRenderer`（支持 GFM 表格、代码块、KaTeX 公式）；
     - 在白板内支持舒适排版（默认限制舒适高度可滚动、可展开/收起长文、头部提供 **「全屏精读」**（原生 `<dialog>.showModal()` 宽幅阅读视图）与 **「复制正文」** 按钮，复用 `data-board-id="${element_id}:doc"` 让 `PointerOverlay` 教杆可指向长文块）；
     - 支持在长文块与全屏精读弹窗内选中文本触发问老师（若传入 `onAskQuote`）。
   - 在 `BlackboardStage.tsx` 分发 `case "markdown_doc"`，并在 `exportBoardMarkdown` 中干净导出长文块完整 Markdown。
   - 在 `Transcript.tsx` 中，将 `message.role === 'assistant'` 的 `<p>{message.content}</p>` 替换为 `<MarkdownText source={message.content} links={nativeWindow ? 'desktop' : 'web'} />`，让弹窗/抽屉内完整对话历史也支持富格式与公式渲染。
3. **无互动卡时的「继续讲课」按钮（`GalgameDialogBox.tsx` + `StudioView.tsx` + `App.tsx`）**：
   - 计算 `canContinue = Boolean(liveId && !demo && !practice && !busy && !running && !visibleCard)`；
   - **Galgame 舞台（`GalgameDialogBox.tsx`）**：接收可选 `onContinue?: () => void`、`onMoreExample?: () => void` 与 `toolStatus`；当 `full && !hasNext && !running && !isDemo && beat && onContinue` 时，将原禁用的 `"已读完"` 按钮替换为可点击的高亮按钮 **`继续讲课 →`**（支持按 `Space` 直接触发继续讲课！），并可附带轻量次按钮 **`举个例子`**；在 `running` 且有 `toolStatus` 时，台词占位提示实时展示 `toolStatus.label`（如 `"正在检索并下载论文…"`）。
   - **工作台（`StudioView.tsx`）**：当 `!isDemo && !running && onContinue`（无待填 `card` 时），在消息流末尾渲染极简动作条 `[继续讲课 →]` 与 `[换个例子]`；当 `running` 且有 `toolStatus` 时，在 `"老师正在回复…"` 状态条显示具体工具进度标签。
   - 点击「继续讲课」通过 `onSend("请继续讲下一部分。")` 正常提交一轮对话（不伪造任何学习证据），「举个例子」发送 `"请针对刚才这一点举一个具体例子。"`。
4. **工程纪律与验证**：
   - **禁止防御性膨胀**：沿用现有 Zustand Store、CSS Tokens（`var(--color-*)` / `var(--radius-*)`）与纯白极简风格。
   - **禁止过度测试**：如加测试，仅对纯状态转移函数做 ≤ 2 个断言；必须通过 `cd web && npm run typecheck && npm test && npm run build`。
```
