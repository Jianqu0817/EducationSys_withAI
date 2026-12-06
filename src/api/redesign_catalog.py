# Curated topics from the team prototype. Live Zhihu search uses the grounding service.
GALAXIES = [
    {
        "id": "ai",
        "name": "硅基大脑与大模型",
        "subtitle": "Attention · 涌现 · 推理成本",
        "icon": "🤖",
        "color": "#0066ff",
        "glowRgba": "rgba(0, 102, 255, 0.22)",
        "x": 25,
        "y": 31,
        "topics": [
            {
                "id": "attention-scale",
                "galaxyId": "ai",
                "title": "为什么算注意力非要除以 √d_k？",
                "zhihuHook": "不除以这一下，Softmax 会瞬间变成独裁者，梯度直接归零。",
                "durationMin": 4,
                "difficulty": "核心机制",
                "offsetX": -215,
                "offsetY": -110,
                "sourceTitle": "Attention Is All You Need §3.2.1 & 知乎高赞拆解",
                "sourceExcerpt": "当维度 d_k 较大时，点积 q·k 的方差会线性放大到 d_k。这会把 Softmax 推入梯度极小的饱和区，除以 √d_k 恰好把方差拉回 1。"
            },
            {
                "id": "kv-cache",
                "galaxyId": "ai",
                "title": "大模型回答越长越慢，KV Cache 省在哪？",
                "zhihuHook": "用几 GB 显存空间换掉每吐一个字都要重算全篇的苦力活。",
                "durationMin": 5,
                "difficulty": "核心机制",
                "offsetX": 215,
                "offsetY": -110,
                "prerequisiteIds": [
                    "attention-scale"
                ],
                "sourceTitle": "知乎「大模型推理加速」技术长文",
                "sourceExcerpt": "历史 token 的 Key 和 Value 矩阵在自回归生成中永远不会改变，缓存下来即可把单步计算量从 O(n²) 降到 O(n)。"
            },
            {
                "id": "moe-routing",
                "galaxyId": "ai",
                "title": "千亿参数模型每次只用 10%，MoE 怎么做到不掉智商？",
                "zhihuHook": "就像急诊科分诊台，只叫最对口的两位专科医生加班。",
                "durationMin": 4,
                "difficulty": "直觉入门",
                "offsetX": 0,
                "offsetY": 128,
                "prerequisiteIds": [
                    "attention-scale"
                ],
                "sourceTitle": "DeepSeek-V3 架构解读 · 知乎圆桌",
                "sourceExcerpt": "门控路由只给每个 token 激活 Top-K 专家网络，兼顾大模型的知识容量与小模型的推理延迟。"
            }
        ]
    },
    {
        "id": "game-theory",
        "name": "博弈论与商业算计",
        "subtitle": "定价心理学 · 信号传递 · 均衡陷阱",
        "icon": "🎲",
        "color": "#7c3aed",
        "glowRgba": "rgba(124, 58, 237, 0.22)",
        "x": 56,
        "y": 31,
        "topics": [
            {
                "id": "milk-tea-queue",
                "galaxyId": "game-theory",
                "title": "网红奶茶店宁可雇人排队，为什么不直接降价或扩店？",
                "zhihuHook": "排队长度本身就是一件不用花钱买流量的免费广告牌。",
                "durationMin": 3,
                "difficulty": "直觉入门",
                "offsetX": -215,
                "offsetY": -110,
                "sourceTitle": "知乎「生活中的信息不对称」高赞回答",
                "sourceExcerpt": "当路人无法提前尝出味道好坏时，门外排起的长队是最可信的质量信号，甚至能把等待时间转化为社交货币。"
            },
            {
                "id": "price-discrimination",
                "galaxyId": "game-theory",
                "title": "为什么同一款软件，总爱分「免费版 / 专业版 / 尊享版」三档？",
                "zhihuHook": "中间档往往不是让你买的，而是专门用来衬托旁边那一档的「诱饵」。",
                "durationMin": 4,
                "difficulty": "直觉入门",
                "offsetX": 215,
                "offsetY": -110,
                "prerequisiteIds": [
                    "milk-tea-queue"
                ],
                "sourceTitle": "《怪诞行为学》& 知乎定价策略讨论",
                "sourceExcerpt": "诱饵效应利用不对称支配选项，人为制造一个“明显划算”的锚点，引导消费者主动升级套餐。"
            },
            {
                "id": "braess-paradox",
                "galaxyId": "game-theory",
                "title": "为什么多修了一条抄近路的桥，全城反而堵得更死了？",
                "zhihuHook": "每个司机都在做对自己最划算的选择，合起来却把路口彻底锁死。",
                "durationMin": 5,
                "difficulty": "核心机制",
                "offsetX": 0,
                "offsetY": 128,
                "sourceTitle": "布雷斯悖论 (Braess Paradox) · 交通博弈",
                "sourceExcerpt": "纳什均衡并不等于集体最优解；新增捷径打破原有分流平衡后，所有个体博弈反而共同陷入更长的通行耗时。"
            }
        ]
    },
    {
        "id": "chips",
        "name": "芯片算力与硬核物理",
        "subtitle": "能效墙 · 冯诺依曼瓶颈 · 光刻极限",
        "icon": "⚡",
        "color": "#059669",
        "glowRgba": "rgba(5, 150, 105, 0.22)",
        "x": 25,
        "y": 67,
        "topics": [
            {
                "id": "brain-20w",
                "galaxyId": "chips",
                "title": "人脑功率才 20 瓦，凭什么比耗电兆瓦的超算还省电？",
                "zhihuHook": "因为人脑把「算」和「存」长在同一个神经元突触里，根本不用来回搬运数据。",
                "durationMin": 4,
                "difficulty": "核心机制",
                "offsetX": -215,
                "offsetY": -110,
                "sourceTitle": "知乎「存算一体与神经形态芯片」探讨",
                "sourceExcerpt": "传统芯片 80% 以上的能耗并没有花在加法乘法上，而是浪费在内存与计算单元之间反复搬运数据的总线上。"
            },
            {
                "id": "hbm-memory-wall",
                "galaxyId": "chips",
                "title": "显卡算力翻十倍，为什么跑大模型还是卡在「内存墙」？",
                "zhihuHook": "厨房炒菜的灶台大得惊人，但只有一个小窗口往里递菜。",
                "durationMin": 4,
                "difficulty": "核心机制",
                "offsetX": 215,
                "offsetY": -110,
                "prerequisiteIds": [
                    "brain-20w"
                ],
                "sourceTitle": "HBM 高带宽显存原理拆解",
                "sourceExcerpt": "Arithmetic Intensity（计算密度）过低时，GPU 大量算力单元只能空转等待显存带宽送数。"
            }
        ]
    },
    {
        "id": "cognition",
        "name": "认知心理与日常奇思",
        "subtitle": "记忆提取 · 熟练度错觉 · 注意力边界",
        "icon": "🧠",
        "color": "#d97706",
        "glowRgba": "rgba(217, 119, 6, 0.22)",
        "x": 56,
        "y": 67,
        "topics": [
            {
                "id": "illusion-of-competence",
                "galaxyId": "cognition",
                "title": "为什么听网课觉得「全懂了」，关掉视频自己写却一片空白？",
                "zhihuHook": "你把「老师思路很流畅」错当成了「我自己已经会推理」。",
                "durationMin": 3,
                "difficulty": "直觉入门",
                "offsetX": 0,
                "offsetY": 128,
                "sourceTitle": "认知科学「熟练度错觉 (Illusion of Competence)」",
                "sourceExcerpt": "被动识别熟悉感不需要重构神经连接；唯有合上书主动提取或向别人讲清一遍，记忆痕迹才会真正巩固。"
            },
            {
                "id": "forgetting-curve-myth",
                "galaxyId": "cognition",
                "title": "死记硬背很快忘，为什么「换着花样做旧题」记得反而更牢？",
                "zhihuHook": "适当的「合意困难」逼迫大脑重新检索路径，比连刷十道同型题更省时间。",
                "durationMin": 4,
                "difficulty": "直觉入门",
                "offsetX": -215,
                "offsetY": -110,
                "prerequisiteIds": [
                    "illusion-of-competence"
                ],
                "sourceTitle": "Bjork 必要难度理论 · 学习科学",
                "sourceExcerpt": "穿插练习和提取练习虽然当下让人觉得有点卡顿，却能建立更强的线索区分能力，显著提高一周后的迁移保持率。"
            }
        ]
    }
]
