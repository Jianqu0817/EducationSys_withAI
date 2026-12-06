import {useEffect, useRef, useState} from 'react'
import {ArrowUpRight, Brain, Cpu, GraduationCap, Microscope} from 'lucide-react'
import {attachZhihu, createSession, getView, RequestError, searchZhihu, submit, type ZhihuMaterial} from '../../app/connection'

const fields = [
  {name:'AI 与科技', topic:'大模型为什么会产生幻觉？', query:'大语言模型 幻觉 原因', icon:Cpu},
  {name:'心理与行为', topic:'为什么越想做好的事，反而越容易拖延？', query:'拖延 心理学 情绪调节', icon:Brain},
  {name:'学习与成长', topic:'间隔复习为什么比集中背诵更有效？', query:'间隔复习 遗忘曲线 提取练习', icon:GraduationCap},
  {name:'科学与生活', topic:'咖啡为什么能让人清醒？', query:'咖啡因 腺苷受体 提神 原理', icon:Microscope},
]
type Field = typeof fields[number]
type Launch = {materials:ZhihuMaterial[]; sessionId?:string; attached:number; sent:boolean; sending:boolean}

function searchError(error: unknown) {
  if (error instanceof RequestError) {
    if (error.status === 503) return '知乎开放 API 尚未就绪。请在服务端配置有效的 ZHIHU_ACCESS_SECRET 后重试。'
    if (error.status === 429) return '知乎搜索额度不足或请求过于频繁，请稍后重试。'
  }
  return '暂时无法读取知乎摘要，请稍后重试。'
}

export function ZhihuKnowledge({persona, scene, disabled, onBusy, onEnter}: {
  persona: string; scene: string; disabled: boolean; onBusy: (busy: boolean) => void
  onEnter: (id: string, scene: string, signal: AbortSignal) => Promise<boolean>
}) {
  const [launching, setLaunching] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const operation = useRef<AbortController>(null)
  const launches = useRef(new Map<string, Launch>())
  useEffect(() => () => operation.current?.abort(), [])

  async function start(field: Field) {
    if (disabled || operation.current) return
    const controller = new AbortController()
    const {signal} = controller
    operation.current = controller
    setLaunching(true)
    setError('')
    onBusy(true)
    try {
      let launch = launches.current.get(field.name)
      if (!launch) {
        setStatus('正在从知乎获取讨论摘要…')
        const {results} = await searchZhihu(field.query, 'api', signal).catch(err => {throw Error(searchError(err))})
        signal.throwIfAborted()
        const materials = [...new Map(results.map(item => [item.url, item])).values()].slice(0, 2)
        if (!materials.length) throw Error('这个领域暂时没有可用于开讲的知乎摘要，请稍后重试。')
        launch = {materials, attached:0, sent:false, sending:false}
        launches.current.set(field.name, launch)
      }

      setStatus('正在准备「' + field.name + '」课堂…')
      if (!launch.sessionId) {
        const {session} = await createSession(field.topic, persona, scene, {scenario:'general', target_depth:'overview'})
        launch.sessionId = session.session_id
      }
      const id = launch.sessionId
      signal.throwIfAborted()
      for (const material of launch.materials.slice(launch.attached)) {
        await attachZhihu(id, material)
        launch.attached++
        signal.throwIfAborted()
      }

      const opening = `请围绕「${field.topic}」开始讲解。结合本课附带的知乎摘要，从一个具体例子讲清基本原理，并标明讨论的出处。`
      if (!launch.sent) {
        if (launch.sending) {
          const view = await getView(id, signal)
          launch.sent = view.messages.some(message => message.role === 'user' && message.content === opening)
        }
        if (!launch.sent) {
          launch.sending = true
          await submit(id, opening)
          launch.sent = true
        }
      }
      setStatus('正在进入课堂…')
      if (!await onEnter(id, scene, signal)) throw Error('课堂已创建，请再次点选这个领域进入。')
      launches.current.delete(field.name)
    } catch (err) {
      if (!signal.aborted) setError(err instanceof Error ? err.message : '知乎课程暂时无法开讲。')
    } finally {
      operation.current = null
      if (!signal.aborted) {
        setLaunching(false)
        setStatus('')
        onBusy(false)
      }
    }
  }

  return <section className="zhihu-knowledge" aria-label="知乎知识热区">
    <div className="zhihu-knowledge__heading"><h3>知乎知识热区</h3><span>选一个领域，马上开讲</span></div>
    <div className="zhihu-knowledge__fields">
      {fields.map(field => <button key={field.name} type="button" className="button zhihu-knowledge__field"
        disabled={disabled || launching} onClick={() => void start(field)}>
        <field.icon aria-hidden="true"/>
        <span><strong>{field.name}</strong><small>{field.topic}</small></span>
        <ArrowUpRight aria-hidden="true" className="zhihu-knowledge__arrow"/>
      </button>)}
    </div>
    {status && <p role="status">{status}</p>}
    {error && <p role="alert" className="form-error">{error}</p>}
  </section>
}
