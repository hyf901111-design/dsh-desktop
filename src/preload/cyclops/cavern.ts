import { approach, clamp, smooth, type CaveGame } from './game'
import { traveler } from './traveler'

type Context = CanvasRenderingContext2D
const ink = '#000',
  paper = '#fff'
const { sin, cos, round, abs, min, max, PI } = Math
// All rock faces use the same pattern across frames and resizes.
function grain(i: number) {
  let n = Math.imul(i + 112, 0x45d9f3b)
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function mark(c: Context, x: number, y: number, w = 1, h = 1) {
  c.fillRect(round(x), round(y), max(1, round(w)), max(1, round(h)))
}
function polygon(c: Context, fill: string, points: number[]) {
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i]!, points[i + 1]!)
  c.closePath()
  c.fillStyle = fill
  c.fill()
}
function stone(c: Context, x: number, y: number, r: number, seed: number) {
  const h = r * (0.33 + 0.5 * grain(seed))
  polygon(c, paper, [
    x - r,
    y,
    x - r * 0.83,
    y - h * 0.47,
    x - r * 0.26,
    y - h,
    x + r * 0.6,
    y - h * 0.82,
    x + r,
    y,
    x,
    y + r * 0.12
  ])
  polygon(c, ink, [
    x - r,
    y - 1,
    x - r * 0.83,
    y - h * 0.48,
    x - r * 0.26,
    y - h,
    x + r * 0.6,
    y - h * 0.82,
    x + r * 0.2,
    y - h * 0.63,
    x - r * 0.45,
    y - h * 0.54
  ])
  for (let i = 0; i < r * 0.55; i++) {
    const a = grain(seed + i)
    mark(c, x + r * (0.57 - a * 0.64), y - h * (0.76 - grain(seed + i + 12) * 0.47), r * 0.06)
  }
}
function wall(c: Context, width: number, h: number, seed: number) {
  // Extend the cave outwards with faceted columns. Bound each facet by
  // the ceiling height so the edges never grow across the actors in a wide pane.
  const depth = min(width * 0.8, h * 0.22)
  const rows = 9
  const cols = Math.ceil(width / depth)
  c.fillStyle = paper
  c.fillRect(0, 0, max(0, width - depth * 0.2), h)
  for (let j = cols - 1; j >= 0; j--) {
    const left = width - (j + 1) * depth
    for (let i = -1; i <= rows; i++) {
      const k = seed + 137 * j + 23 * i
      const d = h / rows
      const y = d * (i + grain(k) * 0.35)
      const x = left + depth * (0.86 + 0.34 * grain(k + 1) + 0.12 * cos(i * 1.3))
      const inset = depth * (0.2 + 0.45 * grain(k + 2))
      polygon(c, paper, [
        left,
        y - d,
        x - inset * 0.8,
        y - d * 0.73,
        x,
        y - d * 0.23,
        x - inset * 0.32,
        y + d * 0.65,
        left,
        y + d
      ])
      polygon(c, ink, [
        x - inset,
        y - d * 0.81,
        x - 2,
        y - d * 0.25,
        x - inset * 0.33,
        y + d * 0.32,
        x - inset * 0.18 - 2,
        y - d * 0.23,
        x - inset,
        y - d * 0.72
      ])
      c.fillStyle = ink
      for (let n = 0; n < 72; n++) {
        const u = grain(k * 17 + n)
        const t = grain(k * 29 + n)
        const offset = t * t * 0.85 + 0.26 * u
        mark(c, x - 1 - offset * inset, y + d * (u - 0.22 - offset * 0.54), 1, (1 - t) * 2.5)
      }
    }
  }
}
function roof(c: Context, w: number, h: number) {
  for (let i = 0; i < 43; i++) {
    const x = ((i + grain(i)) * w) / 43
    const len = (0.03 + 0.12 * grain(i + 90)) * h * (0.3 + abs(x / w - 0.5))
    const d = w / 39
    polygon(c, paper, [x - d, -1, x + d, -1, x + d * 0.25, len * 0.32, x, len, x - d * 0.41, len * 0.43])
    polygon(c, ink, [x + d * 0.5, 0, x + d * 0.38, len * 0.14, x, len, x + d * 0.12, len * 0.2])
  }
}
function floor(c: Context, w: number, h: number, ground: number, v: number) {
  c.fillStyle = paper
  c.fillRect(0, ground, w, h - ground + 2)
  // Lay out worn steps and cracks in perspective. Each tread passes under
  // the feet and leaves the frame as the camera moves down the passage.
  for (let row = -6; row < 24; row++) {
    const u = (row + v * 5.3) / 24
    if (u <= 0 || u > 1.04) continue
    const d = u * u
    const y = ground + d * (h - ground)
    const span = (0.22 + d * 0.64) * w
    c.fillStyle = ink
    for (let j = 0; j < 47; j++) {
      const id = (row + 8) * 65 + j
      const x = w * 0.5 + (grain(id) - 0.5) * span * 2
      const k = grain(id + 653)
      if (abs(x - w * 0.45) < w * 0.12 && k < 0.3) continue
      const length = ((0.5 + u) * w) / 360
      mark(c, x, y + grain(id + 32) * u * 3, (1 + 7 * k * k) * length, k > 0.88 ? length : 1)
      if (k < 0.34) mark(c, x - 3 * length, y + 5 * u, 2 * length, 1)
    }
    if (row % 3 === 0) {
      for (let i = -2; i <= 2; i++) {
        const x = w * 0.5 + (i + grain(row + 12) * 0.8 - 0.4) * span * 0.54
        polygon(c, ink, [x, y, x + span * 0.31, y + 1, x + span * 0.4, y + u * 3, x + span * 0.08, y + u * 2])
      }
    }
  }
  for (let i = 0; i < 65; i++) {
    const side = i % 2
    const d = grain(i + 210)
    const x = (0.01 + 0.28 * grain(i + 9) ** 2) * w
    stone(c, side ? w - x : x, ground + d * (h - ground), w * (0.008 + grain(i + 42) * 0.035) * (0.5 + d), i)
  }
}
function amphora(c: Context, x: number, y: number, scale: number) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  c.lineWidth = 3
  c.strokeStyle = ink
  for (const side of [-1, 1]) {
    c.beginPath()
    c.ellipse(side * 13, -43, 7, 12, -side * 0.3, 0, PI * 2)
    c.stroke()
  }
  polygon(
    c,
    ink,
    [
      -10, -61, 10, -61, 10, -57, 7, -56, 8, -48, 15, -41, 17, -33, 13, -19, 5, -6, 8, 0, -8, 0, -6, -5, -14, -21, -17,
      -33, -15, -42, -8, -48, -7, -56, -10, -57
    ]
  )
  polygon(
    c,
    paper,
    [-8, -58, 8, -58, 6, -56, 7, -46, 13, -39, 14, -30, 2, -6, -5, -8, -12, -23, -15, -34, -14, -41, -6, -49, -6, -56]
  )
  c.fillStyle = ink
  mark(c, -14, -39, 28, 2)
  mark(c, -14, -27, 28, 1)
  for (let i = -12; i <= 9; i += 8) {
    mark(c, i, -35, 6, 2)
    mark(c, i, -35, 2, 6)
    mark(c, i + 4, -34, 2, 5)
    mark(c, i + 4, -30, 4, 1)
  }
  for (let i = 0; i < 14; i++) mark(c, 8 - i * 0.46, -24 + i, 2, 1)
  c.restore()
}
function fire(c: Context, x: number, y: number, scale: number, t: number) {
  c.save()
  c.translate(x, y)
  c.scale(scale, scale)
  for (let i = 0; i < 53; i++) {
    const k = grain(512 + i)
    const r = i * 2.4
    c.fillStyle = ink
    mark(c, cos(r) * k * 59, sin(r) * k * 12, 2 + grain(i + 44) * 6)
  }
  for (let i = 0; i < 8; i++) stone(c, cos(i * 0.79) * 27, sin(i * 0.79) * 6, 7, i)
  for (let i = 0; i < 6; i++) {
    const n = t * (3 + i * 0.16) + i * 13
    const a = (1 + sin(n * 1.8)) / 2
    const base = (i - 2.5) * 5
    const peak = -(19 + 16 * a) * (1 - abs(i - 2.5) * 0.16)
    const drift = 6 * sin(n * 0.76) - 4
    polygon(c, ink, [
      base - 6,
      0,
      base - 4,
      peak * 0.45,
      base + drift,
      peak,
      base + drift + 2,
      peak * 0.58,
      base + 6,
      peak * 0.36,
      base + 4,
      0
    ])
  }
  polygon(c, paper, [-8, 0, -3, -6, 3, -14 + sin(t * 6) * 3, 2, -7, 8, 0])
  c.fillStyle = ink
  for (let i = 0; i < 10; i++) {
    const d = (t * (0.42 + grain(i) * 0.46) + grain(i + 52)) % 1
    mark(c, 11 * sin(d * 4 + i) - 11 * d, -8 - d * 58, 2 - d, 3 - 2 * d)
  }
  c.restore()
}

