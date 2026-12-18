import { randomUUID } from 'node:crypto'

// The editor and the model picker mount independently. Reading a journal
// doesn't require a live agent. Writing needs the ordinary host resume path.
export async function existingOfficeSession(ctx, id, noun, readOnly = false) {
  const unavailable = () => { throw Error(noun + '会话不可用。') }
  const deleted = () => ctx.workspaceRegistry?.deletedSessionIds?.includes(id)
  if (typeof id !== 'string' || !id || id.length > 256 || deleted()) unavailable()
  let session = ctx.sessions.get(id)
  if (!session && readOnly) {
    const stored = await ctx.sessionPersistence?.inspect(id).catch(() => undefined)
    session = ctx.sessions.get(id)
    if (!session && stored?.meta?.id === id && stored.meta.cwd && Array.isArray(stored.events))
      session = { id, header: stored.meta, events: stored.events }
  } else if (!session && ctx.apiProxy?.sessions?.models) {
    // models resolves an existing agent without creating a replacement or sending a prompt.
    await ctx.apiProxy.sessions.models({ rpcId:randomUUID(), payload:{sessionId:id} })
    session = ctx.sessions.get(id)
  }
  if (!session || session.header?.origin === 'subagent' || deleted()) unavailable()
  return session
}
