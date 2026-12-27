import { digitalEfundAppId } from './builtin-workspace-apps'

export const navigationApps = ['browser', 'knowledge', 'image-factory', 'plugin', 'scheduled', 'research', 'note', 'spreadsheet', 'presentation'] as const
export type FactoryAppId = `factory-app-${string}`
export function isFactoryAppId(value: unknown): value is FactoryAppId {
  return typeof value === 'string' && /^factory-app-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value)
}
export const topShortcutCount = 4
export const workspaceContentViews = ['research', 'notes', 'spreadsheet', 'presentation', 'image-factory'] as const
export type WorkspaceContentView = typeof workspaceContentViews[number]
export const topNavigationApps = ['research', 'note', 'spreadsheet', 'presentation', 'image-factory', 'browser', 'knowledge', 'messaging'] as const
export type TopNavigationApp = typeof topNavigationApps[number] | FactoryAppId
export function isTopNavigationApp(value: unknown): value is TopNavigationApp {
  return isFactoryAppId(value) || topNavigationApps.some(app => app === value)
}
// Retain the original empty edit slots for existing preferences. Occupied pins are never truncated.
const sidebarEditSlots = 6

export type NavigationApp = typeof navigationApps[number] | FactoryAppId
export type FactoryAppDestination = FactoryAppId | 'app-factory' | 'manage-apps'
export const panelGames = ['odyssey-cyclops', 'odyssey-sirens', 'odyssey-ithaca'] as const
export type PanelGame = typeof panelGames[number]
export function isPanelGame(app: unknown): app is PanelGame {
  return panelGames.some(game => game === app)
}
export type HomeApp = NavigationApp | FactoryAppDestination | 'messaging' | PanelGame
export type NavigationShortcut = NavigationApp | 'new-chat'
export type SidebarItem = NavigationShortcut | 'messaging'
export type NavigationRegion = 'top' | 'side'
type TopShortcut = NavigationApp | 'messaging'
export type NavigationShortcuts = {
  top: readonly (TopShortcut | null)[]
  side: readonly (NavigationShortcut | null)[]
  messagingIndex?: number
}

export const defaultNavigationShortcuts: NavigationShortcuts = {
  top: ['research', 'note', 'spreadsheet', null],
  side: [digitalEfundAppId, 'research', 'spreadsheet', 'browser', 'note', 'knowledge', 'image-factory']
}

export function isNavigationApp(value: unknown): value is NavigationApp {
  return isFactoryAppId(value) || navigationApps.some(app => app === value)
}

export function isNavigationShortcut(value: unknown): value is NavigationShortcut {
  return isNavigationApp(value) || value === 'new-chat'
}

function withSidebar(top: NavigationShortcuts['top'], slots: NavigationShortcuts['side'], position = 0): NavigationShortcuts {
  const occupied = slots.filter(isNavigationShortcut)
  const messagingIndex = Number.isInteger(position) ? Math.max(0, Math.min(occupied.length, position)) : 0
  const side = Array.from({ length: Math.max(sidebarEditSlots, occupied.length) }, (_, index) => occupied[index] ?? null)
  return messagingIndex ? { top, side, messagingIndex } : { top, side }
}

export function orderedSidebar(value: NavigationShortcuts): SidebarItem[] {
  const items: SidebarItem[] = value.side.filter(isNavigationShortcut)
  items.splice(value.messagingIndex ?? 0, 0, 'messaging')
  return items
}

export function moveSidebarShortcut(value: NavigationShortcuts, app: SidebarItem, target: SidebarItem) {
  const items = orderedSidebar(value)
  const from = items.indexOf(app), to = items.indexOf(target)
  if (from < 0 || to < 0 || from === to) return value
  items.splice(from, 1)
  items.splice(to, 0, app)
  return withSidebar(value.top, items.filter(isNavigationShortcut), items.indexOf('messaging'))
}

