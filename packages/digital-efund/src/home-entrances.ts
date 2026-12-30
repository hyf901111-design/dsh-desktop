import { Vector3 } from 'three'
import type { interior } from './hills-interior'
import { shelfInset } from './hills-bookcase'
import { studioStairSide } from './studio-stairs'

type Point = { x: number; y: number }
export type Entrance = Point & { path: string; compact: boolean; clip?: string }

function outline(points: Point[]) {
  return 'M' + points.map(p => p.x.toFixed(2) + ' ' + p.y.toFixed(2)).join('L') + 'Z'
}

// The orthographic cutaway shows one end of each object. Trace the visible
// edges in screen order, including the low side wall and the stair opening.
export function homeEntrances(inside: ReturnType<typeof interior>, project: (v: Vector3) => Point, w: number, h: number) {
  const { studio: { room }, structure, design } = inside
  const { width, depth } = room.plan
  const compact = w < 464 || h < 448
  const loft = (x: number, y: number, z: number) => project(room.world(x, y, z))
  const back = -depth / 2 - 0.11, front = depth / 2 + 0.055
  const near = loft(0, 0, front).x < loft(0, 0, back).x ? 1 : -1
  const end = near * (width / 2 + 0.07)
  const a = loft(end, -0.238, front), b = loft(-end, -0.238, front)
  const opening = studioStairSide(design) === -near
  const edges = [
    loft(-end, 3.17, back), loft(end, 3.17, back), loft(end, -0.238, back), a, b,
    ...(opening ? [loft(-end, 0, front), loft(-end, 0, depth / 2 - 1.48)] : []),
    loft(-end, 0.526, depth / 2 - (opening ? 1.48 : 0)), loft(-end, 0.526, back),
  ]
  const studio = { ...loft(0, 2.16, back), path: outline(edges), compact }
  studio.y = Math.min((a.y + b.y) / 2 - 22, Math.max(76, studio.y))

  // SVG fill and CSS clip edges round differently at fractional pixels.
  // Reserve a one-pixel seam so neither layer shares the other's edge.
  const center = loft(0, 0.7, 0)
  const cutout = outline(edges.map(p => ({
    x: p.x + Math.sign(p.x - center.x), y: p.y + Math.sign(p.y - center.y),
  })))
  const wall = design.libraryWall
  const sin = Math.sin(wall.yaw), cos = Math.cos(wall.yaw)
  const shelf = (x: number, y: number, z: number) => project(structure.localToWorld(new Vector3(
    wall.x + cos * x + sin * (z + shelfInset), y, wall.z - sin * x + cos * (z + shelfInset),
  )))
  const side = shelf(0, 0, 0.5).x < shelf(0, 0, 0).x ? 1.92 : -1.92
  const study = {
    ...shelf(0, 1.67, 0.5),
    compact,
    path: outline([
      shelf(-side, 3.16, 0), shelf(side, 3.16, 0), shelf(side, 0, 0),
      shelf(side, 0, 0.5), shelf(-side, 0, 0.5), shelf(-side, 3.16, 0.5),
    ]),
    // Cut the mezzanine out of the bookcase's hit area and hover glow.
    clip: `path(evenodd, "M0 0H${w}V${h}H0Z${cutout}")`,
  }
  // The badge has a fixed pixel size even when the house scales down.
  // Clear the sloping front lip along the whole width of the badge.
  const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x)
  const pad = compact ? 25 : 42
  study.x = Math.max(pad, Math.min(w - pad, study.x))
  if (study.x + pad > left && study.x - pad < right) {
    const slope = (a.y - b.y) / (a.x - b.x)
    const x = slope > 0 ? Math.min(right, study.x + pad) : Math.max(left, study.x - pad)
    study.y = Math.max(study.y, a.y + (x - a.x) * slope + (compact ? 15 : 22))
  }
  return { studio, study }
}

// Keep the actual button the size of its label for keyboard focus. Its
// SVG child shares the native click target, including trusted study clicks.
export function placeEntrance(button: HTMLButtonElement, target: Entrance) {
  let svg = button.querySelector<SVGSVGElement>('.hill-target')
  if (!svg) {
    button.insertAdjacentHTML('afterbegin', '<svg class="hill-target" focusable="false" aria-hidden="true"><path/></svg>')
    svg = button.querySelector<SVGSVGElement>('.hill-target')!
  }
  button.style.left = target.x + 'px'
  button.style.top = target.y + 'px'
  button.toggleAttribute('data-compact', target.compact)
  svg.style.left = `calc(50% - ${target.x}px)`
  svg.style.top = `calc(50% - ${target.y}px)`
  if (target.clip) svg.style.clipPath = target.clip
  svg.firstElementChild!.setAttribute('d', target.path)
}
