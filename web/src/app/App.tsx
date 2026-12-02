import {useCallback, useEffect, useRef, useState} from 'react'
import {BookOpen, Clapperboard, Clock3, Columns2, FlaskConical, MessageSquareText, PanelLeftClose,
  PanelLeftOpen, PanelRight, Plus, Settings2, Shapes} from 'lucide-react'
import {ClassSetup} from '../components/classroom/ClassSetup'
import {GalgameStageView} from '../components/classroom/GalgameStageView'
import {Composer, InteractionCard, StudioView} from '../components/classroom/StudioView'
import {RightDrawer, type DrawerTab} from '../components/classroom/RightDrawer'
import {MemoryCenter} from '../dashboard/MemoryCenter'
import {SettingsDialog, type DashboardSettings, type DashboardSettingsPatch} from '../dashboard/SettingsDialog'
import {ReviewQueue} from '../review/ReviewQueue'
import {enterRoom, useClassroomStore} from './classroomStore'
import {Modal} from './dialog'
import {catalog, createSession, getDoc, getView, mockMode, nativeWindow, readSSE, request, submit, type SourceDoc} from './connection'
import {demoCatalog, demoPersonaId, type Catalog, type ClassroomEvent, type LiveView} from './protocol'
import demoEvents from './paperLesson.json'

const demoTitle = '读懂缩放点积注意力'
const demoDoc: SourceDoc = {doc_id:'doc_attention_2017', title:'Attention Is All You Need',
  tier:'tier1', source_url:'https://arxiv.org/abs/1706.03762',
  chunks:[{anchor_id:'doc_attention_2017#p4:c2', page:4,
    text:'We suspect that for large values of dₖ, the dot products grow large in magnitude, pushing the softmax function into regions where it has extremely small gradients.'}]}
function replayNotation(event: ClassroomEvent): ClassroomEvent {
  if (event.type !== 'whiteboard_patch') return event
  const block = event.payload.block as {element_id?: string; data?: {markdown?: string}} | undefined
  if (block?.element_id !== 'attention-transfer' || !block.data?.markdown) return event
  const notation = '\n\n$$\n\\mathrm{softmax}(s)_i = \\frac{e^{s_i}}{\\sum_j e^{s_j}}\n$$'
  return {...event, payload:{...event.payload, block:{...block,
    data:{...block.data, markdown:block.data.markdown + notation}}}}
}
const cleanScene = {id:'clean_white', name:'极简纯白', description:'只保留老师、黑板和对话。'}
const defaultSettings: DashboardSettings = {theme:'light', font_scale:1, default_persona_id:demoPersonaId,
  default_scene_id:cleanScene.id, llm_model:'', llm_cheap_model:'', llm_vision_model:'', llm_base_url:'',
  lh_anthropic_max_tokens:2048, has_llm_api_key:false, has_anthropic_api_key:false, fake_provider:false}
const errorText = (err: unknown) => err instanceof Error ? err.message : '请求失败'
const logsOf = (view: LiveView | null) => view?.messages.map(message => ({
  id:message.message_id, role:message.role, content:message.content,
})) ?? []
const navItems = [
  {id:'classroom', label:'课堂', icon:MessageSquareText},
  {id:'memory', label:'记忆中心', icon:Shapes},
  {id:'review', label:'到期复习', icon:Clock3},
] as const
type View = typeof navItems[number]['id']

