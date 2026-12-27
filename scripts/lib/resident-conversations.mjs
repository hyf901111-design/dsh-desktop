// A factory project selects its conversation in the native workspace sidebar.
// Other resident panels keep the central document's session selected.
export function createResidentConversations({sessions, workspaces, makeDraft, inputFor, prepare, standalone, isPrivate, transferFactoryWorkspaceDraft, doc, win, error}) {
  const entries = new Map(), listeners = new Set(), cleanup = []
  const newOfficeSessions = new Map()
  const isOffice = scope => scope?.scope === 'published' && scope.projectId &&
    doc.querySelector('[data-office-sessions]')?.dataset.officeSessions === scope.projectId
  const initialProject = doc.body.dataset.appFactoryProject
  const factoryScope=()=>doc.body.dataset.appFactoryConversationScope??'draft'
  let factory = initialProject ? {projectId:initialProject,scope:factoryScope(),existing:true,
    createSession:doc.body.dataset.appFactoryNewProject === initialProject} : undefined
  let view, selected, projectChatHandoff, browserHistoryTab, version = 0, request = 0, disposed = false
  const emit = (name, detail) => doc.dispatchEvent(new win.CustomEvent('sherlock:' + name, {detail}))
  const listen = (name, callback) => {
    doc.addEventListener('sherlock:' + name, callback)
    cleanup.push(() => doc.removeEventListener('sherlock:' + name, callback))
  }
  let messagingBinding, bindingSerial = 0
  let bindingWork = Promise.resolve()
  function bindMessaging(entry = selected, id = entry?.id, refresh = false) {
    const bridge = win.dshDesktop?.clientCapabilities
    if (!bridge) return Promise.resolve()
    const surface = doc.body.dataset.workspaceSurface
    const managedId = id ?? (!entry && view?.mode === surface ? view?.owner : undefined)
    const next = managedId && (entry?.mode ?? view?.mode) === surface && ['integrations','scheduled'].includes(surface)
      ? {sessionId:managedId, mode:surface}
      : entry?.mode === 'messaging' && entry.tabId && id &&
      doc.body.dataset.workspaceSurface === 'messaging' &&
      doc.body.dataset.eworkMessagingConversation === entry.tabId &&
      doc.body.dataset.eworkMessagingAiVisible === 'true'
      ? {sessionId:entry.owner ?? id, conversationId:id, messagingConversationId:entry.tabId, mode:'messaging'} : undefined
    const previous = messagingBinding
    const same = previous && next && previous.mode === next.mode && previous.sessionId === next.sessionId &&
      previous.conversationId === next.conversationId && previous.messagingConversationId === next.messagingConversationId
    if (!refresh && (same || !previous && !next)) return bindingWork
    const serial = ++bindingSerial
    messagingBinding = next
    bindingWork = (async () => {
      if (previous && !same) await bridge.bind({...previous,active:false})
      if (next && serial === bindingSerial) await bridge.bind({...next,active:true})
    })().catch(failure => {
      if (serial === bindingSerial) messagingBinding = undefined
      throw failure
    })
    return bindingWork
  }
  const syncMessagingBinding = () => { void bindMessaging().catch(()=>{}) }
  const visibleChatId = () => selected ? selected.id : view?.owner
  const workspaceModes = new Set(['knowledge','browser','messaging','integrations','scheduled','app-factory'])
  const syncConversation = () => {
    // A pending management draft has no id. Only an explicit history handoff
    // uses the host session, which might otherwise belong to a different app.
    const mode = view?.mode
    const managed = mode === 'integrations' || mode === 'scheduled'
    const id = workspaceModes.has(mode) && visibleChatId()
    const row = id && sessions.list.getSnapshot().byId[id]
    const active = row && !row.removed && !row.blank && (selected || managed || (!view.vacant && !view.pending))
    const title = (managed || mode === 'browser' || mode === 'knowledge') && active && (row.title?.trim() || row.displayTitle?.trim())
    const {dataset} = doc.body
    if (active) {
      if (dataset.eworkActiveConversationMode !== mode) dataset.eworkActiveConversationMode = mode
    } else if (dataset.eworkActiveConversationMode !== undefined) delete dataset.eworkActiveConversationMode
    if (!title) {
      if (dataset.eworkManagedChatTitle !== undefined) delete dataset.eworkManagedChatTitle
    } else if (dataset.eworkManagedChatTitle !== title) dataset.eworkManagedChatTitle = title
  }
  const publish = () => {
    version++
    const {dataset} = doc.body
    const mode = view?.mode
    const id = visibleChatId()
    const previousFactory = dataset.appFactoryChatSession
    if (mode) dataset.eworkResidentChatMode = mode
    else delete dataset.eworkResidentChatMode
    syncConversation()
    if (id && mode && (selected || mode === 'scheduled' || mode === 'integrations')) dataset.eworkResidentChatSession = id
    else delete dataset.eworkResidentChatSession
    if (mode === 'app-factory' && id && !selected?.loading) dataset.appFactoryChatSession = id
    else delete dataset.appFactoryChatSession
    if (previousFactory !== dataset.appFactoryChatSession)
      emit('app-factory-session-change', {sessionId: dataset.appFactoryChatSession})
    syncMessagingBinding()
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
  const listed = id => {
    const list = sessions.list.getSnapshot(), row = list.byId[id], projects = workspaces.list.getSnapshot()
    return !!row && list.ids.includes(id) && !row.removed && !row.parentId && row.origin !== 'subagent' && !sessions.subagentAddress?.(id) &&
      !projects.archivedSessionIds?.includes(id) && !projects.deletedSessionIds?.includes(id) && isPrivate(id)
  }
  const keyFor = context => JSON.stringify(context.mode === 'app-factory'
    ? [context.mode, factory?.projectId ?? null, factory?.scope ?? 'draft', factory?.projectId ? null : context.workspaceId]
    : [context.mode, context.owner, context.tabId, context.workspaceId])
  const makeEntry = () => ({key:view.key, workspaceId:view.workspaceId, mode:view.mode, owner:view.owner,tabId:view.tabId,
    projectId:view.mode === 'app-factory' ? factory?.projectId : undefined,
    scope:view.mode === 'app-factory' ? factory?.scope ?? 'draft' : undefined})
  const isCurrent = entry => !disposed && view?.key === entry.key && sessions.list.getSnapshot().current === view.owner &&
    (entry.mode !== 'app-factory' || (doc.body.dataset.workspaceSurface === 'app-factory' &&
      (doc.body.dataset.appFactoryProject || null) === (entry.projectId ?? null) && entry.scope===factoryScope()))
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
  const workspaceOf = id => {
    const state = workspaces.list.getSnapshot()
    const cwd = sessions.list.getSnapshot().byId[id]?.cwd
    const item = state.items.find(item=>item.sessionIds?.includes(id)) ||
      (cwd && state.items.find(item=>item.path===cwd))
    return item?.workspaceId ?? (cwd && state.phase !== 'pending' ? null : undefined)
  }
  const nameFactorySession = async (entry,id) => {
    if (!entry.placeholder || entry.named) return
    const response = await win.fetch('/sherlock/app-factory/turn', {
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op:'seed-title',sessionId:id})
    })
    if (!response.ok) throw Error((await response.json()).error || '新应用会话标题未能保存。')
    entry.named = true
  }
  const confirmFactoryWorkspace = async (entry,id) => {
    if (!entry.placeholder || entry.workspaceId == null) return
    const joined = () => workspaces.list.getSnapshot().items.find(item=>item.workspaceId===entry.workspaceId)?.sessionIds?.includes(id)
    if (joined()) return
    await workspaces.refresh()
    if (!joined()) {
      entry.provisional = undefined
      throw Error('新会话尚未加入当前工作区，请重试。')
    }
  }
  // Retain a successfully created id across a transfer, bind, or open failure.
  const allocate = async (entry,bindProject = true) => {
    if (!entry.prepared) {
      entry.prepared = (async () => {
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        if (!entry.provisional) {
          const target = await credentials(entry)
          if (!isCurrent(entry)) throw Error('当前工作区已变化。')
          const requested = entry.requestedId ??= 'session-'+win.crypto.randomUUID()
          // The host accepts the same caller-owned id on retry and reattaches
          // it after a partial create. A list row alone cannot confirm membership.
          const created = await sessions.create({...target,sessionId:requested})
          if (created !== requested) throw Error('原生会话标识不匹配，请重试。')
          entry.provisional = created
        }
        const id = entry.provisional
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        // Each step uses the allocated id. Finish all writes before allowing a retry.
        const results = await Promise.allSettled([
          binding(id),nameFactorySession(entry,id),confirmFactoryWorkspace(entry,id),Promise.resolve().then(()=>prepare(id))
        ])
        for (const result of results) if (result.status === 'rejected') throw result.reason
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        if (['messaging','scheduled','integrations'].includes(entry.mode)) await bindMessaging(entry,id)
        if (entry.projectId && bindProject)
          await win.dshDesktop.appFactoryBindConversation(entry.projectId, id)
        if (!isCurrent(entry)) throw Error('当前工作区已变化。')
        return id
      })().finally(() => { entry.prepared = undefined })
    }
    return entry.prepared
  }
  const addPending = entry => {
    if (entry.pending) return entry
    // Until the draft has a real id, only the draft adapter sees this foreground.
    const local = {list:{getSnapshot:() => ({current:isCurrent(entry) ? entry.id : null}),
      subscribe:fn => {listeners.add(fn);return () => listeners.delete(fn)}}, create:() => allocate(entry)}
    entry.pending = makeDraft(entry, local, {
      isActive:() => isCurrent(entry) && selected === entry,
      get sessionId() { return entry.id },
      open(id) { selectSession(entry,id) },
      mode:entry.mode, settled() {}
    })
    return entry
  }
  const selectSession = (entry,id) => {
    if (entry.mode === 'app-factory') {
      const before = view
      const membership = workspaceOf(id)
      const workspaceId = membership === undefined ? entry.workspaceId : membership
      // The native subscription can present the new owner synchronously.
      view = {...view,owner:id,workspaceId}
      try {
        if (sessions.list.getSnapshot().current !== id) {
          if (entry.provisional === id) emit('workspace-session-panel-handoff',{from:before.owner,to:id})
          sessions.open(id)
        }
        if (sessions.list.getSnapshot().current !== id) throw Error('未能选中项目对话，请重试。')
      } catch (failure) {view = before;throw failure}
      entry.owner = id
      entry.workspaceId = workspaceId
      if (entry.provisional === id && isOffice(entry)) newOfficeSessions.set(id,{projectId:entry.projectId})
      // A later visit may have to replace an archived or deleted association.
      delete entry.provisional
      delete entry.requestedId
      delete entry.named
    }
    install(entry,id)
  }
  const waitCatalog = entry => {
    entry.waitCatalog = sessions.list.getSnapshot().phase === 'pending' || workspaces.list.getSnapshot().phase === 'pending'
    return entry.waitCatalog
  }
  const selectProjectSession = (scope, entry, id) => {
    selectSession(entry,id)
    // Each project owns its panel state. Target the selected session explicitly,
    // since the panel store may still point to the project we just left.
    if (scope.scope === 'draft' && scope.existing && !scope.restoreSession && selected === entry && isCurrent(entry))
      emit('knowledge-session-chat',{sessionId:id})
  }
  const beginFactory = async (scope,entry,ticket) => {
    try {
      if (waitCatalog(entry)) return
      const owner = sessions.list.getSnapshot().current
      const current = owner === undefined ? undefined : workspaceOf(owner)
      if (!entry.requestedId) entry.workspaceId = current !== undefined ? current :
        view.workspaceId !== undefined ? view.workspaceId : workspaces.list.getSnapshot().recentWorkspaceId ?? null
      entry.placeholder = true
      const id = await allocate(entry)
      if (ticket !== request || !isCurrent(entry)) return
      selectProjectSession(scope,entry,id)
      scope.createSession = false
      if (doc.body.dataset.appFactoryNewProject === scope.projectId) delete doc.body.dataset.appFactoryNewProject
      focus()
    } catch (failure) { failFactory(entry,ticket,failure) }
  }
  const failFactory = (entry,ticket,failure) => {
    if (ticket !== request || !isCurrent(entry)) return
    entry.loading = false
    entry.failure = failure
    publish()
    error(failure)
  }
  const restore = async (scope, entry, ticket) => {
    try {
      if (waitCatalog(entry)) return
      const requested=scope.restoreSession
      const ids = await win.dshDesktop.appFactoryConversations(scope.projectId, requested?[requested]:available().map(row => row.id))
      if (ticket !== request || !isCurrent(entry)) return
      const id = ids.find(id=>listed(id) && (!requested || id===requested))
      if (!id && requested) throw Error('这段应用对话已不可用。')
      if (!id) return beginFactory(scope,entry,ticket)
      await binding(id)
      if (ticket !== request || !isCurrent(entry)) return
      selectProjectSession(scope,entry,id)
      delete scope.restoreSession
    } catch (failure) { failFactory(entry,ticket,failure) }
  }
  const loadFactory = entry => {
    entry.failure = undefined
    entry.id = undefined
    entry.loading = true
    if (factory.createSession) entry.placeholder = true
    entry.ticket = ++request
    void (factory.createSession ? beginFactory : restore)(factory,entry,entry.ticket)
  }
  const show = activateProject => {
    // A history row opens the host conversation on the current browser tab.
    // Other tabs keep their own drafts even when the host is still selected.
    const onHistoryTab = browserHistoryTab && view?.tabId === browserHistoryTab
    selected = onHistoryTab ? undefined : view && entries.get(view.key)
    if (!selected && !onHistoryTab && (browserHistoryTab || view?.independentLaunch || ['messaging','scheduled','integrations'].includes(view?.mode))) {
      const entry = makeEntry()
      entries.set(entry.key, selected = entry)
      addPending(entry)
    } else if (view?.mode === 'app-factory' && !selected) {
      const entry = makeEntry()
      entries.set(entry.key, selected = entry)
      if (factory?.projectId && (factory.createSession || factory.existing)) loadFactory(entry)
      else addPending(entry)
    } else if (selected && view?.mode === 'app-factory') {
      if ((selected.loading && selected.ticket !== request) || (activateProject && factory?.existing)) loadFactory(selected)
      else if (activateProject && factory?.projectId && selected.id) selectSession(selected,selected.id)
    }
    publish()
  }
  const present = context => {
    if (context?.mode !== 'browser' || context.owner !== view?.owner) browserHistoryTab = undefined
    if (!context) {
      if (view) {request++;view = selected = undefined;publish()}
      return
    }
    const key = keyFor(context)
    if (projectChatHandoff && context.owner !== projectChatHandoff.owner) projectChatHandoff = undefined
    const handoff = projectChatHandoff?.mode === context.mode ? projectChatHandoff : undefined
    if (!handoff && key === view?.key && context.owner === view.owner) {
      Object.assign(view,context)
      if (workspaceModes.has(view.mode)) syncConversation()
      return
    }
    const activateProject = key !== view?.key
    request++
    view = {...context,key}
    if (handoff) {
      projectChatHandoff = undefined
      if (handoff.openHistory && (view.mode === 'knowledge' || view.mode === 'browser')) {
        if (view.mode === 'browser') browserHistoryTab = view.tabId
        emit('knowledge-session-chat',{sessionId:view.owner})
      }
      selected = handoff.id && listed(handoff.id) ? {...makeEntry(),id:handoff.id} : undefined
      // Keep the previous per-mode chat in its own entry. This handoff is
      // visible only while this owner/tab remains on the newly selected app.
      publish()
    } else show(activateProject)
  }
  const changeFactory = event => {
    const {projectId = null, scope = 'draft', existing = false, keepCurrent = false, createSession = false,restoreSession} = event.detail ?? {}
    const previous = view?.mode === 'app-factory' ? selected : undefined
    if (previous && factory?.projectId === projectId && factory.scope===scope && previous.key === view.key && !keepCurrent && !restoreSession) {
      if (createSession && previous.failure) {loadFactory(previous);publish()}
      return
    }
    factory = {projectId,scope,existing,createSession,restoreSession}
    if (view?.mode !== 'app-factory') return
    const newKey = keyFor(view)
    const retain=keepCurrent && previous?.scope===scope
    if (retain && previous.key !== newKey) {
      entries.delete(previous.key)
      previous.key = newKey
      previous.projectId = projectId
      entries.set(newKey, previous)
    }
    view = {...view,key:newKey}
    request++
    show(!retain)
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
  // Only consider sessions allocated here, after another selection succeeds.
  // A generic blank row says nothing about the messages stored in the town.
  const reclaimOffice = async (id, entry) => {
    const check = entry.check = {}
    const eligible = () => {
      const {current,byId} = sessions.list.getSnapshot()
      if (disposed || newOfficeSessions.get(id) !== entry || entry.check !== check ||
          !current || current === id || !byId[current] || !listed(id) || !blank(id)) return false
      const title = byId[id].title?.trim()
      if (title && ![id,'新应用','新会话','New App','New session'].includes(title)) return false
      const input = inputFor(id)?.snapshot
      return !input?.draft && !input?.occurrences?.length && !input?.imageIds?.length
    }
    try {
      if (eligible() && await win.dshDesktop?.appFactoryOfficeSessionUnused?.(entry.projectId,id) === true && eligible())
        await workspaces.archiveSession(id)
    } catch {
      // A missing storage connection must never discard a session or block switching.
    } finally {
      if (entry.check === check && newOfficeSessions.get(id) === entry) newOfficeSessions.delete(id)
    }
  }
  const selectFactoryWorkspace = (sourceId,workspaceId) => {
    const source = selected
    if (!sourceId || source?.id !== sourceId || view?.mode !== 'app-factory' || !isCurrent(source) || !blank(sourceId))
      return Promise.reject(Error('当前对话已变化，请重新选择工作区。'))
    const original = workspaceOf(sourceId)
    if ((original === undefined ? source.workspaceId : original) === workspaceId) return Promise.resolve(sourceId)
    if (source.switching) return source.switching
    const target = source.replacement?.workspaceId === workspaceId ? source.replacement :
      {...makeEntry(),workspaceId,placeholder:true}
    source.replacement = target
    const ready = () => selected === source && isCurrent(source) && blank(sourceId)
    const transfer = async () => {
      const id = await allocate(target,false)
      if (!ready()) throw Error('当前对话已变化，原草稿已保留。')
      const draft = transferFactoryWorkspaceDraft(inputFor(sourceId),inputFor(id),{
        doc,win,isCurrent:()=>selected?.id===id && isCurrent(target)
      })
      let bound = false
      try {
        if (target.projectId) {
          await win.dshDesktop.appFactoryBindConversation(target.projectId,id)
          bound = true
        }
        if (!ready()) throw Error('当前对话已变化，原草稿已保留。')
        selectSession(target,id)
      } catch (failure) {
        draft.rollback()
        if (bound && selected === source && isCurrent(source))
          await win.dshDesktop.appFactoryBindConversation(target.projectId,sourceId)
        throw failure
      }
      const moved = draft.commit()
      if (moved && source.placeholder && blank(sourceId) && sessions.list.getSnapshot().current !== sourceId &&
          sessions.list.getSnapshot().byId[sourceId]?.title === '新应用')
        await workspaces.archiveSession(sourceId).catch(error)
      return id
    }
    source.switching = transfer().finally(()=>{source.switching = undefined})
    return source.switching
  }
  let newAttempt
  const start = async () => {
    if (!view || view.owner !== sessions.list.getSnapshot().current) return
    const current = selected
    if (current?.loading) return
    if (current?.failure) {loadFactory(current);publish();return}
    // Office messages are deliberately absent from the generic chat log.
    // An explicit + must still allocate a real, project-bound session.
    const office = view.mode === 'app-factory' && isOffice(factory)
    if (!office && (current ? blank(current.id) : view.vacant || view.pending)) {focus();return}
    const entry = (current ? current.next : view.next) ?? makeEntry()
    if (current) current.next = entry
    else view.next = entry
    const revision = request
    if (newAttempt?.entry === entry) return newAttempt.work
    const work = (async () => {
      const id = await allocate(entry)
      if (revision !== request || !isCurrent(entry)) return
      selectSession(entry,id)
      if (entry.mode === 'app-factory') emit('app-factory-new-chat',{sessionId:id})
      if (!office) focus()
    })()
    newAttempt = {entry,work}
    try {await work} finally {if (newAttempt?.entry === entry) newAttempt = undefined}
  }
  const openFactory = async event => {
    const {projectId,sessionId} = event.detail ?? {}
    if (!projectId || projectId !== factory?.projectId || view?.mode !== 'app-factory' || !listed(sessionId)) return
    event.preventDefault()
    const revision = ++request
    if (selected?.id === sessionId) {focus();return}
    const entry = makeEntry()
    // Keep the committed entry in the map until the requested session opens.
    entry.loading = true
    selected = entry
    publish()
    try {
      const ids = await win.dshDesktop.appFactoryConversations(projectId,available().map(row => row.id))
      if (!ids.includes(sessionId) || !isCurrent(entry) || revision !== request) return
      await binding(sessionId)
      if (isCurrent(entry) && revision === request) {selectSession(entry,sessionId);focus()}
    } catch (failure) { if (isCurrent(entry) && revision === request) error(failure) }
    finally {
      if (selected === entry && entry.loading && revision === request && isCurrent(entry)) show(false)
    }
  }
  const reset = () => {
    request++
    newOfficeSessions.clear()
    for (const entry of entries.values()) entry.pending?.dispose()
    entries.clear()
    selected = undefined
    projectChatHandoff = undefined
    browserHistoryTab = undefined
    factory = undefined
    view = undefined
    publish()
  }
  let historyRequest=0,surfaceChange=0
  const reopenHistory = event => {
    const id=event.detail?.sessionId, ticket=++historyRequest
    if(typeof id!=='string' || !win.dshDesktop?.appFactoryConversationLocation)return
    const prepared=event[Symbol.for('sherlock:history-opening-result')]
    // Native row selection and its close notification settle before we restore the app.
    queueMicrotask(async()=>{
      const revision=surfaceChange
      const current=()=>!disposed && historyRequest===ticket && surfaceChange===revision &&
        sessions.list.getSnapshot().current===id && listed(id)
      if(!current())return
      let restorePrepared=false, restored=false
      try {
        const result=prepared && await prepared
        if(prepared && result.mode!=='app-factory')return
        restorePrepared=!!prepared
        const location=prepared ? result.location : await win.dshDesktop.appFactoryConversationLocation(id)
        if(location && current()) restored=await win.dshDesktop.appFactoryRestoreConversation(id,location)
      } catch { /* An unavailable app leaves the selected native conversation open. */ }
      if(restorePrepared && current() && (restored===false || doc.body.dataset.workspaceSurface!=='app-factory'))
        emit('history-opening-settled',{sessionId:id,mode:'chat'})
    })
  }
  listen('resident-new-chat', event => {if(view){event.preventDefault();void start().catch(error)}})
  listen('workspace-new-session', ({detail: mode}) => {
    if (!workspaceModes.has(mode) || view?.mode !== mode || view.owner !== sessions.list.getSnapshot().current) return
    if (mode === 'app-factory') {void start().catch(error);return}
    // A list/detail workspace needs only a fresh composer. Allocate an id
    // on first send, leaving the open history and its messages untouched.
    if (doc.body.dataset.eworkActiveConversationMode !== mode) {focus();return}
    request++
    const saved = entries.get(view.key)
    if (saved?.id) saved.pending?.dispose()
    const entry = saved?.pending && !saved.id ? saved : addPending(makeEntry())
    entries.set(view.key, selected = entry)
    publish()
    focus()
  })
  listen('workspace-project-chat-handoff', ({detail}) => {
    const {sessionId,mode,conversationId} = detail ?? {}
    if (sessionId !== sessions.list.getSnapshot().current || !sessionId || !['chat','notes','research','spreadsheet','presentation','knowledge','browser','scheduled','integrations'].includes(mode)) return
    if (conversationId && conversationId !== sessionId &&
      (view?.owner !== sessionId || selected?.id !== conversationId || !listed(conversationId))) return
    projectChatHandoff = {owner:sessionId,mode,openHistory:conversationId === sessionId,
      id:conversationId === sessionId ? undefined : view?.owner === sessionId ? selected?.id : undefined}
    // Selecting the conversation already hosting the app does not remount the panel.
    if (view?.mode === mode && view.owner === sessionId && conversationId === sessionId) present({...view})
  })
  listen('app-factory-chat-scope',changeFactory)
  listen('app-factory-open-chat',openFactory)
  listen('workspace-surface-change',()=>{surfaceChange++;syncMessagingBinding()})
  listen('messaging-context-change',syncMessagingBinding)
  listen('messaging-ai-visibility',syncMessagingBinding)
  const refreshMessaging = win.setInterval?.(() => {
    if (messagingBinding) void bindMessaging(selected,undefined,true).catch(()=>{})
  }, 30000)
  cleanup.push(()=>win.clearInterval?.(refreshMessaging))

  listen('history-session-selected',reopenHistory)
  listen('search-session-opened',reopenHistory)
  listen('app-factory-chat-catalog-request',event => {
    event.preventDefault()
    emit('app-factory-chat-catalog',{requestId:event.detail?.requestId,entries:available()})
  })
  listen('knowledge-identity-changed',()=>{historyRequest++;reset()})
  listen('knowledge-account-changed',()=>{historyRequest++})
  const catalogChanged = () => {
    if (newOfficeSessions.size) {
      const {current,byId,phase} = sessions.list.getSnapshot()
      for (const [id,entry] of newOfficeSessions) {
        if (current === id) entry.check = undefined
        else if (!entry.check && current && byId[current] && phase !== 'pending' && workspaces.list.getSnapshot().phase !== 'pending')
          void reclaimOffice(id,entry)
      }
    }
    if (workspaceModes.has(view?.mode)) syncConversation()
    if (selected?.loading && factory && view?.mode === 'app-factory' &&
        sessions.list.getSnapshot().phase !== 'pending' && workspaces.list.getSnapshot().phase !== 'pending' && selected.waitCatalog) {
      selected.waitCatalog = false
      loadFactory(selected)
    }
  }
  cleanup.push(sessions.list.subscribe(catalogChanged), workspaces.list.subscribe(catalogChanged))
  return {
    present, start, selectFactoryWorkspace, snapshot:() => version, subscribe(fn){listeners.add(fn);return () => listeners.delete(fn)},
    read(mode,owner,tabId){return mode === view?.mode && owner === view?.owner && (mode !== 'messaging' || tabId === view?.tabId) ? selected : undefined},
    sessionFor(id){return id ? sessions.binding(id)?.session : undefined},
    hasChatHandoff(owner){return projectChatHandoff?.mode==='chat'&&projectChatHandoff.owner===owner&&!!projectChatHandoff.id||
      view?.mode==='chat'&&view.owner===owner&&!!selected?.id},
    active(mode){return mode === view?.mode ? selected?.id : undefined},
    modeFor(id){return id && selected?.id === id ? view?.mode : undefined},
    researchCanvasBinding(id){
      const owner=selected?.id===id&&view?.mode==='research'?view.owner:id
      if(!owner||owner===id)return {sessionId:id}
      const list=sessions.list.getSnapshot()
      if(list.current!==owner||![owner,id].every(key=>{
        const row=list.byId[key]
        return row&&!row.removed&&!row.parentId&&row.origin!=='subagent'&&!sessions.subagentAddress?.(key)&&isPrivate(key)
      }))throw Error('当前研究对话或画板已变化，请重新打开。')
      return {sessionId:owner,conversationId:id}
    },
    ownerFor(id,mode){return id && selected?.id === id && view?.mode === mode ? view.owner : id},
    input(mode){return mode === view?.mode && selected ? selected.id ? inputFor(selected.id) : selected.pending?.shell : undefined},
    dispose(){disposed = true;for(const off of cleanup)off?.();reset();listeners.clear()}
  }
}
