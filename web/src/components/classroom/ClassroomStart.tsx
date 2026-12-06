import {useEffect, useState} from 'react'
import {Clapperboard, Plus} from 'lucide-react'
import {sessions} from '../../app/connection'
import {SessionListButton} from './SessionListButton'
import {ZhihuKnowledge} from './ZhihuKnowledge'
import type {LiveSession} from '../../app/protocol'

export function ClassroomStart({onSetup, onDemo, onResume, persona, scene, onEnter}: {
  onSetup: () => void; onDemo: () => void; onResume: (session: LiveSession) => Promise<void>
  persona: string; scene: string
  onEnter: (id: string, scene: string, signal: AbortSignal) => Promise<boolean>
}) {
  const [recent, setRecent] = useState<LiveSession[]>([])
  const [loadingId, setLoadingId] = useState('')
  const [error, setError] = useState('')
  const [launching, setLaunching] = useState(false)
  useEffect(() => {
    let active = true
    void sessions().then(items => {if (active) setRecent(items.slice(0, 3))})
      .catch(() => {if (active) setError('无法读取最近课堂。你仍可观看示范课。')})
    return () => {active = false}
  }, [])

  async function resume(session: LiveSession) {
    setLoadingId(session.session_id)
    setError('')
    try { await onResume(session) }
    catch (err) { setError(err instanceof Error ? err.message : '无法打开课堂。') }
    finally { setLoadingId('') }
  }

  return <section className="classroom-start" aria-label="开始学习">
    <div className="classroom-start__intro">
      <h2>今天想学什么？</h2>
      <p>带着一个问题开课，或先观摩一节论文精读示范课。</p>
      <div className="inline-actions">
        <button type="button" className="primary" disabled={launching} onClick={onSetup}><Plus/>开课</button>
        <button type="button" className="button" disabled={launching} onClick={onDemo}><Clapperboard/>观看示范课</button>
      </div>
    </div>
    <ZhihuKnowledge persona={persona} scene={scene} disabled={!!loadingId} onBusy={setLaunching} onEnter={onEnter}/>
    {recent.length > 0 && <div className="classroom-start__recent">
      <h3>继续最近的课堂</h3>
      {recent.map(item => <SessionListButton key={item.session_id} session={item}
        disabled={launching || !!loadingId} loading={item.session_id === loadingId} onResume={resume}/>)}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>
}
