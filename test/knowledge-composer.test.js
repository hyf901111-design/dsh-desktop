import { it, expect, vi } from 'vitest'
import { Window } from 'happy-dom'
import { readFileSync } from 'node:fs'
import { installKnowledgeReferences, installKnowledgeSidebar, installKnowledgeSourceNavigation, knowledgeFilterReceiptAnchors, knowledgeReferenceCodec, knowledgeMessageParts, knowledgeMessagePreview, patchKnowledgeConversation, sharedKnowledgeCitation, stripKnowledgeConversation } from '../scripts/lib/knowledge-client.mjs'
import { patchMarkdownFileLinks } from '../scripts/lib/markdown-file-links.mjs'
import { canvasHumanRequest } from '../packages/dsh-research-task-runtime/canvas-task-routing.js'
import { patchSkillCommandLabels, patchSkillCommandPopup } from '../scripts/lib/skill-command-menu.mjs'
import { stripBrowserAppNative, patchBrowserAppNative } from '../scripts/lib/browser-app-native.mjs'
import { stripSpreadsheetClient, patchSpreadsheetClient } from '../scripts/lib/spreadsheet-client.mjs'
import { patchResearchBoardHeaderClient, stripResearchBoardHeaderClient } from '../scripts/lib/research-board-header-client.mjs'
import { patchConversationPermissionDefault, stripConversationPermissionDefault } from '../scripts/lib/conversation-permission-default.mjs'
import { execFileSync } from 'node:child_process'
import { stripComposerWorkspaceBar } from '../scripts/lib/patch-figma-final-shell.mjs'
import { stripKnowledgeSharedResearch } from '../scripts/lib/knowledge-shared-research.mjs'

it('anchors only a matched native filter receipt after its visible reply', () => {
  const revision = 'cd676d89-2f9b-4b0a-b09f-1ee934b39d66'
  const capability = 'knowledge.filter'
  const requestId = 'filter-turn-one'
  const call = { name: 'client_action', argsRaw: JSON.stringify({ capability, requestId }) }
  const data = { section: 'files', count: 2, revision }
  const tool = reply => ({
    kind: 'tool-call', turn: 1,
    data: { root: { kind: 'tool-result', call, content: [{ type: 'text', text: JSON.stringify(reply) }] } }
  })
  const reply = { capability, requestId, data, status: 'succeeded' }
  const anchors = [{ kind: 'node', key: 'ask' }, { kind: 'execution', key: 'step', turn: 1, nodeKeys: ['tool'] }, { kind: 'node', key: 'answer' }]
  const nodes = new Map([
    ['ask', { kind: 'user', turn: 1 }], ['tool', tool(reply)], ['answer', { kind: 'assistant-step', turn: 1 }]
  ])
  const read = () => knowledgeFilterReceiptAnchors(anchors, nodes, node => node?.turn)
  expect(read()).toEqual(new Map([['answer', { revision, count: 2, undone: false }]]))
  nodes.set('tool', tool({ ...reply, requestId: 'stale' }))
  expect(read().size).toBe(0)
  nodes.set('tool', tool({ ...reply, status: 'failed' }))
  expect(read().size).toBe(0)
})

