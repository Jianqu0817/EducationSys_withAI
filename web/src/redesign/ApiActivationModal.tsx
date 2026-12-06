import { useRef, useState } from 'react'
import { CheckCircle2, ChevronDown, ExternalLink, KeyRound, ShieldCheck, Sparkles } from 'lucide-react'
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog'
import { GlassActionButton as ActionButton } from '@/components/liquid-glass/glass-action-button'
import { GlassInput } from '@/components/liquid-glass/glass-input'
import {testLlm} from '@/app/connection'
import type {DashboardSettingsPatch} from '@/dashboard/SettingsDialog'
import type { ThemeConfig } from '@/theme/themes'


interface ApiActivationModalProps {
  theme: ThemeConfig
  onClose: () => void
  onFullSettings: () => void
  connected: boolean
  providerLabel: string
  onActivate: (patch: DashboardSettingsPatch) => Promise<void>
}

const providers = {
  zhipu: {label:'智谱 GLM', url:'https://open.bigmodel.cn/api/paas/v4', model:'glm-4.5-flash'},
  deepseek: {label:'DeepSeek', url:'https://api.deepseek.com/v1', model:'deepseek-chat'},
  openai: {label:'OpenAI', url:'https://api.openai.com/v1', model:'gpt-4.1-mini'},
  anthropic: {label:'Anthropic', url:'https://api.anthropic.com', model:'claude-sonnet-4-6'},
  kimi: {label:'Kimi', url:'https://api.moonshot.cn/v1', model:'moonshot-v1-8k'},
  ollama: {label:'本机 Ollama', url:'http://127.0.0.1:11434/v1', model:'qwen3:8b'},
}
type Provider = keyof typeof providers

