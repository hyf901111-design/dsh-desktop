import { isNavigationApp, type NavigationApp } from '../shared/navigation-shortcuts'
import type { RecentSession } from './sidebar-recent-sessions'

export function sidebarFilter(doc: Document) {
  const app = doc.documentElement.dataset.sidebarFilter
  return isNavigationApp(app) ? app : undefined
}

type Metadata = { sidebarApps?: string[] }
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
    rows(rows: RecentSession[], app: NavigationApp, metadata: (id: string) => Metadata | undefined) {
      let hits = cache.get(app)
      if (!hits) cache.set(app, hits = new Map())
      const checkDocument = !['browser','knowledge','scheduled','plugin'].includes(app)
      const result = rows.filter(row => {
        const id = row.sessionId
        if (!id) return app === 'research' && !!row.boardId
        if (row.boardId) return app === 'research'
        if (metadata(id)?.sidebarApps?.includes(app)) return true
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

export function openSidebarAppSession(doc: Document, app: NavigationApp, sessionId: string) {
  return new Promise<void>((resolve, reject) => {
    const win = doc.defaultView!
    const event = new win.CustomEvent('sherlock:sidebar-app-session', {
      detail: {app, sessionId, resolve, reject}, cancelable: true
    })
    if (doc.dispatchEvent(event)) reject(Error('当前工作区暂不可用'))
  })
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
