import { factoryPreviewKey, type FactoryPreviewMarkSubmission } from '../../shared/app-factory-preview-marks'
import { getFactoryAttachments } from './attachments'
import { parseFactoryBundle, serializeFactoryBundle, withFactoryBundleEdit } from '../../shared/app-factory-bundle'
import type { FactoryAssetInput,FactoryAssetReceipt,FactoryAssetSummary,FactoryModelReceipt } from '../../shared/app-factory-models'
import type { FactoryDeployment } from './deployment'
import type { FactoryBoardData } from './board'
import { normalizeFactoryIcon } from './catalog'
import type { AppFactoryAction, AppFactoryObservation, AppFactoryVerificationPreview } from './runtime'
import type { FactoryGenerationTurn } from './generation'

export type AppFactoryContext = { id:string; title:string; description:string; html:string; mode:'author'|'run'; surface?:'prototype' }
export type AppFactoryArtifact = { html:string; title?:string; iconSvg?:string }
type MaybePromise<T> = T | Promise<T>
export type AppFactoryPrototypeTurn = {
  current(): boolean
  read(offset?:number): unknown
  edit(changes:unknown): Promise<unknown>
}
export interface AppFactoryAgentOptions {
  getContext(draftOnly?:boolean, residentProject?:string): AppFactoryContext | undefined
  getBoard?(): FactoryBoardData | undefined
  listLibraries?():Promise<{id:string;version:string}[]>
  listAssets?(projectId:string):Promise<FactoryAssetSummary[]>
  importAsset?(projectId:string,input:FactoryAssetInput,signal:AbortSignal,operation:'import_asset'|'import_model'):Promise<FactoryAssetReceipt|FactoryModelReceipt>
  deploy?(boardId:string, repository:string, revision:string|undefined, signal:AbortSignal, onProgress:(line:string)=>void): Promise<FactoryDeployment>
  onArtifact(boardId:string, artifact:AppFactoryArtifact): MaybePromise<void>
  onControl(boardId:string, action:AppFactoryAction): MaybePromise<unknown>
  openVerification?(boardId:string, html:string):Promise<AppFactoryVerificationPreview>
  observe?(boardId:string): MaybePromise<AppFactoryObservation | undefined>
}
const endpoint = '/sherlock/app-factory/turn'

