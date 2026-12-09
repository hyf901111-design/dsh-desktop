// Runs in the native sidebar's world. Keep the actual workspace visible while
// its owner saves, permissions resolve and an empty conversation is selected.
export function createWorkspaceConversationExit(ctx, currentProject) {
  let active
  const begin = (create, project, isLatest) => {
    active?.abort()
    const doc = document, win = window, body = doc.body
    const source = () => JSON.stringify([body.dataset.workspaceSurface, body.dataset.eworkSpreadsheetSession, body.dataset.eworkPresentationSession])
    if (!body.dataset.workspaceSurface && !body.dataset.eworkSpreadsheetSession && !body.dataset.eworkPresentationSession)
      return !!doc.querySelector('[data-workspace-conversation-covered]')
    const origin = source(), before = ctx.sessions.list.getSnapshot().current, originalProject = currentProject()
    const requestId = win.crypto.randomUUID(), controller = new win.AbortController()
    const {signal} = controller
    const owns = () => !signal.aborted && isLatest() && source() === origin &&
      ctx.sessions.list.getSnapshot().current === before && currentProject() === originalProject
    let saved, committing = false
    const flush = new Promise(resolve => { saved = resolve })
    const abort = () => controller.abort()
    const reply = event => { if (event.detail?.requestId === requestId) saved(event.detail) }
    doc.addEventListener('sherlock:conversation-exit-saved',reply,{signal})
    signal.addEventListener('abort',()=>saved({ok:false}),{once:true})
    const request = new win.CustomEvent('sherlock:conversation-exit-save',{detail:{requestId},cancelable:true})
    if (doc.dispatchEvent(request)) { abort(); return false }
    active = controller
    const showError = error => {
      const status = doc.querySelector('[data-navigation-status]')
      if (status) status.textContent = error instanceof Error ? error.message : String(error)
    }
    const timer = win.setTimeout(()=>{
      if (owns()) showError('当前工作区仍在等待保存或切换，请重试。')
      abort()
    },30000)
    const otherNavigation = event => {
      if (event.target?.closest?.('[data-dsh-sidebar-root] button,[data-dsh-sidebar-root] [role=row],[data-conversation-view-id],[data-workspace-native-view],.workspace-back-button,.VOzbGW_trigger')) abort()
    }
    doc.addEventListener('click',otherNavigation,{capture:true,signal})
    // A new edit supersedes the navigation's saved draft while the target opens.
    const edit = event => {
      if(event.target?.closest?.('[data-workspace-surface]:not(body),[data-ework-spreadsheet-view],[data-ework-presentation-view]')) abort()
    }
    for (const type of ['pointerdown','keydown','input']) doc.addEventListener(type,edit,{capture:true,signal})
    for (const name of ['sherlock:workspace-surface-change','sherlock:history-session-selected','sherlock:search-session-opened','sherlock:image-factory-reset'])
      doc.addEventListener(name,abort,{signal})
    ;(async()=>{
      const result = await flush
      if (!owns()) return
      if (!result.ok) throw Error(result.error || '未能保存当前工作区。')
      let sessionId
      if (create && project === null) {
        const cwd = await win.dshDesktop.standaloneConversationDirectory()
        if (!owns()) return
        sessionId = await ctx.sessions.create({cwd})
      } else if (create) {
        const workspaces = ctx.workspaces.list.getSnapshot()
        project ??= workspaces.items.find(item=>item.sessionIds.includes(before))?.workspaceId ?? workspaces.recentWorkspaceId
        if (project !== undefined) {
          const permissions = win[Symbol.for('sherlock:conversation-permission-default')]
          const allows = await permissions?.prepareReuse()
          if (!owns()) return
          sessionId = await ctx.workspaces.connectWorkspace(project,id=>win[Symbol.for('sherlock:initial-chat-reuse')]?.canReuse(id)===true,allows)
          if (!sessionId) return
        }
      }
      if (!owns()) return
      committing = true
      abort()
      doc.dispatchEvent(new win.CustomEvent('sherlock:sidebar-home-opened',{detail:{conversationTarget:sessionId??null}}))
      try {
        if (sessionId) {
          win.dispatchEvent(new win.CustomEvent('sherlock:conversation-initial-chat',{detail:{sessionId,newChat:true}}))
          ctx.sessions.open(sessionId)
          if (project!=null && !ctx.workspaces.list.getSnapshot().items.find(item=>item.workspaceId===project)?.sessionIds.includes(sessionId))
            void ctx.workspaces.refresh().catch(error=>console.warn('Workspace refresh failed:',error))
        } else ctx.sessions.clear()
      } catch (error) {
        doc.dispatchEvent(new win.CustomEvent('sherlock:conversation-exit-failed'))
        throw error
      }
    })().catch(error=>{
      if (active!==controller || !isLatest() || signal.aborted && !committing) return
      showError(error)
      console.warn('Conversation navigation failed:', error)
    }).finally(()=>{win.clearTimeout(timer);abort();if(active===controller)active=undefined})
    return true
  }
  return begin
}
