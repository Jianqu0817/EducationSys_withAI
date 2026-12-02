import type { ClassroomEvent, LiveSession, LiveView, Catalog } from './protocol'
export const mockMode = import.meta.env.VITE_MOCK_MODE === 'true'
export const nativeWindow = new URLSearchParams(location.search).has('desktop')

export async function request<T>(route:string,options:RequestInit={}):Promise<T> {
  const res=await fetch(route,{...options,headers:{'Content-Type':'application/json',...options.headers}})
  if(!res.ok) {
    const info=await res.json().catch(()=>({detail:res.statusText}))
    throw Error(typeof info.detail==='string'?info.detail:`请求失败（${res.status}）`)
  }
  return res.json()
}
export const catalog=()=>request<Catalog>('/api/personas')
export const sessions=async()=>(await request<{sessions:LiveSession[]}>('/api/sessions')).sessions
export const getView=(id:string)=>request<LiveView>('/api/sessions/'+encodeURIComponent(id))
export const createSession=(topic:string,persona_id:string,scene_id:string)=>request<{session:LiveSession}>('/api/sessions',{method:'POST',body:JSON.stringify({topic,persona_id,scene_id})})
export const submit=(id:string,message:string)=>request<{turn_id:string}>('/api/sessions/'+encodeURIComponent(id)+'/turns',{method:'POST',body:JSON.stringify({message})})
export type SourceDoc={doc_id:string;title:string;tier:string;source_url?:string;chunks:{anchor_id:string;text:string;page:number}[]}
export const getDoc=(id:string)=>request<SourceDoc>('/api/grounding/'+encodeURIComponent(id))

/** A fetch stream can be cancelled on course switch. Reconnect from the last accepted sequence. */
export async function readSSE(route:string, signal:AbortSignal, accept:(event:ClassroomEvent)=>void, opened?:()=>void) {
  const res=await fetch(route,{signal,headers:{Accept:'text/event-stream'}})
  if(!res.ok || !res.body) throw Error(`无法连接课堂事件流（${res.status}）`)
  opened?.()
  const reader=res.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer=''
  try {
    while(true) {
      const {done,value}=await reader.read()
      if(done) break
      buffer+=value
      let separator:RegExpMatchArray|null
      while((separator=buffer.match(/\r?\n\r?\n/))) {
        const frame=buffer.slice(0,separator.index)
        buffer=buffer.slice(separator.index!+separator[0].length)
        const data=frame.split(/\r?\n/).filter(l=>l.startsWith('data:')).map(l=>l.slice(5).trimStart()).join('\n')
        if(data) accept(JSON.parse(data))
      }
    }
  }finally { reader.releaseLock() }
}