it('inserts a scope at the slash token while retaining adjacent text and blocking stale selections', async () => {
  const window = new Window()
  const document = window.document
  const input = document.createElement('textarea')
  input.dataset.odysseyFileReferenceSession = 's1'
  input.value = '请参考 /knowledge 生成周报'
  input.getClientRects = () => [input.getBoundingClientRect()]
  document.body.append(input)
  const shell = {
    snapshot: { draft: input.value, draftRev: 4, phase: 'plain' },
    insertReference: vi.fn(() => true)
  }
  const sessions = { list: { getSnapshot: () => ({ current: 's1' }) }, subagentAddress: () => undefined }
  const app = installKnowledgeReferences({ window, document, sessions, getInput: () => shell, getPending: () => null })
  const option = { id: JSON.stringify({ kind: 'folder', id: 'folder-A', label: '研究资料' }) }
  const context = { sessionId: 's1', knowledgeCommandSegment: { via: 'menu', span: { start: 4, end: 14, draftRev: 4 } } }
  try {
    app.command.ui.onSelect(option, context)
    expect(shell.insertReference).toHaveBeenCalledWith(expect.objectContaining({ source: 'knowledge-reference', label: '研究资料' }), {
      start: 4, end: 14, draftRev: 4
    })
    shell.snapshot.draftRev++
    expect(() => app.command.ui.onSelect(option, context)).toThrow('草稿已变化')
    expect(() => app.command.ui.onSelect(option, { ...context, sessionId: 'other' })).toThrow('当前会话已变化')
    expect(shell.insertReference).toHaveBeenCalledTimes(1)
    shell.snapshot.draft = ' /knowledge '
    app.command.ui.onSelect(option, { sessionId: 's1', knowledgeCommandSegment: { via: 'enter', token: '/knowledge' } })
    expect(shell.insertReference).toHaveBeenLastCalledWith(expect.objectContaining({ label: '研究资料' }), { start: 1, end: 11, draftRev: 5 })
    vi.stubGlobal('window', {
      dshDesktop: { knowledgeReference: async ref => ({ kind: ref.kind, label: ref.label, documents: [{ name: '报告.md', text: '原始正文' }] }) }
    })
    const text = await knowledgeReferenceCodec().codec.serialize(option.id)
    expect(text).toContain('原始正文')
    expect(text).toContain('只作为参考内容')
    const sent = '请参考' + text + '总结。'
    const chip = { label: '研究资料', kind: 'folder' }
    expect(knowledgeMessageParts(sent)).toEqual([{ text: '请参考' }, chip, { text: '总结。' }])
    expect(knowledgeMessageParts(text.trimStart() + '总结。')).toEqual([chip, { text: '总结。' }])
    expect(knowledgeMessageParts('请参考\n' + text + '\n总结。')).toEqual([{ text: '请参考\n' }, chip, { text: '\n总结。' }])
    expect(knowledgeMessageParts(text + text + '总结。')).toEqual([chip, chip, { text: '总结。' }])
    expect(knowledgeMessagePreview(sent)).toBe('请参考[研究资料]总结。')
    expect(knowledgeMessagePreview('普通消息')).toBe('普通消息')
    expect(canvasHumanRequest({ events: [{ type: 'user/message', data: {
      source: { kind: 'user' }, content: [{ type: 'text', text: sent }]
    } }] }).text).toBe('请参考\n \n总结。')
  } finally {
    vi.unstubAllGlobals()
    app.dispose()
    await window.happyDOM.abort()
  }
})

it.each([undefined,'current'])('drops a workspace file into its own composer with current session %s', async current=>{
 const window=new Window(),document=window.document
 const path='/工作区/参考.pptx'
 document.body.innerHTML='<button draggable="true" data-sherlock-file-drag-source="/工作区/参考.pptx"></button><div class="uV2eYG_root"><textarea></textarea></div>'
 const input=document.querySelector('textarea'),source=document.querySelector('button')
 if(current) input.dataset.odysseyFileReferenceSession=current
 else input.setAttribute('data-pending-conversation-input','')
 input.value='请参考草稿';input.setSelectionRange(3,3);input.getClientRects=()=>[input.getBoundingClientRect()]
 const shell={snapshot:{draft:input.value,draftRev:7,phase:'plain'},insertReference:vi.fn(()=>true)}
 const tag={source:'chat-file',ref:JSON.stringify({path,name:'参考.pptx'}),label:'参考.pptx',clipboardText:'参考.pptx'}
 const codec=vi.fn(()=>tag)
 const app=installKnowledgeReferences({window,document,sessions:{list:{getSnapshot:()=>({current})},subagentAddress:()=>null},
  getPending:()=>({shell}),getInput:()=>shell,chatFileReference:codec})
 const transfer=new window.DataTransfer()
 const dispatch=(el,name)=>{
  const event=new window.DragEvent(name,{bubbles:true,cancelable:true})
  Object.defineProperty(event,'dataTransfer',{value:transfer})
  return el.dispatchEvent(event)
 }
 try{
  transfer.setData('application/x-sherlock-file',JSON.stringify({path}))
  expect(dispatch(input,'drop')).toBe(true)
  dispatch(source,'dragstart');expect(dispatch(input,'dragover')).toBe(false)
  expect(dispatch(input,'drop')).toBe(false)
  expect(codec).toHaveBeenCalledExactlyOnceWith(path)
  expect(shell.insertReference).toHaveBeenCalledExactlyOnceWith(tag,{start:3,end:3,draftRev:7})
  dispatch(source,'dragstart');dispatch(source,'dragend');expect(dispatch(input,'drop')).toBe(true)
 }finally{app.dispose();await window.happyDOM.abort()}
})

