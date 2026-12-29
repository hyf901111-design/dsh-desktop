import type { HomeApp } from '../shared/navigation-shortcuts'
import { getFactoryCatalogVersion, getFactoryProfile } from './app-factory/catalog'
import { homeAppLabel, iconMask, listHomeApps, navigationAppIconSource } from './home-apps'
import { createExplorePager } from './explore-pager'
import { createGameFolder, groupGameApps } from './game-folder'

// SVG viewBoxes include different amounts of transparent padding, including
// artwork published by the user. Measure the alpha once, then keep the mask vector.
async function measureIcon(doc: Document, source: string) {
  const image = doc.createElement('img')
  image.src = source
  await image.decode()
  const side = 256
  const canvas = doc.createElement('canvas')
  canvas.width = canvas.height = side
  const ctx = canvas.getContext('2d')
  if (!ctx || !image.naturalWidth || !image.naturalHeight) return
  const fit = side / Math.max(image.naturalWidth, image.naturalHeight)
  const w = image.naturalWidth * fit, h = image.naturalHeight * fit
  ctx.drawImage(image, (side - w) / 2, (side - h) / 2, w, h)
  const pixels = ctx.getImageData(0, 0, side, side).data
  let left = side, right = -1, top = side, bottom = -1
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      if (pixels[4 * (y * side + x) + 3]! < 16) continue
      left = Math.min(left, x); right = Math.max(right, x)
      top = Math.min(top, y); bottom = Math.max(bottom, y)
    }
  }
  if (right < left) return
  const scale = 28 / Math.max(right - left + 1, bottom - top + 1)
  const dx = (side - left - right - 1) * scale / 2
  const dy = (side - top - bottom - 1) * scale / 2
  return {size: `${w * scale}px ${h * scale}px`, position: `calc(50% + ${dx}px) calc(50% + ${dy}px)`}
}

export function createExploreApps(element: HTMLElement, open: (app: HomeApp) => void) {
  const doc = element.ownerDocument
  const pager = createExplorePager(element, 'apps')
  const folder = createGameFolder(doc, open, 'explore')
  const metrics = new Map<string, ReturnType<typeof measureIcon>>()
  let tiles: HTMLButtonElement[] = [], version = -1, language = '', profile = getFactoryProfile()
  let width = 0, height = 0, capacity = 1, columns = 1, visible = false
  function refresh() {
    if (!visible) return
    const w = element.clientWidth, h = element.clientHeight
    if (!w || !h) return
    const revision = getFactoryCatalogVersion(), locale = doc.documentElement.dataset.odysseyLocale ?? ''
    const focus = doc.activeElement
    // Keep the launcher's page in view on resize while focus is in the modal.
    const focusedApp = folder.active ? 'games' : focus instanceof HTMLElement && element.contains(focus) ? focus.dataset.exploreApp : undefined
    if (version !== revision || language !== locale) {
      version = revision; language = locale
      const old = new Map(tiles.map(tile => [tile.dataset.exploreApp, tile]))
      const { items, games } = groupGameApps([...listHomeApps(), 'manage-apps', 'app-factory'])
      if (profile !== getFactoryProfile()) folder.close()
      folder.update(games, locale === 'en')
      const sources = new Set<string>()
      tiles = items.map(app => {
        if (app === 'games') return folder.button
        const tile = old.get(app) ?? doc.createElement('button')
        if (!tile.firstElementChild) {
          tile.type = 'button'; tile.dataset.exploreApp = app
          const icon = doc.createElement('i'), name = doc.createElement('span')
          icon.setAttribute('aria-hidden', 'true'); name.dataset.uiPreserve = ''
          tile.append(icon, name); tile.onclick = () => open(app)
        }
        const icon = tile.firstElementChild as HTMLElement
        const source = navigationAppIconSource(app)
        sources.add(source)
        const mask = iconMask(source)
        if (icon.style.maskImage !== mask) {
          icon.style.maskImage = mask
          icon.style.removeProperty('mask-size')
          icon.style.removeProperty('mask-position')
          const currentMask = icon.style.maskImage
          const result = metrics.get(source) ?? measureIcon(doc, source).catch(() => undefined)
          metrics.set(source, result)
          void result.then(bounds => {
            if (bounds && icon.style.maskImage === currentMask) {
              icon.style.maskSize = bounds.size
              icon.style.maskPosition = bounds.position
            }
          })
        }
        tile.title = tile.lastElementChild!.textContent = homeAppLabel(app, locale === 'en')
        return tile
      })
      for (const key of metrics.keys()) if (!sources.has(key)) metrics.delete(key)
    } else if (width === w && height === h) return
    width = w; height = h
    columns = Math.max(1, Math.floor((w - 12 + 8) / (112 + 8)))
    const rows = Math.max(1, Math.floor((h - 12 + 12) / (100 + 12)))
    capacity = rows * columns
    element.style.setProperty('--apps-columns', String(columns))
    element.style.setProperty('--apps-page-height', h + 'px')
    pager.layout(tiles, capacity, h + 32)
    if (profile !== getFactoryProfile()) { profile = getFactoryProfile(); pager.show(0, false) }
    else if (focusedApp) {
      const index = tiles.findIndex(tile => tile.dataset.exploreApp === focusedApp)
      const next = Math.max(0, index)
      pager.show(Math.floor(next / capacity), false)
      if (!folder.active) tiles[next]?.focus({preventScroll:true})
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
    setVisible(next: boolean) {
      if (!next) folder.close()
      visible = next; pager.setVisible(next); refresh()
    },
    dispose() { folder.dispose(); pager.dispose(); element.removeEventListener('keydown', navigate) }
  }
}
