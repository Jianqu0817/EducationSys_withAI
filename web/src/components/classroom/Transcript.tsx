import {useRef} from 'react'
import {useClassroomStore} from '../../app/classroomStore'
import {nativeWindow} from '../../app/connection'
import {SelectionAskButton} from '../../app/SourceReader'
import {MarkdownText} from '../MarkdownText'
import {MessageBookmark, messageTarget} from './ClassroomNotebook'

export function Transcript({teacher, isDemo}: {teacher: string; isDemo: boolean}) {
  const log = useClassroomStore(state => state.log)
  const root = useRef<HTMLDivElement>(null)
  if (!log.length) return <p className="empty">完整的课堂发言会显示在这里。</p>
  return <div className="log-list" aria-label="完整对话记录" ref={root}>
    {log.map((message, index) => <article className="log-entry" key={message.id}>
      <header><b>{message.role === 'assistant' ? teacher : isDemo ? '示范学生' : '你'}</b><div className="inline-actions">
        <small>{index + 1}</small>
        {message.role === 'assistant' && <MessageBookmark messageId={message.id} text={message.content}/>}
      </div></header>
      {message.role === 'assistant' ? <div className="message-copy classroom-rich-text transcript-markdown"
        data-notebook-target={messageTarget(message.id)}>
        <MarkdownText source={message.content} links={nativeWindow ? 'desktop' : 'web'}/>
      </div> : <p>{message.content}</p>}
    </article>)}
    <SelectionAskButton root={root} annotate/>
  </div>
}
