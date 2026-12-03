import type { CustomWallpaperEffect } from '../shared/custom-home-wallpaper'
import type { HomeThemePreview } from './home-theme-controls'

const outputWidth = 1600
const outputHeight = 900
const motionRate: Record<CustomWallpaperEffect, number> = { drift: 2.1, ascii: 3.6, glow: 3.4 }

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

function ease(min: number, max: number, value: number) {
  const t = clamp((value - min) / (max - min), 0, 1)
  return t * t * (3 - 2 * t)
}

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

function gradeArtwork(ctx: CanvasRenderingContext2D, effect: CustomWallpaperEffect) {
  const frame = ctx.getImageData(0, 0, outputWidth, outputHeight)
  const pixels = frame.data
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const tone = luminance(pixels, offset)
    const shadow = 1 - tone
    const color = tone * 255
    const contrast = ease(0, 1, tone)
    if (effect === 'ascii') {
      const ink = 9 + contrast * 130
      pixels[offset] = ink * .75 + pixels[offset]! * .17
      pixels[offset + 1] = ink + pixels[offset + 1]! * .20
      pixels[offset + 2] = ink * 1.09 + pixels[offset + 2]! * .23
    } else {
      const luminous = effect === 'glow'
      const value = (color * .53 + contrast * 120) * (luminous ? .87 : .93) + 4
      const saturation = luminous ? .85 : .72
      const amber = ease(.32, .84, tone)
      pixels[offset] = value + (pixels[offset]! - color) * saturation + amber * (luminous ? 10 : 27) - shadow * 6
      pixels[offset + 1] = value + (pixels[offset + 1]! - color) * saturation + shadow * (luminous ? 1 : 9)
      pixels[offset + 2] = value + (pixels[offset + 2]! - color) * saturation + shadow * (luminous ? 28 : 20) - amber * 10
    }
  }
  ctx.putImageData(frame, 0, 0)
}

