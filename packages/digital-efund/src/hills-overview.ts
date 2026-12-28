import type { OuterLot } from '../tools/home-lots.mjs'
import { groundHeight, siteBoundary, outerScale, firstCrossing, hillside, workshopSite, type Plot } from './hills-plan'
import { plan, type MapView } from './community'

// The entrance promenade points back towards the south bridge of the plaza.
// Use the very same axis for the live camera and the small-scale model.
export const streetYaw = 0.5 - Math.PI,
  pitch = 0.505
export const valley = { x: -20.7, y: 41.4, width: 104, height: 64, scale: 0.298 }
// Interactive outline follows the neighbourhood, including the sweep of
// its westernmost roof gables. The rest of the transparent atlas remains
// available for park gestures and the buildings on the other bank.
export const communityOutline = [
  [7, 18],
  [12, 9],
  [47, 22],
  [71, 33],
  [82, 43],
  [85, 56],
  [85, 76],
  [84, 89],
  [77, 91],
  [39, 79],
  [11, 64],
  [7, 51],
] as const
const { sin, cos } = Math
type Point = { x: number; y: number; z: number }

// The town looks down the same axis as the street camera. This is the
// transform of the actual scene in town metres, including hillside relief.
export type Lens = Pick<typeof valley, 'x' | 'y' | 'scale'> & { yaw?: number; pitch?: number }
export const outerLens = { x: 0, y: -0.155 * cos(plan.pitch), scale: outerScale, yaw: plan.yaw, pitch: plan.pitch }
export function townPoint(p: Point, lens: Lens = valley) {
  const { yaw: angle = streetYaw, pitch: elevation = pitch } = lens
  return {
    x: lens.x + lens.scale * (p.x * cos(angle) - p.z * sin(angle)),
    y: lens.y + lens.scale * ((p.x * sin(angle) + p.z * cos(angle)) * sin(elevation) - p.y * cos(elevation)),
  }
}

// The footprint and the camera share a single anchor. A second tap in
// the destination view is always necessary to select a specific lot.
export function areaLens(area: OuterLot, occupied: readonly Plot[] = []): Lens & { roofs: Set<number> } {
  const at = townPoint({ x: area.x / outerScale, z: area.z / outerScale, y: 0 }, outerLens)
  const roofs = new Set<number>()
  if (!occupied.length) return { ...at, scale: 0.077, roofs }
  // At town scale, framing an entire street would turn each home into a pixel.
  // Pick a compact group of real neighbours. Retain their relative positions
  // and use the same projection for the flight, even if the roster is reordered.
  const points = occupied
    .map((p) => ({
      ...townPoint({ ...p, y: groundHeight(p.x, p.z) }, { x: 0, y: 0, scale: 1 }),
      lot: p.lot,
    }))
    .sort((a, b) => a.lot - b.lot)
  let group = points.slice(0, 1)
  for (const left of points) {
    for (const top of points) {
      const block = points.filter((p) => p.x >= left.x && p.x - left.x <= 23 && p.y >= top.y && p.y - top.y <= 15)
      if (block.length > group.length || (block.length === group.length && block[0]!.lot < group[0]!.lot)) group = block
    }
  }
  for (const p of group) roofs.add(p.lot)
  const x = group.map((p) => p.x),
    y = group.map((p) => p.y)
  const l = Math.min(...x),
    r = Math.max(...x),
    t = Math.min(...y),
    b = Math.max(...y)
  const scale = Math.min(0.394, 7.48 / (r - l + 15), 5.43 / (b - t + 11))
  return { x: at.x - ((l + r) * scale) / 2, y: at.y - ((t + b) * scale) / 2, scale, roofs }
}

export const marketPin = (lens: Lens = valley) => townPoint({ ...workshopSite, y: 2.42 }, lens)

