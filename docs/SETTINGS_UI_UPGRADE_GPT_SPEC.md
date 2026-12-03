# 设置界面（个性化设置 + API 配置）强化方案与 GPT 执行文档

> 归档日期：2026-12-03  
> 适用范围：`EducationSys_withAI` 设置弹窗与本机配置读写链路  
> 目的：既梳理当前可做且应做的改进清单与轻量方案，也可将第 3 节完整提示词直接交给 GPT / Codex 落地。

---

## 一、现状盘点（已核对当前代码基线）

当前设置界面位于 [SettingsDialog.tsx](file:///d:/Hackson/web/src/dashboard/SettingsDialog.tsx)，配合 [dashboard.css](file:///d:/Hackson/web/src/dashboard/dashboard.css)、[app.py](file:///d:/Hackson/src/api/app.py)、[routes_audio.py](file:///d:/Hackson/src/api/routes_audio.py) 和 [registry.py](file:///d:/Hackson/src/harness/providers/registry.py) 工作，已具备：
- 3 个顶部 Tab：`外观与课堂`（浅/深色、90%–130% 字体缩放、默认老师/背景）、`模型连接`（4 个模型槽位、OpenAI 兼容地址、Anthropic 输出上限、OpenAI/Anthropic Key）、`语音与音效`（逐拍朗读、音量、静音、音效、白噪音、MiniMax 节点/Key/GroupId/模型/按角色音色映射与试听）。
- 后端安全基线：`/api/settings` 与 `/api/audio` 均受 `_local_settings_request` 环回保护；API Key 走 `SecretStr` 且读取接口仅返回 `has_*` 布尔值；模型配置落盘 `.env`，外观与声音偏好落盘 `<LH_DATA_DIR>/settings.json`。

### 当前明显短板（直接影响内测首印象与排障效率）
1. **API 配置无厂商引导与连通性自检**：新手面对“OpenAI 兼容地址 + 4 个模型槽位 + 2 个 Key”无从下手，填错 Key 或 URL 后无法现场验证，只能开课才报错。
2. **密钥管理不完整**：密码框只能覆盖，不能切换明文核对错字，也无法显式清空已保存 Key。
3. **个性化设置与学习者画像割裂**：设置弹窗只能改主题/字号/默认老师，而学习者称呼、背景、默认目标深度、引导模式、练题偏好和教学节奏（`PATCH /api/learners/{id}/memory/profile`）藏在记忆中心里，新建用户无法一站配齐。
4. **信息层级偏表单化、缺少课堂行为微调**：缺少视图默认布局（沉浸课堂 vs 工作台）、文字节奏、MiniMax 推荐音色快捷填、麦克风能力自检以及一键清空 TTS 缓存/复制数据目录路径等实用内测能力。

---

## 二、可做且应做的增强清单与方案简述

| 优先级 | 分区 | 能力项 | 简要技术方案 |
| :--- | :--- | :--- | :--- |
| **P0** | 整体骨架 | **双栏纯白设置中心** | 将顶部 3 Tab 改为 ZCode × LearnHarness 极简 **左导航 + 右内容 + 固定底栏**（5 项：`外观与舞台`、`学习偏好`、`模型与 API`、`语音与音效`、`数据与诊断`），窄屏自动折叠为横向胶囊；底栏显示「未保存修改项数」与「恢复默认偏好」。 |
| **P0** | 模型与 API | **一键厂商预设** | 前端内置预设表：智谱（OpenAI 兼容 / Anthropic 兼容）、DeepSeek、OpenAI、Anthropic、本地 Ollama、自定义。点击预设一键填入 `llm_base_url` 与默认模型名，再按需微调。 |
| **P0** | 模型与 API | **「测试连接」轻探针** | 后端新增 `POST /api/settings/test-llm`（严格 `_local_settings_request` 环回守卫），接收可选草稿 `base_url / model / api_key / provider_type`（未传 Key 时回落已保存 Key），发 `max_tokens=8` 最小探针返回 `{ ok, latency_ms, model, message }`，**严禁在异常或返回值中回显任何 Key**。 |
| **P0** | 模型与 API | **Key 显隐、一键清除与高级槽位折叠** | 3 个 Key 输入框统一带「显示/隐藏」切换按钮与「清除已存密钥」按钮；后端 `SettingsPatch` 新增 `clear_llm_api_key / clear_anthropic_api_key / clear_minimax_api_key`（同步清空内存与 `.env`）。默认折叠「强模型 / 经济模型 / 视觉模型 / Anthropic max_tokens」高级槽位。 |
| **P0** | 外观与舞台 | **可视化角色/场景卡片 + 实时预览** | 教师角色与课堂背景由 `<select>` 升级为带缩略图、一句话描述与音色标签的可视化卡片；顶部放一张极简「实时样式预览条」（即时预览浅/深色与字体缩放）。新增课堂偏好 `default_view_mode`（`stage`/`studio`）、`typewriter_speed`（`normal`/`fast`/`off`）、`auto_advance_speed`（`slow`/`normal`/`fast`）存入 `PresentationSettings`。 |
| **P1** | 学习偏好 | **打通 Learner Profile 画像设置** | 在设置内直连已有 `GET /api/learners/{id}/memory` 与 `PATCH /api/learners/{id}/memory/profile`，支持一站配置称呼 `display_name`、学科背景 `background`、默认深度 `target_depth`、默认引导模式 `preferred_control_mode`、练题偏好 `practice_preference`、节奏 `pace_preference`。 |
| **P1** | 语音与音效 | **TTS 缓存管理 + 麦克风状态 + 推荐音色** | 后端在 `routes_audio.py` 新增 `GET /api/audio/cache-stats`（文件数与占用 MB）和 `DELETE /api/audio/cache`；前端增加常见音色快捷芯片、语音识别可用性检测提示，以及一键清理本地音频缓存按钮。 |
| **P1** | 数据与诊断 | **内测诊断面板** | 复用 `/api/health` 展示当前 `data_dir`、知识库卡数、模拟/实机模式与前端构建环境，并提供「复制数据目录路径」按钮，方便内测朋友打包回传日志。 |

---

## 三、给 GPT / Codex 的可直接执行提示词

```markdown
你正在 `d:\Hackson` 执行「设置界面（个性化设置 + API 配置）全面升级」。
请严格依据现有代码实现：先读相关文件确认真实符号与样式变量，再动手修改。

### 一、允许修改的文件边界（严禁越界）
- 后端：
  - `src/api/app.py`（扩展 `PresentationSettings` / `SettingsPatch`、`PATCH /api/settings` 支持清 Key 与新偏好，新增 `POST /api/settings/test-llm`）
  - `src/api/routes_audio.py`（新增 `GET /api/audio/cache-stats` 与 `DELETE /api/audio/cache`）
  - `tests/test_settings_and_audio_admin.py`（新，仅核心路由测试）
- 前端：
  - `web/src/dashboard/SettingsDialog.tsx`
  - `web/src/dashboard/dashboard.css`
  - `web/src/app/connection.ts`
  - `web/src/app/App.tsx`（仅透传新偏好、初始标签与 learnerId，不改课堂核心流转）
  - `web/src/components/classroom/GalgameDialogBox.tsx`（仅按 `typewriter_speed` 与 `auto_advance_speed` 读取节奏，保持现有默认兼容）
- 严禁修改：`knowledge-base/`、`schemas/`、`skills/`、`eval/`、`src/harness/gates.py`、`src/harness/runtime.py`。

### 二、后端改造要求
1. **`PresentationSettings` 与 `SettingsPatch`（`src/api/app.py`）**：
   - `PresentationSettings` 新增字段（均带向后兼容默认值）：
     - `default_view_mode: Literal["stage", "studio"] = "stage"`
     - `typewriter_speed: Literal["normal", "fast", "off"] = "normal"`
     - `auto_advance_speed: Literal["slow", "normal", "fast"] = "normal"`
   - `SettingsPatch` 同步支持上述字段，并新增：
     - `clear_llm_api_key: bool = False`
     - `clear_anthropic_api_key: bool = False`
     - `clear_minimax_api_key: bool = False`
   - 在 `PATCH /api/settings` 中：若 `clear_*_api_key` 为 `True`，将 `rt.settings.<key>` 置为 `SecretStr("")`，并在 `.env` 中将该变量写为空字符串 `""`（使用原子写 `NamedTemporaryFile` 更新 `preferences_file`，替代固定 `.tmp` 文件名）。
   - 修复既有细节：`GET /api/settings` 中的 `minimax_base_url` 同步做安全展示校验；允许校验 `minimax_tts_model` 非空（空白时明确提示 422）。
2. **新增 `POST /api/settings/test-llm`（`src/api/app.py`）**：
   - 必须调用 `_local_settings_request(request)` 进行本机环回权限保护。
   - 请求体允许传草稿配置（均可选，未传或留空则回落当前已保存配置）：
     `provider_kind: Literal["openai_compat", "anthropic"]`, `base_url`, `model`, `api_key: SecretStr | None`, `max_tokens: int = 8`（`ge=1, le=64`）。
   - 安全约束：**在 `base_url` 校验时沿用 `_public_base_url`；所有校验错误、上游错误、超时（10s）都必须捕获并剥离异常链，严禁在响应体、detail 或日志中回显任何 `api_key`**。
   - 使用 `OpenAICompatProvider` 或 `AnthropicProvider` 发送极轻探针（`ProviderMessage(role="user", content="Reply with OK.")`），返回 `{ ok: bool, latency_ms: int, model: str, message: str }`。
3. **音频缓存管理（`src/api/routes_audio.py`）**：
   - `GET /api/audio/cache-stats`：统计 `data_dir / "tts_cache"` 下 `.mp3` 文件数与总字节数。
   - `DELETE /api/audio/cache`：安全删除 `tts_cache/*.mp3` 并返回 `{ deleted_files, freed_bytes }`。

### 三、前端改造要求（延续 ZCode × LearnHarness 纯白极简桌面规范）
1. **双栏设置中心骨架（`SettingsDialog.tsx` + `dashboard.css`）**：
   - 桌面宽度扩容至约 `780px`（响应式适配窄屏自动切顶部横向导航），左侧固定窄导航栏（`外观与舞台`、`学习偏好`、`模型与 API`、`语音与音效`、`数据与诊断`），右侧独立滚动内容区，底部固定操作栏显示「未保存修改数 / 重置外观默认 / 取消 / 保存设置」。
2. **模型与 API 分区**：
   - 顶部增加「快速厂商预设」胶囊栏：
     - `智谱 GLM（OpenAI 兼容）`：`https://open.bigmodel.cn/api/paas/v4`，`glm-4.5-flash` / `glm-4.5`
     - `智谱 Coding（Anthropic 兼容）`：`https://open.bigmodel.cn/api/anthropic`
     - `DeepSeek`：`https://api.deepseek.com/v1`，`deepseek-chat`
     - `OpenAI`：`https://api.openai.com/v1`，`gpt-4o-mini`
     - `Anthropic`：留空兼容地址，`claude-haiku-4-5`
     - `本地 Ollama`：`http://127.0.0.1:11434/v1`，`qwen2.5:14b`
     - `自定义`
   - 主区仅突出「服务地址 + 主模型 + API Key（带明文切换眼睛按钮 + 清除已存密钥按钮）+ 一键「测试连接」按钮（展示延迟 ms 与成功/失败状态）」。
   - 使用原生 `<details>` 折叠「高级：多槽位模型路由（强模型 / 经济模型 / 视觉模型 / Anthropic 输出上限）」。
3. **外观与舞台分区**：
   - 顶部提供一块紧凑「实时效果预览卡」（跟随浅/深色和 `font_scale` 实时变化）。
   - 教师角色（读取立绘缩略图 + `description`）与课堂背景改为 2 列可视化选择卡片。
   - 新增「默认进入模式（沉浸课堂 / 工作台）」、「逐字打字速度（标准 / 快速 / 关闭）」、「自动推进等待（慢 / 标准 / 快）」设置，并在 `App.tsx` 与 `GalgameDialogBox.tsx` 生效。
4. **学习偏好分区**：
   - 挂载时拉取 `/api/learners/{learnerId}/memory` 的 `profile`，支持编辑 `display_name`、`background`、`target_depth`、`preferred_control_mode`、`practice_preference`、`pace_preference`，保存时并行提交 `PATCH /api/learners/{learnerId}/memory/profile`。
5. **语音与音效 + 数据与诊断分区**：
   - 语音区补齐常用音色快速填入（点击填入但保留可编辑）、语音输入（Web Speech API）环境检测徽标、修复「试听」按钮使用当前 `draft` 静音/音量判断、增加「本地语音缓存统计与一键清空」。
   - 数据与诊断区只读展示 `GET /api/health`（`data_dir`、`kb_cards_indexed`、`fake_provider`）与一键复制路径按钮。

### 四、工程纪律与验收
- **禁止防御性膨胀**：不要添加多余的 `getattr` / `isinstance` / 吞异常兜底包装，信任 Pydantic 与 TypeScript 类型。
- **禁止过度测试**：新增 `tests/test_settings_and_audio_admin.py` **最多 3 个高信号测试**（`test-llm` 环回校验+无密钥回显、`clear_*_api_key` 清除生效、TTS 缓存统计与清理），测试代码量严格克制。
- **验证命令**：
  - `uv run pytest -q`
  - `cd web && npm run typecheck && npm test && npm run build`
```
