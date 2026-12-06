import { useEffect, useState } from 'react'
import { ChevronRight, Sparkles, X } from 'lucide-react'
import { createPortal } from 'react-dom'

export interface SpotlightStep {
  id: string
  targetId: string
  badge: string
  title: string
  description: string
  actionHint?: string
}

const STEPS: SpotlightStep[] = [
  {
    id: 'api',
    targetId: 'dock-api-btn',
    badge: '第 1 步 · 连接 AI 模型',
    title: '点「AI 引擎」，快速配置并测通你的模型',
    description:
      '支持智谱、DeepSeek、OpenAI、Anthropic 及本机 Ollama；配置保存在你的本地环境，也可随时进入完整设置微调。',
    actionHint: '可以现在配置模型，也可以稍后再连。',
  },
  {
    id: 'galaxy',
    targetId: 'galaxy-stage-anchor',
    badge: '第 2 步 · 按兴趣开启一节课',
    title: '滚轮拉近「知识星系」，点议题或输入问题直接开课',
    description:
      '远看是 4 个清爽星系，放大后可挑精选议题开讲，也可在顶部搜索框直接输入想学的内容，或上传 PDF 与知乎资料。',
  },
  {
    id: 'zen',
    targetId: 'zen-collapse-btn',
    badge: '第 3 步 · 随时切换纯净视野',
    title: '浮窗均可一键收缩，左侧悬停随时切换历史课程',
    description:
      '顶部船坞与讲课框支持一键收起，讲课框顶部还可上下拖拽放大字号，让你专注看清每一块板书。',
  },
]

interface SpotlightTourProps {
  open: boolean
  onClose: () => void
  onOpenApiModal: () => void
  hasApiKey: boolean
}

export function SpotlightTour({ open, onClose, onOpenApiModal, hasApiKey }: SpotlightTourProps) {
  const [stepIndex, setStepIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const step = STEPS[stepIndex]

  useEffect(() => {
    if (!open) return
    setStepIndex(0)
  }, [open])

  useEffect(() => {
    if (!open) return
    const update = () => {
      const el = document.querySelector(`[data-tour-id="${step.targetId}"]`)
      if (el) {
        setRect(el.getBoundingClientRect())
      } else {
        setRect(null)
      }
    }
    update()
    const timer = window.setTimeout(update, 160)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open, step.targetId])

  if (!open) return null

  const pad = 10
  const hole = rect
    ? {
        x: Math.max(8, rect.left - pad),
        y: Math.max(8, rect.top - pad),
        w: rect.width + pad * 2,
        h: rect.height + pad * 2,
        r: Math.min(24, (rect.height + pad * 2) / 2),
      }
    : {
        x: window.innerWidth / 2 - 180,
        y: window.innerHeight / 2 - 120,
        w: 360,
        h: 240,
        r: 28,
      }

  // Position tooltip card cleanly without overlapping the hole
  const placeBelow = hole.y < window.innerHeight * 0.45
  const cardTop = placeBelow
    ? Math.min(window.innerHeight - 250, hole.y + hole.h + 18)
    : Math.max(24, hole.y - 235)
  const cardLeft = Math.min(
    Math.max(20, hole.x + hole.w / 2 - 200),
    window.innerWidth - 420
  )

  return createPortal(
    <div className="fixed inset-0 z-[70] select-none" role="dialog" aria-modal="true" aria-label="新手聚光引导">
      {/* Dark overlay with crisp SVG cutout */}
      <svg className="pointer-events-auto fixed inset-0 h-full w-full" onClick={onClose}>
        <defs>
          <mask id="spotlight-mask">
            <rect width="100%" height="100%" fill="white" />
            <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={hole.r} fill="black" />
          </mask>
        </defs>
        <rect
          width="100%"
          height="100%"
          fill="rgba(4, 8, 18, 0.76)"
          mask="url(#spotlight-mask)"
          className="transition-all duration-300"
        />
        <rect
          x={hole.x}
          y={hole.y}
          width={hole.w}
          height={hole.h}
          rx={hole.r}
          fill="none"
          stroke="rgba(56, 189, 248, 0.85)"
          strokeWidth="2"
          className="transition-all duration-300"
        />
      </svg>

      {/* Floating frosted instruction card */}
      <div
        style={{ top: cardTop, left: cardLeft }}
        className="pointer-events-auto fixed z-[71] w-[400px] max-w-[calc(100vw-32px)] rounded-3xl border border-white/20 bg-slate-900/90 p-5 text-slate-100 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl transition-all duration-300"
      >
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-300 border border-sky-400/25">
            <Sparkles className="size-3.5" />
            {step.badge}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1 text-slate-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
            aria-label="跳过引导"
          >
            <X className="size-4" />
          </button>
        </div>

        <h3 className="text-base font-semibold leading-snug text-white">{step.title}</h3>
        <p className="mt-2 text-xs leading-relaxed text-slate-300">{step.description}</p>
        {step.actionHint && (
          <p className="mt-2 rounded-xl bg-white/5 px-3 py-1.5 text-[11px] text-sky-200/90 border border-white/10">
            {step.actionHint}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === stepIndex ? 'w-6 bg-sky-400' : 'w-1.5 bg-white/25 hover:bg-white/45'
                }`}
                aria-label={`跳到第 ${idx + 1} 步`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {step.id === 'api' && !hasApiKey && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onOpenApiModal()
                }}
                className="rounded-full border border-sky-400/40 bg-sky-500/25 px-3 py-1.5 text-xs font-medium text-sky-100 transition hover:bg-sky-500/40 cursor-pointer"
              >
                打开水滴连 API
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-2.5 py-1.5 text-xs text-slate-400 transition hover:text-white cursor-pointer"
            >
              先逛逛
            </button>
            <button
              type="button"
              onClick={() => {
                if (stepIndex < STEPS.length - 1) setStepIndex(i => i + 1)
                else onClose()
              }}
              className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-900 shadow-sm transition hover:bg-sky-50 cursor-pointer"
            >
              {stepIndex < STEPS.length - 1 ? '下一步' : '开始探索'}
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  )
}
