import {createExplorePager} from './explore-pager'
import { HOME_THEMES, type HomeTheme, type HomeThemeId, type HomeThemeSelection } from '../shared/home-themes'
import type { HomeThemeController, HomeThemePreview } from './home-theme-controls'
import { customWallpaperDialogs } from './custom-wallpaper-dialogs'
import { asciiLightPalette } from './custom-wallpaper-renderer'
import { isCustomWallpaperId, type CustomWallpaper } from '../shared/custom-home-wallpaper'
import plusIcon from './image-factory/assets/plus.svg?inline'
import trashIcon from './image-factory/assets/trash.svg?inline'
import sun from './home-operations-icons/sun.svg?inline'
import moon from './home-operations-icons/moon.svg?inline'
import randomIcon from './home-operations-icons/wallpaper-random.svg?inline'
import randomDisc from './home-operations-icons/wallpaper-random-disc.svg?inline'

type GalleryId = HomeThemeSelection | 'add-custom'

const LABELS: Record<HomeTheme, readonly [string, string]> = {
  default: ['静谧起航', 'Quiet Departure'], berber: ['星海航迹', 'Star Trails'],
  vghodki: ['碧海潮汐', 'Ocean Tides'], jarrick: ['星门微光', 'Stargate Glow'],
  lowfreez: ['银河帆影', 'Galactic Sails'], accelbia: ['翡翠秘境', 'Emerald Haven'],
  boz: ['深空讯号', 'Deep Space Signal'], shashidhar: ['星云风暴', 'Nebula Storm'],
  haseeb: ['极光之境', 'Aurora Realm'], kirian: ['远星尘光', 'Distant Stardust'],
  splines: ['虹光跃迁', 'Prismatic Drift'], antiquue: ['日曜航线', 'Solar Passage'],
  'crt-warp': ['时空回声', 'Temporal Echo'], dither: ['墨海流岚', 'Inksea Mist'],
  'koi-pond': ['锦鲤浮光', 'Koi Shimmer'], 'contour-tide': ['粒子潮汐', 'Contour Tide'],
  galaxy: ['星河漫游', 'Galaxy'], 'letter-glitch': ['字符扰动', 'Letter Glitch'],
  plasma: ['等离子流光', 'Plasma'],
  'ghost-fibers': ['幽丝浮光', 'Ghost Fibers']
}

// Exact 18px vectors from the approved Figma appearance control.
export const homeAppearanceIcon = (dark: boolean) => dark ? sun : moon

export type HomeThemeGallery = {
  element: HTMLElement
  setVisible(visible: boolean): void
  refresh(): void
  layout(width: number, availableHeight: number, fontRevision?: number): number
  dispose(): void
}

