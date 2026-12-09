import { expect, it, vi } from 'vitest'
import { createWorkspaceAgentGlow, workspaceAgentActivity, workspaceAgentToolMatches, workspaceAgentWorkbenchActive } from '../scripts/lib/workspace-agent-activity.mjs'

const tool = (name, args) => ({ name, argsRaw: JSON.stringify(args) })
const capability = name => tool('client_action', { capability: name })

it('recognizes workspace operations only in the owning mode', () => {
  for (const [mode, call] of [
    ['app-factory', tool('app_factory', { op: 'read_source' })],
    ['app-factory', tool('app_factory', { op: 'observe' })],
    ['app-factory', tool('app_factory', { op: 'patch' })],
    ['image-factory', tool('image_edit_layer')],
    ['image-factory', tool('image_generate')],
    ['spreadsheet', capability('spreadsheet.inspect')],
    ['presentation', capability('presentation.apply')],
    ['notes', capability('notes.blocks.apply')],
    ['research', capability('canvas.inspect')],
    ['research', tool('research_workbench_create')],
    ['browser', tool('browser_use')],
    ['knowledge', capability('knowledge.filter')]
  ]) {
    expect(workspaceAgentToolMatches(mode, call)).toBe(true)
    expect(workspaceAgentToolMatches('chat', call)).toBe(false)
  }
  expect(workspaceAgentToolMatches('notes', capability('notes.challenge.configure'))).toBe(false)
  expect(workspaceAgentToolMatches('notes', capability('presentation.apply'))).toBe(false)
  expect(workspaceAgentToolMatches('research', tool('web_search'))).toBe(false)
  expect(workspaceAgentToolMatches('research', tool('research_component_data', { action: 'templates' }))).toBe(false)
  expect(workspaceAgentToolMatches('knowledge', capability('knowledge.shared.search'))).toBe(false)
  expect(workspaceAgentToolMatches('app-factory', tool('app_factory', { op: 'repository' }))).toBe(false)
  expect(workspaceAgentToolMatches('app-factory', tool('app_factory'))).toBe(false)
})

it('uses only dispatched, unsettled tools in the active conversation turn', () => {
  const location = turn => ({ kind: 'step', turn: { turn } })
  const call = (root, turn = 2) => ({ kind: 'tool-call', location: location(turn), data: { root } })
  const inspecting = call(capability('spreadsheet.inspect'))
  const updating = call(capability('spreadsheet.apply'))
  const stopped = call({ kind: 'tool-result', isError: true, call: capability('spreadsheet.inspect') })
  const old = call(capability('spreadsheet.apply'), 1)
  const streamed = { kind: 'assistant-step', location: location(2), data: { blocks: [inspecting.data.root] } }
  const active = (nodes, mode = 'spreadsheet', running = true, request) => workspaceAgentActivity({
    openState: 'open', running, chat: {
      timeline: { current: { turn: 2 } },
      order: nodes.map((_, index) => index),
      nodes: new Map(nodes.entries())
    }
  }, mode, timeline => timeline.current, request)
  expect(active([old, streamed])).toBe(false)
  expect(active([old, streamed, inspecting, call(tool('web_search'))])).toBe(true)
  expect(active([old, stopped, updating])).toBe(true)
  expect(active([old, stopped])).toBe(false)
  expect(active([updating], 'notes')).toBe(false)
  expect(active([updating], 'spreadsheet', false)).toBe(false)
  const instant = call({ kind: 'tool-result', time: 1234, call: capability('spreadsheet.inspect') })
  expect(active([instant])).toBe(1234)
  expect(active([call({name:'parent',subCalls:[updating.data.root]})])).toBe(true)
  expect(active([streamed], 'research', true, () => true)).toBe(true)
  expect(active([call(tool('ask_user_question'))], 'research', true, () => true)).toBe(false)
  const submitted = call({ kind:'tool-result', time:2345, call:tool('research_workbench_create') })
  expect(active([submitted], 'research', true, () => true)).toBe(2345)
})

it('keeps workbench generation active through delivery and parallel canvas jobs', () => {
  const card = generationStatus => ({ workbenchId: 'plan', generationStatus })
  expect(workspaceAgentWorkbenchActive({ kind:'workbench', state:'syncing' }, [])).toBe(true)
  expect(workspaceAgentWorkbenchActive(null, [card('completed'), card('retrying')])).toBe(true)
  expect(workspaceAgentWorkbenchActive(null, [card('completed'), card('failed')])).toBe(false)
  expect(workspaceAgentWorkbenchActive({ kind:'workbench', state:'stopped' }, [{generationStatus:'running'}])).toBe(false)
 const placeholder = { id:'hwb:demo:overview:quote', workbenchId:'hwb:demo:overview', generationStatus:'queued' }
 expect(workspaceAgentWorkbenchActive(null, [placeholder], true)).toBe(true)
 expect(workspaceAgentWorkbenchActive(null, [placeholder], false)).toBe(false)
 expect(workspaceAgentWorkbenchActive(null, [placeholder])).toBe(false)
 expect(workspaceAgentWorkbenchActive(null, [{ ...placeholder, generationTaskId:'real-child' }], false)).toBe(true)
})

it('holds brief operations, coalesces successive calls and clears immediately on navigation', () => {
  vi.useFakeTimers()
  try {
    const phases = []
    const glow = createWorkspaceAgentGlow(phase => phases.push(phase))
    glow.update(true)
    glow.update(false)
    vi.advanceTimersByTime(1800)
    expect(phases).toEqual(['active'])
    glow.update(true)
    vi.advanceTimersByTime(1200)
    glow.update(false)
    vi.advanceTimersByTime(779)
    expect(phases).toEqual(['active'])
    vi.advanceTimersByTime(1)
    expect(phases).toEqual(['active', 'settling'])
    vi.advanceTimersByTime(480)
    expect(phases).toEqual(['active', 'settling', null])
    glow.update(true)
    glow.update(false)
    glow.reset()
    vi.advanceTimersByTime(5000)
    expect(phases).toEqual(['active', 'settling', null, 'active', null])
  } finally { vi.useRealTimers() }
})
