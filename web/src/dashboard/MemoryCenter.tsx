import { useEffect, useState } from 'react'
import { BrainCircuit, BookCheck, GitFork, Layers3, List, Pencil, Pin, PinOff, Trash2, UserRound } from 'lucide-react'
import { KnowledgeGraphCanvas } from './KnowledgeGraphCanvas'
import { submitTextarea } from '../app/shortcuts'
import { deleteInsight, demoMemory, formatReviewDate, getMemory, insightLabels, masteryLabels, updateInsight } from './memory'
import type { Insight, LearnerMemory } from './memory'
import './dashboard.css'

const layers = [
  { id: 'profile', title: '学习画像', description: '目标与偏好', icon: UserRound },
  { id: 'knowledge', title: '知识掌握', description: '掌握进度与依据', icon: BookCheck },
  { id: 'graph', title: '知识关联', description: '跨课知识点与推理', icon: GitFork },
  { id: 'insights', title: '学习习惯', description: '查看和修正 AI 对你的了解', icon: BrainCircuit },
] as const

type Layer = typeof layers[number]['id']
const depthLabels = { overview: '了解', apply: '能应用', mastery: '深入掌握' }
const modeLabels = { guided: '老师引导', self_directed: '自主探索', hybrid: '混合' }
const paceLabels = { gentle: '舒缓', balanced: '适中', fast: '快速' }