/** Preferences remain native; only the currently hovered card owns a live view. */
export function createHomeThemeGallery(doc: Document, controller: HomeThemeController, options: { fitHeight?: boolean; livePreview?: boolean; paged?: boolean } = {}): HomeThemeGallery {
  const win = doc.defaultView!, reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  const element = doc.createElement('div')
  element.className = 'odyssey-theme-gallery'
  element.dataset.odysseyThemeGallery = ''
  const library = options.paged ? controller.customWallpapers : undefined
  const editor = library && customWallpaperDialogs(doc, library)
  let ids: readonly GalleryId[] = options.paged ? ['random', ...(editor ? ['add-custom' as const] : []), ...HOME_THEMES] : HOME_THEMES
  const cards = new Map<GalleryId, HTMLButtonElement>()
  const custom = new Map<string, { item: CustomWallpaper; cell: HTMLElement; remove: HTMLButtonElement }>()
  const cells = () => ids.map(id => custom.get(id)?.cell ?? cards.get(id)!)
  let capacity = 15, pageStep = 0
  const pager = options.paged ? createExplorePager(element, 'wallpaper', () => { pointer = keyboard = null; stopPreview() }) : undefined
  if (pager) element.dataset.paged = ''
  let visible = false, columns = 5, layoutSignature = '', layoutHeight = 0
  let disposed = false, pointer: GalleryId | null = null, keyboard: GalleryId | null = null
  let pending = 0, frame = 0, active: { id: HomeThemeId; view: HomeThemePreview; seconds: number; previous: number } | null = null
  const freezes = new Map<HTMLCanvasElement, number>()
  const dark = () => doc.body.hasAttribute('data-ds-dark-theme')
  const stopPreview = (fade = false) => {
    win.clearTimeout(pending); pending = 0
    win.cancelAnimationFrame(frame); frame = 0
    if (!active) return
    const previous = active; active = null
    if (fade && !reduced.matches) {
      // Retain only a short CPU freeze while releasing the GL context at once.
      const freeze = doc.createElement('canvas'), canvas = previous.view.canvas
      freeze.width = canvas.width; freeze.height = canvas.height
      const ctx = freeze.getContext('2d')
      try {
        if (ctx && previous.view.render(previous.seconds, dark())) {
          ctx.drawImage(canvas, 0, 0); freeze.dataset.homeThemePreviewFreeze = ''
          freeze.style.setProperty('--odyssey-wallpaper-freeze-opacity', win.getComputedStyle(canvas).opacity)
          canvas.before(freeze)
          freezes.set(freeze, win.setTimeout(() => { freeze.remove(); freezes.delete(freeze) }, 220))
        }
      } catch { /* Static thumbnail stays visible if copying a lost context fails. */ }
    }
    previous.view.dispose(); previous.view.canvas.remove()
    const card = cards.get(previous.id)
    if (card) delete card.dataset.previewPlaying
  }
  const sizePreview = () => {
    if (!active) return
    const bounds = cards.get(active.id)!.querySelector('.odyssey-wallpaper-preview')!.getBoundingClientRect()
    active.view.resize(Math.max(1, bounds.width), Math.max(1, bounds.height))
  }
  const tick = (now: number) => {
    frame = 0
    if (!active || disposed || !visible || doc.hidden || reduced.matches) { stopPreview(); return }
    if (!active.previous || now - active.previous >= 1000 / 24) {
      if (active.previous) active.seconds += Math.min(.1, (now - active.previous) / 1000)
      active.previous = now
      if (!active.view.render(active.seconds, dark())) { stopPreview(); return }
    }
    frame = win.requestAnimationFrame(tick)
  }
  const reconcilePreview = () => {
    const id = pointer ?? keyboard
    if (active?.id === id && visible && !doc.hidden && !reduced.matches) return
    stopPreview(visible && !doc.hidden)
    if (!id || id === 'random' || id === 'add-custom' || disposed || !visible || doc.hidden || reduced.matches || !options.livePreview || !controller.createPreview) return
    // Avoid shader work while the pointer is merely crossing the grid.
    pending = win.setTimeout(() => {
      pending = 0
      if (disposed || !visible || doc.hidden || reduced.matches || (pointer ?? keyboard) !== id) return
      const view = controller.createPreview!(id)
      if (!view) return
      active = { id, view, seconds: 0, previous: 0 }
      view.canvas.dataset.homeThemePreview = id
      view.canvas.setAttribute('aria-hidden', 'true')
      cards.get(id)!.querySelector('.odyssey-wallpaper-preview')!.append(view.canvas)
      sizePreview()
      if (!view.render(0, dark())) { stopPreview(); return }
      cards.get(id)!.dataset.previewPlaying = ''
      frame = win.requestAnimationFrame(tick)
    }, 90)
  }
  const english = () => doc.documentElement.dataset.odysseyLocale === 'en'
  const labels = () => {
    for (const [id, card] of cards) {
      const item = custom.get(id)
      const name = id === 'random' ? (english() ? 'Random wallpaper' : '随机壁纸')
        : id === 'add-custom' ? (english() ? 'Add custom wallpaper' : '添加自定义壁纸')
        : item?.item.name ?? LABELS[id as HomeTheme][english() ? 1 : 0]
      card.querySelector('.odyssey-wallpaper-name')!.textContent = name
      card.setAttribute('aria-label', name)
      if (id !== 'add-custom') card.setAttribute('aria-pressed', String(controller.getSelected() === id))
      if (item) {
        card.title = name
        const label = english() ? 'Delete ' + name : '删除' + name
        item.remove.setAttribute('aria-label', label)
        item.remove.title = label
      }
    }
    pager?.labels()
  }
  const refreshCustomCards = () => {
    if (!library || !editor) return
    const items = library.list()
    const next = new Set(items.map(item => item.id))
    const existingOrder = ids.filter(isCustomWallpaperId)
    if (items.length === existingOrder.length && items.every((item, index) => existingOrder[index] === item.id)) return
    for (const [id, state] of custom) {
      if (next.has(state.item.id)) continue
      if (active?.id === id) stopPreview()
      if (pointer === id) pointer = null
      if (keyboard === id) keyboard = null
      state.cell.remove()
      custom.delete(id)
      cards.delete(state.item.id)
    }
    for (const item of items) {
      if (custom.has(item.id)) continue
      const cell = doc.createElement('div'), remove = doc.createElement('button')
      cell.className = 'odyssey-custom-wallpaper-card'
      const card = makeCard(item.id)
      if (item.effect === 'ascii') {
        const thumbnail = card.querySelector('img')!
        thumbnail.dataset.odysseyAsciiThumbnail = ''
        thumbnail.style.setProperty('--odyssey-ascii-light-filter', asciiLightPalette)
      }
      const icon = doc.createElement('img')
      icon.src = trashIcon; icon.alt = ''; icon.draggable = false
      remove.type = 'button'; remove.className = 'odyssey-custom-wallpaper-delete'; remove.tabIndex = visible ? 0 : -1
      remove.append(icon)
      remove.onclick = () => {
        pointer = keyboard = null
        stopPreview()
        const index = ids.indexOf(item.id)
        editor.confirmRemove(item, () => {
          const next = Math.max(0, Math.min(index, ids.length - 1))
          pager?.show(Math.floor(next / capacity), false)
          cards.get(ids[next]!)?.focus()
        })
      }
      cell.append(card, remove)
      custom.set(item.id, { item, cell, remove })
    }
    ids = ['random', 'add-custom', ...items.map(item => item.id), ...HOME_THEMES]
    layoutSignature = ''
    pager?.layout(cells(), capacity, pageStep)
  }
  const refresh = () => {
    refreshCustomCards()
    labels()
    if (!visible) return
    for (const [id, card] of cards) {
      if (id === 'random') {
        for (const image of card.querySelectorAll<HTMLImageElement>('img[data-mosaic-theme]')) { const thumbnail = controller.getThumbnail(image.dataset.mosaicTheme as HomeTheme); if (thumbnail) image.src = thumbnail; image.hidden = !thumbnail }
        continue
      }
      if (id === 'add-custom') continue
      const image = card.querySelector('img')!
      const thumbnail = controller.getThumbnail(id)
      if (thumbnail && image.getAttribute('src') !== thumbnail) image.src = thumbnail
      image.hidden = !thumbnail
      if (!thumbnail) image.removeAttribute('src')
    }
    if (active && !active.view.render(active.seconds, dark())) stopPreview()
  }
  function makeCard(id: GalleryId) {
    const card = doc.createElement('button')
    card.type = 'button'; card.className = 'odyssey-wallpaper-card'; card.dataset.homeThemeId = id; card.tabIndex = visible ? 0 : -1
    const preview = doc.createElement('span'); preview.className = 'odyssey-wallpaper-preview'
    const image = doc.createElement('img'); image.alt = ''; image.draggable = false; image.hidden = true
    if (id === 'random') {
      const mosaic = doc.createElement('span'); mosaic.className = 'odyssey-wallpaper-mosaic'
      for (const theme of ['berber', 'accelbia', 'antiquue', 'default']) { const tile = doc.createElement('img'); tile.alt = ''; tile.draggable = false; tile.dataset.mosaicTheme = theme; mosaic.append(tile) }
      const disc = doc.createElement('img'), icon = doc.createElement('img'); disc.src = randomDisc; disc.alt = ''; disc.className = 'odyssey-wallpaper-random-disc'; icon.src = randomIcon; icon.alt = ''; icon.className = 'odyssey-wallpaper-random-icon'; preview.append(mosaic, disc, icon)
    } else if (id === 'add-custom') {
      const icon = doc.createElement('img'); icon.src = plusIcon; icon.alt = ''
      preview.append(icon)
    } else preview.append(image)
    const name = doc.createElement('span'); name.className = 'odyssey-wallpaper-name'
    card.append(preview, name)
    card.addEventListener('pointerenter', () => { pointer = id; reconcilePreview() })
    card.addEventListener('pointerleave', () => { if (pointer === id) pointer = null; reconcilePreview() })
    card.addEventListener('focus', () => { if (card.matches(':focus-visible')) { keyboard = id; reconcilePreview() } })
    card.addEventListener('blur', () => { if (keyboard === id) keyboard = null; reconcilePreview() })
    card.addEventListener('click', () => {
      if (!visible) return
      if (id !== 'add-custom') { controller.select(id); return }
      pointer = keyboard = null
      stopPreview()
      editor?.open(item => {
        const index = ids.indexOf(item.id)
        if (index >= 0) pager?.show(Math.floor(index / capacity), false)
        cards.get(item.id)?.focus()
      })
    })
    card.addEventListener('keydown', event => {
      const index = ids.indexOf(id)
      const offset = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns } as Record<string, number>)[event.key]
      const target = event.key === 'Home' ? 0 : event.key === 'End' ? ids.length - 1 : offset === undefined ? null : Math.max(0, Math.min(ids.length - 1, index + offset))
      if (target === null || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault(); if (options.paged) { stopPreview(); pager?.show(Math.floor(target / capacity)) }; cards.get(ids[target]!)?.focus()
    })
    cards.set(id, card)
    return card
  }
  for (const id of ids) {
    const card = makeCard(id)
    if (!options.paged) element.append(card)
  }
  refreshCustomCards()
  pager?.layout(cells(), capacity, 0)
  const unsubscribe = controller.subscribe(refresh)
  const leaveWindow = () => { pointer = keyboard = null; stopPreview(); for (const [freeze, timer] of freezes) { win.clearTimeout(timer); freeze.remove() }; freezes.clear() }
  const visibility = () => { if (doc.hidden) leaveWindow() }
  const scrolled = (event: Event) => {
    if ((!active && !pending) || !(event.target instanceof win.Element) || !event.target.contains(element)) return
    // Native scrolling can follow pointerenter (including scroll-into-view).
    // Keep the card actually under the pointer rather than dropping its intent.
    pointer = [...cards].find(([, card]) => card.matches(':hover'))?.[0] ?? null
    reconcilePreview()
  }
  const reducedChanged = () => { if (reduced.matches) leaveWindow(); else reconcilePreview() }
  doc.addEventListener('visibilitychange', visibility)
  doc.addEventListener('scroll', scrolled, true)
  win.addEventListener('blur', leaveWindow)
  reduced.addEventListener('change', reducedChanged)
  labels()
  return {
    element, refresh,
    setVisible(next) {
      if (visible === next) return
      visible = next
      if (!visible) { leaveWindow(); editor?.close() }
      for (const card of cards.values()) card.tabIndex = visible ? 0 : -1
      for (const { remove } of custom.values()) remove.tabIndex = visible ? 0 : -1
      pager?.setVisible(visible)
      if (visible) refresh()
    },
    layout(width, availableHeight, fontRevision = 0) {
      const signature = `${width}:${availableHeight}:${win.innerWidth < 1040}:${english()}:${fontRevision}:${doc.fonts?.status}`
      if (signature === layoutSignature) return layoutHeight
      const wasHidden = element.hidden, visibility = element.style.visibility
      if (wasHidden) { element.style.visibility = 'hidden'; element.hidden = false }
      try {
        if (options.paged && win.innerWidth < 1040) width = Math.max(1, width - 44)
        element.style.width = `${width}px`
        element.style.setProperty('--odyssey-wallpaper-width', `${width}px`)
        const compact = width < 420
        const compactEnglish = compact && !options.paged && english()
        element.classList.toggle('odyssey-theme-gallery-compact-english', compactEnglish)
        const gap = compactEnglish ? 4 : compact ? 8 : 12
        const nameGap = compact ? 4 : 8
        let previewHeight = 78, rowHeight = 106, totalHeight = 342
        for (let count = width >= 650 ? 5 : 3; count <= (options.paged ? (width >= 650 ? 5 : 3) : 8); count++) {
          columns = count
          element.style.setProperty('--odyssey-wallpaper-columns', String(columns))
          element.style.setProperty('--odyssey-wallpaper-gap', `${gap}px`)
          element.style.setProperty('--odyssey-wallpaper-name-gap', `${nameGap}px`)
          const column = Math.max(1, (width - gap * (columns - 1)) / columns)
          const rows = options.paged ? 3 : Math.ceil(ids.length / columns), gaps = gap * (rows - 1)
          const hiddenLines = english() ? column < 65 ? 3 : column < 115 ? 2 : 1 : column < 48 ? 2 : 1
          const labelHeight = Math.max(20, ...[...cards.values()].map(card => { const label = card.querySelector<HTMLElement>('.odyssey-wallpaper-name')!; return Math.max(label.offsetHeight, label.scrollHeight) || hiddenLines * 18 }))
          previewHeight = column * 78 / 146.4
          // Fit small height differences before adding columns so the cards
          // retain enough room for full wallpaper labels.
          const fittedPreviewHeight = (availableHeight - gaps) / rows - nameGap - labelHeight
          if (options.fitHeight !== false && (options.paged || fittedPreviewHeight >= previewHeight * .75)) {
            previewHeight = Math.max(24, Math.min(previewHeight, fittedPreviewHeight))
          }
          rowHeight = previewHeight + nameGap + labelHeight
          totalHeight = rowHeight * rows + gaps
          if (options.fitHeight === false || totalHeight <= availableHeight) break
        }
        element.style.setProperty('--odyssey-wallpaper-preview-height', `${previewHeight}px`)
        if (!options.paged) element.style.setProperty('--odyssey-wallpaper-preview-width', `${previewHeight * 146.4 / 78}px`)
        element.style.setProperty('--odyssey-wallpaper-row-height', `${rowHeight}px`)
        if (options.paged) { capacity = columns * 3; pageStep = totalHeight + 32; element.style.setProperty('--odyssey-wallpaper-page-height', `${totalHeight}px`); pager?.layout(cells(), capacity, pageStep); labels() }
        sizePreview()
        layoutSignature = signature; layoutHeight = totalHeight
        return totalHeight
      } finally { if (wasHidden) { element.hidden = true; element.style.visibility = visibility } }
    },
    dispose() { editor?.dispose(); pager?.dispose(); disposed = true; visible = false; leaveWindow(); unsubscribe(); doc.removeEventListener('visibilitychange', visibility); doc.removeEventListener('scroll', scrolled, true); win.removeEventListener('blur', leaveWindow); reduced.removeEventListener('change', reducedChanged); element.remove() }
  }
}
