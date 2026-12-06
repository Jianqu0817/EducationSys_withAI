export interface TopicNode {
  id: string
  galaxyId: string
  title: string
  zhihuHook: string
  votes?: string
  durationMin: number
  difficulty: '直觉入门' | '核心机制' | '硬核推导'
  offsetX: number
  offsetY: number
  prerequisiteIds?: string[]
  sourceTitle: string
  sourceExcerpt: string
  dueReview?: boolean
}

export interface GalaxyCluster {
  id: string
  name: string
  subtitle: string
  icon: string
  color: string
  glowRgba: string
  x: number
  y: number
  topics: TopicNode[]
}

export interface PedagogyStepNode {
  id: string
  step: number
  kind: 'feynman' | 'assess' | 'probe' | 'teach' | 'practice'
  title: string
  subtitle: string
  mechanismTag: string
  isGate?: boolean
}

export interface LessonBeat {
  id: string
  pedagogyNodeId: string
  stageLabel: string
  emotion: 'neutral' | 'explaining' | 'point_board' | 'encouraging' | 'curious' | 'empathetic'
  /** Ultra-concise ASD-STE100 lines: 1-2 short sentences */
  speakerText: string
  /** Prompt microphone teach-back prominently on Feynman beats */
  isFeynmanTurn?: boolean
  focusNodeId: string
  revealStep: number
  suggestedDk?: number
  suggestedScaled?: boolean
}

export interface NodePopoverDetail {
  nodeId: string
  label: string
  plainWhy: string
  analogy: string
  sourceQuote: string
}

export interface LessonScript {
  topicId: string
  title: string
  subtitle: string
  pedagogyStrategyName: string
  learnerDiagnosis: string
  pedagogySteps: PedagogyStepNode[]
  /** Index pair for loopback edge: from -> to */
  loopbackEdge: {
    fromStepId: string
    toStepId: string
    label: string
    replanDesc: string
  }
  bypassEdge: {
    fromStepId: string
    toStepId: string
    label: string
  }
  beats: LessonBeat[]
  branchBeat: LessonBeat
  nodeDetails: Record<string, NodePopoverDetail>
  quizCard: {
    prompt: string
    options: string[]
    correctIndex: number
    feedbackOk: string
    feedbackWrong: string
  }
}

