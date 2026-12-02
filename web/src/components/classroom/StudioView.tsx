import {useEffect, useRef, useState, type FormEvent, type ReactNode} from 'react'
import {ArrowUp, BookOpen, ChevronDown, Clapperboard, Plus, Presentation} from 'lucide-react'
import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {BlackboardStage} from '../../whiteboard/BlackboardStage'
import {AvatarRenderer} from '../../theme/AvatarRenderer'
import {PointerOverlay} from '../../theme/PointerOverlay'
import {useClassroomStore} from '../../app/classroomStore'
import type {Card} from '../../app/protocol'
import {nativeWindow} from '../../app/connection'

export function Composer({busy, draft, onDraft, onSend}: {
  busy: boolean; draft: string; onDraft: (draft: string | ((previous: string) => string)) => void
  onSend: (message: string) => Promise<boolean>
}) {
  const [submitting, setSubmitting] = useState(false)
  async function send(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim() || busy || submitting) return
    const message = draft.trim()
    setSubmitting(true)
    try {
      if (await onSend(message)) onDraft(previous => previous.trim() === message ? '' : previous)
    } finally {
      setSubmitting(false)
    }
  }
  return <form className="composer" onSubmit={send}>
    <input aria-label="给老师发消息" placeholder="输入问题或写下你的答案…" value={draft}
      onChange={event => onDraft(event.target.value)}/>
    <button type="submit" className="primary icon-btn" title="发送" aria-label="发送"
      disabled={busy || submitting || !draft.trim()}><ArrowUp/></button>
  </form>
}

const cardLabels: Record<string, string> = {
  learning_contract: '学习契约', comprehension_check: '理解检查', hint_ladder: '渐进提示',
  practice_task: '课堂练习', teach_back: '复述验收',
}

export function InteractionCard({card, busy, isDemo, onAnswer}: {
  card: Card; busy: boolean; isDemo: boolean; onAnswer: (text: string) => Promise<boolean>
}) {
  const [draft, setDraft] = useState('')
  const [sent, setSent] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  async function answer(text: string) {
    if (!text.trim() || busy || submitting || sent) return
    setSubmitting(true)
    try { setSent(await onAnswer(text.trim())) } finally { setSubmitting(false) }
  }

  return <article className="interaction-card">
    <div className="eyebrow">{cardLabels[card.card_kind ?? ''] ?? '课堂互动'}</div>
    <h3>{card.title}</h3><p>{card.prompt}</p>
    {!isDemo && (sent ? <small role="status">已提交，老师会在课堂中回应。</small> :
      card.options?.length ? <div className="card-options">
        {card.options.map(option => <button type="button" className="button" disabled={busy || submitting}
          onClick={() => void answer(option)} key={option}>{option}</button>)}
      </div> : <form className="card-options" onSubmit={event => {event.preventDefault(); void answer(draft)}}>
        <input value={draft} placeholder="写下你的想法" aria-label={card.title} onChange={event => setDraft(event.target.value)}/>
        <button className="button" disabled={busy || submitting || !draft.trim()}>提交</button>
      </form>)}
  </article>
}

type StudioProps = {
  title: string; subtitle: string; teacher: string; personaId: string; isDemo: boolean; active: boolean
  onSetup: () => void; onDemo: () => void; onStage: () => void; onSource: () => void
  card?: ReactNode; children?: ReactNode
}

export function StudioView({title, subtitle, teacher, personaId, isDemo, active,
    onSetup, onDemo, onStage, onSource, card, children}: StudioProps) {
  const {studio, log, running, selectPage} = useClassroomStore()
  const scroller = useRef<HTMLDivElement>(null)
  const following = useRef(true)
  const [boardOpen, setBoardOpen] = useState(false)

  useEffect(() => {
    if (following.current && scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [log, running])

  if (!active) return <section className="welcome workspace-reading">
    <span className="welcome-symbol"><BookOpen/></span>
    <div className="eyebrow">LEARNHARNESS</div>
    <h1>我们今天学什么？</h1>
    <p>带着一个问题开课。随时可以读原文、看板书，或切到沉浸课堂听老师逐拍讲解。</p>
    <div className="inline-actions">
      <button className="primary" onClick={onSetup}><Plus/>新建或继续课堂</button>
      <button className="button" onClick={onDemo}><Clapperboard/>观看示范课</button>
    </div>
  </section>

  return <section className="studio-workspace">
    <div className="studio-scroll" ref={scroller} onScroll={event => {
      const element = event.currentTarget
      following.current = element.scrollHeight - element.scrollTop - element.clientHeight < 72
    }}>
      <div className="workspace-reading studio-reading">
        <header className="workspace-heading">
          <div className="eyebrow">{isDemo ? '论文精读 · 示范课' : '当前课堂'}</div>
          <h1>{title}</h1><p>{subtitle}</p>
          <div className="inline-actions">
            <button className="button" onClick={onSource}><BookOpen/>原文与资料</button>
            <button className="button" onClick={onStage}><Clapperboard/>进入沉浸课堂</button>
          </div>
        </header>
        {studio.board.pages.some(page => page.blocks.length) &&
          <section className="studio-board">
            <button className="studio-board-toggle" aria-expanded={boardOpen} onClick={() => setBoardOpen(!boardOpen)}>
              <Presentation/>课堂板书<ChevronDown/></button>
            {boardOpen && <>
              <BlackboardStage variant="paper" pages={studio.board.pages} activePageId={studio.board.activePageId} onPageChange={selectPage}/>
              <PointerOverlay pointer={studio.directive.pointer} personaId={personaId} onStage={false} paper/>
            </>}
          </section>}
        <div className="studio-messages" aria-label="课堂对话" role="log" aria-live="off">
          {log.length === 0 && <p className="empty">说说你已经知道什么，或从你的第一个问题开始。</p>}
          {log.map(message => <article className={'studio-message ' + message.role} key={message.id}>
            {message.role === 'assistant' && <span className="teacher-icon">
              <AvatarRenderer compact personaId={personaId}/></span>}
            <div className="message-copy">
              <header>{message.role === 'assistant' ? teacher : isDemo ? '示范学生' : '你'}</header>
              {message.role === 'assistant' ? <Markdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}
                skipHtml components={{a: ({href, children}) => nativeWindow ?
                  <span title={href}>{children}{href && <small>（{href}）</small>}</span> :
                  <a href={href} target="_blank" rel="noreferrer">{children}</a>}}>{message.content}</Markdown>
                : <p className="student-message">{message.content}</p>}
            </div>
          </article>)}
          {running && <p className="empty" role="status">老师正在回复…</p>}
          {card}
        </div>
      </div>
    </div>
    <div className="workspace-reading studio-bottom">{children}</div>
  </section>
}
