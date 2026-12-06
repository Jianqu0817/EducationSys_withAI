import {useEffect, useRef, useState, type FormEvent} from 'react'
import {searchZhihu, type ZhihuMaterial} from '../../app/connection'

type Mode = 'cli' | 'api' | 'paste'

export function ZhihuMaterials({disabled, onAttach}: {disabled:boolean; onAttach:(material:ZhihuMaterial)=>void}) {
  const [mode, setMode] = useState<Mode>('cli')
  const [query, setQuery] = useState('')
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [author, setAuthor] = useState('')
  const [excerpt, setExcerpt] = useState('')
  const [hits, setHits] = useState<ZhihuMaterial[] | null>(null)
  const [error, setError] = useState('')
  const [searching, setSearching] = useState(false)
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => pending.current?.abort(), [])

  async function submit(event:FormEvent) {
    event.preventDefault()
    if (disabled || pending.current) return
    setError('')
    if (mode === 'paste') {
      onAttach({url:url.trim(), title:title.trim(), author:author.trim(), excerpt:excerpt.trim(), form:'excerpt'})
      return
    }
    const controller = new AbortController()
    pending.current = controller
    setSearching(true)
    setHits(null)
    try { setHits((await searchZhihu(query.trim(), mode, controller.signal)).results) }
    catch (err) { if (!controller.signal.aborted) setError(err instanceof Error ? err.message : '搜索失败。') }
    finally {
      pending.current = null
      if (!controller.signal.aborted) setSearching(false)
    }
  }

  return <details>
    <summary>添加知乎材料</summary>
    <form className="setup-fields" onSubmit={submit}>
      <label>材料来源<select value={mode} disabled={disabled || searching} onChange={event => {
        setMode(event.target.value as Mode); setError(''); setHits(null)
      }}>
        <option value="cli">搜索知乎（官方 CLI）</option>
        <option value="api">搜索知乎（开放 API）</option>
        <option value="paste">粘贴原帖选段</option>
      </select></label>
      {mode === 'paste' ? <>
        <label>知乎原帖链接<input type="url" required value={url} disabled={disabled} onChange={e=>setUrl(e.target.value)}/></label>
        <label>选取的原段<textarea required maxLength={20000} rows={3} value={excerpt} disabled={disabled}
          onChange={e=>setExcerpt(e.target.value)}/></label>
        <label>标题（可选）<input maxLength={400} value={title} disabled={disabled} onChange={e=>setTitle(e.target.value)}/></label>
        <label>作者（可选）<input maxLength={160} value={author} disabled={disabled} onChange={e=>setAuthor(e.target.value)}/></label>
        <button type="submit" className="button" disabled={disabled || !excerpt.trim() || !url.trim()}>将选段加入本课</button>
      </> : <>
        <label>搜索词<input required maxLength={140} value={query} disabled={disabled || searching}
          onChange={e=>{setQuery(e.target.value); setHits(null); setError('')}}/></label>
        <button type="submit" className="button" disabled={disabled || searching || !query.trim()}>
          {searching ? '正在搜索…' : '搜索知乎'}
        </button>
      </>}
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {hits && (hits.length ? <ul aria-label="知乎搜索结果">{hits.map((hit, i) =>
      <li key={hit.url + i}>
        <a href={hit.url} target="_blank" rel="noreferrer">{hit.title}</a>
        {hit.author && <span> · {hit.author}</span>}
        <p>{hit.excerpt}</p>
        <button type="button" className="button" disabled={disabled} onClick={()=>onAttach(hit)}>将摘要加入本课</button>
      </li>)}</ul> : <p role="status">没有找到可加入本课的摘要。</p>)}
  </details>
}
