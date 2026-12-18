// This module runs in the desktop game and the hosted quota Worker.
// Only changes to the helm are recorded, never raw keyboard or pointer data.
import { currentCourse, distance, step, voyage } from './course.js'

export const tickSeconds = 1 / 120
const maxTicks = 180 * 120
const maxChanges = 8192
export function beginVoyage(seed, retry, course = currentCourse) {
  const g = voyage(seed, course)
  g.time = 0
  if (retry) {
    g.t = g.run = 0
    g.d = distance(0)
    g.retry = true
  }
  return g
}

export class VoyageLog {
  ticks = 0
  events = []
  axis = 0
  tick(axis) {
    if (axis !== this.axis && this.events.length <= maxChanges) {
      this.events.push([this.ticks, axis])
      this.axis = axis
    }
    this.ticks++
  }
}

const quiet = () => {}
export function verifyVoyage(seed, elapsed, { retry, ticks, events }, course = 1) {
  if (typeof retry !== 'boolean' || !Number.isSafeInteger(ticks) || ticks < 1 ||
      ticks > maxTicks || ticks * tickSeconds > elapsed + 1 ||
      !Array.isArray(events) || events.length < 1 || events.length > maxChanges) return false
  let previous = -1
  for (const event of events) {
    if (!Array.isArray(event) || event.length !== 2) return false
    const [at, axis] = event
    if (!Number.isSafeInteger(at) || at <= previous || at >= ticks || ![-1,0,1].includes(axis)) return false
    previous = at
  }
  const g = beginVoyage(seed, retry, course)
  let index = 0, axis = 0
  for (let t = 0; t < ticks; t++) {
    if (events[index]?.[0] === t) axis = events[index++][1]
    const result = step(g, tickSeconds, axis, quiet)
    if (result) return result === 'won' && t + 1 === ticks
  }
  return false
}
