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

const pigment = (s) => (s === 1 ? '#5beaff' : '#ff5840')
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
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
    if (!gl) return
    renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true })
  } catch {
    return
  }
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight(0xfff3ea, 0x754e6b, 1.06))
  const key = new T.DirectionalLight(0xffe4b9, 2.63)
  key.position.set(-8, 9, 7)
  scene.add(key)
  const rim = new T.DirectionalLight(0xaadfff, 2.77)
  rim.position.set(4, 6, -9)
  scene.add(rim)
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
function glow(c, x, y, r, color) {
  const f = c.createRadialGradient(x, y, 0, x, y, r)
  f.addColorStop(0, color)
  f.addColorStop(1, color.slice(0, 7) + '00')
  c.fillStyle = f
  c.fillRect(x - r, y - r, r * 2, r * 2)
}
function ground(c, g, aim, t, forts) {
  // Small moving wavelets over the painted strait, and four oil lamps.
  c.save()
  c.beginPath()
  for (const [x, w] of [
    [0, 84],
    [124, 148],
    [312, 84],
  ])
    c.rect(x, mid - 30, w, 60)
  c.clip()
  for (let i = 0; i < 64; i++) {
    const x = ((i * 127 + 8 * t) % 440) - 24,
      y = mid + sin(i * 62) * 20 + 2 * sin(0.91 * t + i),
      r = 4 + 3 * sin(t * 3 + i)
    c.globalAlpha = 0.135 + 0.112 * sin(i * 2 + t * 3)
    line(c, x, y, x + r, y - 0.8, '#a0ffff', 1.23)
  }
  c.restore()
  for (const [x, y] of [
    [24, 171],
    [371, 171],
    [28, 273],
    [367, 273],
    [29, 461],
    [368, 461],
    [85, 200],
    [124, 200],
    [272, 200],
    [309, 200],
    [84, 267],
    [124, 267],
    [272, 267],
    [310, 267],
  ]) {
    const k = x * 0.6 + y
    glow(c, x, y, 22 + 4 * sin(k + 7 * t), '#ff8d0277')
    for (let i = 0; i < 4; i++) {
      const p = (t * 0.84 + i * 0.28 + k) % 1
      fill(c, x + 3.5 * sin(k + t * 5 + 7 * i), y - 16 * p, 1 - p * 0.6, 1.8 - p, '#ffdd8b')
    }
  }
  const id = g.sides[1].hand[aim.slot]
  if (id !== undefined && cards[id].type !== 'spell') {
    c.fillStyle = '#41060f77'
    c.fillRect(0, 0, W, H)
    for (const lane of [-1, 1]) {
      const top = Y(limit(g, 1, lane)),
        bank = Y(MID - BANK - 0.09),
        far = Y(MID + BANK + 0.09),
        x = lane < 0 ? X(-EDGE) : half
      const w = EDGE * S
      for (const [a, b] of [
        [bank, Y(0.6)],
        [top, far],
      ]) {
        if (b <= a) continue
        c.clearRect(x, a, w, b - a)
        c.fillStyle = '#00bdeb2a'
        c.fillRect(x, a, w, b - a)
        line(c, x, a, x + w, a, '#89f1ff', 1.5)
      }
      if (top < far) line(c, half, top, half, far, '#89f1ff', 1.5)
    }
    for (const e of g.ents)
      if (e.c.type !== 'unit') {
        const r = (e.r + cards[id].r + 0.1) * S
        fill(c, X(e.x), Y(e.y), r, r * tilt, '#db274354')
      }
  }
  for (const f of g.forts)
    if (f.hp <= 0) {
      const x = X(f.x),
        y = Y(f.y),
        r = f.r * S
      fill(c, x, y, r * 1.36, r, '#211714aa')
      for (let i = 0; i < 16; i++) {
        const a = x + sin(i * 14) * r * 0.76,
          b = y + cos(i * 9) * r * 0.63
        c.fillStyle = i % 2 ? '#322e33' : '#645348'
        c.fillRect(a - 4, b - 3, 9, 8)
        line(c, a - 4, b - 3, a + 6, b - 3, '#ab9079', 1)
        if (i % 4 === 0) glow(c, a, b, 4 + sin(t * 3 + i), '#ff9d25d3')
      }
    }
  for (const z of g.zones) {
    const x = X(z.x),
      y = Y(z.y),
      r = z.c.radius * S,
      tint = pigment(z.side)
    fill(c, x, y, r, r * tilt, tint + '20')
    ring(c, x, y, r, r * tilt, tint, 1.22)
    if (z.wait > 0) {
      const radius = r * clamp(z.wait / z.c.delay, 0, 1)
      ring(c, x, y, radius, radius * tilt, '#fff3b1', 2.5)
    } else if (z.c.id === 40) {
      fill(c, x, y, r, r * tilt, '#c3371077')
      for (let i = 0; i < 22; i++) {
        const k = r * Math.sqrt(i / 23),
          u = x + k * sin(i * 2.4),
          v = y + k * tilt * cos(i * 2.4),
          phase = (i * 0.23 + t * 1.6) % 1
        glow(c, u, v, 12, '#f66a1dad')
        line(c, u, v, u + 2 * sin(i + t * 7), v - 11 * phase, '#ffcb56', 2.5 * (1 - phase))
      }
    } else {
      fill(c, x, y, r, r * tilt, '#00547299')
      for (let i = 0; i < 5; i++) {
        c.beginPath()
        for (let j = 0; j <= 20; j++) {
          const a = (i * tau) / 5 + 0.12 * j + t * 6,
            k = (r * j) / 20
          c.lineTo(x + sin(a) * k, y + cos(a) * k * tilt)
        }
        c.lineWidth = 2.5
        c.strokeStyle = i % 2 ? '#36e8ffb0' : '#67caffbd'
        c.stroke()
      }
    }
  }
  for (const e of g.ents) {
    const x = X(e.x),
      y = Y(e.y),
      r = (e.r + 0.116) * S,
      color = pigment(e.side)
    fill(c, x + 3, y + 3, r * 1.4, r * 1.05, '#12081340')
    fill(c, x + 1, y + 2, r * 1.16, r * 0.86, '#0c081585')
    if (e.c.type === 'fort' && forts.naturalWidth) {
      const palace = e.c.id === -2,
        k = forts.naturalWidth / 1254
      const w = palace ? 86 : 45,
        h = palace ? 72 : 56,
        top = y - (palace ? 46 : 38)
      // Permanent citadels are painted directly onto the board. The moving
      // troops and player-deployed buildings are independent, animated meshes.
      fill(c, x + 1, y + 4, w * 0.53, h * 0.36, '#0a090e8f')
      c.save()
      c.shadowColor = '#0c0713c4'
      c.shadowOffsetX = 4
      c.shadowOffsetY = 6
      c.shadowBlur = 9
      c.drawImage(
        forts,
        (palace ? 28 : 742) * k,
        (e.side === 1 ? 626 : 0) * k,
        (palace ? 638 : 460) * k,
        622 * k,
        x - w / 2,
        top,
        w,
        h,
      )
      c.restore()
      const beacon = top + (palace ? 6 : 12)
      const fire = 1 + sin(t * 6 + e.key) * 0.14
      glow(c, x, beacon, (e.attack > 0 ? 29 : 16) * fire, color + 'c6')
      fill(c, x, beacon, 1.4, 2.5 * fire, '#fff4dc')
      if (e.flash > 0) glow(c, x, y - 9, 32, '#ffa442c1')
    } else if (e.c.type !== 'fort') {
      fill(c, x, y, r, r * 0.78, color + '68')
      ring(c, x, y, r, r * 0.78, '#171424', 3.4)
      ring(c, x, y, r, r * 0.78, color, 1.6)
    }
  }
}

