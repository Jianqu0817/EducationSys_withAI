import {request, type SourceDoc} from '@/app/connection'
import type {ClassroomEvent, LiveView} from '@/app/protocol'
import type {LessonScript, PedagogyStepNode} from '@/data/demoCurriculum'

export type RouteLesson = Pick<LessonScript, 'pedagogySteps' | 'loopbackEdge' | 'bypassEdge' | 'pedagogyStrategyName' | 'learnerDiagnosis'>
export type PedagogyRoute = {
  pedagogy_strategy_name: string
  learner_diagnosis: string
  steps: Array<Omit<PedagogyStepNode, 'mechanismTag' | 'isGate'> & {mechanism_tag: string; is_gate: boolean}>
  loopback_edge: RouteLesson['loopbackEdge']
  bypass_edge: RouteLesson['bypassEdge']
  active_step_id: string
  branch_triggered: boolean
  loop_count: number
  adaptation_diff: string[]
}
export type LessonNotes = {
  title: string
  route: PedagogyRoute
  board_events: ClassroomEvent[]
  messages: LiveView['messages']
  sources: SourceDoc[]
  assessment_summary: string | null
}

export function routeLesson(route: PedagogyRoute): RouteLesson {
  return {
    pedagogyStrategyName: route.pedagogy_strategy_name,
    learnerDiagnosis: route.learner_diagnosis,
    pedagogySteps: route.steps.map(({mechanism_tag, is_gate, ...step}) => ({...step, mechanismTag:mechanism_tag, isGate:is_gate})),
    loopbackEdge: route.loopback_edge,
    bypassEdge: route.bypass_edge,
  }
}

export function lessonRequest<T>(id: string, resource: string, options?: RequestInit): Promise<T> {
  return request<T>('/api/sessions/' + encodeURIComponent(id) + '/' + resource, options)
}
