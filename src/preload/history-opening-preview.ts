import { presentationOpeningParts, spreadsheetOpeningParts } from './office-opening-markup'

type App = 'research' | 'notes' | 'spreadsheet' | 'presentation' | 'image' | 'app-factory'
type Mode = App | 'pending' | 'chat'

const labels: Record<Mode, [string, string]> = {
  pending: ['正在打开会话', 'Opening session'], chat: ['正在打开对话', 'Opening conversation'],
  research: ['正在打开看板', 'Opening board'], notes: ['正在打开笔记', 'Opening note'],
  spreadsheet: ['正在打开表格', 'Opening spreadsheet'], presentation: ['正在打开演示', 'Opening presentation'],
  image: ['正在打开画布', 'Opening canvas'], 'app-factory': ['正在打开应用', 'Opening app']
}

// Only structural placeholders belong here. Do not hydrate a document to render its loading state.
function markup(mode: Mode) {
  switch (mode) {
    case 'image':
      return '<div class="if-toolbar if-opening-toolbar"><i></i></div><div class="if-stage"><div class="if-canvas-opening"><div class="if-stage-scroll if-opening-scroll"><div class="if-opening-artboard"></div></div><div class="if-canvas-status"><i></i><i></i></div></div></div>'
    case 'notes':
      return '<div class="en-body en-note-opening"><i class="en-opening-outline"></i><div class="en-main"><div class="en-document-scroll"><div class="en-document en-opening-page"><div class="en-opening-title"><i></i></div><div class="en-opening-lines"></div></div></div></div></div>'
    case 'spreadsheet':
      return '<div class="ew-sheet"><div class="ew-sheet-opening">' + spreadsheetOpeningParts + '</div></div>'
    case 'presentation':
      return '<div class="presentation-opening">' + presentationOpeningParts + '</div>'
    case 'research':
      return '<div class="srb-opening-canvas history-research-preview"><div><i></i><i></i><i></i></div></div>'
    case 'app-factory':
      return '<div class="history-app-preview"><div><i></i><i></i><i></i></div><section><div><i></i><i></i><i></i></div></section></div>'
    default: return ''
  }
}

