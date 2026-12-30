import { Window } from 'happy-dom'
import { expect, it, vi } from 'vitest'
import { installImageFactoryContext, imageFactoryDisplayContent, imageFactoryQueueRow } from '../scripts/lib/image-factory-native.mjs'
import { readImageFactoryContext } from '../packages/dsh-research-task-runtime/image-factory-context.js'
import { imageFactoryNeedsCanvas } from '../packages/dsh-research-task-runtime/image-canvas-intent.js'
import { imagePosterGuideCopy } from '../packages/dsh-research-task-runtime/image-poster-guide-copy.js'

function fixture(taskStorage, removeProvisionalReference, workspace = () => 'test-workspace', options = {}) {
  const win = new Window(), doc = win.document
  if (vi.isFakeTimers()) {
    win.setTimeout = (fn, ms) => setTimeout(fn, ms)
    win.clearTimeout = timer => clearTimeout(timer)
  }
  const makeShell = (draft = '') => {
    const snapshot = { draft, imageIds: [], occurrences: [] }
    return { snapshot, notify: vi.fn(), setDraft: vi.fn(draft => { snapshot.draft = draft }),
      addImages: vi.fn(ids => { snapshot.imageIds.push(...ids); return true }),
      restoreDraftState: vi.fn(({ draft, occurrences }) => Object.assign(snapshot, { draft, occurrences })),
      commitSend: vi.fn(() => Object.assign(snapshot, { draft: '', imageIds: [], occurrences: [] })) }
  }
  const shell = makeShell('保留未发送的文字')
  const listeners = new Set()
  const state = { running: false, chat: { order: [], nodes: new Map() } }
  const session = {
    sessionId: 'native-session', getSnapshot: () => state,
    subscribe: fn => { listeners.add(fn); return () => listeners.delete(fn) },
    prompt: vi.fn(async () => ({ ok: true })), readAttachment: vi.fn(),
  }
  const shells = new Map([[session.sessionId, shell]])
  const sessionsState = { current: session.sessionId, byId: { [session.sessionId]: { blank: false } } }
  const listListeners = new Set()
  const updateBlank = blank => {
    sessionsState.byId[session.sessionId].blank = blank
    for (const fn of listListeners) fn()
  }
  const notifyList = () => { for (const fn of listListeners) fn() }
  const setView = vi.fn()
  const sessionCatalog = {
    list: { getSnapshot: () => sessionsState, subscribe: fn => { listListeners.add(fn); return () => listListeners.delete(fn) } },
    binding: id => sessionsState.byId[id] ? { session } : undefined,
    retainNoteSession(id) { sessionsState.byId[id].blank = false; notifyList() },
    create: vi.fn(async ({ sessionId, workspaceId, cwd }) => {
      sessionsState.byId[sessionId] = { blank: true, workspaceId, cwd }
      shells.set(sessionId, makeShell())
      notifyList()
      return sessionId
    }),
    open: vi.fn(id => { sessionsState.current = id; notifyList() }),
    clear: vi.fn(() => { sessionsState.current = undefined; notifyList() }),
  }
  const events = (name, detail, cancelable = false) => doc.dispatchEvent(new win.CustomEvent('sherlock:image-factory-' + name, { detail, cancelable }))
  const handoff = () => {
    win.dispatchEvent(new win.CustomEvent('sherlock:pending-conversation-created', { detail: { sessionId: session.sessionId } }))
    sessionCatalog.open(session.sessionId)
  }
  const binding = installImageFactoryContext({
    sessions: sessionCatalog,
    getInput: id => shells.get(id),
    getPending: () => ({ shell, submitExternal: async submit => { handoff(); await submit(session.sessionId) } }),
    send: (...args) => binding.prompt(...args), doc, win, taskStorage, removeProvisionalReference,
    getTaskWorkspace: workspace, standaloneDirectory: async () => '/tmp/standalone/outputs', setTaskView: setView, ...options,
  })
  const respond = (error) => doc.addEventListener('sherlock:image-factory-prepare', ({ detail }) => {
    events('prepared', { id: detail.id, ...(error ? { error } : {
      operation: detail.cutout ? 'cutout' : detail.region ? 'region' : 'generate', size: '1024x1536', width: 200, height: 280, title: '海报',
      reference: detail.region || detail.cutout ? { data: 'AAAA', mediaType: 'image/png' } : undefined,
      editBounds: detail.region ? { left: .2, top: .2, right: .8, bottom: .8 } : undefined,
    }) })
  })
  return { win, doc, shell, shells, binding, session, events, respond, state, listeners, sessionsState, updateBlank, sessionCatalog, setView, handoff }
}

it('shows preparation synchronously for image edits, ordinary questions and overlapping sends, and clears failures', async () => {
  const f = fixture()
  const { binding, doc, session, events } = f
  const status = () => binding.isSubmitting(session.sessionId)
  try {
    doc.body.dataset.workspaceSurface = 'image-factory'
    let request
    doc.addEventListener('sherlock:image-factory-prepare', event => { request = event.detail })
    const editing = binding.prompt(session, [{ type: 'text', text: '生成一张海报' }], 'queue')
    expect(status()).toBe(true)
    expect(binding.isSubmitting('another-task')).toBe(false)
    expect(session.prompt).not.toHaveBeenCalled()
    let admit
    session.prompt.mockImplementationOnce(() => new Promise(resolve => { admit = resolve }))
    const asking = binding.prompt(session, [{ type: 'text', text: '只讨论构图，不要出图。' }], 'queue')
    await vi.waitFor(() => expect(admit).toBeTypeOf('function'))
    events('prepared', { id: request.id, error: '测试准备失败' })
    await expect(editing).rejects.toThrow('测试准备失败')
    expect(status()).toBe(true)
    admit({ ok: true })
    await asking
    expect(status()).toBe(false)
  } finally { binding.dispose(); await f.win.happyDOM.abort() }
})

it('keeps an image request out of the board while its application conversation opens', async () => {
  const f = fixture(undefined, undefined, undefined, { isBoardOnly: id => id === 'native-session' })
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    await expect(f.binding.prompt(f.session, [{ type: 'text', text: '总结这张图' }], 'queue'))
      .rejects.toThrow('看板工作区会话尚在打开')
    expect(f.session.prompt).not.toHaveBeenCalled()
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('returns from a temporary image task to the pending chat without deleting the task', async () => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('restore-new-chat')
    expect(f.sessionsState.current).toBe('native-session')
    f.events('request-session', { fresh: true })
    await vi.waitFor(() => expect(f.sessionsState.current).toMatch(/^image-task-/))
    const task = f.sessionsState.current
    f.shells.get(task).setDraft('图像草稿')
    f.events('restore-new-chat')
    expect(f.sessionsState.current).toBeUndefined()
    expect(f.sessionsState.byId[task]).toBeDefined()
    expect(f.shells.get(task).snapshot.draft).toBe('图像草稿')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('updates only the selected image tab and restores each tab’s project and draft', async () => {
  const f = fixture(undefined, undefined, id => f.sessionsState.byId[id]?.workspaceId ?? null)
  let tasks
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.doc.addEventListener('sherlock:image-factory-rebind-canvas', ({ detail }) => {
      f.events('canvas-rebound', { next: detail.next })
    })
    f.events('request-session')
    expect(tasks.active).toBe('native-session')
    f.shell.addImages(['example.png'])
    await f.binding.switchWorkspace('first-project', null)
    const first = tasks.active
    expect(tasks.tabs).toMatchObject([{ scope: first, key: 'native-session' }])
    expect(f.shells.get(first).snapshot).toMatchObject({ draft: '保留未发送的文字', imageIds: ['example.png'] })
    expect(f.sessionsState.byId[first].workspaceId).toBe('first-project')

    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(tasks).toMatchObject({ busy: false, tabs: expect.arrayContaining([expect.objectContaining({ scope: first })]) }))
    const second = tasks.active
    expect(second).not.toBe(first)
    await f.binding.switchWorkspace('second-project', null)
    const secondProject = tasks.active
    expect(tasks.tabs.map(tab => tab.scope)).toEqual([first, secondProject])
    expect(f.sessionsState.byId[secondProject].workspaceId).toBe('second-project')
    f.events('task-action', { kind: 'select', scope: first })
    expect(f.sessionsState.current).toBe(first)
    f.events('task-action', { kind: 'select', scope: secondProject })
    expect(f.sessionsState.current).toBe(secondProject)
    await f.binding.switchWorkspace(null, 'second-project')
    expect(f.sessionsState.byId[tasks.active].cwd).toBe('/tmp/standalone/outputs')
    expect(tasks.tabs).toMatchObject([{ scope: first }, { scope: tasks.active, key: second }])
    expect(f.sessionsState.byId[first].workspaceId).toBe('first-project')
    const selected = tasks.active
    f.sessionCatalog.create.mockRejectedValueOnce(Error('项目暂时不可用'))
    await expect(f.binding.switchWorkspace('unavailable-project', null)).rejects.toThrow('项目暂时不可用')
    expect(tasks.tabs.map(tab => tab.scope)).toEqual([first, selected])
    expect(f.sessionsState.current).toBe(selected)
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.close()
  }
})

it('keeps a committed template, restored canvas or admitted chat in its owner workspace after a stale picker selection', async () => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('state', {current:true,busy:false})
    await f.binding.switchWorkspace('elsewhere', null)
    f.events('state', {current:false,busy:false})
    f.win.localStorage.setItem('sherlock.research.directory-locked.v1:native-session', 'true')
    await f.binding.switchWorkspace('elsewhere', null)
    f.win.localStorage.removeItem('sherlock.research.directory-locked.v1:native-session')
    f.session.getSnapshot().chat.order.push('sent')
    await f.binding.switchWorkspace('elsewhere', null)
    expect(f.sessionCatalog.create).not.toHaveBeenCalled()
    expect(f.sessionsState.current).toBe('native-session')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('finishes both successful and rejected image title responses when opening a canvas', async () => {
  const storage = { read: async () => ({ epoch: 4, tabs: [] }), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  const responses = []
  let tasks
  try {
    f.win.fetch = vi.fn(async (url, options) => {
      if (url !== '/sherlock/image-factory/session-title') throw Error('unexpected request')
      const { kind } = JSON.parse(options.body)
      const response = kind === 'blank'
        ? new Response('{"ok":true,"automatic":true}')
        : new Response('{"error":"会话已切换"}', { status: 409 })
      responses.push(response)
      return response
    })
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.events('request-session')
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: 'native-session', busy: false }))
    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(responses).toHaveLength(1))
    const scope = tasks.active
    f.events('task-title', { scope, title: '新画布' })
    await vi.waitFor(() => expect(responses).toHaveLength(2))
    expect(responses.map(res => res.status)).toEqual([200,409])
    expect(responses.map(res => res.bodyUsed)).toEqual([true,true])
    expect(tasks.active).toBe(scope)
    expect(f.session.prompt).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('creates a fresh gallery scope per task, switches the native conversation and persists the open tabs', async () => {
  const storage = { read: vi.fn(async () => ({ epoch: 4, tabs: [] })), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  let tasks, scope
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.doc.addEventListener('sherlock:image-factory-session', event => { scope = event.detail.sessionId })
    f.events('request-session')
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: 'native-session', busy: false }))
    f.events('task-title', { scope: 'native-session', title: '原始海报' })
    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => { expect(tasks.tabs).toHaveLength(2); expect(tasks.busy).toBe(false) })
    const newId = tasks.tabs[1].scope
    expect(newId).toMatch(/^image-task-/)
    expect(tasks.active).toBe(newId)
    expect(scope).toBe(newId)
    expect(f.sessionCatalog.create).toHaveBeenCalledWith({ workspaceId: 'test-workspace', sessionId: newId })
    expect(f.setView).toHaveBeenCalledWith(newId)
    expect(f.session.prompt).not.toHaveBeenCalled()
    f.events('task-title', { scope: newId, title: '第二张海报' })
    f.events('task-action', { kind: 'select', scope: 'native-session' })
    expect(f.sessionsState.current).toBe('native-session')
    expect(scope).toBe('native-session')
    expect(tasks.tabs[0].title).toBe('原始海报')
    f.events('task-action', { kind: 'select', scope: newId })
    expect(scope).toBe(newId)
    f.events('task-action', { kind: 'close', scope: newId })
    expect(scope).toBe('native-session')
    expect(f.sessionsState.byId[newId]).toBeDefined()
    expect(storage.write).toHaveBeenLastCalledWith({
      epoch: 4, tabs: [{ scope: 'native-session', title: '原始海报' }], closed: [{ scope: newId, title: '第二张海报' }]
    })
    expect(tasks.canRestore).toBe(true)
    f.events('task-action', { kind: 'restore' })
    expect(tasks.tabs.map(tab => tab.scope)).toEqual(['native-session', newId])
    expect(scope).toBe(newId)
    f.events('task-action', { kind: 'reorder', scope: newId, before: 'native-session' })
    expect(tasks.tabs.map(tab => tab.scope)).toEqual([newId, 'native-session'])
    expect(scope).toBe(newId)
    expect(storage.write).toHaveBeenLastCalledWith({ epoch: 4, tabs: [{ scope: newId, title: '第二张海报' }, { scope: 'native-session', title: '原始海报' }] })
    f.events('task-action', { kind: 'pin', scope: 'native-session' })
    expect(tasks.tabs.map(tab => [tab.scope, !!tab.pinned])).toEqual([['native-session', true], [newId, false]])
    f.events('task-action', { kind: 'close-others', scope: 'native-session' })
    expect(tasks.tabs).toEqual([{ scope: 'native-session', title: '原始海报', pinned: true }])
    expect(tasks.canRestore).toBe(true)
    expect(scope).toBe('native-session')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('restores the selected Images tab when returning from another app', async () => {
  const saved = { epoch: 4, tabs: [] }
  const storage = { read: async () => structuredClone(saved), write: async value => Object.assign(saved, value) }
  const f = fixture(storage)
  let tasks, scope
  const show = () => {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
  }
  try {
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.doc.addEventListener('sherlock:image-factory-session', event => { scope = event.detail.sessionId })
    show()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: 'native-session', busy: false }))
    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: expect.stringMatching(/^image-task-/), busy: false }))
    const latest = tasks.active
    const selected = 'native-session'
    f.events('task-title', { scope: latest, title: '已编辑图像' })
    const expectedTabs = [{ scope: selected }, { scope: latest, title: '已编辑图像' }]
    f.events('task-action', { kind: 'select', scope: selected })

    for (const [surface, sessionId] of [['browser', 'browsing'], ['notes', 'writing'], ['knowledge', undefined]]) {
      f.doc.body.dataset.workspaceSurface = surface
      if (sessionId) {
        f.sessionsState.byId[sessionId] = { blank: true }
        f.sessionCatalog.open(sessionId)
      } else f.sessionCatalog.clear()
      show()
      expect(f.sessionsState.current).toBe(selected)
      expect(scope).toBe(selected)
      expect(tasks).toMatchObject({ active: selected, tabs: expectedTabs })
    }
    // A workspace owner can publish its native session after the app has resumed its canvas.
    f.sessionsState.byId['late-workspace'] = { blank: true }
    f.sessionCatalog.open('late-workspace')
    expect(f.sessionsState.current).toBe(selected)
    expect(scope).toBe(selected)
    expect(tasks).toMatchObject({ active: selected, tabs: expectedTabs })
    expect(f.sessionCatalog.create).toHaveBeenCalledOnce()
    expect(saved.tabs).toEqual(expectedTabs)

    f.doc.body.dataset.workspaceSurface = 'browser'
    f.events('reset')
    f.sessionCatalog.open('browsing')
    show()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: latest, tabs: expectedTabs, busy: false }))
    expect(f.sessionCatalog.create).toHaveBeenCalledOnce()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('opens a fresh image gallery in the new default while preserving the previous edited tab', async () => {
  const projects = new Map([['native-session', 'original-workspace'], ['new-workspace-chat', 'new-workspace']])
  let pendingProject
  const f = fixture(undefined, undefined, (id = f.sessionsState.current) => id == null ? pendingProject : projects.get(id))
  let tasks
  const showImages = () => {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
  }
  try {
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    showImages()
    expect(tasks.active).toBe('native-session')

    f.doc.body.dataset.workspaceSurface = 'browser'
    pendingProject = 'new-workspace'
    f.sessionsState.byId['new-workspace-chat'] = { blank: true }
    f.sessionCatalog.open('new-workspace-chat')
    showImages()
    expect(f.sessionsState.current).toBeUndefined()
    expect(tasks.tabs.map(tab => tab.scope)).toEqual(['native-session', null])

    f.doc.body.dataset.workspaceSurface = 'notes'
    projects.set('new-workspace-note', 'new-workspace')
    f.sessionsState.byId['new-workspace-note'] = { blank: true }
    f.sessionCatalog.open('new-workspace-note')
    showImages()
    expect(f.sessionsState.current).toBeUndefined()
    expect(tasks.tabs).toHaveLength(2)

    f.doc.body.dataset.workspaceSurface = 'browser'
    pendingProject = 'another-workspace'
    f.sessionCatalog.clear()
    showImages()
    expect(f.sessionsState.current).toBeUndefined()
    expect(tasks.active).toBeNull()
    expect(f.sessionCatalog.create).not.toHaveBeenCalled()
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.abort()
  }
})

