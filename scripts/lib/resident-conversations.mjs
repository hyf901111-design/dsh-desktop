// The selected session owns the central document. A resident conversation owns
// a separate native session binding and never selects it on the global stage.
export function createResidentConversations({sessions, workspaces, makeDraft, inputFor, prepare, standalone, isPrivate, doc, win, error}) {
  const entries = new Map(), listeners = new Set(), cleanup = []
  let factory = doc.body.dataset.appFactoryProject ? {projectId:doc.body.dataset.appFactoryProject,existing:true} : undefined
  let view, selected, version = 0, request = 0, disposed = false
  const emit = (name, detail) => doc.dispatchEvent(new win.CustomEvent('sherlock:' + name, {detail}))
  const listen = (name, callback) => {
    doc.addEventListener('sherlock:' + name, callback)
    cleanup.push(() => doc.removeEventListener('sherlock:' + name, callback))
  }
  const publish = () => {
    version++
    const {dataset} = doc.body
    const mode = view?.mode
    const id = selected ? selected.id : view?.owner
    const previousFactory = dataset.appFactoryChatSession
    if (mode) dataset.eworkResidentChatMode = mode
    else delete dataset.eworkResidentChatMode
    if (selected?.id && mode) dataset.eworkResidentChatSession = selected.id
    else delete dataset.eworkResidentChatSession
    if (mode === 'app-factory' && id && !selected?.loading) dataset.appFactoryChatSession = id
    else delete dataset.appFactoryChatSession
    if (previousFactory !== dataset.appFactoryChatSession)
      emit('app-factory-session-change', {sessionId: dataset.appFactoryChatSession})
    emit('resident-chat-change', {sessionId: id, mode})
    for (const listener of listeners) listener()
  }
  const focus = () => win.requestAnimationFrame(() => doc.querySelector(
    '#odyssey-right-workspace-panel [data-research-composer-host] textarea:not([disabled])'
  )?.focus({preventScroll:true}))
  const available = () => {
    const list = sessions.list.getSnapshot(), projects = workspaces.list.getSnapshot()
    const excluded = new Set([...(projects.archivedSessionIds ?? []), ...(projects.deletedSessionIds ?? [])])
    return (list.ids ?? []).flatMap(id => {
      const row = list.byId[id]
      return row && !excluded.has(id) && !row.removed && !row.parentId && row.origin !== 'subagent' &&
        !sessions.subagentAddress?.(id) && isPrivate(id)
        ? [{id, title:row.title?.trim() || row.displayTitle?.trim() || id, updatedAt:row.updatedAt || 0}] : []
    })
  }
  const listed = id => available().some(row => row.id === id)
  const keyFor = context => JSON.stringify(context.mode === 'app-factory'
    ? [context.mode, factory?.projectId ?? null, context.workspaceId]
    : [context.mode, context.owner, context.tabId, context.workspaceId])
  const makeEntry = () => ({key:view.key, workspaceId:view.workspaceId, mode:view.mode, owner:view.owner,
    projectId:view.mode === 'app-factory' ? factory?.projectId : undefined})
  const isCurrent = entry => !disposed && view?.key === entry.key && sessions.list.getSnapshot().current === view.owner &&
    (entry.mode !== 'app-factory' || (doc.body.dataset.appFactoryProject || null) === (entry.projectId ?? null))
  const install = (entry, id) => {
    entry.id = id
    entry.loading = false
    entries.set(entry.key, entry)
    selected = entry
    publish()
  }
  const binding = async id => {
    const session = sessions.binding(id)?.session
    if (!session || !listed(id)) throw Error('这段对话已不可用。')
    await session.open()
    const state = session.getSnapshot()
    if (state.openState === 'error' || state.removed) throw Error(state.openError?.message || '未能读取对话，请重试。')
    return session
  }
  const credentials = async entry => {
    if (entry.workspaceId === null) return {cwd:await standalone()}
    const project = workspaces.list.getSnapshot().items.find(item => item.workspaceId === entry.workspaceId)
    if (!project) throw Error('当前工作区尚未就绪，请稍后重试。')
    return {workspaceId:project.workspaceId}
  }
  // Retain a successfully created id across a transfer, bind, or open failure.
  const allocate = async entry => {
    if (!entry.prepared) {
      entry.prepared = (async () => {
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        if (!entry.provisional) {
          const target = await credentials(entry)
          if (!isCurrent(entry)) throw Error('当前工作区已变化。')
          const requested = entry.requestedId ??= 'session-'+win.crypto.randomUUID()
          entry.provisional = listed(requested) ? requested : await sessions.create({...target,sessionId:requested})
        }
        const id = entry.provisional
        await binding(id)
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        await prepare(id)
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        if (entry.projectId)
          await win.dshDesktop.appFactoryBindConversation(entry.projectId, id)
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        return id
      })().finally(() => { entry.prepared = undefined })
    }
    return entry.prepared
  }
  const addPending = entry => {
    if (entry.pending) return entry
    // Only the draft adapter sees this local foreground. The native session
    // service, central document and persisted sidebar selection stay intact.
    const local = {list:{getSnapshot:() => ({current:isCurrent(entry) ? entry.id : null}),
      subscribe:fn => {listeners.add(fn);return () => listeners.delete(fn)}}, create:() => allocate(entry)}
    entry.pending = makeDraft(entry, local, {
      isActive:() => isCurrent(entry) && selected === entry,
      get sessionId() { return entry.id },
      open(id) { install(entry,id) },
      mode:entry.mode, settled() {}
    })
    return entry
  }
  const restore = async (scope, entry, ticket) => {
    try {
      if (sessions.list.getSnapshot().phase === 'pending' || workspaces.list.getSnapshot().phase === 'pending') {entry.waitCatalog=true;return}
      const ids = await win.dshDesktop.appFactoryConversations(scope.projectId, available().map(row => row.id))
      if (ticket !== request || !isCurrent(entry)) return
      const id = ids.find(listed)
      if (id) await binding(id)
      if (ticket !== request || !isCurrent(entry)) return
      if (!id) addPending(entry)
      install(entry,id)
    } catch (failure) {
      if (ticket !== request || !isCurrent(entry)) return
      entry.loading = false
      entry.failure = failure
      publish()
      error(failure)
    }
  }
  const show = () => {
    selected = view && entries.get(view.key)
    if (view?.mode === 'app-factory' && !selected) {
      const entry = makeEntry()
      entries.set(entry.key, selected = entry)
      if (factory?.existing && factory.projectId) {
        entry.loading = true
        void restore(factory,entry,++request)
      } else addPending(entry)
    }
    publish()
  }
  const present = context => {
    if (!context) {
      if (view) {request++;view = selected = undefined;publish()}
      return
    }
    const key = keyFor(context)
    if (key === view?.key && context.owner === view.owner) { Object.assign(view,context);return }
    request++
    view = {...context,key}
    show()
  }
  const changeFactory = event => {
    const {projectId = null, existing = false, keepCurrent = false} = event.detail ?? {}
    const previous = view?.mode === 'app-factory' ? selected : undefined
    factory = {projectId,existing}
    if (view?.mode !== 'app-factory') return
    const newKey = keyFor(view)
    if (keepCurrent && previous && previous.key !== newKey) {
      entries.delete(previous.key)
      previous.key = newKey
      previous.projectId = projectId
      entries.set(newKey, previous)
    }
    view = {...view,key:newKey}
    request++
    if (entries.get(newKey)?.loading) entries.delete(newKey)
    show()
  }
  const blank = id => {
    if (!id) return true
    const state = sessions.binding(id)?.session.getSnapshot()
    if (!state || state.running || state.queue?.length || state.pending?.length) return false
    return state.openState === 'open' ? !state.chat?.order?.some(key => {
      const node = state.chat.nodes.get(key)
      return node?.kind === 'user' || node?.kind === 'steering' || node?.kind === 'assistant'
    }) : sessions.list.getSnapshot().byId[id]?.blank === true
  }
  let newAttempt
  const start = async () => {
    if (!view || view.owner !== sessions.list.getSnapshot().current) return
    const current = selected
    if (current?.loading) return
    if (current?.failure) {entries.delete(view.key);show();return}
    if (current ? blank(current.id) : view.vacant || view.pending) {focus();return}
    const entry = (current ? current.next : view.next) ?? makeEntry()
    if (current) current.next = entry
    else view.next = entry
    const revision = request
    if (newAttempt?.entry === entry) return newAttempt.work
    const work = (async () => {
      const id = await allocate(entry)
      if (revision !== request || !isCurrent(entry)) return
      install(entry,id)
      if (entry.mode === 'app-factory') emit('app-factory-new-chat',{sessionId:id})
      focus()
    })()
    newAttempt = {entry,work}
    try {await work} finally {if (newAttempt?.entry === entry) newAttempt = undefined}
  }
  const openFactory = async event => {
    const {projectId,sessionId} = event.detail ?? {}
    if (!projectId || projectId !== factory?.projectId || view?.mode !== 'app-factory' || !listed(sessionId)) return
    event.preventDefault()
    const entry = makeEntry(), revision = ++request
    try {
      const ids = await win.dshDesktop.appFactoryConversations(projectId,available().map(row => row.id))
      if (!ids.includes(sessionId) || !isCurrent(entry) || revision !== request) return
      await binding(sessionId)
      if (isCurrent(entry) && revision === request) {install(entry,sessionId);focus()}
    } catch (failure) { if (isCurrent(entry) && revision === request) error(failure) }
  }
  const reset = () => {
    request++
    for (const entry of entries.values()) entry.pending?.dispose()
    entries.clear()
    selected = undefined
    factory = undefined
    view = undefined
    publish()
  }
  listen('resident-new-chat', event => {if(view){event.preventDefault();void start().catch(error)}})
  listen('app-factory-chat-scope',changeFactory)
  listen('app-factory-open-chat',openFactory)
  listen('app-factory-chat-catalog-request',event => {
    event.preventDefault()
    emit('app-factory-chat-catalog',{requestId:event.detail?.requestId,entries:available()})
  })
  listen('knowledge-identity-changed',reset)
  const catalogChanged = () => {
    if (selected?.loading && factory && view?.mode === 'app-factory' &&
        sessions.list.getSnapshot().phase !== 'pending' && workspaces.list.getSnapshot().phase !== 'pending' && selected.waitCatalog) {
      selected.waitCatalog = false
      void restore(factory, selected, ++request)
    }
  }
  cleanup.push(sessions.list.subscribe(catalogChanged), workspaces.list.subscribe(catalogChanged))
  return {
    present, start, snapshot:() => version, subscribe(fn){listeners.add(fn);return () => listeners.delete(fn)},
    read(mode,owner){return mode === view?.mode && owner === view?.owner ? selected : undefined},
    active(mode){return mode === view?.mode ? selected?.id : undefined},
    modeFor(id){return id && selected?.id === id ? view?.mode : undefined},
    ownerFor(id,mode){return id && selected?.id === id && view?.mode === mode ? view.owner : id},
    input(mode){return mode === view?.mode && selected ? selected.id ? inputFor(selected.id) : selected.pending?.shell : undefined},
    dispose(){disposed = true;for(const off of cleanup)off?.();reset();listeners.clear()}
  }
}