// Frame the occupied streets as one neighbourhood around the south bridge.
// Each limit is a line in park metres (ax + by + c >= 0), inset from the
// banks and paths by the space needed for a roof. No per-house scaling,
// reordering, or removal of distant addresses to fit the frame.
const banks = [
  [1, 0, 59],
  [-1, 0, 10],
  [-0.24, 1, -28.5],
  [-1.23, 1, -30],
  [0.242, -1, 56],
  [-0.04, -1, 59],
] as const
export function overviewLens(plots: readonly Plot[]): Lens {
  const bridge = { x: -19, y: 22.3 }
  let extra = 0.52
  for (const p of plots) {
    const { x, y } = townPoint({ ...p, y: groundHeight(p.x, p.z) })
    for (const [a, b, c] of banks) {
      const slope = a * (bridge.x - x) + b * (bridge.y - y)
      if (slope > 0) extra = Math.min(extra, (a * x + b * y + c) / slope)
    }
    if (extra <= 0) return valley
  }
  return {
    x: valley.x + extra * (valley.x - bridge.x),
    y: valley.y + extra * (valley.y - bridge.y),
    scale: valley.scale * (1 + extra),
  }
}
export function pointAt(lens: Lens, x: number, y: number, height: number) {
  const { yaw: angle = streetYaw, pitch: elevation = pitch } = lens
  const u = (x - lens.x) / lens.scale
  const v = ((y - lens.y) / lens.scale + height * cos(elevation)) / sin(elevation)
  return { x: u * cos(angle) + v * sin(angle), y: height, z: v * cos(angle) - u * sin(angle) }
}
// Measure the projected corner points, including the rise of each garden.
// Both the toolbar and the selection tip must sit outside the visible sites.
export function areaFraming(plots: readonly Plot[], width: number, height: number) {
  const lens = { x: 0, y: 0, scale: 1 }
  const points = plots.flatMap(siteBoundary).map((p) => townPoint(p, lens))
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const left = Math.min(...xs),
    right = Math.max(...xs)
  const top = Math.min(...ys) - 3.5,
    bottom = Math.max(...ys)
  const span = Math.max(
    ((right - left) * height) / Math.max(width * 0.86, width - 84),
    ((bottom - top) * height) / Math.max(height * 0.59, height - 142),
  )
  return { center: pointAt(lens, (left + right) / 2, (top + bottom) / 2, 1.2), span }
}

export function overviewFrame(lens: Lens) {
  return { center: pointAt(lens, valley.x, valley.y, 0), span: valley.height / lens.scale }
}

// The park leaves a clearing for the original 120 sites. Carry trees
// right through to the edge of that clearing, including the grass behind
// the meadow when the houses are concentrated near the entrance.
const clearing = hillside.plots.map((p) => townPoint({ ...p, y: groundHeight(p.x, p.z) }))
export function inOrchard(x: number, z: number, lens: Lens) {
  const pt = townPoint({ x, z, y: groundHeight(x, z) }, lens)
  return (
    banks.every(([a, b, c]) => a * pt.x + b * pt.y + c > -0.82) ||
    clearing.some((q) => Math.abs(pt.x - q.x) < 1.88 && Math.abs(pt.y - q.y) < 1.47)
  )
}

// Keep a clear view of the front and roof, even when a new neighbour
// moves into a glade. Work in street metres so the same rule applies at
// every zoom. A conifer tip reaches 1.103 h above the ground.
export function canopyLimit(occupied: Iterable<Plot>) {
  const frontages = Array.from(occupied, (p) => townPoint({ ...p, y: groundHeight(p.x, p.z) }))
  return (x: number, z: number, height: number) => {
    const pt = townPoint({ x, z, y: groundHeight(x, z) })
    let limit = height
    for (const house of frontages) {
      const clearance = (pt.y - house.y) / valley.scale
      if (clearance <= 0 || Math.abs(pt.x - house.x) > (5.25 + 0.34 * height) * valley.scale) continue
      limit = Math.min(limit, Math.max(0, (clearance - 0.91) / 1.12))
    }
    return limit
  }
}

// Move both views under the same (logarithmic) lens. Invert the projection of
// the viewport centre to get a world-space target for the live camera, even
// if we return from a different road or the viewport changed mid-flight.
export function valleyFlight(
  t: number,
  { dx, dy, unit, h }: MapView,
  target: { center: Point; span: number },
  lens: Lens = valley,
) {
  const point = townPoint(target.center, lens)
  const start = Math.max(0.001, unit * lens.scale)
  const zoom = (h / (target.span * start)) ** t
  const pixels = start * zoom
  // Interpolate the destination's screen position, then zoom about it.
  // Scaling about the map origin first would swing peripheral plots out of
  // frame before the camera could catch up, especially after a manual pan.
  const x = (dx + point.x * unit) * (1 - t) - point.x * unit * zoom
  const y = (dy + point.y * unit) * (1 - t) - point.y * unit * zoom
  return {
    x,
    y,
    zoom,
    center: pointAt(lens, (-x * lens.scale) / pixels, (-y * lens.scale) / pixels, target.center.y),
    span: h / pixels,
  }
}

// The footpath meets the bridge along the same north/south axis in both views.
export const promenade = Array.from({ length: 89 }, (_, i) => {
  const d = i * 1.19
  const u = Math.min(1, Math.max(0, (d - 16) / 36))
  const dx = 1.23 * sin(d / 13) + 0.58 * sin(d / 5) - 17.48 * u * u * (3 - 2 * u)
  return {
    x: firstCrossing.x - sin(streetYaw) * d + dx * cos(streetYaw),
    z: firstCrossing.z - cos(streetYaw) * d - dx * sin(streetYaw),
  }
})

