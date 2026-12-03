import {
  currentAsciiLayout, customWallpaperImageLimit, customWallpaperJpegPrefix, customWallpaperThumbnailLimit, isStyledWallpaperEffect,
  type CustomWallpaper, type CustomWallpaperEffect
} from '../shared/custom-home-wallpaper'
import type { HomeThemePreview } from './home-theme-controls'
import { brushLight, canvas2d, clamp, cover, createLightArtwork, ease, luminance } from './wallpaper-canvas'
import { createStyledWallpaperMotion, gradeStyledWallpaper } from './styled-wallpaper-effects'
import { paintAsciiArtwork } from './ascii-wallpaper-artwork'

const outputWidth = 3200
const outputHeight = 1800
const asciiLoopSeconds = 14
const asciiLightMaskWidth = 1600

function encodeWallpaper(canvas: HTMLCanvasElement, limit: number, preferredQuality: number): string {
  let source = canvas
  for (;;) {
    for (const quality of [preferredQuality, preferredQuality - .09, preferredQuality - .22, preferredQuality - .4]) {
      const image = source.toDataURL('image/jpeg', quality)
      if (!image.startsWith(customWallpaperJpegPrefix)) throw Error('Could not encode wallpaper')
      const padding = image.endsWith('==') ? 2 : Number(image.endsWith('='))
      if ((image.length - customWallpaperJpegPrefix.length) * .75 - padding <= limit) return image
    }
    const smaller = canvas2d(source.ownerDocument, Math.max(1, Math.floor(source.width * .8)),
      Math.max(1, Math.floor(source.height * .8)))
    smaller.context.imageSmoothingQuality = 'high'
    smaller.context.drawImage(source, 0, 0, smaller.canvas.width, smaller.canvas.height)
    source = smaller.canvas
  }
}

export async function wallpaperReference(doc: Document, file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, outputWidth / Math.max(bitmap.width, bitmap.height),
      Math.sqrt(outputWidth * outputHeight / (bitmap.width * bitmap.height)))
    const width = Math.max(1, Math.round(bitmap.width * scale)), height = Math.max(1, Math.round(bitmap.height * scale))
    const { canvas, context } = canvas2d(doc, width, height)
    context.fillStyle = '#18202a'
    context.fillRect(0, 0, width, height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    return encodeWallpaper(canvas, customWallpaperImageLimit, .96)
  } finally { bitmap.close() }
}

function composeArtwork(doc: Document, image: HTMLImageElement) {
  const { naturalWidth: width, naturalHeight: height } = image
  const { canvas, context } = canvas2d(doc, outputWidth, outputHeight)
  context.imageSmoothingQuality = 'high'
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
  context.filter = 'blur(96px) saturate(.9)'
  context.drawImage(image, -108, -108, outputWidth + 216, outputHeight + 216)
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

function gradeArtwork(ctx: CanvasRenderingContext2D, effect: 'drift' | 'glow') {
  const frame = ctx.getImageData(0, 0, outputWidth, outputHeight)
  const pixels = frame.data
  const luminous = effect === 'glow'
  const saturation = luminous ? .85 : .72
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const tone = luminance(pixels, offset)
    const shadow = 1 - tone
    const color = tone * 255
    const contrast = ease(0, 1, tone)
    const value = (color * .53 + contrast * 120) * (luminous ? .87 : .93) + 4
    const amber = ease(.32, .84, tone)
    pixels[offset] = value + (pixels[offset]! - color) * saturation + amber * (luminous ? 10 : 27) - shadow * 6
    pixels[offset + 1] = value + (pixels[offset + 1]! - color) * saturation + shadow * (luminous ? 1 : 9)
    pixels[offset + 2] = value + (pixels[offset + 2]! - color) * saturation + shadow * (luminous ? 28 : 20) - amber * 10
  }
  ctx.putImageData(frame, 0, 0)
}

function gradePhoto(doc: Document, img: HTMLImageElement, effect: Exclude<CustomWallpaperEffect, 'ascii'>) {
  const { canvas, context } = composeArtwork(doc, img)
  if (isStyledWallpaperEffect(effect)) gradeStyledWallpaper(context, effect)
  else gradeArtwork(context, effect)
  return canvas
}

export async function prepareWallpaperArtwork(doc: Document, source: string, effect: CustomWallpaperEffect) {
  const img = doc.createElement('img')
  img.src = source
  await img.decode()
  const canvas = effect === 'ascii' ? paintAsciiArtwork(doc, img, outputWidth, outputHeight) : gradePhoto(doc, img, effect)
  const thumb = canvas2d(doc, 360, 203)
  thumb.context.imageSmoothingQuality = 'high'
  thumb.context.drawImage(canvas, 0, 0, thumb.canvas.width, thumb.canvas.height)
  return { image: encodeWallpaper(canvas, customWallpaperImageLimit, .97),
    thumbnail: encodeWallpaper(thumb.canvas, customWallpaperThumbnailLimit, .91), effect,
    ...(effect === 'ascii' && { asciiLayout: currentAsciiLayout }) }
}

