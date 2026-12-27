import plan from '../assets/venues/community.json'
import framing from '../assets/venues/framing.json'
import type { Venue } from './venue-switch'

export { plan }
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
export function building(key: Venue) {
  const { x, z, scale, center } = plan.sites[key]
  const crop = framing[key]
  const foot = project(x, z, 0.214)
  // Camera aim in the live room is (0, 3, 1.8), the base is at -0.51.
  const dz = center - 1.8
  return {
    order: depth(foot.y),
    x: foot.x + (crop.x + dz * sin(crop.yaw)) * scale,
    y: foot.y - (crop.y + 3.51 * cos(pitch) + dz * cos(crop.yaw) * sin(pitch)) * scale,
    width: crop.width * scale,
  }
}
// Actors in a lane behind a building pass behind its roof as well.
export const depth = (y: number) => 4000 + Math.round(100 * y)
export function place(el: HTMLElement, x: number, y: number) {
  el.style.left = 50 + (x * 100) / plan.width + '%'
  el.style.top = 50 + (y * 100) / plan.height + '%'
}

// Preserve a little overscan at every edge, including on very tall panes.
// Keep at least part of the central neighbourhood in reach at high zoom.
export function viewLimits(w: number, h: number) {
  const minimum = max(w / (plan.width - 12), h / (plan.height - 12))
  const fit = max(minimum, min(w / 78, h / 62))
  return { fit, min: max(minimum, fit * 0.76), max: fit * 2.85 }
}
export function bounded(x: number, y: number, unit: number, w: number, h: number) {
  const limit = (v: number, maxDistance: number) => max(-maxDistance, min(maxDistance, v))
  const edge = (size: number, viewport: number, maxPan: number) =>
    max(0, min(maxPan * unit, (size * unit - viewport) / 2 - 3))
  return { x: limit(x, edge(plan.width, w, 31)), y: limit(y, edge(plan.height, h, 25)) }
}
