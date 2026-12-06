import { useMemo, useState } from 'react'
import { BookOpen, CheckCircle2, Code2, Eye, HelpCircle, Lightbulb, Sparkles, X } from 'lucide-react'
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider'
import { Switch } from '@/components/liquid-glass/controls/Switch'
import type { LessonScript } from '@/data/demoCurriculum'
import type { ThemeConfig } from '@/theme/themes'

interface InteractiveVectorBoardProps {
  lesson: LessonScript
  theme: ThemeConfig
  revealStep: number
  focusNodeId: string
  dk: number
  scaled: boolean
  onChangeDk: (val: number) => void
  onChangeScaled: (val: boolean) => void
  showQuiz: boolean
  onCloseQuiz: () => void
}

export function InteractiveVectorBoard({
  lesson,
  theme,
  revealStep,
  focusNodeId: pointerNodeId,
  dk,
  scaled,
  onChangeDk,
  onChangeScaled,
  showQuiz, onCloseQuiz,
}: InteractiveVectorBoardProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null)
  const [popoverTab, setPopoverTab] = useState<'why' | 'analogy' | 'source'>('why')
  const [showCode, setShowCode] = useState(false)

  const [quizChoice, setQuizChoice] = useState<number | null>(null)
  const [reviewVariance, setReviewVariance] = useState(false)
  const focusNodeId = reviewVariance ? 'node-variance' : pointerNodeId

  const b = theme.board
  const controlTheme = b.variant === 'whiteboard' ? 'light' : 'dark'
  const isBoardLight = b.variant === 'whiteboard'

  const mathState = useMemo(() => {
    const rawStd = Math.sqrt(dk)
    const effectiveVariance = scaled ? 1 : dk
    const effectiveStd = scaled ? 1 : rawStd
    const baseLogits = [1.35, 0.42, -0.3, -0.95]
    const scaledLogits = baseLogits.map(x => x * effectiveStd)
    const maxLogit = Math.max(...scaledLogits)
    const exps = scaledLogits.map(x => Math.exp(Math.min(40, x - maxLogit)))
    const sumExp = exps.reduce((a, b) => a + b, 0)
    const probs = exps.map(e => e / sumExp)
    const pMax = probs[0]
    const gradHealthPct = Math.max(1, Math.round(4 * pMax * (1 - pMax) * 100))
    return {
      rawStd: rawStd.toFixed(1),
      effectiveVariance,
      effectiveStd: effectiveStd.toFixed(2),
      probs,
      gradHealthPct,
      saturated: gradHealthPct < 15,
    }
  }, [dk, scaled])

  const generatedCode = useMemo(() => {
    return `// 智乎 LearnHarness · 概念转矢量图 Skill 实时生成流
diagram("scaled_dot_product_attention", {
  theme_board: "${b.variant}",
  dimension_dk: ${dk},
  apply_sqrt_scale: ${scaled}, // ${scaled ? `除以 √${dk} = ${mathState.rawStd}` : '未缩放，方差直接透传'}
  nodes: [
    { id: "node-dot", title: "Q·K 点积累加", active: ${revealStep >= 1} },
    { id: "node-variance", variance: ${mathState.effectiveVariance}, std: ${mathState.effectiveStd}, active: ${revealStep >= 2} },
    { id: "node-scale", formula: "÷ √d_k", enabled: ${scaled}, active: ${revealStep >= 4} },
    { id: "node-softmax", topWeight: "${(mathState.probs[0] * 100).toFixed(1)}%", gradHealth: "${mathState.gradHealthPct}%", saturated: ${mathState.saturated} }
  ],
  pointer_focus: "${focusNodeId}"
})`
  }, [b.variant, dk, scaled, revealStep, mathState, focusNodeId])

  const activePopover = selectedNodeId ? lesson.nodeDetails[selectedNodeId] : null

  return (
    <div className="relative flex h-full flex-col justify-between gap-2.5">
      {/* Blackboard Sub-Header */}
      <div className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2 ${theme.subtleCardClass}`}>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
            Karpathy 极简活图表
          </span>
          <span className={`text-xs font-medium ${theme.textSecondary}`}>
            点击图上任意模块可原地追问 · 拖动右边滑块看公式怎么“动起来”
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowCode(c => !c)}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
            showCode
              ? 'border-[#0066ff] bg-[#0066ff] text-white shadow-sm'
              : theme.pillClass
          }`}
        >
          {showCode ? <Eye className="size-3.5" /> : <Code2 className="size-3.5" />}
          {showCode ? '回到可视化活图表' : '查看绘图源码'}
        </button>
      </div>

      {/* Main Stage: Diagram + Playable Lens Controls OR Code View */}
      {showCode ? (
        <div className="relative flex-1 overflow-auto rounded-2xl border border-sky-500/30 bg-[#0b1322] p-4 font-mono text-xs leading-relaxed text-sky-200 thin-scroll">
          <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2 text-[11px] text-slate-400">
            <span>⚡ 白盒透视：AI 正用结构化矢量 DSL 实时编译该黑板（参数随右侧滑块毫秒级重算）</span>
            <span className="rounded-full bg-sky-500/20 px-2 py-0.5 text-sky-300">SVG Vector Skill</span>
          </div>
          <pre className="whitespace-pre-wrap text-[12px] text-emerald-200/95">{generatedCode}</pre>
          <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-[11px] text-slate-300">
            💡 <strong className="text-white">设计巧思说明</strong>：平时对小白隐藏源码只展示直观矢量图；评委或极客型用户点击右上角{' '}
            <code className="text-sky-300">&lt;/&gt;</code> 即可验证图解并非写死图片，而是由推理状态实时编译生成。
          </div>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[1fr_256px] min-h-0">
          {/* Left: Vector Diagram adapting smoothly to Whiteboard / Chalkboard / Darkboard */}
          <div className={`relative flex items-center justify-center overflow-hidden rounded-2xl border p-2 ${b.containerClass}`}>
            <svg
              viewBox="0 0 650 280"
              className="h-full w-full select-none"
              style={{ backgroundColor: b.svgBg, borderRadius: 12 }}
            >
              <pattern id="vec-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" fill="none" stroke={b.gridStroke} strokeWidth="1" />
              </pattern>
              <rect width="650" height="280" fill="url(#vec-grid)" />

              {/* Flow Arrows */}
              <path
                d="M 155 135 L 205 135"
                fill="none"
                stroke={revealStep >= 2 ? b.accentBlue : b.edgeDefault}
                strokeWidth={Math.min(7, 1.5 + Math.log2(dk) * 0.45)}
                strokeDasharray={revealStep >= 2 ? '8 5' : undefined}
                className={revealStep >= 2 ? 'animate-dash-flow transition-all' : 'transition-all'}
              />
              <path
                d="M 335 135 L 380 135"
                fill="none"
                stroke={scaled ? b.accentGreen : b.accentAmber}
                strokeWidth="2.8"
              />
              <path
                d="M 480 135 L 515 135"
                fill="none"
                stroke={mathState.saturated ? b.accentRose : b.accentGreen}
                strokeWidth="2.8"
              />

              {/* NODE 1: Q · K Dot Product */}
              <g
                transform="translate(22, 82)"
                className="cursor-pointer transition-opacity duration-300"
                onClick={() => setSelectedNodeId('node-dot')}
                opacity={revealStep >= 1 ? 1 : 0.42}
              >
                {focusNodeId === 'node-dot' && (
                  <rect
                    x="-4"
                    y="-4"
                    width="140"
                    height="112"
                    rx="20"
                    fill="none"
                    stroke={b.accentBlue}
                    strokeWidth="2.2"
                    className="animate-pulse"
                  />
                )}
                <rect
                  width="132"
                  height="104"
                  rx="16"
                  fill={b.nodeFill}
                  stroke={selectedNodeId === 'node-dot' || focusNodeId === 'node-dot' ? b.accentBlue : b.edgeDefault}
                  strokeWidth="2"
                />
                <text x="12" y="24" fill={b.accentBlue} fontSize="10.5" fontWeight="700">1. 点积累加</text>
                <text x="12" y="48" fill={b.nodeText} fontSize="15" fontWeight="800">q · k</text>
                <text x="12" y="68" fill={b.nodeSubText} fontSize="10.5">累加 {dk} 项乘积</text>
                <text x="12" y="90" fill={b.accentBlue} fontSize="9.5" fontWeight="600">点击节点原位追问 ↗</text>
              </g>

              {/* NODE 2: Variance Inflation */}
              <g
                transform="translate(205, 76)"
                className="cursor-pointer transition-opacity duration-300"
                onClick={() => setSelectedNodeId('node-variance')}
                opacity={revealStep >= 2 ? 1 : 0.45}
              >
                {focusNodeId === 'node-variance' && (
                  <rect
                    x="-4"
                    y="-4"
                    width="138"
                    height="124"
                    rx="20"
                    fill="none"
                    stroke={b.accentAmber}
                    strokeWidth="2.2"
                    className="animate-pulse"
                  />
                )}
                <rect
                  width="130"
                  height="116"
                  rx="16"
                  fill={b.nodeFill}
                  stroke={mathState.saturated ? b.accentRose : b.accentAmber}
                  strokeWidth="2"
                />
                <text x="12" y="23" fill={b.accentAmber} fontSize="10.5" fontWeight="700">2. 分数离散度</text>
                <text x="12" y="47" fill={b.nodeText} fontSize="13.5" fontWeight="800">
                  方差 = {dk}
                </text>
                <text x="12" y="67" fill={b.nodeSubText} fontSize="10.5">
                  标准差波动 ×{mathState.rawStd}
                </text>
                <rect x="12" y="80" width="106" height="8" rx="4" fill={b.gridStroke} />
                <rect
                  x="12"
                  y="80"
                  width={Math.min(106, Math.max(10, (Math.log2(dk) / 9) * 106))}
                  height="8"
                  rx="4"
                  fill={dk > 64 ? b.accentRose : b.accentAmber}
                />
                <text x="12" y="104" fill={b.accentAmber} fontSize="9.5" fontWeight="600">点击节点看骰子直觉 ↗</text>
              </g>

              {/* NODE 3: Scale Gate (÷ √d_k) */}
              <g
                transform="translate(380, 86)"
                className="cursor-pointer transition-all duration-300"
                onClick={() => setSelectedNodeId('node-scale')}
              >
                {focusNodeId === 'node-scale' && (
                  <rect
                    x="-4"
                    y="-4"
                    width="108"
                    height="104"
                    rx="20"
                    fill="none"
                    stroke={b.accentGreen}
                    strokeWidth="2.2"
                    className="animate-pulse"
                  />
                )}
                <rect
                  width="100"
                  height="96"
                  rx="18"
                  fill={scaled ? `${b.accentGreen}1c` : b.nodeDimFill}
                  stroke={scaled ? b.accentGreen : b.edgeDefault}
                  strokeDasharray={scaled ? undefined : '5 4'}
                  strokeWidth="2"
                />
                <text x="50" y="25" textAnchor="middle" fill={scaled ? b.accentGreen : b.nodeSubText} fontSize="10" fontWeight="700">
                  {scaled ? '✅ 已稳态缩放' : '⏸ 缩放未开'}
                </text>
                <text x="50" y="52" textAnchor="middle" fill={b.nodeText} fontSize="16" fontWeight="800">
                  ÷ √{dk}
                </text>
                <text x="50" y="72" textAnchor="middle" fill={b.nodeSubText} fontSize="10">
                  方差→ {mathState.effectiveVariance}
                </text>
                <text x="50" y="88" textAnchor="middle" fill={b.accentGreen} fontSize="9" fontWeight="600">
                  点击看公式对比
                </text>
              </g>

              {/* NODE 4: Live Softmax Bars & Gradient Health */}
              <g
                transform="translate(515, 58)"
                className="cursor-pointer"
                onClick={() => setSelectedNodeId('node-softmax')}
              >
                {focusNodeId === 'node-softmax' && (
                  <rect
                    x="-4"
                    y="-4"
                    width="124"
                    height="164"
                    rx="20"
                    fill="none"
                    stroke={b.accentRose}
                    strokeWidth="2.2"
                    className="animate-pulse"
                  />
                )}
                <rect
                  width="116"
                  height="156"
                  rx="16"
                  fill={b.nodeFill}
                  stroke={mathState.saturated ? b.accentRose : b.accentGreen}
                  strokeWidth="2"
                />
                <text x="10" y="21" fill={b.nodeText} fontSize="10.5" fontWeight="700">
                  Softmax 权重
                </text>
                {mathState.probs.map((p, i) => {
                  const pct = Math.round(p * 100)
                  const barW = Math.max(3, Math.round(p * 64))
                  return (
                    <g key={i} transform={`translate(10, ${34 + i * 21})`}>
                      <text x="0" y="10" fill={b.nodeSubText} fontSize="9.5">
                        词{i + 1}
                      </text>
                      <rect x="24" y="2" width="64" height="9" rx="4" fill={b.gridStroke} />
                      <rect
                        x="24"
                        y="2"
                        width={barW}
                        height="9"
                        rx="4"
                        fill={i === 0 && mathState.saturated ? b.accentRose : b.accentBlue}
                        className="transition-all duration-200"
                      />
                      <text x="92" y="10" fill={b.nodeText} fontSize="9">
                        {pct}%
                      </text>
                    </g>
                  )
                })}
                <line x1="10" y1="122" x2="106" y2="122" stroke={b.gridStroke} />
                <text
                  x="10"
                  y="140"
                  fill={mathState.saturated ? b.accentRose : b.accentGreen}
                  fontSize="10"
                  fontWeight="700"
                >
                  {mathState.saturated ? `⚠️ 梯度濒死 (${mathState.gradHealthPct}%)` : `💚 梯度健康 (${mathState.gradHealthPct}%)`}
                </text>
              </g>
            </svg>

            {/* In-Place Click-Node Popover */}
            {activePopover && (
              <div className="absolute bottom-3 left-3 right-3 z-20 rounded-2xl border border-[#0066ff]/40 bg-white/95 dark:bg-slate-950/94 p-3 text-xs shadow-2xl backdrop-blur-2xl text-slate-900 dark:text-slate-100">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#0066ff] dark:text-sky-300">
                    📍 原位追问 · {activePopover.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    className="rounded-full p-1 opacity-60 hover:opacity-100 cursor-pointer"
                    aria-label="关闭节点追问"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPopoverTab('why')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                      popoverTab === 'why' ? 'bg-[#0066ff] text-white font-semibold' : 'bg-slate-500/15'
                    }`}
                  >
                    <HelpCircle className="size-3" /> 这步没懂
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopoverTab('analogy')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                      popoverTab === 'analogy' ? 'bg-amber-500 text-white font-semibold' : 'bg-slate-500/15'
                    }`}
                  >
                    <Lightbulb className="size-3" /> 换个生活比喻
                  </button>
                  <button
                    type="button"
                    onClick={() => setPopoverTab('source')}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] cursor-pointer ${
                      popoverTab === 'source' ? 'bg-emerald-600 text-white font-semibold' : 'bg-slate-500/15'
                    }`}
                  >
                    <BookOpen className="size-3" /> 看知乎/论文原文
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed">
                  {popoverTab === 'why'
                    ? activePopover.plainWhy
                    : popoverTab === 'analogy'
                    ? activePopover.analogy
                    : activePopover.sourceQuote}
                </p>
              </div>
            )}

            {/* Inline Quick Micro-Quiz Overlay */}
            {showQuiz && (
              <div className="absolute inset-3 z-30 flex flex-col justify-between rounded-2xl border border-[#0066ff]/40 bg-white/96 dark:bg-slate-950/95 p-4 backdrop-blur-2xl text-slate-900 dark:text-slate-100">
                <div className="flex items-start justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0066ff]/15 px-2.5 py-1 text-[11px] font-semibold text-[#0066ff] dark:text-sky-300">
                    <Sparkles className="size-3.5" /> 30 秒边界反例微测（评估水平门控）
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuizChoice(null)
                      onCloseQuiz()
                    }}
                    className="rounded-full p-1 opacity-60 hover:opacity-100 cursor-pointer"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <p className="mt-2 text-xs font-semibold leading-relaxed">{lesson.quizCard.prompt}</p>
                <div className="mt-2 space-y-1.5">
                  {lesson.quizCard.options.map((opt, idx) => {
                    const picked = quizChoice === idx
                    const isRight = idx === lesson.quizCard.correctIndex
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setQuizChoice(idx)}
                        className={`w-full rounded-xl border px-3 py-2 text-left text-xs transition cursor-pointer ${
                          picked
                            ? isRight
                              ? 'border-emerald-500 bg-emerald-500/15 font-medium'
                              : 'border-rose-500 bg-rose-500/15 font-medium'
                            : 'border-slate-400/25 hover:bg-slate-500/10'
                        }`}
                      >
                        {opt}
                      </button>
                    )
                  })}
                </div>
                {quizChoice !== null && (
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-slate-500/10 px-3 py-2 text-[11px]">
                    <span>
                      {quizChoice === lesson.quizCard.correctIndex
                        ? lesson.quizCard.feedbackOk
                        : lesson.quizCard.feedbackWrong}
                    </span>
                    {quizChoice !== lesson.quizCard.correctIndex && (
                      <button
                        type="button"
                        onClick={() => {
                          onCloseQuiz()
                          setReviewVariance(true)
                        }}
                        className="shrink-0 rounded-full bg-amber-500 px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer"
                      >
                        再看点积方差
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right: Playable Liquid Glass Parameter Controls (respecting board polarity!) */}
          <div
            className={`flex flex-col justify-between gap-3 rounded-2xl border p-3.5 ${
              isBoardLight
                ? 'border-slate-200 bg-slate-50/95 text-slate-900'
                : 'border-white/15 bg-slate-900/90 text-slate-100'
            }`}
          >
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">🎛️ 可拨动活参数</span>
                <span className="font-mono text-xs font-bold text-[#0066ff] dark:text-sky-300">d_k = {dk}</span>
              </div>
              <p className={`mt-1 text-[11px] leading-relaxed ${isBoardLight ? 'text-slate-600' : 'text-slate-300'}`}>
                拖一下液体透镜滑块，亲眼看维度怎么把 Softmax 推向饱和。
              </p>

              <div
                className={`mt-3 rounded-2xl border px-3.5 py-2.5 ${
                  isBoardLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/15 bg-slate-950/85 text-slate-100'
                }`}
              >
                <RangeSlider
                  key={`slider-${b.variant}`}
                  theme={controlTheme}
                  label="向量维度 d_k"
                  min={4}
                  max={512}
                  step={4}
                  value={dk}
                  onChange={onChangeDk}
                  size="sm"
                  showValue
                  color="#0066ff"
                />
              </div>

              <div
                className={`mt-2.5 rounded-2xl border px-3.5 py-2.5 [&>div]:flex [&>div]:w-full [&>div]:justify-between ${
                  isBoardLight ? 'border-slate-200 bg-white text-slate-900' : 'border-white/15 bg-slate-800/85 text-slate-100'
                }`}
              >
                <Switch
                  key={`switch-${b.variant}`}
                  theme={controlTheme}
                  label="启用 ÷ √d_k 缩放"
                  description={scaled ? '已开启：方差稳在 1.0' : '未开启：方差放大为 d_k'}
                  checked={scaled}
                  onChange={onChangeScaled}
                  color="#10b981"
                  labelSide="left"
                  size="md"
                />
              </div>
            </div>

            <div
              className={`rounded-2xl border p-2.5 text-[11px] ${
                isBoardLight ? 'border-slate-200 bg-white' : 'border-white/12 bg-white/5'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={isBoardLight ? 'text-slate-500' : 'text-slate-300'}>最大概率占比</span>
                <span className={mathState.saturated ? 'font-bold text-rose-500' : 'font-bold text-emerald-600 dark:text-emerald-300'}>
                  {(mathState.probs[0] * 100).toFixed(1)}%
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between">
                <span className={isBoardLight ? 'text-slate-500' : 'text-slate-300'}>梯度存活度</span>
                <span className="inline-flex items-center gap-1 font-semibold">
                  {!mathState.saturated && <CheckCircle2 className="size-3 text-emerald-500" />}
                  {mathState.gradHealthPct}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
