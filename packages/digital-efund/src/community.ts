import plan from '../assets/venues/community.json'
import framing from '../assets/venues/framing.json'
import type { Venue } from './venue-switch'

export { plan }
export type MapView = { dx: number; dy: number; w: number; h: number; unit: number }
// One pedestrian per uninterrupted stretch. The painted streets continue
// through intersections and into the landscaping, the walking lanes don't.
// Indices address equal-distance samples of the original street splines.
export const laneSamples = 74
export const walkingLanes: Record<keyof typeof plan.paths, [number, number]> = {
  north:[34,63], west:[25,65], east:[2,70], south:[0,68],
  bank:[12,69], bend:[3,69], porch:[5,61], grove:[6,53],
}
const { sin, cos, max, min } = Math
const { yaw, pitch } = plan

// Project all objects into the same ground plane. CSS positions are in
// projected metres, relative to the centre of the community.
export function project(x: number, z: number, y = 0) {
  return {
    x: x * cos(yaw) - z * sin(yaw),
    y: (x * sin(yaw) + z * cos(yaw)) * sin(pitch) - y * cos(pitch),
  }
}
const ease = (t: number) => t * t * (3 - 2 * t)

// The map and live view share the same facade during the dissolve. Hold the
// camera on the moving map crop until only the 3D building is visible.
export function arrivalTiming(_venue: Venue, t: number) {
  const fadeStart = 0.138, fadeEnd = 0.398
  const pushStart = fadeEnd
  return {
    travel: ease(min(1, t / 0.49)),
    opacity: 1 - ease(min(1, max(0, (t - fadeStart) / (fadeEnd - fadeStart)))),
    progress: max(0, (t - pushStart) / (1 - pushStart)),
  }
}

export function building(key: Venue) {
  const site = plan.sites[key]
  const { x, z, scale, center } = site
  const crop = framing[key]
  const foot = project(x, z, 0.214)
  // Camera aim is (0, 3, 1.8) relative to the occupied floor.
  const rise = 'rise' in site ? site.rise : 0
  const dx = 'centerX' in site ? site.centerX : 0
  const dz = center - 1.8
  return {
    // The translucent neighbourhood canvas extends to the bridge. Keep the
    // restaurant's exact silhouette clickable above that canvas (z=8001).
    order: key === 'mcdonalds' ? 8002 : depth(foot.y),
    x: foot.x + (crop.x - dx * cos(crop.yaw) + dz * sin(crop.yaw)) * scale,
    y: foot.y - (crop.y + (3.51 + rise) * cos(pitch) + (dx * sin(crop.yaw) + dz * cos(crop.yaw)) * sin(pitch)) * scale,
    width: crop.width * scale,
  }
}
// Back-to-front order within a layer. The height atlas handles street occlusion.
export const depth = (y: number) => 4000 + Math.round(100 * y)
export function place(el: HTMLElement, x: number, y: number) {
  el.style.left = 50 + (x * 100) / plan.width + '%'
  el.style.top = 50 + (y * 100) / plan.height + '%'
}

// Preserve a little overscan at every edge, including on very tall panes.
// Keep at least part of the central neighbourhood in reach at high zoom.
export function viewLimits(w: number, h: number) {
  const minimum = max(w / (plan.width - 4), h / (plan.height - 12))
  const fit = max(minimum, min(w / 124, h / 113))
  // Frame the plaza between the office roof and the market on the south bank.
  // Manual zoom still uses the wider residential overview as its reference.
  const entry = max(minimum, min(w / 78, h / 70))
  return { entry, fit, min: max(minimum, fit * 0.76), max: fit * 2.85 }
}
export function bounded(x: number, y: number, unit: number, w: number, h: number) {
  const limit = (v: number, maxDistance: number) => max(-maxDistance, min(maxDistance, v))
  const edge = (size: number, viewport: number, maxPan: number) =>
    max(0, min(maxPan * unit, (size * unit - viewport) / 2 - 3))
  return { x: limit(x, edge(plan.width, w, 31)), y: max(-edge(plan.height, h, 53), min(y, edge(plan.height, h, 27))) }
}

// The square is the visual centre. Leave a little extra space south of
// the fountain for the restaurant and market just across the bridge.
export function townFraming(h: number, unit: number) {
  return { x: 1.5 * unit, y: -min(3.4 * unit, h * 0.045) }
}