function inspectLight(
  doc: Document, picture: HTMLImageElement | HTMLCanvasElement, pictureWidth: number, pictureHeight: number,
  effect: CustomWallpaperEffect, maximumWidth: number
) {
  const width = effect === 'ascii' ? Math.min(asciiLightMaskWidth, maximumWidth, pictureWidth) : 360
  const height = Math.max(1, Math.round(width * pictureHeight / pictureWidth))
  const { context } = canvas2d(doc, width, height, true)
  context.drawImage(picture, 0, 0, width, height)
  const texture = context.getImageData(0, 0, width, height)
  const pixels = texture.data
  // The mosaic's corner is the plain backdrop. Keep the illumination off it,
  // but let midtone strokes catch the light along with the brightest ink.
  const inkFloor = luminance(pixels, 0) + .032
  const backdrop = `rgb(${pixels[0]},${pixels[1]},${pixels[2]})`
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
        const highlight = effect === 'ascii' ? ease(inkFloor, inkFloor + .26, tone) : ease(.22, .84, tone)
        pixels[offset] = 124 + pixels[offset]! * .51
        pixels[offset + 1] = 142 + pixels[offset + 1]! * .44
        pixels[offset + 2] = 170 + pixels[offset + 2]! * .33
        pixels[offset + 3] = highlight * 255
      }
    }
  }
  const layer = canvas2d(doc, width, height, true)
  context.putImageData(texture, 0, 0)
  layer.context.filter = effect === 'glow' ? 'blur(13px)' : 'none'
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
    backdrop,
    layer: layer.canvas
  }
}

function paintAsciiLight(ctx: CanvasRenderingContext2D, seconds: number, light: ReturnType<typeof inspectLight>, dark: boolean) {
  const { width, height } = ctx.canvas
  const phase = (seconds % asciiLoopSeconds) / asciiLoopSeconds * 2 * Math.PI
  // Two overlapping reflections follow the image's bright region on different
  // paths, with continuously changing direction and falloff across the loop.
  const x = .41 + .22 * light.x + .36 * Math.sin(phase - .64) + .05 * Math.sin(2 * phase + .6)
  const y = .27 + .37 * light.y + .13 * Math.cos(phase + .35) + .04 * Math.sin(2 * phase)
  const breath = .5 + .5 * Math.sin(phase + .9)
  brushLight(ctx, x * width, y * height, width * (.38 + .12 * breath), height * .62,
    light.angle - .28 + .15 * Math.sin(phase), dark ? '152,211,245' : '156,193,231',
    (dark ? .65 : .55) + breath * .22)
  const reflectionX = .50 - .28 * Math.sin(phase + .68)
  const reflectionY = .53 + .16 * Math.sin(phase + 1.8)
  brushLight(ctx, reflectionX * width, reflectionY * height, width * .48, height * .54,
    .18 + .12 * Math.cos(phase), dark ? light.rgb : '228,192,174', (dark ? .52 : .50) - breath * .15)
}

