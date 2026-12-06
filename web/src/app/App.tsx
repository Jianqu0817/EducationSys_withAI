import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react'
import {flushSync} from 'react-dom'
import {Clapperboard, Columns2, ClipboardCheck, FolderOpen, SlidersHorizontal, X} from 'lucide-react'
import {CommandApprovalModal, WorkspaceModal} from '../addons/CommandApprovalModal'
import {PersonaWorkshopModal} from '../addons/PersonaWorkshopModal'
import {ClassSetup} from '../components/classroom/ClassSetup'
import {GalgameStageView} from '../components/classroom/GalgameStageView'
import {ClassroomActionsContext, ClassroomTimingContext, defaultClassroomTiming} from '../components/classroom/GalgameDialogBox'
import {LessonSummaryCard} from '../components/classroom/LessonSummaryCard'
import {useClassroomSound, useDictation} from './useClassroomSound'
import {Composer, InteractionCard, StudioView, ClassroomControls} from '../components/classroom/StudioView'
import {RightDrawer, type DrawerTab} from '../components/classroom/RightDrawer'
import {MemoryCenter} from '../dashboard/MemoryCenter'
import {SettingsDialog, type DashboardSettings, type DashboardSettingsPatch, type SettingsTab} from '../dashboard/SettingsDialog'
import {ReviewQueue} from '../review/ReviewQueue'
import {BoardReadingContext} from '../whiteboard/MarkdownDocBlock'
import {enterRoom, useClassroomStore} from './classroomStore'
import {Modal} from './dialog'
import {abortTurn, catalog, createSession, getDoc, getView, mockMode, readSSE, request, sessions, submit,
  type SourceDoc, type ZhihuMaterial} from './connection'
import {demoCatalog, demoPersonaId, type Catalog, type ClassroomEvent, type LiveView, type LiveSession, type ControlMode} from './protocol'
import {GlassToaster, toast} from '@/components/liquid-glass/glass-toast'
import {sweepPage} from '@/components/liquid-glass/glass-sweep'
import {GlassTabs} from '@/components/liquid-glass/glass-tabs'
import {THEMES, THEME_LIST, type ThemeId} from '@/theme/themes'
import {KnowledgeGalaxyView} from '@/redesign/KnowledgeGalaxyView'
import {FloatingDock, type DockFeatureId} from '@/redesign/FloatingDock'
import {GlassPanel} from '@/redesign/GlassPanel'
import {HoverCourseSidebar} from '@/redesign/HoverCourseSidebar'
import {SpotlightTour} from '@/redesign/SpotlightTour'
import {AvatarRenderer} from '@/theme/AvatarRenderer'
import {ApiActivationModal} from '@/redesign/ApiActivationModal'
import {FlattenedNotesView} from '@/redesign/FlattenedNotesView'
import {DynamicRouteMapBoard} from '@/redesign/DynamicRouteMapBoard'
import {InteractiveVectorBoard} from '@/redesign/InteractiveVectorBoard'
import {ATTENTION_LESSON, type GalaxyCluster} from '@/data/demoCurriculum'
import {lessonRequest, routeLesson, type PedagogyRoute} from '@/redesign/data'
import {getMemory, learnerPath, type KnowledgeConcept} from '@/dashboard/memory'
import demoEvents from './paperLesson.json'
import './wave-classroom.css'
import '@/redesign/redesign.css'
import '@/redesign/prototype.css'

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
  default_view_mode:'stage', ...defaultClassroomTiming,
  tts_enabled:false, sfx_enabled:false, white_noise:false, speech_muted:false, speech_volume:0.8,
  has_minimax_api_key:false, minimax_group_id:'', minimax_base_url:'https://api.minimaxi.com',
  minimax_tts_model:'speech-2.8-turbo', minimax_voice_id:'', minimax_persona_voice_ids:{}, llm_strong_model:'',
  default_scene_id:cleanScene.id, llm_model:'', llm_cheap_model:'', llm_vision_model:'', llm_base_url:'',
  lh_anthropic_max_tokens:2048, has_llm_api_key:false, has_anthropic_api_key:false, fake_provider:false}
const classroomSoundEnabled = (value: DashboardSettings) =>
  (value.tts_enabled && !value.speech_muted && value.speech_volume > 0) || value.sfx_enabled || value.white_noise
const errorText = (err: unknown) => err instanceof Error ? err.message : '请求失败'
const logsOf = (view: LiveView | null) => view?.messages.map(message => ({
  id:message.message_id, role:message.role, content:message.content,
})) ?? []
type View = 'galaxy' | 'classroom' | 'notes'
type ClassroomPage = 'route' | 'board' | 'experiment'
const boardTabs = [
  {value:'route', label:'第 0 页 · 教学策略闭环图'}, {value:'board', label:'第 1 页 · 课堂活黑板'},
] as const
const readPreference = (key:string) => {
  try { return localStorage.getItem(key) } catch { return null }
}
function writePreference(key:string, value:string) {
  try { localStorage.setItem(key, value) } catch { /* The current preference is still usable. */ }
}
function isThemeId(value:string | null): value is ThemeId {
  return THEME_LIST.some(theme => theme.id === value)
}

