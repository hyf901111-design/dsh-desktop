import * as T from 'three'
import strongholds from './forts.webp?inline'
import { WIDTH, MID, EDGE, BANK, clamp, limit, refusal } from './battle.js'
import { cards } from './cards.js'
import { sculptures, pose } from './models.js'

// All hit tests and HUD overlays use this same projection. The game is a fixed
// portrait composition even when the desktop panel is dragged wider or shorter.
export const W = 396,
  H = 492
const half = W / 2,
  mid = H / 2,
  S = W / WIDTH,
  tilt = 0.797,
  drop = Math.sqrt(1 - tilt * tilt),
  u = S * tilt,
  v = S * drop
const { sin, cos, PI } = Math,
  tau = 2 * PI
const X = (x) => half + x * S,
  Y = (y, h = 0) => mid - (y - MID) * u - h * v
export function point(x, y, g, slot) {
  const target = { x: clamp((x - half) / S, -EDGE, EDGE), y: clamp(MID - (y - mid) / u, 0, 26) }
  const card = cards[g.sides[1].hand[slot]]
  if (card?.type !== 'spell' || card.release) return target
  // A tower's upper floors and airborne units project well north of their
  // footprints. Snap only over a visible enemy, never over empty splash space.
  let nearest = 1,
    hit = null
  for (const e of g.ents) {
    if (card.friendly ? e.side !== 1 || e.c.type !== 'unit' : e.side === 1 || (e.c.flying && !card.air)) continue
    const h = height(e) * v,
      w = (e.c.type === 'fort' ? 1.15 : 1.08) * e.r * S
    const d = Math.hypot((X(e.x) - x) / w, (Y(e.y) - h * 0.42 - y) / (h * 0.69))
    if (d < nearest) {
      nearest = d
      hit = e
    }
  }
  return hit ? { x: hit.x, y: hit.y } : target
}

const height = (e) =>
  e.hex > 0
    ? 1.12
    : e.c.id === -2
      ? 3.08
      : e.c.id === -1
        ? 2.84
        : e.c.id === 2
          ? 3.52
          : e.c.id === 5
            ? 1.3
            : e.c.id === 14
              ? 1.92
              : e.c.flying
                ? 3.19
                : e.c.id === 7
                  ? 3.51
                  : 2.69

