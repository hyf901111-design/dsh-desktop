import type { CustomWallpaperEffect } from '../shared/custom-home-wallpaper'

const pastelPhoto = 'saturate(.84) invert(1) brightness(.27) invert(1)'
export const wallpaperLightFilters: Record<CustomWallpaperEffect, string> = {
  ascii: 'invert(1) hue-rotate(180deg) saturate(.75)',
  ink: 'invert(1) hue-rotate(180deg) saturate(.48) sepia(.13)',
  neon: pastelPhoto,
  stardust: pastelPhoto,
  glow: pastelPhoto,
  drift: pastelPhoto
}

export function canvas2d(doc: Document, width: number, height: number, alpha = false) {
  const canvas = doc.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha })
  if (!context) throw Error('Canvas unavailable')
  return { canvas, context }
}

export function createLightArtwork(
  doc: Document, source: CanvasImageSource, width: number, height: number, effect: CustomWallpaperEffect
) {
  const { canvas, context } = canvas2d(doc, width, height)
  context.filter = wallpaperLightFilters[effect]
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

export function cover(
  ctx: CanvasRenderingContext2D, source: CanvasImageSource, sw: number, sh: number,
  width: number, height: number, zoom = 1, x = 0, y = 0
): void {
  const ratio = Math.max(width / sw, height / sh) * zoom
  const w = sw * ratio, h = sh * ratio
  ctx.drawImage(source, (width - w) / 2 + x, (height - h) / 2 + y, w, h)
}

export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

export function ease(min: number, max: number, value: number) {
  const t = clamp((value - min) / (max - min), 0, 1)
  return t * t * (3 - 2 * t)
}

export function luminance(pixels: Uint8ClampedArray, offset: number): number {
  return (.2126 * pixels[offset]! + .7152 * pixels[offset + 1]! + .0722 * pixels[offset + 2]!) / 255
}

// Stable offsets let glyphs break alignment without flickering during motion.
export function scatter(index: number): number {
  let value = Math.imul(index ^ 0x9e3779b9, 0x45d9f3b)
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  return ((value ^ (value >>> 16)) >>> 0) / 0x100000000
}

export function brushLight(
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
