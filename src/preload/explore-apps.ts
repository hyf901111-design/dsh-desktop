import type { HomeApp } from '../shared/navigation-shortcuts'
import { getFactoryCatalogVersion, getFactoryProfile } from './app-factory/catalog'
import { homeAppLabel, listHomeApps, navigationAppIcon } from './home-apps'
import { createExplorePager } from './explore-pager'

export function createExploreApps(element: HTMLElement, open: (app: HomeApp) => void) {
  const doc = element.ownerDocument
  const pager = createExplorePager(element, 'apps')
  let tiles: HTMLButtonElement[] = [], version = -1, language = '', profile = getFactoryProfile()
  let width = 0, height = 0, capacity = 1, columns = 1, visible = false
  function refresh() {
    if (!visible) return
    const w = element.clientWidth, h = element.clientHeight
    if (!w || !h) return
    const revision = getFactoryCatalogVersion(), locale = doc.documentElement.dataset.odysseyLocale ?? ''
    const focus = doc.activeElement
    const focusedApp = focus instanceof HTMLElement && element.contains(focus) ? focus.dataset.exploreApp : undefined
    if (version !== revision || language !== locale) {
      version = revision; language = locale
      const old = new Map(tiles.map(tile => [tile.dataset.exploreApp, tile]))
      const apps: HomeApp[] = [...listHomeApps(), 'manage-apps', 'app-factory']
      tiles = apps.map(app => {
        const tile = old.get(app) ?? doc.createElement('button')
        if (!tile.firstElementChild) {
          tile.type = 'button'; tile.dataset.exploreApp = app
          const icon = doc.createElement('i'), name = doc.createElement('span')
          icon.setAttribute('aria-hidden', 'true'); name.dataset.uiPreserve = ''
          tile.append(icon, name); tile.onclick = () => open(app)
        }
        ;(tile.firstElementChild as HTMLElement).style.maskImage = navigationAppIcon(app)
        tile.title = tile.lastElementChild!.textContent = homeAppLabel(app, locale === 'en')
        return tile
      })
    } else if (width === w && height === h) return
    width = w; height = h
    columns = Math.max(1, Math.floor((w - 12 + 8) / (112 + 8)))
    const rows = Math.max(1, Math.floor((h - 12 + 12) / (100 + 12)))
    capacity = rows * columns
    element.style.setProperty('--apps-columns', String(columns))
    element.style.setProperty('--apps-page-height', h + 'px')
    pager.layout(tiles, capacity, h + 32)
    if (profile !== getFactoryProfile()) { profile = getFactoryProfile(); pager.show(0, false) }
    if (focusedApp) {
      const index = tiles.findIndex(tile => tile.dataset.exploreApp === focusedApp)
      const next = Math.max(0, index)
      pager.show(Math.floor(next / capacity), false); tiles[next]?.focus({preventScroll:true})
    }
  }
  function navigate(event: KeyboardEvent) {
    const from = tiles.indexOf(event.target as HTMLButtonElement)
    if (from < 0 || event.altKey || event.ctrlKey || event.metaKey) return
    const offsets: Record<string, number> = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-columns,ArrowDown:columns,PageUp:-capacity,PageDown:capacity}
    const offset = offsets[event.key]
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? tiles.length - 1 :
      offset === undefined ? undefined : Math.max(0, Math.min(tiles.length - 1, from + offset))
    if (to === undefined) return
    event.preventDefault(); pager.show(Math.floor(to / capacity)); tiles[to]?.focus({preventScroll:true})
  }
  element.addEventListener('keydown', navigate)
  return {
    refresh,
    setVisible(next: boolean) { visible = next; pager.setVisible(next); refresh() },
    dispose() { pager.dispose(); element.removeEventListener('keydown', navigate) }
  }
}