export default function App() {
  const room = useClassroomStore()
  const [view, setView] = useState<View>(() => {
    const params = new URLSearchParams(location.search)
    return params.has('demo') || params.has('session') || mockMode ? 'classroom' : 'galaxy'
  })
  const [page, setPage] = useState<ClassroomPage>('board')
  const [quiet, setQuiet] = useState(false)
  const [galaxyData, setGalaxyData] = useState<{galaxies:GalaxyCluster[]; zhihu_cli_available:boolean}>()
  const [strategy, setStrategy] = useState<{sessionId:string; route:PedagogyRoute}>()
  const [routeError, setRouteError] = useState('')
  const [dk, setDk] = useState(64)
  const [scaled, setScaled] = useState(true)
  const [experimentQuiz, setExperimentQuiz] = useState(false)
  const [tour, setTour] = useState(() => !new URLSearchParams(location.search).has('session')
    && !new URLSearchParams(location.search).has('demo') && !mockMode && !readPreference('lh.ui.tourSeen'))
  const [themeId, setThemeId] = useState<ThemeId | null>(() => {
    const stored = readPreference('lh.ui.themeId')
    return isThemeId(stored) ? stored : null
  })
  const [wave, setWave] = useState(() => readPreference('lh.ui.themeWave') !== 'off')
  const [courseHistory, setHistory] = useState<LiveSession[]>([])
  const [counts, setCounts] = useState<{learner:string; memory?:number; due?:number}>()
  const [starting, setStarting] = useState(false)
  const startingRef = useRef(false)
  const [setupMaterial, setSetupMaterial] = useState<ZhihuMaterial>()
  const [people, setPeople] = useState<Catalog | null>(null)
  const [localSettings, setLocalSettings] = useState(false)
  const [settings, setSettings] = useState<DashboardSettings>(defaultSettings)
  const [demoStyle, setDemoStyle] = useState<DashboardSettingsPatch>({})
  const [demo, setDemo] = useState(() => {
    const params = new URLSearchParams(location.search)
    return params.has('demo') || (mockMode && !params.has('session'))
  })
  const [live, setLive] = useState<LiveView | null>(null)
  const [latest, setLatest] = useState<LiveView|null>(null)
  const [mode, setMode] = useState<ControlMode>('guided')
  const [evidenceTarget, setEvidenceTarget] = useState<{messageId:string}>()
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  const [sessionScene, setSessionScene] = useState<string | null>(null)
  const [docs, setDocs] = useState<SourceDoc[]>([])
  const [drawer, setDrawer] = useState<DrawerTab | null>(null)
  const [quote, setQuote] = useState('')
  const [boardReading, setBoardReading] = useState(false)
  const [boardExpanded, setBoardExpanded] = useState(false)
  const [modal, setModal] = useState<'settings'|'setup'|'summary'|'workshop'|'workspace'|'lesson-options'|'theme'|'persona'|'api'|'memory'|'review'|null>(null)
  const lessonOptionsTrigger = useRef<HTMLButtonElement>(null)
  const [approvalNotice,setApprovalNotice] = useState(0)
  const [approvalOpen,setApprovalOpen] = useState(false)
  const [warning, setWarning] = useState('')
  const [connecting, setConnecting] = useState(false)
  const [sending, setSending] = useState(false)
  const [draft, setDraft] = useState('')
  const [replayVersion, setReplayVersion] = useState(0)
  const [connectVersion, setConnectVersion] = useState(0)
  const hasChosenLayout = useRef(false)
  const generation = useRef(0)
  const pendingTurn = useRef(false)
  const liveId = demo ? undefined : live?.session.session_id
  const learnerId = live?.session.learner_id || 'default_learner'
  const active = demo || !!live
  const appearance = demo ? {...settings, ...demoStyle} : settings
  const theme = THEMES[themeId ?? (appearance.theme === 'dark' ? 'aurora_slate' : 'zhihu_sky')]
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
  const immersive = view === 'classroom' && active && stage
  const currentDocs = demo ? [demoDoc] : docs
  const snapshot = latest?.session.session_id === liveId ? latest : live
  const practice = !demo && snapshot?.session.kind === 'practice'
  const lastStage = !!snapshot?.blueprint?.stages.length &&
    (snapshot.session.current_stage_id === snapshot.blueprint.stages.at(-1)?.stage_id || current.section?.stage_title === snapshot.blueprint.stages.at(-1)?.title)
  const speech = useDictation(view === 'classroom' && !modal && !drawer ? liveId ?? null : null,
    text => setDraft(previous => previous ? previous + ' ' + text : text), setWarning)
  const sound = useClassroomSound(appearance, demo ? 'demo:'+replayVersion : liveId ?? '', persona,
    view === 'classroom' && active, !!modal || tour || approvalOpen || !!drawer || boardReading || !!speech?.listening)
  const notice = warning || room.error || sound.error
  const {unlock:unlockAudio, armed:audioArmed} = sound
  const soundPreferences = useRef(appearance)
  soundPreferences.current = appearance

  const loadLive = useCallback(async (id: string, initialScene?: string, fromGesture = false, signal?: AbortSignal,
    present: (show:()=>void)=>void = show => show()) => {
    if (fromGesture && (navigator.userActivation?.isActive ?? true) && classroomSoundEnabled(soundPreferences.current)) unlockAudio()
    const ticket = ++generation.current
    const routeAtRequest = location.search
    const nextView = await getView(id, signal)
    const current = () => !signal?.aborted && ticket === generation.current && location.search === routeAtRequest
    if (!current()) return false
    return new Promise<boolean>(resolve => present(() => {
      if (!current()) {resolve(false); return}
      pendingTurn.current = false
      setSending(false)
      setDraft('')
      setWarning('')
      setQuote('')
      setDocs([])
      setLatest(nextView)
      setMode(nextView.session.control_mode ?? 'guided')
      setEvidenceTarget(undefined)
      setDrawer(null)
      setModal(null)
      setLive(nextView)
      setSessionScene(initialScene ?? nextView.session.scene_id ?? null)
      setDemo(false)
      setBoardExpanded(false)
      setPage('board')
      setView('classroom')
      const url = new URL(location.href)
      url.searchParams.delete('demo')
      url.searchParams.set('session', id)
      history.replaceState(null, '', url)
      resolve(true)
    }))
  }, [unlockAudio])

  useLayoutEffect(() => {
    useClassroomStore.getState().mode(defaultSettings.default_view_mode)
  }, [])
  useEffect(() => {
    let active = true
    void catalog().then(result => {if (active) setPeople(result)})
      .catch(() => { /* The offline classroom uses the bundled catalog. */ })
    void request<DashboardSettings>('/api/settings').then(result => {
      if (!active) return
      const saved = {...defaultSettings, ...result}
      setSettings(saved)
      if (saved.ui_theme) setThemeId(saved.ui_theme)
      setLocalSettings(true)
      if (!hasChosenLayout.current) useClassroomStore.getState().mode(saved.default_view_mode)
    })
      .catch(() => { /* Offline replay uses the shipped appearance. */ })
    const params = new URLSearchParams(location.search)
    const session = params.get('session')
    if (session && !params.has('demo')) void loadLive(session).catch(err => {if (active) setWarning(errorText(err))})
    return () => { active = false; generation.current++ }
  }, [loadLive])

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme.isDark)
    document.documentElement.dataset.theme = theme.isDark ? 'dark' : 'light'
    document.documentElement.dataset.uiTheme = theme.id
    document.documentElement.style.setProperty('--font-scale', String(appearance.font_scale))
  }, [theme, appearance.font_scale])

  useEffect(() => {
    if (!people) return
    let current = true
    void sessions().then(result => {
      if (current) setHistory(result)
    }).catch(() => {if (current) setWarning('暂时无法读取课程。')})
    return () => {current = false}
  }, [people, liveId])

  useEffect(() => {
    if (view === 'notes' || !people) return
    const abort = new AbortController()
    const update = (change: {memory?:number; due?:number}) => {
      if (!abort.signal.aborted) setCounts(old => ({...(old?.learner === learnerId ? old : {}), ...change, learner:learnerId}))
    }
    void getMemory(learnerId, abort.signal).then(async memory => {
      const total = Object.keys(memory.knowledge_states).length
      update({memory:total})
      const {reviews} = await request<{reviews:KnowledgeConcept[]}>(learnerPath(learnerId) + '/reviews/due?limit=' + Math.max(1, total),
        {signal:abort.signal})
      update({due:reviews.length})
    }).catch(() => {})
    return () => abort.abort()
  }, [learnerId, people, liveId, view, modal])

  useEffect(() => {
    const abort = new AbortController()
    void request<{galaxies:GalaxyCluster[]; zhihu_cli_available:boolean}>('/api/galaxies?learner_id=' + encodeURIComponent(learnerId),
      {signal:abort.signal}).then(setGalaxyData).catch(() => {
      if (!abort.signal.aborted) setWarning('暂时无法加载知识星系。')
    })
    return () => abort.abort()
  }, [learnerId, view, snapshot])

  useEffect(() => {
    if (!liveId || practice) return
    const abort = new AbortController()
    setRouteError('')
    void lessonRequest<PedagogyRoute>(liveId, 'pedagogy-route', {signal:abort.signal}).then(route => {
      if (!abort.signal.aborted) setStrategy({sessionId:liveId, route})
    }).catch(() => {
      if (!abort.signal.aborted) setRouteError('暂时无法加载教学路线。')
    })
    return () => abort.abort()
  }, [liveId, practice, snapshot, mode, current.section, page])

  // Reset beats before render-driven audio sees a new session with the previous session’s text.
  useLayoutEffect(() => {
    enterRoom(demo ? [] : logsOf(live))
    setConnecting(false)
    setQuote('')
  }, [demo, live, replayVersion])

  useEffect(() => {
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
    const knownDocuments = new Set(live.session.source_doc_ids)
    const requestedDocuments = new Set<string>()
    let sourceRefreshTimer: number | undefined

    function syncDocuments(ids: string[], silent = false) {
      for (const id of ids) {
        knownDocuments.add(id)
        if (requestedDocuments.has(id)) continue
        requestedDocuments.add(id)
        void getDoc(id).then(doc => {
          if (controller.signal.aborted) return
          setDocs(previous => {
            if (previous.some(item => item.doc_id === id)) return previous
            const knownOrder = [...knownDocuments]
            return [...previous, doc].sort((first, second) => knownOrder.indexOf(first.doc_id) - knownOrder.indexOf(second.doc_id))
          })
        }).catch(err => {
          requestedDocuments.delete(id)
          if (!silent && !controller.signal.aborted) setWarning('部分课程资料未能加载：' + errorText(err))
        })
      }
    }

    function refreshBoundDocuments() {
      // A document citation and the corresponding tool completion often arrive together.
      if (sourceRefreshTimer !== undefined) return
      sourceRefreshTimer = window.setTimeout(() => {
        sourceRefreshTimer = undefined
        void getView(sessionId, controller.signal).then(updated => {
          if (!controller.signal.aborted) syncDocuments(updated.session.source_doc_ids, true)
        }).catch(() => { /* The terminal event also refreshes the bound documents. */ })
      }, 60)
    }

    async function connect() {
      let failures = 0
      while (!controller.signal.aborted) {
        const afterSeq = useClassroomStore.getState().lastSeq
        try {
          setConnecting(true)
          await readSSE(path + '/stream?stop_on_terminal=false&after_seq=' + afterSeq, controller.signal, event => {
            setConnecting(false)
            if (event.seq <= useClassroomStore.getState().lastSeq || event.visibility === 'internal') return
            store.accept(event)
            if (event.type === 'tool_progress' && event.payload.status === 'done' &&
                (event.payload.tool_name === 'download_paper_pdf' || event.payload.tool_name === 'fetch_url')) {
              refreshBoundDocuments()
            }
            if (event.type === 'source_highlight' && !knownDocuments.has(event.payload.doc_id)) {
              knownDocuments.add(event.payload.doc_id)
              refreshBoundDocuments()
            }
            if (event.type === 'command_approval_request') setApprovalNotice(event.seq)
            if (event.type === 'run_started') setWarning('')
            if ((event.type === 'run_finished' || event.type === 'run_error') && historicalTurns.has(event.turn_id ?? undefined)) {
              store.settle()
              useClassroomStore.setState({skip:false})
            } else if (event.type === 'run_finished') {
              window.clearTimeout(sourceRefreshTimer)
              sourceRefreshTimer = undefined
              void getView(sessionId, controller.signal).then(updated => {
                if (controller.signal.aborted) return
                setLatest(updated)
                if (!useClassroomStore.getState().running && !pendingTurn.current) {
                  useClassroomStore.setState({log:logsOf(updated)})
                }
                syncDocuments(updated.session.source_doc_ids)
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
    syncDocuments(live.session.source_doc_ids)
    void connect()
    return () => {
      controller.abort()
      window.clearTimeout(sourceRefreshTimer)
    }
  }, [demo, live, connectVersion])

  useEffect(() => {
    if (!drawer || modal) return
    const close = (event: KeyboardEvent) => {if (event.key === 'Escape') setDrawer(null)}
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [drawer, modal])

  useLayoutEffect(() => {
    if (!immersive || !boardExpanded || modal || drawer || tour || approvalOpen || boardReading) return
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.repeat || event.isComposing
        || document.querySelector('dialog[open], [popover="auto"]:popover-open')) return
      event.preventDefault()
      setBoardExpanded(false)
    }
    window.addEventListener('keydown', close, true)
    return () => window.removeEventListener('keydown', close, true)
  }, [immersive, boardExpanded, modal, drawer, tour, approvalOpen, boardReading])

  const soundEnabled = classroomSoundEnabled(appearance)
  useEffect(() => {
    if (audioArmed || !soundEnabled) return
    const unlock = () => unlockAudio()
    document.addEventListener('pointerup', unlock)
    document.addEventListener('keydown', unlock)
    return () => {
      document.removeEventListener('pointerup', unlock)
      document.removeEventListener('keydown', unlock)
    }
  }, [audioArmed, soundEnabled, unlockAudio])

  function watchDemo() {
    generation.current++
    if (soundEnabled) unlockAudio()
    const url = new URL(location.href)
    url.searchParams.set('demo', '1')
    history.replaceState(null, '', url)
    setDemo(true)
    setWarning('')
    setDrawer(null)
    setBoardExpanded(false)
    setPage('board')
    setView('classroom')
    hasChosenLayout.current = true
    room.mode(demoStyle.default_view_mode ?? settings.default_view_mode)
  }

  function goHome() {
    generation.current++
    setDrawer(null)
    setBoardExpanded(false)
    setView('galaxy')
    const url = new URL(location.href)
    url.searchParams.delete('demo')
    url.searchParams.delete('session')
    history.replaceState(null, '', url)
  }

  function selectLayout(layout: 'studio'|'stage') {
    if (layout === 'stage' && soundEnabled) unlockAudio()
    hasChosenLayout.current = true
    room.mode(layout)
    setView('classroom')
  }

  async function enterCourse(id: string, kind: 'teaching'|'practice' = 'teaching') {
    const opened = await loadLive(id, undefined, true)
    if (opened && kind === 'practice') {
      hasChosenLayout.current = true
      room.mode('stage')
    }
  }

  function showEvidence(messageId: string) {
    setModal(null)
    setDrawer(null)
    selectLayout('studio')
    setEvidenceTarget({messageId})
  }

  async function stopGeneration() {
    if (!liveId) return
    try { await abortTurn(liveId) }
    catch (err) { setWarning(errorText(err)) }
  }

  function openSetup(material?: ZhihuMaterial) {
    if (soundEnabled) unlockAudio()
    setDrawer(null)
    setSetupMaterial(material)
    setModal('setup')
  }

  function showAudioSettings() {
    setSettingsTab('audio')
    setModal('settings')
  }

  async function saveSettings(patch: DashboardSettingsPatch) {
    const speechChanged = Object.keys(patch).some(key => key.startsWith('minimax_') ||
      key === 'clear_minimax_api_key' || key === 'tts_enabled' || key === 'speech_muted' || key === 'speech_volume')
    const applyLayout = (layout: DashboardSettings['default_view_mode']) => {
      hasChosenLayout.current = true
      room.mode(layout)
    }
    if (demo) {
      const presentation: DashboardSettingsPatch = {}
      const servicePatch = {...patch}
      for (const name of ['theme','font_scale','default_persona_id','default_scene_id','default_view_mode','typewriter_speed','auto_advance_speed'] as const) {
        if (name in patch) Object.assign(presentation, {[name]:patch[name]})
        delete servicePatch[name]
      }
      if (localSettings && Object.keys(servicePatch).length) {
        const saved=await request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify(servicePatch)})
        setSettings({...defaultSettings,...saved})
      }
      if (speechChanged) sound.reset()
      setDemoStyle(previous => ({...previous, ...(!localSettings ? patch : presentation)}))
      if (patch.theme !== undefined) {
        const id = patch.theme === 'dark' ? 'aurora_slate' : 'zhihu_sky'
        setThemeId(id)
        writePreference('lh.ui.themeId', id)
      }
      if (patch.default_view_mode) applyLayout(patch.default_view_mode)
      return
    }
    const saved = await request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify(patch)})
    if (speechChanged) sound.reset()
    setSettings({...defaultSettings,...saved})
    if (patch.theme !== undefined) {
      const id = saved.ui_theme ?? (saved.theme === 'dark' ? 'aurora_slate' : 'zhihu_sky')
      setThemeId(id)
      writePreference('lh.ui.themeId', id)
    }
    if (patch.default_view_mode) applyLayout(saved.default_view_mode)
    if (patch.default_scene_id) setSessionScene(null)
  }

  function transition(change:()=>void, control?:HTMLElement, colors = theme.sweepColors) {
    const box = control?.getBoundingClientRect()
    const at = box ? {x:box.x + box.width / 2, y:box.y + box.height / 2} : {x:window.innerWidth / 2, y:window.innerHeight / 2}
    if (!wave || !sweepPage({at, from:'center', colors, work:Promise.resolve(), change:()=>flushSync(change)})) change()
  }

  async function startTopic(topic: string, control?: HTMLElement) {
    if (startingRef.current || !topic.trim()) return
    const chosen = people?.personas.find(item => item.id === settings.default_persona_id) ?? people?.personas[0]
    const chosenScene = people?.scenes.find(item => item.id === settings.default_scene_id) ?? people?.scenes[0]
    if (!chosen || !chosenScene) {
      setWarning('暂时无法读取导师和场景，请确认本机服务已启动。')
      return
    }
    if (soundEnabled) unlockAudio()
    startingRef.current = true
    setStarting(true)
    setWarning('')
    try {
      const ticket = generation.current
      const {session} = await createSession(topic, chosen.id, chosenScene.id)
      setHistory(previous => [session, ...previous.filter(item => item.session_id !== session.session_id)])
      if (ticket === generation.current) await loadLive(session.session_id, undefined, true, undefined, show => transition(show, control))
    } catch (err) {
      setWarning(errorText(err))
    } finally {
      setStarting(false)
      startingRef.current = false
    }
  }

  async function chooseTheme(id: ThemeId, control: HTMLElement) {
    const next = THEMES[id]
    transition(() => {
      setThemeId(id)
      writePreference('lh.ui.themeId', id)
      setModal(null)
    }, control, next.sweepColors)
    if (!localSettings) return
    try {
      const saved = await request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify({ui_theme:id})})
      setSettings(previous => ({...previous, theme:saved.theme, ui_theme:saved.ui_theme}))
    } catch {
      toast.error('当前主题已保存在浏览器，未能同步到本机设置。')
    }
  }

  function showDockFeature(id: DockFeatureId, control?: HTMLElement | null) {
    if (id === 'route' || id === 'board') {
      setPage(id)
      setDrawer(null)
      selectLayout('stage')
    } else if (id === 'source') {
      setView('classroom')
      setDrawer('source')
    } else if (id === 'memory' || id === 'review') {
      setDrawer(null)
      setModal(id)
    } else if (id === 'notes') {
      setDrawer(null)
      transition(() => setView(view === 'notes' ? 'classroom' : 'notes'), control ?? undefined)
    } else {
      setDrawer(null)
      setModal(id)
    }
  }

  async function send(message: string, action?: 'advance'|'remediate') {
    if (!liveId || pendingTurn.current || useClassroomStore.getState().running) return false
    const ticket = generation.current
    const optimisticId = crypto.randomUUID()
    pendingTurn.current = true
    setSending(true)
    setWarning('')
    useClassroomStore.getState().user(message, optimisticId)
    try {
      if (action) await lessonRequest(liveId, 'pedagogy-action', {method:'POST', body:JSON.stringify({action})})
      else await submit(liveId, message)
      return true
    }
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
  const problem = practice ? snapshot?.problem : null
  const visibleCard = practice
    ? problem && {card_id:problem.problem_id, card_kind:'practice_task', title:'变式练习', prompt:problem.prompt}
    : current.card?.card_kind === 'learning_contract' && room.learningContract?.submitted ? null : current.card
  const milestone = snapshot?.course_plan?.milestones.find(item => item.lesson_index === snapshot.blueprint?.lesson_index)
  const lessonEnded = milestone?.status === 'completed' || milestone?.status === 'skipped'
  const pendingStageCard = stage && room.studio.card && room.studio.card.card_kind !== 'learning_contract'
  const pendingResponse = visibleCard && visibleCard.card_kind !== 'learning_contract'
  const canContinue = Boolean(liveId && !demo && !practice && !busy && !connecting && !pendingResponse && !pendingStageCard && !lessonEnded)
  const onContinue = canContinue ? () => { void send('请继续讲下一部分。', 'advance') } : undefined
  const onMoreExample = canContinue ? () => { void send('刚才这一步我没太懂。请用一个日常例子重新讲解当前难点，并说明例子和原理怎么对应。', 'remediate') } : undefined
  const onQuiz = canContinue ? () => {void send('请出一道小题，检验我对刚才内容的理解。')} : undefined
  const practiceAction = practice && !visibleCard && !busy && <button className="button" onClick={()=>void send('请出下一道变式题。')}>继续练一道</button>
  const card = visibleCard ? <InteractionCard key={visibleCard.card_id ?? visibleCard.title}
    card={visibleCard} busy={busy} isDemo={demo} onAnswer={send}/> : practiceAction
  const prompt = liveId ? <Composer key={liveId} busy={busy} draft={draft} onDraft={setDraft} onSend={send}
    speech={speech} generating={room.running} onAbort={()=>void stopGeneration()}/> : null
  const controls = liveId && !practice ? <div className="lesson-actions">
    <ClassroomControls key={liveId} sessionId={liveId} mode={mode} busy={busy} onModeChange={setMode} onSend={send}/>
    <button type="button" className="button" onClick={()=>setModal('workspace')}><FolderOpen/>课程目录</button>
    <button type="button" className="button" disabled={busy} onClick={()=>setModal('summary')}><ClipboardCheck/>课后总结</button>
  </div> : undefined
  const conceptSubmit = liveId && !practice ? (answer:string) => send(answer) : undefined
  const askQuote = useCallback((text:string)=>{setQuote(text);setDrawer('side')}, [])
  const diff = !demo && !practice && snapshot?.blueprint?.adaptation_diff
  const adjustments = diff && diff.length>0 ? <section className="lesson-adjustments" aria-label="本课调整"><strong>本课调整</strong>
    <ul>{diff.map((line,index)=><li key={index}>{line}</li>)}</ul></section> : null
  const contract = room.learningContract?.card
  const showLessonOptions = view === 'classroom' && stage && Boolean(controls || adjustments || contract)
  const closeLessonOptions = () => {
    setModal(null)
    window.requestAnimationFrame(() => lessonOptionsTrigger.current?.focus())
  }
  const fakeWarning = !demo && settings.fake_provider && <div className="inline-alert" role="status">
    <span><strong>当前为模拟模型</strong>：只播放固定的注意力示例，不能解答你的自定义问题。请在模型设置中选择真实模型并保存。</span>
    <button className="button" onClick={() => setModal('api')}>配置模型</button>
  </div>
  const alert = (fakeWarning || notice) && <>{fakeWarning}{notice && <div className="inline-alert" role="alert">{notice}
    {liveId && /连接|断开|接续/.test(warning || room.error) && <button className="button" onClick={() => {setWarning(''); setConnectVersion(value => value + 1)}}>重新连接</button>}
    {sound.error && notice === sound.error && <button className="button" onClick={showAudioSettings}>语音设置</button>}
  </div>}</>

  const home = view === 'galaxy' || (view === 'classroom' && !active)
  const boardVariant = theme.board.variant === 'whiteboard' ? 'paper' : 'chalk'
  const engine = !localSettings ? '待连' : settings.fake_provider ? '模拟'
    : settings.llm_model && (settings.has_llm_api_key || settings.has_anthropic_api_key) ? '在线' : '待连'
  const route = !demo && strategy?.sessionId === liveId ? strategy?.route : undefined
  const routeScript = demo ? ATTENTION_LESSON : route ? routeLesson(route) : undefined
  const routePage = routeScript ? <DynamicRouteMapBoard theme={theme} lesson={routeScript} actionable={canContinue}
    activePedagogyNodeId={route?.active_step_id ?? routeScript.pedagogySteps[0]?.id ?? ''}
    loopCount={route?.loop_count ?? 0} branchTriggered={!!route?.branch_triggered}
    onAdvancePedagogyStep={() => onContinue?.()} onTriggerLoopback={() => onMoreExample?.()} onGoToBoard={() => setPage('board')}/>
    : <p className="p-4">{routeError || (practice ? '练习课可直接查看黑板。' : '正在读取教学路线…')}</p>
  const badges = counts?.learner === learnerId ? counts : undefined
  const pages = demo
    ? [...boardTabs, {value:'experiment' as const, label:'互动实验 · 注意力滑块'}]
    : boardTabs

  const stageActions = <>
        {demo && page === 'experiment' && <button className="button" onClick={() => setExperimentQuiz(open => !open)}>检验一下</button>}
        {stage && <GlassTabs<ClassroomPage> aria-label="课堂页签" size="sm" value={page} options={[...pages]} onValueChange={setPage}/>}
        <nav className="layout-switch" aria-label="课堂布局">
          <button className="button" aria-label="工作台双栏" title="工作台双栏" aria-pressed={!stage} onClick={() => selectLayout('studio')}><Columns2/><span>工作台双栏</span></button>
          <button className="button" aria-label="沉浸课堂" title="沉浸课堂" aria-pressed={stage} onClick={() => selectLayout('stage')}><Clapperboard/><span>沉浸课堂</span></button>
        </nav>
        {showLessonOptions && <button className="button lesson-options-trigger" ref={lessonOptionsTrigger}
          aria-label="课堂选项" aria-haspopup="dialog" onClick={() => {setDrawer(null); setModal('lesson-options')}}>
          <SlidersHorizontal/><span>课堂选项</span></button>}
        {active && <button className="button" onClick={event => showDockFeature('notes', event.currentTarget)}>展平为图文笔记</button>}
  </>

  return <BoardReadingContext.Provider value={{onAskQuote:askQuote,onReadingChange:setBoardReading}}>
  <div className={'workbench redesign-shell ' + theme.classroomBg}
    data-home={home} data-immersive={immersive} data-board-expanded={immersive && boardExpanded}>
    {!(immersive && boardExpanded) && <>
      <HoverCourseSidebar theme={theme} sessions={courseHistory} activeTopicId={liveId ?? ''} due={badges?.due} zenCollapsed={quiet}
        currentView={home ? 'galaxy' : view === 'notes' ? 'notes' : 'classroom'}
        onGoGalaxy={() => goHome()} onSetup={() => openSetup()} onDemo={watchDemo} onReplayTour={() => {goHome(); setQuiet(false); setTour(true)}}
        onReview={() => showDockFeature('review')} onToggleZen={() => setQuiet(!quiet)}
        onSelectSession={id => void enterCourse(id, courseHistory.find(session => session.session_id === id)?.kind).catch(err => setWarning(errorText(err)))}/>
      <FloatingDock theme={theme} mode={home ? 'galaxy' : view === 'notes' ? 'notes' : 'classroom'}
        active={active} dockCollapsed={quiet} zenAll={quiet} activeBoardPage={page === 'route' ? 'route' : 'lesson'}
        onToggleZenAll={() => setQuiet(!quiet)} onToggleCollapse={() => setQuiet(false)} personaName={teacher} personaId={persona}
        personaDescription={available.personas.find(item => item.id === persona)?.description}
        providerLabel={settings.llm_model} hasApiKey={engine === '在线'} engineBadge={engine} branchTriggered={!!route?.branch_triggered}
        memoryCount={badges?.memory} dueCount={badges?.due} onFeatureClick={showDockFeature}/>
    </>}
    {!home && view === 'classroom' && !stage && <header className="topbar redesign-topbar">{stageActions}</header>}

    <main className="main-view">
      {home ? <KnowledgeGalaxyView theme={theme} busy={starting} galaxies={galaxyData?.galaxies ?? []}
        teacher={available.personas.find(item => item.id === settings.default_persona_id)?.name ?? '小Z'}
        cliAvailable={!!galaxyData?.zhihu_cli_available}
        onEnterTopic={(topic, control) => void startTopic(topic.title, control ?? undefined)}
        onOpenCustomTopic={(topic, control) => void startTopic(topic, control ?? undefined)} onSetup={openSetup} onDemo={watchDemo}/> :
        view === 'notes' ? <FlattenedNotesView key={liveId ?? 'demo'} theme={theme} sessionId={liveId} title={title}
          pages={room.studio.board.pages} log={room.log} docs={currentDocs} teacher={teacher}
          onReturnToStage={control=>showDockFeature('notes', control)}/> :
        stage ? <ClassroomActionsContext.Provider value={{onContinue,onMoreExample,toolStatus:room.toolStatus}}>
          <ClassroomTimingContext.Provider value={appearance}><GalgameStageView title={title} subtitle={subtitle}
          context={demo ? '论文精读 · 示范课' : '互动研习'}
          sceneId={scene} sceneName={sceneName} status={status} personaId={persona} teacher={teacher}
          modalOpen={modal !== null || tour || drawer !== null || approvalOpen || boardReading} isDemo={demo}
          variant={boardVariant} specialPage={page !== 'board'} theme={theme} sessionId={liveId} stageActions={stageActions}
          boardContent={page === 'route' ? routePage : page === 'experiment' && demo ?
            <InteractiveVectorBoard lesson={ATTENTION_LESSON} theme={theme} revealStep={5} focusNodeId="" dk={dk} scaled={scaled}
              onChangeDk={setDk} onChangeScaled={setScaled} showQuiz={experimentQuiz} onCloseQuiz={() => setExperimentQuiz(false)}/> : undefined}
          onQuiz={onQuiz}
          boardExpanded={immersive && boardExpanded} onToggleBoardExpanded={() => setBoardExpanded(value => !value)}
          voiceOn={sound.narrating} voiceBusy={sound.waiting} voiceRead={sound.read} voiceFailed={!!sound.error}
          onVoice={()=>{
            if (sound.narrating) {sound.pause(); return}
            if (!appearance.has_minimax_api_key) {showAudioSettings(); return}
            unlockAudio()
            sound.reset()
            useClassroomStore.setState({skip:false})
            if (!appearance.tts_enabled || appearance.speech_muted || !appearance.speech_volume) {
              void saveSettings({tts_enabled:true, speech_muted:false, speech_volume:appearance.speech_volume || 0.8})
                .catch(err=>setWarning('朗读设置未保存：'+errorText(err)))
            }
          }}
          onSubmitConceptMap={conceptSubmit} conceptSubmitBusy={busy}
          onLog={() => setDrawer('log')} onReplay={() => {setWarning(''); setReplayVersion(value => value + 1)}}
          composer={prompt} notice={alert} practiceAction={practiceAction}
          exercise={visibleCard && visibleCard.card_kind !== 'learning_contract' ? {id:visibleCard.card_id ?? visibleCard.title, card} : undefined}/></ClassroomTimingContext.Provider></ClassroomActionsContext.Provider> :
        <StudioView title={title} subtitle={subtitle} teacher={teacher} personaId={persona} isDemo={demo} boardVariant={boardVariant}
          evidenceTarget={evidenceTarget} onAskQuote={askQuote} onSubmitConceptMap={conceptSubmit} conceptSubmitBusy={busy}
          onContinue={onContinue} onMoreExample={onMoreExample} toolStatus={room.toolStatus}
          lessonControls={<>{adjustments}{controls}</>} onStage={() => selectLayout('stage')} onSource={() => setDrawer('source')} card={card}>
          {alert}{prompt}
        </StudioView>}
      {(home || view !== 'classroom') && warning && <div className="redesign-notice"><p role="alert" className="inline-alert">{warning}</p></div>}
      {drawer && <RightDrawer tab={drawer} onTab={tab=>{
        if (tab === 'report' && liveId && !practice) {setDrawer(null); setModal('summary')} else setDrawer(tab)
      }} onClose={() => setDrawer(null)} teacher={teacher}
        isDemo={demo} sessionId={liveId} docs={currentDocs} current={current.source} sources={current.sources}
        quote={quote} onQuote={setQuote}/>}
    </main>

    {liveId && !practice && <CommandApprovalModal key={liveId} sessionId={liveId} notice={approvalNotice}
      available={!modal && !tour && !drawer && view==='classroom'} onOpenChange={setApprovalOpen}/>}
    {tour && <SpotlightTour open hasApiKey={engine === '在线'}
      onOpenApiModal={()=>{writePreference('lh.ui.tourSeen', '1'); setTour(false); setModal('api')}}
      onClose={() => {writePreference('lh.ui.tourSeen', '1'); setTour(false)}}/>}
    {modal === 'memory' && <GlassPanel theme={theme} label="记忆星图" onClose={()=>setModal(null)}>
      <MemoryCenter key={learnerId} learnerId={learnerId} isDemo={!people && demo} initialLayer="graph"
        onOpenSession={id=>{void enterCourse(id).catch(err=>setWarning(errorText(err)))}}/>
    </GlassPanel>}
    {modal === 'review' && <GlassPanel theme={theme} label="错题温习" onClose={()=>setModal(null)}>
      <ReviewQueue key={learnerId} learnerId={learnerId} personaId={settings.default_persona_id}
        isDemo={!people && demo} onOpenSession={id=>enterCourse(id,'practice')}/>
    </GlassPanel>}
    {modal === 'theme' && <GlassPanel theme={theme} label="主题换肤" onClose={()=>setModal(null)}>
      <div className="theme-choices">{THEME_LIST.map(item =>
        <button key={item.id} type="button" className="button" aria-pressed={theme.id === item.id}
          onClick={event => void chooseTheme(item.id, event.currentTarget)}>
          <span className="theme-swatches" aria-hidden="true">{item.swatch.map(color => <i key={color} style={{background:color}}/>)}</span>{item.name}
        </button>)}</div>
      <label><input type="checkbox" checked={wave} onChange={event => {
        setWave(event.target.checked); writePreference('lh.ui.themeWave', event.target.checked ? 'on' : 'off')
      }}/>水波切肤</label>
    </GlassPanel>}
    {modal === 'persona' && <GlassPanel theme={theme} label="伴学导师" onClose={()=>setModal(null)}>
      {liveId && <p>当前课堂导师为 {teacher}。这里选择新课堂的默认导师。</p>}
      {people?.personas.length ? <div className="theme-choices">{people.personas.map(item =>
        <button key={item.id} type="button" className="button" aria-pressed={settings.default_persona_id === item.id}
          onClick={() => void request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify({default_persona_id:item.id})})
            .then(saved => {setSettings({...defaultSettings,...saved}); setDemoStyle(old => ({...old, default_persona_id:item.id})); setModal(null)})
            .catch(() => toast.error('导师设置未保存。'))}>
          <AvatarRenderer compact personaId={item.id}/><span>{item.id === demoPersonaId ? '默认 · 小Z' : item.name}</span><small>{item.description}</small>
        </button>)}</div> : <p>暂时无法读取本机导师。</p>}
      <button className="button" onClick={()=>setModal('workshop')}>打开角色工坊</button>
    </GlassPanel>}
    {modal === 'api' && <ApiActivationModal theme={theme} connected={engine === '在线'} providerLabel={settings.llm_model} onClose={()=>setModal(null)} onFullSettings={()=>{setSettingsTab('models');setModal('settings')}}
      onActivate={async patch => {
        const saved = await request<DashboardSettings>('/api/settings', {method:'PATCH', body:JSON.stringify(patch)})
        setSettings({...defaultSettings,...saved})
        setLocalSettings(true)
        toast.success('模型已连接并保存。')
      }}/>}
    <GlassToaster side="top" align="end" offset={92} title="课堂提示"/>
    {modal === 'lesson-options' && showLessonOptions && <Modal label="课堂选项" onClose={closeLessonOptions}>
      <section className="setup-panel lesson-options">
        <header className="panel-heading"><h2>课堂选项</h2>
          <button type="button" className="icon-btn" aria-label="关闭课堂选项" onClick={closeLessonOptions}><X/></button>
        </header>
        <div className="lesson-options__body">
          {(controls || adjustments) && <section className="lesson-options__guide" aria-label="课堂引导">
            <h3>课堂引导</h3>
            {controls}{adjustments}
          </section>}
          {contract && <InteractionCard key={contract.card_id ?? contract.title}
            card={contract} busy={busy} isDemo={demo} onAnswer={send}/>}
        </div>
      </section>
    </Modal>}
    {modal === 'workspace' && liveId && <WorkspaceModal sessionId={liveId} onClose={()=>setModal(null)}/>}
    {modal === 'workshop' && <PersonaWorkshopModal onClose={()=>setModal(null)}
      onCatalogChanged={async()=>{
        const [choices,saved] = await Promise.all([catalog(),request<DashboardSettings>('/api/settings')])
        setPeople(choices);setSettings({...defaultSettings,...saved})
      }}
      onUsePersona={async id=>{
        const saved=await request<DashboardSettings>('/api/settings',{method:'PATCH',body:JSON.stringify({default_persona_id:id})})
        setSettings({...defaultSettings,...saved});setDemoStyle(previous=>({...previous,default_persona_id:id}));setModal(null)
      }}/>}
    {modal === 'setup' && <ClassSetup choices={{personas:available.personas, scenes}} persona={settings.default_persona_id} material={setupMaterial}
      scene={settings.default_scene_id} onEnter={(id, displayScene, signal) => loadLive(id, displayScene, true, signal, show => transition(show))}
      onClose={() => setModal(null)}/>}
    {modal === 'summary' && liveId && <Modal label="课后总结" onClose={()=>setModal(null)}>
      <section className="summary-panel"><header className="panel-heading"><h2>课后总结</h2><button type="button" className="icon-btn" aria-label="关闭总结" onClick={()=>setModal(null)}><X/></button></header>
        <LessonSummaryCard key={liveId} sessionId={liveId} learnerId={learnerId} personaId={persona} busy={busy}
          atFinalStage={lastStage} onEvidence={showEvidence} onOpenSession={enterCourse}/>
        <button className="button summary-history" onClick={()=>{setModal(null);setDrawer('report')}}>评估历史与诊断记录</button>
      </section></Modal>}
    {modal === 'settings' && <SettingsDialog settings={appearance} initialTab={settingsTab} onUnlockAudio={unlockAudio} personas={available.personas} activePersonaId={persona} scenes={scenes}
      isDemo={demo} localServices={!demo || localSettings} learnerId={learnerId} onSave={saveSettings} onClose={() => setModal(null)}/>}
  </div></BoardReadingContext.Provider>
}
