import type { StyledWallpaperEffect } from '../shared/custom-home-wallpaper'
import { brushLight, canvas2d, cover, ease, luminance, scatter } from './wallpaper-canvas'

function sampleArtwork(doc: Document, picture: CanvasImageSource, ratio: number) {
  const width = 512, height = Math.max(1, Math.round(width / ratio))
  const { canvas, context } = canvas2d(doc, width, height, true)
  context.imageSmoothingQuality = 'high'
  context.drawImage(picture, 0, 0, width, height)
  const pixels = context.getImageData(0, 0, width, height).data
  const tones = new Float32Array(width * height)
  for (let i = 0; i < tones.length; i++) tones[i] = luminance(pixels, i * 4)
  return { canvas, context, pixels, tones, width, height }
}

function contourMask(sample: ReturnType<typeof sampleArtwork>) {
  const { canvas, tones, width, height } = sample
  const matte = canvas2d(canvas.ownerDocument, width, height, true)
  const mask = matte.context.createImageData(width, height)
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x
      const dx = tones[i + 1]! - tones[i - 1]!
      const dy = tones[i + width]! - tones[i - width]!
      mask.data[i * 4 + 3] = 255 * ease(.026, .16, Math.hypot(dx, dy))
    }
  }
  matte.context.putImageData(mask, 0, 0)
  return matte.canvas
}

export function gradeStyledWallpaper(ctx: CanvasRenderingContext2D, effect: StyledWallpaperEffect): void {
  const { canvas } = ctx
  const { width, height, ownerDocument: doc } = canvas
  const contours = effect === 'neon' ? contourMask(sampleArtwork(doc, canvas, width / height)) : undefined
  const frame = ctx.getImageData(0, 0, width, height)
  const pixels = frame.data
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const tone = luminance(pixels, offset)
    const original = tone * 255
    if (effect === 'ink') {
      const wash = .65 * ease(.075, .79, tone) + tone * .35
      const grain = (scatter(offset) - .5) * 5
      const value = 10 + 186 * wash + grain
      pixels[offset] = value * .83 + (pixels[offset]! - original) * .13
      pixels[offset + 1] = value * .97 + 5 * wash
      pixels[offset + 2] = value + 13 * (1 - wash)
    } else if (effect === 'neon') {
      const value = 8 + 116 * tone ** 1.18
      pixels[offset] = value * .74 + (pixels[offset]! - original) * .25
      pixels[offset + 1] = value + (pixels[offset + 1]! - original) * .47
      pixels[offset + 2] = value * 1.28 + 12 + (pixels[offset + 2]! - original) * .47
    } else {
      const value = 7 + 158 * (.33 * tone + .67 * ease(.06, .88, tone))
      pixels[offset] = value + (pixels[offset]! - original) * .66 + 12 * tone
      pixels[offset + 1] = value * .95 + (pixels[offset + 1]! - original) * .58
      pixels[offset + 2] = value + 24 * (1 - tone) + (pixels[offset + 2]! - original) * .50
    }
  }
  ctx.putImageData(frame, 0, 0)
  if (effect === 'ink') {
    const wash = canvas2d(doc, 1024, Math.round(1024 * height / width))
    wash.context.filter = 'blur(3px)'
    wash.context.drawImage(canvas, 0, 0, wash.canvas.width, wash.canvas.height)
    ctx.save()
    ctx.globalAlpha = .62
    ctx.drawImage(wash.canvas, 0, 0, width, height)
    ctx.restore()
  }
  if (!contours) return

  const { canvas: stroke, context } = canvas2d(doc, contours.width, contours.height, true)
  const colors = context.createLinearGradient(0, stroke.height * .2, stroke.width, stroke.height * .85)
  colors.addColorStop(0, '#41d8f3')
  colors.addColorStop(.53, '#657fea')
  colors.addColorStop(1, '#f58acb')
  context.fillStyle = colors
  context.fillRect(0, 0, stroke.width, stroke.height)
  context.globalCompositeOperation = 'destination-in'
  context.drawImage(contours, 0, 0)
  ctx.save()
  ctx.globalCompositeOperation = 'screen'
  ctx.globalAlpha = .37
  ctx.filter = 'blur(10px)'
  ctx.drawImage(stroke, 0, 0, width, height)
  ctx.filter = 'none'
  ctx.globalAlpha = .58
  ctx.drawImage(stroke, 0, 0, width, height)
  ctx.restore()
}

type Motion = (context: CanvasRenderingContext2D, phase: number, dark: boolean) => void

