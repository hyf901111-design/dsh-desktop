import { patchSessionLogArchive } from './session-log-archive.mjs'
import { patchArchiveUI, updateArchiveDescription } from './workspace-session-archive-ui.mjs'

// The native archive list is the sidebar exclusion set. Deleted conversations stay
// excluded for legacy clients. Only archived ids without a tombstone are restorable.
function registryMutation(sessionId, action = "archive") {
  return this.enqueueOperation(async () => {
    const state = this.requireState()
    const archived = state.archivedSessionIds.includes(sessionId)
    const deleted = this.deletedSessionIds.includes(sessionId)
    if (deleted) {
      if (action === "restore") throw new WorkspaceUnknownSessionError(sessionId)
      return
    }
    if (action === "delete") {
      if (!archived && !await this.sessionKnown(sessionId)) throw new WorkspaceUnknownSessionError(sessionId)
      await this.setState({ ...state,
        archivedSessionIds: archived ? state.archivedSessionIds : [...state.archivedSessionIds, sessionId],
        deletedSessionIds: [...this.deletedSessionIds, sessionId]
      })
      return
    }
    if (action === "restore" && !archived) return
    let next
    const plan = headers => {
      if (action === "restore") {
        next = state.archivedSessionIds.filter(id => id !== sessionId)
        return new Map([[sessionId, false]])
      }
      const known = new Map(headers.map(header => [header.id, header]))
      for (const live of this.ctx.get("sessions")?.list() ?? []) known.set(live.id, live.header)
      if (!archived && !known.has(sessionId)) throw new WorkspaceUnknownSessionError(sessionId)
      const children = new Map()
      for (const { id, parentSession } of known.values()) {
        if (parentSession === undefined) continue
        if (!children.has(parentSession)) children.set(parentSession, [])
        children.get(parentSession).push(id)
      }
      const subtree = new Set([sessionId])
      for (const id of subtree) for (const child of children.get(id) ?? []) subtree.add(child)
      const deletedIds = new Set(this.deletedSessionIds)
      const locations = new Map()
      for (const id of subtree) if (!deletedIds.has(id)) locations.set(id, true)
      next = [...new Set([...state.archivedSessionIds, ...locations.keys()])]
      return locations
    }
    const commit = () => this.setState({ ...state, archivedSessionIds: next })
    const store = this.ctx.sessionPersistence
    if (store.changeLogLocations) await store.changeLogLocations(plan, commit)
    else {
      plan(await store.list())
      await commit()
    }
  })
}

export const sessionManagementTargets = {
  persistence: 'dsh-session-persistence-jsonl/lib/index.js',
  registry: 'dsh-workspace/lib/index.js',
  invariant: 'dsh-workspace/lib/invariant.js',
  host: 'dsh-host-apiproxy/lib/index.js',
  connection: 'dsh-client-connection/lib/client.js',
  runtime: 'dsh-client-runtime/lib/client.js',
  settings: 'dsh-client-ui-settings-general/lib/client.js',
  ui: 'dsh-client-ui-workspace/lib/client.js'
}

