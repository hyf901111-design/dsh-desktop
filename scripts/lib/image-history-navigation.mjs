export function installImageHistoryNavigation({ doc, win, sessions, storage, historyTab, isBoardOnly, viewFor }) {
  let pick = 0, navigation = 0, identity = 0, opening
  const resultKey = Symbol.for('sherlock:history-opening-result')
  const chat = {mode:'chat'}
  // A hint contains no document or binding. Reopening still verifies both stores.
  const hints = new Map()
  const stamp = (id, epoch) => {
    const row = sessions.list.getSnapshot().byId?.[id]
    if (!row || row.running || row.pendingInteraction || !Number.isFinite(row.updatedAt) || row.updatedAt <= 0) return
    return [epoch, row.updatedAt, row.projectionValues?.sessionListMetadata?.lastPromptAt, row.blank].join('/')
  }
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
  const dedicated = id => /^image-task-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(id)
  async function imageMode(id, current, initial) {
    if (!storage?.read || !win.fetch) return false
    let {tab, epoch} = initial ?? {}
    if (epoch === undefined) {
      const saved = await storage.read()
      epoch = saved.epoch
      tab = [...saved.tabs, ...(saved.closed ?? [])].find(item => item.scope === id)
    }
    if (!current() || tab?.temporary) return false
    const canvas = await storage.hasCanvas(id, epoch)
    if (!current() || !tab && !canvas && !dedicated(id)) return false
    const response = await win.fetch('/sherlock/image-factory/history-mode', {
      method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({sessionId:id})
    })
    if (!response.ok || !current()) return false
    const {mode} = await response.json()
    return current() && (mode === 'image' || canvas && (mode === 'legacy-image' || mode === 'legacy' && dedicated(id)) ||
      mode === 'unused' && (canvas || dedicated(id) && tab?.title && !tab.temporary))
  }
  const preflight = event => {
    const {sessionId:id, resolve, preview} = event.detail ?? {}
    if (typeof resolve !== 'function') return
    const owner = identity, attempt = ++pick
    const current = () => owner === identity && attempt === pick && available(id) && !isBoardOnly(id)
    let result = chat
    if (available(id)) {
      const mode = nativeMode(id)
      if (mode !== 'chat' || isBoardOnly(id)) {
        hints.delete(id)
        result = {mode:mode === 'chat' ? 'research' : mode}
      } else {
        const tab = historyTab?.(id), version = stamp(id,tab?.epoch)
        const hint = hints.get(id)
        hints.delete(id)
        if (hint && hint.version === version && !tab?.tab?.temporary) preview?.(hint.mode)
        else if (dedicated(id) && sessions.list.getSnapshot().byId?.[id]?.blank && !tab?.tab?.temporary) preview?.('image')
        const confirm = mode => {
          if (!version || !current() || sessions.list.getSnapshot().current !== id || stamp(id,tab?.epoch) !== version) return
          if (hints.size >= 64) hints.delete(hints.keys().next().value)
          hints.set(id,{mode,version})
        }
        // Project bindings and canvases use separate account-scoped stores.
        // Only probe this selected session. Neither lookup selects or hydrates a conversation.
        const factory = /^session-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/iu.test(id) && win.dshDesktop?.appFactoryConversationLocation
          ? Promise.resolve().then(() => current() && win.dshDesktop.appFactoryConversationLocation(id)).catch(() => undefined) : undefined
        result = Promise.all([factory, imageMode(id,current,tab).catch(() => false)]).then(([location, image]) => {
          if (!current()) return chat
          if (location) return {mode:'app-factory', location, confirmed:() => confirm('app-factory')}
          return image ? {mode:'image', confirmed:() => confirm('image')} : chat
        })
      }
    }
    opening = {id, result, attempt}
    resolve(result instanceof Promise ? result.then(value => value.mode) : result.mode)
  }
  const invalidateSurface = () => { navigation++ }
  const reset = () => {
    identity++; pick++; navigation++; hints.clear()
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
    if (prepared) event[resultKey] = prepared.result
    queueMicrotask(async () => {
      const surfaceVersion = navigation
      const selected = () => request === pick && surfaceVersion === navigation && available(id) && sessions.list.getSnapshot().current === id
      if (!selected()) return
      try {
        let result = chat
        if (prepared) result = await prepared.result
        else if (nativeMode(id) === 'chat' && !isBoardOnly(id) && await imageMode(id,selected,historyTab?.(id))) result = {mode:'image'}
        if (!selected()) return
        if (result.mode === 'image' && !isBoardOnly(id) && nativeMode(id) === 'chat') {
          doc.dispatchEvent(new win.CustomEvent('sherlock:image-factory-restore-history', {detail:{sessionId:id}}))
          if (doc.body.dataset.workspaceSurface === 'image-factory') {
            result.confirmed?.()
            return
          }
        }
        if (prepared && (result.mode === 'chat' || result.mode === 'image') && selected())
          doc.dispatchEvent(new win.CustomEvent('sherlock:history-opening-settled', {detail:{sessionId:id,mode:'chat'}}))
      } catch { /* A stale account or unavailable app leaves the native conversation open. */ }
    })
  }
  const clearFactoryHints = () => {
    for (const [id,hint] of hints) if (hint.mode === 'app-factory') hints.delete(id)
  }
  const changedDocument = event => {
    if (event.detail?.view && !event.detail.history) hints.delete(event.detail.sessionId ?? sessions.list.getSnapshot().current)
  }
  win.addEventListener?.('odyssey:factory-catalog-changed',clearFactoryHints)
  doc.addEventListener('sherlock:sidebar-document-will-open',changedDocument)
  const selectionEvents = ['sherlock:history-session-selected', 'sherlock:search-session-opened']
  for (const name of selectionEvents) doc.addEventListener(name, picked, true)
  doc.addEventListener('sherlock:resolve-history-opening-mode', preflight)
  doc.addEventListener('sherlock:workspace-surface-change', invalidateSurface)
  const resetEvents = ['sherlock:image-factory-reset','sherlock:knowledge-identity-changed','sherlock:knowledge-account-changed']
  for (const name of resetEvents) doc.addEventListener(name, reset)
  return () => {
    reset()
    win.removeEventListener?.('odyssey:factory-catalog-changed',clearFactoryHints)
    doc.removeEventListener('sherlock:sidebar-document-will-open',changedDocument)
    for (const name of selectionEvents) doc.removeEventListener(name, picked, true)
    doc.removeEventListener('sherlock:resolve-history-opening-mode', preflight)
    doc.removeEventListener('sherlock:workspace-surface-change', invalidateSurface)
    for (const name of resetEvents) doc.removeEventListener(name, reset)
  }
}
