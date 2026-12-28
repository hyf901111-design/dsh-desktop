import plan from '../assets/venues/community.json'
import { pavilion } from './theater-plan'

type Venue = keyof typeof plan.sites
type Point = [number, number]
type Walk = [number[][], number]

export function atVenue(name: Venue, right: number, forward: number): Point {
  const { x, z, scale, turn } = plan.sites[name]
  const cos = Math.cos(turn) * scale
  const sin = Math.sin(turn) * scale
  return [x + right * cos + forward * sin, z - right * sin + forward * cos]
}

// Approach the front steps in the building's local coordinates. The public
// end of each path stays on the promenade as the footprint or setback changes.
export function entranceWalks(): Walk[] {
  const { porch } = plan.paths
  return [
    [[atVenue('office', 1.76, 12.1), [-16.34, 1.5]], 2.92],
    [[atVenue('theater', 0, pavilion.base), [20.02, -3.57]], 3.04],
    [[atVenue('library', 0, 12.16), [-15.55, 29.2]], 2.74],
    [[atVenue('mcdonalds', 1.77, 10.65), [11.69, 21.5], porch[2]!], 2.26],
  ]
}

// The unbuilt sites are part of the common lawn. Reserve the full rotated
// footprint, including space for the crowns of trees planted beside it.
export function inExpansion(x: number, z: number, radius = 0) {
  return plan.expansion.some((plot) => {
    const c = Math.cos(plot.turn)
    const s = Math.sin(plot.turn)
    const dx = x - plot.x
    const dz = z - plot.z
    return (
      Math.abs(dx * c - dz * s) <= plot.width / 2 + radius &&
      Math.abs(dx * s + dz * c) <= plot.depth / 2 + radius
    )
  })
}
