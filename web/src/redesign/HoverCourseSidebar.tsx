import { useEffect, useRef, useState } from 'react'
import { BookOpen, Clock, Compass, EyeOff, PanelLeft, RotateCcw, Sparkles } from 'lucide-react'
import { GlassCard } from '@/components/liquid-glass'
import type {LiveSession} from '@/app/protocol'
import type { ThemeConfig } from '@/theme/themes'

interface HoverCourseSidebarProps {
  theme: ThemeConfig
  currentView: 'galaxy' | 'classroom' | 'notes'
  activeTopicId: string
  zenCollapsed: boolean
  sessions: LiveSession[]
  due?: number
  onSetup: ()=>void
  onDemo: ()=>void
  onReview: ()=>void
  onSelectSession: (topicId: string, sourceEl?: HTMLElement | null) => void
  onGoGalaxy: (sourceEl?: HTMLElement | null) => void
  onReplayTour: () => void
  onToggleZen: () => void
}

export function HoverCourseSidebar({
  theme,
  currentView,
  activeTopicId,
  zenCollapsed,
  sessions, due, onSetup, onDemo, onReview,
  onSelectSession,
  onGoGalaxy,
  onReplayTour,
  onToggleZen,
}: HoverCourseSidebarProps) {
  const [expanded, setExpanded] = useState(false)
  const enterTimer = useRef<number | undefined>(undefined)
  const leaveTimer = useRef<number | undefined>(undefined)

  function handleMouseEnter() {
    window.clearTimeout(leaveTimer.current)
    enterTimer.current = window.setTimeout(() => setExpanded(true), 85)
  }

  function handleMouseLeave() {
    window.clearTimeout(enterTimer.current)
    leaveTimer.current = window.setTimeout(() => setExpanded(false), 180)
  }

  useEffect(() => () => {clearTimeout(enterTimer.current); clearTimeout(leaveTimer.current)}, [])
  const isMiniStrip = zenCollapsed && !expanded

  return (
    <aside
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      aria-label="课程与温习" tabIndex={0} onFocus={() => setExpanded(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setExpanded(false) }}
      className="fixed left-3 top-1/2 z-40 -translate-y-1/2 select-none transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
      style={{
        width: expanded ? 276 : isMiniStrip ? 14 : 52,
      }}
    >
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
        className={`overflow-hidden rounded-[26px] border transition-all duration-300 ${theme.cardClass} ${
          isMiniStrip ? 'h-24 p-0 opacity-65 hover:opacity-100' : 'p-2'
        }`}
      >
        {isMiniStrip ? (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1">
            <span className="h-8 w-1 rounded-full bg-[#0066ff] dark:bg-sky-300" />
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            {/* Header row */}
            <div className="flex h-9 items-center gap-2.5 px-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-xl bg-sky-500/18 text-[#0066ff] dark:text-sky-300 border border-sky-500/25">
                <PanelLeft className="size-4" />
              </div>
              {expanded && (
                <div className="min-w-0 flex-1 overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className={`truncate text-xs font-semibold tracking-wide ${theme.textPrimary}`}>
                      课程与温习
                    </span>
                    <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[#0066ff] dark:text-sky-300">
                      悬停展开
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Back to Galaxy action */}
            <button
              type="button"
              onClick={e => onGoGalaxy(e.currentTarget)}
              title="知识星系首页"
              className={`group flex h-9 items-center gap-2.5 rounded-2xl px-2 text-left transition cursor-pointer ${
                currentView === 'galaxy'
                  ? 'bg-sky-500/18 text-[#0066ff] dark:text-white border border-sky-500/30 font-semibold'
                  : `${theme.textSecondary} hover:bg-slate-500/10`
              }`}
            >
              <Compass className="size-4 shrink-0 text-[#0066ff] dark:text-sky-300" />
              {expanded && (
                <div className="flex min-w-0 flex-1 items-center justify-between">
                  <span className="truncate text-xs">知识星系大地图</span>
                  <span className={`text-[10px] ${theme.textMuted}`}>逛话题</span>
                </div>
              )}
            </button>

            {expanded && <div className="grid gap-1"><button className="button" onClick={onSetup}>新建或上传资料开课</button><button className="button" onClick={onDemo}>观看示范课</button><button className="button" onClick={onReview}>错题温习{due === undefined ? "" : " · " + due}</button></div>}
            <div className="my-0.5 h-px bg-slate-400/20" />

            {expanded && (
              <div className={`px-2 pt-0.5 text-[10px] font-medium uppercase tracking-wider ${theme.textMuted}`}>
                最近探索 & 待温习
              </div>
            )}

            <div className="flex max-h-[40dvh] flex-col gap-1 overflow-y-auto thin-scroll">
              {(expanded ? sessions : sessions.slice(0,6)).map(session => {
                const item = {id:session.session_id, title:session.topic, progress:session.kind === 'practice' ? '练习课' : '课堂', updatedAt:session.updated_at?.slice(0,10)}
                const isActive = currentView !== 'galaxy' && activeTopicId === item.id
                const isDue = false
                const dynamicSub = item.progress
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={e => onSelectSession(item.id, e.currentTarget)}
                    title={item.title}
                    className={`relative flex items-center gap-2.5 rounded-2xl px-2 py-2 text-left transition cursor-pointer ${
                      isActive
                        ? 'bg-sky-500/15 ring-1 ring-sky-500/40'
                        : 'hover:bg-slate-500/10'
                    }`}
                  >
                    <div className="relative flex size-5 shrink-0 items-center justify-center">
                      <BookOpen
                        className={`size-4 ${
                          isActive ? 'text-[#0066ff] dark:text-sky-300' : theme.textMuted
                        }`}
                      />
                      {isDue && (
                        <span className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900" />
                      )}
                    </div>
                    {expanded && (
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`truncate text-xs font-medium ${theme.textPrimary}`}>
                            {item.title}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between gap-1 text-[10px]">
                          <span className={`truncate ${theme.textMuted}`}>{dynamicSub}</span>
                          {isDue ? (
                            <span className="shrink-0 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-medium text-amber-700 dark:text-amber-300">
                              待温习
                            </span>
                          ) : (
                            <span className={`shrink-0 ${theme.textMuted}`}>{item.updatedAt}</span>
                          )}
                        </div>
                      </div>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="my-0.5 h-px bg-slate-400/20" />

            <button
              type="button"
              onClick={onReplayTour}
              title="重看 3 步聚光引导"
              className={`flex h-8 items-center gap-2.5 rounded-2xl px-2 text-left transition hover:bg-slate-500/10 cursor-pointer ${theme.textSecondary}`}
            >
              <RotateCcw className="size-4 shrink-0 text-emerald-600 dark:text-emerald-300" />
              {expanded && <span className="truncate text-xs">重看新手聚光引导</span>}
            </button>

            <button
              type="button"
              onClick={onToggleZen}
              title={zenCollapsed ? '恢复常规视图' : '一键液态收缩边缘栏'}
              className={`flex h-8 items-center gap-2.5 rounded-2xl px-2 text-left transition hover:bg-slate-500/10 cursor-pointer ${theme.textSecondary}`}
            >
              {zenCollapsed ? (
                <Sparkles className="size-4 shrink-0 text-[#0066ff] dark:text-sky-300" />
              ) : (
                <Clock className={`size-4 shrink-0 ${theme.textMuted}`} />
              )}
              {expanded && (
                <span className="truncate text-xs">
                  {zenCollapsed ? '恢复全部面板展示' : '移出自动缩回边缘细条'}
                </span>
              )}
            </button>
            {zenCollapsed && expanded && (
              <div className="flex items-center gap-1.5 px-2 pb-1 text-[10px] text-[#0066ff] dark:text-sky-300">
                <EyeOff className="size-3" />
                <span>纯净视野开启中：移开鼠标自动隐藏</span>
              </div>
            )}
          </div>
        )}
      </GlassCard>
    </aside>
  )
}
