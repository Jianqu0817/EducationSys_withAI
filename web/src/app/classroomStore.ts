import {create} from 'zustand'
import {createBoardState, applyBoardPatch, conceptGraphKey, graphNodes, type BoardState} from '../whiteboard/boardState'
import {emptyConceptDraft, keepConceptNodes, type ConceptDraft} from '../whiteboard/conceptBuilder'
import {BeatPlayer, type Beat} from '../components/classroom/BeatPlayer'
import type {ClassroomEvent, Cue, Section, Source, Card, Directive, Layout, LogEntry, ToolStatus} from './protocol'

type Stage = {board:BoardState; section:Section|null; source:Source|null; sources:Source[]; card:Card|null; directive:Directive; evidence:string}
type ContractResponse = {draft:string; submitted:boolean}
const freshStage=():Stage=>({board:createBoardState(),section:null,source:null,sources:[],card:null,directive:{emotion:'neutral',pose:'idle'},evidence:''})
function perform(stage:Stage, cues:Cue[], includeContract = false):Stage {
  let s=stage
  for(const c of cues) {
    switch(c.type) {
      case 'whiteboard_patch': {
        const board=applyBoardPatch(s.board,c.payload,c)
        s={...s,board}
        break
      }
      case 'stage_directive': s={...s,directive:c.payload};break
      case 'stage_change': s={...s,section:c.payload};break
      case 'source_highlight': {
        const sources=s.sources.filter(d=>d.anchor_id!==c.payload.anchor_id)
        s={...s,source:c.payload,sources:[...sources,c.payload]};break
      }
      case 'interaction_card': {
        if (includeContract || c.payload.card_kind !== 'learning_contract') s={...s,card:c.payload}
        break
      }
      case 'evidence_logged': s={...s,evidence:c.payload.evidence_quote};break
    }
  }
  return s
}
function reconcileConceptDrafts(drafts: ReadonlyMap<number, ConceptDraft>, board: BoardState) {
  if (!drafts.size) return drafts
  const next = new Map<number, ConceptDraft>()
  for (const page of board.pages) for (const block of page.blocks) {
    if (block.kind !== 'concept_graph') continue
    const key = conceptGraphKey(block)
    const draft = drafts.get(key)
    if (!draft) continue
    const nodes = graphNodes(block.data.nodes)
    const edits = keepConceptNodes(draft.edits, nodes)
    const {selection} = draft
    const selectionMissing = selection && (!nodes.some(node => node.id === selection.from)
      || (selection.to && !nodes.some(node => node.id === selection.to)))
    next.set(key, selectionMissing ? {...draft, edits, selection:null, preset:'', custom:''}
      : edits === draft.edits ? draft : {...draft, edits})
  }
  return next.size === drafts.size && [...next].every(([key, draft]) => drafts.get(key) === draft) ? drafts : next
}

