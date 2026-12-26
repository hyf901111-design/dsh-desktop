import { isNavigationApp, type NavigationApp } from '../shared/navigation-shortcuts'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import type { RecentSession } from './sidebar-recent-sessions'

export function sidebarFilter(doc: Document) {
  const app = doc.documentElement.dataset.sidebarFilter
  return isNavigationApp(app) ? app : undefined
}

type Metadata = { sidebarApps?: string[]; office?: Record<string, unknown> }
type Lookup = (app: NavigationApp, ids: string[]) => Promise<string[]>

// Share the catalog across the expanded list and collapsed switchers. Only
// edited rows need another document check. An identity change drops all hits.
export function sidebarAppSessions(lookup: Lookup, changed: () => void) {
  type Hit = { time: number; populated?: boolean }
  const cache = new Map<NavigationApp, Map<string, Hit>>()
  const pending = new Set<NavigationApp>()
  let generation = 0
  function load(app: NavigationApp, hits: Map<string, Hit>) {
    if (pending.has(app)) return
    pending.add(app)
    const ticket = generation
    queueMicrotask(async () => {
      try {
        while (generation === ticket) {
          const page = []
          for (const pair of hits) {
            if (pair[1].populated === undefined) page.push(pair)
            if (page.length === 48) break
          }
          if (!page.length) break
          const ids = page.map(([id]) => id)
          const found = new Set(await lookup(app, ids).catch(() => [] as string[]))
          if (ticket !== generation) return
          for (const [id, hit] of page) if (hits.get(id) === hit) hit.populated = found.has(id)
          changed()
        }
      } finally { if (ticket === generation) pending.delete(app) }
    })
  }
  return {
    reset() { generation++; cache.clear(); pending.clear() },
    loading: (app: NavigationApp) => pending.has(app) && [...(cache.get(app)?.values() ?? [])].some(hit => hit.populated === undefined),
    rows(rows: RecentSession[], app: NavigationApp, metadata: (id: string) => Metadata | undefined, activeId?: string) {
      let hits = cache.get(app)
      if (!hits) cache.set(app, hits = new Map())
      const checkDocument = !['browser','knowledge','scheduled','plugin'].includes(app)
      const result = rows.filter(row => {
        const id = row.sessionId
        if (!id) return app === 'research' && !!row.boardId
        if (row.boardId) return app === 'research'
        const entry = metadata(id)
        // A tab can preview adding another document to the current session.
        // Only a created document or a user turn permanently joins this list.
        if (id === activeId) {
          // Creating a blank document does not advance the session timestamp.
          // Discard an earlier miss (or a lookup still in flight) so that
          // leaving the tab checks whether the preview became a document.
          if (!hits.get(id)?.populated) hits.delete(id)
          return true
        }
        if (entry?.sidebarApps?.includes(app) || entry?.office?.[app]) return true
        if (!checkDocument) return false
        const hit = hits.get(id)
        if (!hit || hit.time !== row.time) {
          hits.set(id, { time: row.time })
          load(app, hits)
        }
        return hit?.populated === true
      })
      return result
    }
  }
}

// The sidebar renderer and the preload run in separate Electron worlds.
// Only send cloneable data across them, never promise callbacks.
const openEvent = 'sherlock:sidebar-app-session'
const resultEvent = 'sherlock:sidebar-app-session-result'

// Opening a generic chat first would tear down the running 3D scene. Let the
// resident controller validate the project binding and select the native row.
// Only a controller that accepts the request cancels regular navigation.
export function switchActiveOfficeSession(doc: Document, app: NavigationApp, sessionId: string) {
  const data = doc.body.dataset
  if (app !== digitalEfundAppId || data.workspaceSurface !== 'app-factory' ||
      data.appFactoryProject !== app || data.appFactoryConversationScope !== 'published' ||
      doc.querySelector<HTMLElement>('[data-office-sessions]')?.dataset.officeSessions !== app) return false
  return !doc.dispatchEvent(new doc.defaultView!.CustomEvent('sherlock:app-factory-open-chat', {
    detail: { projectId:app, sessionId }, cancelable:true
  }))
}

export function openSidebarAppSession(doc: Document, app: NavigationApp, sessionId: string) {
  const win = doc.defaultView!
  const requestId = win.crypto.randomUUID()
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: string) => {
      win.clearTimeout(timer)
      doc.removeEventListener(resultEvent, reply)
      if (error) reject(Error(error))
      else resolve()
    }
    const reply = (event: Event) => {
      const result = (event as CustomEvent).detail
      if (result?.requestId === requestId) finish(result.ok === true ? undefined : '无法打开此会话')
    }
    const timer = win.setTimeout(() => finish('打开会话超时，请重试'), 15000)
    doc.addEventListener(resultEvent, reply)
    if (doc.dispatchEvent(new win.CustomEvent(openEvent, {
      detail: {app, sessionId, requestId}, cancelable: true
    }))) finish('当前工作区暂不可用')
  })
}

export function onSidebarAppSession(doc: Document, open: (app: NavigationApp, sessionId: string) => Promise<unknown>) {
  const listener = (event: Event) => {
    const {app, sessionId, requestId} = (event as CustomEvent).detail ?? {}
    if (!isNavigationApp(app) || typeof sessionId !== 'string' || !sessionId ||
        typeof requestId !== 'string' || !requestId) return
    event.preventDefault()
    const reply = (ok: boolean) => doc.dispatchEvent(new doc.defaultView!.CustomEvent(resultEvent, {
      detail: {requestId, ok}
    }))
    void open(app, sessionId).then(() => reply(true), () => reply(false))
  }
  doc.addEventListener(openEvent, listener)
  return () => doc.removeEventListener(openEvent, listener)
}

// Bind only the shortcuts actually on the rail. Reordering or replacing a slot
// also retires its old pointer, keyboard and popover listeners.
export function watchSidebarApps(root: HTMLElement, mount: (app: NavigationApp) => () => void) {
  const mounted = new Map<NavigationApp, () => void>()
  const sync = () => {
    const wanted = new Set<NavigationApp>()
    if (root.dataset.dshSidebarWide === 'false') {
      for (const button of root.querySelectorAll<HTMLElement>('[data-navigation-rail] > button[data-navigation-app]:not([hidden])')) {
        const app = button.dataset.navigationApp
        if (isNavigationApp(app)) wanted.add(app)
      }
    }
    for (const [app, close] of mounted) if (!wanted.has(app)) { close(); mounted.delete(app) }
    for (const app of wanted) if (!mounted.has(app)) mounted.set(app, mount(app))
  }
  const observer = new root.ownerDocument.defaultView!.MutationObserver(sync)
  observer.observe(root, {subtree:true, childList:true, attributes:true, attributeFilter:['data-dsh-sidebar-wide','data-navigation-app','hidden']})
  sync()
  return () => { observer.disconnect(); for (const close of mounted.values()) close() }
}
