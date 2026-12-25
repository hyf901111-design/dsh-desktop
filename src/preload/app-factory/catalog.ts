import { digitalEfundAppId, troyAppId } from '../../shared/builtin-workspace-apps'
import officeIcon from '../../../packages/digital-efund/assets/office.svg?inline'
import troyIcon from '../../../packages/odyssey-troy/art/horse.svg?inline'
import { isFactoryAppId, type FactoryAppId } from '../../shared/navigation-shortcuts'
import { listingForFactoryRelease, parseFactoryAppListing, sameFactoryListing, type FactoryApp, type FactoryAppListing,
  type FactoryListingSaveResult } from '../../shared/app-factory-catalog'
import { displayFactoryIcon } from './display-icon'

export type { FactoryApp, FactoryAppListing } from '../../shared/app-factory-catalog'
type FactoryAppInput = Omit<FactoryApp, 'id'> & { id: string }
export const factoryPlusIcon = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><path d="M14 5.25v17.5M5.25 14h17.5" stroke="black" stroke-width="2.5" stroke-linecap="round"/></svg>'
)
export const factoryManagementIcon = 'data:image/svg+xml,' + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 28 28"><rect x="4" y="4" width="8.5" height="8.5" rx="2.2"/><rect x="4" y="15.5" width="8.5" height="8.5" rx="2.2"/><rect x="15.5" y="15.5" width="8.5" height="8.5" rx="2.2"/><rect x="16" y="4.5" width="7.5" height="7.5" rx="1.8" transform="rotate(45 19.75 8.25)"/></svg>'
)
export const factoryCatalogChanged = 'odyssey:factory-catalog-changed'
type CatalogWindow = Window & typeof globalThis
let profile: string | null = null
type FactoryCatalogStorage = {
  read(key: string): unknown
  write(key: string, app: FactoryApp): boolean
  publishRelease(key: string, app: FactoryAppListing, expected: FactoryAppListing | null): FactoryListingSaveResult
  saveListing(key: string, app: FactoryAppListing, expected: FactoryAppListing | null): FactoryListingSaveResult
  unpublish(key: string, id: FactoryAppId): boolean
  remove(key: string, id: FactoryAppId): boolean
}
let nativeStorage: FactoryCatalogStorage | undefined
let revision = 0
let owner: CatalogWindow | undefined
type Listings = Map<FactoryAppId, FactoryAppListing>
let listings: Listings = new Map()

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

const storageKey = (key: string) => 'odyssey.app-factory.catalog.v1.' + key

function readListings(win: CatalogWindow, key: string): Listings {
  const values = nativeStorage ? nativeStorage.read(key) : JSON.parse(win.localStorage.getItem(storageKey(key)) ?? '[]')
  if (!Array.isArray(values)) throw Error('应用目录读取失败，请重试。')
  const next: Listings = new Map()
  for (const value of values) {
    const app = parseFactoryAppListing(value, icon => normalizeFactoryIcon(icon, win))
    if (app) next.set(app.id, app)
  }
  return next
}

