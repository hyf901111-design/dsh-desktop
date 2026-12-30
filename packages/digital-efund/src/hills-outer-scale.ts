import { districtOf } from '../tools/home-lots.mjs'
import { plan } from './community'
import { streetYaw, valley } from './hills-overview'
import { residentialAreas, yardDepth, yardWidth, type Plot } from './hills-plan'
import { parkWalks } from './hills-trails'
import { riverStations } from './town-stream'

const { abs, cos, sin, min, max, hypot } = Math
const half = max(yardDepth, yardWidth) / 2
const diagonal = half * Math.SQRT2
const reach = diagonal * valley.scale
const clearanceGap = 0.12
const yardGap = 0.08
const boundaries = new WeakMap<Plot, number>()

const mostShrink = 1 - min(...residentialAreas.map(area => area.scale)) / valley.scale
// Remove the extra magnification in proportion to actual travel. A clock-
// based fade can make a roof shrink while the lens is still pushing in.
export function roofApproach(zoom: number, fade: number) {
  return min(1, max(fade, (1 - 1 / max(1, zoom)) / mostShrink))
}

// Only the map symbol grows. Preserve the survey, including the exact
// terrace centre, so zooming never sends a house across a street.
function clearance(plot: Plot, x: number, z: number) {
  const cached = boundaries.get(plot)
  if (cached !== undefined) return cached
  let size = valley.scale
  function avoid(px: number, pz: number, radius: number) {
    const dx = abs(px - x), dz = abs(pz - z)
    if (max(dx, dz) > radius + reach + clearanceGap) return
    size = min(size, (hypot(dx, dz) - radius - clearanceGap) / diagonal)
  }
  for (const { points, radius } of parkWalks()) for (const p of points) avoid(p.x, p.z, radius)
  for (const p of riverStations) avoid(p.x, p.z, p.r + 0.35)
  boundaries.set(plot, size)
  return size
}

// Grow neighbouring gardens together until their oriented edges meet.
// Test both pairs of axes on the horizontal plane, including sites across
// a district boundary. A vacant address never shrinks an occupied one.
export function outerScales(plots: readonly Plot[]) {
  const sites = plots.map(plot => {
    const area = residentialAreas[-districtOf(plot.lot) - 1]!
    const { x, z } = area.town(plot)
    const angle = plot.yaw + plan.yaw - streetYaw
    const base = area.scale
    const room = max(0, clearance(plot, x, z) - base)
    return { x, z, angle, base, room, lot: plot.lot, growth: 1 }
  })
  for (let i = 0; i < sites.length; i++) {
    const a = sites[i]!
    for (let j = 0; j < i; j++) {
      const b = sites[j]!
      const dx = a.x - b.x, dz = a.z - b.z
      if (max(abs(dx), abs(dz)) > 2 * reach + yardGap) continue
      const angle = a.angle - b.angle
      const other = half * (abs(cos(angle)) + abs(sin(angle)))
      function limit(u: typeof a, v: typeof b) {
        const c = cos(u.angle), s = sin(u.angle)
        const gap = max(abs(dx * c - dz * s), abs(dx * s + dz * c)) - half * u.base - other * v.base
        return (gap - yardGap) / max(1e-6, half * u.room + other * v.room)
      }
      const growth = max(0, limit(a, b), limit(b, a))
      a.growth = min(a.growth, growth)
      b.growth = min(b.growth, growth)
    }
  }
  return new Map(sites.map(site => [site.lot, site.base + site.room * site.growth]))
}
