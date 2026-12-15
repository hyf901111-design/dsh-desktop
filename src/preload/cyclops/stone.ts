import { Etching } from './pixels'
import { fallRadius, smooth, type CaveGame, type Point } from './game'

type Context = CanvasRenderingContext2D
// Paint the light-catching edge, the broken ledge below it and the dark
// bed separately. Work in stone coordinates so that the grain never swims.
const ridges = [
  [6, 14, 21, 24, 22, 22, 19, 12, 4],
  [3, 13, 14, 18, 19, 26, 24, 17, 6],
  [5, 16, 24, 25, 21, 15, 14, 9, 3],
  [4, 10, 16, 21, 22, 21, 20, 13, 5]
]
const rocks = ridges.map((heights, index) => {
  const stone = new Etching()
  let seed = 2026 + index
  const grain = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 24) / 256
  for (let x = -18; x <= 18; x++) {
    const u = (x + 18) / 4.5
    const i = Math.min(7, Math.floor(u))
    const top = -Math.round(heights[i]! + (heights[i + 1]! - heights[i]!) * (u - i) + 2 * grain())
    const foot = Math.round(1 - Math.abs(x) * 0.18 - 2 * grain())
    const lip = top + Math.round(1 + (0.22 + 0.12 * Math.sin(u * 2)) * -top)
    for (let y = top; y <= foot; y++) {
      const cut = x - Math.floor(y * 0.48) + index * 5
      const level = y === top ? 16 : y < lip ? 10 : y === lip || y > foot - 3 ? 0 : cut % 9 < 2 ? 2 : 5
      stone.dot(x, y, grain() * 16 < level)
    }
    if (grain() < 0.46) stone.dot(x, foot + 1)
  }
  const cleft = [-5, 6, -7, 3][index]!
  stone.line(cleft, -21, cleft - 4, -14, 0, 2)
  stone.line(cleft - 4, -14, cleft - 2, -12, 0, 2)
  stone.line(cleft - 2, -12, cleft - 6, -5, 0, 2)
  stone.line(cleft - 2, -11, cleft - 5, -5, 12)
  stone.line(-16, -6, -10, -12, 16)
  stone.line(9, -4, 14, -9, 11)
  stone.line(-12, 1, -6, 1, 9)
  return stone
})

export function stone(c: Context, x: number, base: number, radius: number, seed: number) {
  rocks[seed & 3]!.draw(c, x, base, radius / 18)
}

export function boulder(c: Context, p: Point, r: number) {
  const base = p.y + r * 0.65
  const seed = Math.round(r * 11)
  stone(c, p.x, base, r, seed)
  stone(c, p.x - r * 0.76, base + 1, r * 0.39, seed + 1)
  stone(c, p.x + r * 0.64, base + 2, r * 0.3, seed + 2)
  stone(c, p.x - r * 0.32, base + 4, r * 0.18, seed + 3)
}

// Loose grit arrives first. The dust at the rim of the shadow stays
// at the real impact radius throughout the warning, including reduced motion.
export function fallingStones(c: Context, g: CaveGame, reduced: boolean) {
  for (const [i, p] of g.drops.entries()) {
    const t = g.progress
    const r = fallRadius
    c.fillStyle = '#fff'
    c.beginPath()
    c.arc(p.x, p.y, r, 0, Math.PI * 2)
    c.fill()
    c.fillStyle = '#000'
    for (let n = 0; n < 86; n++) {
      const a = n * 2.4
      const d = r - (n % 4) * (n % 7) * 0.45
      c.fillRect(
        Math.round(p.x + d * Math.cos(a)),
        Math.round(p.y + d * Math.sin(a)),
        n % 4 === 0 ? 3 : 1,
        t > 0.75 ? 2 : 1
      )
    }
    const fall = Math.max(0, (t - 0.38 - i * 0.045) / (0.62 - i * 0.045))
    const height = p.y + g.padY + 24
    if (!reduced) {
      for (let n = 0; n < 13; n++) {
        const age = (t * 1.82 + n * 0.53) % 1
        const x = p.x + 22 * Math.cos(6 * i + 2.4 * n)
        const y = p.y - height * (1 - age * age)
        c.fillRect(Math.round(x), Math.round(y), 1 + (n % 2), 2 + (n % 3))
      }
    }
    if (fall > 0 || reduced) {
      const y = p.y - (reduced ? 14 : height * (1 - fall * fall))
      const radius = reduced ? 16 : 10 + 11 * smooth(0, 1, fall)
      stone(c, p.x, y + radius * 0.6, radius, 2 + i)
      stone(c, p.x + radius, y - 7, 0.36 * radius, i)
    }
  }
}
