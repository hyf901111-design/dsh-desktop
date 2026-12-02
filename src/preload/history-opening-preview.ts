import { factoryOpeningPreview, imageOpeningArtwork, imageOpeningStatus, imageOpeningTools, notesOpeningParagraphs, presentationOpeningParts, researchOpeningCards, spreadsheetOpeningParts } from './workspace-opening-markup'

type App = 'research' | 'notes' | 'spreadsheet' | 'presentation' | 'image' | 'app-factory'
type Mode = App | 'pending' | 'chat'

const labels: Record<Mode, [string, string]> = {
  pending: ['正在打开会话', 'Opening session'], chat: ['正在打开对话', 'Opening conversation'],
  research: ['正在打开看板', 'Opening board'], notes: ['正在打开笔记', 'Opening note'],
  spreadsheet: ['正在打开表格', 'Opening spreadsheet'], presentation: ['正在打开演示', 'Opening presentation'],
  image: ['正在打开画布', 'Opening canvas'], 'app-factory': ['正在打开应用', 'Opening app']
}

const blocks = (count: number) => '<i class="ew-skeleton-block"></i>'.repeat(count)
const heading = '<div class="srb-opening-heading" aria-hidden="true">' + blocks(2) + '</div>'
const chatTurn = (widths: number[], followup = false) =>
  '<div class="ew-history-placeholder-turn' + (followup ? ' ew-history-placeholder-followup' : '') + '">' +
  '<i class="ew-history-placeholder-user"></i><div class="ew-history-placeholder-reply">' +
  widths.map(width => '<i style="width:' + width + '%"></i>').join('') + '</div></div>'