function ProfileView({ profile }: { profile: LearnerMemory['profile'] }) {
  return (
    <>
      <p className="study-muted">背景、认知风格与沟通偏好会在新建其他学科课程时自动延续，可随时编辑。</p>
      <dl className="study-meta-grid">
        <div><dt>称呼</dt><dd>{profile.display_name}</dd></div>
        <div><dt>目标深度</dt><dd>{depthLabels[profile.target_depth]}</dd></div>
        <div><dt>学习方式</dt><dd>{modeLabels[profile.preferred_control_mode]}</dd></div>
        <div><dt>学习节奏</dt><dd>{paceLabels[profile.pace_preference]}</dd></div>
      </dl>
      <div className="study-profile-notes">
        <h3>学习背景</h3>
        <p>{profile.background || '尚未记录学习背景。'}</p>
        <h3>学习目标</h3>
        {profile.learning_goals.length
          ? <ul>{profile.learning_goals.map((goal, index) => <li key={index}>{goal}</li>)}</ul>
          : <p>尚未记录学习目标。</p>}
        {profile.cognitive_style_summary && <><h3>学习风格</h3><p>{profile.cognitive_style_summary}</p></>}
        {profile.style_notes.length > 0 && <ul>{profile.style_notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      </div>
    </>
  )
}

function KnowledgeView({ memory }: { memory: LearnerMemory }) {
  const concepts = Object.values(memory.knowledge_states)
  if (!concepts.length && !memory.misconceptions.length) {
    return <p className="study-empty">还没有知识记录。课堂作答获得核验后，掌握度和原始证据会出现在这里。</p>
  }
  const records = new Map(memory.evidence_records.map(record => [record.evidence_id, record.evidence_quote]))
  return (
    <ul className="study-list">
      {concepts.map(concept => {
        const quotes = concept.evidence_ids.map(id => records.get(id)).filter(Boolean)
        return (
          <li className="study-row" key={concept.concept_id}>
            <div className="study-row-header">
              <h3>{concept.concept_name}</h3>
              <span className="study-tag" data-status={concept.status}>{masteryLabels[concept.status]}</span>
            </div>
            {concept.next_review_at && <p className="study-muted">下次复习：<time dateTime={concept.next_review_at}>{formatReviewDate(concept.next_review_at)}</time></p>}
            {quotes.length > 0 && (
              <details className="study-detail">
                <summary>学习证据 · {quotes.length} 条</summary>
                {quotes.map((quote, index) => <blockquote key={index}>{quote}</blockquote>)}
              </details>
            )}
          </li>
        )
      })}
      {memory.misconceptions.map(item => (
        <li className="study-row" key={item.misconception_id}>
          <div className="study-row-header">
            <h3>{item.description}</h3>
            <span className="study-tag">{item.resolved ? '误区已修正' : '误区待修正'}</span>
          </div>
          <blockquote>{item.evidence_quote}</blockquote>
        </li>
      ))}
    </ul>
  )
}

type GraphViewProps = {
  graph: LearnerMemory['proposition_graph']
  onOpenSession?: (sessionId: string) => void
}

function GraphList({ graph, onOpenSession }: GraphViewProps) {
  const propositions = new Map(graph.propositions.map(proposition => [proposition.prop_id, proposition.statement]))
  return (
    <>
      <ul className="study-list">
        {graph.propositions.map(proposition => {
          const sourceSession = proposition.source_session_id
          return (
            <li className="study-row" key={proposition.prop_id}>
              <div className="study-row-header">
                <span>{proposition.statement}</span>
                {proposition.domain_tag !== 'general' && <span className="study-tag">{proposition.domain_tag}</span>}
              </div>
              {sourceSession && onOpenSession && (
                <button className="study-btn" type="button" onClick={() => onOpenSession(sourceSession)}>回到来源课程</button>
              )}
            </li>
          )
        })}
      </ul>
      {graph.chains.length > 0 && (
        <div className="study-chain">
          <h3>推理关系</h3>
          <ul className="study-list">
            {graph.chains.map(chain => (
              <li className="study-row" key={chain.chain_id}>
                <p>{chain.premise_prop_ids.map(id => propositions.get(id) ?? id).join('；')}</p>
                <p><span className="study-muted">因此：</span>{propositions.get(chain.conclusion_prop_id) ?? chain.conclusion_prop_id}</p>
                {chain.justification && <p className="study-muted">{chain.justification}</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function GraphView({ graph, onOpenSession }: GraphViewProps) {
  const [mode, setMode] = useState<'canvas' | 'list'>('canvas')
  return (
    <div className="study-graph-view">
      <div className="study-segment study-graph-switch" role="group" aria-label="命题视图">
        <button type="button" className="study-btn" aria-pressed={mode === 'canvas'} onClick={() => setMode('canvas')}>
          <GitFork aria-hidden="true" />星图
        </button>
        <button type="button" className="study-btn" aria-pressed={mode === 'list'} onClick={() => setMode('list')}>
          <List aria-hidden="true" />列表
        </button>
      </div>
      {!graph.propositions.length ? <p className="study-empty">还没有命题记录。课后提炼出的知识和推理关系会出现在这里。</p>
        : mode === 'canvas' ? <KnowledgeGraphCanvas graph={graph} onOpenSession={onOpenSession} />
          : <GraphList graph={graph} onOpenSession={onOpenSession} />}
    </div>
  )
}

function InsightView({ insights, learnerId, isDemo, onUpdate }: {
  insights: Insight[]
  learnerId: string
  isDemo: boolean
  onUpdate: (next: (previous: Insight[]) => Insight[]) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [draft, setDraft] = useState('')
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [pending, setPending] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  async function change(insight: Insight, patch: { summary?: string; pinned?: boolean } | null) {
    setPending(true)
    setError('')
    setNotice('')
    try {
      if (patch === null) {
        if (!isDemo) await deleteInsight(learnerId, insight.insight_id)
        onUpdate(previous => previous.filter(item => item.insight_id !== insight.insight_id))
        setRemovingId(null)
        setNotice('洞察已删除。')
      } else {
        const updated = isDemo
          ? { ...insight, ...patch, user_edited: patch.summary !== undefined || insight.user_edited }
          : (await updateInsight(learnerId, insight.insight_id, patch)).insight
        onUpdate(previous => previous.map(item => item.insight_id === updated.insight_id ? updated : item)
          .sort((first, second) => Number(second.pinned) - Number(first.pinned)))
        if (patch.summary !== undefined) {
          setEditingId(null)
          setNotice('洞察已更新。')
        } else {
          setNotice(patch.pinned ? '洞察已置顶。' : '已取消置顶。')
        }
      }
    } catch (failure) {
      setError('未能保存洞察：' + (failure instanceof Error ? failure.message : '请求失败'))
    } finally {
      setPending(false)
    }
  }

  return (
    <>
      <p className="study-explainer">这些洞察会帮助老师调整教法。你可以修正理解、置顶想保留的洞察，或删除不准确的内容。</p>
      {isDemo && <p className="study-muted">示例修改仅在本次打开记忆中心时有效。</p>}
      {error && <p className="study-error" role="alert">{error}</p>}
      {notice && <p className="study-feedback" role="status">{notice}</p>}
      {!insights.length ? <p className="study-empty">还没有学习洞察。有了实际课堂对话后，系统会尝试提炼有依据的偏好和学习卡点。</p> : (
        <ul className="study-list">
          {insights.map(insight => (
            <li key={insight.insight_id} className="study-row study-insight" aria-busy={pending}>
              <div className="study-row-header">
                <div className="study-inline">
                  <span className="study-tag">{insightLabels[insight.category]}</span>
                  {insight.pinned && <span className="study-tag study-pinned"><Pin /> 已置顶</span>}
                  {insight.user_edited && <span className="study-muted">已由你修正</span>}
                </div>
                <div className="study-inline">
                  <button type="button" className="study-btn study-quiet" disabled={pending} onClick={() => {
                    setEditingId(insight.insight_id)
                    setRemovingId(null)
                    setDraft(insight.summary)
                  }}><Pencil /> 编辑</button>
                  <button type="button" className="study-btn study-quiet" disabled={pending} onClick={() => void change(insight, { pinned: !insight.pinned })}>
                    {insight.pinned ? <><PinOff /> 取消置顶</> : <><Pin /> 置顶</>}
                  </button>
                  <button type="button" className="study-btn study-quiet" disabled={pending} onClick={() => {
                    setRemovingId(insight.insight_id)
                    setEditingId(null)
                  }}><Trash2 /> 删除</button>
                </div>
              </div>
              {editingId === insight.insight_id ? (
                <form className="study-inline-form" onSubmit={event => {
                  event.preventDefault()
                  if (!draft.trim() || pending) return
                  void change(insight, { summary: draft.trim() })
                }}>
                  <label className="study-field"><span>洞察内容</span>
                    <textarea rows={3} autoFocus value={draft} onChange={event => setDraft(event.target.value)} disabled={pending}
                      onKeyDown={event => submitTextarea(event, !pending && !!draft.trim() && draft.trim() !== insight.summary)} />
                  </label>
                  <div className="study-inline">
                    <button className="study-btn study-primary" title="保存（Ctrl+Enter）"
                      disabled={pending || !draft.trim() || draft.trim() === insight.summary}>保存</button>
                    <button className="study-btn" type="button" disabled={pending} onClick={() => setEditingId(null)}>取消</button>
                  </div>
                </form>
              ) : <h3>{insight.summary}</h3>}
              <blockquote><span className="study-muted">依据：</span>{insight.evidence_quote}</blockquote>
              {removingId === insight.insight_id && (
                <div className="study-confirm">
                  <p>确定删除这条洞察？它将不再用于后续教学。</p>
                  <div className="study-inline">
                    <button type="button" className="study-btn study-danger" disabled={pending} onClick={() => void change(insight, null)}>确认删除</button>
                    <button type="button" className="study-btn" disabled={pending} onClick={() => setRemovingId(null)}>取消</button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function MemoryCenter({ learnerId, isDemo, onOpenSession, initialLayer = 'profile' }: {
  learnerId: string
  isDemo: boolean
  onOpenSession?: (sessionId: string) => void
  initialLayer?: Layer
}) {
  const [layer, setLayer] = useState<Layer>(initialLayer)
  const [memory, setMemory] = useState<LearnerMemory | null>(isDemo ? demoMemory : null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (isDemo) {
      setMemory(demoMemory)
      setError('')
      return
    }
    const controller = new AbortController()
    setMemory(null)
    setError('')
    void getMemory(learnerId, controller.signal).then(data => {
      if (!controller.signal.aborted) setMemory(data)
    }).catch(failure => {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : '请求失败')
    })
    return () => controller.abort()
  }, [learnerId, isDemo, attempt])

  const active = layers.find(item => item.id === layer)!
  return (
    <section className="study-view" aria-labelledby="memory-title">
      <div className="study-view-heading">
        <span className="study-view-icon"><Layers3 aria-hidden="true" /></span>
        <div><h1 id="memory-title">记忆中心</h1><p>从课堂证据到学习偏好，查看系统记住了什么。</p></div>
        {isDemo && <span className="study-tag">示范数据</span>}
      </div>
      {error ? (
        <div className="study-empty"><p className="study-error" role="alert">未能加载学习记忆：{error}</p><button type="button" className="study-btn" onClick={() => {
          setError('')
          setAttempt(value => value + 1)
        }}>重新加载</button></div>
      ) : !memory ? <p className="study-empty" role="status">正在加载学习记忆…</p> : (
        <>
          <div className="study-layers" role="group" aria-label="记忆层级">
            {layers.map(({ id, title, description, icon: Icon }) => (
              <button key={id} type="button" aria-pressed={layer === id} aria-controls="memory-layer" onClick={() => setLayer(id)}>
                <span className="study-layer-marker"><Icon aria-hidden="true" /></span>
                <strong>{title}</strong><small>{description}</small>
              </button>
            ))}
          </div>
          <section className="study-panel" id="memory-layer" aria-labelledby="memory-layer-title">
            <header className="study-panel-header"><h2 id="memory-layer-title">{active.title}</h2></header>
            <div className="study-panel-content">
              {layer === 'profile' && <ProfileView profile={memory.profile} />}
              {layer === 'knowledge' && <KnowledgeView memory={memory} />}
              {layer === 'graph' && <GraphView graph={memory.proposition_graph} onOpenSession={onOpenSession} />}
              {layer === 'insights' && <InsightView insights={memory.user_insights} key={learnerId} learnerId={learnerId} isDemo={isDemo} onUpdate={next => {
                setMemory(previous => previous && { ...previous, user_insights: next(previous.user_insights) })
              }} />}
            </div>
          </section>
        </>
      )}
    </section>
  )
}
