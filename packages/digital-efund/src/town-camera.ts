import { MathUtils, PerspectiveCamera } from 'three'
import { plan, project } from './community'

const { width, height, x, z, turn } = plan.bulletin
const center = 0.19 + height / 2
const board = { x, y: center, z }
const pin = project(x, z, center)
const { lerp, smootherstep } = MathUtils
export type MapView = { dx: number; dy: number; w: number; h: number; unit: number }

// A single optical centre drives the street, the map and the readable face.
// Reversing any part of the shot retraces exactly the same path, even after a
// pan or wheel zoom. Never read back a DOM rectangle after transforming it.
export function boardFlight(t: number, view: MapView, paperWidth: number, paperHeight: number) {
  const { dx, dy, unit, w, h } = view
  const approach = smootherstep(t, 0, 1)
  const align = smootherstep(t, 0, 0.76)
  const descend = smootherstep(t, 0.13, 0.92)
  const yaw = lerp(plan.yaw, turn, smootherstep(t, 0.08, 0.84))
  const pitch = plan.pitch * (1 - descend)
  const start = width * unit
  // Blend constant optical speed with constant screen speed. The plaque
  // stays legible on the last part of the approach without a late surge.
  const span = lerp(start * (paperWidth / start) ** approach, lerp(start, paperWidth, approach), 0.43)
  const pixels = span / width
  const left = (dx + unit * pin.x) * (1 - align)
  // Match the reader's CSS resting position, including the 58 px clearance
  // below the close control, so reversing out of a resize stays continuous.
  const restingY = Math.max(-paperHeight * 0.026, 58 - (h - paperHeight) / 2)
  const top = (dy + unit * pin.y) * (1 - align) + restingY * approach
  const focal = Math.max(w * 0.91, h, paperWidth * 1.15) / Math.max(0.01, smootherstep(t, 0.24, 0.9))
  return {
    target: board,
    yaw,
    pitch,
    pixels,
    focal,
    left,
    top,
    approach,
    scaleX: span / paperWidth,
    scaleY: (span * lerp(height / width, paperHeight / paperWidth, descend)) / paperHeight,
    mapX: left - pixels * pin.x,
    mapY: top - pixels * pin.y,
    zoom: pixels / unit,
    street: smootherstep(t, 0.16, 0.36),
    reading: smootherstep(t, 0.45, 0.66),
  }
}

export type BoardFrame = ReturnType<typeof boardFlight>
export type StreetFrame = Pick<
  BoardFrame,
  'target' | 'yaw' | 'pitch' | 'pixels' | 'focal' | 'left' | 'top' | 'mapX' | 'mapY' | 'zoom' | 'street'
>

const fountain = { ...plan.fountain, y: 2.16 }
const foot = project(fountain.x, fountain.z, fountain.y)
export function fountainFlight(t: number, view: MapView, orbit = 0) {
  const { dx, dy, w, h, unit } = view
  const approach = smootherstep(t, 0, 1)
  const align = smootherstep(t, 0, 0.8)
  const settle = smootherstep(t, 0.17, 0.97)
  const left = (dx + unit * foot.x) * (1 - align)
  const top = (dy + unit * foot.y) * (1 - align)
  const end = Math.min(w / 6.61, h / 6.6)
  const pixels = lerp(unit * (end / unit) ** approach, lerp(unit, end, approach), 0.36)
  return {
    // Approach the side of the arc so it never runs down the visor.
    target: fountain,
    yaw: lerp(plan.yaw, fountain.turn - 0.424 + orbit, settle),
    pitch: lerp(plan.pitch, 0.243, settle),
    focal: Math.max(h * 1.69, w * 0.8) / Math.max(0.01, smootherstep(t, 0.19, 0.95)),
    left,
    top,
    pixels,
    approach,
    mapX: left - pixels * foot.x,
    mapY: top - pixels * foot.y,
    zoom: pixels / unit,
    street: smootherstep(t, 0.13, 0.345),
  }
}

// The landmark can be near an edge when clicked. Carry its screen offset
// through the descent from the orthographic map into the perspective lens.
export function streetCamera(frame: StreetFrame, w: number, h: number) {
  const { target, focal, yaw, pitch, left, top, pixels } = frame
  const distance = focal / pixels
  const camera = new PerspectiveCamera(
    MathUtils.radToDeg(2 * Math.atan(h / (2 * focal))),
    w / h,
    Math.max(0.05, distance * 0.02),
    distance + 230,
  )
  camera.position
    .set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(distance)
  camera.position.x += target.x
  camera.position.y += target.y
  camera.position.z += target.z
  camera.lookAt(target.x, target.y, target.z)
  camera.setViewOffset(w, h, -left, -top, w, h)
  camera.updateMatrixWorld()
  return camera
}
