import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Compass, Flame, RotateCcw, Sparkles, ZoomIn, ZoomOut } from 'lucide-react'
import { GlassCard, GlassTabs } from '@/components/liquid-glass'
import { GlassSearch, type GlassSearchLayer } from '@/components/liquid-glass/glass-search'
import { toast } from '@/components/liquid-glass/glass-toast'
import type {GalaxyCluster, TopicNode} from '@/data/demoCurriculum'
import {searchZhihu, type ZhihuMaterial} from '@/app/connection'
import type { ThemeConfig } from '@/theme/themes'

interface KnowledgeGalaxyViewProps {
  theme: ThemeConfig
  onEnterTopic: (topic: TopicNode, triggerEl?: HTMLElement | null) => void
  onOpenCustomTopic: (customQuestion: string, triggerEl?: HTMLElement | null) => void
  galaxies: GalaxyCluster[]
  teacher: string
  cliAvailable: boolean
  busy: boolean
  onSetup: (material?: ZhihuMaterial)=>void
  onDemo: ()=>void
}

export function KnowledgeGalaxyView({
  theme,
  onEnterTopic,
  onOpenCustomTopic,
  galaxies: GALAXIES, teacher, cliAvailable, busy, onSetup, onDemo,
}: KnowledgeGalaxyViewProps) {
  const [zoom, setZoom] = useState(1.0)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [focusedGalaxyId, setFocusedGalaxyId] = useState<string>('ai')
  const [selectedTopicId, setSelectedTopicId] = useState<string>('attention-scale')
  const [searchQuery, setSearchQuery] = useState('')
  const dragging = useRef<{ x: number; y: number; startPanX: number; startPanY: number } | null>(null)

  const zoomTier = zoom < 1.55 ? 'macro' : zoom < 2.2 ? 'meso' : 'micro'
  const showTopics = zoom >= 1.48
  const allTopics = useMemo(() => GALAXIES.flatMap(g => g.topics), [GALAXIES])
  const searchHits = useRef(new Map<string, ZhihuMaterial>())
  const mapRoot = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = mapRoot.current
    const wheel = (e: WheelEvent) => {
      if ((e.target as Element).closest('input, [role=listbox]') || e.ctrlKey) return
      e.preventDefault()
      setZoom(prev => Math.min(2.8, Math.max(.85, prev - e.deltaY * .0018)))
    }
    el?.addEventListener('wheel', wheel, {passive:false})
    return () => el?.removeEventListener('wheel', wheel)
  }, [])

  const searchLayers: GlassSearchLayer[] = useMemo(
    () => [
      {
        value: 'topics',
        label: '精选议题',
        icon: <Flame className="size-3.5 text-amber-500" />,
        items: allTopics.map(t => ({
          value: t.id,
          label: t.title,
          description: t.difficulty,
          keywords: [t.zhihuHook, t.difficulty],
        })),
      },
      ...(cliAvailable ? [{ value:'zhihu', label:'知乎搜索', icon:<Flame className="size-3.5"/>,
        async search(query:string, signal:AbortSignal) {
          if (query.trim().length < 2) return []
          try {
            const {results} = await searchZhihu(query.trim(), 'cli', signal)
            for (const item of results) searchHits.current.set(item.url,item)
            return results.map(item => ({value:item.url,label:item.title,description:item.excerpt}))
          } catch {
            if (!signal.aborted) toast.info('暂时无法搜索知乎，可继续使用精选议题。')
            return []
          }
        }}] : []),
      {
        value: 'galaxies',
        label: '兴趣星系',
        icon: <Compass className="size-3.5 text-[#0066ff]" />,
        items: GALAXIES.map(g => ({
          value: g.id,
          label: `${g.icon} ${g.name}`,
          description: g.subtitle,
        })),
      },
    ],
    [allTopics, GALAXIES, cliAvailable]
  )

  function focusGalaxy(g: GalaxyCluster, targetZoom = 2.0) {
    setFocusedGalaxyId(g.id)
    setZoom(targetZoom)
    setPan({ x: 0, y: 0 })
    setSelectedTopicId(g.topics[0]?.id ?? '')
  }

  function resetOverview() {
    setZoom(1.0)
    setPan({ x: 0, y: 0 })
  }

  function setTier(tier: string) {
    if (tier === 'macro') {
      resetOverview()
    } else if (tier === 'meso') {
      const target = GALAXIES.find(g => g.id === focusedGalaxyId) ?? GALAXIES[0]
      focusGalaxy(target, 2.0)
    } else {
      const target = GALAXIES.find(g => g.id === focusedGalaxyId) ?? GALAXIES[0]
      focusGalaxy(target, 2.55)
    }
  }


  const selectedTopic = allTopics.find(t => t.id === selectedTopicId) ?? allTopics[0]
  const activeGalaxy = GALAXIES.find(g => g.id === focusedGalaxyId) ?? GALAXIES[0]
  if (!activeGalaxy) return <div ref={mapRoot} className="p-6" role="status">正在读取知识星系…</div>

  return (
    <div
      className={`relative h-full w-full overflow-hidden select-none transition-colors duration-300 ${theme.appBg}`}
      ref={mapRoot}
      onPointerDown={e => {
        if ((e.target as HTMLElement).closest('button, input, a, [role="dialog"]')) return
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        dragging.current = { x: e.clientX, y: e.clientY, startPanX: pan.x, startPanY: pan.y }
      }}
      onPointerMove={e => {
        if (!dragging.current) return
        setPan({
          x: Math.max(-260, Math.min(260, dragging.current.startPanX + (e.clientX - dragging.current.x))),
          y: Math.max(-200, Math.min(200, dragging.current.startPanY + (e.clientY - dragging.current.y))),
        })
      }}
      onLostPointerCapture={() => {
        dragging.current = null
      }}
    >
      {/* Subtle geometric dot matrix matching light/dark polarity */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          opacity: theme.isDark ? 0.25 : 0.35,
          backgroundImage: theme.isDark
            ? 'radial-gradient(rgba(255,255,255,0.28) 1px, transparent 1px)'
            : 'radial-gradient(rgba(0,102,255,0.18) 1px, transparent 1px)',
          backgroundSize: '34px 34px',
        }}
      />

      {/* Top Navigation */}
      <header className="relative z-30 mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 pl-20 pt-5">
        <div className="flex shrink-0 items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-2xl bg-[#0066ff] text-white font-bold shadow-lg">
            智
          </div>
          <div>
            <h1 className={`whitespace-nowrap text-sm font-semibold tracking-wide ${theme.textPrimary}`}>
              智乎 LearnHarness · 好奇心漫游星系
            </h1>
            <p className={`whitespace-nowrap text-[11px] ${theme.textMuted}`}>
              {showTopics
                ? `已聚焦「${activeGalaxy.name}」· 点卡片开课或切换星系`
                : '远景展示 4 大兴趣星系 · 滚轮拉近或点击星系探索议题'}
            </p>
          </div>
        </div>

        {/* Liquid Glass Search */}
        <div className="flex min-w-[260px] max-w-md flex-1 items-center justify-center gap-2">
          <GlassSearch
            key={theme.id}
            label="探索兴趣问题或粘贴知乎链接"
            placeholder="想学什么？输入问题直接开课，或搜索下方议题…"
            layers={searchLayers}
            className="w-full"
            onQueryChange={setSearchQuery}
            onAction={(item, layer) => {
              if (layer.value === 'zhihu') { const found = searchHits.current.get(item.value); if (found) onSetup(found) }
              else if (layer.value === 'galaxies') {
                const g = GALAXIES.find(x => x.id === item.value)
                if (g) focusGalaxy(g)
              } else {
                const t = allTopics.find(x => x.id === item.value)
                if (t) onEnterTopic(t)
              }
            }}
          />
          {searchQuery.trim().length >= 2 && (
            <button
              type="button"
              disabled={busy}
              onClick={e => onOpenCustomTopic(searchQuery.trim(), e.currentTarget)}
              className="shrink-0 whitespace-nowrap rounded-full bg-[#0066ff] px-3 py-2 text-xs font-semibold text-white shadow-lg transition hover:brightness-110 cursor-pointer"
            >
              直接开讲 →
            </button>
          )}
        </div>

        <div className="flex shrink-0 gap-1 galaxy-entry-actions"><button className="button" onClick={() => onSetup()}>先聊目标 / 上传资料</button><button className="button" onClick={onDemo}>观看示范课</button></div>
        {/* Non-wrapping Semantic Zoom Tabs */}
        <div className="flex shrink-0 items-center gap-2 whitespace-nowrap">
          <GlassTabs
            key={theme.id}
            aria-label="星系缩放层级"
            size="sm"
            value={zoomTier}
            onValueChange={setTier}
            className="whitespace-nowrap shrink-0"
            options={[
              { value: 'macro', label: '1x 远景' },
              { value: 'meso', label: '2x 星团' },
              { value: 'micro', label: '3x 脉络' },
            ]}
          />
          <button
            type="button"
            onClick={resetOverview}
            title="回到星系全景"
            className={`flex size-8 shrink-0 items-center justify-center rounded-full border transition cursor-pointer ${theme.pillClass}`}
          >
            <RotateCcw className="size-3.5" />
          </button>
        </div>
      </header>

      {/* Main Stage */}
      <div
        data-tour-anchor="galaxy-stage-anchor" data-tour-id="galaxy-stage-anchor"
        className="relative z-10 h-[calc(100%-178px)] w-full cursor-grab active:cursor-grabbing"
      >
        <div
          className="absolute inset-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0)` }}
        >
          {/* MACRO VIEW (1x) */}
          {!showTopics && (
            <>
              <svg viewBox="0 0 1000 600" className="pointer-events-none absolute inset-0 h-full w-full opacity-35">
                {GALAXIES.map(g => {
                  const pos = g
                  return (
                    <circle
                      key={g.id}
                      cx={(pos.x / 100) * 1000}
                      cy={(pos.y / 100) * 600}
                      r="96"
                      fill="none"
                      stroke={g.color}
                      strokeOpacity="0.45"
                      strokeWidth="1.4"
                      strokeDasharray="5 7"
                    />
                  )
                })}
              </svg>

              {GALAXIES.map((g, idx) => {
                const pos = g
                return (
                  <div
                    key={g.id}
                    style={{ left: `${pos.x}%`, top: `${pos.y}%`, animationDelay: `${idx * 0.8}s` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2"
                  >
                    <button
                      type="button"
                      onClick={() => focusGalaxy(g)}
                      style={{
                        boxShadow: `0 12px 38px ${g.glowRgba}`,
                        borderColor: `${g.color}55`,
                      }}
                      className={`animate-galaxy-float group relative flex w-[262px] items-center gap-3 rounded-[28px] border px-4 py-3.5 text-left backdrop-blur-xl transition-all duration-300 hover:scale-105 cursor-pointer ${theme.cardClass}`}
                    >
                      <span
                        className="flex size-11 shrink-0 items-center justify-center rounded-2xl text-xl"
                        style={{ background: `${g.color}20` }}
                      >
                        {g.icon}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`truncate text-sm font-semibold ${theme.textPrimary}`}>
                            {g.name}
                          </span>
                          <span
                            className="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{ backgroundColor: `${g.color}20`, color: g.color }}
                          >
                            {g.topics.length} 议题
                          </span>
                        </div>
                        <p className={`mt-0.5 truncate text-[11px] ${theme.textMuted}`}>{g.subtitle}</p>
                      </div>
                    </button>
                  </div>
                )
              })}
            </>
          )}

          {/* MESO/MICRO VIEW (2x / 3x) */}
          {showTopics && (
            <div className="relative h-full w-full">
              <div className="absolute left-20 top-2 z-30 flex items-center gap-1.5">
                {GALAXIES.map(g => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => focusGalaxy(g, zoom)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                      g.id === activeGalaxy.id
                        ? 'border-[#0066ff] bg-[#0066ff]/15 text-[#0066ff] dark:text-white font-semibold'
                        : theme.pillClass
                    }`}
                  >
                    {g.icon} {g.name}
                  </button>
                ))}
              </div>

              <svg viewBox="0 0 1000 540" className="pointer-events-none absolute inset-0 h-full w-full">
                {activeGalaxy.topics.map(t => {
                  const cx = 405
                  const cy = 265
                  const slot = {dx:t.offsetX, dy:t.offsetY}
                  const tx = cx + slot.dx * 1.1
                  const ty = cy + slot.dy * 1.05
                  return (
                    <line
                      key={t.id}
                      x1={cx}
                      y1={cy}
                      x2={tx}
                      y2={ty}
                      stroke={activeGalaxy.color}
                      strokeOpacity="0.55"
                      strokeWidth="2"
                      strokeDasharray="6 6"
                      className="animate-dash-flow"
                    />
                  )
                })}
                <path
                  d="M 190 155 Q 405 110 620 155"
                  fill="none"
                  stroke={activeGalaxy.color}
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                />
              </svg>

              <div
                style={{ left: '40.5%', top: '49%' }}
                className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
              >
                <div
                  style={{
                    boxShadow: `0 14px 44px ${activeGalaxy.glowRgba}`,
                    borderColor: `${activeGalaxy.color}77`,
                  }}
                  className={`flex w-[224px] items-center gap-3 rounded-[26px] border px-4 py-3 backdrop-blur-xl ${theme.cardClass}`}
                >
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-2xl text-xl"
                    style={{ background: `${activeGalaxy.color}22` }}
                  >
                    {activeGalaxy.icon}
                  </span>
                  <div className="min-w-0">
                    <div className={`truncate text-sm font-bold ${theme.textPrimary}`}>{activeGalaxy.name}</div>
                    <div className={`truncate text-[10px] ${theme.textMuted}`}>{activeGalaxy.subtitle}</div>
                  </div>
                </div>
              </div>

              {activeGalaxy.topics.map(topic => {
                const slot = {dx:topic.offsetX, dy:topic.offsetY}
                const isSelected = selectedTopicId === topic.id
                return (
                  <div
                    key={topic.id}
                    style={{
                      left: `calc(40.5% + ${slot.dx}px)`,
                      top: `calc(49% + ${slot.dy}px)`,
                    }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 z-20"
                  >
                    <div
                      onClick={() => setSelectedTopicId(topic.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => {
                        if (e.key === 'Enter') setSelectedTopicId(topic.id)
                      }}
                      style={{
                        borderColor: isSelected ? activeGalaxy.color : undefined,
                      }}
                      className={`w-[244px] rounded-[22px] border p-3 text-left backdrop-blur-xl transition-all duration-200 cursor-pointer ${theme.cardClass} ${
                        isSelected ? 'ring-2 ring-[#0066ff]/40 scale-[1.03]' : 'hover:scale-[1.01]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px]">
                        <span className="font-semibold" style={{ color: activeGalaxy.color }}>
                          精选议题
                        </span>
                        {topic.dueReview && (
                          <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
                            待温习
                          </span>
                        )}
                      </div>
                      <h4 className={`mt-1 text-xs font-semibold leading-snug ${theme.textPrimary}`}>
                        {topic.title}
                      </h4>
                      {zoom >= 2.25 && (
                        <p className={`mt-1 text-[10px] leading-relaxed line-clamp-2 ${theme.textMuted}`}>
                          {topic.zhihuHook}
                        </p>
                      )}
                      <div className="mt-2.5 flex items-center justify-between">
                        <span className={`text-[10px] ${theme.textMuted}`}>
                          {topic.difficulty} · {topic.durationMin}分钟
                        </span>
                        <button
                          type="button" disabled={busy}
                          onClick={e => {
                            e.stopPropagation()
                            onEnterTopic(topic, e.currentTarget)
                          }}
                          className="inline-flex items-center gap-1 rounded-full bg-[#0066ff] px-2.5 py-1 text-[10px] font-semibold text-white transition hover:brightness-110 cursor-pointer"
                        >
                          开讲 <ArrowRight className="size-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Right Inspector Rail */}
        <div className="pointer-events-none absolute right-5 top-10 z-20 flex flex-col items-end gap-2.5">
          {selectedTopic && (
            <GlassCard
              key={theme.id}
              blur={14}
              tint={theme.glassTint}
              optics={{
                tintColor: theme.glassTintColor,
                borderColor: theme.glassBorderColor,
                borderAlpha: theme.isDark ? 0.2 : 0.14,
                borderWidth: 1,
              }}
              className={`pointer-events-auto w-76 rounded-[26px] border p-4 backdrop-blur-xl ${theme.cardClass}`}
            >
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 font-semibold text-[#0066ff] dark:text-sky-300">
                  <Sparkles className="size-3" />
                  精选议题
                </span>
                <span className={theme.textMuted}>
                  约 {selectedTopic.durationMin} 分钟
                </span>
              </div>
              <h3 className={`mt-1.5 text-xs font-semibold leading-snug ${theme.textPrimary}`}>
                {selectedTopic.title}
              </h3>
              <p className={`mt-1 text-[11px] leading-relaxed ${theme.textSecondary}`}>
                {selectedTopic.zhihuHook}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => toast.info('已预览知乎原讨论摘要', { description: selectedTopic.sourceExcerpt })}
                  className={`text-[11px] hover:underline cursor-pointer ${theme.textMuted}`}
                >
                  看原帖摘要
                </button>
                <button
                  type="button"
                  disabled={busy} onClick={e => onEnterTopic(selectedTopic, e.currentTarget)}
                  className="inline-flex items-center gap-1 rounded-full bg-[#0066ff] px-3.5 py-1.5 text-xs font-semibold text-white shadow-md transition hover:brightness-110 cursor-pointer"
                >
                  请{teacher}开讲
                  <ArrowRight className="size-3.5" />
                </button>
              </div>
            </GlassCard>
          )}

          {/* Compact Zoom Ratio Pill */}
          <div className={`pointer-events-auto flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] backdrop-blur-xl ${theme.pillClass}`}>
            <button
              type="button"
              onClick={() => setZoom(z => Math.max(0.85, Number((z - 0.35).toFixed(2))))}
              className="p-1 cursor-pointer"
              aria-label="缩小星系"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <span className="w-11 text-center font-mono text-[11px] font-semibold text-[#0066ff] dark:text-sky-300">
              {zoom.toFixed(1)}x
            </span>
            <button
              type="button"
              onClick={() => setZoom(z => Math.min(2.8, Number((z + 0.35).toFixed(2))))}
              className="p-1 cursor-pointer"
              aria-label="放大星系"
            >
              <ZoomIn className="size-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
