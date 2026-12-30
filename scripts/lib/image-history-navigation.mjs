export function installImageHistoryNavigation({ doc, win, sessions, storage, historyTab, isBoardOnly, viewFor }) {
  let pick = 0, navigation = 0, identity = 0, opening
  const resultKey = Symbol.for('sherlock:history-opening-result')
  const chat = {mode:'chat'}
  const desktop = win.dshDesktop
  const nativeViews = ['chat','research','notes','spreadsheet','presentation']
  const recorded = new Map()
  const dedicated = id => /^image-task-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(id)
  const available = id => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/u.test(id) || sessions.officeSessionHidden?.(id)) return false
    const list = sessions.list.getSnapshot(), row = list.byId?.[id]
    return (!list.byId || Object.hasOwn(list.byId,id) && row && !row.removed && !row.parentId && !row.subagent && row.origin !== 'subagent') && !sessions.subagentAddress?.(id)
  }
  const nativeMode = id => {
    let view
    try { view = viewFor?.(id) } catch { /* Native navigation remains available if a preference is unreadable. */ }
    return view === 'trajectory' ? 'spreadsheet' :
      ['research','notes','spreadsheet','presentation'].includes(view) ? view : 'chat'
  }
  const savedMode = id => {
    try { return desktop?.historyWorkspaceMode?.(id) } catch { return undefined }
  }
  const knownMode = id => {
    if (!available(id)) return chat
    if (isBoardOnly(id)) return {mode:'research'}
    const saved = savedMode(id)
    const external = saved?.mode === 'image' || saved?.mode === 'app-factory' && saved.location
    if (external && !saved.legacy) return saved
    const mode = nativeMode(id)
    if (mode !== 'chat') return {mode}
    if (saved) return saved
    if (desktop?.historyWorkspaceMode) {
      const tab = historyTab?.(id)?.tab
      return dedicated(id) && tab && !tab.temporary ? {mode:'image'} : chat
    }
  }
  function captureMode() {
    const surface = doc.body.dataset.workspaceSurface
    let id, mode
    if (surface === 'image-factory') {
      id = doc.querySelector('.image-factory:not([hidden]) [data-image-canvas-session]:not(:has(.if-canvas-opening))')?.dataset.imageCanvasSession
      mode = 'image'
    } else if (surface === 'app-factory') {
      id = doc.body.dataset.appFactoryChatSession
      mode = 'app-factory'
      if (!doc.querySelector('.od-app-factory:not([hidden]):not(:has([data-factory-opening]:not([hidden] *)))')) return
    } else if (surface === 'notes') {
      id = doc.querySelector('[data-note-editor-active=true][data-note-editor-session] .en-shell:not(:has(.en-note-opening))')
        ?.closest('[data-note-editor-session]')?.dataset.noteEditorSession
      mode = 'notes'
    } else if (!surface) {
      id = sessions.list.getSnapshot().current
      if (!available(id)) return
      const root = doc.querySelector('.pI_x6G_centerCol .wSkVaW_root[data-ework-turn-session="'+id+'"]:not([data-ework-session-opening], [hidden], [hidden] *)')
      mode = root?.dataset.eworkTurnView
      if (!nativeViews.includes(mode) || recorded.get(id) === mode ||
          root.querySelector('[data-chat-flow] > .Md3f7G_openError, [data-history-loading="messages"]')) return
    }
    // DOM changes can schedule this every frame. Only a new write needs
    // synchronous desktop checks. Opening history still rechecks ownership.
    if (surface && (!mode || recorded.get(id) === mode || !available(id))) return
    // The underlying native pane can briefly mount while an external view is being restored.
    if (doc.querySelector('[data-session-opening-id="'+id+'"]') || isBoardOnly(id)) return
    try { if (desktop?.rememberHistoryWorkspaceMode?.(id,mode)) recorded.set(id,mode) } catch {}
  }
  let frame
  const scheduleCapture = () => {
    if (frame !== undefined || !doc.defaultView?.requestAnimationFrame) return
    frame = doc.defaultView.requestAnimationFrame(() => { frame = undefined; captureMode() })
  }
  const observer = desktop?.rememberHistoryWorkspaceMode && doc.defaultView?.MutationObserver
    ? new doc.defaultView.MutationObserver(scheduleCapture) : undefined
  observer?.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:[
    'data-ework-turn-session','data-ework-turn-view','data-ework-session-opening','data-workspace-surface',
    'data-image-canvas-session','data-app-factory-chat-session','data-note-editor-active','data-factory-opening','hidden'
  ]})
  async function imageMode(id, current, initial) {
    if (!storage?.read || !win.fetch) return
    let {tab, epoch} = initial ?? {}
    if (epoch === undefined) {
      const saved = await storage.read()
      epoch = saved.epoch
      tab = [...saved.tabs, ...(saved.closed ?? [])].find(item => item.scope === id)
    }
    if (!current() || tab?.temporary) return
    const canvas = await storage.hasCanvas(id, epoch)
    if (!current() || !tab && !canvas && !dedicated(id)) return
    const response = await win.fetch('/sherlock/image-factory/history-mode', {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({sessionId:id})
    })
    if (!response.ok || !current()) return
    const {mode} = await response.json()
    if (!current()) return
    if (mode === 'image' || canvas && (mode === 'legacy-image' || mode === 'legacy' && dedicated(id)) ||
        mode === 'unused' && (canvas || dedicated(id) && tab?.title && !tab.temporary)) return 'image'
  }
  const offList = sessions.list.subscribe?.(scheduleCapture)
  scheduleCapture()
  doc.defaultView?.addEventListener('pagehide',captureMode)
  if (observer) doc.addEventListener('sherlock:workspace-surface-will-close',captureMode)
  const preflight = event => {
    const {sessionId:id, resolve, beforeRestore} = event.detail ?? {}
    if (typeof resolve !== 'function') return
    if (observer) captureMode()
    const owner = identity, attempt = ++pick, previous = sessions.list.getSnapshot().current
    const current = () => {
      const selected = sessions.list.getSnapshot().current
      return owner === identity && attempt === pick && (selected === id || selected === previous) && available(id) && !isBoardOnly(id)
    }
    let result = knownMode(id)
    if (!result) {
      // Browser hosts without the desktop mode store still use private history lookup.
      const tab = historyTab?.(id)
      const factory = /^session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(id) && desktop?.appFactoryConversationLocation
        ? Promise.resolve().then(() => current() && desktop.appFactoryConversationLocation(id)).catch(() => undefined) : undefined
      const artwork = imageMode(id,current,tab).catch(() => undefined)
      result = Promise.resolve(factory).then(async location => {
        const image = location ? undefined : await artwork
        if (!current()) return chat
        const native = nativeMode(id)
        if (native !== 'chat') return {mode:native}
        const target = location ? 'app-factory' : image === 'image' ? 'image' : undefined
        if (!target) return chat
        if (beforeRestore) {
          try { if (await beforeRestore(target) === false) return chat } catch { return chat }
          if (!current()) return chat
          const latest = nativeMode(id)
          if (latest !== 'chat') return {mode:latest}
        }
        return {mode:target, ...(location && {location})}
      })
    }
    opening = {id, result, attempt}
    resolve(result instanceof Promise ? result.then(value => value.mode) : result.mode)
  }
  const invalidateSurface = () => { navigation++ }
  const reset = () => {
    identity++; pick++; navigation++; recorded.clear()
    if (frame !== undefined) { doc.defaultView?.cancelAnimationFrame(frame); frame = undefined }
    // A previously opened search dialog can still settle after logout.
    // Consume its late selection in the new generation without re-reading any personal state.
    if (opening) opening = {id:opening.id, result:chat, attempt:pick}
  }
  const picked = event => {
    const id = event.detail?.sessionId
    if (opening && opening.id !== id && sessions.list.getSnapshot().current !== id) return
    const prepared = opening?.id === id ? opening : undefined
    opening = undefined
    const request = prepared?.attempt ?? ++pick
    if (!available(id)) return
    // The resident app listener consumes this same trusted lookup and location.
    const stored = prepared?.result ?? (desktop?.historyWorkspaceMode && knownMode(id))
    if (stored) event[resultKey] = stored
    queueMicrotask(async () => {
      const surfaceVersion = navigation
      const selected = () => request === pick && surfaceVersion === navigation && available(id) && sessions.list.getSnapshot().current === id
      if (!selected()) return
      try {
        let result = chat
        if (stored) result = await stored
        else if (nativeMode(id) === 'chat' && !isBoardOnly(id) && await imageMode(id,selected,historyTab?.(id)) === 'image') result = {mode:'image'}
        if (!selected()) return
        if (result.mode === 'image' && !isBoardOnly(id)) {
          doc.dispatchEvent(new win.CustomEvent('sherlock:image-factory-restore-history', {detail:{sessionId:id}}))
          if (doc.body.dataset.workspaceSurface === 'image-factory') return
        }
        if (prepared && (result.mode === 'chat' || result.mode === 'image') && selected())
          doc.dispatchEvent(new win.CustomEvent('sherlock:history-opening-settled', {detail:{sessionId:id,mode:'chat'}}))
      } catch { /* A stale account or unavailable app leaves the native conversation open. */ }
    })
  }
  const changedDocument = event => {
    if (!event.detail?.view || event.detail.history) return
    const selected = sessions.list.getSnapshot().current
    const id = event.detail.sessionId ?? selected
    if (id === selected || id === opening?.id) pick++
  }
  doc.addEventListener('sherlock:sidebar-document-will-open',changedDocument)
  const selectionEvents = ['sherlock:history-session-selected', 'sherlock:search-session-opened']
  for (const name of selectionEvents) doc.addEventListener(name, picked, true)
  doc.addEventListener('sherlock:resolve-history-opening-mode', preflight)
  doc.addEventListener('sherlock:workspace-surface-change', invalidateSurface)
  const resetEvents = ['sherlock:image-factory-reset','sherlock:knowledge-identity-changed','sherlock:knowledge-account-changed']
  for (const name of resetEvents) doc.addEventListener(name, reset)
  return () => {
    reset()
    offList?.()
    observer?.disconnect()
    doc.defaultView?.removeEventListener('pagehide',captureMode)
    doc.removeEventListener('sherlock:workspace-surface-will-close',captureMode)
    doc.removeEventListener('sherlock:sidebar-document-will-open',changedDocument)
    for (const name of selectionEvents) doc.removeEventListener(name, picked, true)
    doc.removeEventListener('sherlock:resolve-history-opening-mode', preflight)
    doc.removeEventListener('sherlock:workspace-surface-change', invalidateSurface)
    for (const name of resetEvents) doc.removeEventListener(name, reset)
  }
}
