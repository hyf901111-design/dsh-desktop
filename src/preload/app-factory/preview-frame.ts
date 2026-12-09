import type { FactoryAiResult } from '../../shared/app-factory-ai'
import type {createPreviewLibraries} from './preview-library'
import type {installPreviewMarkInspection} from './preview-mark-frame'

export type FactoryTheme = 'light' | 'dark'

export type FactoryPreviewDiagnostic = {kind:'policy'|'script'|'promise'|'resource';message:string}
// Runs before authored scripts in the opaque document, including after the app reloads itself.
export function installPreviewTheme(initial: FactoryTheme) {
  const root = document.documentElement
  const marker = 'odyssey-app-theme:'
  let theme: FactoryTheme = window.name === marker + 'dark' ? 'dark' : window.name === marker + 'light' ? 'light' : initial
  let followsDarkClass = false
  function usesDarkAncestor(rules: CSSRuleList): boolean {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && /(?:^|[,(]\s*)(?:(?:html|:root)\.dark(?![\w-])|\.dark(?=[\s>]))/i.test(rule.selectorText)) return true
      if (rule instanceof CSSGroupingRule && usesDarkAncestor(rule.cssRules)) return true
    }
    return false
  }
  function apply() {
    if (root.dataset.odysseyTheme !== theme) root.dataset.odysseyTheme = theme
    if (root.dataset.theme !== theme) root.dataset.theme = theme
    if (root.hasAttribute('data-bs-theme') && root.dataset.bsTheme !== theme) root.dataset.bsTheme = theme
    if (followsDarkClass) root.classList.toggle('dark', theme === 'dark')
    // srcdoc itself is immutable during a theme change. The browsing context name survives reloads.
    if (!window.name || window.name === marker + 'light' || window.name === marker + 'dark') window.name = marker + theme
  }
  const changed = () => document.dispatchEvent(new CustomEvent('odyssey:themechange', {bubbles:true, detail:{theme}}))
  apply()
  // Old dashboards initialize data-theme from their own defaults while parsing.
  // Once startup finishes, their manual controls can continue to manage their own styles.
  const startup = new MutationObserver(() => { startup.disconnect(); apply() })
  startup.observe(root, {attributes:true, attributeFilter:['data-theme', 'data-bs-theme', 'data-odyssey-theme']})
  window.addEventListener('load', () => {
    setTimeout(() => { startup.disconnect(); apply() }, 0)
  }, {once:true})
  document.addEventListener('DOMContentLoaded', () => {
    followsDarkClass = [...document.styleSheets].some(sheet => {
      if ((sheet.ownerNode as Element | null)?.hasAttribute('data-odyssey-native-ui')) return false
      try { return usesDarkAncestor(sheet.cssRules) } catch { return false }
    })
    apply()
    changed()
  }, {once:true})
  window.addEventListener('message', event => {
    const next = event.data?.theme
    if (event.source !== parent || !event.isTrusted || event.data?.channel !== 'odyssey:app-theme' ||
        (next !== 'light' && next !== 'dark')) return
    const notify = theme !== next
    theme = next
    apply()
    if (notify) changed()
  })
}

