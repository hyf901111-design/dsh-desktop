import * as React from 'react'
import { IconEllipsisOutline16, Menu, StateDot } from '@deepseek-ai/dsh-client-ui-primitives'
import { sidebarEditsKey, parseSidebarTimes } from '../shared/sidebar-session-storage.mjs'
import { projectSkillText } from '../shared/skill-display.mjs'
import type { FactorySidebarProject } from '../shared/app-factory-projects'
import type { ResearchBoardsState } from '../shared/research-boards'
import { sidebarContentTimes, subscribeSidebarUsage } from '../../scripts/lib/sidebar-session-recency.mjs'
import { openSidebarAppSession, sidebarFilter } from './sidebar-app-sessions'
import type { ResearchBoardsPage } from './research-boards-ui'
import type { SidebarSearchResult } from './sidebar-session-search'

type Status = { state: React.ComponentProps<typeof StateDot>['state']; label: string }
type SessionMenu = { label: string; items: React.ComponentProps<typeof Menu>['items'] }
export type RecentSession = SidebarSearchResult & { status?: Status; location?: string; renameTitle?: string }
// Restore only the recent-view activity clock, which includes content changes
// and explicit New Chat actions. Directory and legacy visit clocks are separate.
export function trackSidebarEdits(doc: Document, refresh: () => void) {
  const win = doc.defaultView!
  const desktop = (win as any).dshDesktop?.researchCanvasStorage
  const times = new Map<string, number>()
  let loaded = false
  function edited() {
    if (!loaded) {
      loaded = true
      try {
        for (const [id, at] of parseSidebarTimes(desktop?.getItem(sidebarEditsKey)) ?? []) times.set(id, at)
      } catch {}
    }
    const updates: [string, number][] = []
    for (const [id, at] of Object.entries(sidebarContentTimes())) {
      if (Number.isSafeInteger(at) && at > (times.get(id) ?? 0)) {
        times.set(id, at)
        updates.push([id, at])
      }
    }
    if (updates.length) {
      try { desktop?.setItem(sidebarEditsKey, JSON.stringify(updates)) } catch {}
    }
  }
  function storage(event: StorageEvent) {
    if (event.key !== null && event.key !== 'sherlock.sidebar.content-activity.v1') return
    times.clear()
    loaded = false
    edited()
    refresh()
  }
  doc.addEventListener('sherlock-sidebar-recency', edited)
  win.addEventListener('storage', storage)
  return {
    time(id: string) {
      if (!loaded) edited()
      return times.get(id) ?? 0
    },
    dispose() {
      doc.removeEventListener('sherlock-sidebar-recency', edited)
      win.removeEventListener('storage', storage)
    }
  }
}

export function recentSidebarRows(state: ResearchBoardsState, workspaceRows: RecentSession[], excluded: (id: string) => boolean,
  sessionTime: (id: string, promptOnly: boolean) => number, english: boolean): RecentSession[] {
  const rows = new Map<string, RecentSession>()
  function add(row: RecentSession) {
    const id = row.sessionId
    if (id && excluded(id)) return
    const key = id || row.key
    // The first local binding can be much newer than the remote board. In that
    // case the workspace duplicate also carries the local session creation time.
    const fallback = row.boardId ? row.time : rows.get(key)?.time ?? 0
    const time = Math.max(fallback, id ? sessionTime(id, !!row.boardId) : 0) || row.time
    rows.set(key, { ...row, title: projectSkillText(row.title), time })
  }
  for (const row of workspaceRows) add(row)
  for (const f of state.favorites) {
    if (f.pinned !== false) add({ key: 'favorite:' + f.favoriteId, area: 'boards', sessionId: f.sessionId,
      title: f.title, location: english ? 'Personal boards' : '个人看板', time: f.createdAt })
  }
  for (const b of state.boards) {
    if (b.pinned) add({ key: 'board:' + b.boardId, area: 'boards', boardId: b.boardId,
      sessionId: b.localSessionId, title: b.title,
      location: b.sharingState === 'shared' ? (english ? 'Shared boards' : '协作看板') : (english ? 'Personal boards' : '个人看板'), time: b.createdAt })
  }
  return [...rows.values()].sort((a, b) => b.time - a.time || a.key.localeCompare(b.key))
}

function RunningBoard({ page, id, english }: { page: ResearchBoardsPage; id: string; english: boolean }) {
  const subscribe = React.useCallback((fn: () => void) => page.subscribeActivity(id, fn), [page, id])
  const running = React.useSyncExternalStore(subscribe, () => page.isRunning(id))
  return running ? <span role="img" aria-label={english ? 'Running' : '任务运行中'}><StateDot state="ongoing" /></span> : null
}