it('drops a sidebar file into the hovered composer, including a detached draft', async () => {
  const window = new Window(), document = window.document
  document.body.innerHTML = '<div class="uV2eYG_root"><textarea data-odyssey-file-reference-session="s1"></textarea></div>' +
    '<div data-research-composer-host><div class="uV2eYG_root"><textarea data-pending-conversation-input></textarea><span id="drop"></span></div></div>'
  const [main, right] = document.querySelectorAll('textarea')
  for (const input of [main, right]) {
    input.getClientRects = () => [input.getBoundingClientRect()]
    input.value = '保留草稿'
    input.setSelectionRange(2, 2)
  }
  const draft = {draft: main.value, draftRev: 2, phase: 'plain'}
  const mainShell = {snapshot: draft, insertReference: vi.fn(() => true)}
  const rightShell = {snapshot: draft, insertReference: vi.fn(() => true)}
  const sessions = {list: {getSnapshot: () => ({current: 's1'})}, subagentAddress: () => undefined}
  const app = installKnowledgeReferences({window, document, sessions, getInput: () => mainShell,
    getPending: () => null, getRightDraft: () => ({shell: rightShell})})
  try {
    const transfer = new window.DataTransfer()
    transfer.setData('application/x-ework-knowledge-file', JSON.stringify({id: 'report', label: '报告.pdf'}))
    const dispatch = (target, name) => {
      const event = new window.DragEvent(name, {bubbles: true, cancelable: true})
      Object.defineProperty(event, 'dataTransfer', {value: transfer})
      return target.dispatchEvent(event)
    }
    main.focus()
    expect(dispatch(document.querySelector('#drop'), 'dragover')).toBe(false)
    expect(transfer.dropEffect).toBe('copy')
    expect(dispatch(document.querySelector('#drop'), 'drop')).toBe(false)
    expect(rightShell.insertReference).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      source: 'knowledge-reference', label: '报告.pdf'
    }), {start: 2, end: 2, draftRev: 2})
    expect(mainShell.insertReference).not.toHaveBeenCalled()
    expect(dispatch(main, 'drop')).toBe(false)
    expect(mainShell.insertReference).toHaveBeenCalledTimes(1)
    expect(dispatch(document.body, 'drop')).toBe(true)
  } finally {
    app.dispose()
    await window.happyDOM.abort()
  }
})

it('renders a verified shared citation as a labeled native button and sends only its file ID to preview', async () => {
  const window = new Window()
  const document = window.document
  const click = vi.fn()
  document.addEventListener('sherlock:knowledge-preview-file', click)
  try {
    const source = patchMarkdownFileLinks(readFileSync('node_modules/@deepseek-ai/dsh-client-ui-primitives/lib/index.js', 'utf8'))
    const nodeSource = source.slice(source.indexOf('function renderNode('), source.indexOf('function renderCode('))
    const renderNode = new Function('jsx', 'renderChildren', 'renderAnchor', 'MarkdownText_module_css_default', nodeSource + '\nreturn renderNode')(
      (type, props) => ({ type, props }), children => children, url => ({ type: 'external', url }), { fileMention: 'mention' }
    )
    const id = 'a'.repeat(32)
    const url = 'sherlock-knowledge://file/' + id
    const context = { fileMentions: { resolve: value => sharedKnowledgeCitation(value, document) } }
    const render = url => renderNode({ type: 'link', url, children: ['共享报告.pdf'] }, 0, context)
    const result = render(url)
    expect(result).toMatchObject({ type: 'button', props: { children: ['共享报告.pdf'] } })
    expect(result.props['aria-label']).toBeUndefined()
    expect(click).not.toHaveBeenCalled()
    result.props.onClick()
    expect(click).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { id, name: '共享资料' } }))
    const localId = '8a9dd55d-7e3b-431b-9c1c-ad4e95bda136'
    const local = render('sherlock-knowledge://file/' + localId)
    expect(local.type).toBe('button')
    local.props.onClick()
    expect(click).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { id: localId, name: '知识库资料' } }))
    for (const invalid of [url + '?other=1', 'sherlock-knowledge://admin/' + id, url + '/extra', 'https://example.com/']) {
      expect(render(invalid).type).toBe('external')
    }
    expect(patchMarkdownFileLinks(source)).toBe(source)
  } finally { await window.happyDOM.abort() }
})

