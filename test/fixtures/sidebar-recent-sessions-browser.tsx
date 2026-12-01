import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as reactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import { createResearchBoardsPage, SidebarSessionSearch } from '../../src/preload/research-boards-ui'
import { SidebarRecentSessions } from '../../src/preload/sidebar-recent-sessions'
import { installImageHistoryNavigation } from '../../scripts/lib/image-history-navigation.mjs'

const win = window as any
const modules: Record<string, any> = { react: React, 'react/jsx-runtime': jsx, 'react-dom': reactDOM,
  '@deepseek-ai/cordis': { Service: class {} }, '@deepseek-ai/dsh-client-ui-primitives': primitives }
win.__ModuleLoader__ = { load: ({ id, factory }: any) => { modules[id] = factory((name: string) => modules[name] ?? modules[name.replace(/\/client$/, '')] ?? {}) } }
for (const source of win.native) new Function(source)()
const sidebar = modules['@deepseek-ai/dsh-client-ui-sidebar']
const workspace = modules['@deepseek-ai/dsh-client-ui-workspace']
function store<T>(initial: T) {
  let state = initial
  const listeners = new Set<() => void>()
  return { getSnapshot: () => state, subscribe(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn) },
    set(next: T) { state = next; listeners.forEach(fn => fn()) } }
}
const items = [
  { workspaceId: 'one', title: '工作区一', path: '/one', sessionIds: ['product', 'newest', 'hidden'] },
  { workspaceId: 'two', title: '工作区二', path: '/two', sessionIds: ['review', 'pin', 'image', 'sub', 'blank', 'draft'] }
]
const summary = (id: string, title: string, updatedAt: number, flags = {}) => ({ id, title, displayTitle: title, updatedAt, ...flags })
const entries = [summary('newest', '简报', 50), summary('product', '同名', 40, { pendingInteraction: 'approval' }),
  summary('review', '同名', 30), summary('pin', '个人看板', 20), summary('image', '图像画布', 10),
  summary('removed', '已删除', 400, { removed: true }), summary('hidden', '已归档', 100), summary('sub', '子代理', 200, { origin: 'subagent' }), summary('blank', '', 300, { blank: true }), summary('draft', '', 299, { blank: true })]
for (let i = 0, count = Number(new URLSearchParams(location.search).get('extra')); i < count; i++) {
  const id = 'history-' + i
  entries.push(summary(id, '历史会话 ' + i, 1000 + i))
  items[0].sessionIds.push(id)
}
const loading = new URLSearchParams(location.search).has('loading')
const summaries = loading ? [] : entries
const list = store({ current: 'newest', phase: loading ? 'pending' : 'ready', ids: summaries.map(item => item.id), byId: Object.fromEntries(summaries.map(item => [item.id, item])) })
const workspaces = {
  list: store({ phase: 'ready', items, archivedSessionIds: ['hidden'], deletedSessionIds: [] as string[] }),
  api: { host: { describe: async () => ({ result: { ok: true, value: { cwd: '/fixture' } } }) } }
}
const canvas = Object.assign(store({ files: [], artifacts: [] }), { setCollaborationAccess() {}, applyRemoteCanvas() {} })
const remoteBoard = { boardId: 'remote', title: '历史共享看板', sharingState: 'shared', pinned: true, createdAt: 25, updatedAt: 200 }
const remoteMode = new URLSearchParams(location.search).get('shared-board')
let boundId: string | undefined = remoteMode === 'rebind' ? 'missing-on-this-device' : undefined
let boardEventSeq = 1, notifyBoard: ((event: any) => void) | undefined
const localBoardId = 'new-binding'
const sessions = { list, binding: (id: string) => id === localBoardId ? { session: { rename: async () => {} } } : {},
  async create() {
    const local = summary(localBoardId, remoteBoard.title, 900)
    nativeManager.mergeSummary({ sessionId: localBoardId, updatedAt: 900, running: false, blank: true })
    const current = list.getSnapshot()
    list.set({ ...current, ids: [...current.ids, localBoardId], byId: { ...current.byId, [localBoardId]: local } })
    return localBoardId
  },
  open(id: string) {
    list.set({ ...list.getSnapshot(), current: id })
    document.querySelector('main')!.textContent = research === id ? '研究画板 ' + id : id
  }
}
let research: string | undefined
window.addEventListener('sherlock:conversation-initial-research', e => { research = (e as CustomEvent).detail.sessionId })
const boardSnapshot = () => ({ version: 1, eventSeq: boardEventSeq, account: { status: 'ready', generation: 1, user: { userId: 'user' } },
  favorites: loading ? [] : [{ favoriteId: 'f', sessionId: 'pin', title: '个人看板', dedicated: true, createdAt: 70, updatedAt: 80 }],
  boards: remoteMode ? [{ ...remoteBoard, localSessionId: boundId }] : [], current: null, recoveries: [],
  notifications: { notifications: [], cursor: 0, unreadCount: 0, pendingCount: 0 } })
const boardView = () => ({board: remoteBoard, boardId: remoteBoard.boardId, localSessionId: boundId, connection: 'online',
  canvas: canvas.getSnapshot(), canvasRevision: 1, permissions: {read: true, edit: true}, presence: []})