type Room = {
  conceptDrafts:ReadonlyMap<number, ConceptDraft>
  editConceptDraft:(key:number, update:(draft:ConceptDraft)=>ConceptDraft)=>void
  learningContract: (ContractResponse & {card:Card}) | null
  editContractResponse: (card:Card, response:Partial<ContractResponse>) => void
  stage:Stage; studio:Stage; layout:Layout; beats:Beat[]; at:number; log:LogEntry[]; lastSeq:number; running:boolean
  auto:boolean; skip:boolean; status:string; error:string; toolStatus:ToolStatus|null
  init:(log?:LogEntry[])=>void; accept:(e:ClassroomEvent)=>void; next:()=>void; settle:()=>void
  selectPage:(id:string)=>void; mode:(m:Layout)=>void; toggleAuto:()=>void
  user:(text:string,id:string)=>void
}
let player:BeatPlayer
let followFirst=false
const learners=new Set<string>()
export const useClassroomStore=create<Room>((set,get)=>{
  const freshPlayer=()=>new BeatPlayer(beat=>set(s=>{
    const beats=[...s.beats,beat]
    if(s.at===-1 || s.skip || followFirst) {followFirst=false;return {beats,at:beats.length-1,stage:perform(s.stage,beat.cues)}}
    return {beats}
  }))
  player=freshPlayer()
  return {
    conceptDrafts:new Map(), learningContract:null,
    stage:freshStage(),studio:freshStage(),layout:'studio',beats:[],at:-1,log:[],lastSeq:0,running:false,auto:false,skip:false,status:'',error:'',toolStatus:null,
    editContractResponse(card, response) {
      set(state => state.learningContract?.card === card
        ? {learningContract:{...state.learningContract, ...response}} : state)
    },
    editConceptDraft(key, update) {
      set(state => {
        const draft = state.conceptDrafts.get(key) ?? emptyConceptDraft
        const next = update(draft)
        return next === draft ? state : {conceptDrafts:new Map(state.conceptDrafts).set(key, next)}
      })
    },
    init(log=[]){
      player=freshPlayer();followFirst=false;learners.clear()
      set({conceptDrafts:new Map(),learningContract:null,stage:freshStage(),studio:freshStage(),beats:[],at:-1,log,lastSeq:0,running:false,auto:false,skip:false,status:'',error:'',toolStatus:null})
    },
    accept(e){
      if(e.seq<=get().lastSeq || e.visibility==='internal')return
      set({lastSeq:e.seq})
      if(e.type==='run_started')set(state=>({running:true,error:'',toolStatus:null,
        stage:{...state.stage,card:null},studio:{...state.studio,card:null}}))
      if(e.type==='tool_progress') {
        const {tool_name:toolName, status, label} = e.payload
        set({toolStatus:{toolName,status,label}})
        return
      }
      if(e.type==='text_message_start'&&e.payload.role==='user'&&e.payload.message_id)learners.add(e.payload.message_id)
      if(e.type==='text_message_content'){
        const {message_id:id,delta}=e.payload
        set(s=>{
          const prev=s.log.find(x=>x.id===id)
          if(prev && historicalIds.has(id)) return {}
          if(prev)return {log:s.log.map(x=>x.id===id?{...x,content:x.content+delta}:x)}
          return {log:[...s.log,{id,role:learners.has(id)?'user':'assistant',content:delta}]}
        })
      }
      const isCue = ['stage_change','source_highlight','whiteboard_patch','interaction_card','stage_directive','evidence_logged'].includes(e.type)
      if (isCue) set(s => {
        const studio = perform(s.studio,[e as Cue],true)
        const conceptDrafts = studio.board === s.studio.board ? s.conceptDrafts : reconcileConceptDrafts(s.conceptDrafts, studio.board)
        // The contract remains a course option even after another card takes the active slot.
        const learningContract = e.type === 'interaction_card' && e.payload.card_kind === 'learning_contract'
          ? {card:e.payload, draft:'', submitted:false} : s.learningContract
        return {studio, conceptDrafts, learningContract}
      })
      if(isCue && !e.turn_id) set(s=>({stage:perform(s.stage,[e as Cue])}))
      else player.feed(e)
      if(e.type==='run_finished'||e.type==='run_error')set({running:false,toolStatus:null})
      if(e.type==='run_error')set({error:e.payload.error||'老师的回复中断了。'})
    },
    next(){set(s=>s.at+1<s.beats.length?{at:s.at+1,stage:perform(s.stage,s.beats[s.at+1].cues)}:{})},
    settle(){set(s=>({at:s.beats.length-1,stage:s.beats.slice(s.at+1).reduce((v,b)=>perform(v,b.cues),s.stage),auto:false,skip:true}))},
    selectPage(id){set(s=>{
      const display=s[s.layout]
      return {[s.layout]:{...display,board:{...display.board,activePageId:id}}}
    })},
    mode(layout){set({layout})},
    toggleAuto(){set(s=>({auto:!s.auto,skip:false}))},
    user(text,id){get().settle();followFirst=true;set(s=>({skip:false,log:[...s.log,{id,role:'user',content:text}]}))},
  }
})

const historicalIds=new Set<string>()
export function enterRoom(log:LogEntry[]=[]) {
  historicalIds.clear()
  log.forEach(m=>historicalIds.add(m.id))
  useClassroomStore.getState().init(log)
}
