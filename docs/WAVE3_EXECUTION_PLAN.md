# Wave 3 执行计划与收尾路线图（P2-B 代码沙盒 + P3 Live2D / 角色工坊）

> 归档日期：2026-12-03  
> 适用分支：`feat/p2-harness-core-foundation`  
> 协同模式：**双 Codex 窗口 × 每窗 `1 主 + 3 子` = 8 Agent 零文件冲突并行**

---

## 一、剩余高优任务排期总览

1. **Wave 3（核心大件收官）**：
   - **Codex 窗口 1 · P2-B 混合代码实操沙盒**：前端 Pyodide (WASM) Web Worker 零风险跑 Python + 后端绑定课程目录受限本地命令（逐条人工审批弹窗），运行/断言结果直连 P2 `EvidenceGate`。
   - **Codex 窗口 2 · P3-A Live2D 引擎 + P3-B AI 角色工坊热加载**：`AvatarRenderer` 支持 `rig_type: "live2d"`（6 表情 + 黑板教杆视线追踪 `focus(nx, ny)` + 对接 `audioEngine.subscribeMouth` 实现 `ParamMouthOpenY` 真口型同步 + 失败静默降级 `sprite`）+ `<LH_DATA_DIR>/personas/` 热加载与 ChatGPT 6 差分 Prompt 捏人弹窗 + `docs/LIVE2D_ASSET_SPEC.md`。