// Continue the existing footpaths from the park into actual intersections.
// The outer control points follow the two park splines after converting them
// from the town's overhead projection to the street survey in metres.
function trail(a: { x: number; z: number }, b: number[], c: number[], d: number[]) {
  return Array.from({ length: 35 }, (_, i) => {
    const t = i / 34,
      u = 1 - t
    const pos = (v: number, j: number) =>
      v * u * u * u + 3 * b[j]! * t * u * u + 3 * c[j]! * t * t * u + d[j]! * t * t * t
    return { x: pos(a.x, 0), z: pos(a.z, 1) }
  })
}
const east = trail(hillside.paths[1]![0]!, [-101, 10], [-109, 8.5], [-127, 8.8])
export const greenways = [
  trail(hillside.paths[2]!.at(-1)!, [141, -29], [138, -34], [149, -50]).concat(
    trail({ x: 149, z: -50 }, [155, -58], [162, -68], [174, -84]).slice(1),
  ),
  east.concat(trail(east.at(-1)!, [-141, 7], [-157, 19], [-172, 36]).slice(1)),
]

// Continue the exits through the wooded hillside. At a wide zoom or
// mid-flight the promenade and both walks must not end on a cut edge.
export function throughWoods(path: Array<{ x: number; z: number }>) {
  const end = path.at(-1)!,
    before = path.at(-2)!
  const heading = Math.atan2(end.x - before.x, end.z - before.z)
  return path.concat(
    Array.from({ length: 144 }, (_, i) => {
      const d = (i + 1) * 3.9
      const drift = 5 * (1 - cos(d / 14)) + 4 * (cos(d / 25) - 1)
      return { x: end.x + d * sin(heading) + drift * cos(heading), z: end.z + d * cos(heading) - drift * sin(heading) }
    }),
  )
}

// Let the park show through between the homes. Preserve the bridge
// path and the park's own footpaths as landmarks across camera scales.
export function featherVerge(
  canvas: HTMLCanvasElement,
  silhouettes: HTMLCanvasElement,
  occupied: typeof hillside.plots,
  groves: Array<{ x: number; z: number }>,
  lens: Lens,
) {
  const { scale } = lens
  const pixels = canvas.width / valley.width / 2
  const mask = document.createElement('canvas')
  mask.width = canvas.width / 2
  mask.height = canvas.height / 2
  const brush = mask.getContext('2d')!
  const trace = (points: Array<{ x: number; z: number }>) => {
    brush.beginPath()
    for (const { x, z } of points) {
      const pt = townPoint({ x, y: groundHeight(x, z), z }, lens)
      brush.lineTo((pt.x - valley.x) * pixels + mask.width / 2, (pt.y - valley.y) * pixels + mask.height / 2)
    }
  }
  brush.lineCap = brush.lineJoin = 'round'
  const draw = (extra: number) => {
    brush.lineWidth = pixels * scale * (17 + extra)
    trace([workshopSite, firstCrossing, entrance])
    brush.stroke()
    for (const p of occupied) {
      brush.lineWidth = pixels * scale * (17 + extra * (0.72 + 0.29 * sin(p.lot * 1.47)))
      trace([p, p.gate])
      brush.stroke()
    }
    // Keep contact shadows under each crown. The rest of the meadow
    // remains the native town grass, including its painted highlights.
    brush.lineWidth = pixels * scale * (7.1 + 0.63 * extra)
    for (const t of groves) {
      trace([t, { x: t.x + 4.3, z: t.z - 1.59 }])
      brush.stroke()
    }
    brush.lineWidth = pixels * (1.02 + extra * 0.065)
    trace(promenade.slice(0, Math.round(20 + 7 * (scale / valley.scale - 1))))
    brush.stroke()
  }
  const soft = document.createElement('canvas')
  soft.width = mask.width
  soft.height = mask.height
  const blend = soft.getContext('2d')!
  draw(9)
  blend.filter = 'blur(' + pixels * scale * 6.1 + 'px)'
  blend.globalAlpha = 0.64
  blend.drawImage(mask, 0, 0)
  brush.clearRect(0, 0, mask.width, mask.height)
  draw(0)
  blend.filter = 'blur(' + pixels * scale * 3.1 + 'px)'
  blend.globalAlpha = 1
  blend.drawImage(mask, 0, 0)
  // Only the ground dissolves into the town. Retain whole tree crowns,
  // gables, fences, lamps and their original anti-aliased edges.
  blend.filter = 'none'
  blend.drawImage(silhouettes, 0, 0, soft.width, soft.height)
  const image = canvas.getContext('2d')!
  image.save()
  image.globalCompositeOperation = 'destination-in'
  image.drawImage(soft, 0, 0, canvas.width, canvas.height)
  image.restore()
}

export const entrance = { ...promenade[13]!, yaw: streetYaw }

export const gatePin = (lens: Lens = valley) =>
  townPoint({ ...entrance, y: groundHeight(entrance.x, entrance.z) + 4 }, lens)
