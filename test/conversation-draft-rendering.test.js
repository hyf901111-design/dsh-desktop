import { createRequire } from 'node:module'
import { expect, it, vi } from 'vitest'
import { financialClientFixture } from './helpers/financial-widget-client-fixture.js'
import { stripComposerWorkspaceBar } from '../scripts/lib/patch-figma-final-shell.mjs'

const require = createRequire(import.meta.url)
const React = require('react')
const { createRoot } = require('react-dom/client')
const { stripResidentConversationClient } = require('../scripts/lib/resident-conversation-client.mjs')
const { stripTurnModeConversation } = require('../scripts/lib/turn-client-mode.mjs')
const { stripKnowledgeSharedResearch } = require('../scripts/lib/knowledge-shared-research.mjs')
const { patchSpreadsheetClient } = require('../scripts/lib/spreadsheet-client.mjs')

function store(initial) {
  let snapshot = initial
  const listeners = new Set()
  const subscribe = listener => { listeners.add(listener); return () => listeners.delete(listener) }
  return {
    use: select => React.useSyncExternalStore(subscribe, () => select(snapshot)),
    write: changes => {
      snapshot = { ...snapshot, ...changes }
      for (const listener of listeners) listener()
    }
  }
}

it('keeps the history view subscribed to replies without rendering it again for each draft edit', async () => {
  const fixture = await financialClientFixture({}, { sourceTransform(installed) {
    const source = stripKnowledgeSharedResearch(stripComposerWorkspaceBar(stripTurnModeConversation(stripResidentConversationClient(installed))))
    return patchSpreadsheetClient(source).replace('exports.apply = apply;', 'exports.ConversationSession = ConversationSession; exports.apply = apply;')
  } })
  const host = fixture.document.createElement('main')
  fixture.document.body.append(host)
  const root = createRoot(host)
  const chat = store({ draft: '', workspaceDrafts: {}, view: 'chat', inspect: null })
  const input = store({ draft: '' }), replies = store({ last: 'first' })
  let historyRenders = 0
  function History({ inspect, onInspectDone, id }) {
    historyRenders++
    const last = replies.use(state => state.last)
    return React.createElement('button', { onClick: onInspectDone }, [id, inspect, last].join('/'))
  }
  const bind = vi.fn(() => () => {})
  const clearInspect = vi.fn()
  const props = {
    sessionId: 'first', useSession: select => select({ blank: false, composerPhase: 'active' }),
    useInput: input.use, inputActions: {}, useStore: chat.use,
    actions: { setDraft() {}, setInspect: clearInspect }, bindDraftMirror: bind,
    views: { subscribe: () => () => {}, version: () => 0, list: () => [{ id: 'chat' }, { id: 'research' }] },
    renderSlot: (_name, owner, scope) => React.createElement(History, { ...owner, id: scope.only }),
    releaseSessionImages() {}, releaseResearchWorkspace() {}
  }
  const render = overrides => root.render(React.createElement(fixture.bundle.ConversationSession, { ...props, ...overrides }))
  try {
    await fixture.act(() => render())
    const original = host.querySelector('button')
    expect(original.textContent).toBe('chat//first')
    const initialRenders = historyRenders
    for (const draft of ['n', 'ni', '你', '你好']) {
      await fixture.act(() => {
        input.write({ draft })
        chat.write({ draft, workspaceDrafts: { chat: draft } })
        render()
      })
    }
    expect(historyRenders).toBe(initialRenders)
    expect(host.querySelector('button')).toBe(original)
    expect(bind).toHaveBeenCalledTimes(1)
    await fixture.act(() => replies.write({ last: 'second' }))
    expect(original.textContent).toBe('chat//second')
    await fixture.act(() => chat.write({ inspect: 'tool' }))
    expect(original.textContent).toBe('chat/tool/second')
    original.click()
    expect(clearInspect).toHaveBeenCalledWith(null)
    await fixture.act(() => chat.write({ view: 'research' }))
    expect(host.textContent).toBe('research/tool/second')
    expect(bind).toHaveBeenLastCalledWith(props.actions.setDraft, 'research', '你好', { chat: '你好' })
    await fixture.act(() => render({ sessionId: 'second' }))
    expect(bind).toHaveBeenCalledTimes(3)
    await fixture.act(() => chat.write({ view: 'chat' }))
    await fixture.act(() => render({ conversationVacant: true }))
    expect(host.querySelector('button')).toBeNull()
  } finally {
    await fixture.act(() => root.unmount())
    await fixture.dispose()
  }
})
