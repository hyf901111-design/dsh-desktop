import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'
import { patchSpreadsheetClient, stripSpreadsheetClient } from '../scripts/lib/spreadsheet-client.mjs'
import { createRequire } from 'node:module'
import { stripComposerWorkspaceBar } from '../scripts/lib/patch-figma-final-shell.mjs'
import { stripKnowledgeSharedResearch } from '../scripts/lib/knowledge-shared-research.mjs'
import { stripResidentConversationClient } from '../scripts/lib/resident-conversation-client.mjs'

const require = createRequire(import.meta.url)
const { stripTurnModeConversation } = require('../scripts/lib/turn-client-mode.mjs')

it('routes a native reply only to its active editable presentation and restores the canvas action on leaving', async () => {
  const resident = readFileSync('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js', 'utf8')
  const base = stripSpreadsheetClient(stripKnowledgeSharedResearch(stripComposerWorkspaceBar(stripTurnModeConversation(stripResidentConversationClient(resident)))))
  const patched = patchSpreadsheetClient(base)
  expect(stripSpreadsheetClient(patched)).toBe(base)
  const source = patched.slice(patched.indexOf('function ResearchAssistantCanvasAction('), patched.indexOf('function registerResearchAssistantActions('))
  const dataset = { eworkPresentationSession: 'target', eworkPresentationReply: 'editable' }
  const insert = vi.fn().mockResolvedValue(undefined), canvas = vi.fn(), hiddenCanvas = vi.fn()
  const workspace = {assistantActionsActive:()=>true,visibleCenter:()=>({}),addAssistantResult:canvas}
  const noteInsert = vi.fn()
  const jsx = (_, props) => props
  let pane = 'presentation', noteSession = null
  const context = {
    WorkbenchReplyMode: {},
    react: { useContext: () => ({mode:pane,sessionId:'target',workspace:pane==='research'?workspace:undefined}), useSyncExternalStore: (_, get) => get(), useRef: () => ({current:false}), useState: value => [value,vi.fn()], createElement: (_, __, ...children) => children.at(-1) },
    react_jsx_runtime: { jsx, jsxs: jsx },
    useWorkbenchLocale() {}, workbenchText: s => s, subscribePresentationReplyTarget() {},
    eworkNoteActionDestination: { snapshot: () => noteSession },
    _deepseek_ai_dsh_client_ui_primitives: {}, MessageIconActions_module_css_default: {},
    document: { body:{dataset}, documentElement:{dataset:{}}, addEventListener:vi.fn(), removeEventListener:vi.fn(), dispatchEvent:noteInsert },
    crypto: {randomUUID:()=> 'note-operation'}, CustomEvent,
    window:{dshDesktop:{presentationInsertReply:insert}}
  }
  const render = runInNewContext(source+'; ResearchAssistantCanvasAction', context)
  const props={sessionId:'right-history',messageId:'answer-1',text:'第一段\n第二段',workspace:{...workspace,addAssistantResult:hiddenCanvas}}
  const action=()=>render(props).children
  expect(action()['aria-label']).toBe('添加至演示文稿')
  const active=action()
  active.onClick()
  active.onClick()
  await Promise.resolve()
  expect(insert.mock.calls).toEqual([['target','第一段\n第二段']])
  expect(canvas).not.toHaveBeenCalled()
  for(const state of ['readonly','empty']){
    dataset.eworkPresentationReply=state
    const unavailable=action()
    expect(unavailable.disabled).toBe(true)
    unavailable.onClick()
  }
  noteSession='target'
  for(const mode of ['chat','spreadsheet','knowledge','browser','image-factory']){
    pane=mode
    expect(render(props)).toBeNull()
  }
  pane='notes'
  expect(action()['aria-label']).toBe('添加到笔记')
  action().onClick()
  expect(noteInsert.mock.lastCall[0].detail).toEqual({sessionId:'target',messageId:'answer-1',text:'第一段\n第二段',actionId:'note-operation'})
  pane='research'
  expect(action()['aria-label']).toBe('添加到画布')
  pane='presentation'
  delete dataset.eworkPresentationSession
  expect(render(props)).toBeNull()
  pane='research'
  expect(action()['aria-label']).toBe('添加到画布')
  action().onClick()
  expect(canvas).toHaveBeenCalledOnce()
  expect(hiddenCanvas).not.toHaveBeenCalled()
  expect(insert).toHaveBeenCalledOnce()
})
