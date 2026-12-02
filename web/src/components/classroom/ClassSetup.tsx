import {useEffect, useState, type FormEvent} from 'react'
import {BookOpenCheck, ChevronRight, Plus, X} from 'lucide-react'
import type {Catalog, LiveSession} from '../../app/protocol'
import {sessions} from '../../app/connection'

export function ClassSetup({choices, persona, scene, onClose, onApply}: {
  choices: Catalog; persona: string; scene: string; onClose: () => void
  onApply: (persona: string, scene: string, topic: string, id?: string) => Promise<void>
}) {
  const [selectedPersona, setPersona] = useState(persona)
  const [selectedScene, setScene] = useState(scene)
  const [topic, setTopic] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<LiveSession[]>([])
  useEffect(() => {
    let active = true
    void sessions().then(result => {if (active) setHistory(result)})
      .catch(() => {if (active) setError('无法读取课程，请确认本机服务已启动。')})
    return () => {active = false}
  }, [])
  async function apply(id?: string) {
    setBusy(true)
    setError('')
    try { await onApply(selectedPersona, selectedScene, topic.trim(), id); onClose() }
    catch (err) { setError(err instanceof Error ? err.message : '无法打开课堂。') }
    finally { setBusy(false) }
  }
  function create(event: FormEvent) {
    event.preventDefault()
    if (topic.trim() && !busy) void apply()
  }
  return <section className="setup-panel" aria-label="开课">
    <header className="panel-heading"><div><div className="eyebrow">课堂</div><h2>新建或继续课堂</h2></div>
      <button className="icon-btn" aria-label="关闭开课窗口" onClick={onClose} disabled={busy}><X/></button>
    </header>
    <form className="setup-fields" onSubmit={create}>
      <label>今天想学什么？<input autoFocus value={topic} onChange={event => setTopic(event.target.value)}
        placeholder="例如：理解缩放点积注意力"/></label>
      <div className="setup-options">
        <label>授课老师<select value={selectedPersona} onChange={event => setPersona(event.target.value)}>
          {choices.personas.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <label>课堂背景<select value={selectedScene} onChange={event => setScene(event.target.value)}>
          {choices.scenes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
      </div>
      <button className="primary" disabled={busy || !topic.trim()}><Plus/>{busy ? '正在打开课堂…' : '确认主题并开课'}</button>
    </form>
    {error && <p className="form-error" role="alert">{error}</p>}
    {history.length > 0 && <div className="session-history"><h3>继续已有课堂</h3>
      {history.map(item => <button key={item.session_id} className="button" disabled={busy}
        onClick={() => void apply(item.session_id)}><BookOpenCheck/><span>{item.topic}</span><ChevronRight/></button>)}
    </div>}
  </section>
}
