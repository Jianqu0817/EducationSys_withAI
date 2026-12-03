import {useEffect, useState} from 'react'
import {Clapperboard, Plus} from 'lucide-react'
import {sessions} from '../../app/connection'
import {SessionListButton} from './SessionListButton'
import type {LiveSession} from '../../app/protocol'

export function ClassroomStart({onSetup, onDemo, onResume}: {
  onSetup: () => void; onDemo: () => void; onResume: (session: LiveSession) => Promise<void>
}) {
  const [recent, setRecent] = useState<LiveSession[]>([])
  const [loadingId, setLoadingId] = useState('')
  const [error, setError] = useState('')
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
        <button type="button" className="primary" onClick={onSetup}><Plus/>开课</button>
        <button type="button" className="button" onClick={onDemo}><Clapperboard/>观看示范课</button>
      </div>
    </div>
    {recent.length > 0 && <div className="classroom-start__recent">
      <h3>继续最近的课堂</h3>
      {recent.map(item => <SessionListButton key={item.session_id} session={item}
        disabled={!!loadingId} loading={item.session_id === loadingId} onResume={resume}/>)}
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>
}
