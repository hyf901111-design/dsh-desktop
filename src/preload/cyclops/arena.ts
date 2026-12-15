import type { Point } from './game'

export type Block = Point & { radius: number }
const heroRadius = 10
// Exclude the swinging arms, but include the planted feet. These are also
// the radii of the warning at either end of a rush.
export const contactX = 52,
  contactY = 68
export const contactDistance = (p: Point, b: Point) => Math.hypot((p.x - b.x) / contactX, (p.y - b.y) / contactY)

// Keep the border artwork and its solid shapes in the same coordinate system.
// The arch stays centred, the wall tiles stretch, the rubble hugs the corners.
export function arena(width: number, height: number) {
  const tile = Math.min(width, height * 1.2, 442)
  const side = (width - tile) / 2
  const edge = tile * 0.24
  const scale = tile / 500
  const blocks: Block[] = []
  function place(x: number, y: number, r: number) {
    blocks.push({ x, y, radius: r * scale })
  }
  const top = (x: number, y: number, r: number) => place(side + x * scale, y * scale, r)
  // The steps between the columns are clear.
  for (const sign of [-1, 1]) {
    top(250 + sign * 65, 30, 24)
    top(250 + sign * 65, 64, 26)
    top(250 + sign * 102, 65, 17)
    const x = (n: number) => (sign < 0 ? n * scale : width - n * scale)
    const bottom = (n: number) => height - (n * edge) / 100
    place(x(21), bottom(47), 23)
    place(x(34), bottom(20), 32)
    place(x(63), bottom(8), 18)
    const wall = (y: number) => edge + ((y - 120) / 530) * (height - 2 * edge)
    place(x(4), wall(201), 26)
    place(x(0), wall(445), 25)
    place(x(2), wall(627), 17)
  }
  // Close the tiny pocket behind the amphora when resizing to a square.
  top(471, 37, 25)
  top(452, 67, 22)
  top(478, 84, 15)
  top(12, 75, 19)
  return { tile, side, edge, blocks }
}

// Project the proposed position out along the contact normal. Motion along
// the tangent survives, so a diagonal input can slide past a prop.
function separate(p: Point, other: Point, rx: number, ry = rx) {
  const dx = p.x - other.x,
    dy = p.y - other.y
  const d2 = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
  if (d2 >= 1 - 1e-8) return false
  const scale = 1 / (Math.sqrt(d2) || 1)
  p.x = other.x + (d2 ? dx * scale : rx)
  p.y = other.y + dy * scale
  return true
}
export function constrain(
  p: Point,
  width: number,
  height: number,
  blocks: Block[],
  rocks: Block[],
  boss: Point,
  previous?: Point
) {
  const inside = (q: Point) => q.x >= 24 && q.x <= width - 24 && q.y >= 33 && q.y <= height - 28
  for (let n = 0; n < 6; n++) {
    let touched = separate(p, boss, contactX, contactY)
    for (const obstacles of [blocks, rocks]) {
      for (const obstacle of obstacles) if (separate(p, obstacle, heroRadius + obstacle.radius)) touched = true
    }
    if (!touched && inside(p)) return
    p.x = Math.min(width - 24, Math.max(24, p.x))
    p.y = Math.min(height - 28, Math.max(33, p.y))
  }
  // Resizing can close a gap around a stationary player. Find the closest
  // open spot only when simultaneous contacts cannot be resolved locally.
  const free = (q: Point) =>
    inside(q) &&
    contactDistance(q, boss) >= 1 - 0.00001 &&
    blocks.every((b) => Math.hypot(q.x - b.x, q.y - b.y) >= b.radius + heroRadius - 0.0001) &&
    rocks.every((b) => Math.hypot(q.x - b.x, q.y - b.y) >= b.radius + heroRadius - 0.0001)
  if (free(p)) return
  if (previous && free(previous)) {
    Object.assign(p, previous)
    return
  }
  for (let r = 1; r < 150; r += 2) {
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16
      const q = { x: p.x + r * Math.cos(a), y: p.y + r * Math.sin(a) }
      if (free(q)) {
        Object.assign(p, q)
        return
      }
    }
  }
}
