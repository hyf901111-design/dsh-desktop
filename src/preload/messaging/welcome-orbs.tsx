import React, { useEffect, useRef } from 'react'

const width = 360
const height = 104
const track = 346
const blendWidth = 26
const edgeFadeWidth = 68
const opacity = 0.72
const cellWidth = 5
const cellHeight = 7
const asciiRamp = '.:-=+*#%@'
const orbs = [
  { offset: 0, radius: 30, shade: 18, silver: 207 },
  { offset: 65, radius: 22, shade: 14, silver: 183 },
  { offset: 112, radius: 14, shade: 21, silver: 169 },
  { offset: 152, radius: 12, shade: 24, silver: 191 },
  { offset: 198, radius: 19, shade: 17, silver: 195 },
  { offset: 267, radius: 29, shade: 13, silver: 203 },
]

const clamp = (value: number) => Math.max(0, Math.min(1, value))

function renderOrbs(context: CanvasRenderingContext2D, time: number) {
  const visible = orbs.flatMap((orb, index) => {
    const phase = 0.4 + index * 1.74
    const turn = time * 1.2 + phase
    const travel = 34 + orb.offset + time * 24 + Math.sin(time * 0.94 + phase) * 9
    const wrapped = travel % track
    const y = height / 2 + Math.sin(time * 1.03 + phase) * 6 + Math.cos(time * 0.48 + phase) * 3
    const radius = orb.radius * (1 + Math.sin(time * 1.37 + phase) * 0.045)
    return [wrapped - track, wrapped, wrapped + track]
      .filter(x => x + radius + blendWidth > 0 && x - radius - blendWidth < width)
      .map(x => ({ ...orb, x, y, radius, lightX: -0.38 + Math.cos(turn) * 0.26, lightY: -0.59 + Math.sin(turn) * 0.23 }))
  }).sort((left, right) => left.x - right.x)

  context.clearRect(0, 0, width, height)
  for (let x = cellWidth / 2; x < width; x += cellWidth) {
    const edge = clamp(Math.min(x, width - x) / edgeFadeWidth)
    const fade = edge * edge * (3 - 2 * edge)
    const nearby = visible.filter(orb => Math.abs(x - orb.x) < orb.radius + blendWidth)
    for (let y = cellHeight / 2; y < height; y += cellHeight) {
      let distance = blendWidth
      let gray = 0
      for (const orb of nearby) {
        const dx = (x - orb.x) / orb.radius
        const dy = (y - orb.y) / orb.radius
        const radial = dx * dx + dy * dy
        const rim = (Math.sqrt(radial) - 1) * orb.radius
        if (rim >= distance + blendWidth) continue

        // A smooth union bends two approaching outlines into a single liquid neck.
        const mix = clamp(0.5 + (distance - rim) / (2 * blendWidth))
        distance += (rim - distance) * mix - blendWidth * mix * (1 - mix)

        const glintX = dx - orb.lightX
        const glintY = dy - orb.lightY
        const glint = clamp(1 - (glintX * glintX + glintY * glintY) * 1.1)
        const light = clamp(0.53 + dx * orb.lightX * 0.48 + dy * orb.lightY * 0.48 - radial * 0.13 + glint * 0.29)
        const tone = orb.shade + (orb.silver - orb.shade) * light * light
        gray += (tone - gray) * mix
      }
      const coverage = clamp(0.5 - distance / cellWidth)
      if (coverage < 0.12) continue
      const brightness = clamp(gray / 154)
      const depth = clamp(-distance / 23)
      const density = clamp(brightness * (0.48 + coverage * 0.52) + depth * 0.16)
      const glyph = asciiRamp.charAt(Math.round(density * (asciiRamp.length - 1)))
      context.globalAlpha = opacity * fade * coverage * (0.55 + brightness * 0.45)
      context.fillText(glyph, x, y)
    }
  }
  context.globalAlpha = 1
}

export function WelcomeOrbs() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const surface = canvas.current
    const context = surface?.getContext('2d')
    const doc = surface?.ownerDocument
    const win = doc?.defaultView
    if (!surface || !context || !doc || !win) return

    const pixelRatio = Math.min(win.devicePixelRatio || 1, 2)
    surface.width = Math.round(width * pixelRatio)
    surface.height = Math.round(height * pixelRatio)
    context.scale(surface.width / width, surface.height / height)
    context.font = '8px ui-monospace, SFMono-Regular, Menlo, monospace'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    const reducedMotion = win.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = false
    let frame: number | undefined
    let previous: number | undefined
    let time = 0

    const draw = () => {
      context.fillStyle = win.getComputedStyle(surface).color
      renderOrbs(context, time)
    }

    const stop = () => {
      if (frame !== undefined) win.cancelAnimationFrame(frame)
      frame = undefined
      previous = undefined
    }

    const tick = (now: number) => {
      if (previous === undefined || now - previous >= 16) {
        if (previous !== undefined) time += Math.min(now - previous, 48) / 1000
        previous = now
        draw()
      }
      frame = win.requestAnimationFrame(tick)
    }

    const sync = () => {
      if (!visible || doc.hidden || reducedMotion.matches) {
        stop()
        if (visible && !doc.hidden) draw()
      } else if (frame === undefined) {
        frame = win.requestAnimationFrame(tick)
      }
    }

    const observer = new win.IntersectionObserver(entries => {
      visible = entries.at(-1)?.isIntersecting ?? false
      sync()
    })
    observer.observe(surface)
    doc.addEventListener('visibilitychange', sync)
    reducedMotion.addEventListener('change', sync)
    return () => {
      stop()
      observer.disconnect()
      doc.removeEventListener('visibilitychange', sync)
      reducedMotion.removeEventListener('change', sync)
    }
  }, [])

  return <canvas ref={canvas} className="im-welcome-orbs" aria-hidden="true" width={width} height={height}
    style={{ display: 'block', flexShrink: 0, width: `min(100%, ${width}px)`, height: 'auto', marginBottom: 8,
      color: 'light-dark(#515151, #c5c5c5)', pointerEvents: 'none' }} />
}
