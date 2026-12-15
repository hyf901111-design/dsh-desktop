import type { CaveGame, Point } from './game'
import { contactDistance } from './arena.ts'

// A leader, two staggered ewes and a smaller trailing lamb. Slots are in
// world units, keeping the group together even in a very tall pane.
const slots = [
  [0, 0],
  [-30, -14],
  [-27, 17],
  [-57, 3]
] as const

export type Sheep = Point & {
  target: Point
  rank: number
  direction: number
  wait: number
  left: boolean
  startle: number
  walking: boolean
  stride: number
}

export function flock(width: number, height: number): Sheep[] {
  return [1, -1].flatMap((direction, group) =>
    slots.map(([dx, dy], rank) => {
      const x = width * (group ? 0.71 : 0.29) + direction * dx,
        y = height * (group ? 0.41 : 0.565) + dy
      return {
        x,
        y,
        target: { x, y },
        rank,
        direction,
        wait: group ? 3.6 : 1.2,
        left: direction < 0,
        startle: 0,
        walking: false,
        stride: rank
      }
    })
  )
}

function bound(value: number, max: number) {
  return Math.min(max - 26, Math.max(26, value))
}

// Only the leader picks a destination. Followers track a moving slot,
// catching up after yielding to another animal, an obstacle or the player.
export function moveFlock(game: CaveGame, dt: number, random: () => number) {
  const { sheep, hero, boss, rocks, width, height } = game
  for (const [i, s] of sheep.entries()) {
    const lead = sheep[i - s.rank]!
    s.wait -= dt
    s.startle = Math.max(0, s.startle - dt)
    if (!s.rank && s.wait <= 0) {
      s.direction = s.x < width * 0.5 ? 1 : -1
      s.target.x = width * (0.5 + s.direction * (0.13 + 0.15 * random()))
      s.target.y = height * ((i === 0 ? 0.54 : 0.27) + 0.14 * random())
      s.wait = Math.hypot(s.target.x - s.x, s.target.y - s.y) / 49 + 2.8 + random() * 2.5
      for (let j = 1; j < slots.length; j++) sheep[i + j]!.wait = 0.105 * j
    }
    if (s.rank && s.wait <= 0 && s.startle <= 0.28) {
      const [x, y] = slots[s.rank]!
      s.target.x = bound(lead.x + lead.direction * x, width)
      s.target.y = bound(lead.y + y, height)
    }
    let dx = s.target.x - s.x,
      dy = s.target.y - s.y
    const dist = Math.hypot(dx, dy)
    let speed = s.rank ? Math.min(92, 55 + dist * 0.64) : 49
    if (!s.rank) {
      // Wait for a straggler detouring around a boulder instead of leaving it behind.
      for (let j = 1; j < slots.length; j++) {
        const member = sheep[i + j]!
        if (Math.hypot(member.x - s.x, member.y - s.y) > 97) speed = 10
      }
    }
    if (dist < 2 || (s.rank && s.wait > 0)) dx = dy = 0
    else {
      const divisor = Math.max(dist, s.rank ? 9 : 5)
      dx /= divisor
      dy /= divisor
    }
    const avoid = (p: Point, space: number, weight: number, detour = false) => {
      const ax = s.x - p.x,
        ay = s.y - p.y,
        d = Math.hypot(ax, ay)
      if (d >= space) return
      // Follow the nearer tangent instead of oscillating against a solid.
      if (detour && d && dist > 36 && ax * dx + ay * dy < -d * 0.45) {
        const turn = ax * dy > ay * dx ? 1 : -1
        dx -= (turn * ay) / d
        dy += (turn * ax) / d
      }
      const k = ((1 - d / space) * weight) / (d || 1)
      dx += (d ? ax : i % 2 ? 1 : -1) * k
      dy += ay * k
    }
    for (const r of rocks) avoid(r, r.radius + 23, 4, true)
    for (const r of game.arena.blocks) avoid(r, r.radius + 17, 4)
    for (const other of sheep) if (s !== other) avoid(other, 30, 5)
    const near = Math.hypot(s.x - hero.x, s.y - hero.y) < 33
    if (near || Math.hypot(s.x - boss.x, s.y - boss.y) < 63) s.startle = Math.max(s.startle, 0.28)
    if (s.startle) speed = 115
    avoid(boss, 78, 5, true)
    avoid(hero, 42, 5, true)
    if (near) dy += s.y < height * 0.5 ? 1.8 : -1.8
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
  for (const s of g.sheep) {
    if (contactDistance(s, g.boss) < 1.05) continue
    const t = Math.min(1, Math.max(0, ((s.x - from.x) * dx + (s.y - from.y) * dy) / length))
    const x = from.x + t * dx,
      y = from.y + t * dy
    if (Math.hypot((x - s.x) / 13, (y - s.y) / 8) > 1) continue
    s.startle = 0.58
    s.target = { x: bound(s.x + (dy >= 0 ? 1 : -1) * 70, g.width), y: bound(s.y + (dx >= 0 ? -1 : 1) * 53, g.height) }
    s.wait = s.rank ? 0 : 1.8
    return { x, y }
  }
}
