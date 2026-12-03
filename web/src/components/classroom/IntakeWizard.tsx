import {useEffect, useRef, useState, type FormEvent} from 'react'
import {ArrowLeft, BookOpenCheck, FileText, Paperclip, Plus, Send} from 'lucide-react'
import {
  createSession, getIntake, getView, prepareIntake, RequestError, sendIntakeMessage, startIntake, uploadGrounding,
} from '../../app/connection'
import type {Catalog, IntakeView, LiveSession, Scenario, TargetDepth} from '../../app/protocol'

const draftKey = 'lh.intake.course'
const actions = {
  send:'教研员正在回复…', upload:'正在读取资料…', prepare:'正在备课…',
  direct:'正在创建课堂…', resume:'正在打开课堂…', restore:'正在恢复立约…',
}

export function IntakeWizard({choices, persona, scene, busy, onBusy, onEnter}: {
  choices: Catalog
  persona: string
  scene: string
  busy: boolean
  onBusy: (value: boolean) => void
  onEnter: (session: LiveSession, displayScene?: string) => Promise<void>
}) {
  const [savedId] = useState(() => localStorage.getItem(draftKey))
  const [unreadId, setUnreadId] = useState(savedId)
  const [view, setView] = useState<IntakeView | null>(null)
  const [restoring, setRestoring] = useState(Boolean(savedId))
  const [direct, setDirect] = useState(false)
  const [message, setMessage] = useState('')
  const [topic, setTopic] = useState('')
  const [selectedPersona, setPersona] = useState(persona)
  const [selectedScene, setScene] = useState(scene)
  const [scenario, setScenario] = useState<Scenario>('paper')
  const [depth, setDepth] = useState<TargetDepth>('apply')
  const [action, setAction] = useState<keyof typeof actions | null>(null)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [created, setCreated] = useState<{session:LiveSession;displayScene?:string} | null>(null)
  const mounted = useRef(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const replyInput = useRef<HTMLTextAreaElement>(null)
  const conversation = useRef<HTMLDivElement>(null)
  const blocked = busy || restoring
  const editable = !blocked && !unreadId
  const inClass = view?.phase === 'lesson'
  const ready = view?.decision.ready && view.phase === 'ready'
  const lastMessage = view?.messages.at(-1)
  const unanswered = lastMessage?.role === 'user' ? lastMessage.content : ''
  const draftMessage = message.trim() || unanswered

  useEffect(() => {
    const controller = new AbortController()
    mounted.current = true
    if (savedId) {
      void getIntake(savedId, controller.signal).then(result => {
        setView(result)
        setUnreadId(null)
      }).catch(err => {
        if (controller.signal.aborted) return
        if (err instanceof RequestError && err.status === 404) {
          if (localStorage.getItem(draftKey) === savedId) localStorage.removeItem(draftKey)
          setUnreadId(null)
        } else setError('未能恢复立约。请重新读取草稿。')
      }).finally(() => {
        if (!controller.signal.aborted) setRestoring(false)
      })
    }
    return () => {
      mounted.current = false
      controller.abort()
    }
  }, [savedId])

  useEffect(() => {
    if (conversation.current) conversation.current.scrollTop = conversation.current.scrollHeight
  }, [view, direct])

  async function run(kind: keyof typeof actions, operation: () => Promise<void>) {
    if (blocked) return
    onBusy(true)
    setAction(kind)
    setError('')
    try { await operation() }
    catch (err) { if (mounted.current) setError(err instanceof Error ? err.message : '操作未完成。') }
    finally {
      if (mounted.current) {
        setAction(null)
        onBusy(false)
      }
    }
  }

  async function ensureIntake() {
    if (view) return view.id
    const draft = await startIntake()
    localStorage.setItem(draftKey, draft.course_id)
    setView(draft.view)
    return draft.course_id
  }

  async function refresh(id: string) {
    try {
      setView(await getIntake(id))
      setUnreadId(null)
    } catch (err) {
      if (err instanceof RequestError && err.status === 404) {
        if (localStorage.getItem(draftKey) === id) localStorage.removeItem(draftKey)
        setView(null)
        setUnreadId(null)
        return
      }
      setUnreadId(id)
      throw err
    }
  }

  function send(event: FormEvent) {
    event.preventDefault()
    const text = draftMessage
    if (!editable || !text) return
    void run('send', async () => {
      const id = await ensureIntake()
      try {
        const response = await sendIntakeMessage(id, text)
        setView(response.view)
        setMessage('')
        replyInput.current?.focus()
      } catch (err) {
        // The server records the learner message before asking the model.
        await refresh(id)
        throw err
      }
    })
  }

  function addFiles(files: File[]) {
    if (!editable || !files.length || inClass) return
    void run('upload', async () => {
      const id = await ensureIntake()
      const failures: string[] = []
      for (const file of files) {
        try { await uploadGrounding(file, {course_id:id}) }
        catch (err) { failures.push(file.name + '：' + (err instanceof Error ? err.message : '添加失败。')) }
      }
      // Attaching material invalidates the previous decision. Use the server's new state.
      await refresh(id)
      if (failures.length) throw Error(failures.join('；'))
    })
  }

  async function enter(session: LiveSession, displayScene?: string) {
    if (!mounted.current) return
    setCreated({session, displayScene})
    await onEnter(session, displayScene)
    if (localStorage.getItem(draftKey) === view?.id) localStorage.removeItem(draftKey)
  }

  function prepare() {
    if (!view || !editable) return
    const id = view.id
    if (inClass) {
      void run('resume', async () => enter((await getView(id)).session))
      return
    }
    if (!ready) return
    void run('prepare', async () => {
      const {session} = await prepareIntake(id, persona, scene)
      await enter(session)
    })
  }

  function skip() {
    if (!topic && view?.messages.some(item => item.role === 'user')) setTopic(view.title)
    setError('')
    setDirect(true)
  }

  function openDirect(event: FormEvent) {
    event.preventDefault()
    if (!editable || !topic.trim()) return
    void run('direct', async () => {
      const {session} = await createSession(topic.trim(), selectedPersona,
        selectedScene,
        {scenario, target_depth:depth, source_doc_ids:view?.source_doc_ids ?? []})
      await enter(session, selectedScene)
    })
  }

  return <div className="setup-fields">
    {restoring ? <p role="status">正在恢复上次的立约…</p> : unreadId ?
      <button className="button" disabled={blocked} onClick={() => void run('restore', () => refresh(unreadId))}>
        重新读取草稿
      </button> : created ?
      <button className="primary" disabled={blocked} onClick={() => void run('resume', () => enter(created.session, created.displayScene))}>
        <BookOpenCheck/>继续进入《{created.session.topic}》
      </button> : <>
        {inClass ? <>
          <h3>{view.title}</h3>
          <p>这堂课已备好，可以继续上课。</p>
        </> : direct ? <form id="direct-course" className="setup-fields" onSubmit={openDirect}>
          <button type="button" className="button" style={{justifySelf:'start'}} disabled={blocked}
            onClick={() => {setError(''); setDirect(false)}}><ArrowLeft/>返回立约</button>
          <label>今天想学什么？<input autoFocus value={topic} disabled={blocked} onChange={event => setTopic(event.target.value)}
            placeholder="例如：理解缩放点积注意力"/></label>
          <div className="setup-options">
            <label>授课老师<select value={selectedPersona} disabled={blocked} onChange={event => setPersona(event.target.value)}>
              {choices.personas.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <label>课堂背景<select value={selectedScene} disabled={blocked} onChange={event => setScene(event.target.value)}>
              {choices.scenes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select></label>
            <label>学习场景<select value={scenario} disabled={blocked} onChange={event => setScenario(event.target.value as Scenario)}>
              <option value="paper">论文深读</option><option value="exam">考试备考</option>
              <option value="skill">技能实操</option><option value="general">通识探索</option>
            </select></label>
            <label>目标深度<select value={depth} disabled={blocked} onChange={event => setDepth(event.target.value as TargetDepth)}>
              <option value="overview">了解概念</option><option value="apply">能够应用</option><option value="mastery">独立迁移</option>
            </select></label>
          </div>
        </form> : <>
          <div>
            <h3>先和教研员聊两句</h3>
            <p>聊清目标、材料和起点后，由{choices.personas.find(item => item.id === persona)?.name ?? '默认老师'}授课。</p>
          </div>
          <div ref={conversation} role="log" aria-label="立约对话" style={{
            display:'grid', gap:'var(--space-2)', maxBlockSize:'min(15rem, 28dvh)', overflowY:'auto',
          }}>
            {view ? view.messages.map((item, index) => <div key={index} style={{
              padding:'var(--space-2) var(--space-3)', background:'var(--color-canvas)',
              borderRadius:'var(--radius-sm)', justifySelf:item.role === 'user' ? 'end' : 'stretch',
              maxInlineSize:item.role === 'user' ? '90%' : '100%', minInlineSize:0,
            }}>
              {item.role !== 'system' && <div className="eyebrow">{item.role === 'user' ? '我' : item.speaker ?? '教研员'}</div>}
              <p style={{whiteSpace:'pre-wrap', overflowWrap:'anywhere'}}>{item.content}</p>
            </div>) : <p>这次想学什么？学完希望能做什么？也可以先添加一份资料。</p>}
          </div>
          <form onSubmit={send} className="setup-fields">
            <textarea ref={replyInput} aria-label="回复教研员" value={message} rows={2} readOnly={blocked}
              onChange={event => setMessage(event.target.value)} placeholder="例如：我学过矩阵，想会用特征值判断哪些方向只会缩放。"/>
            <button type="submit" className={ready ? 'button' : 'primary'} style={{justifySelf:'end'}} disabled={blocked || !draftMessage}>
              <Send/>{unanswered && !message.trim() ? '重试上一条' : '发送给教研员'}
            </button>
          </form>
          {view && (view.decision.goal || view.decision.level) && <section aria-label="学习契约" className="setup-fields"
            style={{border:'var(--line-thin) solid var(--color-border)', borderRadius:'var(--radius-sm)', padding:'var(--space-3)'}}>
            <h3>学习契约 · {ready ? '可确认' : '整理中'}</h3>
            <dl>
              <dt className="eyebrow">目标</dt><dd>{view.decision.goal || '待确认'}</dd>
              <dt className="eyebrow">学习起点</dt><dd>{view.decision.level || '待确认'}</dd>
            </dl>
          </section>}
        </>}
        {!inClass && <div className="setup-fields" style={{
          padding:'var(--space-3)', border:'var(--line-thin) dashed var(--color-border)', borderRadius:'var(--radius-sm)',
          background:dragging ? 'var(--color-canvas)' : undefined,
        }} onDragOver={event => {
          event.preventDefault()
          event.dataTransfer.dropEffect = editable ? 'copy' : 'none'
          if (editable) setDragging(true)
        }} onDragLeave={() => setDragging(false)} onDrop={event => {
          event.preventDefault()
          setDragging(false)
          addFiles(Array.from(event.dataTransfer.files))
        }}>
          <div className="inline-actions">
            <button type="button" className="button" disabled={blocked} onClick={() => fileInput.current?.click()}>
              <Paperclip/>添加资料
            </button>
            <span>可拖入 PDF、MD 或 TXT</span>
          </div>
          <input ref={fileInput} type="file" accept=".pdf,.md,.txt" multiple hidden onChange={event => {
            addFiles(Array.from(event.target.files ?? []))
            event.target.value = ''
          }}/>
          {(view?.attached_materials.length ?? 0) > 0 && <ul aria-label="已添加资料">
            {view?.attached_materials.map(item => <li key={item.doc_id} className="inline-actions">
              <FileText/><span style={{overflowWrap:'anywhere'}}>{item.title}</span>
            </li>)}
          </ul>}
        </div>}
        <div className="inline-actions" style={{justifyContent:'flex-end'}}>
          {!direct && !inClass && <button type="button" className="button" disabled={blocked} onClick={skip}>
            跳过直接开课
          </button>}
          {direct && !inClass ? <button type="submit" className="primary" form="direct-course" disabled={blocked || !topic.trim()}>
            <Plus/>确认主题并开课
          </button> : <button type="button" className="primary" disabled={blocked || (!ready && !inClass)} onClick={prepare}>
            <BookOpenCheck/>{inClass ? '继续进入课堂' : '一键备课开讲'}
          </button>}
        </div>
      </>}
    {action && <p role="status">{actions[action]}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>
}