function monochromeIcon(doc:Document, source:string) {
  const win=doc.defaultView!
  const uri=normalizeFactoryIcon('data:image/svg+xml,'+encodeURIComponent(source),win)
  if (!uri) throw Error('图标含有不支持的 SVG 内容，请重试。')
  const xml=new win.DOMParser().parseFromString(source,'image/svg+xml')
  for (const el of [xml.documentElement, ...xml.querySelectorAll('*')]) for (const attr of ['fill','stroke']) {
    const color=el.getAttribute(attr)
    if(color && !['none','transparent'].includes(color.toLowerCase()))
      el.setAttribute(attr,/^(white|#fff|#ffffff)$/i.test(color)?'#fff':'#000')
  }
  return new win.XMLSerializer().serializeToString(xml.documentElement)
}

function safeIcon(doc:Document, source:unknown) {
  if(typeof source==='string') {try{return {iconSvg:monochromeIcon(doc,source)}}catch{}}
  return {}
}

export async function requestFactoryIcon(doc:Document,description:string,signal?:AbortSignal):Promise<string> {
  const timeout=AbortSignal.timeout(310000)
  const response=await doc.defaultView!.fetch('/sherlock/app-factory/icon',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({description}),signal:signal?AbortSignal.any([signal,timeout]):timeout})
    .catch(error=>{
      if(signal?.aborted)throw error
      throw Error(timeout.aborted?'图标生成超时，请重试。':'无法连接图标生成服务，请重试。')
    })
  const result=await response.json()
  if (!response.ok || typeof result.svg!=='string') throw Error(result.error||'图标生成失败。')
  return monochromeIcon(doc,result.svg)
}
export function bindAppFactoryAgent(doc:Document, options:AppFactoryAgentOptions) {
  const win=doc.defaultView!
  const connections=new Set<{id?:string;sessionId:string;abort:AbortController;stillActive:()=>boolean;resident:()=>boolean}>()
  let disposed=false
  async function prepare(sessionId:string, prompt:string, admission: {
    ready?:Promise<unknown>; previewMarks?:FactoryPreviewMarkSubmission; goalScope?:()=>boolean
    generation?:(context:AppFactoryContext)=>FactoryGenerationTurn
    prototype?:AppFactoryPrototypeTurn; omitSource?:boolean
  } = {}) {
    const {ready,previewMarks,goalScope,prototype}=admission
    const selection=options.getContext(!!goalScope || !!prototype)
    if (disposed || !selection) throw Error('请先选择应用画板。')
    const context:AppFactoryContext=prototype?{...selection,html:'',surface:'prototype'}:selection
    let savedHtml=context.html
    const abort=new win.AbortController()
    let admitted=false
    const resident=()=>admitted && context.mode==='author' && !!admission.generation
    const selected=()=>options.getContext(!!goalScope || !!prototype,resident()?context.id:undefined)
    const stillActive=()=>{
      const active=selected()
      return !disposed && !abort.signal.aborted && (!prototype || prototype.current()) &&
        (resident() || !goalScope || goalScope()) && active?.id===context.id && active.mode===context.mode
    }
    const connection={id:'',sessionId,abort,stillActive,resident}
    const generation=context.mode==='author'?admission.generation?.(context):undefined
    let stream:ReadableStreamDefaultReader<Uint8Array>|undefined
    let key='', ended=false, receivedSource=false
    const post=(body:unknown,signal?:AbortSignal,keepalive=false)=>win.fetch(endpoint,{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body),signal,keepalive
    })
    let verification:AppFactoryVerificationPreview|undefined
    function closeVerification(){verification?.dispose();verification=undefined}
    connections.add(connection)
    abort.signal.addEventListener('abort',()=>{
      closeVerification()
      generation?.end()
      connections.delete(connection)
      if(!ended && key)void post({op:'close',id:connection.id,key},undefined,true).catch(()=>{})
      void stream?.cancel().catch(()=>{})
    },{once:true})
    try {
      if(ready)await ready
      if (previewMarks && (context.mode!=='author' || previewMarks.projectId!==context.id || previewMarks.sessionId!==sessionId ||
          doc.body.dataset.appFactoryChatSession!==sessionId || previewMarks.previewKey!==await factoryPreviewKey(context.html)))
        throw Error('应用预览或会话已变化，请移除旧引用并在当前预览重新标记。')
      if(!stillActive())throw Error('应用画板已切换。')
      const board=context.mode==='author' && !goalScope && !prototype?options.getBoard?.():undefined
      const attachments=board?await getFactoryAttachments(board):[]
      const libraries=prototype?undefined:await options.listLibraries?.()
      const assets=context.mode==='author' && !prototype?(await options.listAssets?.(context.id))?.slice(-128):undefined
      const models=assets?.filter(item=>item.id.startsWith('glb-')).map(({id,name,bytes})=>({id,name,bytes}))
      const documents=attachments.flatMap(item=>item.kind==='document'?[{name:item.name.slice(0,256),text:item.text}]:[])
      const images=attachments.flatMap(item=>item.kind==='image'?[{type:'image' as const,name:item.name.slice(0,256),data:item.data,mediaType:item.mime}]:[])
      if (!stillActive()) throw Error('应用画板已切换。')
      if (previewMarks && (options.getContext()?.html!==context.html || doc.body.dataset.appFactoryChatSession!==sessionId))
        throw Error('应用预览或会话已变化，请重新核对标记。')
      // Published apps are inspected through their live controls, even when the
      // bundled app source exceeds the turn endpoint's request limit.
      const wireContext = context.mode === 'run' || admission.omitSource ? { ...context, html: '' } : context
      const dialTimeout=win.setTimeout(()=>abort.abort(),15000)
      const response=await win.fetch(endpoint,{method:'POST',signal:abort.signal,
        headers:{'content-type':'application/json'},body:JSON.stringify({op:'open',sessionId,prompt,...(goalScope && {goal:true}),progress:!!generation,visuals:images,...(previewMarks && {previewMarks}),context:{...wireContext,description:context.description.slice(0,24000),documents,...(libraries?.length&&{libraries}),...(assets?.length&&{assets}),...(models?.length&&{models})}})})
        .finally(()=>win.clearTimeout(dialTimeout))
      const id=response.headers.get('x-app-turn')
      if (!response.ok || !id || !/^[a-f0-9-]{36}$/.test(id) || !response.body) {
        const problem=await response.json().catch(()=>null)
        throw Error(problem?.error || '未能连接应用对话。')
      }
      if (!stillActive()) {abort.abort();throw Error('应用画板已切换。')}
      connection.id=id
      admitted=true
      const reader=stream=response.body.getReader()
      generation?.update({phase:'waiting'})
      const builds = new Map<string, AbortController>()
      function confirmDraft() {
        if (context.mode !== 'author' || !stillActive()) throw Error('当前应用画板已切换。')
        if ((selected()?.html ?? '') !== savedHtml) throw Error('应用草稿已被其他请求更新，请重新发送。')
      }
      async function handleRequest(requestId:string, args:Record<string,any>) {
        let result:unknown, error:string|undefined
        try {
          if (!stillActive()) throw Error('当前应用画板已切换。')
          if (prototype) {
            if (args.op==='read_prototype') result=prototype.read(args.offset)
            else if (args.op==='edit_prototype') result=await prototype.edit(args.changes)
            else throw Error('当前任务只能读取或编辑原型画板。')
          } else if (args.op==='import_asset'||args.op==='import_model') {
            confirmDraft()
            if(!options.importAsset)throw Error('当前客户端不能导入项目素材。')
            generation?.activate({phase:'importing'})
            const controller=new win.AbortController()
            const stop=()=>controller.abort()
            builds.set(requestId,controller)
            abort.signal.addEventListener('abort',stop,{once:true})
            try {
              const {url,name,sourceUrl,license}=args
              result=await options.importAsset(context.id,{url,name,sourceUrl,license},controller.signal,args.op)
              controller.signal.throwIfAborted()
            }finally{
              builds.delete(requestId)
              abort.signal.removeEventListener('abort',stop)
            }
          } else if (args.op === 'deploy') {
            confirmDraft()
            if (!options.deploy) throw Error('当前客户端不支持构建项目。')
            generation?.activate({phase:'building'})
            const controller = new win.AbortController()
            builds.set(requestId,controller)
            const stop = () => controller.abort()
            abort.signal.addEventListener('abort',stop,{once:true})
            let log = ''
            let built:FactoryDeployment
            try {
              built = await options.deploy(context.id,args.repository,args.revision,controller.signal,line=>{
                if (!stillActive() || controller.signal.aborted) return
                log = (log + line + '\n').slice(-4200)
                generation?.update({phase:'building',kind:'build',source:log})
              })
              controller.signal.throwIfAborted()
            } finally {
              abort.signal.removeEventListener('abort',stop)
              builds.delete(requestId)
            }
            confirmDraft()
            const html = serializeFactoryBundle({repo:built.repository,commit:built.commit,entry:built.entry})
            const title = args.title || built.title
            generation?.update({phase:'saving'})
            await options.onArtifact(context.id,{html,title,...safeIcon(doc,args.iconSvg)})
            savedHtml = html
            // The immutable build stays in the draft if its real document fails to open.
            const observation = await options.observe?.(context.id)
            if (!observation && options.getContext()?.id===context.id) throw Error('构建已保存，应用预览尚未打开。')
            result = {...built,title,html,deployed:true,previewLoaded:!!observation}
          } else if (args.op==='edit_mark') {
            confirmDraft()
            const ref=parseFactoryBundle(savedHtml)
            const target=previewMarks?.marks.find(mark=>mark.ordinal===args.mark)?.target
            const element=target?.elements[(args.element??1)-1]
            if(!ref || !target || !element?.selector)throw Error('请选择这条消息引用的部署页面元素。')
            if(args.text!==undefined && element.tag==='canvas')throw Error('这个目标是画布，画布内部文案需要修改原项目绘制代码。')
            if(args.styles && Object.entries(args.styles).some(([key,value])=>typeof value!=='string' || !win.CSS.supports(key,value)))throw Error('此样式包含不受支持的 CSS 属性或值。')
            const html=withFactoryBundleEdit(ref,{path:target.path,selector:element.selector,tag:element.tag,text:args.text,styles:args.styles})
            if(html!==savedHtml){
              generation?.activate({phase:'saving'})
              await options.onArtifact(context.id,{html})
              savedHtml=html
            }
            result={html,saved:true}
          } else if (args.op==='save') {
            confirmDraft()
            if (typeof args.html!=='string') throw Error('生成的应用内容无效。')
            generation?.activate(receivedSource ? {phase:'saving'} : {phase:'saving',kind:'html',source:args.html})
            await options.onArtifact(context.id,{html:args.html,...(typeof args.title==='string' && {title:args.title.slice(0,128)}),...safeIcon(doc,args.iconSvg)})
            closeVerification()
            savedHtml=args.html
            result={saved:true}
          } else if (args.surface==='test' && ['observe','click','input','select'].includes(args.op)) {
            confirmDraft()
            if (!options.openVerification) throw Error('当前客户端不能打开独立验证预览。')
            verification??=await options.openVerification(context.id,savedHtml)
            if (!stillActive()){closeVerification();throw Error('验证预览已关闭。')}
            result=args.op==='observe'?await verification.observe():await verification.control({kind:args.op,ref:args.ref,value:args.value})
          } else if (args.op==='observe') {
            result=await options.observe?.(context.id)
            if (!result) throw Error('应用预览尚未就绪。')
          } else {
            if (!['click','input','select'].includes(args.op)) throw Error('未知的应用操作。')
            const observation=await options.onControl(context.id,{kind:args.op,ref:args.ref,value:args.value})
            result=observation??await options.observe?.(context.id)??{applied:true}
          }
        } catch(e) {error=e instanceof Error?e.message:'应用操作未完成。'}
        return {op:'ack',id,key,requestId,result,error}
      }
      const pending = new Map<string,Promise<Awaited<ReturnType<typeof handleRequest>>>>()
      const received = new Set<string>()
      async function acknowledge(requestId:string,args:Record<string,any>) {
        if(received.has(requestId))return
        let operation=pending.get(requestId)
        if(!operation){operation=handleRequest(requestId,args);pending.set(requestId,operation)}
        const receipt=await operation
        if(abort.signal.aborted || received.has(requestId))return
        // An acknowledgement can reach the host even when its reply is lost.
        // Retry the receipt, never the project mutation that produced it.
        for(let attempt=0;attempt<2;attempt++){
          const ack=await post(receipt,abort.signal).catch(()=>null)
          if(ack?.ok || ack?.status===409){received.add(requestId);pending.delete(requestId);return}
        }
      }
      async function receive(reader:ReadableStreamDefaultReader<Uint8Array>) {
        let buffer=''
        const decoder=new TextDecoder()
        while (stillActive() && !ended) {
          const {done,value}=await reader.read()
          if (done) return
          buffer+=decoder.decode(value,{stream:true})
          let end=buffer.indexOf('\n')
          while (end>=0) {
            const message=JSON.parse(buffer.slice(0,end))
            buffer=buffer.slice(end+1)
            if (message.ready) key=message.key
            else if (message.end) {ended=true;return}
            else if (message.cancelRequest) builds.get(message.cancelRequest)?.abort()
            else if (message.progress) {
              if (!stillActive()) return
              const update=message.progress
              if (update.mutation===true && ['writing','patching'].includes(update.phase) && selected()?.html===savedHtml) {
                if(update.source) receivedSource=true
                generation?.activate(update)
              } else generation?.update(update)
            } else if (typeof message.requestId==='string' && message.args) {
              const task=acknowledge(message.requestId,message.args)
              // Long operations must not block stop, reconnection or receipt replay.
              if (['deploy','import_asset','import_model'].includes(message.args.op)) void task.catch(()=>{})
              else await task
            }
            end=buffer.indexOf('\n')
          }
        }
      }
      async function follow(first:ReadableStreamDefaultReader<Uint8Array>) {
        let reader=first
        while(stillActive() && !ended){
          try {await receive(reader)} catch { /* The same turn can restore a broken stream. */ }
          finally {void reader.cancel().catch(()=>{});reader.releaseLock()}
          if(!stillActive() || ended || !key)return
          let next:Response|null=null
          for(const delay of [150,500,1200]){
            await new Promise(resolve=>win.setTimeout(resolve,delay))
            if(!stillActive())return
            const controller=new win.AbortController()
            const dial=win.setTimeout(()=>controller.abort(),1500)
            try{
              next=await post({op:'resume',id,key},win.AbortSignal.any([abort.signal,controller.signal]))
              if(next.ok && next.body)break
            }catch{next=null}
            finally{win.clearTimeout(dial)}
          }
          if(!next?.ok || !next.body){ended=true;return}
          reader=stream=next.body.getReader()
        }
      }
      void follow(reader).finally(()=>abort.abort())
      return {id,images}
    } catch(error) {abort.abort();throw error}
  }
  function cancel(id:string) {for(const connection of connections) if(connection.id===id)connection.abort.abort()}
  function releaseInactive(){for(const connection of connections) if(!connection.stillActive())connection.abort.abort()}
  function sessionChanged(event:Event) {
    const sessionId=(event as CustomEvent).detail?.sessionId
    // A submitted author turn owns its draft even while another chat is shown.
    for(const connection of connections)
      if(!connection.stillActive() || !connection.resident() && sessionId && connection.sessionId!==sessionId)connection.abort.abort()
  }
  doc.addEventListener('sherlock:app-factory-session-change',sessionChanged)
  doc.addEventListener('sherlock:workspace-surface-change',releaseInactive)
  function dispose(){
    disposed=true;doc.removeEventListener('sherlock:workspace-surface-change',releaseInactive)
    doc.removeEventListener('sherlock:app-factory-session-change',sessionChanged)
    releaseInactive()
  }
  return {prepare,cancel,dispose,releaseInactive}
}
