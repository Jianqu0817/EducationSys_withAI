import type {ReactNode} from 'react'
import {GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogTitle} from '@/components/liquid-glass/glass-dialog'
import type {ThemeConfig} from '@/theme/themes'

export function GlassPanel({theme, label, onClose, children}: {theme:ThemeConfig; label:string; onClose:()=>void; children:ReactNode}) {
  return <GlassDialog open onOpenChange={open => {if (!open) onClose()}}>
    <GlassDialogContent className={'redesign-panel ' + theme.cardClass} tint={theme.glassTint} blur={16}
      optics={{tintColor:theme.glassTintColor, borderColor:theme.glassBorderColor, borderAlpha:0.2}}>
      <header><GlassDialogTitle>{label}</GlassDialogTitle><GlassDialogClose>关闭</GlassDialogClose></header>
      <div className="redesign-panel__content">{children}</div>
    </GlassDialogContent>
  </GlassDialog>
}