// Perspective layers are cached separately from fire, dust, the player's
// articulated silhouette and the moving shadows.
type Layer = { canvas: HTMLCanvasElement; key: string }
const backgrounds = new WeakMap<Context, Layer>()
function landscape(c: Context, g: CaveGame, img: HTMLImageElement, w: number, h: number, travel: number) {
  const s = g.sleeper,
    sx = s.x + g.padX,
    sy = s.y + g.padY
  const horizon = h * 0.58
  const mix = smooth(0.48, 0.84, travel)
  const ground = horizon + (sy + s.size * 0.86 - horizon) * mix
  const unit = min(w / 360, h / 515)
  const cache = backgrounds.get(c)
  const key = [w, h, travel].join()
  if (cache?.key === key) {
    c.drawImage(cache.canvas, 0, 0, w, h)
    return
  }
  const canvas = cache?.canvas ?? document.createElement('canvas')
  if (canvas.width !== round(w)) canvas.width = round(w)
  if (canvas.height !== round(h)) canvas.height = round(h)
  const b = canvas.getContext('2d')!
  b.imageSmoothingEnabled = false
  backgrounds.set(c, { key, canvas })
  b.fillStyle = paper
  b.fillRect(0, 0, w, h)
  if (mix < 1) {
    const width = max(horizon * 0.83, min(w * 1.05, horizon * 1.18))
    const pan = travel * 17 * unit
    const left = (w - width) / 2 + pan
    b.drawImage(img, 6, 13, 348, 423, left, 0, width, horizon + 2)
    const margin = max(0, left)
    wall(b, margin + unit * 32, horizon + 5, 8)
    b.save()
    b.translate(w, 0)
    b.scale(-1, 1)
    wall(b, max(0, w - left - width) + unit * 26, horizon + 5, 115)
    b.restore()
  }
  if (mix > 0) {
    b.save()
    b.globalAlpha = mix
    b.fillStyle = paper
    b.fillRect(0, 0, w, ground + 2)
    b.drawImage(img, 360, 0, 360, 350, sx, sy, s.size, (s.size * 350) / 360)
    wall(b, max(19 * unit, sx + 20 * unit), ground + 1, 4)
    b.save()
    b.translate(w, 0)
    b.scale(-1, 1)
    wall(b, max(17 * unit, w - sx - s.size + 22 * unit), ground + 1, 38)
    b.restore()
    b.restore()
  }
  roof(b, w, h)
  floor(b, w, h, ground, travel)
  // A receding pair of side ledges and pottery delineate the walkable path.
  for (const side of [-1, 1]) {
    b.save()
    if (side === 1) {
      b.translate(w, 0)
      b.scale(-1, 1)
    }
    for (let i = 0; i < 12; i++) {
      const y = ground + (h - ground) * (0.05 + i * 0.091)
      stone(b, (0.02 + grain(i + side) * 0.047) * w, y, unit * (14 + grain(29 + i) * 25), i + side)
    }
    b.restore()
  }
  amphora(b, w * 0.12, h * (0.72 + 0.07 * travel), unit * (1.09 + travel * 0.15))
  amphora(b, w * 0.18, h * (0.735 + 0.087 * travel), unit * 0.65)
  for (let i = 0; i < 22; i++) {
    const x = grain(i + 920) ** 1.6
    stone(
      b,
      w * (i % 2 ? 1 - x * 0.32 : x * 0.26),
      h - grain(i + 800) * h * 0.046,
      unit * (14 + grain(i + 500) * 48),
      i
    )
  }
  c.drawImage(b.canvas, 0, 0, w, h)
}

