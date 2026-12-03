import { request } from '../app/connection'

type MasteryStatus = 'unseen' | 'tentative' | 'mastered'
type InsightCategory = 'cognitive_style' | 'effective_analogy' | 'interest_topic' | 'friction_trigger' | 'goal_context' | 'preference'

export interface KnowledgeConcept {
  concept_id: string
  concept_name: string
  status: MasteryStatus
  evidence_ids: string[]
  next_review_at: string | null
  interval_days: number
  review_count: number
}

export interface Insight {
  insight_id: string
  category: InsightCategory
  summary: string
  evidence_quote: string
  pinned: boolean
  user_edited: boolean
}

export interface LearnerMemory {
  profile: {
    display_name: string
    background: string
    learning_goals: string[]
    target_depth: 'overview' | 'apply' | 'mastery'
    preferred_control_mode: 'guided' | 'self_directed' | 'hybrid'
    pace_preference: 'gentle' | 'balanced' | 'fast'
    cognitive_style_summary: string
    style_notes: string[]
  }
  knowledge_states: Record<string, KnowledgeConcept>
  misconceptions: { misconception_id: string; concept_id: string; description: string; resolved: boolean; evidence_quote: string }[]
  evidence_records: { evidence_id: string; evidence_quote: string }[]
  proposition_graph: {
    propositions: { prop_id: string; statement: string; domain_tag: string; source_session_id?: string | null }[]
    chains: { chain_id: string; premise_prop_ids: string[]; conclusion_prop_id: string; justification: string }[]
  }
  user_insights: Insight[]
}

export const masteryLabels: Record<MasteryStatus, string> = { unseen: '待学习', tentative: '初步理解', mastered: '已掌握' }
export const insightLabels: Record<InsightCategory, string> = {
  cognitive_style: '思考方式', effective_analogy: '有效类比', interest_topic: '兴趣主题',
  friction_trigger: '学习卡点', goal_context: '目标背景', preference: '学习偏好',
}

export function learnerPath(learnerId: string) {
  return '/api/learners/' + encodeURIComponent(learnerId)
}

export function getMemory(learnerId: string, signal: AbortSignal) {
  return request<LearnerMemory>(learnerPath(learnerId) + '/memory', { signal })
}

export function updateInsight(learnerId: string, insightId: string, patch: { summary?: string; pinned?: boolean }) {
  return request<{ insight: Insight }>(
    learnerPath(learnerId) + '/memory/insights/' + encodeURIComponent(insightId),
    { method: 'PATCH', body: JSON.stringify(patch) },
  )
}

export function deleteInsight(learnerId: string, insightId: string) {
  return request<{ deleted: true; insight_id: string }>(
    learnerPath(learnerId) + '/memory/insights/' + encodeURIComponent(insightId),
    { method: 'DELETE' },
  )
}

export function formatReviewDate(value: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium' }).format(new Date(value))
}

const demoConcept: KnowledgeConcept = {
  concept_id: 'scaled_dot_product_attention',
  concept_name: '缩放点积注意力',
  status: 'tentative',
  evidence_ids: ['demo-evidence'],
  next_review_at: '2026-12-01T00:00:00Z',
  interval_days: 1,
  review_count: 0,
}

export const demoMemory: LearnerMemory = {
  profile: {
    display_name: '示范学员',
    background: '正在读 Transformer 原论文。',
    learning_goals: ['解释缩放点积注意力中的缩放因子'],
    target_depth: 'apply',
    preferred_control_mode: 'guided',
    pace_preference: 'balanced',
    cognitive_style_summary: '',
    style_notes: [],
  },
  knowledge_states: { [demoConcept.concept_id]: demoConcept },
  misconceptions: [],
  evidence_records: [{
    evidence_id: 'demo-evidence',
    evidence_quote: '第二组分数差是 10，不是 1。取指数以后，大分数比小分数高得更多，分走的权重也更多。',
  }],
  proposition_graph: {
    propositions: [
      { prop_id: 'p1', statement: '在论文的独立性假设下，点积分数的方差为 dₖ。', domain_tag: 'Transformer' },
      { prop_id: 'p2', statement: '除以 √dₖ 后，分数的方差回到 1。', domain_tag: 'Transformer' },
    ],
    chains: [{ chain_id: 'c1', premise_prop_ids: ['p1'], conclusion_prop_id: 'p2', justification: '随机变量乘以常数时，方差乘以该常数的平方。' }],
  },
  user_insights: [{
    insight_id: 'demo-insight',
    category: 'effective_analogy',
    summary: '先比较两组具体分数，再引入 Softmax 的权重变化。',
    evidence_quote: '第二组分数差是 10，不是 1。',
    pinned: false,
    user_edited: false,
  }],
}