function flowingLight(doc: Document, sample: ReturnType<typeof sampleArtwork>, neon: boolean): Motion {
  const { width, height, tones } = sample
  const field = canvas2d(doc, width, height, true)
  let mask: HTMLCanvasElement
  if (neon) {
    mask = contourMask(sample)
  } else {
    const ink = canvas2d(doc, width, height, true)
    const texture = ink.context.createImageData(width, height)
    for (let i = 0; i < tones.length; i++) {
      const tone = tones[i]!
      texture.data[i * 4 + 3] = 255 * ease(.07, .30, tone) * (1 - .74 * ease(.46, .85, tone))
    }
    ink.context.putImageData(texture, 0, 0)
    mask = canvas2d(doc, width, height, true).canvas
    const blurred = mask.getContext('2d')!
    blurred.filter = 'blur(8px)'
    blurred.drawImage(ink.canvas, 0, 0)
  }

  return (target, phase, dark) => {
    const { context } = field
    const x = (.5 + .39 * Math.sin(phase + .30)) * width
    const y = (.43 + .19 * Math.sin(phase * 2 - .4)) * height
    context.clearRect(0, 0, width, height)
    if (neon) {
      brushLight(context, x, y, width * .41, height * .75, -.43,
        dark ? '110,236,255' : '32,137,209', .97)
      brushLight(context, width - x, height * .64, width * .48, height * .64, .50,
        dark ? '236,116,224' : '167,63,174', .81)
    } else {
      brushLight(context, x, y, width * .65, height * .51, -.36,
        dark ? '91,161,147' : '100,128,120', .64)
      brushLight(context, width - x * .83, height * .71 - y * .33, width * .53, height * .60, .28,
        dark ? '115,113,199' : '111,119,171', .52)
    }
    context.globalCompositeOperation = 'destination-in'
    context.drawImage(mask, 0, 0)
    context.globalCompositeOperation = 'source-over'
    target.globalCompositeOperation = dark ? 'screen' : 'multiply'
    cover(target, field.canvas, width, height, target.canvas.width, target.canvas.height)
  }
}

function floatingDust(sample: ReturnType<typeof sampleArtwork>): Motion {
  const { width, height, tones, pixels } = sample
  const particles: { u: number; v: number; phase: number; reach: number; radius: number; strength: number; color: string }[] = []
  for (let i = 0; i < 840 && particles.length < 180; i++) {
    const seed = i * 7
    const u = scatter(seed), v = scatter(seed + 1)
    const index = Math.floor(v * height) * width + Math.floor(u * width)
    const strength = ease(.06, .54, tones[index]!)
    if (scatter(seed + 2) > .04 + .66 * strength) continue
    const offset = index * 4
    const tint = (channel: number) => Math.round(130 + .47 * pixels[offset + channel]!)
    particles.push({
      u, v, phase: scatter(seed + 3) * 2 * Math.PI, reach: .009 + scatter(seed + 4) * .046,
      radius: .0011 + scatter(seed + 5) * .0020, strength: .36 + .64 * strength,
      color: `rgb(${tint(0)},${tint(1)},${tint(2)})`
    })
  }
  return (target, phase, dark) => {
    const { width: w, height: h } = target.canvas
    const fit = Math.max(w / width, h / height)
    const fieldWidth = width * fit, fieldHeight = height * fit
    const left = (w - fieldWidth) / 2, top = (h - fieldHeight) / 2
    target.globalCompositeOperation = dark ? 'screen' : 'multiply'
    brushLight(target, w * (.54 + .21 * Math.sin(phase)), h * (.50 + .13 * Math.cos(phase)),
      w * .57, h * .43, -.48, dark ? '123,129,222' : '132,154,199', dark ? .24 : .17)
    for (const dust of particles) {
      const drift = phase + dust.phase
      const x = left + fieldWidth * (dust.u + dust.reach * Math.sin(drift))
      const y = top + fieldHeight * (dust.v + .58 * dust.reach * Math.sin(drift + 1.1))
      const pulse = .25 + .75 * (.5 + .5 * Math.cos(drift * 2)) ** 2
      const r = Math.min(w, h) * dust.radius
      target.fillStyle = dark ? dust.color : '#536b95'
      target.globalAlpha = .21 * pulse * dust.strength
      target.beginPath()
      target.arc(x, y, r * 2.4, 0, 2 * Math.PI)
      target.fill()
      target.globalAlpha = .89 * pulse * dust.strength
      target.beginPath()
      target.arc(x, y, r, 0, 2 * Math.PI)
      target.fill()
    }
    target.globalAlpha = 1
  }
}

export function createStyledWallpaperMotion(doc: Document, picture: HTMLImageElement, effect: StyledWallpaperEffect) {
  const { naturalWidth: width, naturalHeight: height } = picture
  const sample = sampleArtwork(doc, picture, width / height)
  const motion = effect === 'stardust' ? floatingDust(sample) : flowingLight(doc, sample, effect === 'neon')
  let paper: HTMLCanvasElement | undefined
  return (ctx: CanvasRenderingContext2D, seconds: number, dark: boolean) => {
    const { width: w, height: h } = ctx.canvas
    if (effect === 'ink' && !dark && !paper) {
      const pale = canvas2d(doc, width, height)
      pale.context.filter = 'invert(1) hue-rotate(180deg) saturate(.48) sepia(.13)'
      pale.context.drawImage(picture, 0, 0)
      paper = pale.canvas
    }
    if (!dark && effect !== 'ink') {
      ctx.fillStyle = '#eef1f7'
      ctx.fillRect(0, 0, w, h)
      ctx.globalAlpha = .31
    }
    cover(ctx, dark ? picture : paper ?? picture, width, height, w, h)
    ctx.globalAlpha = 1
    motion(ctx, (seconds % 16) * Math.PI * 2 / 16, dark)
  }
}
