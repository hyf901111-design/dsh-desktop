import type { Point } from './layout'
import type { Track } from './routes'

const { sin, cos, PI, min, max } = Math
const smooth = (x: number) => x * x * (3 - 2 * x)
export const shortAngle = (delta: number) => Math.atan2(sin(delta), cos(delta))

export type Foot = { x: number; z: number; pitch: number; yaw: number; lift: number; swing: boolean }
type Mark = Point & { yaw: number; s: number; width: number }
type Step = { start: number; end: number; from: Mark; to: Mark }

function heading(track: Track, s: number) {
  const a = track.at(s - 0.387),
    b = track.at(s + 0.398)
  return Math.atan2(b.x - a.x, b.z - a.z)
}

// Contacts are fixed in room coordinates, even on a bend. Only the swinging
// foot interpolates. The first and last half-steps start/end with both feet down.
export class Steps {
  readonly stride: number
  readonly lead: number
  readonly bySide: [Step[], Step[]] = [[], []]
  constructor(
    readonly track: Track,
    energy: number,
    lead: number,
  ) {
    const count = Math.max(1, Math.ceil(track.length / (0.518 + 0.047 * energy)))
    this.lead = lead
    this.stride = track.length / count
    const mark = (index: number, side: number): Mark => {
      const s = index * this.stride
      const p = track.at(s),
        yaw = heading(track, s)
      const width = side * (index === 0 || index === count ? 0.119 : 0.091 + 0.009 * (1 - energy))
      return { x: p.x + width * cos(yaw), z: p.z - width * sin(yaw), yaw, s, width }
    }
    for (let j = 0; j <= count; j++) {
      const side = j % 2 ? -lead : lead
      this.bySide[side > 0 ? 1 : 0].push({
        start: max(0, j - 0.402) * this.stride,
        end: min(count, j + 0.427) * this.stride,
        from: mark(max(0, j - 1), side),
        to: mark(min(count, j + 1), side),
      })
    }
  }
  facing(s: number) {
    return heading(this.track, s)
  }
  anticipation(s: number, yaw: number) {
    return max(-0.67, min(0.67, shortAngle(this.facing(s + 0.43) - yaw)))
  }
  private step(side: number, progress: number) {
    const marks = this.bySide[side > 0 ? 1 : 0]
    const index = Math.floor((progress / this.stride + (side === this.lead ? 1 : 0)) / 2)
    return marks[max(0, min(marks.length - 1, index))]!
  }
  foot(side: number, p: Point & { progress: number; yaw: number }): Foot {
    const { from, to, start, end } = this.step(side, p.progress)
    const t = max(0, min(1, (p.progress - start) / (end - start)))
    const ease = smooth(t)
    const direction = shortAngle(to.yaw - from.yaw)
    let angle = from.yaw + direction * ease
    // Preserve the outside arc through turns and a small clearance for the
    // passing ankle. A heel strike follows a toe-led push off.
    const roll = sin(PI * t) ** 2
    const arc = side * roll * (0.012 + 0.018 * Math.abs(direction))
    let mark: Mark = t <= 0 ? from : to
    if (t > 0 && t < 1) {
      // Follow the swept path of the hip. A straight line between the two
      // footprints cuts across the support leg at 90-degree corners.
      const s = from.s + (to.s - from.s) * ease
      const centre = this.track.at(s)
      angle += shortAngle(this.facing(s) - angle) * roll
      const width = from.width + (to.width - from.width) * ease + arc
      mark = { x: centre.x + width * cos(angle), z: centre.z - width * sin(angle), yaw: angle, s, width }
      // At a tight final turn the two curve normals can converge. Steer
      // only the airborne ankle around the planted one, never slide a shoe.
      const other = this.step(-side, p.progress)
      const fixed = p.progress < other.start ? other.from : other.to
      const ax = mark.x - fixed.x,
        az = mark.z - fixed.z
      const gap = Math.hypot(ax, az)
      if (gap < 0.193) {
        const push = ((0.193 - gap) * smooth(min(1, roll * 8))) / max(0.0001, gap)
        mark.x += ax * push
        mark.z += az * push
      }
    }
    const dx = mark.x - p.x,
      dz = mark.z - p.z
    // The heel rises before the foot passes the planted ankle, then the
    // toe lifts for contact. The ankle's peak occurs before mid-swing.
    const pitch = sin(PI * t) * (0.399 * cos(PI * t) + 0.091)
    const height = 0.077 * roll * (1 + 0.26 * cos(PI * t))
    return {
      x: dx * cos(p.yaw) - dz * sin(p.yaw),
      z: dx * sin(p.yaw) + dz * cos(p.yaw),
      yaw: shortAngle(angle - p.yaw) + side * 0.069,
      pitch,
      lift: height + max(0.19 * pitch, -0.093 * pitch),
      swing: t > 0 && t < 1,
    }
  }
}
