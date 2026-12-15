import { Etching } from './pixels'
import { stone } from './stone'

const { abs, floor, round, sin, cos, PI } = Math
const grain = (n: number) => {
  const v = Math.imul(n + 571, 0x45d9f3b)
  return (Math.imul(v ^ (v >>> 16), 0x45d9f3b) >>> 24) / 256
}
const edge = (x: number) => round(x / 12)
const band = (x: number) => [0, 9, 49, 58].some((start) => x >= start && x < start + 5)

// Carve the planks and hammered straps in object space. The lid rotates
// around its back edge, with a different silhouette at each detent.
function coffer(frame: number) {
  const box = new Etching()
  const opening = Math.max(0, frame - 2) / 8
  const rise = Math.min(2, frame)
  const hinge = -38
  const angle = opening * PI * 0.54
  const left = -41
  const plank = (u: number, v: number, light: number) => {
    const patina = grain(u * 113 + v * 211)
    if (band(u)) return !band(u - 1) ? 16 : !band(u + 1) ? 0 : light + 10 * patina
    const stripe = (v + round(sin(u * 0.21 + v * 0.5))) % 6
    return (stripe === 2 ? 0 : stripe === 3 ? 9 : 1) + light * 0.36 + 8 * (patina - 0.5)
  }
  const wood = (u: number, v: number, x: number, y: number, light: number) => {
    const seam = v % 8 === 0
    const border = band(u) && !band(u - 1)
    const rivet = band(u - 2) && !band(u - 3) && v % 8 === 4
    box.tone(x, y, border || rivet ? 16 : seam ? 0 : plank(u, v, light))
  }
  // The back of the lid becomes visible as it falls away from the clasp.
  for (let u = 0; u <= 62; u++) {
    const x = left + u + 18,
      y = hinge + edge(u)
    if (opening > 0) {
      const high = Math.max(0, round(26 * sin(angle) - 11 * cos(angle)))
      for (let v = 0; v <= high; v++) {
        const rim = v === high || v === high - 3 || u === 0 || u === 62
        const rimLight = v > high - 3 || u < 4 || u > 58
        const reflection = 12 * (1 - v / 26) ** 2
        box.tone(x, y - v, rim ? 16 : rimLight ? 8 : v % 6 === 0 ? 0 : reflection + grain(u * 23 + v * 7) * 5 - 3)
      }
    }
    for (let d = 0; d <= 18; d++) {
      const lip = d === 0 || d === 18 || u === 0 || u === 62
      box.tone(x - d, y + round(d * 0.61), lip ? 16 : opening ? 13 : 0)
    }
  }
  // A barrel vault with a rounded end cap, receding behind the hinge.
  const arc = (d: number) => {
    const h = 16 * Math.sqrt(Math.max(0, 1 - ((d - 9) / 10) ** 2))
    const dx = round(d * cos(angle) - h * sin(angle) * 0.45)
    const dy = round((d * 0.61 - h) * cos(angle) - d * sin(angle) * 1.32) - rise
    return { dx, dy }
  }
  if (opening < 0.75) {
    for (let d = 0; d <= 18; d++) {
      const { dx, dy } = arc(d)
      const top = hinge + 5 + dy
      for (let y = top; y <= hinge + 5 + round(d * (0.61 * cos(angle) - 1.32 * sin(angle))); y++)
        box.tone(39 - dx, y, y === top || d === 18 ? 16 : y % 6 === 1 ? 0 : d < 3 ? 9 : 3)
    }
    for (let u = 0; u <= 62; u++) {
      const y = hinge + edge(u)
      for (let d = 0; d <= 18; d++) {
        const { dx, dy } = arc(d)
        const prev = arc(Math.max(0, d - 1))
        for (let j = Math.min(dy, prev.dy); j <= dy; j++) wood(u, d, left + u + 18 - dx, y + j, d <= 7 ? 7 : 2)
        if (d === 18) {
          const end = round(11 * cos(angle) - 24 * sin(angle)) - rise
          for (let j = dy; j <= end; j++) wood(u, j + 25, left + u + 18 - dx, y + j, 1)
          box.tone(left + u + 18 - dx, y + end, 15)
        }
      }
    }
  }
  if (opening > 0) {
    // Uneven stacks of coins with individual rims and dark edges.
    for (let i = 0; i < 21; i++) {
      const far = i < 10
      const x = (i % 10) * 5 + (far ? -18 : -29)
      const y = hinge + (far ? 3 : 9) + edge(x + 40)
      const h = round(opening * (5 + grain(i * 37) * 9 - abs(x + 5) / 7))
      for (let j = 0; j < h; j += 2) {
        box.row(y - j, x, x + 6, 0)
        box.row(y - j - 1, x, x + 6, 14)
        box.dot(x + 1 + round(grain(i + j) * 3), y - j)
      }
      box.row(y - h, x + 1, x + 5, 16)
    }
    if (opening > 0.45) {
      // Beads spill down over the stacks.
      for (let i = 0; i < 23; i++) {
        const x = round(grain(i + 1) * 47) - 23
        const y = -33 + round(4 * sin(i * 0.6))
        box.row(y, x - 1, x + 2, 0)
        box.row(y - 1, x, x + 2)
        box.dot(x, y)
      }
    }
  }
  // Trapezoidal side panel, then the foreground rails and lock.
  for (let u = 0; u <= 18; u++) {
    const top = hinge + 5 + round((18 - u) * 0.61)
    for (let v = 0; v <= 26; v++)
      box.tone(21 + u, top + v, u === 18 || v === 0 || v === 25 ? 15 : u > 15 || u < 3 ? 7 : v % 8 === 0 ? 0 : 2)
  }
  box.line(25, -14, 35, -20, 12)
  box.line(26, -13, 26, -10, 10)
  box.line(26, -10, 34, -15, 10)
  box.line(34, -15, 34, -18, 10)
  for (let u = 0; u <= 62; u++) {
    const x = left + u,
      top = -27 + edge(u)
    for (let v = 0; v <= 26; v++) {
      wood(u, v, x, top + v, 1)
      if (v < 3 || v >= 23) box.tone(x, top + v, v === 0 || v === 25 ? 16 : v === 1 || v === 24 ? 9 : 0)
    }
    if (u < 5 || u >= 58) box.row(top + 27, x, x, 12)
    if (frame > 0) box.tone(x, top - 1, frame === 1 ? 7 : 16)
  }
  box.stamp(
    [
      '    #####    ',
      '  ##.....##  ',
      ' ##..###..## ',
      '##.##...##.##',
      '#.##..#..##.#',
      '.##..###..##.',
      '#.##..#..##.#',
      '##.##...##.##',
      ' ##..###..## ',
      '  ##.....##  ',
      '    ##.##    ',
      '     ###     '
    ],
    -16,
    -26
  )
  return box
}
const poses = new Map<number, Etching>()
function sprite(frame: number) {
  if (!poses.has(frame)) poses.set(frame, coffer(frame))
  return poses.get(frame)!
}

