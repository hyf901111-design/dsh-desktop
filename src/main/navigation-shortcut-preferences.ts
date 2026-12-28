import { digitalEfundAppId, troyAppId } from '../shared/builtin-workspace-apps'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFactoryAppId, filterFactoryShortcuts, normalizeNavigationShortcuts, orderedSidebar, type FactoryAppId, type NavigationShortcuts } from '../shared/navigation-shortcuts'
import { listingForFactoryRelease, parseFactoryAppListing, sameFactoryListing, type FactoryAppListing } from '../shared/app-factory-catalog'
import { registerTrustedMainWindowListener, type TrustedWindow, type TrustedWindowEvent } from './ipc-trust'

type PreferenceIpc = {
  on(channel: string, listener: (event: TrustedWindowEvent & { returnValue: unknown }, value?: unknown) => void): unknown
}

// Only migrate the old on-disk layout. An explicit move or unpin must
// survive account switches, catalog changes and future launches.
const sidebarLayout = 2
function readShortcuts(raw: unknown): NavigationShortcuts {
  const saved = normalizeNavigationShortcuts(raw)
  if (!raw || (raw as { sidebarLayout?: number }).sidebarLayout === sidebarLayout) return saved
  const rail = orderedSidebar(saved).filter(id => id !== digitalEfundAppId)
  const messagingIndex = rail.indexOf('messaging')
  rail.splice(messagingIndex + 1, 0, digitalEfundAppId)
  return normalizeNavigationShortcuts({ top: saved.top, side: rail, messagingIndex })
}

function writePreferenceFile(directory: string, file: string, value: unknown) {
  const temporary = file + '.tmp'
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 })
    writeFileSync(temporary, JSON.stringify(value), { mode: 0o600, flush: true })
    renameSync(temporary, file)
    return true
  } catch {
    try { rmSync(temporary, { force: true }) } catch {}
    return false
  }
}

function catalogIcon(value: unknown): string | undefined {
  const prefix = 'data:image/svg+xml,'
  if (typeof value !== 'string' || value.length > 32_768 || !value.startsWith(prefix)) return
  try {
    const icon = prefix + encodeURIComponent(decodeURIComponent(value.slice(prefix.length)))
    return icon.length <= 32_768 ? icon : undefined
  } catch { return }
}

function catalogEntries(values: unknown[]) {
  const entries = new Map<FactoryAppId, FactoryAppListing>()
  for (const value of values) {
    const app = parseFactoryAppListing(value, catalogIcon)
    if (app) entries.set(app.id, app)
  }
  return entries
}

