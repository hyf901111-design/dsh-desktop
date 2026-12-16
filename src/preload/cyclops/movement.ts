import { constrain } from './arena.ts'
import { inFlock } from './flock.ts'
import { heroPace, step, type CaveGame, type Point } from './game.ts'

// Steer using the same eight directions the player can press. Record the
// chosen direction before each tick so the existing victory replay stays exact.
export class Movement {
  private slide?: { dx: number; dy: number; input: Point; left: number }

  reset() {
    this.slide = undefined
  }

  next(game: CaveGame, dx: number, dy: number): Point {
    const input = { x: dx, y: dy }
    if (this.slide && (this.slide.dx !== dx || this.slide.dy !== dy)) this.reset()
    if (game.scene !== 'fight' || (!dx && !dy)) return input
    const { hero, width, height, arena, rocks, boss } = game
    // Never walk sideways just because a key is held against a flat wall.
    const blockedX = !dx || (dx < 0 ? hero.x <= 24 : hero.x >= width - 24)
    const blockedY = !dy || (dy < 0 ? hero.y <= 33 : hero.y >= height - 28)
    if (blockedX && blockedY) {
      this.reset()
      return input
    }

    const length = Math.hypot(dx, dy)
    const stride = step * heroPace(game.charging)
    const probe = (direction: Point) => {
      const { x, y } = direction
      const pace = stride * (inFlock(game, direction) ? 0.6 : 1)
      const scale = pace / Math.hypot(x, y)
      const p = { x: hero.x + x * scale, y: hero.y + y * scale }
      constrain(p, width, height, arena.blocks, rocks, boss, hero)
      const mx = p.x - hero.x
      const my = p.y - hero.y
      return {
        forward: (dx * mx + dy * my) / (pace * length),
        side: (dx * my - dy * mx) / (pace * length)
      }
    }
    const direct = probe(input)
    // Commit briefly to the chosen side to avoid oscillating in a pocket.
    // A turn, a key release or a clear forward path always takes priority.
    if (this.slide && direct.forward < 0.75 && this.slide.left-- > 0) {
      const path = probe(this.slide.input)
      if (Math.hypot(path.forward, path.side) > 0.2) return this.slide.input
    }
    this.reset()
    if (direct.forward >= 0.25) return input

    let best = input
    let score = direct.forward + Math.abs(direct.side) * 0.5
    for (const turn of [1, -1]) {
      const adjacent = { x: Math.sign(dx - turn * dy), y: Math.sign(dy + turn * dx) }
      const path = probe(adjacent)
      const value = path.forward + Math.abs(path.side) * 0.5
      if (value > score + 0.01) {
        best = adjacent
        score = value
      }
    }
    // Wedged between two solids: a short sidestep can leave the pinch point
    // even when both diagonals are blocked. Never reverse the requested input.
    const trapped = score < 0.15
    if (trapped) {
      for (const turn of [1, -1]) {
        const side = { x: -turn * dy, y: turn * dx }
        const path = probe(side)
        const value = turn * path.side + Math.min(0, path.forward) * 0.5
        if (value > Math.max(score, 0.2)) {
          best = side
          score = value
        }
      }
    }
    if (best !== input) this.slide = { dx, dy, input: best, left: trapped ? 22 : 7 }
    return best
  }
}
