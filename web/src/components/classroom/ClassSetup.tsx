import {useEffect, useState} from 'react'
import {BookOpenCheck, ChevronRight, X} from 'lucide-react'
import type {Catalog, LiveSession} from '../../app/protocol'
import {sessions} from '../../app/connection'
import {IntakeWizard} from './IntakeWizard'

export function ClassSetup({choices, persona, scene, onClose, onApply}: {
  choices: Catalog; persona: string; scene: string; onClose: () => void
  onApply: (persona: string, scene: string, topic: string, id?: string) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [history, setHistory] = useState<LiveSession[]>([])
  useEffect(() => {
    let active = true
    void sessions().then(result => {if (active) setHistory(result)})
      .catch(() => {if (active) setError('无法读取已有课程，请确认本机服务已启动。')})
    return () => {active = false}
  }, [])

  async function enter(session: LiveSession, displayScene?: string) {
    await onApply(session.persona_id ?? persona, displayScene ?? session.scene_id ?? scene, session.topic, session.session_id)
    onClose()
  }

  async function resume(session: LiveSession) {
    setBusy(true)
    setError('')
    try { await enter(session) }
    catch (err) { setError(err instanceof Error ? err.message : '无法打开课堂。') }
    finally { setBusy(false) }
  }

  return <section className="setup-panel" aria-label="开课">
    <header className="panel-heading"><div><div className="eyebrow">课堂</div><h2>新建或继续课堂</h2></div>
      <button className="icon-btn" aria-label="关闭开课窗口" onClick={onClose} disabled={busy}><X/></button>
    </header>
    <IntakeWizard choices={choices} persona={persona} scene={scene} busy={busy} onBusy={setBusy} onEnter={enter}/>
    {error && <p className="form-error" role="alert">{error}</p>}
    {history.length > 0 && <div className="session-history"><h3>继续已有课堂</h3>
      {history.map(item => <button key={item.session_id} className="button" disabled={busy}
        onClick={() => void resume(item)}><BookOpenCheck/><span>{item.topic}</span><ChevronRight/></button>)}
    </div>}
  </section>
}
