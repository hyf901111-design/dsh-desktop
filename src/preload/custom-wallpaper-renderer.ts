import type { CustomWallpaperEffect } from '../shared/custom-home-wallpaper'
import type { HomeThemePreview } from './home-theme-controls'

const outputWidth = 1600
const outputHeight = 900

function canvas2d(doc: Document, width: number, height: number, alpha = false) {
  const canvas = doc.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha })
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

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function composeArtwork(doc: Document, image: HTMLImageElement) {
  const { naturalWidth: width, naturalHeight: height } = image
  const { canvas, context } = canvas2d(doc, outputWidth, outputHeight)
  const fit = Math.min(outputWidth / width, outputHeight / height)
  const fittedWidth = Math.max(1, Math.round(width * fit)), fittedHeight = Math.max(1, Math.round(height * fit))
  const spansWidth = fittedWidth === outputWidth
  const retained = spansWidth ? fittedHeight / outputHeight : fittedWidth / outputWidth
  if (retained >= .8) {
    cover(context, image, width, height, outputWidth, outputHeight)
    return { canvas, context }
  }

  // With a tall or very wide reference, extend its palette outwards so the
  // composition keeps both ends of the source and has no hard panel edges.
  context.drawImage(image, 0, 0, outputWidth, outputHeight)
  context.save()
  context.filter = 'blur(48px) saturate(.9)'
  context.drawImage(image, -54, -54, outputWidth + 108, outputHeight + 108)
  context.restore()
  context.fillStyle = 'rgba(16,23,32,.10)'
  context.fillRect(0, 0, outputWidth, outputHeight)
  const layer = canvas2d(doc, fittedWidth, fittedHeight, true)
  layer.context.drawImage(image, 0, 0, fittedWidth, fittedHeight)
  const mask = layer.context.createLinearGradient(0, 0, spansWidth ? 0 : fittedWidth, spansWidth ? fittedHeight : 0)
  mask.addColorStop(0, 'transparent')
  mask.addColorStop(.24, 'black')
  mask.addColorStop(.76, 'black')
  mask.addColorStop(1, 'transparent')
  layer.context.globalCompositeOperation = 'destination-in'
  layer.context.fillStyle = mask
  layer.context.fillRect(0, 0, fittedWidth, fittedHeight)
  context.drawImage(layer.canvas, (outputWidth - fittedWidth) / 2, (outputHeight - fittedHeight) / 2)
  return { canvas, context }
}

function luminance(pixels: Uint8ClampedArray, offset: number): number {
  return (.2126 * pixels[offset]! + .7152 * pixels[offset + 1]! + .0722 * pixels[offset + 2]!) / 255
}

// Stable offsets let glyphs break alignment without flickering during motion.
function scatter(index: number): number {
  let value = Math.imul(index ^ 0x9e3779b9, 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000
}

function detailGlyph(dx: number, dy: number, detail: number, accent: number): string {
  if (detail < .075) return accent < .42 ? '·' : accent < .76 ? ':' : '+'
  if (Math.abs(dx) > Math.abs(dy) * 1.7) return accent > .32 ? '|' : ':'
  if (Math.abs(dy) > Math.abs(dx) * 1.7) return accent > .35 ? '–' : '·'
  return dx * dy > 0 ? '/' : '\\'
}

function paintAscii(doc: Document, source: HTMLCanvasElement, target: CanvasRenderingContext2D): void {
  const cols = 122, rows = 66, sampleWidth = cols * 3, sampleHeight = rows * 3
  const { context } = canvas2d(doc, sampleWidth, sampleHeight)
  context.drawImage(source, 0, 0, sampleWidth, sampleHeight)
  const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data
  target.fillStyle = 'rgba(12,23,32,.17)'
  target.fillRect(0, 0, outputWidth, outputHeight)
  target.textAlign = 'center'
  target.textBaseline = 'middle'

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = (row * cols + col) * 7
      const x = (col + .12 + .76 * scatter(index + 1)) / cols
      const y = (row + .12 + .76 * scatter(index + 2)) / rows
      const sx = clamp(Math.floor(x * sampleWidth), 2, sampleWidth - 3)
      const sy = clamp(Math.floor(y * sampleHeight), 2, sampleHeight - 3)
      const offset = (sy * sampleWidth + sx) * 4, stride = sampleWidth * 8
      const left = luminance(pixels, offset - 8), right = luminance(pixels, offset + 8)
      const top = luminance(pixels, offset - stride), bottom = luminance(pixels, offset + stride)
      const tone = luminance(pixels, offset), dx = right - left, dy = bottom - top
      const detail = Math.max(Math.hypot(dx, dy), Math.abs(tone - (left + right + top + bottom) / 4) * 1.35)
      if (scatter(index + 3) >= clamp((detail - .017) * 6.2, 0, .86)) continue

      const contrast = tone > .73 ? -.55 : .77
      const channel = (offsetBy: number) => {
        const value = pixels[offset + offsetBy]!
        return Math.round(contrast > 0 ? value + (246 - value) * contrast : value * (1 + contrast))
      }
      const opacity = clamp(.20 + detail * .85, .20, .69)
      target.fillStyle = `rgba(${channel(0)},${channel(1)},${channel(2)},${opacity})`
      target.font = `${Math.round(11 + scatter(index + 4) * 10)}px ui-monospace, Menlo, monospace`
      target.fillText(detailGlyph(dx, dy, detail, scatter(index + 5)), x * outputWidth, y * outputHeight)
    }
  }
}

