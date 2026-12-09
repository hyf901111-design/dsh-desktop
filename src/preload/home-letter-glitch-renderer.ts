import type { HomeThemePoint, HomeThemeRenderer } from './home-theme-renderer'
import {
  canvasWallpaperBackground, createCanvasWallpaper, wallpaperNoise,
  type CanvasWallpaperOptions, type CanvasWallpaperView
} from './home-canvas-wallpaper'

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*+=<>?/{}[];:.-_'

/** A dim character grid with short color glitches, inspired by the public Letter Glitch preview. */
export function createLetterGlitchRenderer(canvas: HTMLCanvasElement, options: CanvasWallpaperOptions): HomeThemeRenderer | null {
  return createCanvasWallpaper(canvas, options, (ctx, preview) => {
    const resting = canvas.ownerDocument.createElement('canvas')
    const base = resting.getContext('2d')
    if (!base) return null
    let lastView: CanvasWallpaperView | undefined
    let lastMode: boolean | undefined
    let columns = 0, rows = 0, cellWidth = 0, cellHeight = 0
    let left = 0, top = 0, font = ''
    let pointer: HomeThemePoint | null = null
    let tear: { position: HomeThemePoint; time: number } | undefined
    let lastTime = 0

    function configureText(context: CanvasRenderingContext2D) {
      context.font = font
      context.textAlign = 'center'
      context.textBaseline = 'middle'
    }

    function glyph(seed: number) {
      return GLYPHS[Math.floor(wallpaperNoise(seed) * GLYPHS.length)]!
    }

    function prepare(view: CanvasWallpaperView, dark: boolean) {
      if (view === lastView && dark === lastMode) return
      lastView = view
      lastMode = dark
      const size = preview ? Math.max(6, Math.min(12, view.width / 27)) : 17
      columns = Math.max(1, Math.ceil(view.width / size))
      rows = Math.max(1, Math.ceil(view.height / (size * 1.18)))
      cellWidth = size
      cellHeight = size * 1.18
      left = (view.width - columns * cellWidth) / 2
      top = (view.height - rows * cellHeight) / 2
      font = `500 ${size * .67}px Menlo, Consolas, monospace`
      resting.width = canvas.width
      resting.height = canvas.height
      base!.setTransform(resting.width / view.width, 0, 0, resting.height / view.height, 0, 0)
      configureText(base!)
      base!.fillStyle = dark ? '#edeaf1' : '#34313b'
      for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
        const key = (row * columns + column) * 5 + 23
        const grain = wallpaperNoise(key)
        if (grain < .12) continue
        base!.globalAlpha = .055 + grain * .095
        base!.fillText(glyph(key + 1), left + (column + .5) * cellWidth, top + (row + .5) * cellHeight)
      }
    }

    return {
      interact(position, ripple) {
        pointer = position
        if (ripple && position) tear = { position, time: lastTime }
      },
      draw(view, seconds, dark) {
        lastTime = seconds
        prepare(view, dark)
        ctx.drawImage(resting, 0, 0, view.width, view.height)
        configureText(ctx)
        const muted = dark ? '#edeaf1' : '#34313b'
        const accent = dark ? '#69e2b0' : '#168363'

        function glitch(column: number, row: number, seed: number, strength: number) {
          const x = left + column * cellWidth, y = top + row * cellHeight
          ctx.globalAlpha = 1
          ctx.fillStyle = canvasWallpaperBackground(dark)
          ctx.fillRect(x, y, cellWidth, cellHeight)
          ctx.fillStyle = wallpaperNoise(seed + 2) < .38 ? muted : accent
          ctx.globalAlpha = .10 + strength * .72
          ctx.fillText(glyph(seed + 1), x + cellWidth * .5, y + cellHeight * .5)
        }

        const pulseCount = Math.max(7, Math.round(columns * rows / 95))
        for (let index = 0; index < pulseCount; index++) {
          const clock = seconds * 1.42 + index * .371 + .31
          const beat = Math.floor(clock)
          const phase = clock - beat
          const strength = Math.sin(phase * Math.PI) ** 2
          if (strength < .1) continue
          const key = index * 11939 + beat * 137 + 31
          const column = Math.floor(wallpaperNoise(key) * columns)
          const row = Math.floor(wallpaperNoise(key + 5) * rows)
          const width = 1 + Math.floor(wallpaperNoise(key + 9) ** 3 * 6)
          for (let step = 0; step < width && column + step < columns; step++) {
            glitch(column + step, row, key + step * 3, strength * (1 - step / (width + 1)))
          }
        }

        const tick = Math.floor(seconds * 11)
        if (pointer) {
          const x = (pointer[0] + 1) * view.width / 2, y = (1 - pointer[1]) * view.height / 2
          const column = Math.floor((x - left) / cellWidth), row = Math.floor((y - top) / cellHeight)
          for (let dy = -4; dy <= 4; dy++) for (let dx = -6; dx <= 6; dx++) {
            const col = column + dx, line = row + dy
            if (col < 0 || col >= columns || line < 0 || line >= rows) continue
            const strength = Math.max(0, 1 - Math.hypot(dx / 6, dy / 4))
            const key = (line * columns + col) * 37 + tick * 13
            if (wallpaperNoise(key) < strength * .36) glitch(col, line, key, strength * .86)
          }
        }

        if (tear) {
          const age = seconds - tear.time
          if (age >= 1.05) tear = undefined
          else {
            const row = Math.floor((1 - tear.position[1]) * rows / 2)
            const column = Math.floor((1 + tear.position[0]) * columns / 2)
            const spread = Math.round(3 + age * 12)
            for (let line = Math.max(0, row - 1); line <= Math.min(row + 1, rows - 1); line++) {
              for (let col = Math.max(0, column - spread); col <= Math.min(column + spread, columns - 1); col++) {
                const strength = (1 - age / 1.05) * (1 - Math.abs(col - column) / (spread + 1))
                if (strength > .08) glitch(col, line, (line * columns + col) * 85 + tick * 101, strength)
              }
            }
          }
        }
      },
      dispose() { resting.width = resting.height = 1 }
    }
  })
}
