import { groundHeight, firstCrossing, hillside, workshopSite } from './hills-plan'
import type { MapView } from './community'

// The entrance promenade points back towards the south bridge of the plaza.
// Use the very same axis for the live camera and the small-scale model.
export const streetYaw = 0.5 - Math.PI,
  pitch = 0.505
export const valley = { x: -20.7, y: 39.4, width: 104, height: 64, scale: 0.31 }
// Interactive outline follows the neighbourhood, including the sweep of
// its westernmost roof gables. The rest of the transparent atlas remains
// available for park gestures and the buildings on the other bank.
export const communityOutline = [
  [7, 18],
  [12, 9],
  [47, 22],
  [71, 33],
  [83, 56],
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

// Let the park show through between the homes. Preserve the lake, bridge
// path and the park's own footpaths as landmarks across camera scales.
export function featherVerge(
  canvas: HTMLCanvasElement,
  silhouettes: HTMLCanvasElement,
  occupied: typeof hillside.plots,
  groves: Array<{ x: number; z: number }>,
) {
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
  const draw = (extra: number) => {
    brush.lineWidth = pixels * scale * (28 + extra)
    trace([
      { x: -4, z: 0 },
      { x: 4, z: 0 },
    ])
    brush.stroke()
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
    brush.lineWidth = pixels * scale * (11 + extra)
    for (const t of groves) {
      trace([t, { x: t.x + 1.7, z: t.z - 0.7 }])
      brush.stroke()
    }
    brush.lineWidth = pixels * (1.02 + extra * 0.065)
    trace(promenade.slice(0, 20))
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

export const gatePin = townPoint({ ...entrance, y: groundHeight(entrance.x, entrance.z) + 4 })
