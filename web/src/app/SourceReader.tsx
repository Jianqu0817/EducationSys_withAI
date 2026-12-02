import {Copy, ExternalLink, MessageSquareText} from 'lucide-react'
import {useEffect, useRef, useState} from 'react'
import type {Source} from './protocol'
import {nativeWindow, type SourceDoc} from './connection'

const tierLabels: Record<string, string> = {tier1:'Tier 1 · 用户资料', tier2:'Tier 2 · 教法知识库', tier3:'Tier 3 · 公网资料'}

export function SourceReader({current, sources, docs, onAsk}: {
  current: Source | null; sources: Source[]; docs: SourceDoc[]; onAsk: (quote: string) => void
}) {
  const [selectedId, setSelectedId] = useState('')
  const [copyState, setCopyState] = useState('')
  const scroller = useRef<HTMLDivElement>(null)
  const entries = new Map(docs.map(doc => [doc.doc_id, doc.title]))
  for (const source of sources) if (!entries.has(source.doc_id)) entries.set(source.doc_id, source.title || '课堂引用')
  const docId = selectedId && entries.has(selectedId) ? selectedId : (current?.doc_id || entries.keys().next().value)
  const activeDoc = docs.find(doc => doc.doc_id === docId)
  const citations = sources.filter(source => source.doc_id === docId)
  const chunks = [...(activeDoc?.chunks ?? [])]
  for (const source of citations) {
    if (!chunks.some(chunk => chunk.anchor_id === source.anchor_id)) {
      chunks.push({anchor_id: source.anchor_id, page: source.page ?? 0, text: source.quote})
    }
  }
  const tier = activeDoc?.tier ?? citations[0]?.tier
  const url = activeDoc?.source_url ?? citations[0]?.source_url
  useEffect(() => { if (current) setSelectedId(current.doc_id) }, [current])
  useEffect(() => { setCopyState('') }, [url])
  useEffect(() => {
    scroller.current?.querySelector('[aria-current="true"]')?.scrollIntoView({block:'nearest'})
  }, [docId, current?.anchor_id])

  if (!docId) return <p className="empty">这节课还没有引用。老师引用资料后，可以在这里跳到对应段落。</p>

  return <section className="source-reader" aria-label="原文资料">
    {entries.size > 1 && <select aria-label="选择课程资料" value={docId} onChange={event => setSelectedId(event.target.value)}>
      {[...entries].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>}
    <header className="source-heading">
      {tier && <span className="badge">{tierLabels[tier] ?? tier}</span>}
      <h3>{entries.get(docId)}</h3>
      {url && /^https?:\/\//i.test(url) && (nativeWindow ? <>
        <button className="button" onClick={() => {
          void navigator.clipboard.writeText(url).then(() => setCopyState('已复制来源链接'))
            .catch(() => setCopyState(url))
        }}><Copy/>复制来源链接</button>
        {copyState && <small role="status">{copyState}</small>}
      </> : <a href={url} target="_blank" rel="noreferrer">查看来源 <ExternalLink/></a>)}
    </header>
    <div className="source-scroll" ref={scroller}>
      {chunks.map(chunk => <article key={chunk.anchor_id} aria-current={chunk.anchor_id === current?.anchor_id}
        className="excerpt">
        <div className="excerpt-label"><small>{chunk.page ? '第 ' + chunk.page + ' 页' : '课堂引用'}</small>
          <button className="icon-btn" title="追问这段原文" aria-label="追问这段原文" onClick={event => {
            const selected = window.getSelection()
            onAsk(selected?.anchorNode && event.currentTarget.closest('article')?.contains(selected.anchorNode)
              ? selected.toString().trim() || chunk.text : chunk.text)
          }}><MessageSquareText/></button></div>
        <p>{chunk.text}</p>
      </article>)}
    </div>
  </section>
}
