import { isFactoryAppId, type FactoryAppId } from '../../shared/navigation-shortcuts'

export type FactoryApp = { id: FactoryAppId; name: string; icon: string; description: string; releaseId?: string }
export const factoryPlusIcon = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><path d="M14 5v18M5 14h18" stroke="black" stroke-width="2" stroke-linecap="round"/></svg>'
)
export const factoryCatalogChanged = 'odyssey:factory-catalog-changed'
type CatalogWindow = Window & typeof globalThis
let profile: string | null = null
type FactoryCatalogStorage = { read(key: string): unknown; write(key: string, app: FactoryApp): boolean; unpublish(key: string, id: FactoryAppId): boolean }
let nativeStorage: FactoryCatalogStorage | undefined
let revision = 0
let owner: CatalogWindow | undefined
let apps = new Map<FactoryAppId, FactoryApp>()

// Catalog icons are static SVG geometry. Return a canonical URI so no untrusted
// URL or HTML reaches the navigation masks.
const elements = new Set(['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polygon', 'polyline', 'title', 'desc'])
const attributes = new Set(('xmlns viewBox width height d x y x1 x2 y1 y2 cx cy r rx ry points fill fill-rule clip-rule ' +
  'stroke stroke-width stroke-linejoin stroke-linecap stroke-miterlimit stroke-dasharray stroke-dashoffset opacity fill-opacity stroke-opacity transform').split(' '))

export function normalizeFactoryIcon(uri: unknown, win: CatalogWindow = window) {
  if (typeof uri !== 'string' || uri.length > 32_768) return
  const match = /^data:image\/svg\+xml(?:;charset=utf-8|;utf8)?(;base64)?,(.+)$/is.exec(uri)
  if (!match) return
  try {
    const xml = match[1] ? new TextDecoder().decode(Uint8Array.from(win.atob(match[2]!), c => c.charCodeAt(0))) : decodeURIComponent(match[2]!)
    if (/<!|<\?/.test(xml)) return
    const svg = new win.DOMParser().parseFromString(xml, 'image/svg+xml').documentElement
    if (svg.localName !== 'svg' || svg.namespaceURI !== 'http://www.w3.org/2000/svg') return
    for (const element of [svg, ...svg.querySelectorAll('*')]) {
      if (element.namespaceURI !== svg.namespaceURI || !elements.has(element.localName)) return
      for (const attr of element.attributes) {
        if (!attributes.has(attr.name) || /url\s*\(|[\\;<>]/i.test(attr.value)) return
        if (['fill','stroke'].includes(attr.name) && !/^(?:#[\da-f]{3,8}|[a-z]+|(?:rgb|rgba|hsl|hsla)\([\d.,%\s+-]+\))$/i.test(attr.value)) return
      }
    }
    const normalized = 'data:image/svg+xml,' + encodeURIComponent(xml)
    return normalized.length <= 32_768 ? normalized : undefined
  } catch { return }
}

function parseApp(input: unknown, win: CatalogWindow): FactoryApp | undefined {
  const item = input as Partial<FactoryApp> | null
  if (!item || !isFactoryAppId(item.id) || typeof item.name !== 'string' || !item.name.trim() ||
      item.name.length > 128 || typeof item.description !== 'string' || item.description.length > 4096) return
  const icon = normalizeFactoryIcon(item.icon, win)
  const releaseId = item.releaseId
  if (icon) return { id: item.id, name: item.name.trim(), icon, description: item.description,
    ...(typeof releaseId === 'string' && isFactoryAppId('factory-app-' + releaseId) ? { releaseId } : {}) }
}

const storageKey = (key: string) => 'odyssey.app-factory.catalog.v1.' + key

function readCatalog() {
  const next = new Map<FactoryAppId, FactoryApp>()
  if (owner && profile) {
    try {
      const values = nativeStorage ? nativeStorage.read(profile) : JSON.parse(owner.localStorage.getItem(storageKey(profile)) ?? '[]')
      if (Array.isArray(values)) for (const value of values) {
        const app = parseApp(value, owner)
        if (app) next.set(app.id, app)
      }
    } catch {}
  }
  apps = next
}

function notify(unpublishedId?: FactoryAppId) {
  revision++
  if (owner) owner.dispatchEvent(new owner.CustomEvent(factoryCatalogChanged, {detail: {unpublishedId, pinsSaved: !!nativeStorage}}))
}
function onStorage(event: StorageEvent) {
  if (!nativeStorage && profile && (!event.key || event.key === storageKey(profile))) { readCatalog(); notify() }
}

export function setFactoryCatalogStorage(storage: FactoryCatalogStorage | undefined) {
  nativeStorage = storage
  if (owner) { readCatalog(); notify() }
}

export function setFactoryProfile(key: string | null, win: CatalogWindow = window) {
  if (profile === key && owner === win) return
  owner?.removeEventListener('storage', onStorage)
  profile = key
  owner = win
  win.addEventListener('storage', onStorage)
  readCatalog()
  notify()
}

export function getFactoryCatalogVersion() { return revision }
export function getFactoryProfile() { return profile }
export function listFactoryApps(): FactoryApp[] { return Array.from(apps.values()) }
export function getFactoryApp(id: FactoryAppId) { return apps.get(id) }

export function writeFactoryApp(input: { id: string; name: string; icon: string; description: string; releaseId?: string }): void {
  if (!owner || !profile) throw new Error('当前账户尚未就绪')
  const app = parseApp(input, owner)
  if (!app) throw new Error('应用名称、图标或发布信息无效')
  const next = new Map(apps).set(app.id, app)
  if (nativeStorage) {
    if (!nativeStorage.write(profile, app)) throw new Error('应用目录保存失败，请重试。')
  } else owner.localStorage.setItem(storageKey(profile), JSON.stringify(Array.from(next.values())))
  apps = next
  notify()
}

export function unpublishFactoryApp(id: string, expectedProfile: string | null = profile): void {
  if (!owner || !profile || expectedProfile !== profile) throw new Error('当前账户已切换，请重新打开应用管理。')
  if (!isFactoryAppId(id)) throw new Error('应用 ID 无效。')
  const next = new Map(apps)
  next.delete(id)
  if (nativeStorage) {
    if (!nativeStorage.unpublish(profile, id)) throw new Error('撤回发布失败，请重试。')
  } else owner.localStorage.setItem(storageKey(profile), JSON.stringify([...next.values()]))
  apps = next
  notify(id)
}