export function registerNavigationShortcutPreferences(
  ipc: PreferenceIpc, getWindow: () => TrustedWindow | undefined, userData: string, getOwner: () => string | null,
  pendingReleaseNumber?: (key: string, id: FactoryAppId, versionId: string) => number | undefined
) {
  const directory = join(userData, 'navigation-shortcuts')
  const scope = () => {
    const owner = getOwner()
    return owner === null ? null : createHash('sha256').update(owner).digest('hex')
  }
  const catalogDirectory = join(userData, 'app-factory-catalog')
  const catalogFile = (key: string) => join(catalogDirectory, key + '.json')
  const fileFor = (key: string) => join(directory, key + '.json')
  type State = { apps: Map<FactoryAppId, FactoryAppListing>; shortcuts: NavigationShortcuts; combined: boolean }
  function readState(key: string): State {
    let catalog: unknown
    try { catalog = JSON.parse(readFileSync(catalogFile(key), 'utf8')) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    const stored = catalog as { version?: number; apps?: unknown; shortcuts?: Partial<NavigationShortcuts> } | undefined
    if ((stored?.version === 2 || stored?.version === 3) && Array.isArray(stored.apps) &&
        Array.isArray(stored.shortcuts?.top) && Array.isArray(stored.shortcuts?.side)) {
      return { apps: catalogEntries(stored.apps), shortcuts: readShortcuts(stored.shortcuts), combined: true }
    }
    if (catalog !== undefined && !Array.isArray(catalog)) throw Error('应用目录格式无效')
    let legacy: unknown
    try {
      const file = fileFor(key)
      if (statSync(file).size <= 1024) legacy = JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    return { apps: catalogEntries(catalog ?? []), shortcuts: readShortcuts(legacy), combined: false }
  }
  // A single rename commits catalog membership and both regions' pins together.
  // Arrays and v2 contained only listed records. V3 also retains the metadata of unlisted releases.
  function visibleShortcuts({ apps, shortcuts }: State) {
    return filterFactoryShortcuts(shortcuts, id => id === troyAppId || id === digitalEfundAppId || apps.get(id)?.listed === true)
  }
  function storedShortcuts(state: State) {
    return { ...visibleShortcuts(state), sidebarLayout }
  }
  function saveState(key: string, state: State) {
    return writePreferenceFile(catalogDirectory, catalogFile(key), {
      version: 3, apps: [...state.apps.values()], shortcuts: storedShortcuts(state)
    })
  }
  function storeListing(key: string, state: State, app: FactoryAppListing) {
    // A legacy shortcut to a missing entry must stay removed when that release is re-listed.
    state.shortcuts = visibleShortcuts(state)
    state.apps.set(app.id, app)
    return saveState(key, state)
  }
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-read', getWindow, (_event, value: unknown) => {
    const key = scope()
    if (!key || (value as {key?: unknown} | null)?.key !== key) return null
    try { return [...readState(key).apps.values()] } catch { return null }
  }, null)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-write', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; app?: unknown } | null
    if (!key || input?.key !== key) return false
    const app = parseFactoryAppListing(input.app, catalogIcon)
    if (!app) return false
    try {
      return storeListing(key, readState(key), { ...app, listed: true })
    } catch { return false }
  }, false)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-publish-release', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; app?: Partial<FactoryAppListing>; expected?: unknown } | null
    if (!key || input?.key !== key || typeof input.app?.listed !== 'boolean') return false
    const release = parseFactoryAppListing(input.app, catalogIcon)
    const expected = parseFactoryAppListing(input.expected, catalogIcon)
    if (!release?.releaseId || (input.expected !== null && (!expected || expected.id !== release.id))) return false
    try {
      const state = readState(key)
      const current = state.apps.get(release.id)
      if (current?.releaseId === release.releaseId) return true
      // The snapshot must still exist when the catalog is committed. A project
      // with earlier releases but no listing is an older off-shelf app.
      const number = pendingReleaseNumber?.(key, release.id, release.releaseId)
      if (!number) return 'changed'
      const next = listingForFactoryRelease(current, expected, { ...release, listed: number === 1 })
      return next ? storeListing(key, state, next) : 'changed'
    } catch { return false }
  }, false)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-save-listing', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; app?: Partial<FactoryAppListing>; expected?: unknown } | null
    if (!key || input?.key !== key || typeof input.app?.listed !== 'boolean') return false
    const app = parseFactoryAppListing(input.app, catalogIcon)
    const expected = parseFactoryAppListing(input.expected, catalogIcon)
    if (!app?.releaseId || (input.expected !== null && (!expected || expected.id !== app.id))) return false
    try {
      const state = readState(key)
      const current = state.apps.get(app.id)
      if (!sameFactoryListing(current, expected) || (current?.releaseId && current.releaseId !== app.releaseId)) return 'changed'
      return storeListing(key, state, app)
    } catch { return false }
  }, false)
  for (const action of ['unpublish', 'remove'] as const) {
    registerTrustedMainWindowListener(ipc, 'app-factory:catalog-' + action, getWindow, (_event, value: unknown) => {
      const key = scope()
      const input = value as { key?: unknown; id?: unknown } | null
      if (!key || input?.key !== key || !isFactoryAppId(input.id)) return false
      const id = input.id
      try {
        const state = readState(key)
        const app = state.apps.get(id)
        const changing = action === 'remove' ? !!app : app?.listed
        if (!changing && !state.shortcuts.top.includes(id) && !state.shortcuts.side.includes(id)) return true
        if (action === 'remove') state.apps.delete(id)
        else if (app) state.apps.set(id, { ...app, listed: false })
        return saveState(key, state)
      } catch { return false }
    }, false)
  }
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:get', getWindow, () => {
    const key = scope()
    if (!key) return null
    try {
      return { key, config: visibleShortcuts(readState(key)) }
    } catch { return { key, config: normalizeNavigationShortcuts(null) } }
  }, null)
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:set', getWindow, (_event, value: unknown) => {
    const input = value as { key?: unknown; config?: Partial<NavigationShortcuts> } | null
    const key = scope()
    if (!key || input?.key !== key || !Array.isArray(input.config?.top) || !Array.isArray(input.config?.side)) return false
    try {
      const state = readState(key)
      state.shortcuts = normalizeNavigationShortcuts(input.config)
      if (state.combined || state.apps.size) return saveState(key, state)
      return writePreferenceFile(directory, fileFor(key), storedShortcuts(state))
    } catch { return false }
  }, false)
}