function indicators(c, e) {
  if (e.c.type === 'unit' && e.hp === e.max && !e.shield && !e.stun && !e.frenzy && !e.slow && !e.poison && !e.delay) return
  const x = X(e.x),
    y = Y(e.y),
    top = Y(e.y, height(e))
  const fort = e.c.type === 'fort',
    wide = e.c.id === -2
  const w = wide ? 58 : fort ? 44 : e.c.id === 5 ? 13 : e.c.id === 2 ? 27 : 19,
    h = fort ? 5 : 2.5
  const a = Math.round(x - w / 2),
    b = Math.max(fort ? 14 : 3, Math.round(top - h - (fort ? 3 : e.c.id === 5 ? 5 : 10)))
  const color = pigment(e.side)
  if (fort) {
    c.font = '11.5px "Ithaca Display", system-ui, sans-serif'
    c.textAlign = 'center'
    c.lineWidth = 3.2
    c.strokeStyle = '#1a0e15'
    c.fillStyle = '#fff6da'
    const txt = String(Math.ceil(e.hp))
    c.strokeText(txt, x, b - 3)
    c.fillText(txt, x, b - 3)
    if (wide) {
      const k = e.side === 1 ? 1 : -1
      glow(c, x + k * 12, y - 12, 17, '#ffc25538')
    }
  }
  c.fillStyle = '#120f19'
  c.fillRect(a - 1.25, b - 1.2, w + 2.5, h + 2.4)
  c.fillStyle = color
  c.fillRect(a, b, (w * e.hp) / e.max, h)
  c.fillStyle = '#ffffff82'
  c.fillRect(a, b, (w * e.hp) / e.max, 1)
  if (e.shield > 0) {
    c.fillStyle = '#fff4a4'
    c.fillRect(a, b - 2.7, (w * e.shield) / e.maxShield, 2)
    ring(c, x, y - 13, 16, 18, '#fff0b066')
  }
  if (e.poison > 0 || e.frenzy > 0 || e.slow > 0) {
    const tint = e.poison ? '#a3f929' : e.frenzy ? '#ffb125' : '#7cdfff'
    for (let i = 0; i < 4; i++) {
      const phase = (e.age + i * 0.25) % 1
      fill(c, x + 10 * cos(i * 4 + e.age * 3), y - phase * 26, 1.6, 1.6, tint)
    }
  }
  if (e.stun > 0) {
    for (let i = 0; i < 3; i++)
      fill(c, x + 10 * cos(e.age * 9 + i * 2.1), b - 5 + 2 * sin(e.age * 9 + i * 2.1), 1.72, 1.72, '#ffdf46')
  }
  if (e.delay > 0) ring(c, x, y, 16, 12, '#fff9d4', 1)
}
function missiles(c, g) {
  for (const m of g.missiles) {
    if (m.travel < 0) continue
    const t = m.travel / m.duration,
      a = m.src,
      b = m.target,
      kind = a.c.shot
    const tint =
      a.side === b.side
        ? '#64ffb7'
        : {
            spark: '#99baff',
            wind: '#d2f5ff',
            fire: '#ff982f',
            hex: '#9dff54',
            song: '#fa78ff',
            tide: '#56ecff',
            thread: '#ffde54',
          }[kind]
    const sx = X(m.x),
      sy = Y(m.y, height(a) * 0.73),
      dx = X(b.x) - sx,
      dy = Y(b.y, height(b) * 0.55) - sy
    const pos = (p) => [sx + dx * p, sy + dy * p - 13 * sin(PI * p)]
    const [x, y] = pos(t),
      [tx, ty] = pos(Math.max(0, t - 0.24))
    if (tint) {
      line(c, tx, ty, x, y, tint + '88', 3)
      glow(c, x, y, kind === 'tide' ? 18 : 12, tint)
      fill(c, x, y, kind === 'tide' ? 5 : 3, 3, '#fff4d1')
    } else {
      line(c, tx, ty, x, y, '#372111', 3.1)
      line(c, tx, ty, x, y, kind === 'bolt' ? '#ffb638' : '#ffefc5', 1.63)
      fill(c, x, y, 1.73, 1.73, '#ffffff')
    }
  }
}