// Stable offsets let glyphs break alignment without flickering during motion.
function scatter(index: number): number {
  let value = Math.imul(index ^ 0x9e3779b9, 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000
}

function detailGlyph(dx: number, dy: number, detail: number, accent: number): string {
  if (detail < .069) return accent < .37 ? '.' : accent < .68 ? ':' : accent < .90 ? '+' : 'o'
  if (accent > .84) return detail > .17 ? '@' : '*'
  if (Math.abs(dx) > Math.abs(dy) * 1.65) return accent > .40 ? '|' : ':'
  if (Math.abs(dy) > Math.abs(dx) * 1.65) return accent > .45 ? '-' : '+'
  return dx * dy > 0 ? '/' : '\\'
}

function paintAscii(doc: Document, source: HTMLCanvasElement, target: CanvasRenderingContext2D): void {
  const cols = 118, rows = 64, sampleWidth = cols * 3, sampleHeight = rows * 3
  const { context } = canvas2d(doc, sampleWidth, sampleHeight)
  context.drawImage(source, 0, 0, sampleWidth, sampleHeight)
  const pixels = context.getImageData(0, 0, sampleWidth, sampleHeight).data
  gradeArtwork(target, 'ascii')
  target.textAlign = 'center'
  target.textBaseline = 'middle'

  let lo = 1, hi = 0
  for (let offset = 0; offset < pixels.length; offset += 20) {
    const tone = luminance(pixels, offset)
    lo = Math.min(lo, tone)
    hi = Math.max(hi, tone)
  }
  const range = ease(.04, .35, hi - lo)
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const index = (row * cols + col) * 7
      const x = (col + scatter(index + 1) + .24 * (row % 2)) / cols
      const y = (row + scatter(index + 2)) / rows
      const sx = clamp(Math.floor(x * sampleWidth), 2, sampleWidth - 3)
      const sy = clamp(Math.floor(y * sampleHeight), 2, sampleHeight - 3)
      const offset = (sy * sampleWidth + sx) * 4, stride = sampleWidth * 8
      const left = luminance(pixels, offset - 8), right = luminance(pixels, offset + 8)
      const top = luminance(pixels, offset - stride), bottom = luminance(pixels, offset + stride)
      const tone = luminance(pixels, offset), dx = right - left, dy = bottom - top
      const detail = Math.max(Math.hypot(dx, dy), Math.abs(tone - (left + right + top + bottom) / 4) * 1.35)
      const band = .64 + .36 * Math.sin((x * 1.9 - y * .9) * Math.PI + .9)
      const field = range * ease(lo + .08, lo + Math.max(.16, (hi - lo) * .66), tone) * band
      if (scatter(index + 3) >= clamp(field * .68 + (detail - .012) * 4.7, 0, .88)) continue

      const opacity = clamp(.22 + field * .29 + detail * 1.12, .20, .80)
      const r = Math.round(110 + pixels[offset]! * .48)
      const g = Math.round(178 + pixels[offset + 1]! * .28)
      const b = Math.round(186 + pixels[offset + 2]! * .26)
      target.fillStyle = `rgba(${r},${g},${b},${opacity})`
      target.font = `${Math.round(10 + field * 4 + scatter(index + 4) * 9)}px ui-monospace, Menlo, monospace`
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
  else gradeArtwork(context, effect)
  const thumb = canvas2d(doc, 360, 203)
  thumb.context.drawImage(canvas, 0, 0, thumb.canvas.width, thumb.canvas.height)
  return { image: canvas.toDataURL('image/jpeg', .9), thumbnail: thumb.canvas.toDataURL('image/jpeg', .86), effect }
}

function inspectLight(doc: Document, picture: HTMLImageElement, effect: CustomWallpaperEffect) {
  const width = 360, height = Math.max(1, Math.round(width * picture.naturalHeight / picture.naturalWidth))
  const { context } = canvas2d(doc, width, height, true)
  context.drawImage(picture, 0, 0, width, height)
  const texture = context.getImageData(0, 0, width, height)
  const pixels = texture.data
  const glyphs: { x: number; y: number; phase: number; character: string }[] = []
  let sum = 0, xSum = 0, ySum = 0, rSum = 0, gSum = 0, bSum = 0
  let xx = 0, xy = 0, yy = 0
  let center = 0, centerWeight = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const offset = (y * width + x) * 4
      const tone = luminance(pixels, offset)
      const weight = Math.max(0, tone - .43) ** 3
      const u = (x + .5) / width, v = (y + .5) / height
      sum += weight
      xSum += weight * u
      ySum += weight * v
      xx += weight * u * u
      xy += weight * u * v
      yy += weight * v * v
      rSum += weight * pixels[offset]!
      gSum += weight * pixels[offset + 1]!
      bSum += weight * pixels[offset + 2]!
      const distance = Math.hypot(x / width - .5, y / height - .52)
      const emphasis = Math.max(0, 1 - distance * 3)
      center += tone * emphasis
      centerWeight += emphasis

      if (effect === 'drift') {
        // Feather the foreground over the landscape, keeping the horizon intact.
        pixels[offset + 3] = 155 * ease(.43, .94, y / height) * (1 - .68 * ease(.22, .68, tone))
      } else {
        const ascii = effect === 'ascii'
        const highlight = ascii ? ease(.09, .53, tone) : ease(.22, .84, tone)
        if (ascii && x < width - 1 && y < height - 1 && scatter(offset) < .033) {
          const gradientX = luminance(pixels, offset + 4) - tone
          const gradientY = luminance(pixels, offset + width * 4) - tone
          const detail = Math.hypot(gradientX, gradientY)
          if (detail > .081) glyphs.push({ x: u, y: v, phase: scatter(offset + 1) * Math.PI * 2,
            character: detailGlyph(gradientX, gradientY, detail, scatter(offset + 2)) })
        }
        pixels[offset] = 124 + pixels[offset]! * .51
        pixels[offset + 1] = 142 + pixels[offset + 1]! * .44
        pixels[offset + 2] = 170 + pixels[offset + 2]! * .33
        pixels[offset + 3] = highlight * 255
      }
    }
  }
  const layer = canvas2d(doc, width, height, true)
  context.putImageData(texture, 0, 0)
  layer.context.filter = effect === 'glow' ? 'blur(13px)' : effect === 'ascii' ? 'blur(2px)' : 'none'
  layer.context.drawImage(context.canvas, 0, 0)

  const tint = (channel: number) => Math.round(sum > .01 ? 154 + channel / sum * .38 : 215)
  const x = sum > .01 ? xSum / sum : .48
  const y = sum > .01 ? ySum / sum : .43
  const axis = sum > .01 ? Math.atan2(2 * (xy / sum - x * y), xx / sum - x * x - (yy / sum - y * y)) / 2 : 0
  return {
    x: clamp(x, .23, .77),
    y: clamp(y, .21, .70),
    angle: clamp(axis, -.39, .39),
    rgb: `${tint(rSum)},${tint(gSum)},${tint(bSum)}`,
    center: center / centerWeight,
    layer: layer.canvas,
    glyphs
  }
}