export function ApiActivationModal({theme, onClose, onFullSettings, connected, providerLabel, onActivate}: ApiActivationModalProps) {
  const [draftKey, setDraftKey] = useState('')
  const [provider, setProvider] = useState<Provider | ''>('')
  const [showDev, setShowDev] = useState(false)
  const [customUrl, setCustomUrl] = useState('')
  const [customModel, setCustomModel] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [resetKey, setResetKey] = useState(0)
  const chosen = useRef(false)
  const working = useRef(false)
  const preset = provider ? providers[provider] : undefined

  async function handleActivate() {
    if (!preset || working.current) return
    const key = draftKey.trim() || (provider === 'ollama' ? 'ollama' : '')
    if (!key) return
    const anthropic = provider === 'anthropic'
    const base_url = customUrl.trim() || preset.url
    const model = customModel.trim() || preset.model
    working.current = true
    setBusy(true)
    setError('')
    try {
      const result = await testLlm({provider_kind:anthropic ? 'anthropic' : 'openai_compat', base_url, model, api_key:key})
      if (!result.ok) throw new Error(result.message)
      await onActivate({llm_base_url:base_url, llm_model:model, fake_provider:false,
        ...(anthropic ? {anthropic_api_key:key} : {llm_api_key:key})})
      setDraftKey('')
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : '模型连接失败，请检查服务商和模型。')
      throw failure
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return (
    <GlassDialog open onOpenChange={value => {if (!value && !working.current) onClose()}}>
      <GlassDialogContent
        dim={0.55}
        tint={theme.isDark ? 0.94 : 0.96}
        blur={20}
        optics={{
          tintColor: theme.isDark ? '#0b1220' : '#ffffff',
          borderColor: theme.glassBorderColor,
          borderAlpha: theme.isDark ? 0.32 : 0.18,
          borderWidth: 1,
          frostMix: 0.96,
          dark: { tint: 0.92, tintColor: '#0b1220' },
        }}
        className={`z-[85] w-[min(520px,calc(100vw-28px))] rounded-[32px] border p-6 shadow-[0_30px_90px_rgba(0,0,0,0.38)] ${
          theme.isDark
            ? 'border-white/25 bg-slate-950/95 text-slate-100'
            : 'border-slate-900/12 bg-white/96 text-slate-900'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-sky-500 text-white shadow-lg">
              <KeyRound className="size-5" />
            </div>
            <div>
              <GlassDialogTitle className={`text-lg font-semibold ${theme.textPrimary}`}>
                配置 AI 模型 · 快速连通
              </GlassDialogTitle>
              <GlassDialogDescription className={`!mt-1 text-xs ${theme.textMuted}`}>
                粘贴 API Key 并选择对应服务商，测试通过后自动保存并启用真实模型。
              </GlassDialogDescription>
            </div>
          </div>
          <GlassDialogClose disabled={busy} className={`rounded-full px-2.5 py-1 text-xs ${theme.textSecondary}`}>
            先逛逛
          </GlassDialogClose>
        </div>

        {connected && (
          <div className="mt-4 flex items-center justify-between rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-700 dark:text-emerald-200">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="size-4 text-emerald-500" />
              当前已连通：{providerLabel}
            </span>
            <span className="text-[11px] opacity-80">可随时粘入新密钥热切换</span>
          </div>
        )}

        <div className={`mt-4 rounded-2xl border p-3.5 ${theme.subtleCardClass}`}>
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="engine-provider" className="text-xs font-medium">选择服务商</label>
            <a
              href="https://open.bigmodel.cn/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0066ff] dark:text-sky-300 hover:underline"
            >
              打开智谱开放平台 <ExternalLink className="size-3" />
            </a>
          </div>
          <div className={`mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] ${theme.textSecondary}`}>
            <select id="engine-provider" className="w-full" disabled={busy} value={provider} onChange={e => {
              chosen.current = true
              setProvider(e.target.value as Provider | '')
              setError('')
              setResetKey(value => value + 1)
            }}>
              <option value="">请选择对应服务商</option>
              {Object.entries(providers).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}
            </select>
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          <label htmlFor="engine-key" className="text-xs font-medium">API Key</label>
          <GlassInput
            key={theme.id}
            size="lg"
            material="tinted"
            id="engine-key" type="password" disabled={busy || provider === 'ollama'} autoComplete="off"
            value={draftKey}
            onValueChange={val => {
              setDraftKey(val)
              setResetKey(k => k + 1)
              setError('')
              if (!chosen.current) setProvider(val.trim().startsWith('sk-ant-') ? 'anthropic'
                : /^[a-z0-9_-]+\.[a-z0-9_-]+$/i.test(val.trim()) ? 'zhipu' : '')
            }}
            clearLabel="清空密钥"
            placeholder={provider === 'ollama' ? '本机 Ollama 无需密钥' : '粘贴 API Key'}
            className={`w-full border ${
              theme.isDark
                ? 'bg-slate-900/95 text-white border-white/20'
                : 'bg-slate-100 text-slate-900 border-slate-300'
            }`}
            start={<Sparkles className="size-4 text-[#0066ff] dark:text-sky-300" />}
          />

          {preset && <div className="flex items-center justify-between rounded-2xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2 text-xs">
            <span>{preset.label}</span><span>{customModel.trim() || preset.model}</span>
          </div>}
          <div className="flex items-center gap-1.5 text-[11px]">
            <ShieldCheck className="size-3.5 text-emerald-500" />应用在测试通过后保存配置。
          </div>
          {error && <p role="alert" className="form-error">{error}</p>}
        </div>

        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowDev(v => !v)}
            className={`inline-flex items-center gap-1 text-xs transition hover:underline cursor-pointer ${theme.textMuted}`}
          >
            我是开发者（自定义 Base URL / 模型）
            <ChevronDown className={`size-3.5 transition-transform ${showDev ? 'rotate-180' : ''}`} />
          </button>

          <ActionButton
            key={theme.id}
            disabled={!preset || busy || (provider !== 'ollama' && !draftKey.trim())} resetKey={resetKey}
            material="tinted"
            className="bg-[#0066ff] text-white font-semibold"
            pendingLabel="正在测试模型…"
            successLabel="已连通并保存"
            errorLabel="连接失败，重试"
            onAction={handleActivate}
          >
            测试并保存启用
          </ActionButton>
        </div>

        {showDev && (
          <div className={`mt-4 grid grid-cols-2 gap-2.5 rounded-2xl border p-3 text-xs ${theme.subtleCardClass}`}>
            <label className="space-y-1">
              <span className={`text-[11px] ${theme.textMuted}`}>自定义 Base URL（可选）</span>
              <input
                disabled={busy} value={customUrl}
                onChange={e => setCustomUrl(e.target.value)}
                placeholder={preset?.url}
                className={`w-full rounded-xl border px-2.5 py-1.5 text-xs outline-none focus:border-[#0066ff] ${
                  theme.isDark ? 'border-white/15 bg-white/5 text-white' : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </label>
            <label className="space-y-1">
              <span className={`text-[11px] ${theme.textMuted}`}>强制主模型（可选）</span>
              <input
                disabled={busy} value={customModel}
                onChange={e => setCustomModel(e.target.value)}
                placeholder={preset?.model}
                className={`w-full rounded-xl border px-2.5 py-1.5 text-xs outline-none focus:border-[#0066ff] ${
                  theme.isDark ? 'border-white/15 bg-white/5 text-white' : 'border-slate-300 bg-white text-slate-900'
                }`}
              />
            </label>
          </div>
        )}
        <button type="button" className="button" disabled={busy} onClick={onFullSettings}>打开完整高级设置</button>
      </GlassDialogContent>
    </GlassDialog>
  )
}
