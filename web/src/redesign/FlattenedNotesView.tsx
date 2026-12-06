import {useEffect, useMemo, useState} from 'react'
import { ArrowLeft, BookOpen, CheckCircle2, Clapperboard, Download, GitBranch, Sparkles } from 'lucide-react'
import { GlassCard } from '@/components/liquid-glass'
import { ATTENTION_LESSON } from '@/data/demoCurriculum'
import type { SourceDoc } from '@/app/connection'
import type { LogEntry } from '@/app/protocol'
import { MarkdownText } from '@/components/MarkdownText'
import { exportBoardMarkdown } from '@/whiteboard/BlackboardStage'
import { applyBoardPatch, createBoardState, type BoardPage } from '@/whiteboard/boardState'
import { lessonRequest, routeLesson, type LessonNotes } from './data'
import type { ThemeConfig } from '@/theme/themes'

interface FlattenedNotesViewProps {
  theme: ThemeConfig
  sessionId?: string
  title: string
  pages: BoardPage[]
  log: LogEntry[]
  docs: SourceDoc[]
  teacher: string
  onReturnToStage: (triggerEl?: HTMLElement | null) => void
}

export function FlattenedNotesView({theme, sessionId, title, pages, log, docs, teacher, onReturnToStage}: FlattenedNotesViewProps) {
  const [notes, setNotes] = useState<LessonNotes>()
  const [error, setError] = useState('')
  useEffect(() => {
    if (!sessionId) return
    const controller = new AbortController()
    void lessonRequest<LessonNotes>(sessionId, 'notes', {signal:controller.signal}).then(data => {
      if (!controller.signal.aborted) setNotes(data)
    }).catch(() => {
      if (!controller.signal.aborted) setError('暂时无法读取这节课的笔记。')
    })
    return () => controller.abort()
  }, [sessionId])
  const lesson = notes ? routeLesson(notes.route) : sessionId ? undefined : ATTENTION_LESSON
  const branchTriggered = !!notes?.route.branch_triggered
  const sources = notes?.sources ?? docs
  const messages = notes?.messages.map(message => ({id:message.message_id, role:message.role, content:message.content})) ?? log
  const board = useMemo(() => {
    const boardPages = notes ? notes.board_events.reduce((state, event) => applyBoardPatch(state, event.payload, event), createBoardState()).pages : pages
    return boardPages.some(page => page.blocks.length) ? exportBoardMarkdown(boardPages) : ''
  }, [notes, pages])
  const heading = notes?.title ?? title
  function download() {
    const sections = [heading, lesson?.pedagogySteps.map(step => step.step + '. ' + step.title + ' · ' + step.subtitle).join('\n'),
      board, messages.map(message => '### ' + (message.role === 'user' ? '我' : teacher) + '\n\n' + message.content).join('\n\n'),
      notes?.assessment_summary, sources.map(source => '### ' + source.title + '\n\n' + (source.source_url ?? '') + '\n\n' + (source.chunks[0]?.text ?? '')).join('\n\n')]
    const url = URL.createObjectURL(new Blob([sections.filter(Boolean).join('\n\n')], {type:'text/markdown;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url
    link.download = heading.replace(/[<>:"/\\|?*]/g, '-') + '.md'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <div className={`h-full w-full overflow-y-auto px-4 pb-16 pt-24 sm:px-8 thin-scroll ${theme.appBg}`}>
      <div className="mx-auto max-w-4xl pl-12 space-y-5">
        {/* Top Action Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#0066ff]/12 px-3 py-1 text-xs font-medium text-[#0066ff] dark:text-sky-300 border border-[#0066ff]/25">
              <Sparkles className="size-3.5" />
              展平图文笔记视图 · 适合 1 分钟快速通读复盘
            </span>
            <h1 className={`mt-2 text-2xl font-bold tracking-tight ${theme.textPrimary}`}>{heading}</h1>
            <p className={`mt-1 text-xs ${theme.textMuted}`}>
              {lesson?.pedagogyStrategyName}
            </p>
          </div>

          <button
            type="button"
            onClick={e => onReturnToStage(e.currentTarget)}
            className="inline-flex items-center gap-2 rounded-full bg-[#0066ff] px-4 py-2 text-xs font-semibold text-white shadow-lg transition hover:brightness-110 cursor-pointer"
          >
            <ArrowLeft className="size-3.5" />
            <Clapperboard className="size-3.5" />
            返回课堂
          </button>
        </div>

        <button className="button" onClick={download}><Download size={16}/>导出 Markdown 笔记</button>
        {error ? <p role="alert">{error}</p> : sessionId && !notes && <p role="status">正在读取课堂笔记…</p>}
        {/* Section 1: Pedagogical Strategy Loop Trajectory */}
        <GlassCard
          key={`notes-1-${theme.id}`}
          blur={12}
          tint={theme.glassTint}
          optics={{ tintColor: theme.glassTintColor, borderColor: theme.glassBorderColor, borderAlpha: 0.16, borderWidth: 1 }}
          className={`rounded-[24px] border p-5 ${theme.cardClass}`}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className={`flex items-center gap-2 text-sm font-semibold ${theme.textPrimary}`}>
              <GitBranch className="size-4 text-[#0066ff] dark:text-sky-400" />
              本课教学闭环策略轨迹
            </h2>
            {branchTriggered && (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                ↺ 本课有过补充讲解
              </span>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {lesson?.pedagogySteps.map(step => (
              <div key={step.id} className={`rounded-2xl border p-3 text-xs ${theme.subtleCardClass}`}>
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#0066ff] dark:text-sky-300">
                  <span>0{step.step}</span>
                  <span>{step.mechanismTag}</span>
                </div>
                <div className={`mt-1 font-semibold ${theme.textPrimary}`}>{step.title}</div>
                <p className={`mt-1 text-[11px] leading-relaxed ${theme.textMuted}`}>{step.subtitle}</p>
              </div>
            ))}
          </div>
          {branchTriggered && lesson && (
            <div className="mt-3 rounded-2xl border border-amber-500/35 bg-amber-500/12 p-3 text-xs text-amber-800 dark:text-amber-100">
              <strong>{lesson.loopbackEdge.label}</strong>：{lesson.loopbackEdge.replanDesc}
            </div>
          )}
        </GlassCard>

        {/* Section 2: Core Takeaways + Node Explanations */}
        <GlassCard
          key={`notes-2-${theme.id}`}
          blur={12}
          tint={theme.glassTint}
          optics={{ tintColor: theme.glassTintColor, borderColor: theme.glassBorderColor, borderAlpha: 0.16, borderWidth: 1 }}
          className={`rounded-[24px] border p-5 ${theme.cardClass}`}
        >
          <h2 className={`flex items-center gap-2 text-sm font-semibold ${theme.textPrimary}`}>
            <CheckCircle2 className="size-4 text-emerald-500" />
            课堂板书与对话
          </h2>

          {board && <div className="board-notes mt-3"><MarkdownText source={board}/></div>}
          <div className="mt-3 space-y-2.5">
            {messages.map(message => <div key={message.id} className={'rounded-2xl border px-3.5 py-2.5 ' + theme.subtleCardClass}>
              <strong>{message.role === 'user' ? '我' : teacher}</strong>
              <MarkdownText source={message.content}/>
            </div>)}
          </div>
          {notes?.assessment_summary && <div className="mt-3"><h3>本课评估</h3><MarkdownText source={notes.assessment_summary}/></div>}
        </GlassCard>

        {/* Section 3: Grounded Citations */}
        <GlassCard
          key={`notes-3-${theme.id}`}
          blur={12}
          tint={theme.glassTint}
          optics={{ tintColor: theme.glassTintColor, borderColor: theme.glassBorderColor, borderAlpha: 0.16, borderWidth: 1 }}
          className={`rounded-[24px] border p-5 ${theme.cardClass}`}
        >
          <h2 className={`flex items-center gap-2 text-sm font-semibold ${theme.textPrimary}`}>
            <BookOpen className="size-4 text-emerald-500" />
            原文与社区出处溯源
          </h2>
          {sources.length ? sources.map(source => <div key={source.doc_id}
            className="mt-2.5 rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 text-xs">
            <div className="font-semibold text-emerald-700 dark:text-emerald-300">
              {source.source_url && /^https?:\/\//i.test(source.source_url)
                ? <a href={source.source_url} target="_blank" rel="noreferrer">{source.title}</a> : source.title}
            </div>
            {source.chunks[0] && <p className={'mt-1.5 leading-relaxed ' + theme.textPrimary}>{source.chunks[0].text}</p>}
          </div>) : <p className="mt-2.5">本课暂未挂载资料。</p>}
        </GlassCard>
      </div>
    </div>
  )
}