export function scene(canvas) {
  let renderer
  try {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
    if (!gl) return
    renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false })
  } catch {
    return
  }
  const scene = new T.Scene()

  const models = sculptures()
  return {
    scene,
    renderer,
    models,
    dispose() {
      models.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export function figurine(canvas, card) {
  const view = scene(canvas)
  if (!view) return
  const { scene: world, renderer, models } = view
  renderer.setSize(444, 444, false)
  const obj = models.get(card.id, 1)
  world.add(obj)
  const box = new T.Box3().setFromObject(obj)
  const r = box.getSize(new T.Vector3()),
    s = Math.max(r.y * 1.05, r.x * 1.02, r.z) * 0.62
  const camera = new T.OrthographicCamera(-s, s, s, -s, 0.1, 50)
  const y = (box.max.y + box.min.y) / 2
  camera.position.set(0, y + 3.4, 11)
  camera.lookAt(0, y, 0)
  let angle = -0.43,
    anchor,
    last = 0,
    frame,
    ready = true
  const spin = (t) => {
    if (!ready) return
    if (!anchor) angle += Math.min(52, t - last) * 0.00056
    last = t
    obj.rotation.y = angle
    for (const m of obj.children) {
      if (m.name === 'wingL' || m.name === 'wingR')
        m.rotation.y = (m.name === 'wingL' ? 1 : -1) * (0.43 + 0.35 * sin(t * 0.006))
      if (m.name === 'weapon' || m.name === 'arm') m.rotation.x = -0.33 + sin(t * 0.0026) * 0.064
    }
    renderer.render(world, camera)
    frame = requestAnimationFrame(spin)
  }
  canvas.onpointerdown = (e) => {
    anchor = [e.clientX, angle]
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (anchor) angle = anchor[1] + (e.clientX - anchor[0]) * 0.03
  }
  canvas.onlostpointercapture = () => {
    anchor = null
  }
  frame = requestAnimationFrame(spin)
  return {
    visible(active) {
      if (active === ready) return
      ready = active
      anchor = null
      if (active) frame = requestAnimationFrame(spin)
      else cancelAnimationFrame(frame)
    },
    dispose() {
      ready = false
      cancelAnimationFrame(frame)
      view.dispose()
    },
  }
}

function fill(c, x, y, r, h, color) {
  c.fillStyle = color
  c.beginPath()
  c.ellipse(x, y, r, h, 0, 0, tau)
  c.fill()
}
function ring(c, x, y, r, h, color, l = 1) {
  c.strokeStyle = color
  c.lineWidth = l
  c.beginPath()
  c.ellipse(x, y, r, h, 0, 0, tau)
  c.stroke()
}
function line(c, x, y, ex, ey, color, size) {
  c.strokeStyle = color
  c.lineWidth = size
  c.beginPath()
  c.moveTo(x, y)
  c.lineTo(ex, ey)
  c.stroke()
}
const ink = '#000',
  white = '#fff'
function star(c, x, y, r, color = white) {
  c.fillStyle = color
  c.fillRect(Math.round(x - r), Math.round(y), Math.round(r * 2 + 1), 1)
  c.fillRect(Math.round(x), Math.round(y - r), 1, Math.round(r * 2 + 1))
  if (r > 2) c.fillRect(Math.round(x - 1), Math.round(y - 1), 3, 3)
}
function cut(c, x, y, ex, ey, w = 1) {
  line(c, x, y, ex, ey, ink, w + 2)
  line(c, x, y, ex, ey, white, w)
}
function flame(c, x, y, t, k) {
  const phase = Math.floor(t * 9 + 4 * k)
  for (let i = 0; i < 3; i++) {
    const h = 3 + Math.round(2 * sin(phase + i * 2.77))
    c.fillStyle = i === 1 ? white : ink
    c.fillRect(x + i * 2 - 2, y - h, 2, h + 2)
    c.fillStyle = white
    c.fillRect(x + i * 2 - 2, y - h - 1, 1, 2)
    const p = (t * 1.4 + i * 0.31 + k) % 1
    c.fillRect(Math.round(x + 3 * sin(5 * p + i + k)), Math.round(y - p * 12), 1, 1)
  }
}
function strait(c, t) {
  // Stone chips at the edges of the approaches leave the main lanes quiet.
  c.fillStyle = white
  c.globalAlpha = 0.46
  for (let i = 0; i < 136; i++) {
    const x = 46 + ((i * 167) % 296),
      y = 58 + ((i * 151) % 418)
    if (Math.abs(y - mid) < 42 || Math.abs(x - half) < 35 || i % 7 === 0) continue
    c.fillRect(x, y, (i % 3) + 1, 0.75)
    if (i % 4 === 0) c.fillRect(x + 5, y - 1, 2, 0.7)
  }
  c.globalAlpha = 1
  for (let i = 0; i < 79; i++) {
    const x = Math.floor(((i * 139 + t * 16) % 418) - 13)
    if (Math.abs(Math.abs(x - half) - 94) < 23) continue
    const y = Math.floor(mid + sin(i * 62) * 24 + 2 * sin(t * 3 + i))
    const r = 2 + Math.round(2 * sin(t * 3 + i))
    c.fillStyle = i % 3 === 0 ? ink : white
    c.fillRect(x, y, r * 2, 1)
    c.fillRect(x + r * 2, y - 1, r, 1)
  }
  for (const x of [87, 121, 273, 307]) {
    flame(c, x, mid - 41, t, x)
    flame(c, x, mid + 27, t, x + 2)
  }
  for (const x of [24, 372]) for (const y of [163, 446]) flame(c, x, y, t, x + y)
}
function territory(c, g, id) {
  if (id === undefined || cards[id].type === 'spell') return
  c.fillStyle = '#000b'
  c.fillRect(0, 0, W, H)
  for (const lane of [-1, 1]) {
    const front = Y(limit(g, 1, lane))
    const x = lane < 0 ? X(-EDGE) : half,
      w = EDGE * S
    for (const [a, b] of [
      [Y(MID - BANK - 0.09), Y(0.6)],
      [front, Y(MID + BANK + 0.09)],
    ]) {
      if (b <= a) continue
      c.clearRect(x, a, w, b - a)
      c.fillStyle = '#fff6'
      for (let i = 6; i < w; i += 12)
        for (let j = 6; j < b - a; j += 12) c.fillRect(Math.round(x + i), Math.round(a + j), 1, 1)
      line(c, x, a, x + w, a, white, 1.5)
      c.setLineDash([4, 4])
      const edge = lane < 0 ? x : x + w
      line(c, edge, a, edge, b, white, 1)
      c.setLineDash([])
    }
  }
  for (const e of g.ents)
    if (e.c.type !== 'unit') {
      const r = (e.r + cards[id].r + 0.1) * S
      ring(c, X(e.x), Y(e.y), r, r * tilt, ink, 2.8)
      c.setLineDash([2, 3])
      ring(c, X(e.x), Y(e.y), r, r * tilt, white, 1)
      c.setLineDash([])
    }
}
function rubble(c, x, y, r) {
  fill(c, x, y, r * 1.36, r, ink)
  for (let i = 0; i < 18; i++) {
    const a = Math.round(x + sin(i * 14) * r * 0.86),
      b = Math.round(y + cos(i * 9) * r * 0.56)
    c.fillStyle = ink
    c.fillRect(a - 4, b - 3, 8, 7)
    line(c, a - 4, b - 3, a + 3, b - 4, white, 1)
    line(c, a - 4, b - 3, a - 5, b + 1, white, 1)
    if (i % 4 === 0) c.fillRect(a, b, 2, 2)
  }
}
function zones(c, g, t) {
  for (const z of g.zones) {
    const x = X(z.x),
      y = Y(z.y),
      r = z.c.radius * S
    if (z.side === -1) c.setLineDash([4, 3])
    ring(c, x, y, r, r * tilt, ink, 3)
    ring(c, x, y, r, r * tilt, white, 1)
    c.setLineDash([])
    if (z.wait > 0) {
      const a = r * clamp(z.wait / z.c.delay, 0, 1)
      ring(c, x, y, a, a * tilt, white, 1.5)
      if (z.c.id === 12) {
        for (let i = 0; i < 11; i++) {
          const dx = r * 0.9 * cos(i * 2.4) * Math.sqrt(i / 11),
            dy = r * 0.73 * sin(i * 2.4) * Math.sqrt(i / 11)
          const h = clamp((z.wait - 0.015 * i) * 316, 0, 180)
          cut(c, x + dx + h * 0.48, y + dy - h, x + dx + h * 0.48 + 6, y + dy - h - 12, 1.7)
          star(c, x + dx, y + dy, 1)
        }
      }
    } else if (z.c.id === 40) {
      for (let i = 0; i < 23; i++) {
        const k = r * Math.sqrt(i / 23)
        flame(c, Math.round(x + k * sin(i * 2.4)), Math.round(y + k * tilt * cos(i * 2.4)), t * 1.52, i)
      }
    } else if (z.c.id === 11) {
      fill(c, x, y, r * 0.33, r * tilt * 0.33, ink)
      for (let i = 0; i < 5; i++) {
        c.beginPath()
        for (let j = 0; j <= 28; j++) {
          const a = (i * tau) / 5 + 0.172 * j + t * 5,
            k = (r * (j + 2)) / 30
          c.lineTo(x + sin(a) * k, y + cos(a) * k * tilt)
        }
        c.strokeStyle = ink
        c.lineWidth = 4
        c.stroke()
        c.strokeStyle = white
        c.lineWidth = 1.45
        c.stroke()
      }
    }
  }
}
function ground(c, g, aim, t, forts) {
  strait(c, t)
  territory(c, g, g.sides[1].hand[aim.slot])
  for (const f of g.forts) if (!f.hp) rubble(c, X(f.x), Y(f.y), f.r * S)
  zones(c, g, t)
  for (const e of g.ents) {
    const x = Math.round(X(e.x)),
      y = Math.round(Y(e.y)),
      r = (e.r + 0.15) * S
    if (e.c.type === 'fort') {
      const palace = e.c.id === -2
      const w = palace ? 76 : 45,
        h = palace ? 65 : 54
      const top = Math.round(y - (palace ? 43 : 34) + (e.flash > 0 ? 2 : 0))
      fill(c, x, y + 3, w * 0.56, h * 0.35, ink)
      if (forts.naturalWidth) {
        const source = palace ? [4, 174] : [190, 136]
        c.drawImage(forts, source[0], e.side === 1 ? 170 : 0, source[1], 170, x - Math.floor(w / 2), top, w, h)
      }
      if (!palace) flame(c, x, top + 9, t * 1.5, e.key)
      if (e.attack > 0) star(c, x, top + 7, 1 + 5 * sin(PI * e.attack * 4))
      if (e.hp < e.max * 0.5) flame(c, x - 11, top + 33, t, e.key)
      if (e.hp < e.max * 0.25) flame(c, x + 9, top + 18, t, e.key + 3)
      continue
    }
    fill(c, x, y + 1, r * 1.2, r * 0.68, ink)
    c.lineWidth = 1.35
    if (e.side < 0) c.setLineDash([3.5, 3])
    ring(c, x, y + 1, r, r * 0.67, white, 1.32)
    c.setLineDash([])
    if (e.moving && !e.c.flying) {
      for (let i = 0; i < 4; i++) {
        const p = (t * 1.6 + i * 0.27) % 1
        c.fillStyle = white
        c.fillRect(
          Math.round(x + cos(2 * i) * 6 - sin(e.yaw) * p * 10),
          Math.round(y + cos(e.yaw) * p * 10 - p * 3),
          2 - p,
          1,
        )
      }
    }
  }
}
// Prefer a small horizontal adjustment to stacking bars over a nearby unit.
// prettier-ignore
const labelOffsets = [[0, 0], [-6, 0], [6, 0], [-13, 0], [13, 0], [0, -8], [0, 8], [-9, -8], [9, -8], [0, -16], [0, 16]]
function indicators(c, e, bars) {
  const fort = e.c.type === 'fort',
    wide = e.c.id === -2
  const x = Math.round(X(e.x)),
    y = Math.round(Y(e.y)),
    top = Y(e.y, height(e))
  const w = wide ? 58 : fort ? 45 : e.c.id === 5 ? 13 : e.c.id === 2 ? 28 : 20
  const h = fort ? 5 : 4
  let a = x - Math.floor(w / 2)
  let b = Math.max(fort ? 17 : 6, Math.round(top - h - (fort ? 5 : e.c.id === 5 ? 8 : 11)))
  // Keep the short bars of a pack separate even when all three take the same bridge.
  // Fortifications are first in the entity list. Reserve their numbers as well.
  const extra = fort ? 16 : e.shield > 0 ? 6 : 2
  const inset = e.side < 0 ? 8 : 2
  if (!fort) {
    for (const [dx, dy] of labelOffsets) {
      const left = a + dx - inset,
        right = a + dx + w + 2
      const top = b + dy - extra,
        bottom = b + dy + h + 2
      if (top < 0 || bottom > H) continue
      if (bars.some((r) => r.left < right && left < r.right && top < r.bottom && bottom > r.top)) continue
      a += dx
      b += dy
      break
    }
  }
  bars.push({ left: a - inset, right: a + w + 2, top: b - extra, bottom: b + h + 2 })
  c.fillStyle = ink
  c.fillRect(a - 2, b - 2, w + 4, h + 4)
  if (fort) {
    c.font = '600 13px "Cave Pixel", monospace'
    c.textAlign = 'center'
    c.lineWidth = 3
    c.strokeStyle = ink
    c.fillStyle = white
    const txt = String(Math.ceil(e.hp))
    c.strokeText(txt, x, b - 4)
    c.fillText(txt, x, b - 4)
  }
  c.fillStyle = '#555'
  c.fillRect(a, b, w, h)
  const left = Math.ceil((e.hp / e.max) * w)
  c.fillStyle = white
  c.fillRect(a, b, left, h)
  if (e.side < 0) {
    c.save()
    c.beginPath()
    c.rect(a, b, left, h)
    c.clip()
    for (let i = 0; i < left + h; i += 5) line(c, a + i, b, a + i - h, b + h, ink, 1.7)
    c.restore()
    c.beginPath()
    c.moveTo(a - 7, b - 1)
    c.lineTo(a - 1, b - 1)
    c.lineTo(a - 4, b + 4)
    c.closePath()
    c.strokeStyle = ink
    c.lineWidth = 2
    c.stroke()
    c.fill()
  }
  if (e.shield > 0) {
    c.fillStyle = ink
    c.fillRect(a - 1, b - 5, w + 2, 4)
    c.fillStyle = white
    c.fillRect(a, b - 4, Math.ceil((w * e.shield) / e.maxShield), 2)
    if (e.flash > 0) ring(c, x, y - 13, 17, 21, white, 1.6)
  }
  if (e.poison > 0 || e.frenzy > 0 || e.slow > 0) {
    for (let i = 0; i < 4; i++) {
      const phase = (e.age + i * 0.25) % 1,
        u = x + 10 * cos(i * 4 + e.age * 3)
      if (e.frenzy) cut(c, u, y - phase * 24, u, y - phase * 24 - 4, 1.5)
      else if (e.poison) ring(c, u, y - phase * 26, 1.7, 1.7, white, 1)
      else star(c, u, y - phase * 27, 1)
    }
  }
  if (e.stun > 0)
    for (let i = 0; i < 3; i++) star(c, x + 10 * cos(e.age * 9 + i * 2.1), b - 6 + 2 * sin(e.age * 9 + i * 2.1), 2)
}

function missiles(c, g) {
  for (const m of g.missiles) {
    if (m.travel < 0) continue
    const t = m.travel / m.duration,
      a = m.src,
      b = m.target,
      kind = a.c.shot
    const sx = X(m.x),
      sy = Y(m.y, height(a) * 0.7)
    const dx = X(b.x) - sx,
      dy = Y(b.y, height(b) * 0.55) - sy
    const bow = ['arrow', 'bolt', 'spear'].includes(kind)
    const arc = bow ? 15 : 9
    const pos = (p) => [sx + dx * p, sy + dy * p - arc * sin(PI * p)]
    const [x, y] = pos(t)
    c.save()
    c.translate(x, y)
    c.rotate(Math.atan2(dy - arc * PI * cos(PI * t), dx))
    if (bow) {
      const len = kind === 'spear' ? 25 : kind === 'bolt' ? 20 : 14
      cut(c, -len, 0, 0, 0, kind === 'arrow' ? 1.2 : 1.9)
      cut(c, -4, -2, 0, 0)
      cut(c, -4, 2, 0, 0)
      if (kind === 'arrow') {
        line(c, -len, -2, -len + 3, 0, white, 1)
        line(c, -len, 2, -len + 3, 0, white, 1)
      }
    } else {
      for (let i = 0; i < 5; i++) {
        const pulse = i * 0.71 + g.time * 17
        const u = kind === 'thread' ? 1 : 3
        star(c, -i * 4, u * sin(pulse), i === 0 ? 3 : 1)
      }
      if (kind === 'song' || kind === 'hex') ring(c, 0, 0, 6, 6, white, 1)
      if (kind === 'tide' || kind === 'wind') {
        c.beginPath()
        c.arc(-6, 0, 10, -1.36, 1.36)
        c.strokeStyle = ink
        c.lineWidth = 5
        c.stroke()
        c.strokeStyle = white
        c.lineWidth = 2.25
        c.stroke()
      }
      if (kind === 'fire') flame(c, 1, 0, g.time, a.key)
    }
    c.restore()
  }
}
// Repeated lightning strokes fork along a fixed path, so the eye can
// follow each discharge through a group of targets.
function bolt(c, x, y, endX, endY, weight, seed) {
  const pieces = Math.max(3, Math.ceil(Math.hypot(x - endX, y - endY) / 12))
  c.beginPath()
  c.moveTo(x, y)
  for (let i = 1; i <= pieces; i++) {
    const t = i / pieces,
      wobble = sin(t * PI)
    c.lineTo(
      x + (endX - x) * t + sin(i * 19.7 + seed) * 10 * wobble,
      y + (endY - y) * t + sin(i * 8 + seed) * 8 * wobble,
    )
  }
  c.strokeStyle = ink
  c.lineWidth = weight + 2
  c.stroke()
  c.strokeStyle = white
  c.lineWidth = weight
  c.stroke()
}
function shards(c, x, y, n, p, size, gravity = 0) {
  for (let i = 0; i < n; i++) {
    const a = i * 2.3999,
      r = size * (0.33 + ((i * 17) % 23) / 32)
    const u = x + sin(a) * r * p,
      v = y + cos(a) * r * 0.8 * p + gravity * (p * p - 0.83 * p)
    const k = (1 - p) * (0.16 * r + 1)
    if (gravity) {
      const w = Math.max(1, Math.round(0.63 * k))
      c.fillStyle = ink
      c.fillRect(Math.round(u - w / 2) - 1, Math.round(v) - 1, w + 2, w + 2)
      c.fillStyle = white
      c.fillRect(Math.round(u - w / 2), Math.round(v), w, w / 2)
    } else cut(c, u, v, u + sin(a) * k, v + cos(a) * k, 1.3)
  }
}
function effect(c, f) {
  const p = f.p,
    x = X(f.x),
    y = Y(f.y),
    r = (cards[f.id]?.radius || f.radius || 1) * S
  c.save()
  switch (f.type) {
    case 'spawn':
      for (let i = 0; i < 6; i++) {
        const a = (i * tau) / 6 + p,
          dx = x + cos(a) * (17 - p * 9),
          dy = y + sin(a) * 9
        cut(c, dx, dy - 24 * p, dx, dy - 32 * p + 8 * p * p)
      }
      break
    case 'strike': {
      const angle = Math.atan2(Y(f.ty) - y, X(f.tx) - x)
      c.translate(x, y - 14)
      c.rotate(angle)
      const reach = f.id === 2 ? 36 : 23
      c.beginPath()
      const start = -1.19 + p * p * 2.31
      c.arc(0, 0, reach, start, start + sin(PI * p) * 1.39)
      c.strokeStyle = ink
      c.lineWidth = 5
      c.stroke()
      c.strokeStyle = white
      c.lineWidth = 3.3 * (1 - p)
      c.stroke()
      break
    }
    case 'impact': {
      const v = y - (f.id < 0 ? 19 : 13)
      if (f.block > 0) {
        c.beginPath()
        c.arc(x, v, 19, f.side === 1 ? -2.64 : 0.5, f.side === 1 ? -0.5 : 2.64)
        c.lineWidth = 4 * (1 - p)
        c.strokeStyle = white
        c.stroke()
      }
      if (p < 0.48) star(c, x, v, 5 * (1 - p))
      shards(c, x, v, f.block ? 10 : 6, p, Math.min(28, 11 + f.damage * 0.04))
      break
    }
    case 'fall':
      if (f.id < 0) {
        if (p < 0.56) rubble(c, x, y - 19 + p * 35, 34 * (1 - p))
        shards(c, x, y - 14, 31, p, 54, 117)
        for (let i = 0; i < 7; i++)
          if (p < 0.6) flame(c, Math.round(x + sin(i * 19) * 18), Math.round(y + cos(i) * 8), p * 2, i)
      } else {
        shards(c, x, y - 11, 13, p, 23, 30)
      }
      break
    case 'spell':
      if (f.id === 10 || f.id === 41) {
        if (p < 0.7) {
          const branch = Math.floor(p * 6)
          bolt(c, x + 22, Math.max(-4, y - 210), x, y, 3.8 * (1 - p), branch)
          bolt(c, x + 13, y - 93, x - 38, y - 13, 1.5 * (1 - p), branch + 19)
          bolt(c, x + 9, y - 65, x + 29, y - 18, 1.3 * (1 - p), branch + 5)
        }
        if (p < 0.42) star(c, x, y, (0.42 - p) * 39)
        shards(c, x, y, 18, p, r)
      } else if (f.id === 27) {
        for (let i = 0; i < 17; i++) {
          const a = i * 2.4,
            u = x + (r * sin(a) * i) / 17,
            v = y + (r * tilt * cos(a) * i) / 17
          star(c, u, v - 9 * p, 4 * sin(PI * p))
        }
      } else if (f.id === 24 || f.id === 12) {
        shards(c, x, y, 24, p, r, 67)
        if (f.id === 24)
          for (let i = 0; i < 8; i++)
            bolt(c, x, y, x + r * cos(i * 0.785) * p, y + r * tilt * sin(i * 0.785) * p, 2 * (1 - p), i)
      } else if (f.id !== 11 && f.id !== 40) {
        for (let i = 0; i < 16; i++) {
          const a = i * 2.4 + p * 0.48
          star(c, x + (r * sin(a) * i) / 16, y + (r * tilt * cos(a) * i) / 16 - 21 * p, 3 * sin(p * PI))
        }
      }
      break
    case 'chain':
      if (p < 0.82) bolt(c, X(f.fromX), Y(f.fromY) - 12, x, y - 12, 2.35 * (1 - p), f.id)
      break
    case 'energy':
    case 'protect':
    case 'frenzy':
    case 'heal':
    case 'hex':
      for (let i = 0; i < 4; i++)
        star(c, x + 11 * cos(i * 1.57 + p), y - 33 * p + 9 * sin(i * 1.57 + p), 3 * sin(p * PI))
      break
    default:
      shards(c, x, y - 7, 9, p, r)
  }
  c.restore()
}
const life = {
  spawn: 0.51,
  strike: 0.19,
  impact: 0.19,
  fall: 0.42,
  spell: 0.56,
  chain: 0.42,
  splash: 0.26,
  heal: 0.47,
  hex: 0.41,
  protect: 0.35,
  frenzy: 0.35,
  energy: 0.54,
}
function token(c, atlas, id, side, x, y, r) {
  c.save()
  fill(c, x, y, r + 2, r + 2, ink)
  if (side < 0) c.setLineDash([3, 2])
  ring(c, x, y, r, r, white, 1.5)
  c.beginPath()
  c.arc(x, y, r - 1, 0, tau)
  c.clip()
  const sheet = atlas[id >> 4]
  if (id >= 0 && sheet?.naturalWidth) {
    const w = sheet.naturalWidth / 4,
      h = sheet.naturalHeight / 4
    c.drawImage(sheet, (id % 4) * w, Math.floor((id % 16) / 4) * h + h * 0.071, w, w, x - r, y - r, r * 2, r * 2)
  } else {
    c.fillStyle = white
    c.font = 'bold ' + r * 1.35 + 'px system-ui,sans-serif'
    c.textAlign = 'center'
    c.fillText(id === -3 ? '✦' : '♜', x, y + r * 0.49)
  }
  c.restore()
}
function preview(c, aim, g, atlas) {
  if (aim.slot < 0 || !aim.pointer) return
  const { x, y } = aim.pointer,
    card = cards[g.sides[1].hand[aim.slot]]
  const a = X(x),
    b = Y(y),
    error = refusal(g, 1, aim.slot, x, y)
  const distance = card.radius || card.range,
    r = distance * S
  if (distance > 1) {
    fill(c, a, b, r, r * tilt, '#fff2')
    ring(c, a, b, r, r * tilt, ink, 3)
    if (error) c.setLineDash([3, 4])
    ring(c, a, b, r, r * tilt, white, 1.5)
    c.setLineDash([])
  }
  if (!card.radius) token(c, atlas, card.id, error ? -1 : 1, a, b - 20, 17)
  if (error) {
    cut(c, a - 5, b - 5, a + 5, b + 5, 2)
    cut(c, a - 5, b + 5, a + 5, b - 5, 2)
    const u = clamp(a, 71, W - 71),
      v = clamp(b - 48, 22, H - 27)
    c.textAlign = 'center'
    c.font = 'bold 13px system-ui'
    c.lineWidth = 4
    c.strokeStyle = ink
    c.strokeText(error, u, v)
    c.fillStyle = white
    c.fillText(error, u, v)
  } else {
    ring(c, a, b, 8, 6, ink, 4)
    ring(c, a, b, 8, 6, white, 1.5)
    fill(c, a, b, 2.5, 2.5, white)
  }
}

export function arena(el, atlas) {
  const canvas = el.querySelector('[data-world]'),
    view = scene(canvas)
  const ctx = (sel) => {
    const node = el.querySelector(sel)
    node.width = W * 2
    node.height = H * 2
    const c = node.getContext('2d')
    c.scale(2, 2)
    c.imageSmoothingEnabled = false
    c.lineCap = 'round'
    return c
  }
  const floor = ctx('[data-ground]'),
    c = ctx('[data-vfx]')
  const camera = new T.OrthographicCamera(-half / S, half / S, mid / S, -mid / S, 0.1, 90)
  camera.position.set(0, 40 * tilt, -MID + 40 * drop)
  camera.lookAt(0, 0, -MID)
  view?.renderer.setSize(2 * W, 2 * H, false)
  const actors = new Map(),
    forts = new Image()
  forts.src = strongholds
  let sparks = []
  function draw(g, aim, dt, events) {
    floor.clearRect(0, 0, W, H)
    c.clearRect(0, 0, W, H)
    ground(floor, g, aim, g.time, forts)
    if (view && !view.renderer.getContext().isContextLost()) {
      canvas.hidden = false
      const { scene, renderer, models } = view
      for (const [e, o] of actors) {
        if (e.hp > 0 && o.userData.pig === e.hex > 0) continue
        scene.remove(o)
        actors.delete(e)
      }
      for (const e of g.ents) {
        if (e.c.type === 'fort') continue
        let obj = actors.get(e)
        if (!obj) {
          obj = models.get(e.hex > 0 ? -3 : e.c.id, e.side)
          obj.userData.pig = e.hex > 0
          scene.add(obj)
          actors.set(e, obj)
        }
        pose(obj, e, g.time, dt, models)
      }
      renderer.render(scene, camera)
    } else {
      canvas.hidden = true
      for (const e of g.ents)
        if (e.c.type !== 'fort')
          token(c, atlas, e.hex > 0 ? -3 : e.c.id, e.side, X(e.x), Y(e.y, height(e) * 0.4), S * e.r + 3)
    }
    missiles(c, g)
    for (const e of events) {
      if (
        !life[e.type] ||
        (e.type === 'strike' && (e.id < 0 || cards[e.id].shot)) ||
        (e.type === 'impact' && e.damage + e.block < 3)
      )
        continue
      sparks.push({ ...e, p: 0, duration: e.type === 'fall' && e.id < 0 ? 0.8 : life[e.type] })
    }
    sparks = sparks.filter((f) => (f.p += dt / f.duration) < 1)
    for (const f of sparks) effect(c, f)
    const bars = []
    for (const e of g.ents) indicators(c, e, bars)
    preview(c, aim, g, atlas)
  }
  return {
    draw,
    dispose() {
      view?.dispose()
      actors.clear()
    },
  }
}
