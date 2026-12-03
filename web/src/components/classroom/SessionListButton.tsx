import {BookOpen, ChevronRight, PencilLine} from 'lucide-react'
import type {LiveSession} from '../../app/protocol'

const updatedTime = new Intl.DateTimeFormat('zh-CN', {
  year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
})

export function SessionListButton({session, disabled, loading, onResume}: {
  session: LiveSession; disabled: boolean; loading?: boolean; onResume: (session: LiveSession) => Promise<void>
}) {
  const practice = session.kind === 'practice'
  const Icon = practice ? PencilLine : BookOpen
  return <button type="button" className="button session-list-button" disabled={disabled} onClick={() => void onResume(session)}>
    <Icon aria-hidden="true"/>
    <span className="session-list-label">
      <span>{session.topic}</span>
      <small>
        <span>{practice ? '练题' : '课堂'} · {session.turn_count ? session.turn_count + ' 轮' : '尚未开始'}</span>
        <time dateTime={session.updated_at}>{updatedTime.format(new Date(session.updated_at))} 更新</time>
      </small>
    </span>
    {loading ? <small>打开中…</small> : <ChevronRight aria-hidden="true"/>}
  </button>
}
