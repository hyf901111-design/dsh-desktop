import {isResearchGenerationActive} from '../../src/shared/research-generation-activity.mjs'

export function isNoteWorkspaceOperation(capability) {
  return typeof capability === 'string' &&
    capability.startsWith('notes.') && capability !== 'notes.challenge.configure'
}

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
  if (mode === 'notes') return isNoteWorkspaceOperation(capability)
  return ['spreadsheet', 'presentation'].includes(mode) && capability.startsWith(mode + '.')
}

export function workspaceAgentActivity(session, mode, currentTurn, isWorkbenchRequest) {
  if (!mode || !session?.running || session.openState !== 'open') return false
  const chat = session.chat
  const turn = currentTurn(chat.timeline)?.turn
  if (turn == null) return false
  let lastReceipt = 0, submittedWorkbench = false, waitingForUser = false
  for (let index = chat.order.length - 1; index >= 0; index--) {
    const node = chat.nodes.get(chat.order[index])
    if (node?.kind !== 'tool-call' || (node.location?.turn?.turn ?? node.data?.turn) !== turn) continue
    const pending = [node.data?.root]
    while (pending.length) {
      const root = pending.pop()
      if (!root || typeof root !== 'object') continue
      const settled = root.kind === 'tool-result'
      const call = settled ? root.call : root
      if (settled && call?.name === 'research_workbench_create') submittedWorkbench = true
      if (!settled && /^(ask_user_question|request_user_input)$/.test(call?.name)) waitingForUser = true
      if (call && workspaceAgentToolMatches(mode, call)) {
        if (!('kind' in root)) return true
        // A very fast local operation may dispatch and settle in one renderer update.
        if (settled && !root.isError && !root.error && Number.isFinite(root.time)) lastReceipt = Math.max(lastReceipt, root.time)
      }
      if (Array.isArray(root.subCalls)) {
        for (const child of root.subCalls) if (!settled || child.kind === 'tool-result') pending.push(child)
      }
    }
  }
  if (mode === 'research' && !submittedWorkbench && !waitingForUser && isWorkbenchRequest?.(chat, turn)) return true
  return lastReceipt || false
}

export function workspaceAgentWorkbenchActive(intent, artifacts, replayPlaying) {
  return (intent?.kind === 'workbench' && ['dealing', 'syncing'].includes(intent.state)) ||
    artifacts.some(node => node.workbenchId && isResearchGenerationActive(node, replayPlaying))
}

/**
 * Coalesce short operations and publish when the workspace effect can fade.
 * @param {(phase: 'active' | 'settling' | null) => void} publish
 */
export function createWorkspaceAgentGlow(publish) {
  let phase = null, startedAt = 0
  let timer
  const change = (/** @type {'active' | 'settling' | null} */ next) => {
    if (phase !== next) { phase = next; publish(next) }
  }
  const cancel = () => { clearTimeout(timer); timer = undefined }
  const settle = () => {
    if (phase !== 'active') return
    cancel()
    change('settling')
    timer = setTimeout(() => { timer = undefined; change(null) }, 480)
  }
  return {
    update(/** @type {boolean} */ active) {
      if (active) {
        cancel()
        if (phase !== 'active') { startedAt = Date.now(); change('active') }
      } else if (phase === 'active' && timer === undefined) {
        timer = setTimeout(settle, Math.max(780, 2200 - (Date.now() - startedAt)))
      }
    },
    settle,
    reset() { cancel(); change(null) }
  }
}

export function useWorkspaceAgentGlow(scope, activity) {
  const [visible, setVisible] = react.useState(null)
  const owner = react.useRef(null)
  react.useLayoutEffect(() => {
    let mounted = true
    const glow = createWorkspaceAgentGlow(phase => { if (mounted) setVisible(phase ? {scope, phase} : null) })
    owner.current = {glow, enteredAt: Date.now()}
    setVisible(null)
    return () => { mounted = false; glow.reset() }
  }, [scope])
  react.useLayoutEffect(() => {
    const {glow, enteredAt} = owner.current
    if (typeof activity === 'number' && activity >= enteredAt && Date.now() - activity < 2200) glow.update(true)
    glow.update(!!scope && activity === true)
  }, [scope, activity])
  return scope && visible?.scope === scope ? visible.phase : undefined
}