const tintFor = (e) =>
  e.type === 'spell'
    ? {
        10: '#dbacff',
        12: '#ff892c',
        24: '#d28448',
        25: '#77efc4',
        26: '#ffec9c',
        27: '#aff6ff',
        40: '#ff7826',
        41: '#a0b2ff',
        42: '#f2cd7b',
        43: '#ffbd38',
      }[e.id] || '#48cfff'
    : e.type === 'protect' || e.type === 'frenzy'
      ? '#ffcc44'
      : e.type === 'splash'
        ? '#6ff3ff'
        : e.type === 'heal'
          ? '#7bffb0'
          : e.type === 'hex'
            ? '#c9ff41'
            : e.type === 'fall'
              ? '#ffbd52'
              : pigment(e.side)

function effect(c, f) {
  const color = tintFor(f),
    x = X(f.x),
    y = Y(f.y),
    p = f.p,
    spell = f.type === 'spell',
    fall = f.type === 'fall'
  const radius = spell
    ? cards[f.id].radius * S
    : f.radius
      ? f.radius * S
      : fall && f.id < 0
        ? 36
        : f.type === 'heal'
          ? 10
          : 17
  c.save()
  c.globalAlpha = Math.min(1, 2 - 2 * p)
  if (f.type === 'chain') {
    let ax = X(f.fromX),
      ay = Y(f.fromY) - 11
    for (let i = 1; i <= 7; i++) {
      const k = i / 7,
        bx = X(f.fromX) * (1 - k) + x * k + sin(i * 4 + p * 14) * 4,
        by = Y(f.fromY) * (1 - k) + y * k - 11 + cos(i * 7) * 4
      line(c, ax, ay, bx, by, '#5f75ff88', 7)
      line(c, ax, ay, bx, by, '#e2f7ff', 1.75)
      ax = bx
      ay = by
    }
  }
  if (f.type === 'energy') {
    c.font = '15px "Ithaca Display", system-ui, sans-serif'
    c.textAlign = 'center'
    c.fillStyle = '#aff6ff'
    c.fillText('+1', x, y - 30 - 19 * p)
  }
  if (spell && f.id === 24) {
    for (let j = 0; j < 7; j++) {
      let ax = x,
        ay = y
      for (let i = 1; i <= 6; i++) {
        const a = (j * tau) / 7 + sin(i * 2.8) * 0.08,
          dist = radius * i * 0.17
        const bx = x + cos(a) * dist,
          by = y + sin(a) * dist * tilt
        line(c, ax, ay, bx, by, '#2c1910', 5 - i * 0.4)
        line(c, ax, ay, bx, by, '#ffcd58', 1)
        ax = bx
        ay = by
      }
    }
  }
  if (spell && f.id === 10) {
    for (let j = 0; j < 3; j++) {
      let px = x,
        py = y
      for (let i = 1; i <= 16; i++) {
        const xx = x + sin(113 * i * (j + 1) + Math.floor(p * 8) * 91) * (i + 5) + i * (j - 1) * 3,
          yy = y - i * 29
        line(c, px, py, xx, yy, '#c566ff52', 10)
        line(c, px, py, xx, yy, '#ffedfb', j ? 1 : 3.1)
        px = xx
        py = yy
      }
    }
  }
  if (spell && f.id === 12) {
    for (let i = 0; i < 22; i++) {
      const xx = x + radius * sin(i * 74) * cos(i),
        yy = y + radius * 0.8 * cos(i * 74),
        z = Math.max(0, (0.37 - p + i * 0.016) * 160)
      line(c, xx + z * 0.4, yy - z, xx + (0.4 * z + 7), yy - z - 17, '#ff7706', 2.8)
      line(c, xx + z * 0.4, yy - z, xx + (0.4 * z + 4), yy - z - 11, '#ffdf7a', 1.45)
      glow(c, xx + z * 0.4, yy - z, 11, '#ff7812')
    }
  }
  const r = radius * (0.28 + 0.82 * Math.sqrt(p))
  glow(c, x, y - 7, r * 1.48, color + 'b3')
  ring(c, x, y, r, r * tilt, color, 2.7 * (1 - p) + 0.26)
  for (let i = 0; i < (spell ? 22 : 9); i++) {
    const a = i * 2.4,
      k = 0.46 + 0.61 * Math.abs(sin(34 * i))
    const xx = x + r * cos(a) * k,
      yy = y + r * 0.61 * sin(a) * k - (12 + 22 * k) * (fall ? sin(p * PI) : p)
    c.fillStyle = i % 2 ? color : '#fffad4'
    c.fillRect(xx, yy, 1.9, 2.45)
  }
  c.restore()
}

