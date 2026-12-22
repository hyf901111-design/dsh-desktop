import type { TroyService } from '../../shared/troy-night'
import { troyAppId } from '../../shared/builtin-workspace-apps'
import { installTroyFrame, mountTroyService } from './troy-night'
import { documentCompareDropMarker } from '../../shared/document-compare-files'
import { installCompareDropFrame } from './document-compare/frame-drop'
import { documentCompareCsvLimit, downloadCompareCsv, installCompareExportFrame } from './document-compare/csv-export'
import { mountCompareKnowledgeDrop, type ReadCompareKnowledgeFile } from './document-compare/host-drop'
import { validFactoryAiPrompt, type FactoryAiResult } from '../../shared/app-factory-ai'
import { workspaceColorScheme } from '../workspace-surface-host'
import { factoryOpeningPreview } from '../workspace-opening-markup'
import {installPreviewControls, installPreviewTheme,type FactoryPreviewDiagnostic} from './preview-frame'
import {installPreviewMarkInspection} from './preview-mark-frame'
import {createPreviewMarkInspector, type FactoryPreviewMarkInspector} from './preview-mark-inspector'
import {FACTORY_BUNDLE_SCHEME,parseFactoryBundle, type FactoryBundleAddress, type FactoryBundleRequest, type FactoryBundleScope} from '../../shared/app-factory-bundle'
import {factoryAssetId,glbMimeType} from '../../shared/app-factory-models'
import { installAppFactoryStorage, joinPublishedStorage } from './storage'
import { installFactoryLegacyColors } from './legacy-theme'
import {createPreviewLibraries} from './preview-library'
import nativeUi from './native-ui.css?raw'
import { applyAppFactoryStorageChange, type AppFactoryStorage, type AppFactoryStorageChange } from '../../shared/app-factory-storage'
export { applyAppFactoryStorageChange, type AppFactoryStorage, type AppFactoryStorageChange } from '../../shared/app-factory-storage'

export type AppFactoryAction = { kind: 'click' | 'input' | 'select'; ref: string; value?: string }
export type AppFactoryObservation = { text: string; controls: { ref: string; label: string; kind: string; value?: string; checked?: boolean; point?: { x: number; y: number }; options?: {value:string; label:string}[] }[]; diagnostics?: FactoryPreviewDiagnostic[]; viewport?: {width:number;height:number;fullscreenEnabled:boolean;fullscreen:boolean} }

export type AppFactoryVerificationPreview = {
  observe():Promise<AppFactoryObservation>
  control(action:AppFactoryAction):Promise<AppFactoryObservation>
  dispose():void
}

type CompleteAi = (prompt: string, signal: AbortSignal) => Promise<FactoryAiResult>
type ReadLibrary = (id:string)=>Promise<string>
type ReadAsset = (id:string)=>Promise<{bytes:ArrayBuffer;mimeType:string;name?:string}|ArrayBuffer>
export function openAppFactoryVerificationPreview(view:HTMLElement, html:string, initial:Record<string,string>,readAsset?:ReadAsset,readLibrary?:ReadLibrary,viewport?:{width:number;height:number}):AppFactoryVerificationPreview {
  if(!html || parseFactoryBundle(html))throw Error('独立操作验证适用于通过「创建新应用」生成的单页应用。')
  const doc=view.ownerDocument, host=doc.createElement('div')
  const {width,height}=viewport??view.getBoundingClientRect()
  host.setAttribute('aria-hidden','true')
  host.inert=true
  host.style.cssText='position:fixed;top:0;left:0;opacity:0;pointer-events:none;z-index:-1;contain:strict;overflow:hidden'
  host.style.width=Math.max(1,Math.round(width))+'px'
  host.style.height=Math.max(1,Math.round(height))+'px'
  doc.body.append(host)
  const frame=mountAppFactoryPreview(host,html,{initial,apply:()=>{}},undefined,readAsset,readLibrary,false)
  return {observe:frame.observe,control:frame.control,dispose(){frame.dispose();host.remove()}}
}

export type FactoryBundleHost = {owner:string; projectId:string; scope:FactoryBundleScope; open:(request:FactoryBundleRequest)=>Promise<FactoryBundleAddress>}
export function appFactoryOpening(doc: Document): HTMLElement {
  const status = doc.createElement('div')
  status.setAttribute('role','status')
  status.setAttribute('aria-busy','true')
  status.setAttribute('aria-label',doc.documentElement.dataset.odysseyLocale==='en'?'Opening app…':'正在打开应用…')
  status.dataset.factoryOpening=''
  status.innerHTML=factoryOpeningPreview
  return status
}

