import { ArrowRight, CheckCircle2, Compass, Play, RotateCcw, Sparkles } from 'lucide-react'
import type { LessonScript } from '@/data/demoCurriculum'
import type { ThemeConfig } from '@/theme/themes'

interface DynamicRouteMapBoardProps {
  lesson: Pick<LessonScript, 'pedagogySteps'|'loopbackEdge'|'bypassEdge'|'pedagogyStrategyName'|'learnerDiagnosis'>
  actionable?: boolean
  theme: ThemeConfig
  activePedagogyNodeId: string
  loopCount: number
  branchTriggered: boolean
  onAdvancePedagogyStep: () => void
  onTriggerLoopback: () => void
  onGoToBoard: () => void
}

const KIND_LABELS = {
  feynman: '费曼法',
  assess: '水平评估',
  probe: '追问探底',
  teach: '靶向教学',
  practice: '变式练题',
} as const

export function DynamicRouteMapBoard({
  lesson, actionable = true,
  theme,
  activePedagogyNodeId,
  loopCount,
  branchTriggered,
  onAdvancePedagogyStep,
  onTriggerLoopback,
  onGoToBoard,
}: DynamicRouteMapBoardProps) {
  const b = theme.board
  const steps = lesson.pedagogySteps
  const activeIndex = Math.max(
    0,
    steps.findIndex(s => s.id === activePedagogyNodeId)
  )

  const fromIdx = Math.max(0, steps.findIndex(s => s.id === lesson.loopbackEdge.fromStepId))
  const toIdx = Math.max(0, steps.findIndex(s => s.id === lesson.loopbackEdge.toStepId))
  const bypassFromIdx = Math.max(0, steps.findIndex(s => s.id === lesson.bypassEdge.fromStepId))
  const bypassToIdx = Math.max(0, steps.findIndex(s => s.id === lesson.bypassEdge.toStepId))

  const xOf = (idx: number) => 96 + idx * 172
  const cy = 152

  return (
    <div className="flex h-full flex-col justify-between gap-2.5">
      {/* Top Strategy Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-2.5 ${theme.subtleCardClass}`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
              style={{ backgroundColor: `${b.accentBlue}22`, color: b.accentBlue }}
            >
              <Compass className="size-3" />
              第 0 页 · 教学策略闭环图
            </span>
            <span className={`text-xs font-bold ${theme.textPrimary}`}>{lesson.pedagogyStrategyName}</span>
            {branchTriggered ? (
              <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300 border border-amber-500/35">
                ↺ 已补充讲解 {loopCount} 次
              </span>
            ) : (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                实时游标：第 {activeIndex + 1}/{steps.length} 教学环节
              </span>
            )}
          </div>
          <p className={`mt-1 text-[11px] ${theme.textMuted}`}>{lesson.learnerDiagnosis}</p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!actionable} onClick={onAdvancePedagogyStep}
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${theme.pillClass}`}
          >
            <Play className="size-3" />
            继续讲课
          </button>
          <button
            type="button"
            disabled={!actionable} onClick={onTriggerLoopback}
            className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-500/18 px-3 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-200 transition hover:bg-amber-500/28 cursor-pointer"
          >
            <RotateCcw className="size-3.5" />
            没太懂，换个例子
          </button>
          <button
            type="button"
            onClick={onGoToBoard}
            className="inline-flex items-center gap-1 rounded-full bg-[#0066ff] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:brightness-110 cursor-pointer"
          >
            切到第 1 页活黑板 <ArrowRight className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Main Pedagogical Closed-Loop State Machine SVG */}
      <div
        className={`relative flex min-h-0 flex-1 flex-col justify-between overflow-hidden rounded-2xl border p-3 ${b.containerClass}`}
      >
        <div className="min-h-0 flex-1">
          <svg
            viewBox={`0 0 ${Math.max(880, xOf(steps.length - 1) + 90)} 315`}
            className="h-full w-full select-none"
            style={{ backgroundColor: b.svgBg, borderRadius: 12 }}
          >
            <defs>
              <marker id="arrow-fwd" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill={b.accentBlue} />
              </marker>
              <marker id="arrow-loop" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill={b.accentAmber} />
              </marker>
              <marker id="arrow-bypass" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 0 1 L 8 5 L 0 9 z" fill={b.accentGreen} />
              </marker>
            </defs>

            {/* Clean grid */}
            <pattern id="pedagogy-grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M 32 0 L 0 0 0 32" fill="none" stroke={b.gridStroke} strokeWidth="1" />
            </pattern>
            <rect width="880" height="315" fill="url(#pedagogy-grid)" />

            {/* Upper Bypass Arc (Expert Reversal Skip) */}
            {bypassFromIdx >= 0 && bypassToIdx > bypassFromIdx && (
              <g>
                <path
                  d={`M ${xOf(bypassFromIdx)} ${cy - 44} C ${xOf(bypassFromIdx) + 60} 34, ${
                    xOf(bypassToIdx) - 60
                  } 34, ${xOf(bypassToIdx)} ${cy - 44}`}
                  fill="none"
                  stroke={b.accentGreen}
                  strokeOpacity={0.55}
                  strokeWidth="2"
                  strokeDasharray="6 5"
                  markerEnd="url(#arrow-bypass)"
                />
                <rect
                  x={(xOf(bypassFromIdx) + xOf(bypassToIdx)) / 2 - 115}
                  y="24"
                  width="230"
                  height="22"
                  rx="11"
                  fill={b.nodeFill}
                  stroke={b.accentGreen}
                  strokeOpacity={0.65}
                  strokeWidth="1"
                />
                <text
                  x={(xOf(bypassFromIdx) + xOf(bypassToIdx)) / 2}
                  y="39"
                  textAnchor="middle"
                  fill={b.accentGreen}
                  fontSize="10.5"
                  fontWeight="700"
                >
                  {lesson.bypassEdge.label}
                </text>
              </g>
            )}

            {/* Main Forward Flow Arrows between steps */}
            {steps.slice(0, -1).map((s, idx) => {
              const x1 = xOf(idx) + (s.isGate ? 58 : 66)
              const nextIsGate = steps[idx + 1]?.isGate
              const x2 = xOf(idx + 1) - (nextIsGate ? 62 : 70)
              const passed = idx < activeIndex
              return (
                <line
                  key={s.id + '-fwd'}
                  x1={x1}
                  y1={cy}
                  x2={x2}
                  y2={cy}
                  stroke={passed ? b.accentGreen : b.accentBlue}
                  strokeOpacity={passed ? 0.9 : 0.45}
                  strokeWidth={passed ? 3 : 2.2}
                  markerEnd="url(#arrow-fwd)"
                />
              )
            })}

            {/* Prominent Lower Loopback Arc (Assessment Failure -> Remediate Earlier Step!) */}
            {fromIdx >= 0 && toIdx >= 0 && (
              <g>
                <path
                  d={`M ${xOf(fromIdx)} ${cy + 48} C ${xOf(fromIdx) - 35} 266, ${xOf(toIdx) + 35} 266, ${xOf(
                    toIdx
                  )} ${cy + 48}`}
                  fill="none"
                  stroke={b.accentAmber}
                  strokeOpacity={branchTriggered ? 1 : 0.65}
                  strokeWidth={branchTriggered ? 3.5 : 2.4}
                  strokeDasharray="8 5"
                  className="animate-dash-flow"
                  markerEnd="url(#arrow-loop)"
                />
                <rect
                  x={(xOf(fromIdx) + xOf(toIdx)) / 2 - 178}
                  y="246"
                  width="356"
                  height="26"
                  rx="13"
                  fill={b.nodeFill}
                  stroke={b.accentAmber}
                  strokeWidth={branchTriggered ? 2 : 1.2}
                />
                <text
                  x={(xOf(fromIdx) + xOf(toIdx)) / 2}
                  y="263"
                  textAnchor="middle"
                  fill={b.accentAmber}
                  fontSize="11"
                  fontWeight="700"
                >
                  {lesson.loopbackEdge.label}
                </text>
              </g>
            )}

            {/* Pedagogical State Nodes (Rounded Cards & Diamond Assessment Gates) */}
            {steps.map((node, idx) => {
              const cx = xOf(idx)
              const isActive = idx === activeIndex
              const isDone = idx < activeIndex
              const accent =
                node.kind === 'assess'
                  ? b.accentAmber
                  : node.kind === 'feynman'
                  ? b.accentBlue
                  : node.kind === 'probe'
                  ? b.accentRose
                  : b.accentGreen

              return (
                <g key={node.id} transform={`translate(${cx}, ${cy})`}>
                  {/* Active Glowing Halo */}
                  {isActive && (
                    <circle
                      cx="0"
                      cy="0"
                      r="56"
                      fill="none"
                      stroke={accent}
                      strokeWidth="2.2"
                      strokeOpacity="0.6"
                      className="animate-pulse"
                    />
                  )}

                  {node.isGate ? (
                    /* Diamond Assessment Gate ◇ */
                    <g>
                      <polygon
                        points="0,-48 64,0 0,48 -64,0"
                        fill={b.nodeFill}
                        stroke={isActive ? accent : isDone ? b.accentGreen : b.edgeDefault}
                        strokeWidth={isActive ? 3 : 1.8}
                      />
                      <text
                        x="0"
                        y="-8"
                        textAnchor="middle"
                        fill={accent}
                        fontSize="10"
                        fontWeight="800"
                      >
                        {KIND_LABELS[node.kind]}
                      </text>
                      <text
                        x="0"
                        y="8"
                        textAnchor="middle"
                        fill={b.nodeText}
                        fontSize="11.5"
                        fontWeight="800"
                      >
                        {node.title.replace('◇ ', '')}
                      </text>
                      <text
                        x="0"
                        y="24"
                        textAnchor="middle"
                        fill={b.nodeSubText}
                        fontSize="9"
                      >
                        {node.mechanismTag}
                      </text>
                    </g>
                  ) : (
                    /* Pedagogical Step Card */
                    <g>
                      <rect
                        x="-68"
                        y="-44"
                        width="136"
                        height="88"
                        rx="18"
                        fill={b.nodeFill}
                        stroke={isActive ? accent : isDone ? b.accentGreen : b.edgeDefault}
                        strokeWidth={isActive ? 3 : 1.6}
                      />
                      <text
                        x="0"
                        y="-22"
                        textAnchor="middle"
                        fill={accent}
                        fontSize="10"
                        fontWeight="700"
                      >
                        0{node.step} · {KIND_LABELS[node.kind]}
                      </text>
                      <text
                        x="0"
                        y="-2"
                        textAnchor="middle"
                        fill={b.nodeText}
                        fontSize="12.5"
                        fontWeight="800"
                      >
                        {node.title}
                      </text>
                      <text
                        x="0"
                        y="16"
                        textAnchor="middle"
                        fill={b.nodeSubText}
                        fontSize="9.5"
                      >
                        {node.subtitle.slice(0, 12)}
                      </text>
                      <text
                        x="0"
                        y="31"
                        textAnchor="middle"
                        fill={b.nodeSubText}
                        fontSize="9"
                      >
                        [{node.mechanismTag}]
                      </text>
                    </g>
                  )}

                  {/* Live Flowing Cursor Pill */}
                  {isActive && (
                    <g transform="translate(0, -58)">
                      <rect x="-34" y="-11" width="68" height="20" rx="10" fill={accent} />
                      <text x="0" y="2.5" textAnchor="middle" fill="#ffffff" fontSize="9.5" fontWeight="800">
                        ● 当前环节
                      </text>
                    </g>
                  )}
                </g>
              )
            })}
          </svg>
        </div>

        {/* Bottom Legend */}
        <div
          className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-t pt-2 px-2 text-[11px]"
          style={{ borderColor: b.gridStroke, color: b.nodeSubText }}
        >
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="size-3.5" style={{ color: b.accentGreen }} />
              实线前进：随互动进度实时推动教学环节游标
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles className="size-3.5" style={{ color: b.accentAmber }} />
              虚线 ↺ 表示遇到难点时回顾相关内容
            </span>
          </div>
          <span className="font-semibold" style={{ color: b.accentBlue }}>
            {branchTriggered ? lesson.loopbackEdge.replanDesc : `当前策略：${lesson.pedagogyStrategyName}`}
          </span>
        </div>
      </div>
    </div>
  )
}
