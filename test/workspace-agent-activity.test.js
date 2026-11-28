import { expect, it } from 'vitest'
import { workspaceAgentIsActive, workspaceAgentToolMatches } from '../scripts/lib/workspace-agent-activity.mjs'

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
  const active = (nodes, mode = 'spreadsheet', running = true) => workspaceAgentIsActive({
    openState: 'open', running, chat: {
      timeline: { current: { turn: 2 } },
      order: nodes.map((_, index) => index),
      nodes: new Map(nodes.entries())
    }
  }, mode, timeline => timeline.current)
  expect(active([old, streamed])).toBe(false)
  expect(active([old, streamed, inspecting, call(tool('web_search'))])).toBe(true)
  expect(active([old, stopped, updating])).toBe(true)
  expect(active([old, stopped])).toBe(false)
  expect(active([updating], 'notes')).toBe(false)
  expect(active([updating], 'spreadsheet', false)).toBe(false)
})