it('composes with the installed native client patch sequence and keeps its restore records valid', () => {
  const source = plugin => readFileSync('node_modules/@deepseek-ai/dsh-client-ui-' + plugin + '/lib/client.js', 'utf8')
  const installed = source('conversation')
  const withoutOuterPatches = value =>
    stripBrowserAppNative(stripResearchBoardHeaderClient(stripConversationPermissionDefault(stripSpreadsheetClient(value))))
  // Unwind the outer feedback and mode layers in the same Node runtime as the
  // packager, before Vitest transforms the embedded Function.toString helpers.
  const unwrapped = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import fs from 'node:fs'; import {stripResidentConversationClient} from './scripts/lib/resident-conversation-client.mjs'; import {stripTurnModeConversation} from './scripts/lib/turn-client-mode.mjs'; import {stripSessionFeedbackConversation} from './scripts/lib/session-feedback-export.mjs'; process.stdout.write(stripTurnModeConversation(stripResidentConversationClient(stripSessionFeedbackConversation(fs.readFileSync(0,'utf8')))))"],
    {input: installed, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024})
  const base = stripKnowledgeConversation(withoutOuterPatches(stripKnowledgeSharedResearch(stripComposerWorkspaceBar(unwrapped))))
  const knowledge = patchKnowledgeConversation(base)
  expect(knowledge).toContain('const {actions} = slots.resolveStore(chatStore, sessionId);')
  const patched = patchSpreadsheetClient(
    patchConversationPermissionDefault(patchResearchBoardHeaderClient(patchBrowserAppNative(knowledge)))
  )
  expect(() => new Function(patched)).not.toThrow()
  const loaded = vi.fn()
  const sandbox = { __ModuleLoader__: { load: loaded } }
  new Function('window', 'document', patched)(sandbox, undefined)
  new Function('window', 'document', patchKnowledgeConversation(installed))(sandbox, undefined)
  expect(loaded).toHaveBeenCalledTimes(2)
  expect(withoutOuterPatches(patched)).toBe(knowledge)
  expect(patchKnowledgeConversation(knowledge)).toBe(knowledge)
  expect(stripKnowledgeConversation(knowledge)).toBe(base)
  for (const [id, patch] of [['commands', patchSkillCommandPopup], ['input-trigger', patchSkillCommandLabels]]) {
    const result = patch(source(id))
    expect(() => new Function(result)).not.toThrow()
    expect(patch(result)).toBe(result)
  }
})

it('opens the original conversation only while it is still available', async () => {
  const window = new Window()
  const document = window.document
  const session = { title: '来源对话', removed: false }
  const sessions = { list: { getSnapshot: () => ({ byId: { one: session } }) }, subagentAddress: () => undefined, open: vi.fn() }
  const setView = vi.fn()
  const dispose = installKnowledgeSourceNavigation({ document, sessions, selectView: setView })
  const notify = vi.fn()
  document.addEventListener('sherlock:knowledge-source-result', notify)
  const open = requestId => document.dispatchEvent(new window.CustomEvent('sherlock:knowledge-source-open', {
    detail: { id: 'one', requestId }, cancelable: true
  }))
  try {
    expect(open('available')).toBe(false)
    expect(sessions.open).toHaveBeenCalledExactlyOnceWith('one')
    expect(setView).toHaveBeenCalledExactlyOnceWith('one', 'chat')
    session.removed = true
    expect(open('removed')).toBe(false)
    expect(sessions.open).toHaveBeenCalledOnce()
    expect(notify.mock.calls.map(([event]) => event.detail)).toEqual([{ requestId: 'available', ok: true }, { requestId: 'removed', ok: false }])
  } finally { dispose(); await window.happyDOM.abort() }
})