function token(c, atlas, id, side, x, y, r) {
  c.save()
  fill(c, x, y, r + 2, r + 2, '#19101d')
  ring(c, x, y, r, r, pigment(side), 2.4)
  c.beginPath()
  c.arc(x, y, r - 1, 0, tau)
  c.clip()
  const sheet = atlas[id >> 4]
  if (id >= 0 && sheet?.naturalWidth) {
    const w = sheet.naturalWidth / 4
    c.drawImage(sheet, (id % 4) * w, (id % 16 >> 2) * w, w, w, x - r, y - r, r * 2, r * 2)
  } else {
    c.fillStyle = side === 1 ? '#0d5388' : '#8b172d'
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
    c.fillStyle = '#ffda92'
    c.font = 'bold ' + r * 1.35 + 'px system-ui,sans-serif'
    c.textAlign = 'center'
    c.fillText(id === -2 ? '♛' : id === -3 ? '✦' : '♜', x, y + r * 0.49)
  }
  c.restore()
}
function preview(c, aim, g, atlas) {
  if (aim.slot < 0 || !aim.pointer) return
  const { x, y } = aim.pointer,
    card = cards[g.sides[1].hand[aim.slot]]
  const a = X(x),
    b = Y(y),
    error = refusal(g, 1, aim.slot, x, y),
    tint = error ? '#ff725d' : card.friendly ? '#85ffc3' : '#87f8ff'
  const distance = card.radius || card.range
  const r = distance * S
  if (distance > 1) {
    fill(c, a, b, r, r * tilt, tint + '29')
    ring(c, a, b, r, r * tilt, tint, 1.6)
  }
  if (!card.radius) {
    c.globalAlpha = 0.88
    token(c, atlas, card.id, error ? -1 : 1, a, b - 16, 16)
    c.globalAlpha = 1
  }
  ring(c, a, b, 8, 6, tint, 2)
  fill(c, a, b, 2.2, 2, tint)
  if (error) {
    const xx = clamp(a, 62, W - 62),
      yy = clamp(b - 48, 22, H - 27)
    c.textAlign = 'center'
    c.font = 'bold 12px system-ui'
    c.lineWidth = 4
    c.strokeStyle = '#240d11'
    c.strokeText(error, xx, yy)
    c.fillStyle = '#ffe1d7'
    c.fillText(error, xx, yy)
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
    for (const e of events)
      if (['fall', 'spawn', 'hex', 'heal', 'splash', 'spell', 'chain', 'energy', 'protect', 'frenzy'].includes(e.type))
        sparks.push({ ...e, p: 0, duration: e.type === 'spell' || e.type === 'fall' ? 0.56 : 0.34 })
    sparks = sparks.filter((f) => (f.p += dt / f.duration) < 1)
    for (const f of sparks) effect(c, f)
    for (const e of g.ents) indicators(c, e)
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