function RecentSessionActions({ row, menu }: { row: RecentSession; menu: SessionMenu }) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement>(null)
  const focusOnOpen = React.useRef(false)
  const firstItemId = React.useId()
  const getAnchorRect = React.useCallback(() => trigger.current?.getBoundingClientRect() ?? null, [])
  const menuButtons = React.useCallback(() => Array.from(document.getElementById(firstItemId)?.closest('[role="menu"]')
    ?.querySelectorAll<HTMLButtonElement>('button[role="menuitem"]:enabled') ?? []), [firstItemId])
  React.useLayoutEffect(() => {
    if (!open || !focusOnOpen.current) return
    // The portaled menu is initially hidden while its position is measured.
    const frame = requestAnimationFrame(() => menuButtons()[0]?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(frame)
  }, [open, menuButtons])
  const firstItem = menu.items.find(item => 'id' in item && 'label' in item && !('disabled' in item && item.disabled))
  const items = menu.items.map(item => item === firstItem && 'label' in item
    ? { ...item, label: <span id={firstItemId}>{item.label}</span> } : item)

  return <span data-recent-actions="" onKeyDown={event => {
    if (!open) return
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation() }
      setOpen(false)
      trigger.current?.focus({ preventScroll: true })
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const buttons = menuButtons(), focused = buttons.indexOf(event.target as HTMLButtonElement)
      const next = event.key === 'ArrowDown' ? focused + 1 : (focused < 0 ? buttons.length - 1 : focused - 1)
      buttons[(next + buttons.length) % buttons.length]?.focus({ preventScroll: true })
    }
  }}>
    <Menu open={open} onClose={() => setOpen(false)} items={items} portal closeOnPointerLeave getAnchorRect={getAnchorRect}
      anchor={<button type="button" data-recent-more="" ref={trigger} aria-label={menu.label} aria-haspopup="menu" aria-expanded={open}
        onClick={event => { focusOnOpen.current = event.detail === 0; setOpen(value => !value) }}><IconEllipsisOutline16 /></button>}
      onSelect={action => {
        setOpen(false)
        trigger.current?.focus({ preventScroll: true })
        document.dispatchEvent(new CustomEvent('sherlock:recent-session-action', { detail: {
          id: row.sessionId, action, title: row.title, renameTitle: row.renameTitle
        } }))
      }} />
  </span>
}