function drawAsciiField(ctx: CanvasRenderingContext2D, source: CanvasImageSource, sw: number, sh: number) {
  const { width, height } = ctx.canvas
  const scale = Math.min(width / sw, height / sh)
  const w = sw * scale, h = sh * scale
  ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h)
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
  doc: Document, source: string, effect: CustomWallpaperEffect, maximumWidth: number,
  asciiLayout?: CustomWallpaper['asciiLayout']
): (HomeThemePreview & { ready: Promise<boolean> }) | null {
  const canvas = doc.createElement('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) return null
  canvas.dataset.customWallpaperEffect = effect
  const picture = doc.createElement('img')
  let lightField = effect === 'glow' ? canvas2d(doc, 360, 203, true) : undefined
  let light: ReturnType<typeof inspectLight> | undefined
  let styledMotion: ReturnType<typeof createStyledWallpaperMotion> | undefined
  let artwork: HTMLImageElement | HTMLCanvasElement = picture
  let lightArtwork: HTMLCanvasElement | undefined
  let lightBackdrop = '#eef2f7'
  let artworkWidth = 0, artworkHeight = 0
  let disposed = false, elapsed = 0, dark = true
  const paint = () => {
    const w = canvas.width, h = canvas.height
    if (!light) {
      ctx.fillStyle = dark ? '#141920' : '#eef2f7'
      ctx.fillRect(0, 0, w, h)
      return
    }

    const time = elapsed * (effect === 'drift' ? 2.1 : 3.4)
    const x = .70 * Math.sin(time * .146 - .6) + .30 * Math.sin(time * .071 + 1.7)
    const y = .68 * Math.sin(time * .106 + 1.1) + .32 * Math.sin(time * .058 - .7)
    const breath = .5 + .5 * Math.sin(time * .118 + .8)
    const { naturalWidth, naturalHeight } = picture
    const radius = Math.max(w, h)
    const { layer } = light
    if (!dark && !styledMotion && !lightArtwork) {
      lightArtwork = createLightArtwork(doc, artwork, artworkWidth, artworkHeight, effect)
      if (effect === 'ascii') {
        const corner = lightArtwork.getContext('2d')!.getImageData(0, 0, 1, 1).data
        lightBackdrop = `rgb(${corner[0]},${corner[1]},${corner[2]})`
      }
    }
    const base = !dark && lightArtwork ? lightArtwork : artwork
    if (styledMotion) {
      styledMotion(ctx, elapsed, dark)
    } else if (effect === 'drift') {
      cover(ctx, base, naturalWidth, naturalHeight, w, h, 1.088 + breath * .022, w * x * .038, h * y * .021)
      cover(ctx, layer, layer.width, layer.height, w, h, 1.110 + breath * .022, w * x * .051, h * y * .030)
      ctx.globalCompositeOperation = dark ? 'screen' : 'multiply'
      brushLight(ctx, (light.x + x * .13) * w, (light.y + y * .06) * h, radius * .56, radius * .20,
        -.32, light.rgb, .052 + breath * .073)
    } else if (effect === 'glow' && lightField) {
      cover(ctx, base, naturalWidth, naturalHeight, w, h, 1.012, 0, 0)
      ctx.globalCompositeOperation = dark ? 'screen' : 'multiply'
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
      // Keep the artwork still and confine moving light to the ink of the glyphs.
      ctx.fillStyle = dark ? light.backdrop : lightBackdrop
      ctx.fillRect(0, 0, w, h)
      drawAsciiField(ctx, base, artworkWidth, artworkHeight)
      const { canvas: field, context } = lightField
      const fw = field.width, fh = field.height
      context.clearRect(0, 0, fw, fh)
      paintAsciiLight(context, elapsed, light, dark)
      context.globalCompositeOperation = 'destination-in'
      cover(context, layer, layer.width, layer.height, fw, fh)
      context.globalCompositeOperation = 'source-over'
      ctx.globalCompositeOperation = 'screen'
      drawAsciiField(ctx, field, artworkWidth, artworkHeight)
    }
    ctx.globalCompositeOperation = 'source-over'

    if (dark) {
      const vignette = ctx.createRadialGradient(w * .50, h * .46, radius * .22, w * .50, h * .46, radius * .78)
      vignette.addColorStop(0, 'transparent')
      vignette.addColorStop(1, 'rgba(7,12,23,.38)')
      ctx.fillStyle = vignette
      ctx.fillRect(0, 0, w, h)
    }
    const opacity = effect === 'ascii' ? (dark ? .47 : .27) : styledMotion ? (dark ? .34 : .28) : dark
      ? clamp(.11 + (light.center - .31) * .52, .08, .37)
      : clamp(.19 + (.81 - light.center) * .68, .14, .60)
    const underlay = dark ? '13,17,23' : '247,249,253'
    const centerY = h * (effect === 'ascii' ? .48 : .51)
    const veil = ctx.createRadialGradient(w * .5, centerY, 0, w * .5, centerY,
      radius * (effect === 'ascii' ? .46 : .57))
    veil.addColorStop(0, `rgba(${underlay},${opacity})`)
    veil.addColorStop(.52, `rgba(${underlay},${opacity * .7})`)
    veil.addColorStop(1, `rgba(${underlay},${opacity * .13})`)
    ctx.fillStyle = veil
    ctx.fillRect(0, 0, w, h)
  }
  picture.src = source
  const ready = picture.decode().then(() => {
    if (disposed) return false
    artworkWidth = picture.naturalWidth
    artworkHeight = picture.naturalHeight
    if (effect === 'ascii' && asciiLayout !== currentAsciiLayout) {
      artwork = paintAsciiArtwork(doc, picture, outputWidth, outputHeight, true)
      artworkWidth = outputWidth
      artworkHeight = outputHeight
    }
    light = inspectLight(doc, artwork, artworkWidth, artworkHeight, effect, maximumWidth)
    if (isStyledWallpaperEffect(effect)) styledMotion = createStyledWallpaperMotion(doc, picture, effect)
    if (effect === 'ascii') lightField = canvas2d(doc, light.layer.width, light.layer.height, true)
    paint()
    return true
  }).catch(() => false)

  return {
    canvas,
    ready,
    resize(width, height) {
      const pixelRatio = Math.min(2, doc.defaultView?.devicePixelRatio ?? 1)
      const scale = Math.min(pixelRatio, maximumWidth / Math.max(width, height))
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
      styledMotion = undefined
      lightArtwork = undefined
      picture.removeAttribute('src')
    }
  }
}
