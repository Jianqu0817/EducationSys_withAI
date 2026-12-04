import {useClassroomStore} from '../../app/classroomStore'
import {nativeWindow} from '../../app/connection'
import {MarkdownText} from '../MarkdownText'

export function Transcript({teacher, isDemo, formatLearner = false}: {teacher: string; isDemo: boolean; formatLearner?: boolean}) {
  const log = useClassroomStore(state => state.log)
  if (!log.length) return <p className="empty">完整的课堂发言会显示在这里。</p>
  return <div className="log-list" aria-label="完整对话记录">
    {log.map((message, index) => <article className="log-entry" key={message.id}>
      <header><b>{message.role === 'assistant' ? teacher : isDemo ? '示范学生' : '你'}</b><small>{index + 1}</small></header>
      {message.role === 'assistant' ? <div className="message-copy classroom-rich-text transcript-markdown">
        <MarkdownText source={message.content} links={nativeWindow ? 'desktop' : 'web'}/>
      </div> : formatLearner ? <div className="message-copy classroom-rich-text transcript-markdown">
        <MarkdownText source={message.content}/>
      </div> : <p>{message.content}</p>}
    </article>)}
  </div>
}
