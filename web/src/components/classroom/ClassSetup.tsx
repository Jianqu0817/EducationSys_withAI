import {useEffect, useRef, useState} from 'react'
import {X} from 'lucide-react'
import type {Catalog, LiveSession} from '../../app/protocol'
import {sessions, type ZhihuMaterial} from '../../app/connection'
import {Modal} from '../../app/dialog'
import {SessionListButton} from './SessionListButton'
import {IntakeWizard} from './IntakeWizard'

export function ClassSetup({choices, persona, scene, onClose, onEnter, material}: {
  choices: Catalog; persona: string; scene: string; onClose: () => void
  material?: ZhihuMaterial
  onEnter: (id: string, displayScene: string | undefined, signal: AbortSignal) => Promise<boolean>
}) {
  const [busy, setBusy] = useState<'intake' | 'lesson' | null>(null)
  const [loadingId, setLoadingId] = useState('')
  const [error, setError] = useState('')
  const [history, setHistory] = useState<LiveSession[]>([])
  const opening = useRef<AbortController>(null)
  const closed = useRef(false)
  useEffect(() => {
    closed.current = false
    void sessions().then(result => {if (!closed.current) setHistory(result)})
      .catch(() => {if (!closed.current) setError('无法读取已有课程，请确认本机服务已启动。')})
    return () => {
      closed.current = true
      opening.current?.abort()
    }
  }, [])

  function close() {
    if (busy === 'intake') return
    closed.current = true
    opening.current?.abort()
    onClose()
  }

  async function enter(id: string, displayScene?: string) {
    if (closed.current) return false
    const controller = new AbortController()
    opening.current = controller
    const entered = await onEnter(id, displayScene, controller.signal)
    if (!entered && !controller.signal.aborted) throw Error('页面已切换，请重试打开这节课。')
    return entered
  }

  async function resume(session: LiveSession) {
    if (busy) return
    setBusy('lesson')
    setLoadingId(session.session_id)
    setError('')
    try { await enter(session.session_id, session.scene_id ?? scene) }
    catch (err) { if (!closed.current) setError(err instanceof Error ? err.message : '无法打开课堂。') }
    finally { if (!closed.current) {setBusy(null); setLoadingId('')} }
  }

  return <Modal label="新建或继续课堂" onClose={close}><section className="setup-panel" aria-label="开课">
    <header className="panel-heading"><div><div className="eyebrow">课堂</div><h2>新建或继续课堂</h2></div>
      <button className="icon-btn" aria-label="关闭开课窗口" onClick={close} disabled={busy === 'intake'}><X/></button>
    </header>
    <IntakeWizard choices={choices} persona={persona} scene={scene} material={material} busy={busy !== null} onBusy={setBusy} onEnter={enter}/>
    {error && <p className="form-error" role="alert">{error}</p>}
    {history.length > 0 && <div className="session-history"><h3>继续已有课堂</h3>
      {history.map(item => <SessionListButton key={item.session_id} session={item} disabled={busy !== null}
        loading={loadingId === item.session_id} onResume={resume}/>)}
    </div>}
  </section></Modal>
}
