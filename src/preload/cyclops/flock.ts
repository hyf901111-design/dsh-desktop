import type { CaveGame, Point } from './game'

export type Sheep = Point & {
  target: Point
  wait: number
  left: boolean
  startle: number
  walking: boolean
  stride: number
}

export function flock(width: number, height: number): Sheep[] {
  return (
    [
      [0.14, 0.57],
      [0.26, 0.63],
      [0.86, 0.36],
      [0.74, 0.425]
    ] as const
  ).map(([x, y], i) => ({
    x: x * width,
    y: y * height,
    target: { x: x * width, y: y * height },
    wait: i < 2 ? 1.2 : 3.6,
    left: i >= 2,
    startle: 0,
    walking: false,
    stride: 0
  }))
}

function bound(value: number, max: number) {
  return Math.min(max - 26, Math.max(26, value))
}

// Two small groups set off in turns. The second sheep trails the first,
// and each can independently flee a collision or a passing giant.
export function moveFlock(game: CaveGame, dt: number, random: () => number) {
  const { sheep, hero, boss, rocks, width, height } = game
  for (const [i, s] of sheep.entries()) {
    s.wait -= dt
    s.startle = Math.max(0, s.startle - dt)
    if (i % 2 === 0 && s.wait <= 0) {
      const dir = s.x < width * 0.5 ? 1 : -1
      const x = width * (0.5 + dir * (0.12 + 0.22 * random()))
      const y = height * (0.26 + 0.46 * random())
      s.target = { x, y }
      s.wait = 5.2 + random() * 3.8
      const second = sheep[i + 1]!
      second.target = { x: x - dir * 39, y: y + 29 }
      second.wait = 0.42
    }
    let dx = s.target.x - s.x,
      dy = s.target.y - s.y
    const dist = Math.hypot(dx, dy)
    if (dist < 3 || (i % 2 && s.wait > 0)) dx = dy = 0
    else {
      dx /= dist
      dy /= dist
    }
    let speed = 48 + (i % 2) * 4
    const avoid = (p: Point, space: number, weight: number) => {
      const ax = s.x - p.x,
        ay = s.y - p.y,
        d = Math.hypot(ax, ay)
      if (d >= space) return
      const k = ((1 - d / space) * weight) / (d || 1)
      dx += (d ? ax : i % 2 ? 1 : -1) * k
      dy += ay * k
    }
    for (const r of rocks) avoid(r, r.radius + 25, 4)
    for (const other of sheep) if (s !== other) avoid(other, 40, 4)
    const near = Math.hypot(s.x - hero.x, s.y - hero.y) < 33
    if (near || Math.hypot(s.x - boss.x, s.y - boss.y) < 60) s.startle = Math.max(s.startle, 0.28)
    if (s.startle) {
      speed = 115
      avoid(boss, 94, 5)
      avoid(hero, 60, 5)
      // Keep a gap even when pressed against a wall.
      if (near) dy += s.y < height * 0.5 ? 1.8 : -1.8
    }
    const k = (dt * speed) / Math.max(1, Math.hypot(dx, dy))
    const x = bound(s.x + dx * k, width),
      y = bound(s.y + dy * k, height)
    const step = Math.hypot(x - s.x, y - s.y)
    s.walking = step > dt * 5
    if (s.walking) {
      if (Math.abs(x - s.x) > dt * 6) s.left = x < s.x
      s.stride = (s.stride + step / 5) % 4
      s.x = x
      s.y = y
    }
  }
}

// Brushing the flock briefly slows an approach, never retreat or a dodge.
export function inFlock(g: CaveGame, move: Point) {
  if (g.phase === 'warn' || g.phase === 'rush') return false
  return g.sheep.some((s) => {
    const x = s.x - g.hero.x,
      y = s.y - g.hero.y
    return x * x + y * y < 24 * 24 && x * move.x + y * move.y > 0
  })
}

// Test only the segment travelled this tick. A sheep hidden behind the
// giant must never absorb a hit aimed at the giant.
export function intercept(g: CaveGame, from: Point, to: Point) {
  const dx = to.x - from.x,
    dy = to.y - from.y
  const length = dx * dx + dy * dy
  if (!length) return
  for (const [i, s] of g.sheep.entries()) {
    if (Math.hypot(s.x - g.boss.x, s.y - g.boss.y) < 56) continue
    const t = Math.min(1, Math.max(0, ((s.x - from.x) * dx + (s.y - from.y) * dy) / length))
    const x = from.x + t * dx,
      y = from.y + t * dy
    if (Math.hypot((x - s.x) / 13, (y - s.y) / 8) > 1) continue
    s.startle = 0.58
    s.target = { x: bound(s.x + (dy >= 0 ? 1 : -1) * 70, g.width), y: bound(s.y + (dx >= 0 ? -1 : 1) * 53, g.height) }
    s.wait = i % 2 ? 0 : 1.8
    return { x, y }
  }
}
