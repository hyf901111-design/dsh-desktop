const replayTools = new WeakMap()

// Only an admitted in-process replay can select its fixed tools. Saved
// metadata, model names, and user text cannot establish this scope.
export function registerHomeGuideReplayTools(agent, names) {
  const allowed = new Set(names)
  replayTools.set(agent, allowed)
  return () => { if (replayTools.get(agent) === allowed) replayTools.delete(agent) }
}

export function homeGuideReplayTools(agent) {
  return replayTools.get(agent)
}

/**
 * The native composer and session.prompt both check the current session model
 * before an Agent request reaches the replay adapter.
 */
export function presentHomeGuideReplayRoute(ctx, run, provider, maxTokens) {
  const session = run.agent.session
  const previous = session.requestHeader()
  session.append('request/header', {
    header: { ...previous, config: { provider, model: 'v1', maxTokens } },
    reason: previous ? 'change' : 'initial'
  })
  notifyModelDirectory(ctx)
}

export function notifyModelDirectory(ctx) {
  ctx.llm.emitAdaptersUpdated?.()
}