// This function is serialized into the opaque frame. Only the parent can request
// an observation or activate an existing control. The frame has no host API.
export function installPreviewControls(nonce: string, installMarks?:typeof installPreviewMarkInspection, libraries?:typeof createPreviewLibraries, aiEnabled = false) {
  // Pointer events stay inside the sandbox. Some canvas controls also keep the
  // parent focused. Remove the bootstrap before app markup can read its nonce.
  document.currentScript?.remove()
  const post = parent.postMessage.bind(parent)
  const read=(id:string,modelOnly:boolean):Promise<{bytes:ArrayBuffer;mimeType:string;name?:string}>=>new Promise((resolve,reject)=>{
    const valid=modelOnly?/^glb-[a-f0-9]{64}$/:/^(?:asset|glb)-[a-f0-9]{64}$/
    if(typeof id!=='string'||!valid.test(id)){reject(Error('无效的项目素材。'));return}
    const {port1,port2}=new MessageChannel()
    const timeout=setTimeout(()=>{port1.close();reject(Error('项目素材读取超时。'))},30000)
    port1.onmessage=event=>{
      clearTimeout(timeout)
      port1.close()
      if(event.data?.bytes instanceof ArrayBuffer)resolve(event.data)
      else reject(Error(typeof event.data?.error==='string'?event.data.error:'项目素材无法读取。'))
    }
    post({channel:'odyssey:app-asset-read',nonce,id},'*',[port2])
  })
  const readModel=async(id:string)=>(await read(id,true)).bytes
  const readAsset=async(id:string)=>{
    const {bytes,mimeType,name}=await read(id,false)
    return name ? new File([bytes],name,{type:mimeType}) : new Blob([bytes],{type:mimeType})
  }
  let aiGestureUntil = 0
  let demoAnalysisClick = false
  if (aiEnabled) {
    const activateAi = (event: Event) => {
      if (event.isTrusted && navigator.userActivation.isActive) aiGestureUntil = performance.now() + 4_000
    }
    window.addEventListener('click', activateAi, true)
    window.addEventListener('submit', activateAi, true)
    window.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') activateAi(event)
    }, true)
  }
  const complete = (prompt: string): Promise<FactoryAiResult> => new Promise((resolve, reject) => {
    if (!nonce) { reject(Error('应用正在启动，请稍后重试。')); return }
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 12000) {
      reject(Error('AI 调用需要 1 至 12000 字的文本。'))
      return
    }
    const demoAnalysis = demoAnalysisClick
    demoAnalysisClick = false
    if (!demoAnalysis) {
      if (performance.now() >= aiGestureUntil) {
        reject(Error('请在应用中操作后再试。'))
        return
      }
      aiGestureUntil = 0
    }
    const { port1, port2 } = new MessageChannel()
    const timeout = setTimeout(() => {
      port1.close()
      reject(Error('等待 AI 响应超时。'))
    }, 320_000)
    port1.onmessage = ({ data }) => {
      clearTimeout(timeout)
      port1.close()
      if (typeof data?.result?.text === 'string') resolve(data.result)
      else reject(Error(typeof data?.error === 'string' ? data.error : '应用 AI 调用失败。'))
    }
    post({ channel: 'odyssey:app-ai-complete', nonce, prompt, demoAnalysis }, '*', [port2])
  })
  Object.defineProperty(window, 'odysseyApp', { value: Object.freeze({
    assets: Object.freeze({ readAsset, readModel }),
    ...(libraries && { libraries: libraries(post, () => nonce) }),
    ...(aiEnabled && { ai: Object.freeze({ complete }) })
  }) })
  if(!nonce) {
    // A bundle may fetch its own HTML. Bind the private pointer channel in memory,
    // before authored listeners run, without embedding its token in a readable resource.
    window.addEventListener('message',event=>{
      if(!event.isTrusted || event.source!==parent || event.data?.channel!=='odyssey:app-preview-bind')return
      event.stopImmediatePropagation()
      if(typeof event.data.nonce==='string')nonce=event.data.nonce
    },true)
    document.addEventListener('DOMContentLoaded', () => {
      // A cross-process iframe can finish parsing before its first layout.
      // Wait for that frame so the first observation includes visible controls.
      let notified=false
      const ready = () => {
        if(notified)return
        notified=true
        post({channel:'odyssey:app-preview-ready'},'*')
      }
      requestAnimationFrame(ready)
      setTimeout(ready,180)
    }, {once:true})
  }
  window.addEventListener('pointerdown', event => {
    if (event.isTrusted && nonce) post({channel:'odyssey:app-preview-pointer',nonce},'*')
  }, {capture:true, passive:true})
  window.addEventListener('pageshow',event=>{
    if(event.persisted && nonce)post({channel:'odyssey:app-preview-resume',nonce},'*')
  })
  let releaseMarkPort:(()=>void)|undefined
  window.addEventListener('message',event=>{
    const port=event.ports[0]
    if(!installMarks || !nonce || !port || !event.isTrusted || event.source!==parent || event.data?.channel!=='odyssey:app-preview-marks-bind')return
    // The transferred port belongs only to this document. Navigation cannot transfer any outstanding target data to the next page.
    event.stopImmediatePropagation()
    releaseMarkPort?.()
    const inspect=installMarks(reason=>port.postMessage({reason}))
    port.onmessage=({data})=>{
      try {
        const result=inspect(data.command)
        if(typeof data.id==='string')port.postMessage({id:data.id,result})
      } catch {
        if(typeof data.id==='string')port.postMessage({id:data.id,error:true})
      }
    }
    const leaving=()=>port.postMessage({leaving:true})
    window.addEventListener('pagehide',leaving,{once:true})
    const release=()=>{window.removeEventListener('pagehide',leaving);inspect({op:'watch',enabled:false});port.close()}
    releaseMarkPort=release
    port.addEventListener('close',release,{once:true})
    port.postMessage({bound:nonce})
  },true)
  const refs = new WeakMap<Element, string>()
  let serial = 0
  const diagnostics:FactoryPreviewDiagnostic[]=[]
  function resourceLabel(value:string) {
    if(!value || /^(inline|eval|wasm-eval)$/u.test(value))return value
    try{
      const url=new URL(value,location.href)
      if(!['http:','https:'].includes(url.protocol))return url.protocol
      return url.origin+url.pathname
    }catch{return ''}
  }
  function report(kind:FactoryPreviewDiagnostic['kind'],detail:string) {
    const message=detail.slice(0,2048).replace(/(?:https?:\/\/|blob:|data:)[^\s<>"']+/giu,resourceLabel).replace(/\s+/gu,' ').trim().slice(0,240)
    if(!message || diagnostics.some(issue=>issue.kind===kind && issue.message===message))return
    if(diagnostics.length===8)diagnostics.shift()
    diagnostics.push({kind,message})
  }
  window.addEventListener('securitypolicyviolation',event=>{
    if(event.isTrusted && event.disposition==='enforce')report('policy',event.effectiveDirective+' · '+resourceLabel(event.blockedURI))
  })
  window.addEventListener('error',(event:Event)=>{
    if(!event.isTrusted)return
    if(event instanceof ErrorEvent){report('script',event.message);return}
    const el=event.target
    if(el instanceof HTMLScriptElement || el instanceof HTMLImageElement || el instanceof HTMLMediaElement || el instanceof HTMLLinkElement){
      const url=el instanceof HTMLLinkElement?el.href:el.src
      report('resource',el.localName+' · '+resourceLabel(url))
    }
  },true)
  window.addEventListener('unhandledrejection',event=>{
    if(!event.isTrusted)return
    const reason=event.reason
    report('promise',reason instanceof Error?reason.message:typeof reason==='string'?reason:'未处理的异步错误')
  })
  const visible = () => [...document.querySelectorAll<HTMLElement>('button, input, textarea, select, [role=button], [contenteditable=true], a[href]')]
    .filter(el => el.getClientRects().length && !el.matches(':disabled, [aria-disabled=true], input[type=hidden], input[type=password], input[type=file]') && el.checkVisibility({checkVisibilityCSS:true})).slice(0, 100)
  function ref(el: HTMLElement) {
    let id = refs.get(el)
    if (!id) refs.set(el, id = 'c' + (++serial))
    return id
  }
  function controlPoint(el: HTMLElement) {
    const rect = el.getBoundingClientRect()
    const left = Math.max(0, rect.left), right = Math.min(window.innerWidth, rect.right)
    const top = Math.max(0, rect.top), bottom = Math.min(window.innerHeight, rect.bottom)
    if (right <= left || bottom <= top) return
    return { x: (left + right) / (2 * window.innerWidth), y: (top + bottom) / (2 * window.innerHeight) }
  }
  function observe(includeControlPoints: boolean) {
    return { text: (document.body?.innerText || '').slice(0, 6000),
      viewport:{width:window.innerWidth,height:window.innerHeight,fullscreenEnabled:document.fullscreenEnabled===true,fullscreen:document.fullscreenElement!=null},
      controls: visible().map(el => ({
      ref: ref(el), kind: el.getAttribute('type') || el.localName,
      label: (el.getAttribute('aria-label') || ('labels' in el && (el as HTMLInputElement).labels?.[0]?.textContent) || el.innerText || el.getAttribute('placeholder') || el.title || '').trim().slice(0, 140),
      ...(includeControlPoints && { point: controlPoint(el) }),
      ...('value' in el ? {value:String(el.value).slice(0, 400)} : {}),
      ...(el instanceof HTMLInputElement && ['radio','checkbox'].includes(el.type) ? {checked:el.checked} : {}),
      ...(el instanceof HTMLSelectElement ? {options:[...el.options].filter(o=>!o.disabled).slice(0,40).map(o=>({value:o.value.slice(0,120),label:o.label.slice(0,120)}))} : {})
    })),...(diagnostics.length?{diagnostics}: {}) }
  }
  window.addEventListener('message', event => {
    const data = event.data
    if (event.source !== parent || data?.channel !== 'odyssey:app-preview' || typeof data.id !== 'string') return
    const reply = (result: unknown) => parent.postMessage({channel:'odyssey:app-preview-result', id:data.id, ...result as object}, '*')
    try {
      if (data.action) {
        const {kind, ref: target, value} = data.action
        const el = visible().find(item => ref(item) === target)
        if (!el) throw Error('界面已变化，请重新查看控件。')
        if (kind === 'click') {
          demoAnalysisClick = event.isTrusted && data.demoAnalysis === true
          try { el.click() }
          finally { demoAnalysisClick = false }
        } else if (typeof value === 'string' && value.length <= 4000 && (
          kind === 'select' && el instanceof HTMLSelectElement && [...el.options].some(o => o.value === value) ||
          kind === 'input' && (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement && !['checkbox','radio','submit','button','reset','image','color','range'].includes(el.type))
        )) {
          const input = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
          if (input.matches('[readonly]')) throw Error('此字段只读。')
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), 'value')!.set!.call(input, value)
          input.dispatchEvent(new Event('input', { bubbles: true }))
          input.dispatchEvent(new Event('change', { bubbles: true }))
        } else if (kind === 'input' && el.isContentEditable && typeof value === 'string' && value.length <= 4000) {
          el.textContent = value
          el.dispatchEvent(new InputEvent('input', {bubbles:true, inputType:'insertText', data:value}))
        } else throw Error('此控件不支持该操作。')
      }
      queueMicrotask(() => reply({observation: observe(data.includeControlPoints === true)}))
    } catch (e) { reply({error: e instanceof Error ? e.message : '操作失败。'}) }
  })
}
