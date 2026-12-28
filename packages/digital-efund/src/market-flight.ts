import { workshopSite } from './hills-plan'
import { pitch, streetYaw } from './hills-overview'

// Screen coordinates are relative to the centre of the viewport. Pixels
// per metre refers to the floor of the hall, in the same units as its stalls.
export type MarketAnchor = { x: number; y: number; pixels: number }
export type MarketTrip = {
  origin: () => MarketAnchor | undefined
  track: (frame?: MarketFrame) => void
  reduced: MediaQueryList
}
export const hallFocus = 1.378
export const hallBase = 0.255
const lerp = (a: number, b: number, t: number) => a * (1 - t) + b * t
function smootherstep(time: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (time - start) / (end - start)))
  return t ** 3 * (t * (t * 6 - 15) + 10)
}

export function marketFlight(time: number, from: MarketAnchor | undefined, to: MarketAnchor, narrow: boolean) {
  const start = from ?? { x: 0, y: -to.pixels * 0.79, pixels: to.pixels * 0.54 }
  const travel = smootherstep(time, 0, 1)
  const pan = smootherstep(time, 0, 0.89)
  const lower = smootherstep(time, 0.23, 0.98)
  // Pull the entrance towards the centre before descending. Blend optical
  // zoom with linear scale to avoid rushing the counters in the last frames.
  const ratio = to.pixels / start.pixels
  const zoom = lerp(ratio ** travel, lerp(1, ratio, travel), 0.38)
  const x = lerp(start.x, to.x, pan)
  const y = lerp(start.y, to.y, pan)
  return {
    x,
    y,
    zoom,
    dx: x - start.x * zoom,
    dy: y - start.y * zoom,
    pixels: start.pixels * zoom,
    yaw: lerp(streetYaw - workshopSite.yaw, narrow ? 0.054 : 0.163, lower),
    pitch: lerp(pitch, narrow ? 0.602 : 0.557, lower),
    hall: smootherstep(time, from ? 0.104 : 0, 0.35),
    park: smootherstep(time, from ? 0.18 : 0, 0.507),
    controls: smootherstep(time, 0.69, 0.965),
  }
}
export type MarketFrame = ReturnType<typeof marketFlight>
