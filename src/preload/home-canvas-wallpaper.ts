import type { HomeThemeRenderer } from './home-theme-renderer'

export type CanvasWallpaperOptions = { dark: boolean; preview?: boolean; thumbnail?: boolean }
export type CanvasWallpaperView = { width: number; height: number; scale: number }

type Scene = {
  draw(view: CanvasWallpaperView, seconds: number, dark: boolean): void
  interact?: HomeThemeRenderer['interact']
  dispose?(): void
}

export const canvasWallpaperBackground = (dark: boolean) => dark ? '#120f17' : '#f7f8fc'

export function wallpaperNoise(seed: number): number {
  let bits = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b)
  bits = Math.imul(bits ^ (bits >>> 16), 0x45d9f3b)
  return ((bits ^ (bits >>> 16)) >>> 0) / 0x100000000
}

// The desktop owns the animation clock and pointer events for all wallpaper surfaces.
export function createCanvasWallpaper(
  canvas: HTMLCanvasElement,
  options: CanvasWallpaperOptions,
  createScene: (ctx: CanvasRenderingContext2D, preview: boolean) => Scene | null
): HomeThemeRenderer | null {
  let context: CanvasRenderingContext2D | null
  try { context = canvas.getContext('2d', { alpha: false }) } catch { return null }
  if (!context) return null
  const ctx = context
  const preview = options.preview === true || options.thumbnail === true
  const scene = createScene(ctx, preview)
  if (!scene) return null
  let view: CanvasWallpaperView | undefined
  let disposed = false

  function resize(width: number, height: number) {
    if (disposed || !Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return
    const dpr = canvas.ownerDocument.defaultView?.devicePixelRatio || 1
    const scale = Math.min(dpr, preview ? 2 : 1.5, Math.sqrt(1_600_000 / (width * height)), 4096 / Math.max(width, height))
    if (view?.width === width && view.height === height && view.scale === scale) return
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    view = { width, height, scale }
  }

  return {
    backend: '2d',
    resize,
    interact: preview ? undefined : scene.interact,
    render(seconds, dark = options.dark) {
      if (disposed || ctx.isContextLost?.()) return false
      if (!view) resize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight))
      if (!view) return false
      ctx.setTransform(canvas.width / view.width, 0, 0, canvas.height / view.height, 0, 0)
      ctx.globalAlpha = 1
      ctx.fillStyle = canvasWallpaperBackground(dark)
      ctx.fillRect(0, 0, view.width, view.height)
      scene.draw(view, Number.isFinite(seconds) ? seconds : 0, dark)
      return true
    },
    dispose() {
      if (disposed) return
      disposed = true
      scene.dispose?.()
      canvas.width = canvas.height = 1
    }
  }
}