export function drawCoffer(c: CanvasRenderingContext2D, taps: number, age: number, shake = 0) {
  const open = age >= 0
  const light = open ? 0.46 + 0.54 * Math.sin(Math.min(1, age / 1.35) * PI) : taps * 0.07
  const frame = open ? 2 + round(8 * Math.sin((Math.min(age / 0.58, 1) * PI) / 2)) : Math.min(2, taps)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 168, 88)
  c.fillStyle = '#000'
  // Same chiseled stone sprites as the arena, with reflected light along the grain.
  for (let i = 0; i < 630; i++) {
    const x = floor(168 * grain(i * 23)),
      y = round(52 + 33 * grain(i * 17))
    const intensity = 1 - abs(84 - x) / 84
    if (grain(i + 900) > intensity * (0.47 + light * 0.53)) continue
    c.fillRect(x, y, 1 + floor(grain(i + 2) ** 3 * 7), 1)
  }
  stone(c, 5, 71, 17, 0)
  stone(c, 27, 68, 8, 3)
  stone(c, 155, 65, 15, 1)
  stone(c, 138, 67, 7, 0)
  c.fillStyle = '#fff'
  c.fillRect(41, 58, 66, 15)
  c.fillStyle = '#000'
  const peak = open ? Math.max(0, 1 - abs(age - 0.52) / 0.56) : 0
  for (let i = 0; i < 3200 * peak; i++) {
    const h = grain(i * 7) * 60
    const x = round(84 + (grain(i * 83) - 0.5) * (64 + h * 0.8))
    if (grain(x * 13) * 60 > h) c.fillRect(x, round(63 - h), 1, 1)
  }
  sprite(frame).draw(c, 84 + shake, 69, 1)
  stone(c, 24, 79, 11, 2)
  stone(c, 37, 78, 5, 1)
  stone(c, 150, 81, 9, 3)
  stone(c, 128, 75, 5, 1)
  const glint = (x: number, y: number, r: number) => {
    c.fillRect(x - r, y, r * 2 + 1, 1)
    c.fillRect(x, y - r - 1, 1, r * 2 + 3)
    if (r >= 3) c.fillRect(x - 1, y - 1, 3, 3)
  }
  if (open) {
    for (let i = 0; i < 76; i++) {
      const t = (age - grain(i + 12) * 0.59) / 1.26
      if (t <= 0 || t >= 1) continue
      const x = round(82 + (grain(5 * i) - 0.5) * (34 + 96 * t))
      const y = round(40 - (26 + grain(7 * i) * 43) * t + 31 * t * t)
      if (i % 9 === 0) glint(x, y, round(2 * sin(t * PI)))
      else c.fillRect(x, y, 1, t < 0.4 ? 2 : 1)
    }
    // The brightest points briefly wash across the inner rim.
    for (let i = 0; i < 530 * peak; i++) {
      const h = grain(i * 19) ** 2 * 28
      const x = round(90 + (grain(i * 53) - 0.5) * 58)
      if (30 - h > edge(x - 61)) c.fillRect(x, round(38 - h) + edge(x - 61), 1, 1)
    }
    glint(74, 27, 2)
    glint(100, 34, 1)
  } else if (taps) glint(91, 45, taps)
  c.globalCompositeOperation = 'difference'
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 168, 88)
  c.globalCompositeOperation = 'source-over'
}
