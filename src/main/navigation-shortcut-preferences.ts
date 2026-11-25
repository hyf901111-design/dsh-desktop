import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isFactoryAppId, normalizeNavigationShortcuts, type FactoryAppId, type NavigationShortcuts } from '../shared/navigation-shortcuts'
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
  function readCatalog(key: string): CatalogRecord[] {
    const file = catalogFile(key)
    let raw: string
    try { raw = readFileSync(file, 'utf8') }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return []; throw error }
    const values: unknown = JSON.parse(raw)
    if (!Array.isArray(values)) throw Error('应用目录格式无效')
    return values.map(catalogEntry).filter((row): row is CatalogRecord => !!row)
  }
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-read', getWindow, (_event, value: unknown) => {
    const key = scope()
    if (!key || (value as {key?: unknown} | null)?.key !== key) return null
    try { return readCatalog(key) } catch { return null }
  }, null)
  registerTrustedMainWindowListener(ipc, 'app-factory:catalog-write', getWindow, (_event, value: unknown) => {
    const key = scope()
    const input = value as { key?: unknown; app?: unknown } | null
    if (!key || input?.key !== key) return false
    const app = catalogEntry(input.app)
    if (!app) return false
    try {
      const entries = new Map(readCatalog(key).map(record => [record.id, record]))
      entries.set(app.id, app)
      return writePreferenceFile(catalogDirectory, catalogFile(key), [...entries.values()])
    } catch { return false }
  }, false)
  const fileFor = (key: string) => join(directory, key + '.json')
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:get', getWindow, () => {
    const key = scope()
    if (!key) return null
    let config: NavigationShortcuts | undefined
    try {
      const file = fileFor(key)
      if (statSync(file).size <= 1024) config = normalizeNavigationShortcuts(JSON.parse(readFileSync(file, 'utf8')))
    } catch {}
    return { key, config: config ?? normalizeNavigationShortcuts(null) }
  }, null)
  registerTrustedMainWindowListener(ipc, 'navigation-shortcuts:set', getWindow, (_event, value: unknown) => {
    const input = value as { key?: unknown; config?: Partial<NavigationShortcuts> } | null
    const key = scope()
    if (!key || input?.key !== key || !Array.isArray(input.config?.top) || !Array.isArray(input.config?.side)) return false
    return writePreferenceFile(directory, fileFor(key), normalizeNavigationShortcuts(input.config))
  }, false)
}