it.each(['new-workspace', null])('keeps untouched image tabs on return after selecting %s elsewhere', async project => {
  const original = 'original-workspace'
  let preferred = original
  const empty = 'native-session'
  const scopes = [empty, 'saved-canvas', 'another-empty-tab']
  const storage = {
    read: async () => ({ epoch: 4, tabs: scopes.map(scope => ({ scope })) }),
    write: vi.fn(async () => {}),
  }
  const f = fixture(storage, undefined, () => original, {
    getDefaultWorkspace: () => preferred,
  })
  let tasks, canvasScope
  const show = () => {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
  }
  try {
    for (const id of scopes) f.sessionsState.byId[id] = { blank: true }
    f.shells.get(empty).snapshot.draft = ''
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.doc.addEventListener('sherlock:image-factory-session', event => { canvasScope = event.detail.sessionId })
    show()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: empty, busy: false }))
    f.doc.body.dataset.workspaceSurface = 'browser'
    preferred = project
    if (project === null) {
      f.doc.body.dataset.workspaceSurface = 'image-factory'
      f.doc.dispatchEvent(new f.win.CustomEvent('sherlock:workspace-surface-change', { detail: { back: true } }))
    } else show()

    const expected = [...scopes, null]
    expect(tasks.tabs.map(tab => tab.scope)).toEqual(expected)
    expect(tasks).toMatchObject({ active: null, canRestore: false })
    expect(canvasScope).toBeNull()
    expect(f.sessionsState.current).toBeUndefined()
    expect(f.sessionCatalog.create).not.toHaveBeenCalled()
    expect(storage.write.mock.lastCall[0].tabs.map(tab => tab.scope)).toEqual(expected)

    f.events('task-action', { kind: 'select', scope: 'saved-canvas' })
    expect(tasks.active).toBe('saved-canvas')
    expect(canvasScope).toBe('saved-canvas')
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.abort()
  }
})

it('preserves legacy unmarked galleries and tracks new ones when the cleanup bridge is unavailable', async () => {
  const empty = 'native-session'
  const edited = { scope: 'edited-tab', title: '已编辑的图像' }
  const stored = [{ scope: empty }, { scope: 'old-empty-tab', pinned: true }, edited]
  const storage = { read: async () => ({ epoch: 1, tabs: stored }), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  let tasks
  const open = () => {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
  }
  try {
    // An unrelated conversation in the same native session is still an untouched image gallery.
    for (const { scope } of stored) f.sessionsState.byId[scope] = { blank: scope !== 'old-empty-tab' }
    f.shells.get(empty).snapshot.draft = ''
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    open()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: empty, tabs: stored, busy: false }))

    const expected = [...stored]
    for (let attempt = 0; attempt < 2; attempt++) {
      const previous = tasks.active
      f.events('task-action', { kind: 'new' })
      await vi.waitFor(() => expect(tasks).toMatchObject({ busy: false, active: expect.not.stringMatching(previous) }))
      expected.push({ scope: tasks.active, temporary: true })
      expect(tasks.tabs).toEqual(expected)
      expect(tasks.canRestore).toBe(false)
    }
    f.events('task-action', { kind: 'select', scope: edited.scope })
    expect(tasks).toMatchObject({ active: edited.scope, tabs: expected })
    expect(storage.write.mock.lastCall[0].tabs).toEqual(expected)

    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(tasks).toMatchObject({ busy: false, active: expect.stringMatching(/^image-task-/) }))
    const active = tasks.active
    expected.push({ scope: active, temporary: true })
    f.doc.body.dataset.workspaceSurface = 'browser'
    f.doc.dispatchEvent(new f.win.CustomEvent('sherlock:workspace-surface-change'))
    expect(storage.write.mock.lastCall[0].tabs).toEqual(expected)
    open()
    expect(tasks).toMatchObject({ active, tabs: expected })
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.abort()
  }
})

