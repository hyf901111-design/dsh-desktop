import { firstResearchSidebarTitle } from '../../src/shared/research-session-projection.mjs'

// Each derivation asks the host again so a revoked shared board never reuses a
// prior account's title. Local storage supplies only fields the host lacks.
function withWorkspaceResearchPresence(list, archivedIds, project) {
  const previous = workspaceResearchProjections
  workspaceResearchProjections = undefined
  try {
    const storage = window.dshDesktop?.researchCanvasStorage
    if (typeof storage?.sidebarProjections === 'function') {
      const archived = new Set(archivedIds)
      const candidates = list.ids.filter(id => {
        const session = list.byId[id]
        return session?.blank && session.origin !== 'subagent' && !archived.has(id)
      })
      if (candidates.length) {
        const projections = new Map()
        for (let i = 0; i < candidates.length; i += 256) {
          const batch = candidates.slice(i, i + 256)
          const rows = storage.sidebarProjections(batch)
          if (Array.isArray(rows) && rows.length === batch.length) {
            for (let j = 0; j < rows.length; j++) {
              if (Array.isArray(rows[j]) && rows[j].length === 3) projections.set(batch[j], rows[j])
            }
          }
        }
        workspaceResearchProjections = projections
      }
    }
  } catch { /* An older host still supports the original field reads. */ }
  try { return project() } finally { workspaceResearchProjections = previous }
}

function workspaceProjectedState(id, parts, includeTitle) {
  function legacy(prefix) {
    try { return localStorage.getItem(prefix + id) } catch { return null }
  }
  function title(index, kind) {
    if (parts[index] === null) {
      const raw = legacy('sherlock.research.canvas.' + kind + '.v1:')
      try { parts[index] = raw === null ? false : workspaceResearchNodeTitle(JSON.parse(raw)) }
      catch { parts[index] = false }
    }
    return parts[index]
  }
  if (parts[0] === null) parts[0] = legacy('sherlock.research.session-engaged.v1:') === '1'
  if (parts[0] && !includeTitle) return {engaged:true,title:''}
  const file = title(1,'files')
  const first = typeof file === 'string' ? file : title(2,'artifacts')
  return {engaged:parts[0] || typeof first === 'string',title:typeof first === 'string' ? first : ''}
}

export function patchWorkspaceResearchPresence(source) {
  const state = 'function researchSessionState(sessionId, includeTitle = true) {'
  if (!source.includes(state) || source.includes('let workspaceResearchProjections;')) return source
  const previous = source.indexOf('let workspaceMissingResearch;')
  if (previous >= 0) {
    const at = source.indexOf(state, previous)
    const tail = '      } catch {}\n    }'
    const end = source.indexOf(tail, at)
    if (at < 0 || end < 0) throw Error('Previous workspace research projection changed')
    source = source.slice(0,previous) + state + source.slice(end + tail.length)
  }
  source = source.replace(state, () => 'let workspaceResearchProjections;\nconst workspaceResearchNodeTitle=' +
    firstResearchSidebarTitle.toString() + ';\n' + withWorkspaceResearchPresence.toString() + '\n' + workspaceProjectedState.toString() + '\n' +
    state + '\n    const projection = workspaceResearchProjections?.get(sessionId);\n    if (projection) return workspaceProjectedState(sessionId, projection, includeTitle);')
  for (const [name, parameters] of [
    ['deriveGroups', 'list, workspaces, archivedSessionIds, view'],
    ['deriveFlat', 'list, archivedSessionIds']
  ]) {
    const signature = 'function ' + name + '(' + parameters + ') {'
    if (source.includes('function ' + name + 'WithResearch(')) continue
    if (source.split(signature).length !== 2) throw Error('Workspace research presence signature changed: ' + name)
    source = source.replace(signature, signature + '\nreturn withWorkspaceResearchPresence(list, archivedSessionIds, () => ' +
      name + 'WithResearch(' + parameters + '));\n}\nfunction ' + name + 'WithResearch(' + parameters + ') {')
  }
  return source
}
