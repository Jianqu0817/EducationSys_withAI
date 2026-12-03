import {useCallback, useEffect, useRef, useState} from 'react'
import {FolderOpen, Terminal, X} from 'lucide-react'
import {request, RequestError} from '../app/connection'
import {Modal} from '../app/dialog'
import type {Verdict} from './CodeSandboxBlock'
import './sandbox.css'

type Approval = {request_id:string; approval_token:string; command:string; cwd:string; risk:'read_only'; expires_in:number}
type Output = {stdout:string; stderr:string; returncode:number|null; timed_out:boolean; receipt_id:string|null}
const json = (method:string, body:unknown)=>({method,body:JSON.stringify(body)})
const message = (err:unknown)=>err instanceof Error ? err.message : '未能连接本机服务。'

export function WorkspaceModal({sessionId,onClose}:{sessionId:string;onClose:()=>void}){
  const path='/api/sessions/'+encodeURIComponent(sessionId)+'/sandbox/workspace'
  const [dir,setDir]=useState(''), [saved,setSaved]=useState(''), [error,setError]=useState(''), [busy,setBusy]=useState(false)
  useEffect(()=>{const ctrl=new AbortController()
    void request<{workspace_dir:string|null}>(path,{signal:ctrl.signal}).then(data=>{setSaved(data.workspace_dir||'');setDir(data.workspace_dir||'')})
      .catch(err=>{if(!ctrl.signal.aborted)setError(message(err))})
    return ()=>ctrl.abort()
  },[path])
  async function save(remove:boolean){
    setBusy(true);setError('')
    try{await request(path,remove?{method:'DELETE'}:json('PUT',{workspace_dir:dir.trim()}));onClose()}
    catch(err){setError(message(err))}finally{setBusy(false)}
  }
  return <Modal label="课程工作目录" onClose={onClose}><section className="sandbox-dialog">
    <header><FolderOpen/><h2>课程工作目录</h2><button className="icon-btn" aria-label="关闭" onClick={onClose}><X/></button></header>
    <p>只绑定本课要用的本机文件夹。老师可以请求查看位置或列出文件，每次都由你批准。</p>
    <label>目录的完整路径<input value={dir} placeholder={'D:\\Courses\\Python'} onChange={e=>setDir(e.target.value)} /></label>
    <small>{saved?'已绑定：'+saved:'尚未绑定。浏览器里的 Python 练习无需绑定。'}</small>
    {error&&<p className="study-error" role="alert">{error}</p>}
    <footer>{saved&&<button className="button" disabled={busy} onClick={()=>void save(true)}>解除绑定</button>}
      <button className="button sandbox-submit" disabled={busy||!dir.trim()} onClick={()=>void save(false)}>绑定到本课</button></footer>
  </section></Modal>
}

export function CommandApprovalModal({sessionId,notice,available,onOpenChange}:{
  sessionId:string;notice:number;available:boolean;onOpenChange:(open:boolean)=>void
}){
  const path='/api/sessions/'+encodeURIComponent(sessionId)
  const [queue,setQueue]=useState<Approval[]>([]),[result,setResult]=useState<Output|null>(null)
  const [verdict,setVerdict]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false)
  const [prediction,setPrediction]=useState('')
  const item=queue[0], revision=useRef(0)
  const refresh=useCallback(async()=>{
    const ticket=++revision.current
    try {
      const {pending}=await request<{pending:Approval[]}>(path+'/sandbox/pending')
      if(ticket===revision.current)setQueue(pending)
    }catch(err){if(ticket===revision.current && notice>0)setError(message(err))}
  },[path,notice])
  useEffect(()=>{void refresh();return()=>{revision.current++}},[refresh])
  useEffect(()=>{setPrediction('');if(!item)return;const timer=setTimeout(()=>void refresh(),(item.expires_in+1)*1000)
    return()=>clearTimeout(timer)
  },[item?.request_id,refresh,item?.expires_in])
  const open=!!(available&&(item||result||error))
  useEffect(()=>{onOpenChange(open);return()=>onOpenChange(false)},[open,onOpenChange])
  async function respond(approve:boolean){
    if(!item||busy)return
    setBusy(true);setError('')
    try {
      if(approve){
        const output=await request<Output>(path+'/sandbox/approve-command',json('POST',{
          approval_token:item.approval_token,prediction:item.command==='ls'?prediction.trim():undefined,
        }))
        setResult(output);setVerdict('')
        if(output.receipt_id){const check=await request<Verdict>(path+'/sandbox-result',json('POST',{receipt_id:output.receipt_id}));setVerdict(check.message)}
      }else{
        const res=await fetch(path+'/sandbox/reject-command',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({approval_token:item.approval_token})})
        if(!res.ok)throw new RequestError('请求已过期或未能拒绝。',res.status)
      }
    }catch(err){setError(message(err))}
    finally{await refresh();setBusy(false)}
  }
  function close(){if(busy)return;if(result || error){setResult(null);setError('');setVerdict('')}else void respond(false)}
  if(!open)return null
  return <Modal label={result?'命令结果':'本地命令审批'} onClose={close}><section className="sandbox-dialog">
    <header><Terminal/><h2>{result?'命令结果':'本地命令审批'}</h2><button type="button" className="icon-btn" disabled={busy} aria-label="关闭" onClick={close}><X/></button></header>
    {result?<><p>{result.timed_out?'运行超时':('退出码 '+result.returncode)}</p><pre>{[result.stdout,result.stderr].filter(Boolean).join('\n')||'没有输出。'}</pre>
      {verdict&&<p role="status">{verdict}</p>}</>:
      item&&<><span className="sandbox-tag">只读 · 不修改文件</span><p>老师请求在下列目录执行一次命令。</p>
      <dl><dt>工作目录</dt><dd>{item.cwd}</dd><dt>完整命令</dt><dd><code>{item.command}</code></dd></dl>
      {item.command==='ls'&&<label>先预测一个会列出的完整文件名（选填）<input value={prediction} disabled={busy} maxLength={255} onChange={e=>setPrediction(e.target.value)}/></label>}</>}
    {error&&<p className="study-error" role="alert">{error}</p>}
    <footer>{result || !item?<button className="button" disabled={busy} onClick={close}>完成</button>:<>
      <button autoFocus className="button" disabled={busy} onClick={()=>void respond(false)}>拒绝</button>
      <button className="button sandbox-submit" disabled={busy} onClick={()=>void respond(true)}>{busy?'处理中…':'批准执行'}</button></>}</footer>
  </section></Modal>
}
