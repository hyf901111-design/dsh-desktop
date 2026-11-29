import type { HomeThemePoint, HomeThemeRenderer } from './home-theme-renderer'
import { createCanvasWallpaper, wallpaperNoise, type CanvasWallpaperOptions } from './home-canvas-wallpaper'

const COLORS = {
  dark: ['249,246,236', '231,235,255', '232,247,250'],
  light: ['37,40,47', '46,42,63', '34,49,54']
}
const STAR_LIMIT = 920

function starSprite(doc: Document, color: string, flare: boolean): HTMLCanvasElement {
  const sprite = doc.createElement('canvas')
  sprite.width = sprite.height = 96
  const ctx = sprite.getContext('2d')!
  ctx.translate(48, 48)
  const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, 30)
  glow.addColorStop(0, `rgba(${color},1)`)
  glow.addColorStop(.09, `rgba(${color},.88)`)
  glow.addColorStop(.19, `rgba(${color},.37)`)
  glow.addColorStop(.43, `rgba(${color},.105)`)
  glow.addColorStop(1, `rgba(${color},0)`)
  ctx.fillStyle = glow
  ctx.fillRect(-48, -48, 96, 96)
  if (flare) {
    const ray = ctx.createLinearGradient(-44, 0, 44, 0)
    ray.addColorStop(0, `rgba(${color},0)`)
    ray.addColorStop(.5, `rgba(${color},.54)`)
    ray.addColorStop(1, `rgba(${color},0)`)
    ctx.fillStyle = ray
    ctx.rotate(-.29)
    ctx.fillRect(-44, -.65, 88, 1.3)
    ctx.rotate(Math.PI / 2)
    ctx.fillRect(-44, -.65, 88, 1.3)
  }
  return sprite
}

/** Perspective starflight inspired by the public Galaxy preview. */
export function createGalaxyRenderer(canvas: HTMLCanvasElement, options: CanvasWallpaperOptions): HomeThemeRenderer | null {
  return createCanvasWallpaper(canvas, options, (ctx, preview) => {
    const stars = Array.from({ length: STAR_LIMIT }, (_, index) => {
      const key = index * 17 + 53
      return {
        x: wallpaperNoise(key) * 2 - 1,
        y: wallpaperNoise(key + 1) * 2 - 1,
        phase: wallpaperNoise(key + 2),
        weight: wallpaperNoise(key + 3),
        rhythm: wallpaperNoise(key + 4),
        color: index % 3
      }
    })
    const palettes = new Map<boolean, HTMLCanvasElement[]>()
    let cursor: HomeThemePoint | null = null
    let lastTime = 0, warpStarted = -Infinity, warpOffset = 0
    const warpTravel = (seconds: number) => .3 * (1 - Math.exp(-Math.max(0, seconds - warpStarted) * 2.3))
    // Before a first click, the starfield has only its continuous ambient drift.
    const warpAt = (seconds: number) => Number.isFinite(warpStarted) ? warpTravel(seconds) : 0

    return {
      interact(position, ripple) {
        cursor = position
        if (ripple && position) {
          warpOffset += warpAt(lastTime)
          warpStarted = lastTime
        }
      },
      draw({ width, height }, seconds, dark) {
        lastTime = seconds
        let sprites = palettes.get(dark)
        if (!sprites) {
          sprites = COLORS[dark ? 'dark' : 'light'].flatMap(color => [
            starSprite(canvas.ownerDocument, color, false), starSprite(canvas.ownerDocument, color, true)
          ])
          palettes.set(dark, sprites)
        }
        const centerX = width / 2, centerY = height / 2
        const unit = Math.min(width, height)
        const radius = unit * .24
        const aimX = cursor ? (cursor[0] + 1) * centerX : 0
        const aimY = cursor ? (1 - cursor[1]) * centerY : 0
        const travel = seconds * .071 + warpOffset + warpAt(seconds)
        const warp = Math.exp(-Math.max(0, seconds - warpStarted) * 3)
        const turn = Math.sin(seconds * .18) * .11
        const sin = Math.sin(turn), cos = Math.cos(turn)
        const count = Math.min(STAR_LIMIT, Math.max(preview ? 76 : 240, Math.round(width * height / (preview ? 145 : 960))))
        const spriteScale = preview ? .69 : 1

        for (let index = 0; index < count; index++) {
          const star = stars[index]!
          const phase = star.phase + travel
          const life = phase - Math.floor(phase)
          const depth = 1.13 - life * .80
          const xPlane = star.x * centerX, yPlane = star.y * centerY
          let x = centerX + (xPlane * cos - yPlane * sin) / depth
          let y = centerY + (xPlane * sin + yPlane * cos) / depth
          if (cursor) {
            const dx = x - aimX, dy = y - aimY
            const distance = Math.hypot(dx, dy)
            const force = Math.max(0, 1 - distance / radius)
            const push = force * force * radius * .36 / Math.max(1, distance)
            x += dx * push
            y += dy * push
          }
          const flare = star.weight >= .88
          const size = (3.1 + star.weight ** 3.8 * 24 + (flare ? 17 : 0)) * spriteScale / Math.sqrt(depth)
          if (x < -size || x > width + size || y < -size || y > height + size) continue
          const twinkle = .72 + .28 * Math.sin(seconds * (1.15 + star.rhythm * 2.6) + star.phase * 27)
          const fade = Math.min(1, life * 9, (1 - life) * 8)
          ctx.globalAlpha = fade * twinkle * (.45 + star.weight * .5)
          const sprite = sprites[star.color * 2 + Number(flare)]!
          if (warp > .04) {
            const length = size * (1 + warp * (1.45 + Math.hypot(x - centerX, y - centerY) / unit))
            ctx.save()
            ctx.translate(x, y)
            ctx.rotate(Math.atan2(y - centerY, x - centerX))
            ctx.drawImage(sprite, -length / 2, -size / 2, length, size)
            ctx.restore()
          } else {
            ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size)
          }
        }
      },
      dispose() { palettes.clear() }
    }
  })
}
