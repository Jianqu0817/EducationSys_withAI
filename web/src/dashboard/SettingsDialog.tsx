import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Bot, Headphones, Moon, Palette, Settings2, Sun, Volume2, X } from 'lucide-react'
import { Modal } from '../app/dialog'
import { testTts } from '../app/connection'
import { audioEngine } from '../multimodal/audioEngine'
import type { CatalogEntry } from '../app/protocol'
import './dashboard.css'

export interface DashboardSettings {
  theme: 'light' | 'dark'
  font_scale: number
  default_persona_id: string
  default_scene_id: string
  tts_enabled:boolean
  sfx_enabled:boolean
  white_noise:boolean
  speech_volume:number
  speech_muted:boolean
  minimax_base_url:string
  minimax_tts_model:string
  minimax_voice_id:string
  minimax_persona_voice_ids: Record<string, string>
  minimax_group_id:string
  has_minimax_api_key:boolean
  llm_strong_model:string
  llm_model: string
  llm_cheap_model: string
  llm_vision_model: string
  llm_base_url: string
  lh_anthropic_max_tokens: number
  has_llm_api_key: boolean
  has_anthropic_api_key: boolean
  fake_provider: boolean
}

type MutableSettings = Omit<DashboardSettings, 'has_llm_api_key' | 'has_anthropic_api_key' | 'has_minimax_api_key' | 'fake_provider'>
export type DashboardSettingsPatch = Partial<MutableSettings> & {
  llm_api_key?: string
  anthropic_api_key?: string
  minimax_api_key?: string
}

interface SettingsDialogProps {
  settings: DashboardSettings
  isDemo: boolean
  initialTab?: 'appearance'|'audio'
  onUnlockAudio: () => void
  onSave: (patch: DashboardSettingsPatch) => Promise<void>
  onClose: () => void
  personas: CatalogEntry[]
  activePersonaId: string
  scenes: CatalogEntry[]
}