function breathe(c: Context, g: CaveGame, t: number) {
  const s = g.sleeper
  const waking = g.scene === 'wake'
  const beat = (1 - cos(t * 1.71)) * 0.5
  c.save()
  c.translate(s.x + g.padX, s.y + g.padY)
  c.scale(s.size / 360, s.size / 360)
  // A lid under the brow opens before the cut to the standing giant.
  c.fillStyle = paper
  c.beginPath()
  c.ellipse(251, 75, 13, 7, 0, 0, 2 * PI)
  c.fill()
  const open = waking ? smooth(0.03, 0.26, g.age) : 0
  c.fillStyle = ink
  c.beginPath()
  c.ellipse(251, 75 + beat, 11, 0.9 + open * 6, 0, 0, 2 * PI)
  c.fill()
  if (open > 0) {
    c.fillStyle = paper
    c.beginPath()
    c.arc(249, 75, open * 4, 0, 2 * PI)
    c.fill()
  } else {
    // Breath wisps lengthen on the exhale and break up in the draft.
    for (let i = 0; i < 3; i++) {
      const d = (t / 3.67 + i * 0.13) % 1
      const length = sin(PI * d)
      c.save()
      c.translate(227 - 44 * d + 4 * sin(d * 8), 97 - 62 * d)
      c.scale(0.45 + 0.75 * length, 0.45 + 0.75 * length)
      c.globalAlpha *= length
      c.strokeStyle = paper
      c.lineWidth = 4
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(7, 0)
      c.lineTo(0, 7)
      c.lineTo(7, 7)
      c.stroke()
      c.fillStyle = ink
      for (let j = 0; j < 7; j++) mark(c, 6 - j, j, 2)
      mark(c, 0, 0, 8, 1.6)
      mark(c, 0, 6, 8, 1.6)
      c.restore()
    }
  }
  c.restore()
}

