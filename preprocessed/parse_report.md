# Stage 0 解析报告（parse_report.md · 最终版）

生成方式：tools/parse_input.py（文本层解析+切分）+ tools/ocr_scanned.py（扫描版 RapidOCR 200dpi）+ 本脚本汇总。

## 一、13 本书解析状态

| ID | 文件 | 页数 | 均字符/页 | TOC | 切分单元 | 总字符 | 状态 |
|---|---|---|---|---|---|---|---|
| book-HLH | How Learning Happens Seminal Works in Educational Psychology and What They Mean in Practice (Paul A. Kirschner, Carl Hendrick) (z-library.sk, 1lib.sk, z-lib.sk).pdf | 329 | 1950.0 | 280 | 29 | 593020 | OK(文本层) |
| book-HTH | How Teaching Happens Seminal Works in Teaching and Teacher Effectiveness and What They Mean in Practice (Paul A. Kirschner, Carl Hendrick, Jim Heal) (z-library.sk, 1lib.sk, z-lib.sk).pdf | 375 | 2088.9 | 45 | 30 | 706913 | OK(文本层) |
| book-ten-steps | Ten steps to complex learning (Jeroen van Merriënboer, Paul Kirschner) (z-library.sk, 1lib.sk, z-lib.sk).pdf | 416 | 2521.5 | 115 | 85 | 977215 | OK(文本层) |
| book-dick-carey-cn | 系统化教学设计 第6版 (W·迪克，L·凯瑞，J·凯瑞著, W. 迪克(Walter O. Dick) etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf | - | - | - | - | 389956 | OCR-OK(RapidOCR 200dpi) |
| book-dick-carey-en | The systematic design of instruction (Dick, Walter, 1937-, Carey, Lou Carey etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf | 436 | 3802.0 | 0 | 15 | 1276446 | OK(文本层) |
| book-ubd | 追求理解的教学设计(第二版) (格兰特·威金斯  杰伊·麦克泰格) (z-library.sk, 1lib.sk, z-lib.sk).epub | - | - | - | 153 | 332075 | OK(文本层) |
| book-hlw-cn | 聪明教学7原理 - 基于学习科学的教学策略 (苏珊·A·安布罗斯) (z-library.sk, 1lib.sk, z-lib.sk).pdf | - | - | - | - | 229195 | OCR-OK(RapidOCR 200dpi) |
| book-pi-liansheng | 教学设计 (皮连生主编, 皮连生主编 , 王小朋, 胡谊副主编, 皮连生, 王小朋, 胡谊) (z-library.sk, 1lib.sk, z-lib.sk).pdf | - | - | - | - | 473072 | OCR-OK(RapidOCR 200dpi) |
| book-hekekang | 教学系统设计 (何克抗，林君芬，张文兰编著, 何克抗, 林君芬, 张文兰编著, 何克抗, 林君芬 etc.) (z-library.sk, 1lib.sk, z-lib.sk).pdf | - | - | - | - | 277715 | OCR-OK(RapidOCR 200dpi) |
| book-solo | 学习质量评价：SOLO分类理论（可观察的学习成果结构） (（澳）彼格斯，（澳）科利斯) (z-library.sk, 1lib.sk, z-lib.sk).pdf | - | - | - | - | 217392 | OCR-OK(RapidOCR 200dpi) |
| book-tlac | 像冠军一样教学：引领学生走向卓越的62个教学诀窍，全球1700万教师口碑相传的教学指南 (（美）道格•莱莫夫) (z-library.sk, 1lib.sk, z-lib.sk).mobi | - | - | - | 1 | 513612 | OK(文本层) |
| book-greenhalgh | How to Read a Paper The Basics of Evidence-Based Healthcare (Trisha Greenhalgh, Paul Dijkstra) (z-library.sk, 1lib.sk, z-lib.sk).pdf | 347 | 2683.5 | 8 | 4 | 769908 | OK(文本层) |
| book-how-we-learn | 如何学习 (本尼迪克特·凯里,Benedict Carey,玉冰) (z-library.sk, 1lib.sk, z-lib.sk).epub | - | - | - | 23 | 180443 | OK(文本层) |

## 二、14 篇论文解析状态

| ID | 文件 | 页数 | 单元 | 总字符 | 状态 |
|---|---|---|---|---|---|
| paper-merrill-2002 | Merrill_2002_First-Principles-of-Instruction.pdf | 17 | 1 | 63426 | OK(文本层) |
| paper-collins-1987 | Collins_1987_Cognitive-Apprenticeship.pdf | 37 | 1 | 124059 | OK(文本层) |
| paper-rosenshine-2012 | Rosenshine_2012_Principles-of-Instruction.pdf | 9 | 1 | 46155 | OK(文本层) |
| paper-sweller-2019 | Sweller_2019_Cognitive-Architecture-ID-20Years.pdf | 32 | 1 | 126312 | OK(文本层) |
| paper-icap-2014 | Chi-Wylie_2014_ICAP-Framework.pdf | 25 | 1 | 143002 | OK(文本层) |
| paper-autotutor-2014 | Nye-Graesser-Hu_2014_AutoTutor-and-Family_IJAIED-OA.pdf | 43 | 1 | 150859 | OK(文本层) |
| paper-tutor-copilot-2024 | Wang_2024_Tutor-CoPilot_arXiv.pdf | 53 | 1 | 129413 | OK(文本层) |
| paper-vanlehn-2011 | VanLehn_2011_Relative-Effectiveness-Tutoring.pdf | 26 | 1 | 145280 | OK(文本层) |
| paper-vanlehn-dup | EffectivenessOfTutoring_Vanlehn.pdf | 26 | 1 | 145280 | DUPLICATE-REMOVED |
| paper-4cid-2012 | vanMerrienboer_2012_TenSteps-4CID_综合学习的十个步骤_中文.pdf | 9 | 1 | 15773 | OK(文本层) |
| paper-tla-cn | 教学评一致性_研究述评_中文.pdf | 13 | 1 | 18008 | OK(文本层) |
| paper-bloom-1984 | Bloom_1984_2-Sigma-Problem.pdf | 15 | 1 | 61544 | OCR-OK(RapidOCR) |
| paper-nickow-2020 | Nickow_2020_Tutoring-MetaAnalysis_NBER-w27476.pdf | 84 | 1 | 166908 | OK(文本层) |
| paper-moe-2022 | MOE_2022_义务教育课程方案.pdf | 23 | 1 | 9937 | OCR-OK(RapidOCR) |

## 三、去重结论

- `EffectivenessOfTutoring_Vanlehn.pdf` 与 `VanLehn_2011_Relative-Effectiveness-Tutoring.pdf`：**MD5 完全一致（602280 字节）**，判定同一文件。已去重：仅蒸馏 paper-vanlehn-2011，paper-vanlehn-dup 占位标记不蒸馏。

## 四、扫描版处理说明

- 5 本中文书为纯扫描版（无文本层）：book-hlw-cn / book-pi-liansheng / book-hekekang / book-solo / book-dick-carey-cn → 全部经 **RapidOCR(onnxruntime) 200dpi** 全书 OCR，逐页文本存 `pages/pNNNN.txt`，全文（带 ===PAGE n=== 标记）存 `ocr_fulltext.txt`。未使用模型脑补，全部内容可溯源到页面图像。
- `paper-moe-2022` 与 `paper-bloom-1984` 为扫描版 → 同样 OCR 全文。
- book-dick-carey-cn 扫描版仅作中文术语对照；主源为 book-dick-carey-en（文本层完整），符合任务书'以一版为主'。
- 切分规则：PDF 有 TOC 用 L1/L2 条目切章；无 TOC 按30页分段；EPUB 按 spine 文档切章；MOBI 解包后按 h1/h2 标题切章（失败则整书存 fulltext.txt）。
- 大文件二次切分：>110k 字符的章节文件按 ~55k 拆为 __partNofM.txt（tools/rechunk_large_units.py），同步修正 book_toc.json。