it.each(['research', 'notes', 'spreadsheet'])('opens Knowledge %s with the destination chat selected and expanded', async view => {
  const window = new Window(), { document } = window
  const destination = { panelOpen: false, active: 'file-preview' }
  let stateAtOpen
  const service = {
    registerTab: () => () => {},
    getSnapshot: () => ({ sessionId: 'source' }),
    openTab: vi.fn(),
    activateTab: vi.fn((id, scope) => { if (scope.sessionId === 'target') destination.active = id }),
    setPanelState: vi.fn(({ open }, scope) => { if (scope.sessionId === 'target') destination.panelOpen = open }),
  }
  const sessions = {
    list: { getSnapshot: () => ({ byId: { target: { title: '目标资料' } } }) },
    subagentAddress: () => undefined,
    open: () => { stateAtOpen = { ...destination } },
  }
  const disposeSidebar = installKnowledgeSidebar({ service, document })
  const disposeNavigation = installKnowledgeSourceNavigation({ document, sessions, selectView: vi.fn() })
  try {
    const result = vi.fn()
    document.addEventListener('sherlock:knowledge-source-result', result)
    document.dispatchEvent(new window.CustomEvent('sherlock:knowledge-source-open', {
      detail: { id: 'target', view, requestId: view }, cancelable: true,
    }))
    expect(stateAtOpen).toEqual({ panelOpen: true, active: 'sherlock-research-conversation' })
    expect(result.mock.calls[0][0].detail).toEqual({ requestId: view, ok: true })
    expect(service.openTab).toHaveBeenCalledWith(expect.objectContaining({ id: 'sherlock-research-conversation' }), { sessionId: 'target' })
    expect(service.setPanelState).toHaveBeenCalledExactlyOnceWith({ open: true }, { sessionId: 'target' })
  } finally { disposeNavigation(); disposeSidebar(); await window.happyDOM.abort() }
})

it('reactivates an existing recent file in a collapsed compact panel on each explicit open', async () => {
  const window = new Window(), { document } = window
  window.dshDesktop = { knowledgeFilePreview: vi.fn() }
  document.body.innerHTML = '<div data-odyssey-panel-compact="true"><button data-odyssey-panel-entry="right" aria-expanded="false"></button></div>'
  const reveal = vi.fn(), reopened = vi.fn(event => event.detail)
  document.querySelector('button').onclick = reveal
  document.addEventListener('sherlock:knowledge-preview-reopen', reopened)
  const service = { registerTab: () => () => {}, getSnapshot: () => ({ sessionId: 'project' }),
    openTab: vi.fn(), activateTab: vi.fn(), setPanelState: vi.fn() }
  const dispose = installKnowledgeSidebar({ service, document })
  try {
    const id = '9b16d009-02fa-451e-bc54-f6fbf6d243ad'
    for (const name of ['记录.md', '改名后的记录.md']) {
      const event = new window.CustomEvent('sherlock:knowledge-preview-file', { cancelable: true, detail: { id, name } })
      expect(document.dispatchEvent(event)).toBe(false)
      expect(service.openTab).toHaveBeenLastCalledWith(expect.objectContaining({
        id: 'knowledge-file:' + id, title: name, type: 'editor', path: 'knowledge/' + id + '/' + name
      }), { sessionId: 'project' })
    }
    expect(service.activateTab).toHaveBeenCalledTimes(2)
    expect(service.activateTab).toHaveBeenLastCalledWith('knowledge-file:' + id, { sessionId: 'project' })
    expect(service.setPanelState).toHaveBeenLastCalledWith({ open: true }, { sessionId: 'project' })
    expect(reveal).toHaveBeenCalledTimes(2)
    expect(reopened).toHaveBeenCalledTimes(2)
    expect(reopened).toHaveReturnedWith(id)
  } finally { dispose(); await window.happyDOM.abort() }
})

it('opens the single game tab in the current right panel from a draft or an existing session', async () => {
  const window = new Window(), { document } = window
  let sessionId
  const opening=vi.fn()
  document.addEventListener('sherlock:panel-game-opening',opening)
  const service = {
    registerTab: () => () => {}, getSnapshot: () => ({ sessionId }),
    getTab: type => ['odyssey-cyclops', 'odyssey-sirens', 'odyssey-ithaca'].includes(type) && { single: true },
    openTab: vi.fn(), setPanelState: vi.fn()
  }
  const open = (game = 'cyclops') => document.dispatchEvent(new window.Event('odyssey:open-' + game, { cancelable: true }))
  const dispose = installKnowledgeSidebar({ service, document })
  try {
    for (sessionId of [undefined, 'work']) {
      expect(open()).toBe(false)
      expect(service.openTab).toHaveBeenLastCalledWith(
        { type: 'odyssey-cyclops', meta: { sherlockPanel: 'right' } }, { sessionId })
      expect(open('sirens')).toBe(false)
      expect(service.openTab).toHaveBeenLastCalledWith(
        { type: 'odyssey-sirens', meta: { sherlockPanel: 'right' } }, { sessionId })
      expect(open('ithaca')).toBe(false)
      expect(service.openTab).toHaveBeenLastCalledWith(
        { type: 'odyssey-ithaca', meta: { sherlockPanel: 'right' } }, { sessionId })
      expect(service.setPanelState).toHaveBeenLastCalledWith({ open: true }, { sessionId })
    }
    dispose()
    expect(open()).toBe(true)
    expect(open('sirens')).toBe(true)
    expect(open('ithaca')).toBe(true)
    expect(service.openTab).toHaveBeenCalledTimes(6)
    expect(opening).toHaveBeenCalledTimes(6)
    for(const [index,time] of opening.mock.invocationCallOrder.entries())
      expect(time).toBeLessThan(service.openTab.mock.invocationCallOrder[index])
  } finally { await window.happyDOM.abort() }
})