2. **Wave 3 后收尾清单**：
   - **接缝合入（<2 分钟）**：将窗口 2 导出的 `create_personas_router(rt)` 挂入 `src/api/app.py`，在 `App.tsx` 挂载角色工坊弹窗入口。
   - **真模型 3 画像闭环评测（P0-C 尾巴）**：实跑 `uv run python -m eval.run_sim_loop`，产出正式 `eval/reports/sim_real_latest.json`。
   - **朋友实测与数据回收**：按 [USER_TESTING_PLAN.md](file:///d:/Hackson/docs/USER_TESTING_PLAN.md) 启动「4 定向 + N 自由盲测」，回收 `<LH_DATA_DIR>` 与反客套 5 问。
   - **P2-D（按需）**：基于已有 `events.jsonl` 做课后「黑板时间轴复盘剧场」与 Markdown/PDF 学习手账导出。
   - **PR 合并与 Release 规范化**：将 `feat/p2-harness-core-foundation` 合并到 `main`，整理发布产物。

---

## 二、Wave 3 零冲突双窗文件边界

| 窗口 | 主 Agent 统筹范围 | 3 个并行子 Agent 独占域 | 跨窗互斥约定 |
| :--- | :--- | :--- | :--- |
| **Codex 窗口 1**<br>P2-B 混合代码沙盒 | `schemas/ui_events.schema.json`、`src/harness/models/ui_events.py`、`src/api/app.py`（仅挂 `routes_sandbox`）、`src/agents/teacher.py`、`src/harness/runtime.py`、`web/src/whiteboard/BlackboardStage.tsx`、`web/src/whiteboard/boardState.ts` | **子 1-1**：`src/harness/sandbox.py`、`src/api/routes_sandbox.py`、`tests/test_sandbox_evidence.py`<br>**子 1-2**：`web/src/addons/pyodideRunner.ts`<br>**子 1-3**：`web/src/addons/CodeSandboxBlock.tsx`、`web/src/addons/CommandApprovalModal.tsx`、`web/src/addons/sandbox.css` | **不碰** `src/harness/personas.py`、`web/src/theme/`、`web/src/dashboard/`、`PersonaWorkshop*` |
| **Codex 窗口 2**<br>P3-A Live2D + P3-B 角色工坊 | `web/package.json`、`web/src/theme/AvatarRenderer.tsx`、`docs/LIVE2D_ASSET_SPEC.md` | **子 2-1**：`src/grounding/persona_registry.py`、`src/grounding/image_gen.py`、`src/api/routes_personas.py`、`tests/test_persona_registry.py`<br>**子 2-2**：`web/src/theme/Live2DAvatarEngine.tsx`、`web/src/theme/live2dBridge.ts`<br>**子 2-3**：`web/src/addons/PersonaWorkshopModal.tsx`、`web/src/addons/persona-workshop.css` | **不碰** `src/api/app.py`、`web/src/app/App.tsx`、`schemas/`、`web/src/whiteboard/`（导出 `create_personas_router(rt)` 与 `PersonaWorkshopModal` 组件，结束后注明 2 行挂接点） |

---

## 三、可直接复制给【Codex 窗口 1】的执行提示词（`1 主 + 3 子`）

```markdown
你正在 `d:\Hackson` 执行 **Wave 3 · 窗口 1（P2-B 混合技能实操代码沙盒）**，采用 **1 主 Agent + 3 并行子 Agent** 协作。

### 严格文件边界（窗口 2 正在修改 persona / Live2D 目录，严禁越界）
- **允许修改/新增**：`schemas/ui_events.schema.json`、`src/harness/models/ui_events.py`、`src/harness/sandbox.py`（新）、`src/api/routes_sandbox.py`（新）、`src/api/app.py`（仅挂载 `routes_sandbox`）、`src/agents/teacher.py`、`src/harness/runtime.py`、`tests/test_sandbox_evidence.py`（新）、`web/src/addons/pyodideRunner.ts`（新）、`web/src/addons/CodeSandboxBlock.tsx`（新）、`web/src/addons/CommandApprovalModal.tsx`（新）、`web/src/addons/sandbox.css`（新）、`web/src/whiteboard/boardState.ts`、`web/src/whiteboard/BlackboardStage.tsx`
- **严禁触碰**：`knowledge-base/`、`skills/`、`eval/`、`src/harness/personas.py`、`web/src/theme/`、`web/src/dashboard/`、`src/grounding/persona_registry.py`。

### 1+3 子 Agent 分工
1. **子 Agent 1-1（后端沙盒与 P2 证据直连）**：`src/harness/sandbox.py`、`src/api/routes_sandbox.py`、`tests/test_sandbox_evidence.py`
   - 实现受限本地命令沙盒：仅在会话或课程显式绑定合法 `workspace_dir` 时可用；严格校验 `cwd` 必须位于 `workspace_dir` 子树内（`resolve().is_relative_to()` 防路径穿越），拦截高危命令黑名单（`rm -rf` / 越界绝对路径 / shell 注入分隔符），强制 30s 超时。
   - 实现一次性 `approval_token`（内存 TTL + 用后即焚）机制：`POST /api/sessions/{id}/sandbox/request-command` 产出待批请求与 `command_approval_request` UI 事件；`POST /api/sessions/{id}/sandbox/approve-command` 核验 token 与本地请求后执行 `subprocess.run` 并返回截断 `stdout/stderr/returncode`。
   - 实现 `POST /api/sessions/{id}/sandbox-result`：接收 Pyodide 或本地命令测试结果，当断言全部通过或从上次报错成功修复时，写入真实表现证据（遵循 P2 `EvidenceGate` 非自报门控）。
   - `tests/test_sandbox_evidence.py` **严格 ≤ 3 个高信号测试**：路径穿越/未授权 token 拒绝、合法子目录命令执行与用后即焚、代码测试通过写入 P2 证据。
2. **子 Agent 1-2（前端 Pyodide WASM Worker）**：`web/src/addons/pyodideRunner.ts`
   - 懒加载独立 Web Worker 运行 Pyodide（仅首次执行 Python 代码时初始化，绝不拖慢首页启动）；
   - 捕获 `stdout / stderr`、运行断言列表并计算通过率；支持执行超时（如 10s）强杀并重建 Worker。
3. **子 Agent 1-3（前端黑板代码沙盒块 + 本地命令审批弹窗）**：`web/src/addons/CodeSandboxBlock.tsx`、`web/src/addons/CommandApprovalModal.tsx`、`web/src/addons/sandbox.css`
   - `CodeSandboxBlock.tsx`（ZCode 纯白极简风格）：内嵌代码编辑框、任务说明、运行/提交测试按钮、stdout/stderr/断言结果区；提交测试后调用 `/api/sessions/{id}/sandbox-result` 并通知教师。
   - `CommandApprovalModal.tsx`：展示工作目录、完整命令行与只读/写入风险标签，用户点击「批准执行」才调用 `approve-command`。
4. **主 Agent 统筹与装配**：
   - 在 `src/harness/models/ui_events.py` 与 `schemas/ui_events.schema.json` 注册 `code_sandbox` 白板块类型及 `command_approval_request` 事件，验证 `UIEvent.model_json_schema()` 与磁盘 Schema 一致；
   - 在 `teacher.py` / `runtime.py` 暴露 `blackboard_put_sandbox` 与 `request_workspace_command` 工具（仅 `scenario == "skill"` 或显式绑定 `workspace_dir` 时开放）；
   - 在 `app.py` 挂载 `routes_sandbox`，在 `boardState.ts` / `BlackboardStage.tsx` 挂载 `CodeSandboxBlock`，跑 `uv run pytest -q` 与 `cd web && npm run typecheck && npm test && npm run build`。

### 工程纪律红线
- **禁止防御性膨胀**：不要添加多余的 `getattr` / `isinstance` / 吞异常兜底包装。
- **禁止过度测试**：新增测试总数 ≤ 3 个，测试代码量 ≤ 新增业务代码的 40%。
```

---

## 四、可直接复制给【Codex 窗口 2】的执行提示词（`1 主 + 3 子`）

```markdown
你正在 `d:\Hackson` 执行 **Wave 3 · 窗口 2（P3-A Live2D 引擎 + P3-B AI 角色工坊热加载）**，采用 **1 主 Agent + 3 并行子 Agent** 协作。

### 严格文件边界（窗口 1 正在修改沙盒与白板目录，严禁越界）
- **允许修改/新增**：`src/grounding/persona_registry.py`（新）、`src/grounding/image_gen.py`（新）、`src/api/routes_personas.py`（新）、`tests/test_persona_registry.py`（新）、`web/package.json`、`web/src/theme/Live2DAvatarEngine.tsx`（新）、`web/src/theme/live2dBridge.ts`（新）、`web/src/theme/AvatarRenderer.tsx`、`web/src/addons/PersonaWorkshopModal.tsx`（新）、`web/src/addons/persona-workshop.css`（新）、`docs/LIVE2D_ASSET_SPEC.md`（新）
- **严禁触碰**：`src/api/app.py`、`web/src/app/App.tsx`、`schemas/`、`web/src/whiteboard/`、`knowledge-base/`、`skills/`、`eval/`。
- ⚠️ **零冲突约定**：`routes_personas.py` 导出 `create_personas_router(rt) -> APIRouter`，`PersonaWorkshopModal.tsx` 导出独立弹窗组件；不要改动 `app.py` 或 `App.tsx`，完成后在汇报中给出 2 行挂接点。

### 1+3 子 Agent 分工
1. **子 Agent 2-1（后端角色注册表、热加载与预留生图接口）**：`src/grounding/persona_registry.py`、`src/grounding/image_gen.py`、`src/api/routes_personas.py`、`tests/test_persona_registry.py`
   - `persona_registry.py`：同时扫描内置角色资产与 `<LH_DATA_DIR>/personas/` 用户热加载目录，校验 `character.json`（兼容 `sprite`、`layered_2d`、`live2d` 与 `voice` 字段）；支持导入 6 差分图包或 `.zip` Live2D 包（严格防 ZipSlip 路径穿越与后缀白名单 `.json/.moc3/.png/.webp/.exp3.json/.motion3.json/.physics3.json`）。
   - `image_gen.py`：定义极简 `ImageGenProvider` Protocol（`generate_sprites(...)`）与默认 `ManualPromptOnlyProvider`，不接入具体生图厂商实现。
   - `routes_personas.py`：导出 `create_personas_router(rt)`，提供 `GET /api/personas/workshop`（列出详情与 prompt 模板）、`POST /api/personas/workshop/import`（上传导入角色包）、`DELETE /api/personas/workshop/{persona_id}`（仅允许删用户自建角色）。
   - `tests/test_persona_registry.py` **严格 ≤ 3 个高信号测试**：用户目录热加载优先级、ZipSlip 恶意压缩包拦截、删除内置角色保护。
2. **子 Agent 2-2（前端 Live2D 引擎与 4 通道联动）**：`web/src/theme/live2dBridge.ts`、`web/src/theme/Live2DAvatarEngine.tsx`
   - 使用 `pixi.js` + `pixi-live2d-display` 实现懒加载 Live2D 画布（Cubism Core 不可用或 WebGL 初始化失败时立即触发 `onFallback()`）；
   - 四通道联动：① 6 表情映射 `expression_map` 切换 `.exp3.json` 与动作；② 订阅教杆/PointerOverlay 目标坐标，归一化后调用 `model.focus(nx, ny)` 让小Z视线随黑板重点移动；③ 直接订阅现有 `web/src/multimodal/audioEngine.ts` 的 `subscribeMouth` 驱动 `ParamMouthOpenY`（平滑低通，自然口型）；④ 闲置呼吸与自动眨眼。
3. **子 Agent 2-3（AI 角色工坊弹窗 + 小Z Live2D 拆层规范）**：`web/src/addons/PersonaWorkshopModal.tsx`、`web/src/addons/persona-workshop.css`、`docs/LIVE2D_ASSET_SPEC.md`
   - `PersonaWorkshopModal.tsx`：填写角色名称/设定/口癖/禁用词与 MiniMax `voice_id`（可现场调现有 `/api/audio/test` 试听）；提供 **「一键复制 ChatGPT 6 差分生图提示词」** 按钮（自动拼出画风统一、透明底、6 表情清单）；支持拖拽 6 张图或 Live2D `.zip` 包预览并调用导入接口。
   - `docs/LIVE2D_ASSET_SPEC.md`：写出小Z从立绘原画到 Cubism Editor 的完整 PSD 拆层清单（刘海/后发/狐耳呆毛物理/黑框眼镜/左右眼睑高光/9 态口型/领结衬衫/持教杆右臂）、`character.json` `live2d` 字段约定与 6 个 `.exp3.json` 命名标准。
4. **主 Agent 统筹与装配**：
   - 更新 `web/package.json`（添加前端必需依赖并 `npm install` 校验）；
   - 改造 `web/src/theme/AvatarRenderer.tsx`：按 `rig_type === 'live2d'` 分发给 `Live2DAvatarEngine`，失败时自动降级回现有 6 差分静态立绘（课堂绝不白屏）；
   - 运行 `uv run pytest -q` + `cd web && npm run typecheck && npm test && npm run build`。

### 工程纪律红线
- **禁止防御性膨胀**：不加多余 `getattr/isinstance/except Exception: pass` 兜底，不接入未要求的第三方生图 SDK。
- **禁止过度测试**：新增测试总数 ≤ 3 个，测试代码量 ≤ 新增业务代码的 40%。
```