export default function App() {
  const room = useClassroomStore()
  const [view, setView] = useState<View>('classroom')
  const [collapsed, setCollapsed] = useState(false)
  const [people, setPeople] = useState<Catalog | null>(null)
  const [settings, setSettings] = useState<DashboardSettings>(defaultSettings)
  const [demoStyle, setDemoStyle] = useState<DashboardSettingsPatch>({})
  const [demo, setDemo] = useState(mockMode || new URLSearchParams(location.search).has('demo'))
  const [live, setLive] = useState<LiveView | null>(null)
  const [sessionScene, setSessionScene] = useState<string | null>(null)
  const [docs, setDocs] = useState<SourceDoc[]>([])
  const [drawer, setDrawer] = useState<DrawerTab | null>(null)
  const [quote, setQuote] = useState('')
  const [modal, setModal] = useState<'settings'|'setup'|null>(null)
  const [warning, setWarning] = useState('')
  const [catalogWarning, setCatalogWarning] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [sending, setSending] = useState(false)
  const [draft, setDraft] = useState('')
  const [replayVersion, setReplayVersion] = useState(0)
  const [connectVersion, setConnectVersion] = useState(0)
  const generation = useRef(0)
  const pendingTurn = useRef(false)
  const liveId = demo ? undefined : live?.session.session_id
  const learnerId = live?.session.learner_id || 'default_learner'
  const active = demo || !!live
  const appearance = demo ? {...settings, ...demoStyle} : settings
  const available = people ?? demoCatalog
  const scenes = [cleanScene, ...available.scenes.filter(item => item.id !== cleanScene.id)]
  const persona = (demo ? null : live?.session.persona_id) || appearance.default_persona_id
  const teacher = available.personas.find(item => item.id === persona)?.name ?? '老师'
  const scene = (demo ? null : sessionScene) || appearance.default_scene_id
  const sceneName = scenes.find(item => item.id === scene)?.name ?? cleanScene.name
  const title = demo ? demoTitle : live?.session.topic ?? '我的课堂'
  const current = room[room.layout]
  const subtitle = demo ? demoDoc.title : current.section?.stage_title ?? '互动研习'
  const stage = room.layout === 'stage'
  const currentDocs = demo ? [demoDoc] : docs
  const notice = warning || room.error

  const loadLive = useCallback(async (id: string, initialScene?: string) => {
    const ticket = ++generation.current
    const nextView = await getView(id)
    if (ticket !== generation.current) return
    pendingTurn.current = false
    setSending(false)
    setDraft('')
    setWarning('')
    setQuote('')
    setDocs([])
    setLive(nextView)
    setSessionScene(initialScene ?? null)
    setDemo(false)
    setView('classroom')
    const url = new URL(location.href)
    url.searchParams.delete('demo')
    url.searchParams.set('session', id)
    history.replaceState(null, '', url)
    void Promise.all(nextView.session.source_doc_ids.map(getDoc)).then(documents => {
      if (ticket === generation.current) setDocs(documents)
    }).catch(err => {
      if (ticket === generation.current) setWarning('部分课程资料未能加载：' + errorText(err))
    })
  }, [])

  useEffect(() => {
    let active = true
    void catalog().then(result => {if (active) setPeople(result)})
      .catch(() => {if (active) setCatalogWarning('未连接本机服务。可先观看示范课。')})
    void request<DashboardSettings>('/api/settings').then(result => {if (active) setSettings(result)})
      .catch(() => { /* Offline replay uses the shipped appearance. */ })
    const session = new URLSearchParams(location.search).get('session')
    if (session && !mockMode) void loadLive(session).catch(err => {if (active) setWarning(errorText(err))})
    return () => { active = false; generation.current++ }
  }, [loadLive])

  useEffect(() => {
    document.documentElement.dataset.theme = appearance.theme
    document.documentElement.style.setProperty('--font-scale', String(appearance.font_scale))
  }, [appearance.theme, appearance.font_scale])

  // Changing sessions or replaying resets the classroom; reconnecting does not.
  useEffect(() => {
    enterRoom(demo ? [] : logsOf(live))
    setConnecting(false)
    setQuote('')
    if (!demo) return
    const abort = new AbortController()
    const store = useClassroomStore.getState()
    const accept = (event: ClassroomEvent) => store.accept(replayNotation(event))
    void readSSE('/api/mock/stream?delay_ms=0', abort.signal, accept).catch(() => {
      if (!abort.signal.aborted) (demoEvents as ClassroomEvent[]).forEach(accept)
    })
    return () => abort.abort()
  }, [demo, live, replayVersion])

  useEffect(() => {
    if (demo || !live) return
    const controller = new AbortController()
    const sessionId = live.session.session_id
    const path = '/api/sessions/' + encodeURIComponent(sessionId)
    const historicalTurns = new Set(live.messages.map(message => message.turn_id).filter(Boolean))
    const store = useClassroomStore.getState()
    async function connect() {
      let failures = 0
      while (!controller.signal.aborted) {
        const afterSeq = useClassroomStore.getState().lastSeq
        try {
          setConnecting(true)
          await readSSE(path + '/stream?stop_on_terminal=false&after_seq=' + afterSeq, controller.signal, event => {
            setConnecting(false)
            store.accept(event)
            if (event.type === 'run_started') setWarning('')
            if ((event.type === 'run_finished' || event.type === 'run_error') && historicalTurns.has(event.turn_id ?? undefined)) {
              store.settle()
              useClassroomStore.setState({skip:false})
            } else if (event.type === 'run_finished') {
              void getView(sessionId).then(async updated => {
                if (controller.signal.aborted) return
                if (!useClassroomStore.getState().running && !pendingTurn.current) {
                  useClassroomStore.setState({log:logsOf(updated)})
                }
                const documents = await Promise.all(updated.session.source_doc_ids.map(getDoc))
                if (!controller.signal.aborted) setDocs(documents)
              }).catch(err => {
                if (!controller.signal.aborted) setWarning('课堂记录未能更新：' + errorText(err))
              })
            }
          }, () => setConnecting(false))
          if (!controller.signal.aborted) throw Error('教学服务已断开')
        } catch (err) {
          if (controller.signal.aborted) return
          failures = useClassroomStore.getState().lastSeq > afterSeq ? 1 : failures + 1
          if (failures >= 3) {setConnecting(false); setWarning(errorText(err)); return}
          setWarning('连接中断，正在接续课堂…')
          await new Promise(resolve => setTimeout(resolve, 600 * failures))
        }
      }
    }
    void connect()
    return () => controller.abort()
  }, [demo, live, connectVersion])

  useEffect(() => {
    if (!drawer || modal) return
    const close = (event: KeyboardEvent) => {if (event.key === 'Escape') setDrawer(null)}
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [drawer, modal])

  function watchDemo() {
    setDemo(true)
    setWarning('')
    setView('classroom')
    room.mode('stage')
  }

  function leaveDemo() {
    setDemo(false)
    setView('classroom')
    room.mode('studio')
    if (!live) history.replaceState(null, '', location.pathname + (nativeWindow ? '?desktop=1' : ''))
  }

  function selectLayout(layout: 'studio'|'stage') {
    room.mode(layout)
    setView('classroom')
  }

  async function apply(personaId: string, sceneId: string, topic: string, id?: string) {
    if (id) return loadLive(id)
    const created = await createSession(topic, personaId, sceneId === cleanScene.id ? 'study_warm' : sceneId)
    return loadLive(created.session.session_id, sceneId)
  }

  async function saveSettings(patch: DashboardSettingsPatch) {
    if (demo) {
      setDemoStyle(previous => ({...previous, ...patch}))
      return
    }
    const saved = await request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify(patch)})
    setSettings(saved)
    if (patch.default_scene_id) setSessionScene(null)
  }

  async function send(message: string) {
    if (!liveId || pendingTurn.current || useClassroomStore.getState().running) return false
    const ticket = generation.current
    const optimisticId = crypto.randomUUID()
    pendingTurn.current = true
    setSending(true)
    setWarning('')
    useClassroomStore.getState().user(message, optimisticId)
    try { await submit(liveId, message); return true }
    catch (err) {
      if (ticket === generation.current) {
        useClassroomStore.setState(state => ({log:state.log.filter(entry => entry.id !== optimisticId)}))
        setWarning(errorText(err))
      }
      return false
    } finally {
      if (ticket === generation.current) { pendingTurn.current = false; setSending(false) }
    }
  }

  const status = demo ? '示范回放' : connecting ? '连接中' : room.running ? '老师正在回复' :
    settings.fake_provider ? '模拟模型' : people ? '本机服务' : '未连接'
  const busy = sending || room.running
  const card = current.card && <InteractionCard key={current.card.card_id ?? current.card.title}
    card={current.card} busy={busy} isDemo={demo} onAnswer={send}/>
  const prompt = liveId ? <Composer key={liveId} busy={busy} draft={draft} onDraft={setDraft} onSend={send}/> : null
  const alert = notice && <div className="inline-alert" role="alert">{notice}
    {liveId && <button className="button" onClick={() => {setWarning(''); setConnectVersion(value => value + 1)}}>重新连接</button>}
  </div>

  return <div className={'workbench' + (collapsed ? ' nav-collapsed' : '')}>
    <aside className="sidebar" aria-label="工作台导航">
      <div className="brand"><span className="brand-icon"><BookOpen/></span>
        <span className="nav-label">LearnHarness</span></div>
      <div className="sidebar-content">
        <div className="nav-heading">学习</div>
        {navItems.map(({id, label, icon:Icon}) => <button key={id} className="nav-item"
          aria-label={label} aria-current={view === id ? 'page' : undefined} title={label}
          onClick={() => {setView(id); if (id !== 'classroom') setDrawer(null)}}><Icon/><span className="nav-label">{label}</span></button>)}
        <div className="nav-heading">课堂操作</div>
        <button className="nav-item" title="新建或继续课堂" aria-label="新建或继续课堂" onClick={() => setModal('setup')}>
          <Plus/><span className="nav-label">新建或继续课堂</span></button>
        <button className="nav-item" title="观看示范课" aria-label="观看示范课" onClick={watchDemo}>
          <FlaskConical/><span className="nav-label">观看示范课</span></button>
        {demo && <button className="nav-item" title="退出示范回放" aria-label="退出示范回放" onClick={leaveDemo}>
          <MessageSquareText/><span className="nav-label">退出示范回放</span></button>}
      </div>
      <footer className="sidebar-footer"><button className="nav-item" title="设置" aria-label="设置" onClick={() => setModal('settings')}>
        <Settings2/><span className="nav-label">设置</span></button></footer>
    </aside>

    <header className="topbar">
      <button className="icon-btn" aria-label={collapsed ? '展开导航栏' : '折叠导航栏'}
        title={collapsed ? '展开导航栏' : '折叠导航栏'} onClick={() => setCollapsed(!collapsed)}>
        {collapsed ? <PanelLeftOpen/> : <PanelLeftClose/>}</button>
      <span className="topbar-title">{navItems.find(item => item.id === view)?.label}</span>
      <nav className="layout-switch" aria-label="课堂布局">
        <button className="button" aria-pressed={view === 'classroom' && !stage} onClick={() => selectLayout('studio')}><Columns2/>工作台</button>
        <button className="button" aria-pressed={view === 'classroom' && stage} onClick={() => selectLayout('stage')}><Clapperboard/>沉浸课堂</button>
      </nav>
      <div className="topbar-actions">
        <span className="connection-label"><i/>{status}</span>
        <button className="icon-btn" title="课堂资料" aria-label="课堂资料" aria-expanded={drawer !== null}
          aria-controls="classroom-drawer" onClick={() => {
            if (drawer) setDrawer(null)
            else {setView('classroom'); setDrawer('source')}
          }}><PanelRight/></button>
      </div>
    </header>

    <main className="main-view">
      {view === 'memory' ? <MemoryCenter key={learnerId} learnerId={learnerId} isDemo={demo}/> :
        view === 'review' ? <ReviewQueue key={learnerId} learnerId={learnerId} isDemo={demo}/> :
        stage ? <GalgameStageView title={title} subtitle={subtitle}
          context={demo ? '论文精读 · 示范课' : '互动研习'}
          sceneId={scene} sceneName={sceneName} status={status} personaId={persona} teacher={teacher}
          modalOpen={modal !== null} isDemo={demo}
          onLog={() => setDrawer('log')} onReplay={() => {setWarning(''); setReplayVersion(value => value + 1)}}>
          {!active && <div className="inline-actions"><button className="primary" onClick={() => setModal('setup')}><Plus/>开课</button>
            <button className="button" onClick={watchDemo}><Clapperboard/>观看示范课</button></div>}
          {card}{alert}{prompt}
        </GalgameStageView> :
        <StudioView title={title} subtitle={subtitle} teacher={teacher} personaId={persona} isDemo={demo} active={active}
          onSetup={() => setModal('setup')} onDemo={watchDemo} onStage={() => selectLayout('stage')} onSource={() => setDrawer('source')} card={card}>
          {alert}{prompt}
        </StudioView>}
      {view === 'classroom' && !active && !stage && (alert || (catalogWarning && <p className="offline-note">{catalogWarning}</p>))}
      {drawer && <RightDrawer tab={drawer} onTab={setDrawer} onClose={() => setDrawer(null)} teacher={teacher}
        isDemo={demo} sessionId={liveId} docs={currentDocs} current={current.source} sources={current.sources}
        quote={quote} onQuote={setQuote}/>}
    </main>

    {modal === 'setup' && <Modal label="新建或继续课堂" onClose={() => setModal(null)}>
      <ClassSetup choices={{personas:available.personas, scenes}} persona={settings.default_persona_id}
        scene={settings.default_scene_id} onApply={apply} onClose={() => setModal(null)}/>
    </Modal>}
    {modal === 'settings' && <SettingsDialog settings={appearance} personas={available.personas} scenes={scenes}
      isDemo={demo} onSave={saveSettings} onClose={() => setModal(null)}/>}
  </div>
}