it('keeps an explicit sidebar selection when creating another image at the history limit', async () => {
  const stored = [{ scope: 'native-session' }, ...Array.from({ length: 31 }, (_, index) => ({ scope: 'tab-' + index }))]
  const f = fixture({ read: async () => ({ epoch: 4, tabs: stored }), write: async () => {} })
  let tasks
  const errors = vi.fn()
  try {
    for (const { scope } of stored) f.sessionsState.byId[scope] = { blank: true }
    f.sessionsState.byId['extra-tab'] = { blank: true }
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-task-state', ({ detail }) => { tasks = detail })
    f.doc.addEventListener('sherlock:image-factory-task-error', errors)
    f.events('request-session', { entry: true })
    await vi.waitFor(() => expect(tasks).toMatchObject({ tabs: stored, busy: false }))
    f.events('task-action', { kind: 'new' })
    f.events('canvas-intent', 'extra-tab')
    f.sessionCatalog.open('extra-tab')
    f.events('canvas-intent-ended', 'extra-tab')
    await vi.waitFor(() => expect(tasks.busy).toBe(false))
    expect(tasks.active).toBe('extra-tab')
    expect(f.sessionsState.current).toBe('extra-tab')
    expect(tasks.tabs).toHaveLength(32)
    expect(tasks.tabs).toContainEqual({ scope: 'extra-tab' })
    expect(tasks.tabs.some(tab => tab.scope?.startsWith('image-task-'))).toBe(true)
    for (const { scope } of stored) expect(f.sessionCatalog.binding(scope)).toBeDefined()
    expect(errors).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('shows a new tab while the Host is creating its session and rolls back on failure', async () => {
  const storage = { read: async () => ({ epoch: 4, tabs: [] }), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    let tasks, fail
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    const error = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-task-error', error)
    f.events('request-session', { entry: true })
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: 'native-session', busy: false }))
    storage.write.mockClear()

    f.sessionCatalog.create.mockImplementationOnce(() => new Promise((_, reject) => { fail = reject }))
    f.events('task-action', { kind: 'new' })
    const provisional = tasks.tabs.at(-1).scope
    expect(provisional).toMatch(/^image-task-/)
    expect(tasks).toMatchObject({ active: provisional, creating: provisional, busy: true })
    expect(f.sessionsState.current).toBe('native-session')
    expect(storage.write).not.toHaveBeenCalled()
    expect(f.binding.fill('旧会话不能收到这条提示词')).toBe(false)
    await expect(f.binding.prompt(f.session, [{ type: 'text', text: '生成一张海报' }], 'queue')).rejects.toThrow('正在创建')
    expect(f.session.prompt).not.toHaveBeenCalled()

    fail(Error('Host 暂不可用'))
    await vi.waitFor(() => expect(error).toHaveBeenCalledOnce())
    expect(tasks).toMatchObject({ active: 'native-session', busy: false, tabs: [{ scope: 'native-session' }] })
    expect(tasks.tabs).toHaveLength(1)
    expect(storage.write).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('can create and reopen images at the saved history limit without losing drafts or saved canvases', async () => {
  const tabs = [{ scope: 'native-session' }, { scope: null }, { scope: 'pinned', pinned: true },
    ...Array.from({ length: 29 }, (_, i) => ({ scope: 'image-task-' + i, title: '海报 ' + i }))]
  const storage = { read: async () => ({ epoch: 1, tabs }), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  let state
  const errors = []
  try {
    for (const { scope } of tabs) if (scope) f.sessionsState.byId[scope] = { blank: false }
    f.doc.addEventListener('sherlock:image-factory-task-state', e => { state = e.detail })
    f.doc.addEventListener('sherlock:image-factory-task-error', e => errors.push(e.detail.message))
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session')
    await vi.waitFor(() => expect(state).toMatchObject({ active: 'native-session', busy: false }))

    f.sessionCatalog.create.mockRejectedValueOnce(Error('创建失败'))
    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(errors).toEqual(['创建失败']))
    expect(state.tabs).toEqual(tabs)

    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => expect(state.busy).toBe(false))
    const created = state.active
    expect(created).not.toBe('native-session')
    expect(state.tabs).toHaveLength(32)
    expect(state.tabs).toEqual(expect.arrayContaining(tabs.slice(0, 3)))
    expect(state.tabs.some(tab => tab.scope === 'image-task-0')).toBe(false)
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')

    const reopen = id => {
      f.events('canvas-intent', id)
      f.sessionCatalog.open(id)
      f.events('request-session', { reopen: id, entry: true })
      f.events('canvas-intent-ended', id)
      expect(state.active).toBe(id)
      expect(state.tabs).toHaveLength(32)
      expect(state.tabs.some(tab => tab.scope === id)).toBe(true)
    }
    reopen('image-task-0')
    expect(state.tabs).toContainEqual(tabs[3])
    f.sessionsState.byId['older-canvas'] = { blank: false }
    reopen('older-canvas')
    f.events('task-action', { kind: 'restore' })
    expect(state.active).not.toBe('older-canvas')
    expect(state.tabs).toHaveLength(32)
    expect(state.tabs).toEqual(expect.arrayContaining(tabs.slice(1, 3)))
    expect(errors).toEqual(['创建失败'])
    for (const [value] of storage.write.mock.calls) {
      expect(value.tabs.length).toBeLessThanOrEqual(32)
      expect(new Set([...value.tabs, ...(value.closed ?? [])].map(tab => tab.scope)).size).toBe(value.tabs.length + (value.closed?.length ?? 0))
    }
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.close()
  }
})

it('keeps a closed canvas tab closed when Home leaves an older native scope to be restored', async () => {
  const saved = { epoch: 4, tabs: [] }
  const storage = {
    read: async () => structuredClone(saved),
    write: async value => { Object.assign(saved, { ...value, closed: value.closed ?? [] }) },
  }
  const f = fixture(storage)
  try {
    const states = []
    f.doc.addEventListener('sherlock:image-factory-task-state', event => states.push(event.detail))
    const latest = () => states.at(-1)
    const show = () => { f.doc.body.dataset.workspaceSurface = 'image-factory'; f.events('request-session') }
    show()
    await vi.waitFor(() => expect(latest()).toMatchObject({ active: 'native-session', busy: false }))
    f.events('task-action', { kind: 'new' })
    await vi.waitFor(() => { expect(latest().tabs).toHaveLength(2); expect(latest().busy).toBe(false) })
    const closed = latest().active
    f.events('task-action', { kind: 'close', scope: closed })
    expect(latest().tabs.map(tab => tab.scope)).toEqual(['native-session'])
    expect(saved.closed).toEqual([{ scope: closed, temporary: true }])

    f.sessionCatalog.clear()
    delete f.doc.body.dataset.workspaceSurface
    show()
    f.events('request-session', { entry: true })
    // A stored standalone draft has a different scope, even when it has
    // exactly the same title and pixels as the task the user closed.
    expect(latest().tabs.map(tab => tab.scope)).toEqual(['native-session'])
    expect(f.sessionsState.current).toBe('native-session')
    delete f.doc.body.dataset.workspaceSurface
    // The native session can be reselected by the surrounding workspace.
    f.sessionCatalog.open(closed)
    show()
    expect(latest().tabs.some(tab => tab.scope === closed)).toBe(false)
    expect(f.sessionsState.current).toBe('native-session')

    // A renderer/account reload starts by reading the durable closed record.
    delete f.doc.body.dataset.workspaceSurface
    f.events('reset')
    saved.tabs.push({ scope: closed })
    f.sessionCatalog.open(closed)
    show()
    await vi.waitFor(() => expect(latest()).toMatchObject({ active: 'native-session', busy: false }))
    expect(latest().tabs.map(tab => tab.scope)).toEqual(['native-session'])

    // Following an explicit canvas source can reopen the same stored work.
    delete f.doc.body.dataset.workspaceSurface
    f.sessionCatalog.open(closed)
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { reopen: closed })
    expect(latest().active).toBe(closed)
    expect(latest().tabs.map(tab => tab.scope)).toEqual(['native-session', closed])
    expect(saved.closed).toEqual([])

    // The close animation may deliver its action after Home has hidden Images.
    f.sessionCatalog.clear()
    delete f.doc.body.dataset.workspaceSurface
    f.events('task-action', { kind: 'close', scope: closed })
    expect(f.sessionsState.current).toBeUndefined()
    f.sessionCatalog.open(closed)
    show()
    expect(latest().active).toBe('native-session')

    f.events('canvas-intent', closed)
    f.sessionCatalog.open(closed)
    f.events('canvas-intent-ended', closed)
    expect(latest().active).toBe(closed)
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('opens a blank board workspace session in its own canvas scope', async () => {
  const f = fixture()
  try {
    const sessionId = 'board-app-board-file-session'
    f.sessionsState.byId[sessionId] = { blank: true }
    f.sessionCatalog.open(sessionId)
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const select = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-session', select)
    f.events('request-session', { entry: true })
    expect(select).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { sessionId } }))
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('keeps a legacy standalone draft parked even when its neighboring task is unavailable', async () => {
  const draft = { scope: null, title: 'alpha-257x149' }
  let saved = { epoch: 4, tabs: [{ scope: 'unavailable-session' }], closed: [draft] }
  const storage = { read: async () => structuredClone(saved),
    write: vi.fn(async value => { saved = structuredClone(value) }) }
  const f = fixture(storage)
  try {
    f.sessionCatalog.clear()
    const scope = vi.fn()
    let tasks
    f.doc.addEventListener('sherlock:image-factory-session', event => scope(event.detail.sessionId))
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    const show = () => {
      f.doc.body.dataset.workspaceSurface = 'image-factory'
      f.events('request-session', { entry: true })
    }
    show()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: expect.stringMatching(/^image-task-/), busy: false }))
    const created = tasks.active
    expect(scope).not.toHaveBeenCalledWith(null)
    expect(tasks.tabs).not.toContainEqual(draft)
    f.events('task-action', { kind: 'restore' })
    expect(tasks.active).toBeNull()
    expect(scope).toHaveBeenLastCalledWith(null)

    delete f.sessionsState.byId[created]
    storage.write.mockClear()
    f.events('task-action', { kind: 'close', scope: null })
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: expect.stringMatching(/^image-task-/), busy: false }))
    expect(tasks.active).not.toBe(created)
    expect(storage.write).toHaveBeenCalledOnce()
    expect(saved.closed).toEqual([draft])
    delete f.doc.body.dataset.workspaceSurface
    f.sessionCatalog.clear()
    f.events('reset')
    show()
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: expect.stringMatching(/^image-task-/), busy: false }))
    expect(tasks.tabs).not.toContainEqual(draft)
    expect(scope).toHaveBeenLastCalledWith(tasks.active)
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('uses a blank spreadsheet session scope instead of the detached image draft', async () => {
  const closed = 'image-task-closed-alpha'
  const storage = { read: async () => ({ epoch: 4, tabs: [], closed: [{ scope: closed, title: 'alpha-257x149' }] }), write: vi.fn(async () => {}) }
  const f = fixture(storage)
  try {
    f.sessionsState.byId[closed] = { blank: true }
    f.updateBlank(true)
    let tasks
    const canvas = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    f.doc.addEventListener('sherlock:image-factory-session', canvas)
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
    await vi.waitFor(() => expect(tasks).toMatchObject({ active: f.session.sessionId, busy: false,
      tabs: [{ scope: f.session.sessionId }] }))
    expect(canvas).toHaveBeenLastCalledWith(expect.objectContaining({ detail: { sessionId: f.session.sessionId } }))
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('keeps an imported draft outside a blank native session until its first canvas prompt is admitted', async () => {
  const f = fixture()
  try {
    f.respond()
    const transitions = []
    let tasks
    f.doc.addEventListener('sherlock:image-factory-task-state', event => { tasks = event.detail })
    const selected = vi.fn(event => {
      transitions.push(['select', event.detail.sessionId])
      return event.detail.sessionId
    })
    const adoptions = vi.fn(event => {
      transitions.push(['adopt', event.detail.sessionId])
      f.events('adopted', { sessionId: event.detail.sessionId })
    })
    f.doc.addEventListener('sherlock:image-factory-session', selected)
    f.doc.addEventListener('sherlock:image-factory-adopt', adoptions)
    f.sessionCatalog.clear()
    f.updateBlank(true)
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { entry: true })
    f.events('task-title', { scope: null, title: '导入的海报' })
    f.handoff()
    expect(selected.mock.results.at(-1)?.value).toBeNull()
    expect(tasks.tabs).toEqual([{ scope: null, title: '导入的海报' }])
    const content = [{ type: 'text', text: '修改导入的海报' }]
    f.session.prompt.mockResolvedValueOnce({ ok: false })
    await f.binding.prompt(f.session, content, 'queue')
    expect(adoptions).not.toHaveBeenCalled()
    await f.binding.prompt(f.session, content, 'queue')
    expect(adoptions).not.toHaveBeenCalled()
    f.state.chat.order.push('user')
    f.state.chat.nodes.set('user', { kind: 'user', data: { content: f.session.prompt.mock.calls.at(-1)[0] } })
    f.state.running = true
    f.updateBlank(false)
    expect(selected.mock.results.at(-1)?.value).toBeNull()
    for (const listener of f.listeners) listener()
    expect(adoptions).toHaveBeenCalledOnce()
    expect(transitions.slice(-2)).toEqual([['adopt', f.session.sessionId], ['select', f.session.sessionId]])
    expect(tasks.tabs).toEqual([{ scope: f.session.sessionId, title: '导入的海报' }])
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('adds workspace context to the real native prompt while leaving ordinary chat unchanged', async () => {
  const f = fixture()
  try {
    f.respond()
    const content = [{ type: 'text', text: '按刚讨论的美国国债晨会封面方案，现在请生成一张 16:9 的编辑部风格插画。左侧预留标题空间。' }]
    f.doc.body.dataset.workspaceSurface = 'browser'
    await f.binding.prompt(f.session, content, 'queue')
    expect(f.session.prompt).toHaveBeenLastCalledWith(content, 'queue')
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    await f.binding.prompt(f.session, content, 'queue')
    const [nativeContent, mode] = f.session.prompt.mock.calls.at(-1)
    expect(mode).toBe('queue')
    expect(readImageFactoryContext(nativeContent[0].text)).toMatchObject({ operation: 'generate', text: content[0].text })
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('binds a labeled cover brief to the native canvas and keeps the full creative instructions', async () => {
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const text = '视觉执行E1：现在生成一张新的16:9基金晨会封面，主题是美国国债曲线复盘。深藏青底、右侧放一条细金色曲线，左侧三分之一纯净留给标题，整图不要出现任何文字、数字或水印。作为新素材加入这份验收画布。'
    await f.binding.prompt(f.session, [{ type: 'text', text }], 'queue')
    expect(readImageFactoryContext(f.session.prompt.mock.calls.at(-1)[0][0].text)).toMatchObject({ operation: 'generate', text })
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('sends greetings, image analysis and advice as ordinary messages in Images', async () => {
  const f = fixture()
  const prepare = vi.fn()
  f.doc.addEventListener('sherlock:image-factory-prepare', prepare)
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const image = { type: 'image', data: 'QkJC', mediaType: 'image/png', name: '参考.png' }
    for (const text of ['视觉讨论D1：给基金晨会做一幅16:9封面时，标题区放左侧，哪种构图能留出足够空间？这轮只讨论构图，不生成或修改图片。', '帮我分析这句话：“现在生成一张封面”。', '你好', '看看这张图片有什么问题', '帮我分析这张海报，怎么改更好？',
      '生成图片的提示词怎么写？', '现在生成图片需要多久？', '先讨论财政部收益率晨会的封面配色和构图，只给建议，暂时不要出图。', 'Please write a prompt to generate an image', 'How can I adapt this poster?', 'Adapt this copy for the poster.', '不要生成图片，先给建议']) {
      const content = [{ type: 'text', text }, image]
      expect(await f.binding.prompt(f.session, content, 'queue')).toEqual({ ok: true })
      expect(f.session.prompt).toHaveBeenLastCalledWith(content, 'queue')
    }
    expect(prepare).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('sends background removal through the shared native session with only the current canvas reference', async () => {
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const id = f.win.crypto.randomUUID()
    const reported = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-cutout-result', reported)
    expect(f.events('cutout', { id, prompt: '去除当前图片的背景，保留主体。' }, true)).toBe(false)
    await vi.waitFor(() => expect(reported).toHaveBeenCalledTimes(1))
    const [[content, mode]] = f.session.prompt.mock.calls
    expect(mode).toBe('queue')
    expect(readImageFactoryContext(content[0].text)).toMatchObject({ id, operation: 'cutout', internalReference: true })
    expect(content.slice(1)).toEqual([{ type: 'image', data: 'AAAA', mediaType: 'image/png', name: '当前画布' }])
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('submits an anchored comment with a reference through the native session without replacing the composer draft', async () => {
  const f = fixture()
  try {
    f.sessionsState.current = undefined
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const submitted = new Promise(resolve => f.doc.addEventListener('sherlock:image-factory-comment-result', event => resolve(event.detail), { once: true }))
    const id = 'fc7906e2-8e95-4ccd-84af-a1e58247fe51'
    expect(f.events('comment', { id, prompt: '把框内的物件换成绿色' }, true)).toBe(false)
    expect(await submitted).toEqual({ id, error: undefined })
    expect(f.session.prompt).toHaveBeenCalledOnce()
    const [[content]] = f.session.prompt.mock.calls
    expect(readImageFactoryContext(content[0].text)).toMatchObject({
      id, operation: 'region', internalReference: true, editBounds: { left: .2, top: .2, right: .8, bottom: .8 }
    })
    expect(content[1]).toMatchObject({ type: 'image', data: 'AAAA', mediaType: 'image/png' })
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('unlocks the canvas when ordinary session admission rejects a command', async () => {
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.session.prompt.mockResolvedValueOnce({ ok: false })
    const settled = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-settled', settled)
    await f.binding.prompt(f.session, [{ type: 'text', text: '修改图片' }], 'queue')
    expect(settled).toHaveBeenCalledOnce()
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('unlocks a removed queued image request while an unrelated turn keeps running', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.state.running = true
    const settled = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-settled', settled)
    await f.binding.prompt(f.session, [{ type: 'text', text: '制作第一张活动海报' }], 'queue')
    const [[content]] = f.session.prompt.mock.calls
    const id = readImageFactoryContext(content[0].text).id
    const other = { placement: 'queued', content: [{ type: 'text', text: '无关的排队对话' }] }
    const publish = queue => { f.state.queue = queue; for (const listener of f.listeners) listener() }
    publish([{ placement: 'queued', content }, other])
    await vi.advanceTimersByTimeAsync(2000)
    expect(settled).not.toHaveBeenCalled()
    publish([other])
    await vi.advanceTimersByTimeAsync(1000)
    publish([other])
    await vi.advanceTimersByTimeAsync(1000)
    expect(settled).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ detail: { id } }))
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose(); vi.useRealTimers(); await f.win.happyDOM.abort() }
})

it('keeps a queued image request through its handoff to the durable native turn', async () => {
  vi.useFakeTimers()
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const settled = vi.fn()
    const publish = () => { for (const listener of f.listeners) listener() }
    f.doc.addEventListener('sherlock:image-factory-settled', settled)
    await f.binding.prompt(f.session, [{ type: 'text', text: '生成下一张海报' }], 'queue')
    const [[content]] = f.session.prompt.mock.calls
    f.state.queue = [{ placement: 'queued', content }]
    publish()
    f.state.queue = []
    publish()
    await vi.advanceTimersByTimeAsync(500)
    f.state.chat.order.push('user')
    f.state.chat.nodes.set('user', { kind: 'user', data: { content } })
    f.state.running = true
    publish()
    await vi.advanceTimersByTimeAsync(2000)
    expect(settled).not.toHaveBeenCalled()
    expect(f.listeners.size).toBe(1)
    f.state.running = false
    publish()
    await vi.advanceTimersByTimeAsync(1600)
    expect(settled).toHaveBeenCalledOnce()
  } finally { f.binding.dispose(); vi.useRealTimers(); await f.win.happyDOM.abort() }
})

it('projects a completed native tool receipt once even after the canvas is hidden', async () => {
  const f = fixture()
  try {
    f.respond()
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    await f.binding.prompt(f.session, [{ type: 'text', text: '制作活动海报' }], 'queue')
    const [[content]] = f.session.prompt.mock.calls
    const { id } = readImageFactoryContext(content[0].text)
    f.sessionsState.byId[f.session.sessionId].title = '活动海报会话'
    const attachment = { attachmentId: 'generated-png', mediaType: 'image/png', width: 200, height: 280 }
    f.state.chat.order.push('tool')
    f.state.chat.nodes.set('tool', { kind: 'tool-call', data: { root: {
      callId: 'native-image-call', name: 'image_generate', content: [
        { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-generation', ok: true, image: attachment, factory: { id } }) },
        { type: 'image', attachment },
      ],
    } } })
    f.session.readAttachment.mockResolvedValue({ ok: true, value: { attachment, data: Uint8Array.of(1, 2, 3) } })
    const delivered = new Promise(resolve => f.doc.addEventListener('sherlock:image-factory-deliver', event => {
      URL.revokeObjectURL(event.detail.url)
      resolve(event.detail)
    }, { once: true }))
    f.doc.body.dataset.workspaceSurface = 'knowledge'
    for (const listener of f.listeners) listener()
    for (const listener of f.listeners) listener()
    expect(await delivered).toMatchObject({ id, sessionId: 'native-session', sessionTitle: '活动海报会话', revoke: true })
    expect(f.session.readAttachment).toHaveBeenCalledExactlyOnceWith('generated-png')
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('uses the shared composer draft when switching gallery examples', async () => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    expect(f.events('use-prompt', { prompt: '样例一' }, true)).toBe(false)
    expect(f.events('use-prompt', { prompt: '样例二' }, true)).toBe(false)
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字\n\n样例二')
    expect(f.session.prompt).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('keeps the uploaded reference visible and appends the current canvas privately', async () => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const canvas = { data: 'QUFB', mediaType: 'image/png' }
    const title = '花市海报'.repeat(30)
    f.doc.addEventListener('sherlock:image-factory-prepare', ({ detail }) => {
      expect(detail.uploaded).toBe(true)
      f.events('prepared', { id: detail.id, operation: 'edit', size: '1024x1536', width: 1080, height: 1350, title, reference: canvas })
    })
    const image = { type: 'image', data: 'QkJC', mediaType: 'image/png', name: '色卡.png' }
    const request = { type: 'text', text: '参考色卡，给当前海报换色' }
    await f.binding.prompt(f.session, [request, image], 'queue')
    const [[content]] = f.session.prompt.mock.calls
    expect(readImageFactoryContext(content[0].text)).toMatchObject({ title: title.slice(0, 100), internalReference: true })
    expect(content.slice(1)).toEqual([image, { type: 'image', ...canvas, name: '当前画布' }])
    await expect(f.binding.prompt(f.session, [request, image, image, image, image], 'queue')).rejects.toThrow('最多可再附加三张')
    expect(f.session.prompt).toHaveBeenCalledOnce()
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('replaces each conversation’s gallery example after switching conversations', async () => {
  const f = fixture()
  try {
    const other = {
      snapshot: { draft: '另一个会话的文字' },
      setDraft(draft) { this.snapshot.draft = draft },
    }
    f.shells.set('other-session', other)
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const select = prompt => f.events('use-prompt', { prompt }, true)
    select('山脊徒步\n画面比例为 16:9。')
    f.sessionsState.current = 'other-session'
    select('橄榄绿香氛\n画面比例为 4:5。')
    f.sessionsState.current = f.session.sessionId
    select('提灯的狐狸\n画面比例为 4:5。')
    expect(f.shell.snapshot.draft).toBe('保留未发送的文字\n\n提灯的狐狸\n画面比例为 4:5。')
    expect(other.snapshot.draft).toBe('另一个会话的文字\n\n橄榄绿香氛\n画面比例为 4:5。')
    expect(f.session.prompt).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('returns a fresh session to the gallery template without sending a prompt', async () => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session')
    const completed = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-task-created', ({ detail }) => completed(detail))
    const requestId = f.win.crypto.randomUUID()
    f.events('task-action', { kind: 'new', requestId })
    await vi.waitFor(() => expect(completed).toHaveBeenCalledOnce())
    expect(completed).toHaveBeenCalledWith({ requestId, scope: f.sessionsState.current })
    expect(f.sessionsState.current).toMatch(/^image-task-/)
    expect(f.session.prompt).not.toHaveBeenCalled()
    expect(f.shell.setDraft).not.toHaveBeenCalled()
  } finally { f.binding.dispose(); await f.win.close() }
})

it.each(['click','insertText','insertFromPaste','insertCompositionText'])('confirms the inline layer reference in place on %s', async action => {
  const f = fixture(undefined, (shell, occurrenceId, trailingSpace) => {
    const { snapshot } = shell
    const occurrence = snapshot.occurrences.find(entry => entry.occurrenceId === occurrenceId)
    if (!occurrence) return null
    const removedLength = trailingSpace ? 2 : 1
    const { offset } = occurrence
    snapshot.draft = snapshot.draft.slice(0, offset) + snapshot.draft.slice(offset + removedLength)
    snapshot.occurrences = snapshot.occurrences.filter(entry => entry !== occurrence)
    snapshot.draftRev++
    return { caret: offset, removedLength }
  })
  const { imageLayerReferenceCodec } = await import('../scripts/lib/image-factory-layer-references.mjs')
  const codec = imageLayerReferenceCodec().codec
  const { snapshot } = f.shell
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    Object.assign(snapshot, { draft: '标题改成新品发布', occurrences: [], draftRev: 1, phase: 'plain' })
    const panel = f.doc.body.appendChild(f.doc.createElement('div'))
    panel.id = 'odyssey-right-workspace-panel'
    const input = panel.appendChild(f.doc.createElement('textarea'))
    input.value = snapshot.draft
    input.setSelectionRange(2, 2)
    let count = 0
    f.shell.insertReference = vi.fn((reference, { start }) => {
      snapshot.draft = snapshot.draft.slice(0, start) + '\ufffc ' + snapshot.draft.slice(start)
      snapshot.occurrences.push({ ...reference, offset: start, occurrenceId: String(++count) })
      snapshot.draftRev++
      return true
    })
    f.shell.updateReferenceOccurrence = vi.fn((id, reference) => {
      const index = snapshot.occurrences.findIndex(entry => entry.occurrenceId === id)
      snapshot.occurrences[index] = { ...snapshot.occurrences[index], ...reference }
      return true
    })
    const target = { scope: 'native-session', sceneId: f.win.crypto.randomUUID(), layerId: f.win.crypto.randomUUID(), label: '主标题' }
    f.events('state', { current: true, busy: false })
    f.events('reference-layer', target)
    expect(f.shell.insertReference).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ source: 'image-factory-layer', label: '主标题' }),
      { start: 2, end: 2, draftRev: 1 })
    expect(snapshot.draft).toBe('标题\ufffc 改成新品发布')
    const first = snapshot.occurrences[0]
    expect(JSON.parse(first.ref)).toMatchObject({ ...target, provisional: true })
    expect(await codec.serialize(first.ref)).toBe('')
    expect(codec.clipboardText(first.ref)).toBe('')
    const inputEvent = inputType => new f.win.InputEvent('beforeinput',{bubbles:true,inputType,data:'新'})
    f.doc.body.appendChild(f.doc.createElement('textarea')).dispatchEvent(inputEvent('insertText'))
    input.dispatchEvent(inputEvent('deleteContentBackward'))
    expect(f.shell.updateReferenceOccurrence).not.toHaveBeenCalled()
    if(action==='click')f.binding.confirmLayerPreview(f.shell)
    else input.dispatchEvent(inputEvent(action))
    expect(f.shell.updateReferenceOccurrence).toHaveBeenCalledExactlyOnceWith(first.occurrenceId, expect.objectContaining({
      ref: JSON.stringify(target), clipboardText: target.label,
    }))
    expect(snapshot.occurrences[0]).toMatchObject({ occurrenceId: first.occurrenceId, offset: 2 })
    expect(await codec.serialize(snapshot.occurrences[0].ref)).toContain('〔odyssey-layer:')
    f.events('reference-layer', { ...target, label: '副标题', layerId: f.win.crypto.randomUUID() })
    expect(snapshot.occurrences).toHaveLength(2)
    expect(f.binding.clearLayerPreview()).toMatchObject({ removedLength: 2 })
    expect(snapshot.occurrences).toHaveLength(1)
    expect(snapshot.draft).toBe('标题\ufffc 改成新品发布')
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('preserves interleaved layer positions and streams each new receipt before the turn finishes', async () => {
  const f = fixture()
  const { imageLayerReferenceCodec } = await import('../scripts/lib/image-factory-layer-references.mjs')
  const sceneId = f.win.crypto.randomUUID(), layerId = f.win.crypto.randomUUID()
  const first = { scope: 'native-session', sceneId, layerId, label: '主标题' }
  const second = { ...first, layerId: f.win.crypto.randomUUID(), label: '副标题' }
  const prepared = vi.fn(({ detail }) => f.events('prepared', {
    id: detail.id, operation: 'layer', size: '1024x1536', width: 200, height: 280, title: '易方达模板',
    targetLayers: detail.layers.map(({ key, label }) => ({ key, label, kind: 'text', description: '现有文字' })),
  }))
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-prepare', prepared)
    const encode = data => imageLayerReferenceCodec().codec.serialize(JSON.stringify(data))
    const [a, b] = await Promise.all([encode(first), encode(second)])
    await f.binding.prompt(f.session, [{ type: 'text', text: a + '改为新品发布，' + b + '改为蓝色，' + a + '居中。' }], 'queue')
    expect(prepared.mock.calls[0][0].detail.layers).toEqual([{ ...first, key: 1 }, { ...second, key: 2 }])
    const content = f.session.prompt.mock.calls[0][0]
    const message = readImageFactoryContext(content[0].text)
    expect(message).toMatchObject({ text: '〔图层 1：主标题〕改为新品发布，〔图层 2：副标题〕改为蓝色，〔图层 1：主标题〕居中。',
      operation: 'layer', internalReference: false, targetLayers: [{ key: 1, kind: 'text' }, { key: 2, kind: 'text' }] })
    const deliver = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-deliver-layers', deliver)
    const publish = (key, node) => {
      f.state.chat.order.push(key)
      f.state.chat.nodes.set(key, node)
      for (const notify of f.listeners) notify()
    }
    f.state.running = true
    publish('user', { kind: 'user', data: { content } })
    const tool = (target, patch) => ({ kind: 'tool-call', data: { root: { name: 'image_edit_layer', content: [
      { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-layer-edit', id: message.id, target, patch }) },
    ] } } })
    publish('subtitle', tool(2, { color: '#005098' }))
    publish('title', tool(1, { text: '新品发布' }))
    const edits=()=>deliver.mock.calls.map(([event])=>event.detail.edits)
    expect(edits()).toEqual([[{key:2,patch:{color:'#005098'}}],[{key:1,patch:{text:'新品发布'}}]])
    expect(deliver.mock.calls.every(([event])=>event.detail.live===true&&event.detail.sessionId===f.session.sessionId)).toBe(true)
    const settled=vi.fn()
    f.doc.addEventListener('sherlock:image-factory-settled',settled)
    f.state.running = false
    publish('position', tool(1, {text:'新品发布',align:'center'}))
    expect(edits()[2]).toEqual([{key:1,patch:{align:'center'}}])
    await vi.waitFor(()=>expect(settled).toHaveBeenCalledOnce(),{timeout:2000})
    expect(deliver).toHaveBeenCalledTimes(3)
    const stale = await encode({ ...first, scope: 'other-board' })
    await expect(f.binding.prompt(f.session, [{ type: 'text', text: stale + '改为别的' }], 'queue')).rejects.toThrow('另一个画板')
    expect(f.session.prompt).toHaveBeenCalledOnce()
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

async function liveImageFixture(history = 0){
  const f=fixture()
  for (let i = 0; i < history; i++) {
    const key = 'history-' + i
    f.state.chat.order.push(key)
    f.state.chat.nodes.set(key, { kind: 'assistant', data: { text: '原有对话' } })
  }
  f.doc.body.dataset.workspaceSurface='image-factory'
  const layers=[{key:1,kind:'text',label:'标题',description:'旧标题'},{key:2,kind:'image',label:'底图',description:''}]
  f.doc.addEventListener('sherlock:image-factory-prepare',({detail})=>f.events('prepared',{
    id:detail.id,sessionId:f.session.sessionId,operation:'layer',size:'1024x1536',width:960,height:1440,title:'模板',wholeCanvas:true,
    targetLayers:layers,reference:{data:'AA==',mediaType:'image/png'},
  }))
  await f.binding.prompt(f.session,[{type:'text',text:'修改这张海报'}],'queue')
  const [[content]]=f.session.prompt.mock.calls,id=readImageFactoryContext(content[0].text).id
  const updates=[],settled=[],reads=new Map()
  const notify=()=>{for(const listener of f.listeners)listener()}
  const put=(key,node)=>{if(!f.state.chat.nodes.has(key))f.state.chat.order.push(key);f.state.chat.nodes.set(key,node);notify()}
  const tool=(key,root)=>put(key,{kind:'tool-call',data:{root}})
  f.session.readAttachment.mockImplementation(attachmentId=>new Promise(resolve=>reads.set(attachmentId,()=>resolve({
    ok:true,value:{data:new Uint8Array([1,2]),attachment:{mediaType:'image/png'}},
  }))))
  f.doc.addEventListener('sherlock:image-factory-deliver-layers',event=>updates.push(event.detail))
  f.doc.addEventListener('sherlock:image-factory-settled',event=>settled.push(event.detail))
  const image=(attachmentId,job=id)=>({kind:'tool-result',callId:attachmentId,isError:false,call:{name:'image_generate'},content:[
    {type:'text',text:JSON.stringify({kind:'odyssey-image-generation',ok:true,image:{attachmentId},factory:{id:job,layerTarget:2}})},
    {type:'image',attachment:{attachmentId,mediaType:'image/png',width:960,height:1440}},
  ]})
  const label=(callId,patch,job=id)=>({kind:'tool-result',callId,isError:false,call:{name:'image_edit_layer'},
    content:[{type:'text',text:JSON.stringify({kind:'odyssey-image-layer-edit',id:job,target:1,patch})}]})
  return {...f,id,content,updates,settled,reads,put,tool,notify,image,label}
}

it('delivers text while the background image loads and skips repeated observations, failed calls and obsolete attachments',async()=>{
  vi.useFakeTimers()
  const f=await liveImageFixture(),create=vi.spyOn(URL,'createObjectURL'),revoke=vi.spyOn(URL,'revokeObjectURL')
  try{
    f.state.running=true
    f.put('user',{kind:'user',data:{content:f.content}})
    f.tool('old-image',f.image('old-image'))
    const first=f.label('title',{text:'新标题'})
    const text=first.content[0].text,read=vi.fn(()=>text)
    Object.defineProperty(first.content[0],'text',{get:read})
    f.tool('nested',{callId:'nested',name:'run_code',subCalls:[first]})
    expect(f.updates.map(d=>d.edits)).toEqual([[{key:1,patch:{text:'新标题'}}]])
    const parses=read.mock.calls.length
    for(let step=0;step<50;step++)f.notify()
    expect(read).toHaveBeenCalledTimes(parses)
    f.tool('nested',{callId:'nested',name:'run_code',subCalls:[first,f.label('repeat',{text:'新标题'}),f.label('color',{color:'#0033aa'})]})
    f.tool('foreign',f.label('foreign',{text:'别的画板'},'foreign-id'))
    f.tool('error',{...f.label('error',{text:'失败的回执'}),isError:true})
    f.tool('pending',{...f.label('pending',{text:'未确认'}),kind:'tool-call'})
    f.tool('new-image',f.image('new-image'))
    f.tool('image-replay',f.image('new-image'))
    f.tool('foreign-image',f.image('foreign-image','foreign-id'))
    expect([...f.reads.keys()]).toEqual(['old-image','new-image'])
    expect(f.updates.at(-1).edits).toEqual([{key:1,patch:{color:'#0033aa'}}])
    expect(f.updates).toHaveLength(2)
    f.state.running=false;f.notify()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.settled).toHaveLength(0)
    f.reads.get('new-image')()
    await vi.advanceTimersByTimeAsync(1)
    expect(f.updates.at(-1)).toMatchObject({live:true,imageKey:2,attachmentId:'new-image',revoke:true,edits:[]})
    expect(create).toHaveBeenCalledOnce()
    expect(revoke).toHaveBeenCalledExactlyOnceWith(f.updates.at(-1).url)
    expect(f.settled).toHaveLength(1)
    f.reads.get('old-image')()
    await vi.advanceTimersByTimeAsync(1)
    expect(create).toHaveBeenCalledOnce()
    expect(f.updates).toHaveLength(3)
    expect(f.listeners.size).toBe(0)
  }finally{f.binding.dispose();create.mockRestore();revoke.mockRestore();vi.useRealTimers();await f.win.happyDOM.abort()}
})

it.each(['error', 'aborted'])('keeps successful edits visible through HTTP 502 retries, reconnect replay and an %s turn', async status => {
  vi.useFakeTimers()
  const f = await liveImageFixture(500)
  try {
    const user = { kind: 'user', data: { content: f.content } }
    const title = f.label('tool-1', { text: '金科黑客松大赛' })
    const get = vi.spyOn(f.state.chat.nodes, 'get')
    f.state.running = true
    f.state.openState = 'open'
    f.put('user', user)
    f.tool('tool-1', title)
    f.put('retry', { kind: 'model-retry', data: { current: { retryState: 'scheduled', failure: 'HTTP 502' } } })
    await vi.advanceTimersByTimeAsync(10000)
    expect(f.updates.map(update => update.edits)).toEqual([[{ key: 1, patch: { text: '金科黑客松大赛' } }]])
    expect(f.settled).toEqual([])
    expect(get.mock.calls.some(([key]) => key.startsWith('history-'))).toBe(false)

    // Reconnect can briefly remove the entire ledger. The native projection can
    // synthesize an interrupted call before authoritative history is installed.
    f.state.openState = 'loading'
    f.state.running = false
    f.state.chat = { order: [], nodes: new Map() }
    f.notify()
    await vi.advanceTimersByTimeAsync(3000)
    expect(f.settled).toEqual([])
    f.state.running = true
    f.put('user', user)
    f.tool('tool-1', structuredClone(title))
    const color = f.label('tool-2', { color: '#ffcc00' })
    f.tool('tool-2', { ...color, isError: true, content: [], error: { code: 'interrupted' } })
    f.state.openState = 'open'
    f.tool('tool-2', color)
    f.tool('tool-2', structuredClone(color))
    const puts = f.updates.map(update => update.edits)
    expect(puts).toEqual([[{ key: 1, patch: { text: '金科黑客松大赛' } }], [{ key: 1, patch: { color: '#ffcc00' } }]])

    f.state.running = false
    f.state.lastAgentError = status === 'error' ? { message: 'HTTP 502 Bad Gateway' } : null
    f.put('turn-end', { kind: 'turn-end', data: { status } })
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.updates).toHaveLength(2)
    expect(f.settled).toHaveLength(1)
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose(); vi.useRealTimers(); await f.win.happyDOM.abort() }
})

it('fills missing fields from recovered older receipts without reverting newer confirmed copy or images', async () => {
  const f = await liveImageFixture()
  try {
    f.state.running = true
    f.put('user', { kind: 'user', data: { content: f.content } })
    f.tool('new-copy', { ...f.label('new-copy', { text: '新主题' }), seq: 24 })
    f.tool('new-image', { ...f.image('new-image'), seq: 25 })
    f.tool('current-copy', { ...f.label('current-copy', { text: '新主题' }), seq: 30 })
    f.tool('late-copy', { ...f.label('late-copy', { text: '旧主题', align: 'center' }), seq: 27 })
    f.tool('late-image', { ...f.image('late-image'), seq: 23 })
    expect(f.updates.map(update => update.edits)).toEqual([
      [{ key: 1, patch: { text: '新主题' } }],
      [{ key: 1, patch: { align: 'center' } }],
    ])
    expect([...f.reads.keys()]).toEqual(['new-image'])
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})

it('settles a withdrawn queued layer edit without accepting an unrelated active turn', async () => {
  vi.useFakeTimers()
  const f = await liveImageFixture()
  try {
    f.state.running = true
    f.state.queue = [{ content: f.content }]
    f.put('other-user', { kind: 'user', data: { content: [{ type: 'text', text: '无关会话' }] } })
    f.tool('other-tool', f.label('foreign', { text: '不能应用' }, 'different-job'))
    f.state.queue = []
    f.notify()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.updates).toEqual([])
    expect(f.settled).toHaveLength(1)
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose(); vi.useRealTimers(); await f.win.happyDOM.abort() }
})

it('hands fresh images to the canvas and keeps a replayed older failure from replacing the latest success', async () => {
  vi.useFakeTimers()
  const f = await liveImageFixture(), revoke = vi.spyOn(URL, 'revokeObjectURL')
  try {
    f.doc.addEventListener('sherlock:image-factory-deliver-layers', event => {
      if (event.detail.url) event.preventDefault()
    })
    f.state.running = true
    f.put('user', { kind: 'user', data: { content: f.content } })
    const failedImage = { ...f.image('failed-image'), isError: true, content: [], error: { code: 'interrupted' } }
    f.tool('failed-image', failedImage)
    for (const key of ['first-image', 'second-image']) {
      f.tool(key, f.image(key))
      f.reads.get(key)()
      await vi.advanceTimersByTimeAsync(1)
    }
    f.tool('failed-image', structuredClone(failedImage))
    f.tool('second-image', f.image('second-image'))
    f.state.running = false
    f.notify()
    await vi.advanceTimersByTimeAsync(1000)
    expect(f.updates.map(update => update.attachmentId)).toEqual(['first-image', 'second-image'])
    expect(f.updates.some(update => update.imageError)).toBe(false)
    expect(f.session.readAttachment).toHaveBeenCalledTimes(2)
    expect(revoke).not.toHaveBeenCalled()
    expect(f.settled).toHaveLength(1)
  } finally {
    revoke.mockRestore()
    for (const update of f.updates) if (update.url) URL.revokeObjectURL(update.url)
    f.binding.dispose(); vi.useRealTimers(); await f.win.happyDOM.abort()
  }
})

it('drops an in-flight attachment after cancellation without allocating an object URL',async()=>{
  const f=await liveImageFixture(),create=vi.spyOn(URL,'createObjectURL')
  try{
    f.state.running=true
    f.put('user',{kind:'user',data:{content:f.content}})
    f.tool('late-image',f.image('late-image'))
    f.events('reset')
    f.reads.get('late-image')()
    await Promise.resolve();await Promise.resolve()
    expect(create).not.toHaveBeenCalled()
    expect(f.updates).toEqual([])
    expect(f.listeners.size).toBe(0)
  }finally{f.binding.dispose();create.mockRestore();await f.win.happyDOM.abort()}
})

it('delivers successful edits with a failure flag for a referenced image in the same turn', async () => {
  const f = fixture()
  const { imageLayerReferenceCodec } = await import('../scripts/lib/image-factory-layer-references.mjs')
  const encode = (label, sceneId) => imageLayerReferenceCodec().codec.serialize(JSON.stringify({
    label, sceneId, scope: f.session.sessionId, layerId: f.win.crypto.randomUUID(),
  }))
  const sceneId = f.win.crypto.randomUUID()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.doc.addEventListener('sherlock:image-factory-prepare', ({ detail }) => f.events('prepared', {
      id: detail.id, operation: 'layer', size: '1024x1536', width: 200, height: 280, title: '海报',
      reference: { data: 'AAAA', mediaType: 'image/png' },
      targetLayers: detail.layers.map(({ key, label }) => ({ key, label, kind: key === 1 ? 'text' : 'image', description: '' })),
    }))
    await f.binding.prompt(f.session, [{ type: 'text', text: await encode('标题', sceneId) + '替换标题，' +
      await encode('图片', sceneId) + '换成海面。' }], 'queue')
    const content = f.session.prompt.mock.calls[0][0]
    const { id } = readImageFactoryContext(content[0].text)
    const deliver = vi.fn()
    f.doc.addEventListener('sherlock:image-factory-deliver-layers', deliver)
    f.state.chat.order = ['current', 'failed-image', 'title', 'next']
    f.state.chat.nodes = new Map([
      ['current', { kind: 'user', data: { content } }],
      ['failed-image', { kind: 'tool-call', data: { root: { name: 'image_generate', callId: 'failed-image', isError: true } } }],
      ['title', { kind: 'tool-call', data: { root: { name: 'image_edit_layer', content: [
        { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-layer-edit', id, target: 1, patch: { text: '海面晨光' } }) },
      ] } } }],
      ['next', { kind: 'user', data: { content: [{ type: 'text', text: '另一条消息' }] } }],
    ])
    for (const notify of f.listeners) notify()
    expect(deliver.mock.calls[0][0].detail).toMatchObject({live:true,edits:[{key:1,patch:{text:'海面晨光'}}]})
    await vi.waitFor(()=>expect(deliver).toHaveBeenCalledTimes(2),{timeout:2000})
    expect(deliver.mock.calls[1][0].detail).toMatchObject({live:true,imageError:true,edits:[]})
  } finally { f.binding.dispose(); await f.win.happyDOM.abort() }
})


function imageSessionLifecycle(options = {}) {
  const storage = { read: vi.fn(async () => ({ epoch: 7, tabs: [] })), write: vi.fn(async () => {}),
    hasCanvas: vi.fn(async () => false), ...options.storage }
  const archiveTask = vi.fn(async () => {})
  const f = fixture(storage, undefined, undefined, { archiveTask, ...options.deps })
  const request = vi.spyOn(f.win, 'fetch').mockResolvedValue({ ok: true, json:async()=>({syncTitle:true}) })
  const open = () => {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    f.events('request-session', { fresh: true, entry: true })
  }
  const leave = () => {
    f.doc.body.dataset.workspaceSurface = 'browser'
    f.doc.dispatchEvent(new f.win.CustomEvent('sherlock:workspace-surface-change'))
  }
  const created = async count => {
    await vi.waitFor(() => expect(f.sessionCatalog.create).toHaveBeenCalledTimes(count))
    const id = f.sessionCatalog.create.mock.calls[count - 1][0].sessionId
    await vi.waitFor(() => expect(f.sessionsState.current).toBe(id))
    return id
  }
  return { ...f, open, leave, created, archiveTask, storage, request,
    dispose: async () => { f.binding.dispose(); await f.win.happyDOM.abort() } }
}

it('creates each image entry in its selected workspace and archives only the abandoned, owned blank sessions', async () => {
  let project = '第一工作区'
  const f = imageSessionLifecycle({ deps: { getDefaultWorkspace: () => project } })
  try {
    f.open()
    const first = await f.created(1)
    project = '第二工作区'
    f.open()
    const second = await f.created(2)
    expect(first).not.toBe(second)
    expect(f.sessionCatalog.create.mock.calls.map(([args]) => args.workspaceId)).toEqual(['第一工作区', '第二工作区'])
    await vi.waitFor(() => expect(f.archiveTask).toHaveBeenCalledWith(first))
    await vi.waitFor(() => expect(f.request.mock.calls.some(([, init]) =>
      JSON.parse(init.body).sessionId === second && JSON.parse(init.body).title === '新图像')).toBe(true))
    f.leave()
    await vi.waitFor(() => expect(f.archiveTask.mock.calls.map(([id]) => id)).toEqual([first, second]))
    expect(f.storage.write.mock.lastCall[0].tabs).toEqual([])
    expect(f.archiveTask).not.toHaveBeenCalledWith('native-session')
  } finally { await f.dispose() }
})

it.each([false,true])('transfers the native session to research while an image canvas check is pending (saved canvas %s)',async hasCanvas=>{
  const f=imageSessionLifecycle();const {navigateWorkspaceView}=await import('../src/preload/workspace-view-shortcuts')
  try {
    f.open();const id=await f.created(1)
    let finish;const check=new Promise(resolve=>{finish=resolve})
    f.storage.hasCanvas.mockReturnValue(check)
    f.doc.body.insertAdjacentHTML('beforeend','<main class="pI_x6G_centerCol"><div class="wSkVaW_root"><div data-srb-session-header data-ework-notes-session="'+id+'"><div data-srb-tabs><button data-conversation-view-id="research">研究</button></div></div></div></main>')
    const button=f.doc.querySelector('[data-conversation-view-id=research]');button.addEventListener('click',()=>button.setAttribute('aria-selected','true'))
    const ok=navigateWorkspaceView(f.doc,id,'research',()=>{delete f.doc.body.dataset.workspaceSurface;f.doc.dispatchEvent(new f.win.CustomEvent('sherlock:workspace-surface-change'))})
    expect(ok).toBe(true);finish(hasCanvas)
    if(hasCanvas)await vi.waitFor(()=>expect(f.storage.write.mock.lastCall[0].tabs).toEqual([{scope:id}]))
    else await vi.waitFor(()=>expect(f.storage.write.mock.lastCall[0].tabs).toEqual([]))
    expect(button.getAttribute('aria-selected')).toBe('true');expect(f.sessionsState.current).toBe(id);expect(f.archiveTask).not.toHaveBeenCalled()
  } finally{await f.dispose()}
})

it('adopts the clicked template in the same empty task and follows its native conversation title thereafter', async () => {
  const f = imageSessionLifecycle()
  let state
  f.doc.addEventListener('sherlock:image-factory-task-state', event => { state = event.detail })
  try {
    f.open()
    const id = await f.created(1)
    f.events('task-action', { kind: 'new', template: '奔流的线', requestId: f.win.crypto.randomUUID() })
    expect(f.sessionCatalog.create).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(f.storage.write.mock.lastCall[0].tabs).toEqual([{ scope: id, title: '奔流的线' }]))
    await vi.waitFor(() => expect(f.request.mock.calls.some(([, init]) =>
      JSON.parse(init.body).kind === 'template' && JSON.parse(init.body).title === '奔流的线')).toBe(true))
    f.sessionsState.byId[id].title = '我手动起的名字'
    f.sessionCatalog.open(id)
    f.events('task-title', { scope: id, title: '奔流的线' })
    await vi.waitFor(()=>expect(state.tabs[0].title).toBe('我手动起的名字'))
    f.leave()
    await Promise.resolve()
    expect(f.archiveTask).not.toHaveBeenCalled()
  } finally { await f.dispose() }
})

it('retains the native template session when switching before the first canvas write or host reply', async () => {
  const f = imageSessionLifecycle()
  try {
    f.open()
    const id = await f.created(1)
    expect(f.sessionsState.byId[id].blank).toBe(true)
    f.events('task-action', { kind: 'new', template: '奔流的线' })
    f.leave()
    f.sessionCatalog.open('native-session')
    expect(f.sessionsState.byId[id].blank).toBe(false)
    expect(f.archiveTask).not.toHaveBeenCalledWith(id)
    expect(f.session.prompt).not.toHaveBeenCalled()
  } finally { await f.dispose() }
})

it('recovers a saved canvas when its old blank native row arrives after the image tabs', async () => {
  const saved = 'image-task-' + crypto.randomUUID(), gallery = 'image-task-' + crypto.randomUUID()
  const f = imageSessionLifecycle({ storage: { read: async () => ({
    epoch: 7, tabs: [{ scope: gallery }], closed: [{ scope: saved, title: '旧画板' }], canvasScopes: [saved]
  }) } })
  try {
    await vi.waitFor(() => expect(f.storage.write).toHaveBeenCalled())
    for (const id of [saved, gallery]) f.sessionsState.byId[id] = { blank: true }
    f.sessionCatalog.open('native-session')
    expect(f.sessionsState.byId[saved].blank).toBe(false)
    expect(f.sessionsState.byId[gallery].blank).toBe(true)
    expect(f.sessionsState.current).toBe('native-session')
  } finally { await f.dispose() }
})

it('protects an accepted right-hand conversation and waits for pending admission before cleaning up a rejected one', async () => {
  const f = imageSessionLifecycle()
  try {
    for (const [i, ok] of [true, false].entries()) {
      f.open()
      const id = await f.created(i + 1)
      let accept
      const session = { ...f.session, sessionId: id, prompt: vi.fn(() => new Promise(resolve => { accept = resolve })) }
      const outgoing = f.binding.prompt(session, [{ type: 'text', text: '只讨论封面留白，不要出图。' }], 'queue')
      await vi.waitFor(() => expect(accept).toBeTypeOf('function'))
      f.leave()
      expect(f.archiveTask).not.toHaveBeenCalledWith(id)
      accept({ ok })
      await outgoing
      if (ok) expect(f.storage.write.mock.lastCall[0].tabs).toContainEqual({ scope: id })
      else await vi.waitFor(() => expect(f.archiveTask).toHaveBeenCalledWith(id))
    }
    expect(f.archiveTask).toHaveBeenCalledTimes(1)
  } finally { await f.dispose() }
})

it('collects a failed workspace replacement but preserves the original active session and stored historical artwork', async () => {
  const f = imageSessionLifecycle()
  try {
    f.open()
    const active = await f.created(1)
    f.doc.addEventListener('sherlock:image-factory-rebind-canvas', ({ detail }) => f.events('canvas-rebound', { next: detail.next, error: '已切换' }))
    await expect(f.binding.switchWorkspace('另一个项目', '原项目')).rejects.toThrow()
    const replacement = f.sessionCatalog.create.mock.calls[1][0].sessionId
    await vi.waitFor(() => expect(f.archiveTask).toHaveBeenCalledWith(replacement))
    expect(f.archiveTask).not.toHaveBeenCalledWith(active)
    f.storage.hasCanvas.mockResolvedValue(true)
    f.leave()
    await vi.waitFor(() => expect(f.storage.write.mock.lastCall[0].tabs).toContainEqual({ scope: active }))
    expect(f.archiveTask).not.toHaveBeenCalledWith(active)
  } finally { await f.dispose() }
})

it('abandons a late create after switching surfaces and keeps the next click tied to its own workspace', async () => {
  let project = 'A'
  const f = imageSessionLifecycle({ deps: { getDefaultWorkspace: () => project } })
  try {
    let finish, delayedId
    f.sessionCatalog.create.mockImplementationOnce(({ sessionId }) => new Promise(resolve => {
      delayedId = sessionId
      finish = () => { f.sessionsState.byId[sessionId] = { blank: true }; resolve(sessionId) }
    }))
    f.open()
    await vi.waitFor(() => expect(finish).toBeTypeOf('function'))
    f.leave()
    project = 'B'
    f.open()
    finish()
    const current = await f.created(2)
    expect(f.sessionCatalog.open).not.toHaveBeenCalledWith(delayedId)
    await vi.waitFor(() => expect(f.archiveTask).toHaveBeenCalledWith(delayedId))
    expect(f.sessionCatalog.create.mock.calls[1][0]).toMatchObject({ sessionId: current, workspaceId: 'B' })
  } finally { await f.dispose() }
})

it('keeps a saved image tab and its canvas name when the same native session acquires an ordinary chat topic', async()=>{
  const f=imageSessionLifecycle();let tabs
  f.doc.addEventListener('sherlock:image-factory-task-state',event=>{tabs=event.detail.tabs})
  try {
    f.open();const id=await f.created(1)
    f.events('task-action',{kind:'new',template:'主动有章法',requestId:f.win.crypto.randomUUID()})
    await vi.waitFor(()=>expect(tabs[0].title).toBe('主动有章法'))
    f.request.mockResolvedValue({ok:true,json:async()=>({syncTitle:false})})
    f.sessionsState.byId[id].title='普通会话的新主题'
    f.sessionCatalog.open(id)
    f.events('task-title',{scope:id,title:'主动有章法'})
    await vi.waitFor(()=>expect(f.request.mock.calls.some(([,init])=>JSON.parse(init.body).expectedTitle==='普通会话的新主题')).toBe(true))
    expect(tabs[0]).toMatchObject({scope:id,title:'主动有章法'})
    expect(f.storage.write.mock.lastCall[0].tabs[0].title).toBe('主动有章法')
  } finally {await f.dispose()}
})

it.each([
  ['custom', '把这个宣传海报改成“易方达蓝筹基金”的宣传海报，上面要提供对应的产品代码、产品介绍信息，配图也要符合产品定位和气质。'],
  ['Chinese guide', imagePosterGuideCopy.zh.prompt],
  ['English guide', imagePosterGuideCopy.en.prompt]
])('sends the %s poster brief with every admitted layer and its original image', async (_source, prompt) => {
  const f = fixture()
  try {
    f.doc.body.dataset.workspaceSurface = 'image-factory'
    const targetLayers = [
      { key: 1, kind: 'image', label: '图片', description: '' },
      { key: 2, kind: 'text', label: '主动有章法', description: '原模板标题' },
      { key: 3, kind: 'text', label: '〔代码〕', description: '产品代码占位符' },
      { key: 4, kind: 'shape', label: '版式色块', description: '#082955' },
      { key: 5, kind: 'brand', label: '品牌图形', description: 'graphic-top' },
    ]
    f.doc.addEventListener('sherlock:image-factory-prepare', ({ detail }) => {
      expect(detail.prompt).toBe(prompt)
      expect(detail.layers).toBeUndefined()
      f.events('prepared', { id: detail.id, operation: 'layer', size: '1024x1536', width: 1008, height: 1792,
        title: '主动有章法', wholeCanvas: true, targetLayers, reference: { data: 'AAAA', mediaType: 'image/png' } })
    })
    await f.binding.prompt(f.session, [{ type: 'text', text: prompt }], 'queue')
    const [[parts]] = f.session.prompt.mock.calls
    expect(readImageFactoryContext(parts[0].text)).toMatchObject({wholeCanvas:true, text:prompt, targetLayers})
    expect(parts[1]).toMatchObject({type:'image',name:'图片'})
  } finally {
    f.binding.dispose()
    await f.win.happyDOM.abort()
  }
})

it('limits explicit title edits to selected layers without turning questions or withdrawn instructions into edits',()=>{
  for(const command of [
    '请只把当前选中的标题文字改成「双城观察」，保持位置、字号、颜色和其他所有图层不变。',
    '仅将这个标题改为“双城观察”', '请修改选中文字为双城观察', '只改字号为36',
  ]) expect(imageFactoryNeedsCanvas('〔图层 1：标题〕 '+command,true),command).toBe(true)
  for(const command of [
    '只讨论这张海报','请只给建议，标题要不要改','请只把标题改成“新标题”合适吗？',
    '不要改标题','请只读出标题，其他图层不变','请把标题换成“新标题”，但先只讨论',
    '把标题改成“双城观察”怎么样？','只看标题，不要修改任何内容',
  ]) expect(imageFactoryNeedsCanvas('〔图层 1：标题〕 '+command,true),command).toBe(false)
  expect(imageFactoryNeedsCanvas('只改字号为36')).toBe(false)
})

it('distinguishes edits of existing poster copy from advice or free-standing writing',()=>{
  for(const text of ['把海报文案改成介绍创业板','请修改文案里的旧名称','把文字改为红色，不要改底图','更改成金科黑客松大赛的主题','换为春节配色','请把文字替换为开幕式','背景换成深蓝','先只讨论配色，然后现在请生成一张海报','把标题换成“只给建议”','Change the theme to a fintech hackathon']){
    expect(imageFactoryNeedsCanvas(text,false,true),text).toBe(true)
  }
  for(const text of ['把标题换成“投资理念”，但先只给建议。','帮我写一份海报文案','先解释把海报文案换掉的步骤','先只讨论这个例子：“先换成海报，然后改成红色”。','把海报改成金科主题，先请勿动手。']){
    expect(imageFactoryNeedsCanvas(text,false,true),text).toBe(false)
  }
})

it.each(['主标题再小一点','把副标题往上挪一点','整理下这个海报','请把左侧这张海报整理一下','帮我理一理这张图','换成金科黑客松大赛的主题','重新整理下排版','帮我重新排一下画布','优化一下图层间距和对齐'])('binds %s to the owner canvas and keeps internal images separate from uploads', async (prompt) => {
  const f=fixture(), sceneId=f.win.crypto.randomUUID(), scope=f.session.sessionId
  const session={...f.session,sessionId:'resident-image-chat'}
  const external={type:'image',name:'素材',mediaType:'image/png',data:'QQ=='}
  const canvasPreview={mediaType:'image/jpeg',data:'Qg=='},reference={mediaType:'image/png',data:'Qw=='}
  const targetLayers=[{key:1,kind:'image',label:'模板底图',description:'原始底图'},{key:2,kind:'text',label:'活动标题',description:'原始标题'}]
  try {
    Object.assign(f.doc.body.dataset,{workspaceSurface:'image-factory',eworkResidentChatMode:'image-factory',eworkResidentChatSession:session.sessionId})
    f.events('state',{scope,sceneId,current:true,busy:false})
    const prepare=vi.fn(({detail})=>{
      expect(detail).toMatchObject({scope,sessionId:session.sessionId,editSceneId:sceneId,prompt})
      f.events('prepared',{id:detail.id,sessionId:session.sessionId,operation:'layer',size:'1024x1536',width:960,height:1440,
        title:'模板',wholeCanvas:true,targetLayers,canvasPreview,reference})
    })
    f.doc.addEventListener('sherlock:image-factory-prepare',prepare)
    const content=[{type:'text',text:prompt},external,external,external]
    await f.binding.prompt(session,content,'queue')
    expect(prepare).toHaveBeenCalledOnce()
    const [sent,mode]=session.prompt.mock.calls[0]
    expect(mode).toBe('queue')
    expect(readImageFactoryContext(sent[0].text)).toMatchObject({text:prompt,operation:'layer',wholeCanvas:true,canvasPreview:true,internalReference:true,targetLayers})
    expect(sent.slice(1,4)).toEqual(content.slice(1))
    expect(imageFactoryDisplayContent(sent)).toEqual(content)
    expect(imageFactoryQueueRow({content:sent,text:null}).preview).toBe(prompt+' [image] [image] [image]')
    expect(sent.slice(4)).toEqual([{type:'image',name:'画布预览',...canvasPreview},{type:'image',name:'模板底图',...reference}])
    const deliver=vi.fn(), id=readImageFactoryContext(sent[0].text).id
    f.doc.addEventListener('sherlock:image-factory-deliver-layers',deliver)
    f.state.chat.order=['current','layout']
    f.state.chat.nodes=new Map([
      ['current',{kind:'user',data:{content:sent}}],
      ['layout',{kind:'tool-call',data:{root:{name:'image_edit_layer',callId:'layout',content:[
        {type:'text',text:JSON.stringify({kind:'odyssey-image-layer-edit',id,target:1,patch:{cover:true}})},
      ]}}}],
    ])
    for(const notify of f.listeners)notify()
    if(['换成金科黑客松大赛的主题','主标题再小一点','把副标题往上挪一点'].includes(prompt)) expect(deliver).not.toHaveBeenCalled()
    else expect(deliver.mock.calls[0][0].detail).toMatchObject({live:true,edits:[{key:1,patch:{cover:true}}]})
  } finally { f.binding.dispose();await f.win.happyDOM.abort() }
})

it('reads only the selected layer metadata without creating an edit or attaching the entire poster', async () => {
  const f=fixture(),{session,doc,binding}=f,scope=session.sessionId,sceneId=f.win.crypto.randomUUID()
  const {imageLayerReferenceCodec}=await import('../scripts/lib/image-factory-layer-references.mjs')
  const ref={scope,sceneId,layerId:f.win.crypto.randomUUID(),label:'主标题'}
  const tag=await imageLayerReferenceCodec().codec.serialize(JSON.stringify(ref))
  const targetLayers=[{key:1,kind:'text',label:'主标题',description:JSON.stringify({text:'城际视野',fontSize:62,color:'#ffffff'})}]
  try {
    doc.body.dataset.workspaceSurface='image-factory'
    f.events('state',{scope,sceneId,current:true,busy:false,selected:true})
    const prepare=vi.fn(({detail})=>{
      expect(detail).toMatchObject({scope,editSceneId:sceneId,inspect:true,layers:[{...ref,key:1}]})
      f.events('prepared',{id:detail.id,sessionId:scope,operation:'inspect',size:'1536x1024',width:1280,height:720,title:'海报',targetLayers})
    })
    doc.addEventListener('sherlock:image-factory-prepare',prepare)
    await binding.prompt(session,[{type:'text',text:tag+'读出这个标题的文字、字号和颜色，只回答，不要修改。'}],'queue')
    expect(prepare).toHaveBeenCalledOnce()
    const sent=session.prompt.mock.calls[0][0]
    expect(sent).toHaveLength(1)
    const context=readImageFactoryContext(sent[0].text)
    expect(context).toMatchObject({operation:'inspect',internalReference:false,targetLayers})
    expect(context).not.toHaveProperty('wholeCanvas')
    expect(context).not.toHaveProperty('canvasPreview')
    expect(f.listeners.size).toBe(0)
  } finally {f.binding.dispose();await f.win.happyDOM.abort()}
})

it.each(['说下主标题和两栏分别写了什么','读一下','这个怎么样？','哪里需要调整？','怎么改成黑客松主题？','先讨论配色，不要改图。','换成黑客松主题怎么样？','换成黑客松的主题，这里只讨论，不实际修改。','How do I change the theme?','看看左侧画板上有什么','这张海报的标题是什么？','帮我分析下这张图的布局，先不要改','读取当前画布的内容','整理一下这张海报里的文字，列给我'])('attaches a current preview without arming a write for %s',async text=>{
  const f=fixture(), {session,doc,binding}=f, scope=session.sessionId, sceneId=f.win.crypto.randomUUID()
  const canvasPreview={mediaType:'image/jpeg',data:'Qg=='}
  const targetLayers=[{key:1,kind:'image',label:'底图',description:'{}'},{key:2,kind:'text',label:'主标题',description:'主动有章法'}]
  try {
    doc.body.dataset.workspaceSurface='image-factory'
    f.events('state',{scope,sceneId,current:true,busy:false})
    const prepare=vi.fn(({detail})=>{
      expect(detail).toMatchObject({scope,editSceneId:sceneId,inspect:true})
      f.events('prepared',{id:detail.id,sessionId:scope,operation:'inspect',size:'1024x1536',width:1008,height:1792,
        title:'海报',wholeCanvas:true,targetLayers,canvasPreview})
    })
    doc.addEventListener('sherlock:image-factory-prepare',prepare)
    const content=[{type:'text',text}]
    await binding.prompt(session,content,'queue')
    expect(prepare).toHaveBeenCalledOnce()
    const sent=session.prompt.mock.calls[0][0]
    expect(readImageFactoryContext(sent[0].text)).toMatchObject({operation:'inspect',text,targetLayers,internalReference:false})
    expect(sent.slice(1)).toEqual([{type:'image',name:'画布预览',...canvasPreview}])
    expect(imageFactoryDisplayContent(sent)).toEqual(content)
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose();await f.win.happyDOM.abort() }
})

it('defaults to the visible canvas per task and opts out without sending artwork or authorizing an edit',async()=>{
  const f=fixture(),{session,doc,binding}=f,scope=session.sessionId,sceneId=f.win.crypto.randomUUID()
  const state={scope,sceneId,current:true,busy:false}
  const reference=()=>binding.getSnapshot().reference
  const resident={...session,sessionId:'resident'}
  try {
    Object.assign(doc.body.dataset,{workspaceSurface:'image-factory',eworkResidentChatMode:'image-factory',eworkResidentChatSession:resident.sessionId})
    f.events('state',{scope,current:false,busy:false})
    expect(reference()).toBeUndefined()
    f.events('state',state)
    const initial=reference()
    expect(initial).toEqual({scope,sceneId,enabled:true})
    f.events('state',{...state,selected:true})
    expect(reference()).toBeUndefined()
    binding.toggleReference(initial)
    f.events('state',state)
    expect(reference().enabled).toBe(true)
    binding.toggleReference(reference())
    expect(reference().enabled).toBe(false)
    const prepare=vi.fn()
    doc.addEventListener('sherlock:image-factory-prepare',prepare)
    for(const text of ['主标题写的是什么？','整理下这个海报','请把底图换成蓝色']){
      const content=[{type:'text',text}]
      await binding.prompt(resident,content,'queue')
      const sent=session.prompt.mock.lastCall[0]
      expect(sent).toHaveLength(1)
      expect(readImageFactoryContext(sent[0].text)).toEqual({operation:'detached',text})
      expect(imageFactoryDisplayContent(sent)).toEqual(content)
    }
    expect(prepare).not.toHaveBeenCalled()
    f.sessionCatalog.open('other-task')
    f.events('state',{...state,scope:'other-task',sceneId:f.win.crypto.randomUUID()})
    expect(reference().enabled).toBe(true)
    f.sessionCatalog.open(scope)
    f.events('state',state)
    expect(reference().enabled).toBe(false)
    binding.toggleReference(reference())
    expect(reference().enabled).toBe(true)
    expect(f.listeners.size).toBe(0)
  } finally { f.binding.dispose();await f.win.happyDOM.abort() }
})

it('starts a new image independently when canvas reference is off',async()=>{
  const f=fixture(),{session,doc,binding}=f,scope=session.sessionId,sceneId=f.win.crypto.randomUUID()
  try {
    doc.body.dataset.workspaceSurface='image-factory'
    f.events('state',{scope,sceneId,current:true,busy:false})
    binding.toggleReference(binding.getSnapshot().reference)
    const prepare=vi.fn()
    doc.addEventListener('sherlock:image-factory-prepare',prepare)
    f.respond()
    const text='帮我生成一张全新的海报'
    await binding.prompt(session,[{type:'text',text}],'queue')
    expect(prepare.mock.calls[0][0].detail).toMatchObject({independent:true,uploaded:false})
    expect(prepare.mock.calls[0][0].detail.editSceneId).toBeUndefined()
    const sent=session.prompt.mock.lastCall[0]
    expect(sent).toHaveLength(1)
    expect(readImageFactoryContext(sent[0].text)).toMatchObject({operation:'generate',independent:true,internalReference:false,text})
  } finally { f.binding.dispose();await f.win.happyDOM.abort() }
})

it('never attaches another tab or the current scene in place of a supplied picture',async()=>{
  const f=fixture(),{session,doc,binding}=f,scope=session.sessionId,sceneId=f.win.crypto.randomUUID()
  try {
    doc.body.dataset.workspaceSurface='image-factory'
    f.events('state',{scope,sceneId,current:true,busy:false})
    const question={type:'text',text:'看看这张图有什么问题？'}
    for(const parts of [[question,{type:'image',name:'素材',mediaType:'image/png',data:'QQ=='}],
      [{type:'text',text:'整理下附件文档'}],[{type:'text',text:'不要参考画布，看看附件。'}]]){
      await binding.prompt(session,parts,'queue')
      expect(session.prompt).toHaveBeenLastCalledWith(parts,'queue')
    }
    f.events('state',{scope:'other-tab',sceneId,current:true,busy:false})
    await expect(binding.prompt(session,[question],'queue')).rejects.toThrow('切换')
    expect(session.prompt).toHaveBeenCalledTimes(3)
  } finally { f.binding.dispose();await f.win.happyDOM.abort() }
})

it('preserves ordinary conversation, blank canvases, other resident modes, and rejects stale implicit edits',async()=>{
  const f=fixture(),{doc,session,binding}=f,scope=session.sessionId,sceneId=f.win.crypto.randomUUID()
  const prompt=[{type:'text',text:'把主题换一下'}]
  try {
    doc.body.dataset.workspaceSurface='image-factory'
    f.events('state',{scope,current:false,busy:false})
    await expect(binding.prompt(session,[{type:'text',text:'整理画布排版'}],'queue')).rejects.toThrow('输入已保留')
    await binding.prompt(session,prompt,'queue')
    expect(session.prompt).toHaveBeenLastCalledWith(prompt,'queue')
    f.events('state',{scope,sceneId,current:true,busy:false})
    for(const text of ['换个话题','谢谢','换成英文回答','搜索一下明天的天气','帮我查一下公司官网']){
      const parts=[{type:'text',text}]
      await binding.prompt(session,parts,'queue')
      expect(session.prompt).toHaveBeenLastCalledWith(parts,'queue')
    }
    f.events('state',{scope:'previous-tab',sceneId,current:true,busy:false})
    await expect(binding.prompt(session,prompt,'queue')).rejects.toThrow('切换')
    f.events('state',{scope,sceneId,current:true,busy:false})
    Object.assign(doc.body.dataset,{eworkResidentChatMode:'spreadsheet',eworkResidentChatSession:'other-chat'})
    const other={...session,sessionId:'other-chat'}
    await binding.prompt(other,prompt,'queue')
    expect(session.prompt).toHaveBeenLastCalledWith(prompt,'queue')
    session.prompt.mockClear()
    let request
    doc.addEventListener('sherlock:image-factory-prepare',({detail})=>{request=detail})
    const sending=binding.prompt(session,prompt,'queue')
    expect(request.editSceneId).toBe(sceneId)
    f.events('state',{scope,sceneId:f.win.crypto.randomUUID(),current:true,busy:false})
    f.events('prepared',{id:request.id,sessionId:scope,operation:'edit'})
    await expect(sending).rejects.toThrow('画布已变化')
    expect(session.prompt).not.toHaveBeenCalled()
  } finally { binding.dispose();await f.win.happyDOM.abort() }
})

it('sends the app board admission and actual board images through the original native session', async () => {
  const f=fixture()
  try {
    const id='cf2653c1-4316-4f19-98ab-f817636e9240'
    const image={ type:'image', name:'白板照片', mediaType:'image/jpeg',data:'YWJj' }
    f.doc.body.dataset.workspaceSurface='app-factory'
    f.win.dshDesktop={appFactoryPrepare:vi.fn(async()=>({id,images:[image]}))}
    await f.binding.prompt(f.session,[{type:'text',text:'根据白板生成应用'}],'queue')
    expect(f.win.dshDesktop.appFactoryPrepare).toHaveBeenCalledWith(f.session.sessionId,'根据白板生成应用')
    expect(f.session.prompt).toHaveBeenCalledWith([{type:'text',text:'根据白板生成应用\n<odyssey-app-turn id="'+id+'"/>'},image],'queue')
  } finally {f.binding.dispose();await f.win.happyDOM.abort()}
})