// The first frame always has a body, even while the destination is still being resolved.
function markup(mode: Mode) {
  switch (mode) {
    case 'image':
      return '<div class="if-toolbar if-opening-toolbar">' + imageOpeningTools + '</div>' +
        '<div class="if-stage"><div class="if-canvas-opening"><div class="if-stage-scroll if-opening-scroll">' +
        '<div class="if-opening-artboard">' + imageOpeningArtwork + '</div></div><div class="if-canvas-status">' +
        imageOpeningStatus + '</div></div></div>'
    case 'notes':
      return '<div class="en-body en-note-opening"><i class="en-opening-outline ew-skeleton-block"></i>' +
        '<div class="en-main"><div class="en-document-scroll"><div class="en-document en-opening-page">' +
        '<div class="en-opening-title">' + blocks(1) + '</div>' + notesOpeningParagraphs + '</div></div></div></div>'
    case 'spreadsheet':
      return '<div class="ew-sheet"><div class="ew-sheet-opening">' + spreadsheetOpeningParts + '</div></div>'
    case 'presentation':
      return '<div class="presentation-opening">' + presentationOpeningParts + '</div>'
    case 'research':
      return '<div class="srb-opening-canvas">' + researchOpeningCards + '</div>'
    case 'app-factory':
      return '<div class="history-app-preview">' + factoryOpeningPreview + '</div>'
    case 'pending':
      return '<div class="history-pending-preview"><div>' + blocks(3) + '</div></div>'
    case 'chat':
      return '<div class="history-conversation-preview"><div class="ew-history-placeholder">' +
        chatTurn([38,100,86,64,80,52]) + chatTurn([33,88,74,48], true) + '</div></div>'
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
  const manualMode = (event: Event) => {
    const target = event.target as Element
    if (target?.closest?.('[data-conversation-view-id],[data-sidebar-chat-entry],[data-sidebar-research-entry],[data-sidebar-image-factory],[data-sidebar-browser],[data-sidebar-knowledge],.VOzbGW_trigger')) cancel()
  }
  const otherSurface = (event: Event) => {
    const active = (event as CustomEvent).detail
    if (active?.active && !['notes', 'image-factory', 'app-factory'].includes(active.surface)) cancel()
  }
  doc.addEventListener('click', manualMode, true)
  doc.addEventListener('sherlock:workspace-surface-change', otherSurface)
  for (const name of navigation) doc.addEventListener(name, interrupt)
  doc.addEventListener('sherlock:history-opening-settled', settled)

  function begin(id: string, known?: App) {
    cancel()
    let center = doc.querySelector<HTMLElement>('.pI_x6G_centerCol')
    if (!center || doc.hidden || !win.MutationObserver) return cancel
    let mode: Mode = known ?? 'pending', committed = current() === id
    const prior = current()
    const cover = doc.createElement('div')
    cover.className = 'srb-opening-preview history-opening-preview'
    cover.dataset.sessionOpeningId = id
    cover.setAttribute('role', 'status')
    cover.setAttribute('aria-busy', 'true')
    cover.innerHTML = heading + '<div class="history-opening-body" aria-hidden="true"></div>'
    const body = cover.lastElementChild as HTMLElement
    let firstFrame = 0, painted = false
    const selectMode = (next: Mode, resolved = false) => {
      if (stop !== finish || !Object.hasOwn(labels, next)) return
      mode = next
      cover.setAttribute('aria-label', labels[next][doc.documentElement.dataset.odysseyLocale === 'en' ? 1 : 0])
      // A cold workspace can replace the neutral layout once its type is known.
      // Keep a mode-specific layout in place until the destination is ready.
      const revealedWorkspace = resolved && cover.dataset.sessionOpeningMode === 'pending' && next !== 'chat'
      if ((!painted || revealedWorkspace) && cover.dataset.sessionOpeningMode !== next) {
        cover.dataset.sessionOpeningMode = next
        body.innerHTML = markup(next)
      }
      check()
    }
    const place = () => {
      const box = center!.getBoundingClientRect()
      Object.assign(cover.style, {left: box.left+'px', top: box.top+'px', width: box.width+'px', height: box.height+'px'})
    }
    const observer = new win.MutationObserver(check)
    const resize = win.ResizeObserver && new win.ResizeObserver(place)
    function finish() {
      win.cancelAnimationFrame(firstFrame)
      observer.disconnect()
      resize?.disconnect()
      win.removeEventListener('resize', place)
      cover.remove()
      if (stop === finish) { stop = undefined; onSelection = undefined; onSettled = undefined }
    }
    function check() {
      if (stop !== finish) return
      if (!center!.isConnected) {
        const replacement = doc.querySelector<HTMLElement>('.pI_x6G_centerCol')
        if (!replacement) return
        resize?.unobserve(center!)
        center = replacement
        place()
        resize?.observe(replacement)
      }
      const selected = current()
      if (selected !== id) {
        if (committed || selected !== prior) finish()
        return
      }
      committed = true
      const escaped = win.CSS.escape(id)
      const root = center!.querySelector<HTMLElement>('.wSkVaW_root[data-ework-turn-session="'+escaped+'"]')
      if (mode !== 'pending' && mode !== 'image' && mode !== 'app-factory' &&
          root?.querySelector('[data-chat-flow] > .Md3f7G_openError')) return finish()
      const surface = doc.body.dataset.workspaceSurface
      let ready: Element | null = null
      switch (mode) {
        case 'research': if (!surface) ready = center!.querySelector('[data-research-preview-session="'+escaped+'"]'); break
        case 'spreadsheet': {
          if (surface) break
          const sheet = center!.querySelector('[data-ework-spreadsheet-view="'+escaped+'"] > .ew-sheet')
          const loading = sheet?.querySelector(':scope > .ew-sheet-empty:not([hidden]) .ew-sheet-opening, :scope > .ew-sheet-grid:not([hidden])[aria-busy=true]')
          if (!loading) ready = sheet
          break
        }
        case 'presentation': if (!surface) ready = center!.querySelector('[data-ework-presentation-view="'+escaped+'"]:not([aria-busy=true]) > iframe'); break
        case 'notes': if (surface === 'notes') ready = doc.querySelector('[data-note-editor-session="'+escaped+'"][data-note-editor-active=true] .en-shell:not(:has(.en-note-opening))'); break
        case 'image': if (surface === 'image-factory') ready = doc.querySelector('.image-factory:not([hidden]) [data-image-canvas-session="'+escaped+'"]:not(:has(.if-canvas-opening))'); break
        case 'app-factory': if (surface === 'app-factory' && doc.body.dataset.appFactoryChatSession === id)
          ready = doc.querySelector('.od-app-factory:not([hidden]):not(:has([data-factory-opening]:not([hidden] *)))'); break
        case 'chat': if (!surface && root && !root.matches('[data-ework-session-opening]') && !root.querySelector('[data-history-loading="messages"]')) ready = root; break
      }
      if (ready) finish()
    }
    stop = finish
    onSelection = check
    onSettled = (target, result) => {
      if (target !== id) return
      selectMode(result)
    }
    place()
    doc.body.append(cover)
    firstFrame = win.requestAnimationFrame(() => { painted = true })
    resize?.observe(center)
    win.addEventListener('resize', place)
    observer.observe(doc.body, {subtree:true, childList:true, attributes:true, attributeFilter:[
      'data-odyssey-page','data-ework-turn-session','data-phase','data-workspace-surface','data-app-factory-chat-session',
      'data-research-preview-session','data-note-editor-active','data-image-canvas-session','data-factory-opening',
      'data-ework-session-opening','data-ework-spreadsheet-view','data-ework-presentation-view','aria-busy','hidden'
    ]})
    selectMode(mode)
    if (!known) {
      let claimed = false
      doc.dispatchEvent(new win.CustomEvent('sherlock:resolve-history-opening-mode', {detail:{
        sessionId:id, preview:selectMode,
        beforeRestore(next: App) {
          if (stop !== finish) return false
          selectMode(next, true)
        },
        resolve(value: Mode | Promise<Mode>) {
          claimed = true
          if (typeof value === 'string') selectMode(value, true)
          else void value.then(next => selectMode(next, true), () => selectMode('chat'))
        }
      }}))
      if (!claimed) selectMode('chat')
    }
    return finish
  }
  return { begin, cancel, changed, dispose() {
    cancel()
    for (const name of navigation) doc.removeEventListener(name, interrupt)
    doc.removeEventListener('click', manualMode, true)
    doc.removeEventListener('sherlock:workspace-surface-change', otherSurface)
    doc.removeEventListener('sherlock:history-opening-settled', settled)
  }}
}
