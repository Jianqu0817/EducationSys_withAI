/** An opaque-origin frame owns each disposable Python worker. Only the parent fetches bundled assets. */
export type PythonRun = {stdout: string; stderr: string; checks: {test: string; passed: boolean; detail: string}[]; error: string}
const files = {
  loader: new URL('../../node_modules/pyodide/pyodide.js', import.meta.url),
  asm: new URL('../../node_modules/pyodide/pyodide.asm.js', import.meta.url),
  wasm: new URL('../../node_modules/pyodide/pyodide.asm.wasm', import.meta.url),
  stdlib: new URL('../../node_modules/pyodide/python_stdlib.zip', import.meta.url),
  lock: new URL('../../node_modules/pyodide/pyodide-lock.json', import.meta.url),
}
async function loadAssets() {
  const get = async (url: URL) => {
    const res = await fetch(url, {credentials:'same-origin', signal:AbortSignal.timeout(45000)})
    if (!res.ok) throw Error('Python 运行时未安装完整：' + url.pathname.split('/').pop())
    return res.arrayBuffer()
  }
  const [loader, asm, wasm, stdlib, lock] = await Promise.all(Object.values(files).map(get))
  return {loader, asm, wasm, stdlib, lock}
}
let cached: ReturnType<typeof loadAssets> | undefined

// These two scripts contain no lesson or user text. All such input travels by structured clone.
const workerMain = String.raw`
self.onmessage = async ({data:{wasm,stdlib,lock,code,assertions}}) => {
  const result = {stdout:'', stderr:'', checks:[], error:''}
  const reply = self.postMessage.bind(self)
  const output = (key, text) => {
    if (result[key].length < 8192) result[key] += (String(text) + '\n').slice(0,8192-result[key].length)
  }
  try {
    const base = 'https://python.invalid/'
    self.fetch = async (url) => {
      if (String(url) === base+'pyodide.asm.wasm') return new Response(wasm,{headers:{'Content-Type':'application/wasm'}})
      if (String(url) === base+'python_stdlib.zip') return new Response(stdlib)
      throw Error('课堂 Python 环境不提供网络。')
    }
    const py = await loadPyodide({indexURL:base, lockFileContents:new TextDecoder().decode(lock),
      jsglobals:Object.create(null), stdout:t=>output('stdout',t), stderr:t=>output('stderr',t), stdin:()=>null})
    reply({type:'ready'})
    await py.runPythonAsync(code)
    for (const test of assertions) {
      try {
        const value = await py.runPythonAsync(test)
        // Python assert statements return None; plain expressions must be truthy.
        const passed = /^\s*assert\s/.test(test) || Boolean(value)
        value?.destroy?.()
        result.checks.push({test,passed,detail:passed?'':'条件不成立'})
      } catch (e) { result.checks.push({test,passed:false,detail:String(e).slice(-1000)}) }
    }
  } catch (e) {result.error=String(e).slice(-2400)}
  reply({type:'result',result})
}
`
const frameMain = String.raw`
addEventListener('message',function open(e) {
  if(e.source!==parent || !e.ports[0]) return
  removeEventListener('message',open)
  const port=e.ports[0], {loader,asm,...args}=e.data
  const script=URL.createObjectURL(new Blob([loader,'\n;',asm,'\n;',args.program],{type:'text/javascript'}))
  const worker=new Worker(script)
  worker.onmessage=e=>port.postMessage(e.data)
  worker.onerror=e=>port.postMessage({type:'failure',error:e.message || 'Python Worker 初始化失败'})
  worker.postMessage(args)
},false)
`

// The parent never evaluates code or handles a worker-initiated URL/request.
export async function runPython(code:string, assertions:string[], signal?:AbortSignal):Promise<PythonRun> {
  signal?.throwIfAborted()
  cached ??= loadAssets().catch(error => {cached=undefined;throw error})
  const assets = await cached
  signal?.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const frame=document.createElement('iframe')
    frame.hidden=true
    frame.sandbox.add('allow-scripts')
    frame.srcdoc = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'unsafe-eval\' blob:; worker-src blob:; connect-src \'none\'"><script>'+frameMain+'</script>'
    const channel=new MessageChannel()
    const stop=()=>{clearTimeout(timer);channel.port1.close();frame.remove();signal?.removeEventListener('abort',abort)}
    const fail=(message:string)=>{stop();reject(new Error(message))}
    const abort=()=>fail('运行已取消。')
    let started=false
    let timer=setTimeout(()=>fail('Python 运行时未能启动。'),30000)
    channel.port1.onmessage=({data})=>{
      if(data.type==='ready'&&!started){
        started=true
        clearTimeout(timer)
        timer=setTimeout(()=>fail('运行超过 10 秒，已停止；可以修改后重试。'),10000)
      }else if(data.type==='result'){stop();resolve(data.result)}
      else if(data.type==='failure')fail(data.error)
    }
    frame.onload=()=>frame.contentWindow?.postMessage({...assets,code,assertions,program:workerMain},'*',[channel.port2])
    signal?.addEventListener('abort',abort,{once:true})
    document.body.append(frame)
  })
}

