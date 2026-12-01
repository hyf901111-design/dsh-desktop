// The scope lasts for one synchronous list derivation. Other projections, document
// writes and account switches always get a fresh answer from the desktop host.
function withWorkspaceResearchPresence(list, archivedIds, project) {
  const previous = workspaceMissingResearch
  workspaceMissingResearch = undefined
  try {
    const storage = window.dshDesktop?.researchCanvasStorage
    if (typeof storage?.missingSessions === 'function') {
      const archived = new Set(archivedIds)
      const candidates = list.ids.filter(id => {
        const session = list.byId[id]
        return session?.blank && session.origin !== 'subagent' && !archived.has(id)
      })
      if (candidates.length > 8) {
        workspaceMissingResearch = new Set()
        for (let i = 0; i < candidates.length; i += 256) {
          const absent = storage.missingSessions(candidates.slice(i, i + 256))
          if (Array.isArray(absent)) for (const id of absent) workspaceMissingResearch.add(id)
        }
      }
    }
  } catch {
    workspaceMissingResearch = undefined
  }
  try { return project() } finally { workspaceMissingResearch = previous }
}

export function patchWorkspaceResearchPresence(source) {
  const state = 'function researchSessionState(sessionId, includeTitle = true) {'
  // Some workspace source fixtures only contain the unrelated sections they exercise.
  if (!source.includes(state) || source.includes('let workspaceMissingResearch;')) return source
  source = source.replace(state, 'let workspaceMissingResearch;\n' + withWorkspaceResearchPresence.toString() + '\n' + state + `
    if (workspaceMissingResearch?.has(sessionId)) {
      try {
        if (localStorage.getItem('sherlock.research.session-engaged.v1:' + sessionId) === null &&
            localStorage.getItem('sherlock.research.canvas.files.v1:' + sessionId) === null &&
            localStorage.getItem('sherlock.research.canvas.artifacts.v1:' + sessionId) === null) {
          return { engaged: false, title: "" };
        }
      } catch {}
    }`)
  for (const [name, parameters] of [
    ['deriveGroups', 'list, workspaces, archivedSessionIds, view'],
    ['deriveFlat', 'list, archivedSessionIds']
  ]) {
    const signature = 'function ' + name + '(' + parameters + ') {'
    if (source.split(signature).length !== 2) throw Error('Workspace research presence signature changed: ' + name)
    source = source.replace(signature, signature + '\nreturn withWorkspaceResearchPresence(list, archivedSessionIds, () => ' +
      name + 'WithResearch(' + parameters + '));\n}\nfunction ' + name + 'WithResearch(' + parameters + ') {')
  }
  return source
}
