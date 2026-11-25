import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFactoryAppId, filterFactoryShortcuts, normalizeNavigationShortcuts, type FactoryAppId, type NavigationShortcuts } from '../shared/navigation-shortcuts'
import { registerTrustedMainWindowListener, type TrustedWindow, type TrustedWindowEvent } from './ipc-trust'

type PreferenceIpc = {
  on(channel: string, listener: (event: TrustedWindowEvent & { returnValue: unknown }, value?: unknown) => void): unknown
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

type CatalogRecord = { id: FactoryAppId; name: string; description: string; icon: string; releaseId?: string }
function catalogEntry(value: unknown): CatalogRecord | undefined {
  const app = value as Partial<CatalogRecord> | null
  if (!app || !isFactoryAppId(app.id) || typeof app.name !== 'string' || !app.name.trim() || app.name.length > 128 ||
      typeof app.description !== 'string' || app.description.length > 4096 || typeof app.icon !== 'string' ||
      !app.icon.startsWith('data:image/svg+xml,') || app.icon.length > 32768) return
  return { id: app.id, name: app.name.trim(), description: app.description, icon: app.icon,
    ...(typeof app.releaseId === 'string' && isFactoryAppId('factory-app-' + app.releaseId) ? {releaseId: app.releaseId} : {}) }
}

export function registerNavigationShortcutPreferences(
  ipc: PreferenceIpc, getWindow: () => TrustedWindow | undefined, userData: string, getOwner: () => string | null
) {
  const directory = join(userData, 'navigation-shortcuts')
  const scope = () => {
    const owner = getOwner()
    return owner === null ? null : createHash('sha256').update(owner).digest('hex')
  }
  const catalogDirectory = join(userData, 'app-factory-catalog')
  const catalogFile = (key: string) => join(catalogDirectory, key + '.json')
  const fileFor = (key: string) => join(directory, key + '.json')
  type State = { apps: CatalogRecord[]; shortcuts: NavigationShortcuts; combined: boolean }
  function readState(key: string): State {
    let catalog: unknown
    try { catalog = JSON.parse(readFileSync(catalogFile(key), 'utf8')) }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
    const stored = catalog as { version?: number; apps?: unknown; shortcuts?: Partial<NavigationShortcuts> } | undefined
    if (stored?.version === 2 && Array.isArray(stored.apps) && Array.isArray(stored.shortcuts?.top) && Array.isArray(stored.shortcuts?.side)) {
      return { apps: stored.apps.map(catalogEntry).filter((app): app is CatalogRecord => !!app),
        shortcuts: normalizeNavigationShortcuts(stored.shortcuts), combined: true }
    }
    if (catalog !== undefined && !Array.isArray(catalog)) throw Error('应用目录格式无效')
    let legacy: unknown
    try {
      const file = fileFor(key)
      if (statSync(file).size <= 1024) legacy = JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
    return { apps: (catalog ?? []).map(catalogEntry).filter((app): app is CatalogRecord => !!app),
      shortcuts: normalizeNavigationShortcuts(legacy), combined: false }
  }
  // A single rename commits catalog membership and both regions' pins together.
  // Earlier versions kept these in two files. Read those until the first catalog change.
  function saveState(key: string, apps: CatalogRecord[], shortcuts: NavigationShortcuts) {
    const published = new Set(apps.map(app => app.id))
    return writePreferenceFile(catalogDirectory, catalogFile(key), {
      version: 2, apps, shortcuts: filterFactoryShortcuts(shortcuts, id => published.has(id))
    })
  }
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-read', getWindow, (_event, value: unknown) => {
    const key = scope()
    if (!key || (value as {key?: unknown} | null)?.key !== key) return null
    try { return readState(key).apps } catch { return null }
  }, null)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-write', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; app?: unknown } | null
    if (!key || input?.key !== key) return false
    const app = catalogEntry(input.app)
    if (!app) return false
    try {
      const state = readState(key)
      const entries = new Map(state.apps.map(record => [record.id, record]))
      entries.set(app.id, app)
      return saveState(key, [...entries.values()], state.shortcuts)
    } catch { return false }
  }, false)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-unpublish', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; id?: unknown } | null
    if (!key || input?.key !== key || !isFactoryAppId(input.id)) return false
    const id = input.id
    try {
      const {apps, shortcuts} = readState(key)
      if (!apps.some(app => app.id === id) && !shortcuts.top.includes(id) && !shortcuts.side.includes(id)) return true
      return saveState(key, apps.filter(app => app.id !== id), shortcuts)
    } catch { return false }
  }, false)
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:get', getWindow, () => {
    const key = scope()
    if (!key) return null
    try {
      const state = readState(key)
      const published = new Set(state.apps.map(app => app.id))
      return { key, config: filterFactoryShortcuts(state.shortcuts, id => published.has(id)) }
    } catch { return { key, config: normalizeNavigationShortcuts(null) } }
  }, null)
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:set', getWindow, (_event, value: unknown) => {
    const input = value as { key?: unknown; config?: Partial<NavigationShortcuts> } | null
    const key = scope()
    if (!key || input?.key !== key || !Array.isArray(input.config?.top) || !Array.isArray(input.config?.side)) return false
    try {
      const state = readState(key)
      const config = normalizeNavigationShortcuts(input.config)
      if (state.combined || state.apps.length) return saveState(key, state.apps, config)
      return writePreferenceFile(directory, fileFor(key), filterFactoryShortcuts(config, () => false))
    } catch { return false }
  }, false)
}