function readCatalog() {
  try { listings = owner && profile ? readListings(owner, profile) : new Map() }
  catch { listings = new Map() }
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

function manifest({ listed: _listed, ...app }: FactoryAppListing): FactoryApp {
  return { ...app, icon: displayFactoryIcon(app.icon) }
}

export function listFactoryApps(): FactoryApp[] { return [...listings.values()].filter(app => app.listed).map(manifest) }

// Built-ins are available even with an empty catalog. Keep them out of the
// personal publication list and never persist them as editable drafts.
const troy: FactoryApp = {
  id: troyAppId, name: '保卫特洛伊', icon: troyIcon,
  description: '伊利亚特篇。第一章在奥德修斯阵营指挥三名同伴夜袭特洛伊。第二章率领特洛伊城邦守军，拦住从斯开亚门攻向王宫的希腊军。'
}

const office: FactoryApp = {
  id: digitalEfundAppId, name: '数字易方达', icon: officeIcon,
  description: '走进三维办公区，与易方达主智能体对话、开会和协作。'
}

export function listWorkspaceApps(): FactoryApp[] {
  return [troy, office, ...listFactoryApps().filter(app => app.id !== troy.id && app.id !== office.id)]
}

export function getFactoryIconAssignments(currentId?: string) {
  const otherIcons = new Set<string>()
  let ownIcon: string | undefined
  for (const app of listings.values()) {
    if (app.id === currentId) ownIcon = app.icon
    else otherIcons.add(displayFactoryIcon(app.icon))
  }
  return { ownIcon, otherIcons }
}

export function getFactoryApp(id: FactoryAppId): FactoryApp | undefined {
  if (id === troy.id) return troy
  if (id === office.id) return office
  const app = listings.get(id)
  return app?.listed ? manifest(app) : undefined
}

export function getFactoryAppListing(id: FactoryAppId): FactoryAppListing | undefined {
  const app = listings.get(id)
  return app && { ...app }
}

function catalogOwner(expected: string | null) {
  if (!owner || !profile || expected !== profile) throw new Error('当前账户已切换，请重新打开应用管理。')
  return { win: owner, key: profile }
}

export function readFactoryReleaseListing(id: string, expectedProfile: string) {
  const {key, win} = catalogOwner(expectedProfile)
  if (!isFactoryAppId(id)) throw Error('应用 ID 无效。')
  const fresh = readListings(win, key)
  const changed = fresh.size !== listings.size || [...fresh].some(([key, app]) => !sameFactoryListing(listings.get(key), app))
  listings = fresh
  if (changed) notify()
  return getFactoryAppListing(id)
}

function checkSave(result: FactoryListingSaveResult, conflictMessage?: string) {
  if (result === 'changed') {
    readCatalog()
    notify()
    throw Error(conflictMessage ?? '应用资料或上架状态已更新，请重新打开应用管理。')
  }
  if (result !== true) throw Error('应用目录保存失败，请重试。')
}

function saveCatalog(win: CatalogWindow, key: string, saveNative: (storage: FactoryCatalogStorage) => FactoryListingSaveResult,
  update: (entries: Listings) => FactoryListingSaveResult, unpublishedId?: FactoryAppId, conflictMessage?: string) {
  if (nativeStorage) {
    checkSave(saveNative(nativeStorage), conflictMessage)
    readCatalog()
  } else {
    const next = readListings(win, key)
    checkSave(update(next), conflictMessage)
    win.localStorage.setItem(storageKey(key), JSON.stringify([...next.values()]))
    listings = next
  }
  notify(unpublishedId)
}

export function writeFactoryApp(input: FactoryAppInput): void {
  const key = profile, win = owner
  if (!win || !key) throw new Error('当前账户尚未就绪')
  const app = parseFactoryAppListing({ ...input, listed: true }, icon => normalizeFactoryIcon(icon, win))
  if (!app) throw new Error('应用名称、图标或发布信息无效')
  saveCatalog(win, key, storage => storage.write(key, app), entries => { entries.set(app.id, app); return true })
}

export function publishFactoryRelease(input: FactoryAppInput, listed: boolean, expected: FactoryAppListing | undefined, expectedProfile: string) {
  const { key, win } = catalogOwner(expectedProfile)
  const release = parseFactoryAppListing({ ...input, listed }, icon => normalizeFactoryIcon(icon, win))
  if (!release?.releaseId || (expected && expected.id !== release.id)) throw Error('应用资料或发布版本无效。')
  saveCatalog(win, key, storage => storage.publishRelease(key, release, expected ?? null), entries => {
    const next = listingForFactoryRelease(entries.get(release.id), expected, release)
    if (!next) return 'changed'
    entries.set(release.id, next)
    return true
  }, undefined, '应用资料、上架状态或版本已更新，请重新打开发布窗口。')
}

export function saveFactoryAppListing(input: FactoryAppInput, listed: boolean, expected: FactoryAppListing | undefined, expectedProfile: string): void {
  const { key, win } = catalogOwner(expectedProfile)
  if (typeof listed !== 'boolean') throw Error('应用上架状态无效。')
  const app = parseFactoryAppListing({ ...input, rightPanel:input.rightPanel ?? expected?.rightPanel, listed }, icon => normalizeFactoryIcon(icon, win))
  if (!app?.releaseId) throw Error('应用名称、图标或发布版本无效。')
  if (expected && (expected.id !== app.id || (expected.releaseId && expected.releaseId !== app.releaseId))) {
    throw Error('发布版本已更新，请重新打开应用管理。')
  }
  saveCatalog(win, key, storage => storage.saveListing(key, app, expected ?? null), entries => {
    if (!sameFactoryListing(entries.get(app.id), expected)) return 'changed'
    entries.set(app.id, app)
    return true
  }, expected?.listed && !listed ? app.id : undefined)
}

function removeFromShelf(id: string, expectedProfile: string | null, forget: boolean) {
  const { key, win } = catalogOwner(expectedProfile)
  if (!isFactoryAppId(id)) throw new Error('应用 ID 无效。')
  saveCatalog(win, key, storage => forget ? storage.remove(key, id) : storage.unpublish(key, id), entries => {
    const app = entries.get(id)
    if (forget) entries.delete(id)
    else if (app) entries.set(id, { ...app, listed: false })
    return true
  }, id)
}

export function unpublishFactoryApp(id: string, expectedProfile: string | null = profile): void {
  removeFromShelf(id, expectedProfile, false)
}

export function removeFactoryAppListing(id: string, expectedProfile: string): void {
  removeFromShelf(id, expectedProfile, true)
}
