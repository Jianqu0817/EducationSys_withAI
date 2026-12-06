import {useEffect, useId, useState} from 'react'
import {BookOpen, HelpCircle, Lightbulb} from 'lucide-react'
import {MarkdownText} from '@/components/MarkdownText'
import {asText, type BoardBlock} from '@/whiteboard/boardState'
import {lessonRequest} from './data'

const modes = [
  {id:'why', label:'这步没懂', Icon:HelpCircle},
  {id:'analogy', label:'换个生活比喻', Icon:Lightbulb},
  {id:'source', label:'看原文出处', Icon:BookOpen},
] as const
type Mode = typeof modes[number]['id']
type Reply = {answer?:string; sources?:{title:string; doc_id:string; anchor_id:string; page?:number; quote:string; source_url?:string}[]}

export function BoardExplanation({sessionId, block}: {sessionId:string; block:BoardBlock}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<Mode>()
  const [response, setResponse] = useState<Reply>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [attempt, retry] = useState(0)
  const title = (block.title || asText(block.data.alt) || '板书内容').slice(0, 500)
  const snippet = (asText(block.data.markdown) || asText(block.data.latex) || asText(block.data.caption)
    || asText(block.data.source) || asText(block.data.expression)).slice(0, 3000)

  useEffect(() => {
    if (!open || !mode) return
    const controller = new AbortController()
    setLoading(true)
    setError('')
    setResponse(undefined)
    void lessonRequest<Reply>(sessionId, 'board-explain', {method:'POST', signal:controller.signal, body:JSON.stringify({
      element_id:block.element_id, title, snippet, mode,
    })}).then(reply => {if (!controller.signal.aborted) setResponse(reply)})
      .catch(failure => {if (!controller.signal.aborted) setError(failure.message || '暂时无法读取解释。')})
      .finally(() => {if (!controller.signal.aborted) setLoading(false)})
    return () => controller.abort()
  }, [open, mode, attempt, sessionId, block.element_id, title, snippet])

  return <div className="board-explain">
    <button type="button" className="blackboard__download" popoverTarget={id} aria-controls={id}
      aria-label={'追问板书：' + title}><HelpCircle size={16}/>追问这块板书</button>
    <div id={id} popover="auto" className="board-explain__panel" onToggle={event => {
      const visible = event.newState === 'open'
      setOpen(visible)
      if (!visible) setMode(undefined)
    }}>
      <strong>{title}</strong>
      <div role="group" aria-label="板书追问方式" className="board-explain__modes">
        {modes.map(({id, label, Icon}) => <button key={id} className="button" type="button" aria-pressed={mode === id}
          onClick={() => {setMode(id); retry(count => count + 1)}}><Icon size={14}/>{label}</button>)}
      </div>
      <div aria-live="polite">
        {loading ? <p>正在查找解释…</p> : error ? <p role="alert">{error}</p> : response?.answer ? <MarkdownText source={response.answer}/> :
          response?.sources?.length ? response.sources.map(source => <blockquote key={source.anchor_id}>
            {source.source_url && /^https?:\/\//i.test(source.source_url) ?
              <a href={source.source_url} target="_blank" rel="noreferrer">{source.title}</a> : <strong>{source.title}</strong>}
            {source.page ? <span> · 第 {source.page} 页</span> : null}
            <p>{source.quote}</p>
          </blockquote>) : response && <p>当前课程没有找到相关原文。</p>}
      </div>
    </div>
  </div>
}