it('treats a voice-selected resident right tab as an explicit user choice',async () => {
  const window = new Window(), { document } = window
  const service = {registerTab:()=>()=>{}, getSnapshot:()=>({sessionId:'current'}),activateTab:vi.fn()}
  const dispose = installKnowledgeSidebar({service,document})
  try {
    document.body.innerHTML = '<div class="t8lSSG_panel"><div data-odyssey-panel-tab-id="files" data-odyssey-resident-files-tab></div>' +
      '<div data-odyssey-panel-tab-id="unrelated"></div></div>'
    for (const tab of document.querySelectorAll('[data-odyssey-panel-tab-id]'))
      tab.dispatchEvent(new window.Event('sherlock:command-panel-tab',{bubbles:true}))
    expect(service.activateTab).toHaveBeenCalledExactlyOnceWith('files',{sessionId:'current'},true)
  } finally { dispose(); await window.happyDOM.abort() }
})

it('expands a pending chat’s right pane without replacing the selected tab', async () => {
  const window = new Window(), { document } = window
  let sessionId
  const service = {
    registerTab: () => () => {}, getSnapshot: () => ({ sessionId }),
    openTab: vi.fn(), activateTab: vi.fn(), setPanelState: vi.fn(),
  }
  const dispose = installKnowledgeSidebar({ service, document })
  try {
    const show = () => document.dispatchEvent(new window.CustomEvent('sherlock:knowledge-session-chat', {
      detail: { pending: true, preserveTab: true },
    }))
    show()
    sessionId = 'other-chat'
    show()
    expect(service.setPanelState).toHaveBeenCalledExactlyOnceWith({ open: true }, { sessionId: undefined })
    expect(service.openTab).not.toHaveBeenCalled()
    expect(service.activateTab).not.toHaveBeenCalled()
    document.dispatchEvent(new window.CustomEvent('sherlock:workspace-new-session', { detail: 'knowledge' }))
    expect(service.activateTab).toHaveBeenCalledExactlyOnceWith('sherlock-research-conversation', { sessionId }, true)
  } finally { dispose(); await window.happyDOM.abort() }
})

it('collapses the town panel for the bound session only and reopens compact chat on demand', async () => {
  const window = new Window(), { document } = window
  let sessionId = 'previous'
  const service = { registerTab: () => () => {}, getSnapshot: () => ({ sessionId }),
    openTab: vi.fn(), activateTab: vi.fn(), setPanelState: vi.fn() }
  const dispose = installKnowledgeSidebar({ service, document })
  try {
    document.body.dataset.appFactoryChatSession = 'town'
    const hide = id => document.dispatchEvent(new window.CustomEvent('sherlock:app-factory-hide-chat', {
      detail: { sessionId: id },
    }))
    hide('town')
    document.body.dataset.workspaceSurface = 'app-factory'
    hide('stale')
    expect(service.setPanelState).not.toHaveBeenCalled()
    hide('town')
    expect(service.setPanelState).toHaveBeenCalledExactlyOnceWith({open:false}, {sessionId:'town'})
    expect(service.activateTab).not.toHaveBeenCalled()
    sessionId = 'town'
    document.body.innerHTML = '<div data-odyssey-panel-compact="true"><button data-odyssey-panel-entry="right" aria-expanded="false"></button></div>'
    const toggle = document.querySelector('button')
    toggle.onclick = () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
    const show = () => document.dispatchEvent(new window.CustomEvent('sherlock:app-factory-show-chat', {
      detail: { ensureTab: true, sessionId },
    }))
    show()
    show()
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    hide(sessionId)
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
  } finally { dispose(); await window.happyDOM.abort() }
})