// A recent row is 32 CSS pixels high with a 2-pixel grid gap (figma-b-icons.css).
const rowHeight = 32, rowGap = 2, stride = rowHeight + rowGap, overscan = 6
function RecentViewport<Row extends {key:string}>({ rows, label, empty, render, selected }: {
  rows: Row[]; label: string; selected?: string; empty: React.ReactNode; render: (row: Row) => React.ReactElement
}) {
  const nav = React.useRef<HTMLElement>(null)
  const [range, setRange] = React.useState({ start: 0, end: 32 })
  const [focusKey, setFocusKey] = React.useState<string>()
  const windowed = rows.length > 64
  React.useLayoutEffect(() => {
    const list = nav.current, scroll = list?.closest<HTMLElement>('[data-srb-navigation-scroll]')
    if (!windowed || !list || !scroll) return
    let frame = 0
    function measure() {
      frame = 0
      const offset = scroll!.getBoundingClientRect().top - list!.getBoundingClientRect().top
      const start = Math.max(0, Math.floor(offset / stride) - overscan)
      const end = Math.max(start + 1, Math.ceil((offset + scroll!.clientHeight) / stride) + overscan)
      setRange(prev => prev.start === start && prev.end === end ? prev : { start, end })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    const observer = new ResizeObserver(schedule)
    observer.observe(scroll)
    scroll.addEventListener('scroll', schedule, { passive: true })
    measure()
    return () => { cancelAnimationFrame(frame); observer.disconnect(); scroll.removeEventListener('scroll', schedule) }
  }, [windowed])
  // Reveal a newly selected session even if its row is outside the virtual
  // window. Do not move the list again when activity timestamps change.
  const index = selected ? rows.findIndex(row => row.key === selected) : -1
  const visibleKey = index < 0 ? undefined : selected
  React.useLayoutEffect(() => {
    const list = nav.current, scroll = list?.closest<HTMLElement>('[data-srb-navigation-scroll]')
    if (!visibleKey || !list || !scroll) return
    const top = list.getBoundingClientRect().top + index * stride - scroll.getBoundingClientRect().top
    const bottom = top + stride
    if (top < 0 || bottom > scroll.clientHeight) {
      scroll.scrollTop += top - (scroll.clientHeight - rowHeight) / 2
    }
  }, [visibleKey])
  let content: React.ReactNode = null
  if (windowed) {
    const start = Math.min(range.start, Math.max(rows.length - 1, 0)), end = Math.min(range.end, rows.length)
    const pinned = focusKey ? rows.findIndex(row => row.key === focusKey) : -1
    const segments: [number, number][] = [[start, end]]
    // Keep the open menu and its keyboard neighbors mounted while the pointer scrolls.
    if (pinned >= 0) segments.push([Math.max(0, pinned - 1), Math.min(pinned + 2, rows.length)])
    segments.sort((a, b) => a[0] - b[0])
    let next = 0
    const children: React.ReactNode[] = []
    function spacer(until: number) {
      if (until > next) children.push(<div key={'gap-' + next} aria-hidden="true" style={{ height: (until - next) * stride - rowGap }} />)
    }
    for (const [from, to] of segments) {
      spacer(from)
      for (let i = Math.max(from, next); i < to; i++) children.push(render(rows[i]!))
      next = Math.max(next, to)
    }
    spacer(rows.length)
    content = children
  } else content = rows.map(render)
  return <nav ref={nav} data-sidebar-recent-list="" aria-label={label}
    onFocusCapture={event => {
      const key = event.target.closest('[data-sidebar-recent-row]')?.querySelector<HTMLElement>('[data-recent-key]')?.dataset.recentKey
      if (windowed && key) setFocusKey(key)
    }}
    onPointerDownCapture={event => {
      if (windowed && event.target instanceof Element && event.target.closest('[data-recent-more]'))
        setFocusKey(event.target.closest('[data-sidebar-recent-row]')?.querySelector<HTMLElement>('[data-recent-key]')?.dataset.recentKey)
    }}>
    {content}{!rows.length && empty}
  </nav>
}

type ProjectRow = { key: string; project: FactorySidebarProject } | { key: string; folder: string }
type ProjectBridge = {
  appFactorySidebarProjects(): Promise<FactorySidebarProject[]>
  appFactoryOpenSidebarProject(id: string): Promise<void>
}

// A project can have several draft chats or none. Project identity, never
// title or the underlying Home session, controls selection in both views.
function FactoryProjects({page, english, directory}: {page: ResearchBoardsPage; english: boolean; directory?: boolean}) {
  const bridge = (window as Window & {dshDesktop?: ProjectBridge}).dshDesktop
  const [projects, setProjects] = React.useState<FactorySidebarProject[]>()
  const [failed, setFailed] = React.useState(false)
  const [collapsed, setCollapsed] = React.useState(new Set<string>())
  const [revision, reload] = React.useReducer(n => n + 1, 0)
  React.useLayoutEffect(() => {
    document.addEventListener('sherlock:app-factory-projects-change', reload)
    return () => document.removeEventListener('sherlock:app-factory-projects-change', reload)
  }, [])
  React.useEffect(() => {
    let current = true
    setFailed(false)
    if (!bridge?.appFactorySidebarProjects) { setFailed(true); return }
    bridge.appFactorySidebarProjects().then(rows => {
      if (current) setProjects(rows)
    }, () => {
      if (current) { setProjects(undefined); setFailed(true) }
    })
    return () => { current = false }
  }, [bridge, revision])
  const selected = document.body.dataset.appFactoryProject
  const names = new Set<string>(), duplicates = new Set<string>()
  const records = (projects ?? []).map(project => {
    if (names.has(project.name)) duplicates.add(project.name)
    names.add(project.name)
    return {key:project.id, project}
  })
  let rows: ProjectRow[] = records
  if (directory && records.length) {
    const folders = new Map<string, {title:string; children:ProjectRow[]}>()
    const membership = new Map<string, string>()
    for (const group of page.switcherGroups(english)) {
      if (!group.key.startsWith('workspace:') && group.key !== 'ungrouped') continue
      folders.set(group.key, {title:group.title, children:[]})
      for (const row of group.rows) if (row.sessionId) membership.set(row.sessionId, group.key)
    }
    if (!folders.has('ungrouped')) folders.set('ungrouped', {title:english ? 'Ungrouped' : '未分组', children:[]})
    for (const row of records) {
      const id = row.project.draftSessionIds?.find(id => membership.has(id))
      folders.get(id ? membership.get(id)! : 'ungrouped')!.children.push(row)
    }
    rows = []
    for (const [key, {title, children}] of folders) if (children.length) {
      rows.push({key, folder:title})
      if (!collapsed.has(key)) rows.push(...children)
    }
  }
  return <RecentViewport rows={rows} label={english ? 'Recent projects' : '最近项目'}
    empty={failed ? <button type="button" data-recent-key="retry" onClick={reload}>{english ? 'Retry loading projects' : '重新加载项目'}</button>
      : projects ? <p>{english ? 'No projects yet.' : '还没有项目。'}</p>
      : <div data-recent-loading="" role="status" aria-busy="true"><i/><i/><i/></div>}
    render={row => {
      if ('folder' in row) return <div key={row.key} data-sidebar-recent-row="">
        <button type="button" data-recent-key={row.key} data-project-folder="" aria-expanded={!collapsed.has(row.key)}
          onClick={() => setCollapsed(previous => {
            const next = new Set(previous)
            if (!next.delete(row.key)) next.add(row.key)
            return next
          })}><span data-ui-preserve="">{row.folder}</span></button>
      </div>
      const {id, name, updatedAt} = row.project
      const hint = duplicates.has(name) ? new Date(updatedAt).toLocaleString(english ? 'en-US' : 'zh-CN',
        {month:'numeric', day:'numeric', hour:'2-digit', minute:'2-digit', hour12:false}) : ''
      return <div key={id} data-sidebar-recent-row="">
        <button type="button" data-recent-key={id} data-project-nested={directory || undefined}
          aria-current={id === selected ? 'true' : undefined} title={hint ? name + ' · ' + hint : name}
          onClick={() => void bridge?.appFactoryOpenSidebarProject(id).catch(error => page.showError(error))}>
          <span data-ui-preserve="">{name}</span>
          {hint && <small data-ui-preserve="">{hint}</small>}
        </button>
      </div>
    }}/>
}

export function SidebarRecentSessions({ page, english, directory }: { page: ResearchBoardsPage; english: boolean; directory?: boolean }) {
  const [, refresh] = React.useReducer(n => n + 1, 0)
  React.useLayoutEffect(() => {
    const off = page.subscribeSearch(refresh), offActivity = subscribeSidebarUsage(refresh)
    const offLabels = (window as any).__eworkSkillPresentationV1?.subscribe(refresh)
    document.addEventListener('sherlock:sidebar-filter', refresh)
    document.addEventListener('sherlock:resident-chat-change', refresh)
    document.addEventListener('sherlock:workspace-surface-change', refresh)
    window.addEventListener('sherlock-sidebar-skin', refresh)
    window.addEventListener('sherlock:research-session-engaged', refresh)
    refresh()
    return () => {
      off(); offActivity(); offLabels?.()
      document.removeEventListener('sherlock:sidebar-filter', refresh)
      document.removeEventListener('sherlock:resident-chat-change', refresh)
      document.removeEventListener('sherlock:workspace-surface-change', refresh)
      window.removeEventListener('sherlock-sidebar-skin', refresh)
      window.removeEventListener('sherlock:research-session-engaged', refresh)
    }
  }, [page])
  const filter = document.documentElement.dataset.sidebarFilter
  const factory = filter === 'app-factory' || filter === 'manage-apps'
  const app = sidebarFilter(document)
  const rows = factory ? [] : page.recentSessions(english, app)
  // These apps have no document of their own. A blank right pane must not
  // select the background document in either version of the session list.
  const mode = app === 'plugin' ? 'integrations' : app === 'scheduled' ? 'scheduled' : undefined
  const { eworkResidentChatMode, eworkResidentChatSession, eworkActiveConversationMode,
    workspaceSurface, workspaceWelcomeSession } = document.body.dataset
  let activeConversation: string | null | undefined
  if (workspaceSurface === 'app-welcome' && app) activeConversation = workspaceWelcomeSession ?? null
  else if (app === 'knowledge' || app === 'browser')
    activeConversation = eworkResidentChatMode === app && eworkActiveConversationMode === app
      ? eworkResidentChatSession ?? page.current() : null
  else if (mode) activeConversation = mode === eworkResidentChatMode ? eworkResidentChatSession ?? null : null
  const current = activeConversation === undefined ? page.current() : activeConversation
  // The native directory and this slot run in the same renderer. Keep the
  // native workspace tree and its actions; only narrow its session membership.
  const visibleIds = directory && app
    ? JSON.stringify(rows.filter(row => row.sessionId && (row.area === 'workspaces' || app !== 'research')).map(row => row.sessionId))
    : undefined
  React.useLayoutEffect(() => {
    if (!app || !visibleIds) return
    const ids = new Set<string>(JSON.parse(visibleIds))
    const view = {
      app, ids, activeConversation,
      open(id: string) {
        if (!ids.has(id) || sidebarFilter(document) !== app || host.__eworkSidebarDirectory !== view) return
        void openSidebarAppSession(document, app, id).catch(error => page.showError(error))
      }
    }
    const host = window as Window & { __eworkSidebarDirectory?: typeof view }
    host.__eworkSidebarDirectory = view
    window.dispatchEvent(new Event('sherlock:sidebar-directory'))
    return () => {
      if (host.__eworkSidebarDirectory !== view) return
      delete host.__eworkSidebarDirectory
      window.dispatchEvent(new Event('sherlock:sidebar-directory'))
    }
  }, [app, visibleIds, page, activeConversation])
  React.useLayoutEffect(() => {
    if (!directory || !current || factory || filter === 'messaging') return
    const rail = document.querySelector('[data-dsh-sidebar-root]')
    if (!rail) return
    // Expansion and app membership can arrive in different frames.
    const reveal = () => {
      const row = rail.querySelector<HTMLElement>('[data-srb-workspace-list] [role=treeitem][aria-selected=true]')
      if (!row?.getClientRects().length) return false
      row.scrollIntoView({block:'nearest'})
      return true
    }
    const observer = new MutationObserver(() => { if (reveal()) observer.disconnect() })
    const frame = requestAnimationFrame(() => {
      if (!reveal()) observer.observe(rail, {childList:true, subtree:true, attributes:true, attributeFilter:['aria-selected','hidden']})
    })
    const timeout = setTimeout(() => observer.disconnect(), 2000)
    return () => { cancelAnimationFrame(frame); clearTimeout(timeout); observer.disconnect() }
  }, [current, filter, directory, factory])
  if (factory) return <FactoryProjects page={page} english={english} directory={directory} />
  if (directory) return null
  const sessionMenu = (window as Window & { __sherlockWorkspaceSidebarSkin?: {
    recentSessionMenu?(title: string, english: boolean): SessionMenu
  } }).__sherlockWorkspaceSidebarSkin?.recentSessionMenu
  const names = new Set<string>(), duplicates = new Set<string>()
  for (const row of rows) {
    if (names.has(row.title)) duplicates.add(row.title)
    names.add(row.title)
  }
  async function open(row: RecentSession) {
    try {
      let id = row.sessionId
      if (app && id && !row.boardId) return await openSidebarAppSession(document, app, id)
      if (row.boardId) id = await page.openBoard(row.boardId)
      else if (id && row.area === 'boards') await page.openPersonal(id)
      else if (id) await page.openSearchSession(id)
      if (id && page.current() === id) document.dispatchEvent(new CustomEvent('sherlock:search-session-opened', {
        detail: { sessionId: row.area === 'workspaces' ? id : undefined }
      }))
    } catch (error) { page.showError(error) }
  }
  return <RecentViewport rows={rows} selected={current ? rows.find(row => row.sessionId === current)?.key : undefined}
    label={english ? 'Recent conversations' : '最近使用的会话'}
    empty={page.sessionListLoading() || (app && page.appSessionsLoading(app)) ? <div data-recent-loading="" role="status" aria-busy="true" aria-label={english ? 'Loading conversations' : '正在加载会话'}>
      <i /><i /><i /><i />
    </div> : <p>{english ? 'No conversations yet' : '暂无会话'}</p>} render={row => {
      const id = row.sessionId
      const localDemo = id && row.area === 'boards' && !row.boardId && !page.isShared(id) && page.getHomeGuideSession(id)
      const nativeMenu = id && (row.area === 'workspaces' || localDemo) ? sessionMenu?.(row.title, english) : undefined
      const menu = localDemo && nativeMenu
        ? { ...nativeMenu, items: nativeMenu.items.filter(item => 'id' in item && item.id === 'delete') }
        : nativeMenu
      return <div key={row.key} data-sidebar-recent-row="">
        <button type="button" data-recent-key={row.key} aria-current={row.sessionId && row.sessionId === current ? 'true' : undefined}
          title={row.location ? row.title + ' · ' + row.location : row.title} onClick={() => void open(row)}>
          {row.area === 'boards' && row.sessionId ? <RunningBoard page={page} id={row.sessionId} english={english} />
            : row.status && <span role="img" aria-label={row.status.label}><StateDot state={row.status.state} /></span>}
          <span data-ui-preserve="">{row.title}</span>
          {duplicates.has(row.title) && <small data-ui-preserve="">{row.location}</small>}
        </button>
        {menu?.items.length ? <RecentSessionActions row={row} menu={menu} /> : null}
      </div>
    }} />
}
