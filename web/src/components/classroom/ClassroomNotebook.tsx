import {createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode, type RefObject} from 'react'
import {Bookmark, ExternalLink, Pencil, Plus, Trash2} from 'lucide-react'
import {nativeWindow, type SourceDoc} from '../../app/connection'
import {submitTextarea} from '../../app/shortcuts'
import {MarkdownText} from '../MarkdownText'

type Passage = {target:string; quote:string; start:number}
type Entry = {id:string; text:string} & (
  {kind:'note'} | {kind:'bookmark'; target:string} | {kind:'underline'; target:string; start:number}
)
const empty: Entry[] = []
const NotebookContext = createContext<{
  enabled:boolean; entries:Entry[]; save:(entry:Entry) => boolean; remove:(id:string) => boolean
}>({enabled:false, entries:empty, save:() => false, remove:() => false})
const highlightName = 'classroom-underline'
const labels = {note:'笔记', bookmark:'对话收藏', underline:'划线'}
export const messageTarget = (id: string) => 'message:' + id
export const sourceTarget = (id: string) => 'source:' + id

function readNotebook(key: string | null): Entry[] {
  if (!key) return empty
  try {
    const entries: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
    return Array.isArray(entries) ? entries : empty
  } catch { return empty }
}

export function ClassroomNotebookProvider({session, children}: {session?: string; children: ReactNode}) {
  const key = session ? 'lh.classroom.notebook.' + session : null
  const [revision, setRevision] = useState(0)
  const [error, setError] = useState('')
  const entries = useMemo(() => readNotebook(key), [key, revision])
  useEffect(() => {
    setError('')
    function onStorage(event: StorageEvent) {
      if (event.key === key || event.key === null) setRevision(value => value + 1)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [key])

  function update(change: (items: Entry[]) => Entry[]) {
    if (!key) return false
    try {
      localStorage.setItem(key, JSON.stringify(change(readNotebook(key))))
      setRevision(value => value + 1)
      setError('')
      return true
    } catch {
      setError('课堂笔记未保存，请检查浏览器的本地存储设置。')
      return false
    }
  }

  return <NotebookContext.Provider value={{
    enabled:!!key, entries,
    save:entry => update(items => {
      const index = items.findIndex(item => item.id === entry.id)
      return index < 0 ? [entry, ...items] : items.map(item => item.id === entry.id ? entry : item)
    }),
    remove:id => update(items => items.filter(item => item.id !== id)),
  }}>
    {children}
    {error && <p className="notebook-storage-error form-error" role="alert">{error}</p>}
  </NotebookContext.Provider>
}

export function MessageBookmark({messageId, text}: {messageId: string; text: string}) {
  const {enabled, entries, save, remove} = useContext(NotebookContext)
  if (!enabled || !text.trim()) return null
  const target = messageTarget(messageId)
  const id = 'bookmark:' + target
  const saved = entries.some(entry => entry.id === id)
  return <button className="icon-btn notebook-bookmark" type="button" title={saved ? '取消收藏' : '收藏对话'}
    aria-label="收藏对话" aria-pressed={saved}
    onClick={() => saved ? remove(id) : save({id, kind:'bookmark', target, text})}>
    <Bookmark aria-hidden="true"/>
  </button>
}

export function selectedPassage(root: HTMLElement, range: Range): Passage | undefined {
  const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
  const element = start?.closest<HTMLElement>('[data-notebook-target]')
  if (!element?.dataset.notebookTarget || !root.contains(element) || !element.contains(range.endContainer)) return
  const quote = range.toString()
  if (!quote.trim()) return
  const before = range.cloneRange()
  before.selectNodeContents(element)
  before.setEnd(range.startContainer, range.startOffset)
  return {target:element.dataset.notebookTarget, quote:quote.trim(), start:before.toString().length + quote.length - quote.trimStart().length}
}

function restoreRange(element: HTMLElement, entry: Extract<Entry, {kind:'underline'}>) {
  const content = element.textContent ?? ''
  let start = entry.start
  if (content.slice(start, start + entry.text.length) !== entry.text) {
    start = content.indexOf(entry.text)
    if (start < 0 || start !== content.lastIndexOf(entry.text)) return
  }
  const end = start + entry.text.length
  const range = document.createRange()
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  let offset = 0
  let foundStart = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const next = offset + (node.textContent?.length ?? 0)
    if (!foundStart && start < next) {
      range.setStart(node, start - offset)
      foundStart = true
    }
    if (foundStart && end <= next) {
      range.setEnd(node, end - offset)
      return range
    }
    offset = next
  }
}

export function useNotebookUnderline(root: RefObject<HTMLElement | null>, active: boolean) {
  const {enabled, entries, save} = useContext(NotebookContext)
  useEffect(() => {
    const element = root.current
    if (!active || !enabled || !element || !CSS.highlights) return
    const marks = entries.filter(entry => entry.kind === 'underline')
    if (marks.length === 0) return
    const highlight = CSS.highlights.get(highlightName) ?? new Highlight()
    CSS.highlights.set(highlightName, highlight)
    let ranges: Range[] = []
    const refresh = () => {
      ranges.forEach(range => highlight.delete(range))
      ranges = []
      const targets = new Map(Array.from(element.querySelectorAll<HTMLElement>('[data-notebook-target]'),
        node => [node.dataset.notebookTarget, node]))
      for (const entry of marks) {
        const target = targets.get(entry.target)
        const range = target && restoreRange(target, entry)
        if (range) {
          highlight.add(range)
          ranges.push(range)
        }
      }
    }
    const observer = new MutationObserver(refresh)
    observer.observe(element, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['data-notebook-target']})
    refresh()
    return () => {
      observer.disconnect()
      ranges.forEach(range => highlight.delete(range))
    }
  }, [active, enabled, entries, root])

  return active && enabled ? (passage: Passage) => save({
    id:JSON.stringify(['underline', passage.target, passage.start, passage.quote]),
    kind:'underline', target:passage.target, start:passage.start, text:passage.quote,
  }) : undefined
}