export const ATTENTION_LESSON: LessonScript = {
  topicId: 'attention-scale',
  title: '为什么算注意力非要除以 √d_k？',
  subtitle: '4 分钟搞懂 Scaled Dot-Product Attention 背后的物理直觉',
  pedagogyStrategyName: '费曼倒逼 · 评估—追问—靶向教学闭环',
  learnerDiagnosis: '当前学情定位：概念直觉有轮廓，但容易陷入「看懂公式推导 ≠ 真正会判断」的熟练度错觉',
  pedagogySteps: [
    {
      id: 'p_feynman_1',
      step: 1,
      kind: 'feynman',
      title: '费曼初探',
      subtitle: '不先灌输，请你用大白话试讲直觉',
      mechanismTag: '以教代学 · 暴露盲区',
    },
    {
      id: 'p_assess_1',
      step: 2,
      kind: 'assess',
      title: '◇ 评估水平',
      subtitle: '识破“只背结论、不知条件”的假懂',
      mechanismTag: '证据门控',
      isGate: true,
    },
    {
      id: 'p_probe',
      step: 3,
      kind: 'probe',
      title: '追问探底',
      subtitle: '反例追问锁定到底卡在方差还是梯度',
      mechanismTag: 'P13 追问阶梯',
    },
    {
      id: 'p_teach',
      step: 4,
      kind: 'teach',
      title: '靶向教学 + 微练',
      subtitle: '缺哪补哪：活参数图表 + 边界变式',
      mechanismTag: '动态降维',
    },
    {
      id: 'p_feynman_2',
      step: 5,
      kind: 'feynman',
      title: '◇ 终局费曼闭环',
      subtitle: '脱稿口述通关；未过 ↺ 指回前置重塑',
      mechanismTag: '闭环验收',
      isGate: true,
    },
  ],
  loopbackEdge: {
    fromStepId: 'p_feynman_2',
    toStepId: 'p_teach',
    label: '↺ 未达标 / 没听懂：指回靶向重塑（切为骰子算例）',
    replanDesc: '评估门控检测到卡在「为何标准差按 √d_k 增长」，已动态指回「靶向教学」并用两颗骰子算例重塑直觉，随后再进二次费曼验收。',
  },
  bypassEdge: {
    fromStepId: 'p_assess_1',
    toStepId: 'p_feynman_2',
    label: '↷ 已真正讲透：触发专家逆转免啰嗦',
  },
  beats: [
    {
      id: 'b1',
      pedagogyNodeId: 'p_feynman_1',
      stageLabel: '① 费曼初探 · 先让你讲',
      emotion: 'point_board',
      speakerText: '看左边的起点。不急着背公式，你先按直觉说说：Query 和 Key 累加了 d_k 次，分数会出什么问题？',
      focusNodeId: 'node-dot',
      revealStep: 1,
      suggestedDk: 16,
      suggestedScaled: false,
    },
    {
      id: 'b2',
      pedagogyNodeId: 'p_assess_1',
      stageLabel: '② ◇ 评估水平 · 探针排查',
      emotion: 'curious',
      speakerText: '我先把维度 d_k 拉到 256。很多人会直接说“分数变大不好”，你觉得“变大一点”真会毁掉哪一步？',
      focusNodeId: 'node-variance',
      revealStep: 2,
      suggestedDk: 256,
      suggestedScaled: false,
    },
    {
      id: 'b3',
      pedagogyNodeId: 'p_probe',
      stageLabel: '③ 追问探底 · 定位卡点',
      emotion: 'explaining',
      speakerText: '盯紧最右边的柱子：分差一大，Softmax 就把 99% 权重全锁死给第一名，梯度掉成 0。',
      focusNodeId: 'node-softmax',
      revealStep: 3,
      suggestedDk: 256,
      suggestedScaled: false,
    },
    {
      id: 'b4',
      pedagogyNodeId: 'p_teach',
      stageLabel: '④ 靶向教学 · 开锁验证',
      emotion: 'point_board',
      speakerText: '现在把右侧的「÷ √d_k 缩放」开关打开！正好把方差压回 1，柱子瞬间重新分配，梯度复活。',
      focusNodeId: 'node-scale',
      revealStep: 4,
      suggestedDk: 256,
      suggestedScaled: true,
    },
    {
      id: 'b5',
      pedagogyNodeId: 'p_feynman_2',
      stageLabel: '⑤ ◇ 二次费曼复述 · 开口通关',
      emotion: 'encouraging',
      speakerText: '轮到你当老师啦！点击下方🎙️麦克风，用 1 句话口述给小Z听：为什么非得除 √d_k 而不是除 d_k？',
      isFeynmanTurn: true,
      focusNodeId: 'node-scale',
      revealStep: 4,
      suggestedDk: 256,
      suggestedScaled: true,
    },
  ],
  branchBeat: {
    id: 'b-rescue',
    pedagogyNodeId: 'p_teach',
    stageLabel: '↺ 已回跳靶向重塑 · 骰子生活算例',
    emotion: 'empathetic',
    speakerText: '完全没关系，我们触发回跳支线！掷 100 次骰子，总和波动幅度不是 100 倍，而是 √100 = 10 倍，所以只需除 √100 拉回稳态。',
    focusNodeId: 'node-scale',
    revealStep: 4,
    suggestedDk: 100,
    suggestedScaled: true,
  },
  nodeDetails: {
    'node-dot': {
      nodeId: 'node-dot',
      label: 'Q · K 向量点积（累加 d_k 次）',
      plainWhy: '就像做一份有 d_k 道单选题的问卷，把每一道题的匹配度直接加总。题目越多，总分跨度天然越大。',
      analogy: '🍎 生活比喻：10 道题满分为 10 分，512 道题总分跨度就会变成 -512 到 +512。',
      sourceQuote: '论文原话：Given q and k with independent components of mean 0 and variance 1...',
    },
    'node-variance': {
      nodeId: 'node-variance',
      label: '方差线性放大到 d_k',
      plainWhy: '独立随机变量相加时，「方差」直接相加（Var = d_k），而「标准差（真实波动幅度）」等于 √d_k。',
      analogy: '🍎 生活比喻：醉汉走 100 步，平均偏离原点 √100 = 10 步，而不是 100 步。',
      sourceQuote: '数学直觉：标准差按平方根增长，直接决定输入 Softmax 的数值典型大小。',
    },
    'node-scale': {
      nodeId: 'node-scale',
      label: '核心魔法：÷ √d_k 缩放器',
      plainWhy: '为什么要除 √d_k 而不是除 d_k？因为除 d_k 会把方差缩成 1/d_k，所有词得分全糊在一起分不清重点。',
      analogy: '🍎 生活比喻：把五百分制折算回标准分，既防止高分垄断，又保留名次差异。',
      sourceQuote: 'Transformer 原论文 §3.2.1：To counteract this effect, we scale the dot products by 1/√d_k.',
    },
    'node-softmax': {
      nodeId: 'node-softmax',
      label: 'Softmax 概率分配与梯度存活区',
      plainWhy: 'Softmax 带有指数函数 e^x。分差达到几十时 e^30 与 e^0 差一万亿倍，模型反向传播梯度直接归零。',
      analogy: '🍎 生活比喻：极度偏心的裁判，只给第一名打 100 分，其余全给 0.0001 分并拒绝继续学习。',
      sourceQuote: '知乎高赞拆解：点积过大时 Softmax 处于平缓饱和区，Jacobi 矩阵趋于零矩阵。',
    },
  },
  quizCard: {
    prompt: '如果不除以 √d_k，而是手滑直接除以 d_k 本身，在维度 d_k = 512 时会发生什么？',
    options: [
      'A. 分数依然太大，Softmax 还是会垄断为 1 和 0',
      'B. 所有打分被压缩到几乎相等，注意力平均撒向每个词，失去聚焦能力',
      'C. 对结果没有任何影响，Softmax 会自动还原比例',
    ],
    correctIndex: 1,
    feedbackOk: '✅ 漂亮！除以 d_k 会把方差缩成 1/512，所有分数都挤在 0 附近，模型就看不出重点了。唯有 √d_k 是黄金平衡点。',
    feedbackWrong: '⚠️ 再想一步：标准差本来只放大了 √512 ≈ 22.6 倍，你却缩小了 512 倍，那每两个词的差距就几乎消失了。',
  },
}
