export type ThemeId = 'zhihu_sky' | 'warm_paper' | 'aurora_slate' | 'deep_space'

export interface ThemeConfig {
  id: ThemeId
  name: string
  tagline: string
  isDark: boolean
  swatch: [string, string, string]
  sweepColors: [string, string, string, string]
  /** Full viewport background CSS */
  appBg: string
  /** Optional scene backdrop tint */
  classroomBg: string
  /** Glass card surface tuning */
  glassTint: number
  glassTintColor: string
  glassBorderColor: string
  cardClass: string
  subtleCardClass: string
  textPrimary: string
  textSecondary: string
  textMuted: string
  pillClass: string
  /** Board surface palette (decoupled so warm_paper can pair light room + classic green chalkboard!) */
  board: {
    variant: 'whiteboard' | 'chalkboard' | 'darkboard'
    containerClass: string
    svgBg: string
    gridStroke: string
    nodeFill: string
    nodeDimFill: string
    nodeText: string
    nodeSubText: string
    edgeDefault: string
    accentBlue: string
    accentGreen: string
    accentAmber: string
    accentRose: string
  }
}

export const THEMES: Record<ThemeId, ThemeConfig> = {
  zhihu_sky: {
    id: 'zhihu_sky',
    name: '知乎晴空 · 冰晶白',
    tagline: '默认 · 通透冰晶玻璃 + 知乎蓝现代白板',
    isDark: false,
    swatch: ['#eff6ff', '#0066ff', '#ffffff'],
    sweepColors: ['#0055dd', '#0066ff', '#60a5fa', '#eff6ff'],
    appBg:
      'bg-[radial-gradient(circle_at_18%_22%,rgba(0,102,255,0.10),transparent_42%),radial-gradient(circle_at_82%_20%,rgba(56,189,248,0.14),transparent_40%),radial-gradient(circle_at_70%_80%,rgba(16,185,129,0.08),transparent_42%),linear-gradient(135deg,#f4f8ff_0%,#e9f2ff_52%,#f8fbff_100%)]',
    classroomBg:
      'bg-[radial-gradient(circle_at_78%_38%,rgba(0,102,255,0.10),transparent_46%),radial-gradient(circle_at_22%_75%,rgba(14,165,233,0.10),transparent_45%),linear-gradient(180deg,#f5f9ff_0%,#ebf3ff_100%)]',
    glassTint: 0.72,
    glassTintColor: '#ffffff',
    glassBorderColor: '#0066ff',
    cardClass: 'border-slate-900/12 bg-white/82 text-slate-900 shadow-[0_18px_46px_rgba(15,23,42,0.08)]',
    subtleCardClass: 'border-slate-900/10 bg-slate-900/[0.03] text-slate-800',
    textPrimary: 'text-slate-900',
    textSecondary: 'text-slate-700',
    textMuted: 'text-slate-500',
    pillClass: 'border-slate-900/12 bg-white/85 text-slate-700 hover:bg-white',
    board: {
      variant: 'whiteboard',
      containerClass: 'border-slate-200/90 bg-white/96',
      svgBg: '#fbfdff',
      gridStroke: 'rgba(15,23,42,0.055)',
      nodeFill: '#ffffff',
      nodeDimFill: '#f1f5f9',
      nodeText: '#0f172a',
      nodeSubText: '#475569',
      edgeDefault: '#94a3b8',
      accentBlue: '#0066ff',
      accentGreen: '#059669',
      accentAmber: '#d97706',
      accentRose: '#e11d48',
    },
  },
  warm_paper: {
    id: 'warm_paper',
    name: '暖阳纸感书房',
    tagline: '护眼米白书桌 + 经典墨绿粉笔黑板',
    isDark: false,
    swatch: ['#f7efe0', '#1b4332', '#d97706'],
    sweepColors: ['#78350f', '#b45309', '#f59e0b', '#fef3c7'],
    appBg:
      'bg-[radial-gradient(circle_at_20%_25%,rgba(217,119,6,0.11),transparent_42%),radial-gradient(circle_at_80%_75%,rgba(22,101,52,0.09),transparent_44%),linear-gradient(135deg,#faf4e8_0%,#f3ead8_55%,#fcf8ef_100%)]',
    classroomBg:
      'bg-[radial-gradient(circle_at_78%_42%,rgba(245,158,11,0.12),transparent_46%),linear-gradient(180deg,#f9f3e6_0%,#f1e7d4_100%)]',
    glassTint: 0.76,
    glassTintColor: '#fffaf0',
    glassBorderColor: '#92400e',
    cardClass: 'border-stone-900/12 bg-[#fffdf7]/86 text-stone-900 shadow-[0_18px_46px_rgba(68,45,18,0.09)]',
    subtleCardClass: 'border-stone-900/10 bg-stone-900/[0.04] text-stone-800',
    textPrimary: 'text-stone-900',
    textSecondary: 'text-stone-700',
    textMuted: 'text-stone-500',
    pillClass: 'border-stone-900/15 bg-amber-50/90 text-stone-700 hover:bg-white',
    board: {
      variant: 'chalkboard',
      containerClass: 'border-[#2c5e4c] bg-[#173329]',
      svgBg: '#163127',
      gridStroke: 'rgba(246,240,224,0.06)',
      nodeFill: 'rgba(20, 48, 38, 0.94)',
      nodeDimFill: 'rgba(30, 56, 46, 0.65)',
      nodeText: '#fcf7e8',
      nodeSubText: '#cbe2d6',
      edgeDefault: '#7ca392',
      accentBlue: '#7dd3fc',
      accentGreen: '#6ee7b7',
      accentAmber: '#fcd34d',
      accentRose: '#fda4af',
    },
  },
  aurora_slate: {
    id: 'aurora_slate',
    name: '青黛极光暮色',
    tagline: '低饱和灰蓝护眼暗调 · 柔雾玻璃',
    isDark: true,
    swatch: ['#162231', '#38bdf8', '#2dd4bf'],
    sweepColors: ['#0f172a', '#0284c7', '#2dd4bf', '#ccfbf1'],
    appBg:
      'bg-[radial-gradient(circle_at_24%_32%,rgba(45,212,191,0.16),transparent_42%),radial-gradient(circle_at_76%_28%,rgba(56,189,248,0.16),transparent_44%),linear-gradient(145deg,#131e2c_0%,#1b2b3d_52%,#162435_100%)]',
    classroomBg:
      'bg-[radial-gradient(circle_at_78%_45%,rgba(45,212,191,0.14),transparent_46%),linear-gradient(180deg,#142130_0%,#1a2a3b_100%)]',
    glassTint: 0.42,
    glassTintColor: '#132030',
    glassBorderColor: '#94a3b8',
    cardClass: 'border-white/18 bg-slate-800/75 text-slate-100 shadow-[0_20px_56px_rgba(0,0,0,0.45)]',
    subtleCardClass: 'border-white/12 bg-white/8 text-slate-200',
    textPrimary: 'text-slate-100',
    textSecondary: 'text-slate-200',
    textMuted: 'text-slate-300',
    pillClass: 'border-white/18 bg-slate-800/80 text-slate-200 hover:bg-slate-700/80',
    board: {
      variant: 'darkboard',
      containerClass: 'border-white/12 bg-[#101c28]/92',
      svgBg: '#0e1924',
      gridStroke: 'rgba(148,163,184,0.08)',
      nodeFill: 'rgba(17, 29, 44, 0.94)',
      nodeDimFill: 'rgba(30, 41, 59, 0.6)',
      nodeText: '#f8fafc',
      nodeSubText: '#cbd5e1',
      edgeDefault: '#64748b',
      accentBlue: '#38bdf8',
      accentGreen: '#34d399',
      accentAmber: '#fbbf24',
      accentRose: '#fb7185',
    },
  },
  deep_space: {
    id: 'deep_space',
    name: '深空星夜极客',
    tagline: '深邃星空暗色 · 高对比霓虹线条',
    isDark: true,
    swatch: ['#070b14', '#6366f1', '#38bdf8'],
    sweepColors: ['#0c4a6e', '#0284c7', '#38bdf8', '#e0f2fe'],
    appBg:
      'bg-[radial-gradient(circle_at_24%_32%,rgba(56,189,248,0.16),transparent_42%),radial-gradient(circle_at_60%_30%,rgba(167,139,250,0.14),transparent_40%),radial-gradient(circle_at_58%_72%,rgba(245,158,11,0.12),transparent_40%),linear-gradient(180deg,#070b14_0%,#09101d_100%)]',
    classroomBg:
      'bg-[radial-gradient(circle_at_78%_45%,rgba(56,189,248,0.12),transparent_46%),linear-gradient(to_bottom,rgba(7,11,20,0.94),rgba(7,11,20,0.98))]',
    glassTint: 0.36,
    glassTintColor: '#0b1220',
    glassBorderColor: '#ffffff',
    cardClass: 'border-white/18 bg-slate-900/82 text-slate-100 shadow-[0_20px_56px_rgba(0,0,0,0.6)]',
    subtleCardClass: 'border-white/10 bg-white/5 text-slate-200',
    textPrimary: 'text-white',
    textSecondary: 'text-slate-200',
    textMuted: 'text-slate-400',
    pillClass: 'border-white/18 bg-slate-900/80 text-slate-200 hover:bg-white/12',
    board: {
      variant: 'darkboard',
      containerClass: 'border-white/12 bg-[#0b151d]/92',
      svgBg: '#0b151d',
      gridStroke: 'rgba(148,163,184,0.07)',
      nodeFill: 'rgba(15, 23, 42, 0.94)',
      nodeDimFill: 'rgba(30, 41, 59, 0.55)',
      nodeText: '#ffffff',
      nodeSubText: '#cbd5e1',
      edgeDefault: '#64748b',
      accentBlue: '#38bdf8',
      accentGreen: '#34d399',
      accentAmber: '#fbbf24',
      accentRose: '#fb7185',
    },
  },
}

export const THEME_LIST: ThemeConfig[] = [
  THEMES.zhihu_sky,
  THEMES.warm_paper,
  THEMES.aurora_slate,
  THEMES.deep_space,
]
