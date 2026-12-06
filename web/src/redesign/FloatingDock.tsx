import { useState } from 'react'
import {
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  GitBranch,
  KeyRound,
  Minimize2,
  Network,
  Palette,
  Sparkles,
  Target,
  UserRound,
} from 'lucide-react'
import { GlassCard } from '@/components/liquid-glass'
import {AvatarRenderer} from '@/theme/AvatarRenderer'
import type { ThemeConfig } from '@/theme/themes'

export type DockFeatureId =
  | 'route'
  | 'board'
  | 'source'
  | 'memory'
  | 'review'
  | 'persona'
  | 'theme'
  | 'api'
  | 'notes'

interface FloatingDockProps {
  theme: ThemeConfig
  mode: 'galaxy' | 'classroom' | 'notes'
  dockCollapsed: boolean
  onToggleCollapse: () => void
  onToggleZenAll: () => void
  zenAll: boolean
  hasApiKey: boolean
  providerLabel: string
  personaId: string
  personaName: string
  personaDescription?: string
  memoryCount?: number
  dueCount?: number
  active: boolean
  engineBadge: string
  branchTriggered: boolean
  activeBoardPage: 'route' | 'lesson'
  onFeatureClick: (id: DockFeatureId, el?: HTMLElement | null) => void
}

interface DockItemDef {
  id: DockFeatureId
  label: string
  previewTitle: string
  previewDesc: string
  badge?: string
  accent: string
  icon: typeof GitBranch
  classroomOnly?: boolean
}

