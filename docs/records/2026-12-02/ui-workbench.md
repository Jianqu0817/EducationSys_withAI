# UI-1 和 UI-2 交付记录

2026-12-02 · LearnHarness Web 工作台与 Windows 原生单窗口

**试用入口：** [本地单文件客户端](../../../dist/GLM-5.3-Flash-WebView.exe)，56,311,996 字节，需要 Edge WebView2 Runtime。打开后点「观看示范课」，不用配置 API Key。该 EXE 位于 Git 忽略的 `dist/`，随源码克隆不会下载；重建步骤见 [Web 与桌面指南](../../../web/README.md)。

[工作台](../../../web/evidence/ui1-workbench.png) · [沉浸课堂](../../../web/evidence/ui1-stage.png) · [资料抽屉](../../../web/evidence/ui1-drawer.png) · [验证日志](ui-verification.txt) · [全工作区逐文件清单](files.md)

## UI-1：同一会话，两种课堂布局

| 改动 | 使用行为和维护入口 |
|---|---|
| 工作台外壳与状态 | [应用壳](../../../web/src/app/App.tsx)与[样式变量](../../../web/src/theme/tokens.css)统一 228 px 可折叠左栏、44 px 顶栏、320 px 资料抽屉、28–32 px 按钮、14 px 正文与 4 px 间距网格。主题有明暗两套，支持字号缩放。[Zustand 状态](../../../web/src/app/classroomStore.ts)为工作台保留最新课堂内容，为舞台按节拍应用演出，两者共用会话和对话记录。 |
| 工作台与连接 | [StudioView](../../../web/src/components/classroom/StudioView.tsx)显示连续对话、可展开板书、互动卡和输入框；切换布局保留消息草稿。[REST／SSE 客户端](../../../web/src/app/connection.ts)从最后接收的 `after_seq` 续接。示范优先播放 `/api/mock/stream`，Vite 无后端时使用[内置剧本](../../../web/src/app/paperLesson.json)，不写学习记录。 |
| 演出与板书 | [舞台](../../../web/src/components/classroom/GalgameStageView.tsx)支持极简纯白、暮色书房、日光研讨室。[节拍引擎](../../../web/src/components/classroom/BeatPlayer.ts)组合台词和动作；台词支持点击／Space 补齐或下一拍、自动连播和展开全部。[黑板](../../../web/src/whiteboard/BlackboardStage.tsx)可翻页、导出全部已写页，支持公式、比较表、Mermaid、SVG、图表、概念图、带行号代码。图表有折线、柱状和散点三种。 |
| 角色与教杆 | [角色渲染](../../../web/src/theme/AvatarRenderer.tsx)复用小 Z 六张立绘，缺差分回到 neutral，预留 layered_2d 和 live2d 类型。[教杆](../../../web/src/theme/PointerOverlay.tsx)可指向 `data-board-id` 或 SVG 内部目标，支持圈注、划线、聚焦并跟随黑板滚动及窗口缩放。 |
| 课内与课后入口 | [资料抽屉](../../../web/src/components/classroom/RightDrawer.tsx)提供 Tier 1–3 原文高亮、完整对话、独立侧边追问和课后评估；追问不会暂停自动连播。开发者可选看隐藏事件的类型和序号。[记忆中心](../../../web/src/dashboard/MemoryCenter.tsx)显示 L1–L4，L4 可编辑、置顶、删除；[复习入口](../../../web/src/review/ReviewQueue.tsx)读实际到期队列。 |

## UI-2：原生入口、设置和打包

- [WebView 宿主](../../../src/harness/webview_desktop.py)在本机随机端口启动 Uvicorn，最多等健康检查 10 秒后打开一个 1280 × 820 的窗口，最小尺寸 900 × 620；关窗后退出服务并释放端口。入口是 `learnharness desktop --fake` 或直接打开新版 EXE。需要旧 Tk 界面时，给 [GLM 启动器](../../../tools/glm_flash_launcher.py)或 EXE 加 `--legacy-tk`。
- [FastAPI](../../../src/api/app.py)在现有 API 路由之后提供 SPA 和静态资源，兼容 PyInstaller 的 `_MEIPASS`；`<LH_DATA_DIR>/personas/<id>/` 可以逐文件覆写内置角色资源。新增本机同源 `GET /api/settings` 与 `PATCH /api/settings`。[设置窗口](../../../web/src/dashboard/SettingsDialog.tsx)写外观和默认角色到 `<LH_DATA_DIR>/settings.json`，模型与密钥写服务工作目录的 `.env`。读取只返回密钥是否已配置，留空不替换旧密钥。
- [项目依赖](../../../pyproject.toml)新增 `pywebview>=5.3`。[打包脚本](../../../tools/build_glm_flash.py)检查前端已构建，在独立目录生成单文件，包含前端、内置角色素材、Skill 和知识库，不包含本机 `.env` 或个人课程库。本次交付另存为 `dist/GLM-5.3-Flash-WebView.exe`，保留旧包。

## 验收结果与接续

- **前端：** 类型检查、生产构建、两个纯逻辑测试通过。Edge 实测示范离线回放、FastAPI 会话的 SSE 断线续接、课后评估、设置和追问时继续连播。散点按数字横坐标绘制，Markdown 导出保留坐标；后端字段说明仍只列折线和柱状，现有 `chart_spec.data` 接受前端支持的 `series[].points: [{x, y}]`。
- **宿主：** Python 全量 **47 项通过**，含静态托管、素材覆写和设置脱敏两项检查。最终 EXE 使用隔离的假模型数据实测：约 5 秒打开单个 WebView2 窗口，工作台与舞台可往返，关窗释放端口；同一 EXE 的 Tk 回退也能正常打开、退出。
- **课堂验证范围：** FastAPI 联调用 `--fake`，未调用外部模型。复习页只展示队列，复习结果由后端课堂流程更新。CoursePlan、Practice、独立评估器和 Golden 的业务变更及其证据见[全项目变更日志](../../CHANGELOG.md)，不计入 UI 两单。
