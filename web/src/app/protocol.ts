export type Layout = 'stage' | 'studio'
export type Pointer = {target_id: string; style: 'pointer_stick' | 'chalk_circle' | 'chalk_underline' | 'pulse_focus'; label: string}
export type Directive = {emotion: string; pose: string; pointer?: Pointer | null; beat_index?: number; recommended_layout?: Layout | null}
export type Source = {doc_id:string; title?:string; quote:string; anchor_id:string; page?:number; tier?:string; source_url?:string}
export type Section = {stage_title:string; stage_index:number; total_stages:number}
export type Card = {card_id?:string; title:string; prompt:string; options?:string[]; card_kind?:string}
export type Cue =
  | {type:'whiteboard_patch'; payload:Record<string, unknown>}
  | {type:'stage_directive'; payload:Directive}
  | {type:'source_highlight'; payload:Source}
  | {type:'stage_change'; payload:Section}
  | {type:'interaction_card'; payload:Card}
  | {type:'evidence_logged'; payload:{concept_name:string; final_status:string; evidence_quote:string}}
export type ClassroomEvent = {
  seq:number; turn_id?:string | null; session_id:string; visibility?:'user'|'internal'
} & (Cue | {type:'text_message_content';payload:{message_id:string; delta:string}}
    | {type:'text_message_start'|'text_message_end'|'run_started'|'run_finished';payload:{message_id?:string; role?:"assistant"|"user"}}
    | {type:'run_error';payload:{error:string}})
export type LogEntry = {id:string;role:'user'|'assistant';content:string}
export type CatalogEntry = {id:string;name:string;description:string}
export type Catalog = {personas:CatalogEntry[];scenes:CatalogEntry[]}
export type LiveSession = {session_id:string;learner_id:string;topic:string;persona_id?:string;scene_id?:string;source_doc_ids:string[]}
export type LiveView = {session:LiveSession;messages:{message_id:string;role:'user'|'assistant';content:string;turn_id?:string}[]}
export const demoPersonaId = 'zhipu_xiaoz'
export const demoCatalog:Catalog = {
  personas:[
    {id:demoPersonaId,name:'小Z',description:'平时慢半拍，说到推导就利落。'},
    {id:'mentor_warm',name:'暖予老师',description:'从直觉和小例子开始，慢慢把问题想清楚。'},
    {id:'professor_logic',name:'林序教授',description:'从前提到结论，逐步拆解问题。'},
  ],
  scenes:[{id:'study_warm',name:'暮色书房',description:'夕照、木书架与一方黑板。'},{id:'seminar_day',name:'日光研讨室',description:'明亮窗光下的共同推演。'}],
}
