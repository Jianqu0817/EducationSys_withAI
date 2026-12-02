import {useClassroomStore} from '../../app/classroomStore'

export function Transcript({teacher, isDemo}: {teacher: string; isDemo: boolean}) {
  const log = useClassroomStore(state => state.log)
  if (!log.length) return <p className="empty">完整的课堂发言会显示在这里。</p>
  return <div className="log-list" aria-label="完整对话记录">
    {log.map((message, index) => <article className="log-entry" key={message.id}>
      <header><b>{message.role === 'assistant' ? teacher : isDemo ? '示范学生' : '你'}</b><small>{index + 1}</small></header>
      <p>{message.content}</p>
    </article>)}
  </div>
}
