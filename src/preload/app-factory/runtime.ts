import { installAppFactoryStorage } from './storage'
import { installFactoryLegacyColors } from './legacy-theme'
import nativeUi from './native-ui.css?raw'
import { applyAppFactoryStorageChange, type AppFactoryStorage, type AppFactoryStorageChange } from '../../shared/app-factory-storage'
export { applyAppFactoryStorageChange, type AppFactoryStorage, type AppFactoryStorageChange } from '../../shared/app-factory-storage'

export type AppFactoryAction = { kind: 'click' | 'input' | 'select'; ref: string; value?: string }
export type AppFactoryObservation = { text: string; controls: { ref: string; label: string; kind: string; value?: string; checked?: boolean; options?: {value:string; label:string}[] }[] }

type FactoryTheme = 'light' | 'dark'

function clientTheme(doc: Document): FactoryTheme {
  const root = doc.documentElement
  const explicit = root.dataset.odysseyTheme
  if (explicit === 'dark' || explicit === 'light') return explicit
  return doc.body.hasAttribute('data-ds-dark-theme') || root.dataset.theme === 'dark' || root.classList.contains('dark') ? 'dark' : 'light'
}

// Runs before authored scripts in the opaque document, including after the app reloads itself.
function installPreviewTheme(initial: FactoryTheme) {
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
function installPreviewControls(nonce: string) {
  // Pointer events stay inside the sandbox. Some canvas controls also keep the
  // parent focused. Remove the bootstrap before app markup can read its nonce.
  document.currentScript?.remove()
  const reportPointer = parent.postMessage.bind(parent, {channel:'odyssey:app-preview-pointer', nonce}, {targetOrigin:'*'})
  window.addEventListener('pointerdown', event => {
    if (event.isTrusted) reportPointer()
  }, {capture:true, passive:true})
  const refs = new WeakMap<Element, string>()
  let serial = 0
  const visible = () => [...document.querySelectorAll<HTMLElement>('button, input, textarea, select, [role=button], [contenteditable=true], a[href]')]
    .filter(el => el.getClientRects().length && !el.matches(':disabled, [aria-disabled=true], input[type=hidden], input[type=password], input[type=file]') && el.checkVisibility({checkVisibilityCSS:true})).slice(0, 100)
  function ref(el: HTMLElement) {
    let id = refs.get(el)
    if (!id) refs.set(el, id = 'c' + (++serial))
    return id
  }
  function observe() {
    return { text: (document.body?.innerText || '').slice(0, 6000), controls: visible().map(el => ({
      ref: ref(el), kind: el.getAttribute('type') || el.localName,
      label: (el.getAttribute('aria-label') || ('labels' in el && (el as HTMLInputElement).labels?.[0]?.textContent) || el.innerText || el.getAttribute('placeholder') || el.title || '').trim().slice(0, 140),
      ...('value' in el ? {value:String(el.value).slice(0, 400)} : {}),
      ...(el instanceof HTMLInputElement && ['radio','checkbox'].includes(el.type) ? {checked:el.checked} : {}),
      ...(el instanceof HTMLSelectElement ? {options:[...el.options].filter(o=>!o.disabled).slice(0,40).map(o=>({value:o.value.slice(0,120),label:o.label.slice(0,120)}))} : {})
    })) }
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
        if (kind === 'click') el.click()
        else if (typeof value === 'string' && value.length <= 4000 && (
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
      queueMicrotask(() => reply({observation: observe()}))
    } catch (e) { reply({error: e instanceof Error ? e.message : '操作失败。'}) }
  })
}

export function mountAppFactoryPreview(container: HTMLElement, html: string, storage?:AppFactoryStorage) {
  const doc = container.ownerDocument, win = doc.defaultView!
  const frame = doc.createElement('iframe')
  frame.title = '应用预览'
  // Chromium suppresses local submit handlers unless forms are enabled.
  // form-action 'none' still blocks navigation and all network submissions.
  frame.setAttribute('sandbox', 'allow-scripts allow-forms')
  frame.referrerPolicy = 'no-referrer'
  frame.style.cssText = 'display:block;border:0;width:100%;height:100%;background-color:light-dark(#fff,#1e1e1e)'
  let theme = clientTheme(doc)
  frame.style.colorScheme = theme
  const policy = "default-src 'none'; script-src 'unsafe-inline' data:; style-src 'unsafe-inline' data:; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-src 'none'; object-src 'none'; worker-src 'none'"
  const frameNonce=win.crypto.randomUUID()
  let storageState:Record<string,string>=Object.create(null), storageRevision=0
  for(const [key,value] of Object.entries(storage?.initial??{}))
    storageState=applyAppFactoryStorageChange(storageState,{op:'set',key,value})
  // Treat stored values as data even when they contain HTML/script delimiters.
  const serialized=JSON.stringify(Object.entries(storageState)).replace(/</g,'\\u003c').replace(/>/g,'\\u003e')
  const storageBootstrap='('+installAppFactoryStorage.toString()+')('+serialized+','+JSON.stringify(frameNonce)+','+applyAppFactoryStorageChange.toString()+');'
  // Keep policy, native styles and sandbox listeners ahead of all app-authored markup.
  const bootstrap = [
    storageBootstrap,
    '(' + installPreviewControls.toString() + ')(' + JSON.stringify(frameNonce) + ')',
    '(' + installFactoryLegacyColors.toString() + ')()',
    '(' + installPreviewTheme.toString() + ')(' + JSON.stringify(theme) + ')'
  ].join(';').replace(/<\/script/gi, '<\\/script')
  const bootstrapTheme = /data-bs-theme/i.test(html) ? ' data-bs-theme="' + theme + '"' : ''
  frame.srcdoc = '<!doctype html><html data-odyssey-theme="' + theme + '" data-theme="' + theme + '"' + bootstrapTheme +
    '><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' + policy + '">' +
    '<style data-odyssey-native-ui>' + nativeUi.replace(/<\/style/gi, '<\\/style') + '</style><script>' + bootstrap + '<\/script>' + html
  const pending = new Map<string, {resolve:(value:AppFactoryObservation)=>void; reject:(err:Error)=>void}>()
  let loaded = false, disposed = false
  const sendTheme = () => frame.contentWindow?.postMessage({channel:'odyssey:app-theme', theme}, '*')
  const themes = new win.MutationObserver(() => {
    const next = clientTheme(doc)
    if (theme === next) return
    theme = next
    frame.style.colorScheme = theme
    sendTheme()
  })
  themes.observe(doc.documentElement, {attributes:true, attributeFilter:['data-odyssey-theme', 'data-theme', 'class']})
  themes.observe(doc.body, {attributes:true, attributeFilter:['data-ds-dark-theme']})
  frame.addEventListener('load', sendTheme)
  const loadedPromise = new Promise<void>(resolve => frame.addEventListener('load', () => {loaded = true; resolve()}, {once:true}))
  function receive(event: MessageEvent) {
    if (disposed || event.source !== frame.contentWindow || event.origin !== 'null') return
    if (event.data?.channel === 'odyssey:app-preview-pointer') {
      if (event.data.nonce === frameNonce && frame.isConnected) {
        doc.dispatchEvent(new win.Event('sherlock:workspace-pointerdown'))
      }
      return
    }
    if (event.data?.channel==='odyssey:app-storage') {
      const {nonce,revision,delta}=event.data
      if (!storage || nonce!==frameNonce || !Number.isSafeInteger(revision) || revision!==storageRevision+1) return
      let change:AppFactoryStorageChange
      if (delta?.op==='clear') change={op:'clear'}
      else if ((delta?.op==='set'||delta?.op==='remove') && typeof delta.key==='string' && delta.key.length<=256) {
        if (delta.op==='remove')change={op:'remove',key:delta.key}
        else if (typeof delta.value==='string' && delta.value.length<=262144)change={op:'set',key:delta.key,value:delta.value}
        else return
      } else return
      try {storageState=applyAppFactoryStorageChange(storageState,change)} catch {return}
      storageRevision=revision
      storage.apply(change)
      return
    }
    if (event.data?.channel !== 'odyssey:app-preview-result') return
    const {id, error, observation} = event.data
    const request = pending.get(id)
    if (!request) return
    if (typeof error === 'string') request.reject(Error(error.slice(0, 400)))
    else if (observation && typeof observation.text === 'string' && Array.isArray(observation.controls)) {
      request.resolve({text:observation.text.slice(0,6000), controls:observation.controls.slice(0,100).flatMap((el: Record<string, unknown>) =>
        el && typeof el.ref === 'string' && /^c\d{1,9}$/.test(el.ref) && typeof el.label === 'string' && typeof el.kind === 'string'
          ? [{ref:el.ref,label:el.label.slice(0,140),kind:el.kind.slice(0,40),...(typeof el.value === 'string'?{value:el.value.slice(0,400)}:{}),
            ...(typeof el.checked==='boolean'?{checked:el.checked}:{}),
            ...(Array.isArray(el.options)?{options:el.options.slice(0,40).flatMap(o=>o && typeof o.value==='string' && typeof o.label==='string'?[{value:o.value.slice(0,120),label:o.label.slice(0,120)}]:[])}:{})}] : [])})
    } else request.reject(Error('应用返回的界面数据无效。'))
  }
  win.addEventListener('message', receive)
  container.replaceChildren(frame)
  async function invoke(action?: AppFactoryAction) {
    const id = win.crypto.randomUUID()
    if (disposed) throw Error('应用预览已关闭。')
    return new Promise<AppFactoryObservation>((resolve,reject) => {
      const timeout = win.setTimeout(() => {pending.delete(id); reject(Error('应用预览未响应。'))}, 3500)
      function finish() {win.clearTimeout(timeout); pending.delete(id)}
      pending.set(id,{resolve:value=>{finish();resolve(value)},reject:err=>{finish();reject(err)}})
      const send = () => {if (pending.has(id)) frame.contentWindow?.postMessage({channel:'odyssey:app-preview',id,action}, '*')}
      if (loaded) send()
      else void loadedPromise.then(send)
    })
  }
  return {observe:() => invoke(), control:(action:AppFactoryAction) => invoke(action), dispose(){
    disposed = true
    themes.disconnect()
    frame.removeEventListener('load', sendTheme)
    win.removeEventListener('message', receive)
    for (const job of pending.values()) job.reject(Error('应用预览已关闭。'))
    frame.remove()
  }}
}
