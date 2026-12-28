import { groundHeight, firstCrossing, hillside, workshopSite } from './hills-plan'
import type { MapView } from './community'

// The entrance promenade points back towards the south bridge of the plaza.
// Use the very same axis for the live camera and the small-scale model.
export const streetYaw = 0.5 - Math.PI,
  pitch = 0.505
export const valley = { x: -21.12, y: 33.04, width: 68, height: 42, scale: 0.194 }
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

// Soften only the boundary with the surrounding town. Every street,
// including empty plots on the last block, stays in the projection.
export function featherVerge(canvas: HTMLCanvasElement) {
  const { scale } = valley
  const pixels = canvas.width / valley.width
  const mask = document.createElement('canvas')
  mask.width = canvas.width
  mask.height = canvas.height
  const brush = mask.getContext('2d')!
  const trace = (points: Array<{ x: number; z: number }>) => {
    brush.beginPath()
    for (const { x, z } of points) {
      const pt = townPoint({ x, y: groundHeight(x, z), z })
      brush.lineTo((pt.x - valley.x) * pixels + mask.width / 2, (pt.y - valley.y) * pixels + mask.height / 2)
    }
  }
  brush.lineCap = brush.lineJoin = 'round'
  brush.lineWidth = pixels * scale * 30
  for (const path of hillside.paths) {
    trace(path)
    brush.stroke()
  }
  trace([workshopSite, firstCrossing, entrance])
  brush.stroke()
  for (const p of hillside.plots) {
    trace([p, p.gate])
    brush.stroke()
  }
  brush.lineWidth = pixels * 2.3
  trace(promenade.filter((p) => townPoint({ ...p, y: 0 }).y > 22.2))
  brush.stroke()
  const image = canvas.getContext('2d')!
  image.save()
  image.globalCompositeOperation = 'destination-in'
  image.filter = 'blur(' + pixels * scale * 3.6 + 'px)'
  image.drawImage(mask, 0, 0)
  image.restore()
}

export const entrance = { ...promenade[13]!, yaw: streetYaw }