const bridge = {
  isSharedSession: (id: string) => !!id && id === boundId,
  subscribe: (fn: (event: any) => void) => { notifyBoard = fn; return () => { notifyBoard = undefined } },
  getSnapshot: async () => boardSnapshot(),
  async invoke(action: string, input: any) {
    let value: unknown = null
    if (action === 'board.open') value = {title: remoteBoard.title, reservationId: 'reservation'}
    if (action === 'local.directory' && input.mode === 'reserve') value = {directoryId: 'directory', path: '/fixture/board'}
    if (action === 'board.bind') {
      boundId = input.localSessionId
      boardEventSeq++
      notifyBoard?.({type:'state', eventSeq:boardEventSeq, accountGeneration:1, state:boardSnapshot()})
      value = {view:boardView()}
    }
    if (action === 'board.activate' && input.localSessionId) value = boardView()
    return {ok:true, value}
  }
}
const page = createResearchBoardsPage({ document, sessions, workspaces, researchWorkspaces: { for: () => canvas }, inputHub: { shells: new Map() }, bridge } as any)
installImageHistoryNavigation({ doc: document, win: { CustomEvent, fetch: async () => ({ ok: true, json: async () => ({ mode: 'image' }) }) },
  sessions, storage: { read: async () => ({ tabs: [{ scope: 'image' }], epoch: 1 }), hasCanvas: async (id: string) => id === 'image' },
  isBoardOnly: page.isBoardOnly, viewFor: () => 'chat' })
document.addEventListener('sherlock:image-factory-restore-history', e => {
  document.querySelector('main')!.textContent = '图像应用 ' + (e as CustomEvent).detail.sessionId
})
const root = createRoot(document.querySelector('#root')!)
const use = <T,>(source: { getSnapshot(): T; subscribe(fn: () => void): () => void }) =>
  (select: (value: T) => unknown) => select(React.useSyncExternalStore(source.subscribe, source.getSnapshot))
const workspaceView = { groupExpansion: { one: true, two: true }, sessionOrderByAccount: {}, sessionUpdatedAtByAccount: {} }
const noop = () => {}
const workspaceActions = { retainAccountKeys: noop, syncSessionOrderAccount: noop, setGroupExpanded: noop }
const workspaceActionFixture = new URLSearchParams(location.search).has('workspace-actions')

function WorkspaceDirectory(props: Record<string, any>) {
  return <workspace.Browser {...props} useSessions={use(list)} useWorkspaces={use(workspaces.list)}
    useStore={(select: any) => select(workspaceView)} actions={workspaceActions} useDirectoryFlow={(select: any) => select(false)}
    renderSlot={() => null} t={(key: string, values = {}) => Object.entries(values).reduce((label, [name, value]) =>
      label.replace(`{${name}}`, String(value)), workspace.zh[key] ?? ({ cancel: '取消', close: '关闭' } as Record<string, string>)[key] ?? key)}
    open={sessions.open} renameSession={async (id: string, title: string) => {
      const current = list.getSnapshot()
      list.set({ ...current, byId: { ...current.byId, [id]: { ...current.byId[id], title, displayTitle: title, blank: false } } })
    }} forkSession={(id: string) => sessions.open('forked from ' + id)}
    archiveSession={async (id: string, action: 'archive' | 'delete') => {
      const current = workspaces.list.getSnapshot()
      workspaces.list.set({ ...current, archivedSessionIds: [...current.archivedSessionIds, id],
        deletedSessionIds: action === 'delete' ? [...current.deletedSessionIds, id] : current.deletedSessionIds })
    }} />
}

function Shell() {
  const [collapsed, setCollapsed] = React.useState(false)
  const slot = (name: string, props: Record<string, any>) => {
    if (name === 'sidebar.recentSessions') return <SidebarRecentSessions page={page} english={props.english} />
    if (name === 'sidebar.sessionSearch') return <SidebarSessionSearch page={page} buttonClass={props.buttonClass} />
    if (name === 'sidebar.workspaces') return workspaceActionFixture ? <WorkspaceDirectory {...props} />
      : <div data-srb-workspace-list=""><button onClick={() => sessions.open('review')}>测试目录</button></div>
    return null
  }
  return <><sidebar.Root width={260} collapsed={collapsed} toggleSidebar={() => setCollapsed(!collapsed)} renderSlot={slot}
    openHome={() => {}} startSession={() => {}} startResearchSession={() => {}} t={(key: string) => sidebar.zh[key]} /><main /></>
}
root.render(<Shell />)
// Drive the same mux frame and listing notification that publish a submitted prompt in the app.
const nativeManager = new modules['@deepseek-ai/dsh-client-runtime'].SessionManager({}, {})
nativeManager.summaries = entries.map(({ id, updatedAt }) => ({ sessionId: id, updatedAt, running: false, blank: false }))
nativeManager.subscribe(() => {
  const snapshot = list.getSnapshot(), byId = { ...snapshot.byId }
  for (const item of nativeManager.getListSnapshot().items) if (byId[item.sessionId]) {
    byId[item.sessionId] = { ...byId[item.sessionId], updatedAt: item.updatedAt, projectionValues: item.projectionValues }
  }
  list.set({ ...snapshot, byId })
})
win.fixture = { open: sessions.open,
  finishList() { list.set({ ...list.getSnapshot(), phase: 'ready' }) },
  frame(payload: unknown) { nativeManager.handleMuxEnvelope({ rpcId: 'test', payload }) }, remove(id: string) { const current = list.getSnapshot()
  const byId = { ...current.byId }; delete byId[id]
  list.set({ ...current, ids: current.ids.filter(key => key !== id), byId }) } }
