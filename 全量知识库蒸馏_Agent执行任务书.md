# AI 教学设计系统 — 全量知识库蒸馏 Agent 执行任务书

> **文档定位**：本文件为面向自动化 Agent（或 Multi-Agent 编排系统）的完整执行规范。请严格按照本任务书的**目录契约、识别门槛、输出 Schema 与四阶段流水线**完成 13 本书籍 + 14 篇论文的全量蒸馏与合入。  
> **工作区根目录**：`d:\Hackson\`  
> **创建日期**：2026-11-29

---

## 一、任务背景与目标

我们正在构建一套**面向 18–30 岁成人的全自动闭环 1对1 AI 交互教学系统**，采用纯 Prompt + 结构化方法库注入路线（不微调），覆盖四大场景：
- `exam`：学科与考试
- `skill`：技能与实操
- `paper`：论文与文献深度阅读
- `general`：碎片化通识与兴趣探索

系统包含 4 个核心角色/层：
- `designer`（**教研员 AI**）：学情诊断、范式路由、目标拆解、编译结构化课程蓝图状态机。
- `teacher`（**教师 AI**）：在当前环节约束下执行 1对1 实时交互、追问、脚手架与纠偏。
- `assessor`（**独立评估器 AI**）：教评分离，基于学习证据独立评估掌握度、投入度与课堂摩擦点。
- `harness`（**Learning Harness 客户端**）：负责状态机流转、难度阈值调节、证据门控、信源分级与动态按需加载（Progressive Disclosure）。

**你的核心目标**：最大化榨干 `books/`（13 本）与 `edu-papers/pdf/`（14 篇）中的全部高价值教学法知识，产出**“人类可读精读笔记 + 机器可执行原子卡片库 + 全局路由索引”**，做到**存储层全量丰厚、运行时按需精准加载**。

---

## 二、输入资源全量清单

### 2.1 书籍目录：`d:\Hackson\books\`（13 本）
1. `How Learning Happens Seminal Works in Educational Psychology and What They Mean in Practice (Paul A. Kirschner, Carl Hendrick) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
2. `How Teaching Happens Seminal Works in Teaching and Teacher Effectiveness and What They Mean in Practice (Paul A. Kirschner, Carl Hendrick, Jim Heal) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
3. `Ten steps to complex learning (Jeroen van Merriënboer, Paul Kirschner) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
4. `系统化教学设计 第6版 (W·迪克，L·凯瑞，J·凯瑞著, W. 迪克(Walter O. Dick) etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
5. `The systematic design of instruction (Dick, Walter, 1937-, Carey, Lou Carey etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf` *(与 #4 同书英文版，核对差异后以一版为主，避免重复建卡)*
6. `追求理解的教学设计(第二版) (格兰特·威金斯  杰伊·麦克泰格) (z-library.sk, 1lib.sk, z-lib.sk).epub`
7. `聪明教学7原理 - 基于学习科学的教学策略 (苏珊·A·安布罗斯) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
8. `教学设计 (皮连生主编, 皮连生主编 , 王小朋, 胡谊副主编, 皮连生, 王小朋, 胡谊) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
9. `教学系统设计 (何克抗，林君芬，张文兰编著, 何克抗, 林君芬, 张文兰编著, 何克抗, 林君芬 etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
10. `学习质量评价：SOLO分类理论（可观察的学习成果结构） (（澳）彼格斯，（澳）科利斯) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
11. `像冠军一样教学：引领学生走向卓越的62个教学诀窍，全球1700万教师口碑相传的教学指南 (（美）道格•莱莫夫) (z-library.sk, 1lib.sk, z-lib.sk).mobi`
12. `How to Read a Paper The Basics of Evidence-Based Healthcare (Trisha Greenhalgh, Paul Dijkstra) (z-library.sk, 1lib.sk, z-lib.sk).pdf`
13. `如何学习 (本尼迪克特·凯里,Benedict Carey,玉冰) (z-library.sk, 1lib.sk, z-lib.sk).epub`

### 2.2 论文目录：`d:\Hackson\edu-papers\pdf\`（14 篇）
1. `Merrill_2002_First-Principles-of-Instruction.pdf` *(已有精读 `summaries/01-Merrill-2002-First-Principles.md`，需补齐原子卡片导出块)*
2. `Collins_1987_Cognitive-Apprenticeship.pdf` *(已有精读 `summaries/02-Collins-1987-Cognitive-Apprenticeship.md`，需补齐原子卡片导出块)*
3. `Rosenshine_2012_Principles-of-Instruction.pdf`
4. `Sweller_2019_Cognitive-Architecture-ID-20Years.pdf`
5. `Chi-Wylie_2014_ICAP-Framework.pdf`
6. `Nye-Graesser-Hu_2014_AutoTutor-and-Family_IJAIED-OA.pdf`
7. `Wang_2024_Tutor-CoPilot_arXiv.pdf`
8. `VanLehn_2011_Relative-Effectiveness-Tutoring.pdf`
9. `EffectivenessOfTutoring_Vanlehn.pdf` *(⚠️ 疑似与 #8 重复，Stage 0 须先校验内容，若重复则跳过)*
10. `vanMerrienboer_2012_TenSteps-4CID_综合学习的十个步骤_中文.pdf`
11. `教学评一致性_研究述评_中文.pdf`
12. `Bloom_1984_2-Sigma-Problem.pdf`
13. `Nickow_2020_Tutoring-MetaAnalysis_NBER-w27476.pdf`
14. `MOE_2022_义务教育课程方案.pdf` *(仅轻抽“素养导向与学业质量分层描述规范”参考，不作为核心规则)*

> **参考文件**：`d:\Hackson\edu-papers\index.md`（现有文献索引）、`d:\Hackson\edu-papers\summaries\01-Merrill-2002-First-Principles.md`（精读文风参考）。

---

## 三、核心识别与过滤机制（硬性准入规则）

### 3.1 忠实度与补全边界（结果导向宽松模式）
- 核心原则与框架须基于原书/原论文；
- **允许** Agent 结合自身教育学知识补全“完整分步操作指南”和“1对1 正反对话样例”，以最大化实战可用性；
- **强制标注 `source_type`**：`original`（严格出自原文）/ `hybrid`（原文规则 + AI 补全操作细节或对话样例）/ `synthesized`（跨书综合衍生）。

### 3.2 三档分流门槛（Actionability Gate —— 防注水核心）
阅读任何章节/段落时，必须执行严格三档分流：

| 档位 | 判定标准 | 处理动作 |
| :--- | :--- | :--- |
| **Pass（必建原子卡）** | 能明确写出 **具体 `IF` 触发条件 + 可执行 `THEN` 分步操作指南 + `DON'T` 禁区**，能直接改变教研员/教师/评估器/Harness 行为的内容（含决策规则、流程变体、诊断信号、量化阈值、微技能、分级标尺、元认知说服话术）。 | 写入精读笔记 **+** 生成独立原子卡片至 `staging/cards/` |
| **Note Only（仅留精读）** | 宏观立论背景、实验统计细节（如 2-Sigma 效应量、RCT 样本量）、抽象教育口号（如“以学生为中心、激发学习兴趣”等无法直接触发动作的理念）。 | **仅写入精读笔记**（`staging/summaries/`），**严禁建卡**污染检索库 |
| **Drop（直接跳过）** | 物理教室纪律管理（排座位/收作业/考勤）、传统纸质教案行政审批、纯医学临床诊疗细节、冗余文献综述。 | 跳过不抽 |

### 3.3 每份资料必榨的 5 类高价值资产
不要只抽干瘪原则，必须有意识地挖掘以下 5 维内容：
1. **决策与冲突优先级规则**（何时用 A、何时用 B、冲突时谁优先）；
2. **多粒度流程模板与变体**（新手/进阶、15 分钟碎片/60 分钟深度、AI 主导/自学辅助）；
3. **正反话术对照样例（Good vs Bad Few-shot）**（重点从《像冠军一样教学》、AutoTutor、`Tutor CoPilot`、《聪明教学7原理》榨取）；
4. **学习者障碍与伪理解急救模式**（典型卡壳/敷衍/动机下滑信号及处理动作）；
5. **元认知说服话术**（重点从《如何学习》《How Learning Happens》榨取，用于向成人解释“底层立约”）。

---

## 四、输出目录与严格 Schema 契约

### 4.1 目录结构
```text
d:\Hackson\
├── preprocessed\                  # Stage 0：分章纯文本与目录树（book_toc.json + chapters/）
├── extraction_plan.json           # Stage 1：27份资料的章节白名单与抽取任务单
├── staging\                       # Stage 2：下游 Agent 全量并发原始产出暂存区
│   ├── summaries\                 # 单书/单篇精读笔记
│   └── cards\                     # 原始原子卡片（临时 ID）
└── knowledge-base\                # Stage 3：总编层合入后的正式生产知识库
    ├── MANIFEST.yaml              # 全局路由总索引（供 Harness 动态加载）
    ├── GLOSSARY.md                # 全局统一术语词表
    ├── CONFLICT_PRIORITY.md       # 跨理论冲突仲裁矩阵
    ├── 01_goal_and_decomposition\ # 目标定义与前置依赖拆解
    ├── 02_learner_diagnostics\    # 学习者画像、障碍诊断与边界条件
    ├── 03_pedagogical_patterns\   # 宏观教学范式与变体状态机
    ├── 04_tutor_micro_skills\     # 课中微技能、5步对话循环与对话招式
    ├── 05_fewshot_dialogues\      # 高价值正反对话示范集
    ├── 06_assessment_rubrics\     # SOLO/ICAP 分级标尺与证据门控
    ├── 07_meta_coaching\          # 底层立约与元认知说服话术
    └── 08_domain_packs\           # 领域专项包（论文深读/学科考试/技能实操/通识）
```

### 4.2 契约 A：原子卡片标准 Schema（紧凑详尽型，单卡 300–500 字）
每张原子卡片为一个独立 `.md` 文件，必须严格包含以下 YAML Frontmatter 与 4 个正文模块：

```markdown
---
card_id: "TEMP_<SOURCE_SHORT>_<SEQ>"          # Stage 3 合入时重编为正式全局 ID（如 MS_001）
title: "简洁明确的技能或规则名称"
target_role: "teacher"                         # 枚举: designer | teacher | assessor | harness
category: "04_tutor_micro_skills"              # 对应 knowledge-base 下 8 个目录名之一
scenarios: ["exam", "skill", "paper", "general"]
mastery_level: ["interest", "apply", "mastery"]
source: "书名/论文名 + 精确章节或页码"
source_type: "hybrid"                          # 枚举: original | hybrid | synthesized
tags: ["scaffolding", "hinting", "stuck"]
index_summary: "一句话说明何时触发、解决什么问题（<=40字，供 MANIFEST.yaml 路由）"
---

## <title>

### 1. 触发与适用边界（IF）
- **触发条件**：明确列出学习者行为/对话信号或课程设计前置条件。
- **失效/退出边界**：明确说明何时不适用、何时停止或切换至其他策略。

### 2. 完整操作指南（THEN）
1. **步骤 1**：具体可执行的动作。
2. **步骤 2**：含条件分支（若学习者达标 → ...；若学习者卡壳/敷衍 → ...）。
3. **步骤 3**：如何收口并将控制权交回 Harness 状态机。

### 3. 禁止反模式（DON'T）
- 列出 2–3 条 AI 最容易犯的错误行为（严禁空泛口号）。

### 4. 对话/执行示范（Good vs Bad）
- **Bad（常见错法）**："..."
- **Good（规范做法）**："..."
```

### 4.3 契约 B：单篇论文 / 单书精读笔记 Schema（6 段式）
保存至 `staging/summaries/`（论文命名沿用 `edu-papers/summaries/` 风格，书籍命名为 `book-<简称>.md`），必须包含：
1. **文献/书籍元信息 & 一句话架构定位**
2. **核心模型、分类体系与量化阈值精炼**（砍掉冗余背景与统计细节）
3. **关键边界条件与反直觉结论**（如专家逆转效应、生效前提）
4. **可执行规则与反模式总览**
5. **与其他文献的上下游接口关系**
6. **本文/本书拆出的原子卡片 ID 清单**（建立笔记 ↔ 卡片双向溯源）

### 4.4 契约 C：`MANIFEST.yaml` 路由总索引格式（Stage 3 生成）
```yaml
version: "1.0"
total_cards: 0
cards:
  - card_id: "MS_001"
    path: "04_tutor_micro_skills/MS_001_break_it_down.md"
    target_role: "teacher"
    category: "04_tutor_micro_skills"
    scenarios: ["exam", "skill", "paper"]
    mastery_level: ["apply", "mastery"]
    tags: ["stuck", "scaffolding"]
    index_summary: "学习者连续2轮卡壳时，降维拆解最小子概念并引导补全关键一步"
```

---

## 五、四阶段执行流水线（逐步推进）

### Stage 0：统一格式预处理与完整性校验
1. 检查本地 Python 环境及解析库（如 `pymupdf`/`fitz`、`pdfplumber`、`ebooklib`、`beautifulsoup4`、`mobi`/`calibre` 等；缺失则按需安装轻量纯 Python 包）。
2. 编写预处理脚本，将 `books/` 下 13 本书（PDF / EPUB / MOBI）转为干净的**分章纯文本**存入 `preprocessed/books/<book_id>/`，并自动提取每本书的真实目录树写入 `preprocessed/book_toc.json`。
3. 提取 `edu-papers/pdf/` 下 14 篇论文文本存入 `preprocessed/papers/`；**核对 `EffectivenessOfTutoring_Vanlehn.pdf` 与 `VanLehn_2011_Relative-Effectiveness-Tutoring.pdf` 是否重复**，若重复则在报告中标记并去重。
4. 若发现纯扫描版 PDF（无文本层），记录到 `preprocessed/parse_report.md` 并采用 OCR 或明确报告异常，**严禁跳过或用模型脑补**。

### Stage 1：构建全量抽取任务单（`extraction_plan.json`）
结合 Stage 0 抽出的真实目录树，按以下**各书必挖重点**为每本书生成精准章节白名单与目标主题映射，写入 `extraction_plan.json`：
- **《How Learning Happens》&《How Teaching Happens》**：逐章全量抽取全部 50+ 经典实证研究的 *Implications for Practice* 与教学边界。
- **《系统化教学设计 第6版》（Dick & Carey）**：重点抽目标分析、从属技能层级拆解（Subordinate Skills）、入门技能分析、标准参照测验题与目标的逐项映射（英文版仅核对差异，不重复抽）。
- **《教学系统设计》（何克抗）**：抽“以教为主/以学为主/学教并重”双主结构、学习者特征分析维度、建构主义教学模式（抛锚式/支架式/随机进入式）及中文策略库。
- **《像冠军一样教学》**：逐条筛查 62 条诀窍，将其中所有可转译为 1对1 对话交互的招式（预计 30–35 条，如 No Opt Out、Right is Right、Stretch It、Break It Down、Wait Time、Format Matters、At Bats、Exit Ticket 等）全量建卡并配正反对话样例；跳过纯物理教室纪律章节。
- **《Ten Steps to Complex Learning》**：重点抽四元素（学习任务/支持性信息/即时信息/专项操练）、任务难度分级（Task Classes）、任务变异性（Variability）、心智模型显性化与支架撤除梯度。
- **《追求理解的教学设计（第2版）》**：抽逆向设计三阶段、理解六侧面（6 Facets）、基本问题写法、伪理解诊断清单。
- **《聪明教学7原理》**：全 7 章原理 + 章末教学策略清单（重点：先验误区、知识组织、期望价值动机、目标导向练习、元认知监控）。
- **《教学设计》（皮连生）**：抽陈述性/程序性/策略性三类知识的习得条件与教学步骤对照表。
- **《学习质量评价：SOLO分类理论》**：抽前几章 5 级分类定义、判定信号与边界样例；跳过冗长中小学学科案例。
- **《How to Read a Paper》（Greenhalgh）**：抽通用的实证论文批判性评估清单（抽样偏倚、混杂变量、效应量 vs 统计显著性、因果漏洞、图表误导），跳过纯临床医学细节，归入 `08_domain_packs`（论文深读）。
- **《如何学习》（Benedict Carey）**：抽成人自学反直觉规律与通俗解释话术（先考后学、孵化效应、环境变换、穿插练习），归入 `07_meta_coaching`。
- **14 篇论文**：除重复项外全量精读与抽卡；`01-Merrill` 与 `02-Collins` 在保留原精读的基础上补齐原子卡片与映射块；`MOE_2022` 仅轻抽素养/学业质量描述参考。

### Stage 2：全量并发蒸馏（产出至 `staging/`）
1. 按 `extraction_plan.json` 并发派发子 Agent（书籍按主题/章节批次切分，论文逐篇独立派发）。
2. 每个子 Agent 必须严格遵守 **三档分流门槛（Actionability Gate）** 与 **契约 A / 契约 B**。
3. 产出统一写入 `staging/summaries/` 和 `staging/cards/`，不得直接修改最终 `knowledge-base/`。

### Stage 3：总编/合入层裁决与正式落盘（`knowledge-base/`）
全部并发任务完成后，启动独立的**总编合入阶段**，依次执行：
1. **质量抽检与清废**：踢除不符合 Actionability Gate 的空泛口号卡；校验每张卡的 YAML Frontmatter 字段合法性及字数区间（约 300–500 字）。
2. **统一全局术语词表（`GLOSSARY.md`）**：统一同义异名（如“脚手架撤除 / 支架淡出 / Fading”统一标准主词与英文别名），并同步修订卡片内术语。
3. **跨书同义卡片去重与合并**：合并讲同一招式的重复卡片（如不同书里的“支架拆解”），保留最强操作指南与最优 Good/Bad 样例，并将所有出处合并写入 `source` 字段。
4. **编写冲突优先级矩阵（`CONFLICT_PRIORITY.md`）**：明确不同理论在运行时冲突的裁决顺序（例如：`Sweller 专家逆转效应（高基础撤支架） > Rosenshine 常规强引导小步子`；`证据门控（自称懂了≠掌握） > 教师共情鼓励`；`Tier 1 用户原始材料 > Tier 3 公网搜索`）。
5. **正式编号落盘与生成总索引**：将合入后的卡片按类别正式编号并写入 `knowledge-base/01_*` ~ `08_*`，最后用脚本自动扫描生成 `knowledge-base/MANIFEST.yaml`，确保 100% 路径一致。

---

## 六、验收标准（Definition of Done）

任务完成前，必须逐项自检并通过以下全部标准：
- [ ] `preprocessed/parse_report.md` 完整记录 13 本书 + 14 篇论文的解析状态与去重结果，无未报告的解析失败。
- [ ] 所有非重复论文（13 篇）和核心书籍均已生成符合契约 B 的精读笔记，且文末附带拆出的卡片清单。
- [ ] `knowledge-base/` 下所有原子卡片 100% 通过 YAML 解析校验，无缺失必填字段，无空洞口号卡。
- [ ] 至少 80% 以上的 `teacher` 角色卡片包含高质量的 `Good vs Bad` 对话示范样例。
- [ ] `GLOSSARY.md`、`CONFLICT_PRIORITY.md` 和 `MANIFEST.yaml` 均已生成，且 `MANIFEST.yaml` 中的每一条 `path` 均真实存在且与卡片 Frontmatter 一致。
- [ ] 最终输出一份简明完工报告（总计处理书/论文数、合并前/后卡片总数、各分类桶分布、以及发现的任何待人工复核异常项）。
