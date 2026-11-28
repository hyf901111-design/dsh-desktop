export function workspaceAgentToolMatches(mode, tool) {
  const name = tool.name
  if (mode === 'browser') return name === 'browser_use'
  if (mode === 'image-factory') return name === 'image_generate' || name === 'image_edit_layer'
  if (mode === 'research' && /^research_(canvas_(inspect|apply|undo|use|update_market)|workbench_create)$/.test(name)) return true
  const factory = mode === 'app-factory' && name === 'app_factory'
  const canvasData = mode === 'research' && name === 'research_component_data'
  if (!factory && !canvasData && name !== 'client_action') return false

  let args
  try { args = JSON.parse(tool.argsRaw) } catch { return false }
  if (factory) {
    return ['read_source', 'save', 'patch', 'edit_mark', 'import', 'import_asset', 'import_model', 'deploy', 'observe', 'click', 'select', 'input'].includes(args?.op)
  }
  if (canvasData) return ['list', 'bind', 'refresh', 'configure'].includes(args?.action)
  const capability = args?.capability
  if (typeof capability !== 'string') return false
  if (mode === 'research') return capability.startsWith('canvas.')
  if (mode === 'knowledge') return /^knowledge\.(inspect|filter(\.undo)?|file\.(read|organize)|markdown\.(inspect|save))$/.test(capability)
  return ['notes', 'spreadsheet', 'presentation'].includes(mode) && capability.startsWith(mode + '.')
}

export function workspaceAgentIsActive(session, mode, currentTurn) {
  if (!mode || !session?.running || session.openState !== 'open') return false
  const chat = session.chat
  const turn = currentTurn(chat.timeline)?.turn
  if (turn == null) return false
  for (let index = chat.order.length - 1; index >= 0; index--) {
    const node = chat.nodes.get(chat.order[index])
    if (node?.kind !== 'tool-call' || (node.location?.turn?.turn ?? node.data?.turn) !== turn) continue
    const root = node.data?.root
    // The projector replaces the dispatched call with a tool-result once it settles.
    if (root && typeof root === 'object' && !('kind' in root) && workspaceAgentToolMatches(mode, root)) return true
  }
  return false
}
