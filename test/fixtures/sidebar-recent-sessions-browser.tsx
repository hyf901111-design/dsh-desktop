import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as reactDOM from 'react-dom'
import { createRoot } from 'react-dom/client'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'
import { createResearchBoardsPage, SidebarSessionSearch } from '../../src/preload/research-boards-ui'
import { SidebarRecentSessions } from '../../src/preload/sidebar-recent-sessions'
import { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
import { installImageFactoryContext } from '../../scripts/lib/image-factory-native.mjs'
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
const residentImage = new URLSearchParams(location.search).has('resident-image')
const demoActions = new URLSearchParams(location.search).has('demo-actions')
const pinnedTitle = demoActions ? '白酒龙头研究工作台（演示案例）' : '个人看板'
const opens: string[] = [], completed: (string | null)[] = [], denied: string[] = []
const officeHidden = new Map<string,string>()
const summary = (id: string, title: string, updatedAt: number, flags = {}) => ({ id, title, displayTitle: title, updatedAt, ...flags })
const entries = [summary('newest', '简报', 50), summary('product', '同名', 40, { pendingInteraction: 'approval' }),
  summary('review', '同名', 30), summary('pin', pinnedTitle, 20, { cwd: '/two' }), summary('image', '图像画布', 10),
  summary('removed', '已删除', 400, { removed: true }), summary('hidden', '已归档', 100), summary('sub', '子代理', 200, { origin: 'subagent' }), summary('blank', '', 300, { blank: true }), summary('draft', '', 299, { blank: true })]
if (new URLSearchParams(location.search).has('app-directory')) {
  for (const entry of entries) {
    const sidebarApps = entry.id === 'product' ? ['browser', 'plugin', 'knowledge'] : entry.id === 'image' ? ['image-factory'] : entry.id === 'newest' ? ['presentation'] : []
    Object.assign(entry, { projectionValues: { sessionListMetadata: { sidebarApps } } })
  }
}
if (residentImage) {entries.push(summary('image-two','第二张画布',9));items[1].sessionIds.push('image-two')}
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
const sessions = { list, ...(residentImage && {officeSessionHidden:(id:string)=>officeHidden.has(id)}), binding: (id: string) => id === localBoardId ? { session: { rename: async () => {} } } : {},
  async create() {
    const local = summary(localBoardId, remoteBoard.title, 900)
    nativeManager.mergeSummary({ sessionId: localBoardId, updatedAt: 900, running: false, blank: true })
    const current = list.getSnapshot()
    list.set({ ...current, ids: [...current.ids, localBoardId], byId: { ...current.byId, [localBoardId]: local } })
    return localBoardId
  },
  open(id: string) {
    if (residentImage) {
      opens.push(id)
      modules['@deepseek-ai/dsh-client-runtime'].SessionRuntime.prototype.open.call({manager:nativeManager,officeHidden,officeAccessNotice:(reason:string)=>denied.push(reason)},id)
      const current = list.getSnapshot().current
      document.querySelector('main')!.textContent = research === current ? '研究画板 ' + current : current
      return
    }
    list.set({ ...list.getSnapshot(), current: id })
    document.querySelector('main')!.textContent = research === id ? '研究画板 ' + id : id
  }
}
let research: string | undefined
window.addEventListener('sherlock:conversation-initial-research', e => { research = (e as CustomEvent).detail.sessionId })
const boardSnapshot = () => ({ version: 1, eventSeq: boardEventSeq, account: { status: 'ready', generation: 1, user: { userId: 'user' } },
  favorites: loading ? [] : [{ favoriteId: 'f', sessionId: 'pin', title: pinnedTitle, dedicated: true, createdAt: 70, updatedAt: 80 }],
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
if (demoActions) {
  const storage = new Map([['sherlock.home-guide.sessions.v1:account%3Auser', JSON.stringify({ version: 1,
    scope: 'account:user', entries: [{ kind: 'workbench', sessionId: 'pin', cwd: '/two', title: pinnedTitle, createdAt: 1 }] })]])
  win.dshDesktop = { researchCanvasStorage: {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); return true }
  } }
}
const page = createResearchBoardsPage({ document, sessions, workspaces, researchWorkspaces: { for: () => canvas }, inputHub: { shells: new Map() }, bridge } as any)
if (residentImage) {
  const host = new WorkspaceSurfaceHost(document), canvas = document.createElement('section')
  canvas.setAttribute('aria-label','图片编辑区')
  host.register('image-factory',canvas)
  const imageIds = ['image','image-two']
  const tabs = imageIds.map(scope=>({scope,title:scope}))
  const taskStorage = {read:async()=>({tabs,epoch:1}), write:async()=>{},hasCanvas:async(id:string)=>imageIds.includes(id)}
  installImageFactoryContext({sessions,doc:document,win:window,getInput:()=>undefined,getPending:()=>undefined,
    taskStorage,isBoardOnly:page.isBoardOnly,getTaskView:()=>'chat'} as any)
  document.addEventListener('sherlock:image-factory-restore-history',e=>{
    const sessionId = (e as CustomEvent).detail.sessionId
    host.open('image-factory')
    document.dispatchEvent(new CustomEvent('sherlock:image-factory-request-session',{detail:{reopen:sessionId,entry:true}}))
  })
  document.addEventListener('sherlock:image-factory-task-state',e=>{canvas.textContent=(e as CustomEvent).detail.active??''})
  document.addEventListener('sherlock:search-session-opened',e=>completed.push((e as CustomEvent).detail.sessionId??null))
} else {
  installImageHistoryNavigation({ doc: document, win: { CustomEvent, fetch: async () => ({ ok: true, json: async () => ({ mode: 'image' }) }) },
    sessions, storage: { read: async () => ({ tabs: [{ scope: 'image' }], epoch: 1 }), hasCanvas: async (id: string) => id === 'image' },
    isBoardOnly: page.isBoardOnly, viewFor: () => 'chat' })
  document.addEventListener('sherlock:image-factory-restore-history', e => {
    document.querySelector('main')!.textContent = '图像应用 ' + (e as CustomEvent).detail.sessionId
  })
}
const root = createRoot(document.querySelector('#root')!)
const use = <T,>(source: { getSnapshot(): T; subscribe(fn: () => void): () => void }) =>
  (select: (value: T) => unknown) => select(React.useSyncExternalStore(source.subscribe, source.getSnapshot))
const workspaceView = store({ groupExpansion: { one: true, two: true } as Record<string,boolean>, sessionOrderByAccount: {}, sessionUpdatedAtByAccount: {} })
const noop = () => {}
const workspaceActions = {
  retainAccountKeys: noop, syncSessionOrderAccount: noop,
  setGroupExpanded(key: string, expanded: boolean) {
    const state = workspaceView.getSnapshot()
    if (state.groupExpansion[key] !== expanded)
      workspaceView.set({ ...state, groupExpansion: { ...state.groupExpansion, [key]: expanded } })
  }
}
const workspaceActionFixture = new URLSearchParams(location.search).has('workspace-actions')
const canCreateWorkspace = new URLSearchParams(location.search).has('app-directory')

function WorkspaceDirectory(props: Record<string, any>) {
  return <workspace.Browser {...props} useSessions={use(list)} useWorkspaces={use(workspaces.list)}
    useStore={use(workspaceView)} actions={workspaceActions} useDirectoryFlow={(select: any) => select(canCreateWorkspace)}
    startSession={(id: string) => opens.push('new-chat:' + id)}
    createWorkspace={async ({path}: {path: string}) => {
      const folder = { workspaceId: 'three', title: '通用空工作区', path, sessionIds: [] }
      const current = workspaces.list.getSnapshot()
      workspaces.list.set({ ...current, items: [...current.items, folder] })
      return folder
    }}
    renderSlot={(name: string, owner: any) => name === 'sidebar.workspaces.directoryFlow' && owner.open
      ? <button onClick={() => owner.onPicked('/three')}>确认测试目录</button> : null} t={(key: string, values = {}) => Object.entries(values).reduce((label, [name, value]) =>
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
    if (name === 'sidebar.recentSessions') return <SidebarRecentSessions page={page} english={props.english} directory={props.directory} />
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
const nativeManager = new modules['@deepseek-ai/dsh-client-runtime'].SessionManager({subagents:{list:async()=>({result:{ok:true,value:{entries:[],parentAvailable:true}}})}}, {})
nativeManager.summaries = entries.map(({ id, updatedAt }) => ({ sessionId: id, updatedAt, running: false, blank: false }))
nativeManager.subscribe(() => {
  const snapshot = list.getSnapshot(), byId = { ...snapshot.byId }
  for (const item of nativeManager.getListSnapshot().items) if (byId[item.sessionId]) {
    byId[item.sessionId] = { ...byId[item.sessionId], updatedAt: item.updatedAt, projectionValues: item.projectionValues }
  }
  list.set({ ...snapshot, byId, ...(residentImage && {current:nativeManager.getListSnapshot().current}) })
})
win.fixture = { open: sessions.open, deny:(id:string)=>officeHidden.set(id,'访问已撤销'), navigation:()=>({current:list.getSnapshot().current,opens,completed,denied,surface:document.body.dataset.workspaceSurface??null}),
  demoState: () => ({ registered: !!page.getHomeGuideSession('pin'), favorite: page.getState().favorites.some(entry => entry.sessionId === 'pin'),
    deleted: workspaces.list.getSnapshot().deletedSessionIds }),
  finishList() { list.set({ ...list.getSnapshot(), phase: 'ready' }) },
  frame(payload: unknown) { nativeManager.handleMuxEnvelope({ rpcId: 'test', payload }) }, remove(id: string) { const current = list.getSnapshot()
  const byId = { ...current.byId }; delete byId[id]
  list.set({ ...current, ids: current.ids.filter(key => key !== id), byId }) } }