export function historyOpeningPreview(doc: Document, current: () => string | undefined) {
  const win = doc.defaultView!
  let stop: (() => void) | undefined
  let onSelection: (() => void) | undefined
  let onSettled: ((id: string, mode: Mode) => void) | undefined
  const cancel = () => stop?.()
  const changed = () => onSelection?.()
  const settled = (e: Event) => {
    const value = (e as CustomEvent).detail
    if (value && Object.hasOwn(labels, value.mode)) onSettled?.(value.sessionId, value.mode)
  }
  const interrupt = (e: Event) => {
    if ((e as CustomEvent).detail?.history) return
    cancel()
  }
  const navigation = ['sherlock:sidebar-home-opened', 'sherlock:sidebar-document-will-open',
    'sherlock:knowledge-identity-changed', 'sherlock:knowledge-account-changed', 'sherlock:image-factory-reset']
  const otherSurface = (event: Event) => {
    const active = (event as CustomEvent).detail
    if (active?.active && !['notes', 'image-factory', 'app-factory'].includes(active.surface)) cancel()
  }
  doc.addEventListener('sherlock:workspace-surface-change', otherSurface)
  for (const name of navigation) doc.addEventListener(name, interrupt)
  doc.addEventListener('sherlock:history-opening-settled', settled)

  function begin(id: string, known?: App) {
    cancel()
    const center = doc.querySelector<HTMLElement>('.pI_x6G_centerCol')
    if (!center || doc.hidden || !win.MutationObserver) return cancel
    let mode: Mode = known ?? 'pending', committed = current() === id
    const prior = current()
    const cover = doc.createElement('div')
    cover.className = 'srb-opening-preview history-opening-preview'
    cover.dataset.sessionOpeningId = id
    cover.setAttribute('role', 'status')
    cover.setAttribute('aria-busy', 'true')
    cover.innerHTML = '<div class="srb-opening-heading" aria-hidden="true"></div><div class="history-opening-body" aria-hidden="true"></div>'
    const body = cover.lastElementChild as HTMLElement
    // Store one paint opportunity per external workspace. A cached editor can start
    // restoring immediately when its placeholder has already reached the screen.
    let paint: Promise<void> | undefined, finishPaint: (() => void) | undefined
    function trackPaint() {
      finishPaint?.()
      paint = undefined
      if (doc.hidden || typeof win.requestAnimationFrame !== 'function') return
      paint = new Promise<void>(done => {
        let frame = win.requestAnimationFrame(() => { frame = win.requestAnimationFrame(settle) })
        // A minimized or occluded Electron window may stop producing animation frames.
        const timer = win.setTimeout(settle, 100)
        function settle() {
          win.cancelAnimationFrame(frame)
          win.clearTimeout(timer)
          doc.removeEventListener('visibilitychange', settle)
          finishPaint = undefined
          done()
        }
        finishPaint = settle
        doc.addEventListener('visibilitychange', settle)
      })
    }
    const selectMode = (next: Mode) => {
      if (stop !== finish || !Object.hasOwn(labels, next)) return
      mode = next
      if (cover.dataset.sessionOpeningMode !== next) {
        cover.dataset.sessionOpeningMode = next
        cover.setAttribute('aria-label', labels[next][doc.documentElement.dataset.odysseyLocale === 'en' ? 1 : 0])
        body.innerHTML = markup(next)
        if (next === 'image' || next === 'app-factory') trackPaint()
      }
      check()
    }
    const place = () => {
      const box = center.getBoundingClientRect()
      cover.style.setProperty('--history-opening-height', box.height+'px')
      Object.assign(cover.style, {left: box.left+'px', top: box.top+'px', width: box.width+'px', height: box.height+'px'})
    }
    const observer = new win.MutationObserver(check)
    const resize = win.ResizeObserver && new win.ResizeObserver(place)
    function finish() {
      finishPaint?.()
      observer.disconnect()
      resize?.disconnect()
      win.removeEventListener('resize', place)
      cover.remove()
      if (stop === finish) { stop = undefined; onSelection = undefined; onSettled = undefined }
    }
    function check() {
      if (stop !== finish) return
      if (!center!.isConnected) return finish()
      const selected = current()
      if (selected !== id) {
        if (committed || selected !== prior) finish()
        return
      }
      committed = true
      const escaped = win.CSS.escape(id)
      const root = center!.querySelector<HTMLElement>('.wSkVaW_root[data-ework-turn-session="'+escaped+'"]')
      if (root?.querySelector('[data-chat-flow] > .Md3f7G_openError')) return finish()
      const surface = doc.body.dataset.workspaceSurface
      let ready: Element | null = null
      switch (mode) {
        case 'research': if (!surface) ready = center!.querySelector('[data-research-preview-session="'+escaped+'"]'); break
        case 'spreadsheet': if (!surface) ready = center!.querySelector('[data-ework-spreadsheet-view="'+escaped+'"] .ew-sheet'); break
        case 'presentation': if (!surface) ready = center!.querySelector('[data-ework-presentation-view="'+escaped+'"] :is(.presentation-opening,iframe)'); break
        case 'notes': if (surface === 'notes') ready = doc.querySelector('[data-note-editor-session="'+escaped+'"][data-note-editor-active=true] .en-shell'); break
        case 'image': if (surface === 'image-factory') ready = doc.querySelector('.image-factory:not([hidden]) [data-image-canvas-session="'+escaped+'"]'); break
        case 'app-factory': if (surface === 'app-factory' && doc.body.dataset.appFactoryChatSession === id) ready = doc.body; break
        case 'chat': if (!surface && root) ready = root; break
      }
      if (ready) finish()
    }
    stop = finish
    onSelection = check
    onSettled = (target, result) => {
      if (target !== id) return
      // Lookup or restoration may decline a removed/inaccessible app. Return control
      // to the selected native session even when the prior surface is still mounted.
      if (result === 'chat' && current() === id) finish()
      else selectMode(result)
    }
    place()
    doc.body.append(cover)
    resize?.observe(center)
    win.addEventListener('resize', place)
    observer.observe(doc.body, {subtree:true, childList:true, attributes:true, attributeFilter:[
      'data-odyssey-page','data-ework-turn-session','data-phase','data-workspace-surface','data-app-factory-chat-session',
      'data-research-preview-session','data-note-editor-active','data-image-canvas-session','hidden'
    ]})
    selectMode(mode)
    if (!known) {
      let claimed = false
      doc.dispatchEvent(new win.CustomEvent('sherlock:resolve-history-opening-mode', {detail:{
        sessionId:id, preview:selectMode,
        beforeRestore(next: App) {
          if (stop !== finish) return
          selectMode(next)
          return paint
        },
        resolve(value: Mode | Promise<Mode>) {
          claimed = true
          if (typeof value === 'string') selectMode(value)
          else void value.then(selectMode, () => selectMode('chat'))
        }
      }}))
      if (!claimed) finish()
    }
    return finish
  }
  return { begin, cancel, changed, dispose() {
    cancel()
    for (const name of navigation) doc.removeEventListener(name, interrupt)
    doc.removeEventListener('sherlock:workspace-surface-change', otherSurface)
    doc.removeEventListener('sherlock:history-opening-settled', settled)
  }}
}