export function normalizeNavigationShortcuts(value: unknown): NavigationShortcuts {
  const record = value as Partial<NavigationShortcuts> | null
  function slots<App>(saved: unknown, defaults: readonly (App | null)[], valid: (app: unknown) => app is App) {
    if (!Array.isArray(saved)) return [...defaults]
    const used = new Set<App>()
    return Array.from({ length: defaults.length }, (_, index) => {
      const app: unknown = saved[index]
      if (!valid(app) || used.has(app)) return null
      used.add(app)
      return app
    })
  }
  const top = slots(record?.top, defaultNavigationShortcuts.top,
    (app): app is TopShortcut => app === 'messaging' || isNavigationApp(app))
  const side = Array.isArray(record?.side) ? [...new Set(record.side.filter(isNavigationApp))] : defaultNavigationShortcuts.side
  return withSidebar(top, side, record?.messagingIndex)
}

/** Legacy native-only lists are packed. Published apps can occupy an explicitly chosen empty position. */
export function editableTopNavigationSlots(slots: NavigationShortcuts['top']): (TopNavigationApp | null)[] {
  if (slots.some(isFactoryAppId)) return slots.map(app => isTopNavigationApp(app) ? app : null)
  return slots.filter(isTopNavigationApp)
}

function hasTopSlotGap(slots: NavigationShortcuts['top']) {
  const empty = slots.indexOf(null)
  return empty >= 0 && slots.slice(empty + 1).some(isTopNavigationApp)
}

export function filterFactoryShortcuts(value: NavigationShortcuts, available: (id: FactoryAppId) => boolean): NavigationShortcuts {
  const keep = (app: NavigationShortcut | 'messaging' | null) => !isFactoryAppId(app) || available(app)
  function filter<App extends NavigationShortcut | 'messaging'>(slots: readonly (App | null)[], preservePositions = false) {
    const cleaned = slots.filter(keep)
    if (cleaned.length === slots.length) return slots
    if (preservePositions) return slots.map(app => keep(app) ? app : null)
    const occupied = cleaned.filter(app => app !== null)
    return Array.from({ length: slots.length }, (_, i) => occupied[i] ?? null)
  }
  const top = filter(value.top, hasTopSlotGap(value.top))
  const items = orderedSidebar(value), kept = items.filter(keep)
  if (kept.length === items.length) return top === value.top ? value : { ...value, top }
  return withSidebar(top, kept.filter(isNavigationShortcut), kept.indexOf('messaging'))
}

export function replaceNavigationShortcut(
  value: NavigationShortcuts, region: NavigationRegion, index: number, app: NavigationShortcut | 'messaging' | null
): NavigationShortcuts {
  if (!Number.isInteger(index) || index < 0 || index >= (region === 'side' ? value.side.length + 1 : topShortcutCount)) return value
  if (region === 'top') {
    if (app !== null && !isTopNavigationApp(app)) return value
    const ordered = editableTopNavigationSlots(value.top)
    const explicit = isFactoryAppId(app) || ordered.some(isFactoryAppId)
    if (app === null) {
      if (hasTopSlotGap(ordered)) ordered[index] = null
      else ordered.splice(index, 1)
    } else {
      const from = ordered.indexOf(app)
      if (explicit && !ordered[index]) {
        if (from >= 0) ordered[from] = null
        ordered[index] = app
      } else {
        // Insert at an occupied position as in the native editor. Use a free slot before evicting a tab.
        const freeAfter = ordered.indexOf(null, index)
        const remove = from >= 0 ? from : freeAfter >= 0 ? freeAfter : ordered.lastIndexOf(null)
        if (remove >= 0) ordered.splice(remove, 1)
        ordered.splice(index, 0, app)
      }
    }
    const top = Array.from({length: topShortcutCount}, (_, position) => ordered[position] ?? null)
    return top.every((slot, position) => value.top[position] === slot) ? value : { ...value, top }
  }
  if (app === 'messaging' || app === 'new-chat') return value
  const slots = value.side
  if ((slots[index] ?? null) === app) return value
  const next = [...slots]
  const current = app === null ? -1 : slots.indexOf(app)
  if (current >= 0) next[current] = slots[index] ?? null
  next[index] = app
  const position = value.messagingIndex ?? 0
  const removed = app === null ? index : !slots[index] ? current : -1
  return withSidebar(value.top, next, removed >= 0 && removed < position ? position - 1 : position)
}
