// The Worker and the sidebar run the same fixed-step simulation. Only
// game actions are sent, never raw keystrokes or pointer movement.
import { CaveGame, step } from './game.ts'

export function caveRandom(seed: number) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const maxTicks = (10 * 60) / step
const maxEvents = 8192
type Event = [number, 'size' | 'move' | 'release', number, number] | [number, 'pull' | 'cancel']
export class RunLog {
  events: Event[] = []
  ticks = 0
  private dx = 0
  private dy = 0
  private record(e: Event) {
    if (this.events.length <= maxEvents) this.events.push(e)
  }
  tick(dx: number, dy: number) {
    if (this.dx !== dx || this.dy !== dy) {
      this.record([this.ticks, 'move', dx, dy])
      this.dx = dx
      this.dy = dy
    }
    this.ticks++
  }
  size(w: number, h: number) {
    this.record([this.ticks, 'size', w, h])
  }
  pull() {
    this.record([this.ticks, 'pull'])
  }
  cancel() {
    this.record([this.ticks, 'cancel'])
  }
  release(x: number, y: number) {
    this.record([this.ticks, 'release', x, y])
  }
}

export function verifyVictory(seed: number, hard: boolean, elapsed: number, ticks: number, events: Event[]) {
  if (
    !Number.isSafeInteger(ticks) ||
    ticks < 1 ||
    ticks > maxTicks ||
    ticks * step > elapsed + 1 ||
    !Array.isArray(events) ||
    !events.length ||
    events.length > maxEvents ||
    events[0]?.[0] !== 0 ||
    events[0]?.[1] !== 'size'
  )
    return false
  const g = new CaveGame(hard, undefined, caveRandom(seed))
  g.enter(true)
  let dx = 0,
    dy = 0,
    t = 0
  for (const event of events) {
    if (!Array.isArray(event)) return false
    const [at, action, x, y] = event
    if (!Number.isSafeInteger(at) || at < t || at >= ticks) return false
    while (t < at) {
      g.tick(step, dx, dy)
      t++
    }
    if (g.scene === 'lost' || g.scene === 'won') return false
    switch (action) {
      case 'size':
        if (![x, y].every((n) => Number.isInteger(n) && n >= 1 && n <= 32768)) return false
        g.resize(x, y)
        break
      case 'move':
        if (![x, y].every((n) => n === -1 || n === 0 || n === 1)) return false
        dx = x
        dy = y
        break
      case 'pull':
        g.pull()
        break
      case 'cancel':
        g.cancel()
        break
      case 'release':
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          x < -g.padX ||
          x > g.width + g.padX ||
          y < -g.padY ||
          y > g.height + g.padY
        )
          return false
        g.aim = { x, y }
        g.release()
        break
      default:
        return false
    }
  }
  for (; t < ticks; t++) {
    g.tick(step, dx, dy)
    if (g.scene === 'won') return t + 1 === ticks
    if (g.scene === 'lost') return false
  }
  return false
}
