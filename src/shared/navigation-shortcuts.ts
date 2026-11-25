export const navigationApps = ['browser', 'knowledge', 'image-factory', 'plugin', 'scheduled', 'research', 'note', 'spreadsheet', 'presentation'] as const
export type FactoryAppId = `factory-app-${string}`
export function isFactoryAppId(value: unknown): value is FactoryAppId {
  return typeof value === 'string' && /^factory-app-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
}
export const topShortcutCount = 4
export const workspaceContentViews = ['research', 'notes', 'spreadsheet', 'presentation', 'image-factory'] as const
export type WorkspaceContentView = typeof workspaceContentViews[number]
export const topNavigationApps = ['research', 'note', 'spreadsheet', 'presentation', 'image-factory', 'browser', 'knowledge'] as const
export type TopNavigationApp = typeof topNavigationApps[number] | FactoryAppId
export function isTopNavigationApp(value: unknown): value is TopNavigationApp {
  return isFactoryAppId(value) || topNavigationApps.some(app => app === value)
}
export const sidebarShortcutCount = 6

export type NavigationApp = typeof navigationApps[number] | FactoryAppId
export type HomeApp = NavigationApp | 'app-factory'
const sidebarActions = ['new-workspace', 'new-chat'] as const
export type NavigationShortcut = NavigationApp | typeof sidebarActions[number]
export type NavigationRegion = 'top' | 'side'
export type NavigationShortcuts = Record<NavigationRegion, readonly (NavigationShortcut | null)[]>

export const defaultNavigationShortcuts: NavigationShortcuts = {
  top: ['research', 'note', 'spreadsheet', null],
  side: ['research', 'spreadsheet', 'browser', 'note', 'knowledge', 'image-factory']
}

export function isNavigationApp(value: unknown): value is NavigationApp {
  return isFactoryAppId(value) || navigationApps.some(app => app === value)
}

export function isNavigationShortcut(value: unknown): value is NavigationShortcut {
  return isNavigationApp(value) || sidebarActions.some(action => action === value)
}

function compactSidebar(slots: readonly (NavigationShortcut | null)[]) {
  const occupied = slots.filter(app => app !== null)
  return Array.from({ length: sidebarShortcutCount }, (_, index) => occupied[index] ?? null)
}

export function normalizeNavigationShortcuts(value: unknown): NavigationShortcuts {
  const record = value as Partial<Record<NavigationRegion, unknown>> | null
  const slots = (region: NavigationRegion) => {
    const saved = record?.[region]
    if (!Array.isArray(saved)) return [...defaultNavigationShortcuts[region]]
    const used = new Set<NavigationShortcut>()
    return Array.from({ length: region === 'side' ? sidebarShortcutCount : topShortcutCount }, (_, index) => {
      const app: unknown = saved[index]
      if (!isNavigationShortcut(app) || (region === 'top' && !isNavigationApp(app)) || used.has(app)) return null
      used.add(app)
      return app
    })
  }
  return { top: slots('top'), side: compactSidebar(slots('side')) }
}

export function filterFactoryShortcuts(value: NavigationShortcuts, available: (id: FactoryAppId) => boolean): NavigationShortcuts {
  function filter(slots: NavigationShortcuts['top']) {
    const cleaned = slots.filter(app => !isFactoryAppId(app) || available(app))
    if (cleaned.length === slots.length) return slots
    const occupied = cleaned.filter(app => app !== null)
    return Array.from({ length: slots.length }, (_, i) => occupied[i] ?? null)
  }
  const top = filter(value.top), side = filter(value.side)
  return top === value.top && side === value.side ? value : { top, side }
}

export function replaceNavigationShortcut(
  value: NavigationShortcuts, region: NavigationRegion, index: number, app: NavigationShortcut | null
): NavigationShortcuts {
  if (!Number.isInteger(index) || index < 0 || index >= (region === 'side' ? sidebarShortcutCount : topShortcutCount)) return value
  if (region === 'top') {
    if (app !== null && !isTopNavigationApp(app)) return value
    const ordered = value.top.filter(isTopNavigationApp)
    const from = app === null ? index : ordered.indexOf(app)
    if (from >= 0) ordered.splice(from, 1)
    if (app !== null) ordered.splice(index, 0, app)
    const top = Array.from({ length: topShortcutCount }, (_, position) => ordered[position] ?? null)
    return top.every((slot, position) => value.top[position] === slot) ? value : { ...value, top }
  }
  const slots = value.side
  if (slots[index] === app) return value
  const next = [...slots]
  const current = app === null ? -1 : slots.indexOf(app)
  if (current >= 0) next[current] = slots[index] ?? null
  next[index] = app
  return { ...value, side: compactSidebar(next) }
}
