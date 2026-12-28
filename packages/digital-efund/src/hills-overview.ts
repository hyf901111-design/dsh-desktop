import { groundHeight, firstCrossing, hillside, workshopSite } from './hills-plan'
import type { MapView } from './community'

// The entrance promenade points back towards the south bridge of the plaza.
// Use the very same axis for the live camera and the small-scale model.
export const streetYaw = 0.5 - Math.PI,
  pitch = 0.505
export const valley = { x: -21.12, y: 33.04, width: 76, height: 48, scale: 0.194 }
const { sin, cos } = Math
type Point = { x: number; y: number; z: number }

// The town looks down the same axis as the street camera. This is the
// transform of the actual scene in town metres, including hillside relief.
export function townPoint(p: Point) {
  return {
    x: valley.x + valley.scale * (p.x * cos(streetYaw) - p.z * sin(streetYaw)),
    y: valley.y + valley.scale * ((p.x * sin(streetYaw) + p.z * cos(streetYaw)) * sin(pitch) - p.y * cos(pitch)),
  }
}

// Move both views under the same (logarithmic) lens. Invert the projection of
// the viewport centre to get a world-space target for the live camera, even
// if we return from a different road or the viewport changed mid-flight.
export function valleyFlight(t: number, { dx, dy, unit, h }: MapView, target: { center: Point; span: number }) {
  const point = townPoint(target.center)
  const start = Math.max(0.001, unit * valley.scale)
  const zoom = (h / (target.span * start)) ** t
  const pixels = start * zoom
  const x = dx * (1 - t) - point.x * unit * zoom * t
  const y = dy * (1 - t) - point.y * unit * zoom * t
  const height = target.center.y
  const u = -(x + valley.x * unit * zoom) / pixels
  const v = (-(y + valley.y * unit * zoom) / pixels + height * cos(pitch)) / sin(pitch)
  return {
    x,
    y,
    zoom,
    center: { x: u * cos(streetYaw) + v * sin(streetYaw), y: height, z: v * cos(streetYaw) - u * sin(streetYaw) },
    span: h / pixels,
  }
}

// The footpath meets the bridge along the same north/south axis in both views.
export const promenade = Array.from({ length: 89 }, (_, i) => {
  const d = i * 1.19
  const u = Math.min(1, Math.max(0, (d - 16) / 36))
  const dx = 1.23 * sin(d / 13) + 0.58 * sin(d / 5) - 22.2 * u * u * (3 - 2 * u)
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

// Soften only the boundary with the surrounding town. Every street,
// including empty plots on the last block, stays in the projection.
export function featherVerge(canvas: HTMLCanvasElement, silhouettes: HTMLCanvasElement) {
  const { scale } = valley
  const pixels = canvas.width / valley.width / 2
  const mask = document.createElement('canvas')
  mask.width = canvas.width / 2
  mask.height = canvas.height / 2
  const brush = mask.getContext('2d')!
  const trace = (points: Array<{ x: number; z: number }>) => {
    brush.beginPath()
    for (const { x, z } of points) {
      const pt = townPoint({ x, y: groundHeight(x, z), z })
      brush.lineTo((pt.x - valley.x) * pixels + mask.width / 2, (pt.y - valley.y) * pixels + mask.height / 2)
    }
  }
  brush.lineCap = brush.lineJoin = 'round'
  // Occupied and reserved doorways get a solid central area. Further out,
  // inherit grass, shade and trees in irregular patches from the park.
  const draw = (extra: number) => {
    brush.lineWidth = pixels * scale * (17 + extra)
    for (const path of hillside.paths) {
      trace(path)
      brush.stroke()
    }
    trace([workshopSite, firstCrossing, entrance])
    brush.stroke()
    for (const p of hillside.plots) {
      brush.lineWidth = pixels * scale * (17 + extra * (0.72 + 0.29 * sin(p.lot * 1.47)))
      trace([p, p.gate])
      brush.stroke()
    }
    for (const path of greenways) {
      brush.lineWidth = pixels * scale * (7.5 + extra * 0.54)
      trace(path.slice(0, extra ? 44 : 32))
      brush.stroke()
    }
    brush.lineWidth = pixels * (1.02 + extra * 0.065)
    trace(promenade.filter((p) => townPoint({ ...p, y: 0 }).y > (extra ? 22.4 : 22)))
    brush.stroke()
  }
  const soft = document.createElement('canvas')
  soft.width = mask.width
  soft.height = mask.height
  const blend = soft.getContext('2d')!
  draw(21)
  blend.filter = 'blur(' + pixels * scale * 11.85 + 'px)'
  blend.globalAlpha = 0.87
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