export function paintCavern(c: Context, g: CaveGame, img: HTMLImageElement, reduced: boolean) {
  const w = g.viewWidth,
    h = g.viewHeight
  const t = reduced ? 0 : g.ambient
  const p = g.scene === 'title' ? 0 : g.scene === 'enter' ? approach(g.age) : 1
  const v = reduced ? Number(p >= 1) : p
  const unit = min(w / 360, h / 515)
  c.save()
  c.translate(-g.padX, -g.padY)
  landscape(c, g, img, w, h, v)
  c.globalAlpha = smooth(0.72, 0.93, v)
  if (c.globalAlpha > 0) breathe(c, g, t)
  c.globalAlpha = 1
  fire(c, w * (0.77 + 0.045 * v), h * (0.71 + 0.1 * v), unit * (0.94 + v * 0.15), t)
  c.fillStyle = ink
  for (let i = 0; i < 47; i++) {
    const u = grain(i + 113)
    const y = (t * (0.025 + 0.034 * u) + grain(i + 816)) % 1
    const drift = sin(t * (0.45 + u) + i) * unit * 8
    const x = w * (0.42 + (grain(i + 335) - 0.5) * (0.22 + y * 0.59)) + drift
    c.globalAlpha = sin(PI * y) * (0.7 + 0.3 * sin(i + t * 2))
    mark(c, x, h * y * 0.85, unit * (1 + u), unit * (1 + u))
  }
  c.globalAlpha = 1
  const height = unit * (1.32 - 0.58 * v)
  const feet = {
    x: w * 0.5 + (g.hero.x + g.padX - w * 0.5) * smooth(0.12, 0.98, v),
    y: h * 0.905 + (g.hero.y + g.padY + height * 47 - h * 0.905) * v - h * 0.083 * sin(PI * v)
  }
  traveler(c, feet, height, t, v, g.charging ? smooth(0, 0.45, g.charge) : 0)
  c.restore()
}

export function paintAwakening(c: Context, g: CaveGame, img: HTMLImageElement, elapsed: number, reduced: boolean) {
  const w = g.viewWidth,
    h = g.viewHeight
  const scale = max(h / 616, min(w / 338, h / 570))
  const width = 350 * scale
  const left = (w - width) / 2
  c.save()
  c.translate(-g.padX, -g.padY)
  c.fillStyle = paper
  c.fillRect(0, 0, w, h)
  const y = reduced ? 0 : 18 * (1 - smooth(0.24, 0.81, elapsed))
  c.drawImage(img, 725, 12, 350, 620, left, y, width, scale * 620)
  if (left > 0) {
    wall(c, left + 22, h, 32)
    c.translate(w, 0)
    c.scale(-1, 1)
    wall(c, left + 22, h, 81)
  }
  roof(c, w, h)
  if (!reduced) {
    c.fillStyle = ink
    for (let i = 0; i < 37; i++) {
      const fall = max(0, elapsed - 0.24 - grain(i) * 0.74)
      const depth = grain(i + 72)
      const y = fall * fall * h * (0.33 + depth)
      if (y > 0) mark(c, grain(83 + i) * w + fall * ((i % 5) - 2) * 15, y, 1 + depth * 4, 2 + depth * 6)
    }
  }
  c.restore()
}