export function FloatingDock({
  theme,
  mode,
  dockCollapsed,
  onToggleCollapse,
  onToggleZenAll,
  zenAll,
  hasApiKey,
  providerLabel,
  personaId, personaName, personaDescription, memoryCount, dueCount, active, engineBadge,
  branchTriggered,
  activeBoardPage,
  onFeatureClick,
}: FloatingDockProps) {
  const [hoveredId, setHoveredId] = useState<DockFeatureId | null>(null)
  const isTop = mode !== 'galaxy'
  const activePersona = {name:personaName, tagline:personaDescription}

  const items: DockItemDef[] = [
    {
      id: 'route',
      label: '教学闭环图',
      previewTitle: branchTriggered ? '动态策略闭环 · 已回跳重塑' : '顶层教学法闭环图',
      previewDesc: branchTriggered
        ? '已请求补充讲解，查看当前教学进度'
        : '展示当前学生采用的「费曼—评估—追问—教学」闭环游标',
      badge: branchTriggered ? '↺重塑' : '闭环',
      accent: 'from-sky-400 to-cyan-300',
      icon: GitBranch,
    },
    {
      id: 'board',
      label: '矢量活黑板',
      previewTitle: 'Karpathy 矢量概念图解',
      previewDesc: '说一句长一步 · 滑块实时调维度 · 一键 </> 看绘图代码流',
      badge: activeBoardPage === 'lesson' && mode === 'classroom' ? '当前' : undefined,
      accent: 'from-indigo-400 to-violet-400',
      icon: Cpu,
    },
    {
      id: 'source',
      label: '原文溯源',
      previewTitle: '知乎讨论 & 论文原文直连',
      previewDesc: '点图上节点原位对照原文，不离场看引用',
      accent: 'from-emerald-400 to-teal-300',
      icon: BookOpenCheck,
    },
    {
      id: 'memory',
      label: '记忆星图',
      previewTitle: '已点亮前置直觉与知识关联',
      previewDesc: '跨主题自动记住你懂了什么、卡过哪步',
      badge: memoryCount?.toString(),
      accent: 'from-fuchsia-400 to-pink-400',
      icon: Network,
    },
    {
      id: 'review',
      label: '错题温习',
      previewTitle: '待巩固记忆点（2 个）',
      previewDesc: '查看到期知识点，并开启一节练习课',
      badge: dueCount?.toString(),
      accent: 'from-amber-400 to-orange-400',
      icon: Target,
    },
    {
      id: 'persona',
      label: activePersona.name,
      previewTitle: `伴学导师（当前：${activePersona.name}）`,
      previewDesc: activePersona.tagline || '选择新课堂的导师，或打开角色工坊。',
      accent: 'from-sky-400 to-blue-500',
      icon: UserRound,
    },
    {
      id: 'theme',
      label: '主题换肤',
      previewTitle: `当前主题：${theme.name}`,
      previewDesc: '4 套光影风格一键切换：知乎晴空 / 暖阳纸感黑板 / 青黛极光 / 深空星夜',
      accent: 'from-pink-400 to-amber-300',
      icon: Palette,
    },
    {
      id: 'api',
      label: 'AI 引擎',
      previewTitle: hasApiKey ? `已连接 · ${providerLabel}` : '配置 AI 模型',
      previewDesc: hasApiKey
        ? '支持随时粘贴切换智谱 / DeepSeek / Kimi / OpenAI / Claude'
        : '选择服务商，测试连接后保存模型配置',
      badge: engineBadge,
      accent: hasApiKey ? 'from-emerald-400 to-green-400' : 'from-amber-400 to-rose-400',
      icon: KeyRound,
    },
    {
      id: 'notes',
      label: mode === 'notes' ? '返回课堂' : '展平笔记',
      previewTitle: mode === 'notes' ? '返回 Galgame 伴学舞台' : '一键展平为图文笔记',
      previewDesc:
        mode === 'notes'
          ? '保留进度，水波切回角色与可交互黑板'
          : '隐去立绘与台词框，纵向通读整课矢量图与原文批注',
      accent: 'from-cyan-400 to-blue-400',
      icon: FileText,
      classroomOnly: true,
    },
  ]

  const visibleItems = items.filter(it => !it.classroomOnly || (active && mode !== 'galaxy'))
  const hoveredItem = visibleItems.find(i => i.id === hoveredId)

  const dockPositionClass = isTop
    ? 'top-3 left-1/2 -translate-x-1/2'
    : 'bottom-4 left-1/2 -translate-x-1/2'

  if (dockCollapsed) {
    return (
      <div
        className={`fixed z-50 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${dockPositionClass}`}
      >
        <button
          type="button"
          onClick={onToggleCollapse}
          data-tour-id="zen-collapse-btn"
          className={`group flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-medium shadow-xl backdrop-blur-xl transition hover:scale-105 cursor-pointer ${theme.cardClass}`}
        >
          <Sparkles className="size-3.5 text-[#0066ff] dark:text-sky-300" />
          <span>展开船坞 · {visibleItems.length} 项核心功能</span>
          <span className={`size-2 rounded-full ${hasApiKey ? 'bg-emerald-500' : 'bg-amber-500 animate-pulse'}`} />
          {isTop ? <ChevronDown className="size-3.5 opacity-60" /> : <ChevronUp className="size-3.5 opacity-60" />}
        </button>
      </div>
    )
  }

  return (
    <div
      className={`fixed z-50 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${dockPositionClass}`}
    >
      {hoveredItem && (
        <div
          className={`pointer-events-none absolute left-1/2 z-50 w-72 -translate-x-1/2 transition-all duration-200 ${
            isTop ? 'top-full mt-2.5' : 'bottom-full mb-2.5'
          }`}
        >
          <div className={`rounded-2xl border px-3.5 py-2.5 text-left backdrop-blur-2xl ${theme.cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <span className={`text-xs font-semibold ${theme.textPrimary}`}>{hoveredItem.previewTitle}</span>
              {hoveredItem.badge && (
                <span className="rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-[#0066ff] dark:text-sky-300">
                  {hoveredItem.badge}
                </span>
              )}
            </div>
            <p className={`mt-1 text-[11px] leading-relaxed ${theme.textMuted}`}>{hoveredItem.previewDesc}</p>
          </div>
        </div>
      )}

      <GlassCard
        key={theme.id}
        blur={16}
        tint={theme.glassTint}
        optics={{
          tintColor: theme.glassTintColor,
          borderColor: theme.glassBorderColor,
          borderAlpha: theme.isDark ? 0.24 : 0.16,
          borderWidth: 1,
        }}
        className={`flex items-center gap-1 rounded-[26px] border px-2.5 py-1.5 backdrop-blur-2xl ${theme.cardClass}`}
      >
        {visibleItems.map(item => {
          const Icon = item.icon
          const isHovered = hoveredId === item.id
          const isRouteActive =
            (item.id === 'route' && mode === 'classroom' && activeBoardPage === 'route') ||
            (item.id === 'board' && mode === 'classroom' && activeBoardPage === 'lesson') ||
            (item.id === 'notes' && mode === 'notes')

          return (
            <button
              key={item.id}
              type="button"
              aria-label={item.label}
              aria-description={item.badge}
              data-tour-id={item.id === 'api' ? 'dock-api-btn' : undefined}
              onMouseEnter={() => setHoveredId(item.id)}
              onMouseLeave={() => setHoveredId(curr => (curr === item.id ? null : curr))}
              onClick={e => onFeatureClick(item.id, e.currentTarget)}
              className={`group relative flex flex-col items-center justify-center rounded-2xl px-2 py-1 transition-all duration-200 cursor-pointer ${
                isHovered ? '-translate-y-1.5 scale-110' : 'hover:-translate-y-0.5'
              } ${
                isRouteActive
                  ? 'bg-sky-500/18 ring-1 ring-sky-500/45'
                  : 'hover:bg-slate-500/10'
              }`}
            >
              {item.id === 'route' && branchTriggered && (
                <span className="absolute -right-1.5 -top-1 z-10 whitespace-nowrap rounded-full bg-amber-400 px-1.5 py-[1px] text-[9px] font-bold text-slate-950 shadow-sm">
                  ↺重塑
                </span>
              )}

              {item.badge && !(item.id === 'route' && branchTriggered) && (
                <span
                  className={`absolute -right-1 -top-1 z-10 whitespace-nowrap rounded-full px-1.5 py-[1px] text-[9px] font-semibold shadow-sm ${
                    item.id === 'api'
                      ? hasApiKey
                        ? 'bg-emerald-500 text-white'
                        : 'bg-amber-400 text-slate-950 animate-pulse'
                      : 'bg-[#0066ff] text-white dark:bg-sky-400 dark:text-slate-950'
                  }`}
                >
                  {item.badge}
                </span>
              )}

              <div
                className={`flex size-8 items-center justify-center rounded-xl bg-gradient-to-br ${item.accent} text-slate-950 shadow-md transition-transform`}
              >
                {item.id === 'persona' ? (
                  <AvatarRenderer compact personaId={personaId}/>
                ) : (
                  <Icon className="size-4 stroke-[2.2]" />
                )}
              </div>
              <span className={`mt-1 whitespace-nowrap text-[10px] font-medium ${theme.textSecondary}`}>
                {item.label}
              </span>
            </button>
          )
        })}

        <div className="mx-0.5 h-8 w-px bg-slate-400/25" />

        <button
          type="button"
          data-tour-id="zen-collapse-btn"
          onClick={onToggleZenAll}
          onMouseEnter={() => setHoveredId(null)}
          title={zenAll ? '恢复全部面板' : '一键液态收缩全部浮窗（纯净视野）'}
          className={`flex flex-col items-center justify-center rounded-2xl px-2 py-1 transition hover:bg-slate-500/10 cursor-pointer ${theme.textSecondary}`}
        >
          <div className="flex size-8 items-center justify-center rounded-xl border border-slate-400/25 bg-slate-500/10">
            <Minimize2 className="size-4" />
          </div>
          <span className="mt-1 whitespace-nowrap text-[10px] font-medium">
            {zenAll ? '恢复' : '收缩'}
          </span>
        </button>
      </GlassCard>
    </div>
  )
}