export function mountAppFactoryPreview(container: HTMLElement, html: string, storage?:AppFactoryStorage, bundleHost?:FactoryBundleHost,readAsset?:ReadAsset,readLibrary?:ReadLibrary,interactive=true, services?: { troyNight?: TroyService; completeAi?: CompleteAi; readCompareKnowledgeFile?: ReadCompareKnowledgeFile;
    takeDemoAnalysis?(): ((signal: AbortSignal) => Promise<FactoryAiResult>) | undefined }) {
  const doc = container.ownerDocument, win = doc.defaultView!
  const frame = doc.createElement('iframe')
  const bundle=parseFactoryBundle(html)
  let expectedOrigin=bundle?'':'null', openingError:Error|undefined
  frame.title = '应用预览'
  frame.setAttribute('data-factory-preview-frame','')
  // Chromium suppresses local submit handlers unless forms are enabled.
  // form-action 'none' still blocks navigation and all network submissions.
  frame.setAttribute('sandbox',bundle?'allow-scripts allow-forms allow-same-origin allow-pointer-lock':'allow-scripts allow-forms')
  // The inline document has an opaque origin. Fullscreen still requires a real user gesture.
  frame.allow=interactive ? (bundle?'fullscreen *; gamepad':'fullscreen *') : "fullscreen 'none'"
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText = 'display:block;border:0;width:100%;height:100%;background-color:light-dark(#fff,#1e1e1e)'
  let theme = workspaceColorScheme(doc)
  frame.style.colorScheme = theme
  const frameNonce=win.crypto.randomUUID()
  const { completeAi, readCompareKnowledgeFile, takeDemoAnalysis } = services ?? {}
  const troy=interactive&&!bundle&&bundleHost?.scope==='published'&&bundleHost.projectId===troyAppId&&services?.troyNight
    ? mountTroyService(frame,services.troyNight) : undefined
  const documentCompare = interactive && !bundle && html.startsWith('<!doctype html>\n' + documentCompareDropMarker)
  const compareDrop = documentCompare && !!readCompareKnowledgeFile
  const unmountCompareDrop = compareDrop ? mountCompareKnowledgeDrop(frame, frameNonce, readCompareKnowledgeFile) : undefined
  let storageState:Record<string,string>=Object.create(null), storageRevision=0
  const sharedStorage=!bundle && storage && bundleHost?.scope==='published' ? bundleHost : undefined
  let connection:ReturnType<typeof joinPublishedStorage>|undefined
  if (!bundle) {
    const policy = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'"
    for(const [key,value] of Object.entries(storage?.initial??{}))
      storageState=applyAppFactoryStorageChange(storageState,{op:'set',key,value})
    // Treat stored values as data even when they contain HTML/script delimiters.
    const serialized=JSON.stringify(Object.entries(storageState)).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')
    const storageBootstrap='('+installAppFactoryStorage.toString()+')('+serialized+','+JSON.stringify(frameNonce)+','+applyAppFactoryStorageChange.toString()+','+Boolean(sharedStorage)+');'
    const bootstrap = [
      storageBootstrap,
      ...(troy ? ['('+installTroyFrame.toString()+')('+JSON.stringify(frameNonce)+')'] : []),
      '(' + installPreviewControls.toString() + ')(' + JSON.stringify(frameNonce) + ',' + installPreviewMarkInspection.toString() + ',' + createPreviewLibraries.toString() + ',' + Boolean(completeAi && interactive) + ')',
      '(' + installFactoryLegacyColors.toString() + ')()',
      '(' + installPreviewTheme.toString() + ')(' + JSON.stringify(theme) + ')',
      ...(documentCompare ? ['(' + installCompareExportFrame.toString() + ')(' + JSON.stringify(frameNonce) + ')'] : []),
      ...(compareDrop ? ['(' + installCompareDropFrame.toString() + ')(' + JSON.stringify(frameNonce) + ')'] : [])
    ].join(';').replace(/<\/script/gi, '<\\/script')
    const bootstrapTheme = /data-bs-theme/i.test(html) ? ' data-bs-theme="' + theme + '"' : ''
    frame.srcdoc = '<!doctype html><html data-odyssey-theme="' + theme + '" data-theme="' + theme + '"' + bootstrapTheme +
      '><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
      '<style data-odyssey-native-ui>' + nativeUi.replace(/<\/style/gi, '<\\/style') + '</style><script>' + bootstrap + '<\/script>' + html
  }
  const pending = new Map<string, {resolve:(value:AppFactoryObservation)=>void; reject:(err:Error)=>void; includeControlPoints:boolean}>()
  let loaded = false, disposed = false
  const targetOrigin=()=>bundle?expectedOrigin:'*'
  const sendTheme = () => {if(expectedOrigin)frame.contentWindow?.postMessage({channel:'odyssey:app-theme', theme}, targetOrigin())}
  const themes = new win.MutationObserver(() => {
    const next = workspaceColorScheme(doc)
    if (theme === next) return
    theme = next
    frame.style.colorScheme = theme
    sendTheme()
  })
  themes.observe(doc.documentElement, {attributes:true, attributeFilter:['data-odyssey-theme', 'data-theme', 'class']})
  themes.observe(doc.body, {attributes:true, attributeFilter:['data-ds-dark-theme']})
  frame.addEventListener('load', sendTheme)
  let resolveReady:()=>void
  const loadedPromise = new Promise<void>(resolve => {resolveReady=resolve})
  let marks:FactoryPreviewMarkInspector|undefined
  const ready = () => {loaded=true; resolveReady();marks?.loaded()}
  if(!bundle)frame.addEventListener('load', ready)
  let pendingAssetReads=0
  let readingLibrary=false
  let aiAbort: AbortController | undefined
  frame.addEventListener('load', () => aiAbort?.abort())
  function receive(event: MessageEvent) {
    if (disposed || event.source !== frame.contentWindow || event.origin !== expectedOrigin) return
    if (event.data?.channel === 'odyssey:troy-night') {
      if (troy && event.isTrusted && event.data.nonce === frameNonce && event.ports[0])
        troy.receive(event.ports[0],event.data.kind,event.data.body)
      return
    }
    if (event.data?.channel === 'odyssey:compare-export-csv') {
      const { nonce, csv } = event.data
      if (documentCompare && event.isTrusted && nonce === frameNonce && doc.activeElement === frame &&
          win.navigator.userActivation.isActive && typeof csv === 'string' && csv.length > 0 && csv.length <= documentCompareCsvLimit)
        downloadCompareCsv(doc, csv)
      return
    }
    if (event.data?.channel === 'odyssey:app-ai-complete') {
      const { nonce, prompt, demoAnalysis: requestedDemoAnalysis } = event.data
      const port = event.ports[0]
      if (!event.isTrusted || !port || nonce !== frameNonce) return
      const reply = async () => {
        if (!completeAi || !interactive) throw Error('请在应用工厂中打开应用后使用 AI。')
        if (!validFactoryAiPrompt(prompt)) throw Error('AI 调用需要 1 至 12000 字的文本。')
        if (aiAbort) throw Error('当前 AI 请求尚未完成。')
        // The guide can give its comparison preview one local result.
        const replay = requestedDemoAnalysis === true
        const demoAnalysis = replay && documentCompare ? takeDemoAnalysis?.() : undefined
        if (replay && !demoAnalysis) throw Error('演示分析已结束。')
        if (!replay && (!win.navigator.userActivation.isActive || doc.activeElement !== frame))
          throw Error('请在应用中操作后再试。')
        const controller = new AbortController()
        aiAbort = controller
        try {
          const result = demoAnalysis ? await demoAnalysis(controller.signal) : await completeAi(prompt, controller.signal)
          if (!disposed && !controller.signal.aborted) port.postMessage({ result })
        } finally {
          if (aiAbort === controller) aiAbort = undefined
        }
      }
      void reply().catch(error => {
        if (!disposed) port.postMessage({ error: error instanceof Error ? error.message.slice(0, 240) : '应用 AI 调用失败。' })
      }).finally(() => port.close())
      return
    }
    if(event.data?.channel==='odyssey:app-library-read'){
      const {id,nonce}=event.data,port=event.ports[0]
      if(!event.isTrusted||!port||(nonce!==frameNonce&&!(bundle&&nonce==='')))return
      const reply=async()=>{
        if(!readLibrary||id!=='three')throw Error('当前客户端没有此离线预览库。')
        if(readingLibrary)throw Error('离线预览库正在加载。')
        readingLibrary=true
        try{
          const source=await readLibrary(id)
          if(disposed)throw Error('应用预览已关闭。')
          port.postMessage({source})
        }finally{readingLibrary=false}
      }
      void reply().catch(error=>port.postMessage({error:error instanceof Error?error.message.slice(0,240):'本地预览库读取失败。'})).finally(()=>port.close())
      return
    }
    if(event.data?.channel==='odyssey:app-asset-read'||event.data?.channel==='odyssey:app-model-read'){
      const {id,nonce}=event.data, port=event.ports[0]
      // A verified bundle can ask on its first inline script before it receives its nonce.
      if(!event.isTrusted || !port || (nonce!==frameNonce && !(bundle && nonce==='')))return
      const reply=async()=>{
        if(!readAsset||typeof id!=='string'||!factoryAssetId.test(id))throw Error('此应用无法读取该素材。')
        if(pendingAssetReads>=4)throw Error('同时读取的素材过多，请稍后重试。')
        pendingAssetReads++
        try{
          const result=await readAsset(id)
          // A legacy model reader returns the raw GLB ArrayBuffer.
          const asset=result instanceof ArrayBuffer?{bytes:result,mimeType:glbMimeType}:result
          if(disposed)throw Error('应用预览已关闭。')
          port.postMessage(asset,[asset.bytes])
        }finally{pendingAssetReads--}
      }
      void reply().catch(err=>port.postMessage({error:err instanceof Error?err.message.slice(0,240):'项目素材无法读取。'})).finally(()=>port.close())
      return
    }
    if(bundle && event.data?.channel==='odyssey:app-preview-ready') {
      frame.contentWindow?.postMessage({channel:'odyssey:app-preview-bind',nonce:frameNonce},expectedOrigin)
      ready()
      return
    }
    if(event.data?.channel==='odyssey:app-preview-resume' && event.data.nonce===frameNonce){marks?.loaded();return}
    if (event.data?.channel === 'odyssey:app-preview-pointer') {
      if (!event.isTrusted || event.data.nonce !== frameNonce || !frame.isConnected) return
      const focused = doc.activeElement
      if (focused instanceof win.HTMLTextAreaElement && focused.closest('#odyssey-right-workspace-panel')) {
        // Canvas controls can cancel the click's default focus transfer.
        frame.focus({preventScroll:true})
      }
      doc.dispatchEvent(new win.Event('sherlock:workspace-pointerdown'))
      return
    }
    if (event.data?.channel==='odyssey:app-storage-join') {
      if(!sharedStorage || connection || !event.isTrusted || event.data.nonce!==frameNonce || event.ports.length!==1)return
      connection=joinPublishedStorage(doc,sharedStorage.owner,sharedStorage.projectId,event.ports[0]!)
      return
    }
    if (event.data?.channel==='odyssey:app-storage') {
      const {nonce,revision,delta}=event.data
      if (bundle || !storage || nonce!==frameNonce || !Number.isSafeInteger(revision) || revision!==storageRevision+1) return
      let change:AppFactoryStorageChange
      if (delta?.op==='clear') change={op:'clear'}
      else if ((delta?.op==='set'||delta?.op==='remove') && typeof delta.key==='string' && delta.key.length<=256) {
        if (delta.op==='remove')change={op:'remove',key:delta.key}
        else if (typeof delta.value==='string' && delta.value.length<=262144)change={op:'set',key:delta.key,value:delta.value}
        else return
      } else return
      const peer=connection
      // The iframe checks its synchronous mirror. For shared views the main
      // process applies the aggregate quota to the latest committed data,
      // including other writers, inside the same operation as the save.
      if(!peer) {
        try {storageState=applyAppFactoryStorageChange(storageState,change)} catch {return}
      }
      storageRevision=revision
      const saved=storage.apply(change)
      if(peer)void Promise.resolve(saved).then(()=>peer.saved(revision,change),()=>peer.saved(revision))
      return
    }
    if (event.data?.channel !== 'odyssey:app-preview-result') return
    const {id, error, observation} = event.data
    const request = pending.get(id)
    if (!request) return
    if (typeof error === 'string') request.reject(Error(error.slice(0, 400)))
    else if (observation && typeof observation.text === 'string' && Array.isArray(observation.controls)) {
      const diagnostics:FactoryPreviewDiagnostic[]=Array.isArray(observation.diagnostics)?observation.diagnostics.slice(0,8).flatMap((item:FactoryPreviewDiagnostic|null)=>
        item && ['policy','script','promise','resource'].includes(item.kind) && typeof item.message==='string'
          ? [{kind:item.kind,message:item.message.slice(0,240)}] : []):[]
      const {viewport}=observation
      request.resolve({text:observation.text.slice(0,6000),...(diagnostics.length?{diagnostics}:{}),
        ...(viewport && Number.isSafeInteger(viewport.width) && viewport.width>=0 && Number.isSafeInteger(viewport.height) && viewport.height>=0 &&
          typeof viewport.fullscreenEnabled==='boolean' && typeof viewport.fullscreen==='boolean'
          ? {viewport:{width:viewport.width,height:viewport.height,fullscreenEnabled:viewport.fullscreenEnabled,fullscreen:viewport.fullscreen}} : {}),
        controls:observation.controls.slice(0,100).flatMap((el: Record<string, unknown>) =>
        el && typeof el.ref === 'string' && /^c\d{1,9}$/.test(el.ref) && typeof el.label === 'string' && typeof el.kind === 'string'
          ? [{ref:el.ref,label:el.label.slice(0,140),kind:el.kind.slice(0,40),...(typeof el.value === 'string'?{value:el.value.slice(0,400)}:{}),
            ...(typeof el.checked==='boolean'?{checked:el.checked}:{}),
            ...(request.includeControlPoints && validControlPoint(el.point) ? {point:{x:el.point.x,y:el.point.y}} : {}),
            ...(Array.isArray(el.options)?{options:el.options.slice(0,40).flatMap(o=>o && typeof o.value==='string' && typeof o.label==='string'?[{value:o.value.slice(0,120),label:o.label.slice(0,120)}]:[])}:{})}] : [])})
    } else request.reject(Error('应用返回的界面数据无效。'))
  }
  win.addEventListener('message', receive)
  const status = container.querySelector<HTMLElement>(':scope > [data-factory-opening]') ?? appFactoryOpening(doc)
  let settleDisplay: () => void
  const displayReady = new Promise<void>(resolve => { settleDisplay = resolve })
  frame.addEventListener('load', () => { status.remove(); settleDisplay() }, { once: true })
  if(!bundle)container.replaceChildren(frame,status)
  else {
    container.replaceChildren(status)
    const openBundle=async()=>{
      if(!bundleHost)throw Error('此客户端无法打开本地应用部署。')
      const address=await bundleHost.open({owner:bundleHost.owner,projectId:bundleHost.projectId,scope:bundleHost.scope,ref:bundle,nonce:frameNonce,theme})
      if(disposed)return
      const url=new URL(address.url)
      if(url.protocol!==FACTORY_BUNDLE_SCHEME+':' || !/^app-[a-f0-9]{48}$/.test(url.hostname) || url.port || url.username || url.password ||
          address.origin!==url.protocol+'//'+url.host)throw Error('本地应用地址无效。')
      expectedOrigin=address.origin
      frame.src=address.url
      container.insertBefore(frame,status)
    }
    void openBundle().catch(error=>{
      if(disposed)return
      openingError=error instanceof Error?error:Error('本地应用部署无法打开。')
      status.removeAttribute('aria-busy')
      status.removeAttribute('aria-label')
      delete status.dataset.factoryOpening
      status.setAttribute('role','alert')
      status.textContent=openingError.message
      settleDisplay()
      for(const job of pending.values())job.reject(openingError)
    })
  }
  function validControlPoint(value: unknown): value is { x: number; y: number } {
    if (!value || typeof value !== 'object') return false
    const { x, y } = value as { x: number; y: number }
    return Number.isFinite(x) && x >= 0 && x <= 1 && Number.isFinite(y) && y >= 0 && y <= 1
  }
  async function invoke(action?: AppFactoryAction, options: {includeControlPoints?: boolean; demoAnalysis?: boolean} = {}) {
    const id = win.crypto.randomUUID()
    if (disposed) throw Error('应用预览已关闭。')
    if(openingError)throw openingError
    return new Promise<AppFactoryObservation>((resolve,reject) => {
      const timeout = win.setTimeout(() => {pending.delete(id); reject(Error('应用预览未响应。'))}, bundle?15000:3500)
      function finish() {win.clearTimeout(timeout); pending.delete(id)}
      pending.set(id,{resolve:value=>{finish();resolve(value)},reject:err=>{finish();reject(err)},includeControlPoints:options.includeControlPoints === true})
      const send = () => {if (pending.has(id)) frame.contentWindow?.postMessage({channel:'odyssey:app-preview',id,action,...options}, targetOrigin())}
      if (loaded) send()
      else void loadedPromise.then(send)
    })
  }
  return {displayReady,get marks(){return marks??=createPreviewMarkInspector(frame,frameNonce,targetOrigin,loadedPromise)},observe:(includeControlPoints = false) => invoke(undefined, {includeControlPoints}), control:(action:AppFactoryAction, demoAnalysis = false) => invoke(action, {demoAnalysis}), dispose(){
    disposed = true
    settleDisplay()
    aiAbort?.abort()
    troy?.dispose()
    unmountCompareDrop?.()
    connection?.dispose()
    marks?.dispose()
    themes.disconnect()
    frame.removeEventListener('load', sendTheme)
    frame.removeEventListener('load', ready)
    win.removeEventListener('message', receive)
    for (const job of pending.values()) job.reject(Error('应用预览已关闭。'))
    frame.remove()
    status?.remove()
  }}
}
