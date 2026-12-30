import { createCustomWallpaperSurface } from './custom-wallpaper-renderer'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import { wallpaperLightFilters } from './wallpaper-canvas'
import { isCustomWallpaperId, type CustomWallpaper, type CustomWallpaperStorage } from '../shared/custom-home-wallpaper'
import type {HomeThemeController, HomeThemePreview} from './home-theme-controls'
import { createHomeFlowField } from './home-flow'
import backgroundStyles from './home-theme-background.css?raw'
import { createHomeThemeRenderer, type HomeShaderThemeId, type HomeThemeRenderer } from './home-theme-renderer'
import { isReactBitsTheme } from './home-reactbits-renderer'
import { REACT_BITS_PREVIEWS } from './home-reactbits-previews'
import defaultLight from './home-theme-assets/default-light.png?inline'
import defaultDark from './home-theme-assets/default-dark.png?inline'
import koiLight from './home-theme-assets/koi-pond-light.png?inline'
import koiDark from './home-theme-assets/koi-pond-dark.png?inline'
import contourLight from './home-theme-assets/contour-tide-light.png?inline'
import contourDark from './home-theme-assets/contour-tide-dark.png?inline'
import { HOME_THEMES as THEMES, HOME_THEME_STORAGE_KEY as STORAGE_KEY, isHomeThemeSelection, normalizeHomeTheme, type HomeThemeSelection as Selection, type HomeTheme as Theme, type HomeThemeId, type HomeThemePreferences } from '../shared/home-themes'

const STATIC_THEME_FRAMES: Partial<Record<Theme, { light: string; dark: string }>> = {
  default: { light: defaultLight, dark: defaultDark },
  'koi-pond': { light: koiLight, dark: koiDark },
  'contour-tide': { light: contourLight, dark: contourDark }
}

function staticFrame(theme: Theme, dark: boolean): string | undefined {
  const frames = isReactBitsTheme(theme) ? REACT_BITS_PREVIEWS[theme] : STATIC_THEME_FRAMES[theme]
  return frames?.[dark ? 'dark' : 'light']
}

const PENDING_STORAGE_KEY = `${STORAGE_KEY}.pending-native`
const mounted = new WeakMap<Document, () => void>()
const controllers = new WeakMap<Document, HomeThemeController>()
export function getHomeThemeController(doc: Document = document): HomeThemeController | undefined { return controllers.get(doc) }
type Surface = { canvas: HTMLCanvasElement; compactForTown?: boolean } & Pick<HomeThemeRenderer, 'resize' | 'render' | 'interact' | 'dispose'>