function Selection({ label, value, choices, onChange }: {
  label: string
  value: string
  choices: CatalogEntry[]
  onChange: (value: string) => void
}) {
  const selected = choices.find(item => item.id === value)
  return (
    <label className="study-field">
      <span>{label}</span>
      <select value={value} onChange={event => onChange(event.target.value)} disabled={!choices.length}>
        {!selected && <option value={value}>{choices.length ? (value || '请选择') : '配置目录不可用'}</option>}
        {choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
      {selected?.description && <small>{selected.description}</small>}
    </label>
  )
}

export function SettingsDialog({ settings, isDemo, onSave, onClose, onUnlockAudio, initialTab, personas, activePersonaId, scenes }: SettingsDialogProps) {
  const [tab, setTab] = useState<'appearance' | 'models' | 'audio'>(initialTab ?? 'appearance')
  const [edits, setEdits] = useState<Partial<MutableSettings>>({})
  const [maxTokens, setMaxTokens] = useState<string | null>(null)
  const [llmKey, setLlmKey] = useState('')
  const [anthropicKey, setAnthropicKey] = useState('')
  const [voiceKey, setVoiceKey] = useState('')
  const [voicePersona, setVoicePersona] = useState(activePersonaId)
  const [previewing, setPreviewing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const modelInputs = [
    { field: 'llm_model', label: '默认模型（实时课堂）' },
    { field: 'llm_strong_model', label: '强模型（备课与评估）' },
    { field: 'llm_cheap_model', label: '经济模型' },
    { field: 'llm_vision_model', label: '视觉模型' },
  ] as const

  function edit<K extends keyof MutableSettings>(key: K, value: MutableSettings[K]) {
    setEdits(previous => ({ ...previous, [key]: value }))
  }

  const draft = { ...settings, ...edits }
  const patch: DashboardSettingsPatch = {}
  if (draft.theme !== settings.theme) patch.theme = draft.theme
  if (draft.font_scale !== settings.font_scale) patch.font_scale = draft.font_scale
  if (draft.default_persona_id !== settings.default_persona_id) patch.default_persona_id = draft.default_persona_id
  if (draft.default_scene_id !== settings.default_scene_id) patch.default_scene_id = draft.default_scene_id
  const voicePatch: DashboardSettingsPatch = {}
  for (const key of ['minimax_group_id','minimax_base_url','minimax_tts_model','minimax_voice_id'] as const) {
    if (!isDemo && edits[key] !== undefined && draft[key].trim() !== settings[key]) voicePatch[key] = draft[key].trim()
  }
  const selectedTeacher = personas.find(persona => persona.id === voicePersona)
  const selectedVoice = draft.minimax_persona_voice_ids[voicePersona] ?? ''
  if (!isDemo && edits.minimax_persona_voice_ids) {
    const voices = Object.fromEntries(Object.entries(draft.minimax_persona_voice_ids)
      .map(([id, voice]) => [id, voice.trim()]).filter(([,voice]) => voice))
    const saved = settings.minimax_persona_voice_ids
    if (Object.keys(voices).length !== Object.keys(saved).length ||
      Object.entries(voices).some(([id, voice]) => saved[id] !== voice)) {
      voicePatch.minimax_persona_voice_ids = voices
    }
  }
  if (!isDemo && voiceKey.trim()) voicePatch.minimax_api_key = voiceKey.trim()
  Object.assign(patch, voicePatch)
  for (const key of ['tts_enabled','sfx_enabled','white_noise','speech_muted'] as const) {
    if (draft[key] !== settings[key]) patch[key] = draft[key]
  }
  if (draft.speech_volume !== settings.speech_volume) patch.speech_volume = draft.speech_volume
  if (!isDemo) {
    for (const { field } of modelInputs) {
      const model = edits[field]?.trim()
      if (model !== undefined && model !== settings[field]) patch[field] = model
    }
    const baseUrl = edits.llm_base_url?.trim()
    if (baseUrl !== undefined && baseUrl !== settings.llm_base_url) patch.llm_base_url = baseUrl
    if (maxTokens !== null && Number(maxTokens) !== settings.lh_anthropic_max_tokens) patch.lh_anthropic_max_tokens = Number(maxTokens)
    if (llmKey.trim()) patch.llm_api_key = llmKey.trim()
    if (anthropicKey.trim()) patch.anthropic_api_key = anthropicKey.trim()
  }

  useEffect(() => () => audioEngine.stop(), [])
  async function preview() {
    if (previewing || saving) return
    setError('')
    setPreviewing(true)
    try {
      await audioEngine.playPreview(async signal => {
        if (Object.keys(voicePatch).length) {
          await onSave(voicePatch)
          signal.throwIfAborted()
          setVoiceKey('')
        }
        return testTts({persona_id:voicePersona, text:'你好，我是' + (selectedTeacher?.name ?? '你的老师') + '。我们从一个小例子开始吧。'}, signal)
      }, draft.speech_volume)
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) setError(err instanceof Error ? err.message : '试听失败。')
    } finally { setPreviewing(false) }
  }

  function close() {
    if (!saving) onClose()
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || previewing || !Object.keys(patch).length) return
    setError('')
    if (!isDemo && patch.llm_model === '') {
      setTab('models')
      setError('请填写主模型。')
      return
    }
    if (!isDemo && patch.lh_anthropic_max_tokens !== undefined &&
      (!Number.isInteger(patch.lh_anthropic_max_tokens) || patch.lh_anthropic_max_tokens < 1)) {
      setTab('models')
      setError('Anthropic 输出上限必须是正整数。')
      return
    }
    if (patch.sfx_enabled || patch.white_noise || (draft.tts_enabled && !draft.speech_muted && draft.speech_volume > 0 &&
      (patch.tts_enabled || patch.speech_muted === false || patch.speech_volume !== undefined || Object.keys(voicePatch).length))) onUnlockAudio()
    setSaving(true)
    try {
      await onSave(patch)
      onClose()
    } catch (failure) {
      setError('未能保存设置：' + (failure instanceof Error ? failure.message : '请求失败'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal label="设置" onClose={close}>
      <form className="study-settings" onSubmit={save}>
        <header className="study-settings-heading">
          <span className="study-view-icon"><Settings2 aria-hidden="true" /></span>
          <div><h2>设置</h2><p>调整课堂外观、模型与声音。</p></div>
          <button type="button" className="study-btn study-close" aria-label="关闭设置" disabled={saving} onClick={close}><X /></button>
        </header>
        <div className="study-settings-tabs" role="group" aria-label="设置分类">
          <button type="button" className="study-btn study-quiet" aria-pressed={tab === 'appearance'} aria-controls="settings-content" onClick={() => setTab('appearance')}><Palette /> 外观与课堂</button>
          <button type="button" className="study-btn study-quiet" aria-pressed={tab === 'models'} aria-controls="settings-content" onClick={() => setTab('models')}><Bot /> 模型连接</button>
          <button type="button" className="study-btn study-quiet" aria-pressed={tab === 'audio'} aria-controls="settings-content" onClick={() => setTab('audio')}><Headphones/> 语音与音效</button>
        </div>
        <div className="study-settings-content" id="settings-content" aria-busy={saving}>
          {tab === 'appearance' ? (
            <>
              <fieldset className="study-settings-group" disabled={saving}>
                <legend>显示</legend>
                <div className="study-settings-row">
                  <span id="settings-theme-label">主题</span>
                  <div className="study-segment" role="group" aria-labelledby="settings-theme-label">
                    <button type="button" className="study-btn" aria-pressed={draft.theme === 'light'} onClick={() => edit('theme', 'light')}><Sun /> 浅色</button>
                    <button type="button" className="study-btn" aria-pressed={draft.theme === 'dark'} onClick={() => edit('theme', 'dark')}><Moon /> 深色</button>
                  </div>
                </div>
                <label className="study-settings-row">
                  <span>字体缩放</span>
                  <span className="study-inline">
                    <input type="range" min={0.9} max={1.3} step={0.05} value={draft.font_scale} aria-valuetext={Math.round(draft.font_scale * 100) + '%'} onChange={event => edit('font_scale', event.target.valueAsNumber)} />
                    <output>{Math.round(draft.font_scale * 100)}%</output>
                  </span>
                </label>
              </fieldset>
              <fieldset className="study-settings-group" disabled={saving}>
                <legend>默认课堂</legend>
                <div className="study-fields-grid">
                  <Selection label="教师角色" value={draft.default_persona_id} choices={personas} onChange={value => edit('default_persona_id', value)} />
                  <Selection label="课堂背景" value={draft.default_scene_id} choices={scenes} onChange={value => edit('default_scene_id', value)} />
                </div>
                <p className="study-muted">{isDemo ? '示范课堂会使用新的角色与背景。' : '背景立即应用；教师角色用于新课堂，已有课堂保留原老师。'}</p>
              </fieldset>
            </>
          ) : tab === 'audio' ? (
            <>
              <fieldset className="study-settings-group" disabled={saving}>
                <legend>课堂声音</legend>
                <label className="study-settings-row"><span>逐拍朗读老师台词</span><input type="checkbox" checked={draft.tts_enabled} onChange={e=>edit('tts_enabled',e.target.checked)}/></label>
                <label className="study-settings-row"><span>朗读音量</span><span className="study-inline"><input type="range" min="0" max="1" step=".05" value={draft.speech_volume} onChange={e=>edit('speech_volume',e.target.valueAsNumber)}/><output>{Math.round(draft.speech_volume*100)}%</output></span></label>
                <label className="study-settings-row"><span>静音朗读</span><input type="checkbox" checked={draft.speech_muted} onChange={e=>edit('speech_muted',e.target.checked)}/></label>
                <label className="study-settings-row"><span>粉笔、翻页与证据提示音</span><input type="checkbox" checked={draft.sfx_enabled} onChange={e=>edit('sfx_enabled',e.target.checked)}/></label>
                <label className="study-settings-row"><span>背景白噪音</span><input type="checkbox" checked={draft.white_noise} onChange={e=>edit('white_noise',e.target.checked)}/></label>
              </fieldset>
              {isDemo ? <p className="study-muted">要配置 MiniMax 或试听音色，请退出示范回放并连接本机服务。</p> :
                <fieldset className="study-settings-group" disabled={saving || previewing}>
                  <legend>MiniMax 语音服务</legend>
                  <label className="study-field"><span>服务节点</span><select value={draft.minimax_base_url} onChange={e=>edit('minimax_base_url',e.target.value)}>
                    <option value="https://api.minimaxi.com">国内 · api.minimaxi.com</option><option value="https://api.minimax.cn">国内 · api.minimax.cn</option>
                    <option value="https://api.minimax.io">国际 · api.minimax.io</option></select></label>
                  <label className="study-field"><span>MiniMax API Key</span><input type="password" autoComplete="new-password" spellCheck={false} value={voiceKey} onChange={e=>setVoiceKey(e.target.value)} placeholder={settings.has_minimax_api_key?'已配置，留空不变':'仅保存到本机后端'}/></label>
                  <div className="study-fields-grid">
                    <label className="study-field"><span>Group ID（可选）</span><input value={draft.minimax_group_id} onChange={e=>edit('minimax_group_id',e.target.value)}/></label>
                    <label className="study-field"><span>语音模型</span><input value={draft.minimax_tts_model} onChange={e=>edit('minimax_tts_model',e.target.value)}/></label>
                  </div>
                  <label className="study-field"><span>默认音色 ID</span><input value={draft.minimax_voice_id}
                    placeholder="未单独配置的教师使用此音色" onChange={e=>edit('minimax_voice_id',e.target.value)}/></label>
                  <div className="study-fields-grid">
                    <Selection label="教师角色音色" value={voicePersona} choices={personas} onChange={setVoicePersona}/>
                    <label className="study-field"><span>角色音色 ID</span><input value={selectedVoice}
                      disabled={!selectedTeacher} placeholder="留空则使用默认音色" onChange={e=>edit('minimax_persona_voice_ids',
                        {...draft.minimax_persona_voice_ids,[voicePersona]:e.target.value})}/></label>
                  </div>
                  <div className="study-inline"><button className="study-btn" type="button" onClick={()=>void preview()} disabled={
                    !(selectedVoice.trim() || draft.minimax_voice_id.trim()) || !(voiceKey.trim() || settings.has_minimax_api_key)
                    || !draft.minimax_tts_model.trim() || draft.speech_muted || draft.speech_volume === 0}>
                    <Volume2/>{previewing?'试听中…':Object.keys(voicePatch).length?'保存语音配置并试听':'试听'}{!previewing && selectedTeacher?.name}</button>
                    <small>首次合成使用 MiniMax 额度，相同台词可复用缓存。</small></div>
                </fieldset>}
            </>
          ) : isDemo ? (
            <p className="study-empty">示范课堂使用预录内容。切换到在线课堂后可配置模型和 API Key。</p>
          ) : (
            <>
              {settings.fake_provider && <p className="study-empty">服务正在使用模拟模型；以下设置会保存，但实机模式才会使用。</p>}
              <fieldset className="study-settings-group" disabled={saving}>
                <legend>模型槽位</legend>
                {modelInputs.map(({ field, label }) => (
                  <label className="study-field" key={field}><span>{label}</span>
                    <input value={draft[field]} onChange={event => edit(field, event.target.value)} autoComplete="off" placeholder={field === 'llm_model' ? undefined : '留空则使用主模型'} />
                  </label>
                ))}
                <label className="study-field"><span>Anthropic 输出上限（tokens）</span>
                  <input type="number" step={1} min={1} value={maxTokens ?? settings.lh_anthropic_max_tokens} onChange={event => setMaxTokens(event.target.value)} />
                </label>
              </fieldset>
              <fieldset className="study-settings-group" disabled={saving}>
                <legend>服务连接</legend>
                <label className="study-field"><span>模型服务地址（OpenAI／Anthropic 兼容）</span>
                  <input type="url" value={draft.llm_base_url} onChange={event => edit('llm_base_url', event.target.value)} placeholder="留空则使用默认地址" autoComplete="off" />
                </label>
                <label className="study-field"><span>OpenAI 兼容 API Key</span>
                  <input type="password" value={llmKey} placeholder={settings.has_llm_api_key ? '已配置，留空不变' : '未配置'} onChange={event => setLlmKey(event.target.value)} autoComplete="new-password" spellCheck={false} />
                </label>
                <label className="study-field"><span>Anthropic API Key</span>
                  <input type="password" value={anthropicKey} placeholder={settings.has_anthropic_api_key ? '已配置，留空不变' : '未配置'} onChange={event => setAnthropicKey(event.target.value)} autoComplete="new-password" spellCheck={false} />
                </label>
              </fieldset>
            </>
          )}
        </div>
        <footer className="study-settings-footer">
          {error && <p className="study-error" role="alert">{error}</p>}
          <div className="study-inline">
            <button type="button" className="study-btn" disabled={saving} onClick={close}>取消</button>
            <button className="study-btn study-primary" disabled={saving || previewing || !Object.keys(patch).length}>{saving ? '正在保存…' : '保存设置'}</button>
          </div>
        </footer>
      </form>
    </Modal>
  )
}
