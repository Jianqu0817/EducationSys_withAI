import {useEffect, useRef, useState} from 'react'
import {Braces, Check, Play, Send, X} from 'lucide-react'
import {request} from '../app/connection'
import {submitTextarea} from '../app/shortcuts'
import {asList, asText, type BoardBlock} from '../whiteboard/boardState'
import type {PythonRun} from './pyodideRunner'
import './sandbox.css'

export type Verdict = {verified:boolean; evidence_recorded:boolean; passed:number; total:number; message:string}

export function CodeSandboxBlock({block}: {block:BoardBlock}) {
  const {data,element_id} = block
  const session = asText(data.session_id)
  const draftKey = 'learnharness:code:'+session+':'+element_id
  const [code,setCode] = useState(()=>sessionStorage.getItem(draftKey) ?? asText(data.starter_code))
  const [result,setResult] = useState<PythonRun|null>(null)
  const [verdict,setVerdict] = useState<Verdict|null>(null)
  const [error,setError] = useState('')
  const [busy,setBusy] = useState('')
  const current = useRef<AbortController|null>(null)
  const checks = asList(data.assertions).map(asText)
  const canSubmit = !!session && !!code.trim() && !busy && !verdict?.verified
  useEffect(()=>()=>current.current?.abort(),[])
  async function execute(submit:boolean) {
    if(current.current) return
    const run = new AbortController()
    current.current=run
    setBusy(submit?'submit':'run'); setError(''); setVerdict(null); setResult(null)
    try {
      const {runPython} = await import('./pyodideRunner')
      const local = await runPython(code, checks, run.signal)
      if(run.signal.aborted)return
      setResult(local)
      if(submit) {
        const saved = await request<Verdict>('/api/sessions/'+encodeURIComponent(session)+'/sandbox-result',{
          method:'POST',body:JSON.stringify({block_id:element_id,code}),signal:run.signal,
        })
        if(!run.signal.aborted)setVerdict(saved)
      }
    }catch(err){if(!run.signal.aborted)setError(err instanceof Error ? err.message : '运行失败。')}
    finally {if(!run.signal.aborted){current.current=null;setBusy('')}}
  }
  return <form className="sandbox-lab" aria-label="Python 实操" onSubmit={event => {
    event.preventDefault()
    if (canSubmit) void execute(true)
  }}>
    <p className="sandbox-instructions">{asText(data.instructions)}</p>
    <div className="sandbox-editor"><label htmlFor={'py-'+element_id}><Braces size={14}/> Python <span>浏览器内运行</span></label>
      <textarea id={'py-'+element_id} aria-label="Python 代码" spellCheck={false} value={code} disabled={!!busy}
        onKeyDown={event => submitTextarea(event, canSubmit)}
        onChange={e=>{setCode(e.target.value);sessionStorage.setItem(draftKey,e.target.value);setResult(null);setVerdict(null);setError('')}}/></div>
    <div className="sandbox-actions">
      <button type="button" className="button" disabled={!code.trim()||!!busy} onClick={()=>void execute(false)}><Play size={14}/>{busy==='run'?'运行中…':'运行代码'}</button>
      <button type="submit" className="button sandbox-submit" title="提交验收（Ctrl+Enter）" disabled={!canSubmit}><Send size={14}/>{busy==='submit'?'验收中…':'提交验收'}</button>
    </div>
    {!!checks.length && <details open={result ? true : undefined}><summary>练习断言 · {result?result.checks.filter(c=>c.passed).length+'/':''}{checks.length}</summary>
      {checks.map((test,i)=><div className="sandbox-check" key={i}>{result?.checks[i] && (result.checks[i].passed?<Check size={14} aria-label="通过"/>:<X size={14} aria-label="未通过"/>)}<code>{test}</code>
        {!!result?.checks[i]?.detail && <small>{result.checks[i].detail}</small>}</div>)}</details>}
    {result && <div className="sandbox-console" role="status"><span>运行输出</span><pre>{[result.stdout,result.stderr,result.error].filter(Boolean).join('\n') || '运行完成，无文本输出。'}</pre></div>}
    {verdict && <p className="sandbox-verdict" role="status"><strong>独立验收 {verdict.passed}/{verdict.total}</strong> · {verdict.message}</p>}
    {error && <p role="alert" className="study-error">{error}</p>}
  </form>
}