export function NotebookPanel({docs, onLocate}: {docs: SourceDoc[]; onLocate: (id: string) => void}) {
  const {entries, save, remove} = useContext(NotebookContext)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<string>()
  const [copyState, setCopyState] = useState<{id:string; text:string}>()
  const noteInput = useRef<HTMLTextAreaElement>(null)

  function submitNote(event: FormEvent) {
    event.preventDefault()
    if (!draft.trim() || !save({id:editing ?? crypto.randomUUID(), text:draft.trim(), kind:'note'})) return
    setDraft('')
    setEditing(undefined)
  }

  return <div className="drawer-stack notebook-panel">
    <form className="setup-fields" onSubmit={submitNote}>
      <label>{editing ? '编辑笔记' : '快捷笔记'}
        <textarea ref={noteInput} rows={3} maxLength={2000} value={draft} placeholder="记下自己的理解或待查的问题"
          onChange={event => setDraft(event.target.value)} onKeyDown={event => submitTextarea(event, !!draft.trim())}/>
      </label>
      <div className="inline-actions">
        <button type="submit" className="primary" disabled={!draft.trim()}><Plus/>{editing ? '保存修改' : '保存笔记'}</button>
        {editing && <button className="button" type="button" onClick={() => {setEditing(undefined); setDraft('')}}>取消</button>}
      </div>
    </form>
    {entries.length === 0 && <p className="empty">收藏对话或选中文字划线，即可在这里回顾。</p>}
    {entries.map(entry => {
      const messageId = entry.kind !== 'note' && entry.target.startsWith('message:') ? entry.target.slice('message:'.length) : undefined
      const sourceUrl = entry.kind === 'underline' && entry.target.startsWith('source:')
        ? docs.find(doc => doc.chunks.some(chunk => sourceTarget(chunk.anchor_id) === entry.target))?.source_url : undefined
      return <article key={entry.id} className="log-entry notebook-entry">
        <header><strong>{labels[entry.kind]}</strong><div className="inline-actions">
          {entry.kind === 'note' && <button type="button" className="icon-btn" aria-label="编辑笔记" title="编辑笔记"
            onClick={() => {setEditing(entry.id); setDraft(entry.text); noteInput.current?.focus()}}><Pencil/></button>}
          <button type="button" className="icon-btn" aria-label={'删除' + labels[entry.kind]} title={'删除' + labels[entry.kind]}
            onClick={() => {
              if (remove(entry.id) && editing === entry.id) {setEditing(undefined); setDraft('')}
            }}><Trash2/></button>
        </div></header>
        {entry.kind === 'bookmark' ? <div className="classroom-rich-text transcript-markdown">
          <MarkdownText source={entry.text} links={nativeWindow ? 'desktop' : 'web'}/>
        </div> : <p>{entry.text}</p>}
        {messageId && <button className="button" type="button" onClick={() => onLocate(messageId)}>回到对话</button>}
        {sourceUrl && (nativeWindow ? <>
          <button className="button" type="button" onClick={() => {
            void navigator.clipboard.writeText(sourceUrl).then(() => setCopyState({id:entry.id, text:'已复制来源链接'}))
              .catch(() => setCopyState({id:entry.id, text:sourceUrl}))
          }}>复制知乎来源链接</button>
          {copyState?.id === entry.id && <small role="status">{copyState.text}</small>}
        </> : <a href={sourceUrl} target="_blank" rel="noreferrer">查看知乎来源 <ExternalLink aria-hidden="true"/></a>)}
      </article>
    })}
  </div>
}