it('reopens the right chat tab from the app creation welcome page', async () => {
  const window = new Window(), { document } = window
  const target = { sessionId: 'app-chat' }
  const service = { registerTab: () => () => {}, getSnapshot: () => target,
    openTab: vi.fn(), activateTab: vi.fn(), setPanelState: vi.fn() }
  const dispose = installKnowledgeSidebar({ service, document })
  try {
    document.body.dataset.workspaceSurface = 'app-factory'
    document.dispatchEvent(new window.CustomEvent('sherlock:app-factory-show-chat', { detail: { ensureTab: true } }))
    const id = 'sherlock-research-conversation'
    expect(service.openTab).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ id }), target)
    expect(service.activateTab).toHaveBeenCalledExactlyOnceWith(id, target)
    expect(service.setPanelState).toHaveBeenCalledExactlyOnceWith({ open: true }, target)
  } finally { dispose(); await window.happyDOM.abort() }
})

it('opens a newly imported file session after refreshing a catalog with an empty conversation', async () => {
  const window = new Window()
  const { document } = window
  let byId = {}
  const sessions = { list: { getSnapshot: () => ({ byId }) }, subagentAddress: () => undefined, open: vi.fn(),
    refresh: vi.fn(async () => { byId = { imported: { title: '导入文件', blank: true } } }) }
  const setView = vi.fn()
  const dispose = installKnowledgeSourceNavigation({ document, sessions, selectView: setView })
  const open = new Promise(resolve => {
    document.addEventListener('sherlock:knowledge-source-result', event => resolve(event.detail), { once: true })
  })
  try {
    document.dispatchEvent(new window.CustomEvent('sherlock:knowledge-source-open', {
      detail: { id: 'imported', requestId: 'import', view: 'spreadsheet', retained: 'imported' }, cancelable: true
    }))
    expect(await open).toEqual({ requestId: 'import', ok: true })
    expect(sessions.refresh).toHaveBeenCalledOnce()
    expect(sessions.open).toHaveBeenCalledExactlyOnceWith('imported')
    expect(setView).toHaveBeenCalledExactlyOnceWith('imported', 'spreadsheet')
  } finally { dispose(); await window.happyDOM.abort() }
})

it('engages the already saved image copy before opening its chat session', async () => {
  const window = new Window()
  const { document } = window
  const summary = { title: '归档图片（副本）', blank: true }
  const sessions = {
    list: { getSnapshot: () => ({ byId: { copy: summary } }) },
    subagentAddress: () => undefined,
    retainNoteSession: vi.fn(() => { summary.blank = false }),
    open: vi.fn(() => { expect(summary.blank).toBe(false) })
  }
  const dispose = installKnowledgeSourceNavigation({ document, sessions, selectView: vi.fn() })
  const notify = vi.fn()
  document.addEventListener('sherlock:knowledge-source-result', notify)
  try {
    document.dispatchEvent(new window.CustomEvent('sherlock:knowledge-source-open', {
      detail: { id: 'copy', requestId: 'image-copy', view: 'chat', retained: 'imported' }, cancelable: true
    }))
    expect(sessions.retainNoteSession).toHaveBeenCalledExactlyOnceWith('copy')
    expect(sessions.open).toHaveBeenCalledExactlyOnceWith('copy')
    expect(notify.mock.calls[0][0].detail).toEqual({ requestId: 'image-copy', ok: true })
  } finally { dispose(); await window.happyDOM.abort() }
})

it('prompts for a fresh file after revocation and refreshes the shared directory', async () => {
  const window = new Window()
  const message = '引用的文件已不存在或已取消共享，请重新选择。'
  window.dshDesktop = { knowledgeReference: vi.fn().mockRejectedValue(
    new Error("Error invoking remote method 'knowledge:request': Error: " + message)) }
  vi.stubGlobal('window', window)
  const refresh = vi.fn()
  window.document.addEventListener('sherlock:knowledge-shared-access-changed', refresh)
  try {
    const resolve = knowledgeReferenceCodec().codec.serialize
    const error = await resolve(JSON.stringify({ kind: 'file', id: 'file', label: '研究.md' })).catch(value => value)
    expect(error.message).toBe(message)
    expect(refresh).toHaveBeenCalledOnce()
  } finally {
    vi.unstubAllGlobals()
    await window.happyDOM.abort()
  }
})