export async function prepareWallpaperArtwork(doc: Document, source: string, effect: CustomWallpaperEffect) {
  const img = doc.createElement('img')
  img.src = source
  await img.decode()
  const { canvas, context } = composeArtwork(doc, img)
  if (effect === 'ascii') paintAscii(doc, canvas, context)
  const thumb = canvas2d(doc, 360, 203)
  thumb.context.drawImage(canvas, 0, 0, thumb.canvas.width, thumb.canvas.height)
  return { image: canvas.toDataURL('image/jpeg', .9), thumbnail: thumb.canvas.toDataURL('image/jpeg', .86), effect }
}

function inspectLight(doc: Document, picture: HTMLImageElement) {
  const width = 32, height = 18
  const { context } = canvas2d(doc, width, height)
  context.drawImage(picture, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height).data
  let sum = 0, xSum = 0, ySum = 0, rSum = 0, gSum = 0, bSum = 0
  let center = 0, centerWeight = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const tone = luminance(pixels, offset)
      const weight = Math.max(0, tone - .43) ** 3
      sum += weight
      xSum += weight * (x + .5) / width
      ySum += weight * (y + .5) / height
      rSum += weight * pixels[offset]!
      gSum += weight * pixels[offset + 1]!
      bSum += weight * pixels[offset + 2]!
      const distance = Math.hypot(x / width - .5, y / height - .52)
      const emphasis = Math.max(0, 1 - distance * 3)
      center += tone * emphasis
      centerWeight += emphasis
    }
  }
  const tint = (channel: number) => Math.round(sum > .01 ? 154 + channel / sum * .38 : 215)
  return {
    x: sum > .01 ? clamp(xSum / sum, .23, .77) : .48,
    y: sum > .01 ? clamp(ySum / sum, .21, .70) : .43,
    rgb: `${tint(rSum)},${tint(gSum)},${tint(bSum)}`,
    center: center / centerWeight
  }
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
  let light: ReturnType<typeof inspectLight> | undefined
  let disposed = false, elapsed = 0, dark = true
  const paint = () => {
    const w = canvas.width, h = canvas.height
    if (!light) {
      ctx.fillStyle = dark ? '#141920' : '#eef2f7'
      ctx.fillRect(0, 0, w, h)
      return
    }

    // Offset periods and phases avoid a single synchronized back-and-forth beat.
    const horizontal = .72 * Math.sin(elapsed * .101 + .2) + .28 * Math.sin(elapsed * .063 + 1.7)
    const vertical = .70 * Math.sin(elapsed * .083 + 1.1) + .30 * Math.sin(elapsed * .041 - .7)
    const breath = .5 + .5 * Math.sin(elapsed * .074 + .8)
    const drift = effect === 'drift'
    const amplitude = drift ? 1 : effect === 'ascii' ? .36 : .19
    const zoom = 1 + amplitude * (.031 + .011 * breath)
    cover(ctx, picture, picture.naturalWidth, picture.naturalHeight, w, h, zoom,
      horizontal * w * .012 * amplitude, vertical * h * .009 * amplitude)

    const radius = Math.max(w, h)
    if (!drift) {
      const x = w * (light.x + horizontal * .079), y = h * (light.y + vertical * .053)
      const reflection = ctx.createRadialGradient(x, y, 0, x, y, radius * (.39 + .045 * breath))
      const opacity = (effect === 'ascii' ? .071 : .115) * (.78 + .26 * breath)
      reflection.addColorStop(0, `rgba(${light.rgb},${opacity})`)
      reflection.addColorStop(.48, `rgba(${light.rgb},${opacity * .54})`)
      reflection.addColorStop(1, 'transparent')
      ctx.globalCompositeOperation = 'screen'
      ctx.fillStyle = reflection
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    }
    const opacity = dark
      ? clamp(.075 + (light.center - .38) * .48, .06, .36)
      : clamp(.15 + (.66 - light.center) * .70, .11, .56)
    const underlay = dark ? '13,17,23' : '247,249,253'
    const veil = ctx.createRadialGradient(w * .5, h * .51, 0, w * .5, h * .51, radius * .57)
    veil.addColorStop(0, `rgba(${underlay},${opacity})`)
    veil.addColorStop(.52, `rgba(${underlay},${opacity * .7})`)
    veil.addColorStop(1, `rgba(${underlay},${opacity * .13})`)
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, w, h)
  }
  picture.onload = () => {
    if (disposed) return
    light = inspectLight(doc, picture)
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