function brushLight(
  ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number,
  angle: number, color: string, opacity: number
) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.scale(width, height)
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
  gradient.addColorStop(0, `rgba(${color},${opacity})`)
  gradient.addColorStop(.47, `rgba(${color},${opacity * .48})`)
  gradient.addColorStop(1, 'transparent')
  ctx.fillStyle = gradient
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function paintLightRibbon(
  ctx: CanvasRenderingContext2D, w: number, h: number, x: number, y: number, breathing: number,
  angle: number, color: string, opacity: number
) {
  ctx.save()
  ctx.translate(w * x, h * y)
  ctx.rotate(angle)
  ctx.scale(w, h)
  const edge = .12 + breathing * .13
  const silk = ctx.createLinearGradient(0, -.36, 0, .37)
  silk.addColorStop(0, 'transparent')
  silk.addColorStop(.45, `rgba(${color},${opacity})`)
  silk.addColorStop(.74, `rgba(${color},${opacity * .52})`)
  silk.addColorStop(1, 'transparent')
  ctx.fillStyle = silk
  ctx.beginPath()
  ctx.moveTo(-.86, .34)
  ctx.bezierCurveTo(-.53, .26, -.47, -.35, -.08, -.21 + breathing * .10)
  ctx.bezierCurveTo(.21, -.10, .35, .19, .89, -.29)
  ctx.bezierCurveTo(.45, .19 + edge, .18, .02 + edge, -.08, -.21 + edge + breathing * .10)
  ctx.bezierCurveTo(-.37, -.26 + edge, -.45, .48, -.86, .44)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** The same painter is used by the editor, gallery hover, and home background. */
export function createCustomWallpaperSurface(
  doc: Document, source: string, effect: CustomWallpaperEffect, maximumWidth: number
): (HomeThemePreview & { ready: Promise<boolean> }) | null {
  const canvas = doc.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  canvas.dataset.customWallpaperEffect = effect
  const picture = doc.createElement('img')
  const lightField = effect === 'drift' ? undefined : canvas2d(doc, 360, 203, true)
  let light: ReturnType<typeof inspectLight> | undefined
  let disposed = false, elapsed = 0, dark = true
  const paint = () => {
    const w = canvas.width, h = canvas.height
    if (!light) {
      ctx.fillStyle = dark ? '#141920' : '#eef2f7'
      ctx.fillRect(0, 0, w, h)
      return
    }

    const time = elapsed * motionRate[effect]
    const x = .70 * Math.sin(time * .146 - .6) + .30 * Math.sin(time * .071 + 1.7)
    const y = .68 * Math.sin(time * .106 + 1.1) + .32 * Math.sin(time * .058 - .7)
    const breath = .5 + .5 * Math.sin(time * .118 + .8)
    const { naturalWidth, naturalHeight } = picture
    const radius = Math.max(w, h)
    const { layer } = light
    if (effect === 'drift') {
      cover(ctx, picture, naturalWidth, naturalHeight, w, h, 1.088 + breath * .022, w * x * .038, h * y * .021)
      cover(ctx, layer, layer.width, layer.height, w, h, 1.110 + breath * .022, w * x * .051, h * y * .030)
      ctx.globalCompositeOperation = 'screen'
      brushLight(ctx, (light.x + x * .13) * w, (light.y + y * .06) * h, radius * .56, radius * .20,
        -.32, light.rgb, .052 + breath * .073)
    } else if (effect === 'glow' && lightField) {
      cover(ctx, picture, naturalWidth, naturalHeight, w, h, 1.012, 0, 0)
      ctx.globalCompositeOperation = 'screen'
      ctx.globalAlpha = .29 + .30 * breath
      cover(ctx, layer, layer.width, layer.height, w, h, 1.10, x * w * .056, y * h * .070)
      ctx.globalAlpha = 1
      const { canvas: field, context } = lightField
      const fw = field.width, fh = field.height
      const ribbonX = .35 + light.x * .28 + x * .15
      const ribbonY = .24 + light.y * .29 + y * .19
      const angle = light.angle + y * .23
      context.clearRect(0, 0, fw, fh)
      context.filter = 'blur(12px)'
      paintLightRibbon(context, fw, fh, ribbonX, ribbonY - .08, 1 - breath, angle - .15, '104,120,248', .49)
      context.filter = 'blur(4px)'
      paintLightRibbon(context, fw, fh, ribbonX + .08, ribbonY, breath, angle, light.rgb, .38 + breath * .15)
      context.filter = 'none'
      cover(ctx, field, fw, fh, w, h)
    } else if (lightField) {
      // Let illumination travel through the glyph texture while the letters stay in place.
      cover(ctx, picture, naturalWidth, naturalHeight, w, h, 1.008, 0, 0)
      const { canvas: field, context } = lightField
      const fw = field.width, fh = field.height
      context.clearRect(0, 0, fw, fh)
      const sweep = .49 + x * .65
      brushLight(context, sweep * fw, (.46 + y * .28) * fh, fw * .48, fh * .64,
        -.44 + y * .25, '114,245,226', .86)
      brushLight(context, (.73 - x * .12) * fw, (.54 - y * .20) * fh, fw * .37, fh * .50,
        .3, light.rgb, .27 + breath * .30)
      context.globalCompositeOperation = 'destination-in'
      cover(context, layer, layer.width, layer.height, fw, fh, 1.008, 0, 0)
      context.globalCompositeOperation = 'source-over'
      context.fillStyle = '#a5f8ef'
      context.font = '4.5px ui-monospace, Menlo, monospace'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      for (const glyph of light.glyphs) {
        const nearby = 1 - ease(0, .39, Math.abs(glyph.x - sweep))
        const shimmer = .54 + .46 * Math.sin(time * .63 + glyph.phase)
        context.globalAlpha = nearby * shimmer * .92
        context.fillText(glyph.character, glyph.x * fw, glyph.y * fh)
      }
      context.globalAlpha = 1
      ctx.globalCompositeOperation = 'screen'
      cover(ctx, field, fw, fh, w, h)
    }
    ctx.globalCompositeOperation = 'source-over'

    if (dark) {
      const vignette = ctx.createRadialGradient(w * .50, h * .46, radius * .22, w * .50, h * .46, radius * .78)
      vignette.addColorStop(0, 'transparent')
      vignette.addColorStop(1, 'rgba(7,12,23,.38)')
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, w, h)
    }
    const opacity = dark
      ? clamp(.11 + (light.center - .31) * .52, .08, .37)
      : clamp(.19 + (.81 - light.center) * .68, .14, .60)
    const underlay = dark ? '13,17,23' : '247,249,253'
    const veil = ctx.createRadialGradient(w * .5, h * .51, 0, w * .5, h * .51, radius * .57)
    veil.addColorStop(0, `rgba(${underlay},${opacity})`)
    veil.addColorStop(.52, `rgba(${underlay},${opacity * .7})`)
    veil.addColorStop(1, `rgba(${underlay},${opacity * .13})`)
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, w, h)
  }
  picture.src = source
  const ready = picture.decode().then(() => {
    if (disposed) return false
    light = inspectLight(doc, picture, effect)
    paint()
    return true
  }).catch(() => false)

  return {
    canvas,
    ready,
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
      light = undefined
      picture.removeAttribute('src')
    }
  }
}