export function patchWorkspaceSessionManagement(source, part) {
  if (part === 'persistence') return patchSessionLogArchive(source)
  const marker = '/* odyssey:workspace-session-management:' + part + ' */'
  const version = part === 'ui' ? '/* odyssey:archive-settings:v2 */' : marker
  const registryVersion = '/* odyssey:archive-registry:v2 */'
  if (part === 'ui' && source.includes(version)) return updateArchiveDescription(source)
  if (source.includes(part === 'registry' ? registryVersion : version)) return source
  function replace(before, after, count = 1) {
    if (source.split(before).length !== count + 1) throw Error(part + ' session management anchor drifted: ' + before)
    source = source.split(before).join(after)
  }
  if (part === 'registry') {
    const initialized = 'if (!this.state.initialized) {'
    replace(initialized, `const store = this.ctx.sessionPersistence;
      const headers = store.changeLogLocations ? await store.changeLogLocations(stored => {
        const archived = new Set(this.state.archivedSessionIds);
        const deleted = new Set(this.deletedSessionIds);
        const desired = new Map([...archived].filter(id => !deleted.has(id)).map(id => [id, true]));
        for (const header of stored) if (!archived.has(header.id)) desired.set(header.id, false);
        return desired;
      }) : undefined;
      ${initialized}`, 1)
    replace('const headers = await this.ctx.sessionPersistence.list();\n\t\t\tawait this.replaceHeaderIndex(headers);', 'const initial = headers ?? await store.list();\n\t\t\tawait this.replaceHeaderIndex(initial);')
    replace('await this.bootstrap(headers);', 'await this.bootstrap(initial);')
    replace('else if (this.table.size > 0) await this.replaceHeaderIndex(await this.ctx.sessionPersistence.list());', 'else if (this.table.size > 0) await this.replaceHeaderIndex(headers ?? await store.list());')
    if (source.includes(marker)) {
      const start = source.indexOf(' archiveSession(sessionId, action')
      const end = source.indexOf('\n\t/**', start)
      if (start < 0 || end < start) throw Error('Missing previous registry archive method')
      replace(source.slice(start, end), ' ' + registryMutation.toString().replace('function registryMutation', 'archiveSession'))
      return source + '\n' + registryVersion + '\n'
    }
  }
  if (part === 'registry' || part === 'invariant') {
    const schema = 'archivedSessionIds: z.array(z.string().transform(SessionId)).default([]),'
    replace(schema, schema + '\n deletedSessionIds: z.array(z.string().transform(SessionId)).default([]),')
    if (part === 'registry') {
      const start = source.indexOf('\n\tarchiveSession(sessionId) {')
      const end = source.indexOf('\n\t/**', start)
      if (start < 0 || end < start) throw Error('Missing registry archive method')
      replace(source.slice(start, end), '\n get deletedSessionIds() { return this.requireState().deletedSessionIds ?? []; }\n ' +
        registryMutation.toString().replace('function registryMutation', 'archiveSession'))
      // Native bootstrap, reorder and recovery rebuild global state explicitly.
      replace('archivedSessionIds: state.archivedSessionIds\n', 'deletedSessionIds: state.deletedSessionIds, archivedSessionIds: state.archivedSessionIds\n', 5)
    }
  } else if (part === 'host' || part === 'connection') {
    const schema = part === 'host' ? 'z$1.' : ''
    const field = 'archivedSessionIds: ' + schema + 'array(sessionIdSchema)'
    replace(field, field + ', deletedSessionIds: ' + schema + 'array(sessionIdSchema).optional()', 3)
    if (part === 'host') {
      replace('const workspaceArchiveSessionRequestSchema = z$1.object({ sessionId: sessionIdSchema });',
        'const workspaceArchiveSessionRequestSchema = z$1.object({ sessionId: sessionIdSchema, action: z$1.enum(["archive", "restore", "delete"]).optional() });')
      replace('await ctx.workspaceRegistry.archiveSession(sessionId);', `const action = request.payload.action;
          const agent = ctx.agents.get(sessionId);
          if (action === "delete" && (agent?.status === "running" || agent?.inbox?.nextTurn?.length || agent?.inbox?.nextStep?.length))
            return err(request, { code: "internal", message: "session-busy", details: {} });
          await ctx.workspaceRegistry.archiveSession(sessionId, action);`)
      replace('archivedSessionIds: [...ctx.workspaceRegistry.archivedSessionIds]', 'archivedSessionIds: [...ctx.workspaceRegistry.archivedSessionIds], deletedSessionIds: [...ctx.workspaceRegistry.deletedSessionIds]', 2)
      replace('let archivedSessionIds = ctx.workspaceRegistry.archivedSessionIds;', 'let archivedSessionIds = ctx.workspaceRegistry.archivedSessionIds;\n let deletedSessionIds = new Set(ctx.workspaceRegistry.deletedSessionIds);')
      replace('if (state.archivedSessionIds.length !== archivedSessionIds.length', `if (state.deletedSessionIds.length !== deletedSessionIds.size || state.archivedSessionIds.length !== archivedSessionIds.length`)
      replace('archivedSessionIds = state.archivedSessionIds;', `for (const id of state.deletedSessionIds) {
                  if (!deletedSessionIds.has(id)) queue.push(frame({ type: "host/session-removed", sessionId: id }));
                }
                deletedSessionIds = new Set(state.deletedSessionIds);
                archivedSessionIds = state.archivedSessionIds;`)
      replace('archivedSessionIds: [...state.archivedSessionIds]', 'archivedSessionIds: [...state.archivedSessionIds], deletedSessionIds: [...deletedSessionIds]')
      const checkDeleted = 'if (request.payload.sessionId && ctx.workspaceRegistry?.deletedSessionIds?.includes(request.payload.sessionId)) return err(request, {code: "session-not-found", message: "Session deleted", details: {sessionId: request.payload.sessionId}});'
      const createId = 'const sessionId = request.payload.sessionId ?? `session-${randomUUID()}`;'
      replace(createId, checkDeleted + '\n' + createId)
      for (const method of ['history', 'fork', 'prompt']) {
        const head = 'async ' + method + '(request) {'
        replace(head, head + '\n' + checkDeleted)
      }
      // Both catalog and content search consume this baseline.
      replace('items.sort((a, b) => b.updatedAt - a.updatedAt);\n\t\treturn items;', 'items.sort((a, b) => b.updatedAt - a.updatedAt);\n const deleted = new Set(ctx.workspaceRegistry?.deletedSessionIds);\n return items.filter(item => !deleted.has(item.sessionId));')
      replace('items: scoped ? await sessionIdentitySummaries(request.payload, signal) :', 'items: scoped ? (await sessionIdentitySummaries(request.payload, signal)).filter(item => !ctx.workspaceRegistry?.deletedSessionIds?.includes(item.sessionId)) :')
    }
  } else if (part === 'runtime') {
    replace('archivedSessionIds = [];', 'deletedSessionIds = [];\n supportsSessionManagement = false;\n archiveFrameGeneration = 0;\n archivedSessionIds = [];')
    replace('async archiveSession(sessionId) {', 'async archiveSession(sessionId, action = "archive") {', 2)
    replace('const { result } = await this.api.workspace.archiveSession({ sessionId });', `if (action !== "archive" && !this.supportsSessionManagement) throw Error("session-management-unavailable");
        const generation = this.archiveFrameGeneration;
        const { result } = await this.api.workspace.archiveSession({ sessionId, action });`)
    replace('if (result.ok) this.installArchived(', 'if (result.ok && generation === this.archiveFrameGeneration) this.installArchived(')
    replace('if (envelope.payload.type === "host/archived-sessions-changed") this.installArchived(envelope.payload.archivedSessionIds);',
      'if (envelope.payload.type === "host/archived-sessions-changed") { this.archiveFrameGeneration++; this.installArchived(envelope.payload.archivedSessionIds); }')
    replace('this.manager.archiveSession(sessionId);', 'this.manager.archiveSession(sessionId, action);')
    replace('this.installArchived(result.value.archivedSessionIds)', 'this.installArchived(result.value.archivedSessionIds, result.value.deletedSessionIds)', 2)
    replace('this.installArchived(envelope.payload.archivedSessionIds)', 'this.installArchived(envelope.payload.archivedSessionIds, envelope.payload.deletedSessionIds)')
    replace('installArchived(archivedSessionIds) {', `installArchived(archivedSessionIds, deleted) {
        this.supportsSessionManagement = Array.isArray(deleted);
        const deletedSessionIds = deleted ?? [];
        const sameDeleted = deletedSessionIds.length === this.deletedSessionIds.length && deletedSessionIds.every((id, i) => id === this.deletedSessionIds[i]);`)
    replace('if (archivedSessionIds.length === this.archivedSessionIds.length', 'if (sameDeleted && archivedSessionIds.length === this.archivedSessionIds.length')
    replace('this.archivedSessionIds = [...archivedSessionIds];', 'this.deletedSessionIds = [...deletedSessionIds];\n this.archivedSessionIds = [...archivedSessionIds];')
    for (const value of ['this.archivedSessionIds', '[]', 'workspace.archivedSessionIds']) {
      replace('archivedSessionIds: ' + value + ',', 'deletedSessionIds: ' + value.replace('archivedSessionIds', 'deletedSessionIds') + ', archivedSessionIds: ' + value + ',')
    }
  } else if (part === 'ui') {
    patchArchiveUI(replace, source, source.includes(marker))
  } else if (part === 'settings') {
    const about = 'const showAbout = () => openSection("about");'
    replace(about, about + '\n const showArchive = () => openSection("session-archive"); document.addEventListener("ework-open-session-archive", showArchive);')
    replace('return () => document.removeEventListener("ework-open-about", showAbout);',
      'return () => { document.removeEventListener("ework-open-about", showAbout); document.removeEventListener("ework-open-session-archive", showArchive); };')
    replace('function navIcon(id) {', 'function navIcon(id) { if (id === "session-archive") return react.createElement(_deepseek_ai_dsh_client_ui_primitives.IconArchiveOutline20, { className:SettingsRoot_module_css_default.navIcon, size:16 });')
  } else throw Error('Unknown workspace patch target ' + part)
  if (part === 'registry') source += '\n' + registryVersion
  if (part === 'ui') source = updateArchiveDescription(source)
  return source + '\n' + version + '\n'
}
