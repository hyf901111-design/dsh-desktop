import type { CustomWallpaperEffect } from '../shared/custom-home-wallpaper'
import type { HomeThemePreview } from './home-theme-controls'

const outputWidth = 1600
const outputHeight = 900

function canvas2d(doc: Document, width: number, height: number) {
  const canvas = doc.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('Canvas unavailable')
  return { canvas, context }
}

function cover(
  ctx: CanvasRenderingContext2D, source: CanvasImageSource, sw: number, sh: number,
  width: number, height: number, zoom = 1, x = 0, y = 0
): void {
  const ratio = Math.max(width / sw, height / sh) * zoom
  const w = sw * ratio, h = sh * ratio
  ctx.drawImage(source, (width - w) / 2 + x, (height - h) / 2 + y, w, h)
}

export async function wallpaperReference(doc: Document, file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 1536 / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale))
    const { canvas, context } = canvas2d(doc, width, height)
    context.fillStyle = '#18202a'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', .88)
  } finally { bitmap.close() }
}

const glyphs = ' .,:;+=*#%@'

function paintAscii(doc: Document, source: HTMLCanvasElement, target: CanvasRenderingContext2D): void {
  const cols = 124, rows = 49
  const { context } = canvas2d(doc, cols, rows)
  context.drawImage(source, 0, 0, cols, rows)
  const pixels = context.getImageData(0, 0, cols, rows).data
  const cellX = outputWidth / cols, cellY = outputHeight / rows
  target.fillStyle = '#111820'
  target.fillRect(0, 0, outputWidth, outputHeight)
  target.font = '18px ui-monospace, Menlo, monospace'
  target.textAlign = 'center'
  target.textBaseline = 'middle'
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const offset = (row * cols + col) * 4
      const r = pixels[offset]!, g = pixels[offset + 1]!, b = pixels[offset + 2]!
      const luminance = (.2126 * r + .7152 * g + .0722 * b) / 255
      const glyph = glyphs[Math.floor(Math.sqrt(luminance) * (glyphs.length - 1))]!
      if (glyph === ' ') continue
      target.fillStyle = `rgb(${Math.round(42 + r * .82)} ${Math.round(58 + g * .77)} ${Math.round(74 + b * .71)})`
      target.fillText(glyph, (col + .5) * cellX, (row + .5) * cellY)
    }
  }
}

export async function prepareWallpaperArtwork(doc: Document, source: string, effect: CustomWallpaperEffect) {
  const img = doc.createElement('img')
  img.src = source
  await img.decode()
  const { canvas, context } = canvas2d(doc, outputWidth, outputHeight)
  if (effect === 'ascii') {
    const original = canvas2d(doc, outputWidth, outputHeight)
    cover(original.context, img, img.naturalWidth, img.naturalHeight, outputWidth, outputHeight)
    paintAscii(doc, original.canvas, context)
  } else {
    cover(context, img, img.naturalWidth, img.naturalHeight, outputWidth, outputHeight)
  }
  const thumb = canvas2d(doc, 360, 203)
  thumb.context.drawImage(canvas, 0, 0, thumb.canvas.width, thumb.canvas.height)
  return { image: canvas.toDataURL('image/jpeg', .9), thumbnail: thumb.canvas.toDataURL('image/jpeg', .86), effect }
}

/** The same painter is used by the editor, gallery hover, and home background. */
export function createCustomWallpaperSurface(
  doc: Document, source: string, effect: CustomWallpaperEffect, maximumWidth: number
): HomeThemePreview | null {
  const canvas = doc.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  canvas.dataset.customWallpaperEffect = effect
  const picture = doc.createElement('img')
  let ready = false, disposed = false, elapsed = 0, dark = true
  const paint = () => {
    const w = canvas.width, h = canvas.height
    ctx.globalAlpha = 1
    ctx.fillStyle = dark ? '#141920' : '#eef2f7'
    ctx.fillRect(0, 0, w, h)
    if (!ready) return
    const sway = Math.sin(elapsed / 8)
    ctx.globalAlpha = dark ? .85 : .62
    const drift = effect === 'drift'
    cover(ctx, picture, picture.naturalWidth, picture.naturalHeight, w, h, drift ? 1.09 : 1,
      drift ? sway * w * .025 : 0, drift ? Math.sin(elapsed / 12) * h * .021 : 0)
    ctx.globalAlpha = 1

    if (effect !== 'drift') {
      const x = w * (.5 + sway * .38)
      const light = effect === 'ascii'
        ? ctx.createLinearGradient(x - w * .23, 0, x + w * .23, 0)
        : ctx.createRadialGradient(x, h * (.38 + .1 * sway), 0, x, h * .38, Math.max(w, h) * .55)
      if (effect === 'ascii') {
        light.addColorStop(0, 'transparent')
        light.addColorStop(.55, dark ? 'rgba(111,211,241,.24)' : 'rgba(239,251,255,.36)')
        light.addColorStop(1, 'transparent')
      } else {
        light.addColorStop(0, dark ? 'rgba(140,186,237,.30)' : 'rgba(255,255,255,.7)')
        light.addColorStop(1, 'transparent')
      }
      ctx.fillStyle = light
      ctx.fillRect(0, 0, w, h)
    }
    const veil = ctx.createRadialGradient(w / 2, h * .45, 0, w / 2, h * .45, Math.max(w, h) * .54)
    veil.addColorStop(0, dark ? 'rgba(13,16,23,.50)' : 'rgba(247,249,253,.72)')
    veil.addColorStop(1, dark ? 'rgba(13,16,23,.20)' : 'rgba(247,249,253,.14)')
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, w, h)
  }
  picture.onload = () => {
    if (disposed) return
    ready = true
    paint()
  }
  picture.src = source
  return {
    canvas,
    resize(width, height) {
      const scale = Math.min(1, maximumWidth / Math.max(width, height))
      const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale))
      if (w === canvas.width && h === canvas.height) return
      canvas.width = w
      canvas.height = h
    },
    render(seconds, mode) {
      if (disposed) return false
      elapsed = seconds
      dark = mode
      paint()
      return true
    },
    dispose() {
      disposed = true
      picture.onload = null
      picture.removeAttribute('src')
    }
  }
}