/** The active wallpaper has one renderer shared between the homepage and authentication. */
export function mountHomeThemes(
  doc: Document = document, preferences?: HomeThemePreferences, wallpaperStorage?: CustomWallpaperStorage,
  { home = true }: { home?: boolean } = {}
): () => void {
  const existing = mounted.get(doc)
  if (existing) return existing
  const win = doc.defaultView
  if (!win) return () => {}
  const style = doc.createElement('style')
  style.textContent = backgroundStyles
  doc.head.append(style)
  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)')
  let durable: Selection | null = null, legacy: Selection | null = null
  try { durable = normalizeHomeTheme(preferences?.get()) } catch { /* Preview or unavailable desktop bridge. */ }
  try { legacy = normalizeHomeTheme(win.localStorage.getItem(STORAGE_KEY)) } catch { /* Private storage may be unavailable. */ }
  let pending: { theme: Selection; previous: Selection | null } | undefined
  try {
    const raw = win.localStorage.getItem(PENDING_STORAGE_KEY)
    const value = raw && raw.length <= 256 ? JSON.parse(raw) : null
    if (value && isHomeThemeSelection(value.theme) && (value.previous === null || isHomeThemeSelection(value.previous))) pending = value
  } catch {}
  const savePreference = (theme: Selection) => {
    const previous = durable
    let saved = false
    try { saved = preferences?.set(theme) === true } catch {}
    if (saved) durable = theme
    try {
      win.localStorage.setItem(STORAGE_KEY, theme)
      if (preferences && !saved) win.localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify({ theme, previous }))
      else win.localStorage.removeItem(PENDING_STORAGE_KEY)
    } catch { /* Keep the visible choice when browser storage is unavailable. */ }
  }
  // An explicit failed write is newer than its original durable value, but an
  // old page must not overwrite a choice successfully saved by another page.
  const recoverPending = !!preferences && !!pending && (durable === null || durable === pending.previous)
  let selected: Selection = recoverPending ? pending!.theme : durable ?? legacy ?? 'default'
  if (!wallpaperStorage && isCustomWallpaperId(selected)) selected = 'default'
  if (recoverPending || (durable === null && legacy !== null)) savePreference(selected)
  else if (durable !== null || legacy !== null) try {
    win.localStorage.setItem(STORAGE_KEY, selected)
    win.localStorage.removeItem(PENDING_STORAGE_KEY)
  } catch {}
  const randomTheme = (previous?: HomeThemeId): Theme => { const choices = THEMES.filter(id => id !== previous); return choices[Math.min(choices.length - 1, Math.floor(Math.random() * choices.length))]! }
  let renderedTheme: HomeThemeId = selected === 'random' ? randomTheme() : selected
  const wallpapers = new Map<string, CustomWallpaper>()
  let activeArtwork: { id: HomeThemeId; image: string } | undefined
  let artworkLoad = 0
  let rotationTimer = 0, rotateAt = Date.now() + 300000
  let host: HTMLElement | null = null, background: HTMLElement | null = null
  let surface: Surface | null = null, visible = false, dark = doc.body.hasAttribute('data-ds-dark-theme')
  let disposed = false, frame = 0, previous = 0, elapsed = 0, cleanupTimer = 0
  let focused = doc.hasFocus(), lastFrame = 0, slowFrames = 0, slowUntil = 0
  let still: HTMLImageElement | null = null
  const canAnimate = () => visible && focused && !doc.hidden && !reduced.matches
  const clearPointer = () => surface?.interact?.(null)
  const interact = (event: PointerEvent, ripple = false) => {
    if (!host || !surface?.interact || !canAnimate() || !event.isPrimary) return
    // Receive pointer events on the host without intercepting composer input.
    if (ripple && (event.button !== 0 || (event.target instanceof win.Element && event.target.closest(
      'a, button, input, textarea, select, [contenteditable], [role="button"], [role="menuitem"], .uV2eYG_root, header'
    )))) return
    const bounds = host.getBoundingClientRect()
    if (bounds.width <= 0 || bounds.height <= 0) return
    surface.interact([
      (event.clientX - bounds.left) / bounds.width * 2 - 1,
      1 - (event.clientY - bounds.top) / bounds.height * 2
    ], ripple)
  }
  const movePointer = (event: PointerEvent) => interact(event)
  const pulsePointer = (event: PointerEvent) => interact(event, true)
  const thumbs = new Map<string, string>(), listeners = new Set<() => void>()
  const previews = new Set<HomeThemePreview>()
  const transitions = new Set<Animation>()
  const field = createHomeFlowField({ speed: 1.5, strength: 1.3 })
  const isShown = (element: Element | null): boolean => {
    for (let node = element; node; node = node.parentElement) {
      const style = win.getComputedStyle(node)
      if ((node as HTMLElement).hidden || style.display === 'none' || style.visibility === 'hidden') return false
    }
    return !!element
  }
  const cancelAnimations = (set: Set<Animation>) => { for (const animation of set) animation.cancel(); set.clear() }
  const animate = (element: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions, set: Set<Animation>) => {
    if (reduced.matches || typeof element.animate !== 'function') return
    const animation = element.animate(keyframes, options)
    set.add(animation)
    void animation.finished.then(() => { set.delete(animation) }, () => { set.delete(animation) })
  }
  const stop = () => {
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0; previous = 0; lastFrame = 0; slowFrames = 0; slowUntil = 0
    if (background) background.dataset.renderState = 'paused'
  }
  const fallback = (canvas: HTMLCanvasElement): Surface | null => {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return null
    let pixels: ImageData | null = null
    return { canvas,
      resize(width, height) {
        const ratio = Math.max(.25, Math.min(4, width / Math.max(1, height)))
        canvas.width = Math.round(ratio >= 1 ? 256 : 256 * ratio)
        canvas.height = Math.round(ratio >= 1 ? 256 / ratio : 256)
        pixels = ctx.createImageData(canvas.width, canvas.height)
      },
      render(seconds, mode = dark) { if (pixels) { field.paint(pixels, seconds, mode); ctx.putImageData(pixels, 0, 0) }; return true },
      dispose() { pixels = null }
    }
  }
  const makeSurface = (theme: HomeThemeId, mode = dark, preview = false): Surface | null => {
    if (isCustomWallpaperId(theme)) {
      const wallpaper = wallpapers.get(theme)
      if (!wallpaper) return null
      const source = !preview && activeArtwork?.id === theme ? activeArtwork.image : wallpaper.thumbnail
      const custom = createCustomWallpaperSurface(doc, source, wallpaper.effect, preview ? 960 : 3200,
        wallpaper.asciiLayout)
      if (custom) {
        custom.canvas.setAttribute('aria-hidden', 'true')
        custom.canvas.dataset.homeThemeCanvas = theme
      }
      return custom
    }
    let canvas = doc.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    canvas.dataset.homeThemeCanvas = theme
    if (theme !== 'default') {
      const renderer = createHomeThemeRenderer(canvas, theme, { dark: mode, preview })
      if (renderer) return { canvas, ...renderer }
      if (!preview || theme === 'contour-tide' || theme === 'plasma' || theme === 'ghost-fibers') return null
      // A canvas with a failed GL context cannot be reused as a 2D canvas.
      canvas = doc.createElement('canvas'); canvas.setAttribute('aria-hidden', 'true'); canvas.dataset.homeThemeCanvas = 'default'
    }
    return fallback(canvas)
  }
  const clearTransition = () => {
    if (cleanupTimer) win.clearTimeout(cleanupTimer)
    cleanupTimer = 0; cancelAnimations(transitions)
    background?.querySelectorAll('[data-theme-freeze]').forEach(node => node.remove())
  }
  const updateStill = () => {
    if (!still) return
    const effect = wallpapers.get(renderedTheme)?.effect
    still.toggleAttribute('data-odyssey-custom-thumbnail', !!effect)
    if (effect) still.style.setProperty('--odyssey-wallpaper-light-filter', wallpaperLightFilters[effect])
    const src = (isCustomWallpaperId(renderedTheme)
      ? wallpapers.get(renderedTheme)?.thumbnail
      : staticFrame(renderedTheme, dark) ?? thumbs.get(renderedTheme + ':' + dark)) ?? (dark ? defaultDark : defaultLight)
    if (still.getAttribute('src') !== src) still.src = src
  }
  const showStill = () => {
    if (!background || still) return
    stop(); clearTransition()
    surface?.dispose(); surface?.canvas.remove(); surface = null
    still = doc.createElement('img')
    still.alt = ''
    still.dataset.homeThemeFallback = ''
    updateStill()
    background.append(still)
  }
  const render = () => {
    if (surface?.render(elapsed, dark) === false) showStill()
  }
  // Only the built-in field shaders have stateless, resolution-independent
  // buffers. Resizing a simulation or a custom wallpaper can change its scene.
  const fieldShader = () => background?.dataset.homeThemeFamily === 'open-shaders' &&
    background.dataset.homeThemeId !== 'default'
  const resize = () => {
    if (!surface || !host || (surface.compactForTown && !visible)) return
    surface.compactForTown = false
    const bounds = host.getBoundingClientRect()
    surface.resize(Math.max(1, bounds.width), Math.max(1, bounds.height))
    if (visible && !doc.hidden) render()
  }
  const tick = (now: number) => {
    frame = 0
    if (disposed || !surface || !canAnimate()) return
    // A delayed animation callback means the compositor or renderer missed
    // several refreshes. Leave capacity for input and layout until it recovers.
    slowFrames = lastFrame && now - lastFrame >= 80 ? slowFrames + 1 : 0
    if (slowFrames >= 2) slowUntil = now + 1000
    lastFrame = now
    const interval = now < slowUntil ? 250 : 1000 / 24
    if (!previous || now - previous >= interval) {
      if (previous) elapsed += Math.min(.1, (now - previous) / 1000)
      previous = now; render()
    }
    if (surface) frame = win.requestAnimationFrame(tick)
  }
  const resume = () => {
    stop()
    if (!visible || !surface || doc.hidden) return
    if (surface.compactForTown) resize()
    else render()
    if (surface && canAnimate()) {
      if (background) background.dataset.renderState = 'running'
      frame = win.requestAnimationFrame(tick)
    }
  }
  const replaceSurface = (transition: boolean) => {
    if (!background) return
    const old = surface
    // Freeze the last actually displayed pixels before releasing the old GL resources.
    let freeze: HTMLCanvasElement | null = null
    if (old && transition && !reduced.matches) {
      freeze = doc.createElement('canvas'); freeze.dataset.themeFreeze = ''; freeze.setAttribute('aria-hidden', 'true')
      freeze.width = old.canvas.width; freeze.height = old.canvas.height
      const ctx = freeze.getContext('2d')
      try {
        if (ctx) {
          // React Bits uses premultiplied transparency. Freeze the complete
          // displayed surface before the next theme changes its paper color.
          ctx.fillStyle = win.getComputedStyle(background).backgroundColor
          ctx.fillRect(0, 0, freeze.width, freeze.height)
          const previousFreeze = background.querySelector<HTMLCanvasElement>('[data-theme-freeze]')
          if (previousFreeze) ctx.drawImage(previousFreeze, 0, 0, freeze.width, freeze.height)
          const opacity = Number.parseFloat(win.getComputedStyle(old.canvas).opacity)
          ctx.globalAlpha = Number.isFinite(opacity) ? Math.max(0, Math.min(1, opacity)) : 1
          old.render(elapsed, dark)
          ctx.drawImage(old.canvas, 0, 0)
        } else freeze = null
      } catch { freeze = null }
    }
    clearTransition()
    old?.dispose(); old?.canvas.remove()
    still?.remove(); still = null
    surface = makeSurface(renderedTheme)
    if (surface) {
      background.append(surface.canvas); resize()
      if (freeze && surface) {
        background.prepend(freeze)
        animate(surface.canvas, [{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,.61,.36,1)' }, transitions)
        cleanupTimer = win.setTimeout(clearTransition, 460)
      }
    } else showStill()
    background.dataset.homeThemeId = renderedTheme
    background.dataset.homeThemeSelection = selected
    background.dataset.homeThemeFamily = isCustomWallpaperId(renderedTheme) ? 'custom'
      : renderedTheme === 'contour-tide' ? 'contour-tide'
      : renderedTheme === 'koi-pond' ? 'koi' : isReactBitsTheme(renderedTheme) ? 'react-bits' : 'open-shaders'
    resume()
  }
  const thumbnail = (theme: HomeThemeId): string | null => {
    if (disposed) return null
    if (isCustomWallpaperId(theme)) return wallpapers.get(theme)?.thumbnail ?? null
    const dark = doc.body.hasAttribute('data-ds-dark-theme')
    const still = staticFrame(theme, dark)
    if (still) return still
    const key = theme + ':' + dark
    if (thumbs.has(key)) return thumbs.get(key)!
    const canvas = doc.createElement('canvas')
    const renderer = createHomeThemeRenderer(canvas, theme as HomeShaderThemeId, { dark, thumbnail: true })
    if (!renderer) return null
    try {
      renderer.resize(192, 112)
      if (!renderer.render(0, dark)) return null
      const value = canvas.toDataURL('image/png')
      thumbs.set(key, value); return value
    } catch { return null } finally { renderer.dispose() }
  }
  const notify = () => { for (const listener of listeners) { try { listener() } catch {} } }
  const scheduleRotation = () => {
    win.clearTimeout(rotationTimer); rotationTimer = 0
    if (disposed || selected !== 'random' || doc.hidden || !focused) return
    rotationTimer = win.setTimeout(() => {
      rotationTimer = 0
      if (disposed || selected !== 'random' || doc.hidden || !focused) return
      renderedTheme = randomTheme(renderedTheme); rotateAt = Date.now() + 300000
      if (visible) replaceSurface(true)
      notify(); scheduleRotation()
    }, Math.max(0, rotateAt - Date.now()))
  }
  const loadArtwork = () => {
    const id = renderedTheme, load = ++artworkLoad
    activeArtwork = undefined
    if (!isCustomWallpaperId(id) || !wallpapers.has(id) || !wallpaperStorage) return
    void wallpaperStorage.read(id).then(image => {
      if (disposed || load !== artworkLoad || renderedTheme !== id || !image) return
      activeArtwork = { id, image }
      if (visible) replaceSurface(false)
    }).catch(() => {})
  }
  const select = (id: Selection, persist = true) => {
    if (disposed || !isHomeThemeSelection(id) || id === selected ||
        (isCustomWallpaperId(id) && !wallpapers.has(id))) return
    selected = id; renderedTheme = id === 'random' ? randomTheme(renderedTheme) : id
    rotateAt = Date.now() + 300000; scheduleRotation()
    if (persist) savePreference(id)
    loadArtwork()
    if (visible) replaceSurface(true)
    notify()
  }
  const controller: HomeThemeController = {
    getSelected: () => selected,
    select,
    getThumbnail: thumbnail,
    createPreview(theme) {
      if (disposed) return null
      const value = makeSurface(theme, doc.body.hasAttribute('data-ds-dark-theme'), true)
      if (!value) return null
      let released = false
      const preview: HomeThemePreview = {
        canvas: value.canvas,
        resize(width, height) { if (!released) value.resize(width, height) },
        render(seconds, mode) { return !released && value.render(seconds, mode) },
        dispose() { if (released) return; released = true; value.dispose(); previews.delete(preview) }
      }
      previews.add(preview)
      return preview
    },
    ...(wallpaperStorage && { customWallpapers: {
      list: () => [...wallpapers.values()],
      generate: (input, signal) => wallpaperStorage.generate(input, signal),
      async save(draft) {
        const item = await wallpaperStorage.save(draft)
        if (item && !disposed) {
          const previous = [...wallpapers.values()]
          wallpapers.clear()
          wallpapers.set(item.id, item)
          for (const prior of previous) wallpapers.set(prior.id, prior)
          notify()
        }
        return item
      },
      async remove(id) {
        if (!wallpapers.has(id) || !await wallpaperStorage.remove(id)) return false
        wallpapers.delete(id)
        if (!disposed) {
          if (selected === id) select('default')
          else notify()
        }
        return true
      }
    } }),
    subscribe(listener) { if (disposed) return () => {}; listeners.add(listener); return () => { listeners.delete(listener) } }
  }
  controllers.set(doc, controller)
  if (wallpaperStorage) void wallpaperStorage.list().then(items => {
    if (disposed) return
    for (const item of items) if (!wallpapers.has(item.id)) wallpapers.set(item.id, item)
    if (isCustomWallpaperId(selected)) {
      if (!wallpapers.has(selected)) { select('default'); return }
      loadArtwork()
      if (visible) replaceSurface(false)
    }
    notify()
  }).catch(() => {})
  const teardown = () => {
    stop(); clearTransition()
    host?.removeEventListener('pointermove', movePointer)
    host?.removeEventListener('pointerdown', pulsePointer)
    host?.removeEventListener('pointerleave', clearPointer)
    observer.disconnect(); surface?.dispose(); surface = null
    background?.remove(); background = null; still = null; host = null
  }
  const attach = (next: HTMLElement) => {
    host = next
    host.addEventListener('pointermove', movePointer, { passive: true })
    host.addEventListener('pointerdown', pulsePointer, { passive: true })
    host.addEventListener('pointerleave', clearPointer, { passive: true })
    background = doc.createElement('div'); background.dataset.odysseyHomeThemeBackground = ''; background.setAttribute('aria-hidden', 'true')
    host.prepend(background)
    // Context loss can arrive while RAF is stopped (blur or reduced motion).
    background.addEventListener('webglcontextlost', event => {
      if (event.target === surface?.canvas) showStill()
    }, true)
    observer.observe(host)
  }
  const observer = new win.ResizeObserver(resize)
  const sync = () => {
    if (disposed) return
    const auth = doc.querySelector<HTMLElement>('.sherlock-auth-dialog[open]')
    const root = home && !auth
      ? doc.querySelector<HTMLElement>('.pI_x6G_centerCol .wSkVaW_root[data-odyssey-page="home"]:not([data-odyssey-subagent-panel] *)')
      : null
    const nextHost = auth ?? root?.closest<HTMLElement>('.pI_x6G_centerCol') ?? null
    const nextDark = doc.body.hasAttribute('data-ds-dark-theme')
    const nextVisible = !!auth || (!!root && !doc.body.hasAttribute('data-workspace-surface') && isShown(root) &&
      ![...doc.querySelectorAll('.VOzbGW_overlay,[data-sherlock-settings-panel]')].some(isShown))
    const wasVisible = visible && nextHost === host, themeChanged = dark !== nextDark
    dark = nextDark
    if (nextHost !== host) {
      teardown()
      if (nextHost) attach(nextHost)
    }
    visible = nextVisible
    if (background && background.hidden === visible) background.hidden = !visible
    if (themeChanged) notify()
    if (!visible) { clearPointer(); stop(); clearTransition(); return }
    if (background?.dataset.homeThemeId !== renderedTheme) replaceSurface(false)
    else if (still && (themeChanged || !wasVisible)) updateStill()
    else if (!wasVisible) resume()
    else if (themeChanged && !canAnimate()) render()
  }
  const onVisibility = () => { if (doc.hidden) { clearPointer(); stop(); clearTransition(); win.clearTimeout(rotationTimer); rotationTimer = 0 } else { sync(); resume(); scheduleRotation() } }
  const onBlur = () => { focused = false; clearPointer(); stop(); win.clearTimeout(rotationTimer) }
  const onFocus = () => { focused = true; resume(); scheduleRotation() }
  const onReduced = () => { clearPointer(); clearTransition(); resume() }
  const onStorage = (event: StorageEvent) => { if (event.key !== STORAGE_KEY) return; const value = event.newValue === null ? 'default' : event.newValue; if (isHomeThemeSelection(value)) select(value, false) }
  let syncFrame = 0
  const synchronize = () => {
    sync()
    // Changes made by this sync already reflect the current Home state.
    changes.takeRecords()
  }
  const scheduleSync = () => {
    if (disposed || syncFrame) return
    // The composer can paint before measuring the background and mounting WebGL.
    syncFrame = win.requestAnimationFrame(() => {
      syncFrame = win.requestAnimationFrame(() => { syncFrame = 0; synchronize() })
    })
  }
  const onSurfaceChange = (event: Event) => {
    // During a screen approach the sidebar and the desktop scale are still
    // changing. Resume Home behind the photo at its final size, avoiding a
    // full-window wallpaper draw in the middle of the handoff.
    if (!doc.body.hasAttribute('data-workspace-surface') && doc.getElementById('town-computer-approach'))
      return scheduleSync()
    if (background || doc.body.hasAttribute('data-workspace-surface')) synchronize()
    else scheduleSync()
    // A town visit can leave Home mounted under the workspace. Keep its
    // program and animation clock, but give the drawing buffers back to WebGL.
    if (!visible && surface && !surface.compactForTown && doc.body.dataset.workspaceSurface === 'app-factory' &&
        (event as CustomEvent).detail?.route === digitalEfundAppId && fieldShader()) {
      surface.compactForTown = true
      surface.resize(1, 1)
    }
  }
  const changes = new win.MutationObserver(records => {
    // Monitor scaling is a CSS transform and does not trigger ResizeObserver.
    if (visible && fieldShader() && records.some(record => record.attributeName === 'data-town-depth')) resize()
    if (records.some(record => !background?.contains(record.target))) scheduleSync()
  })
  changes.observe(doc.documentElement, { attributes: true, attributeFilter: ['data-town-depth'] })
  changes.observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-odyssey-page', 'data-ds-dark-theme', 'data-workspace-surface', 'hidden', 'class', 'style', 'open'] })
  win.addEventListener('blur', onBlur); win.addEventListener('focus', onFocus)
  doc.addEventListener('visibilitychange', onVisibility)
  doc.addEventListener('sherlock:workspace-surface-change', onSurfaceChange)
  reduced.addEventListener('change', onReduced); win.addEventListener('storage', onStorage)
  synchronize(); scheduleRotation()
  const dispose = () => {
    if (disposed) return
    disposed = true; win.clearTimeout(rotationTimer); win.cancelAnimationFrame(syncFrame); changes.disconnect(); teardown(); style.remove()
    win.removeEventListener('blur', onBlur); win.removeEventListener('focus', onFocus)
    doc.removeEventListener('visibilitychange', onVisibility); doc.removeEventListener('sherlock:workspace-surface-change', onSurfaceChange)
    reduced.removeEventListener('change', onReduced); win.removeEventListener('storage', onStorage)
    for (const preview of previews) preview.dispose()
    thumbs.clear(); listeners.clear(); controllers.delete(doc); mounted.delete(doc)
  }
  mounted.set(doc, dispose)
  return dispose
}
