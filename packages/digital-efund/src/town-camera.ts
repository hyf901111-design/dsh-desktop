import { MathUtils, PerspectiveCamera } from 'three'
import { plan, project } from './community'

const { width, height, x, z, turn } = plan.bulletin
const center = 0.19 + height / 2
const pin = project(x, z, center)
const { lerp, smootherstep } = MathUtils
export type MapView = { dx: number; dy: number; w: number; h: number; unit: number }

// A single optical centre drives the street, the map and the readable face.
// Reversing any part of the shot retraces exactly the same path, even after a
// pan or wheel zoom. Never read back a DOM rectangle after transforming it.
export function boardFlight(t: number, view: MapView, paperWidth: number, paperHeight: number) {
  const { dx, dy, unit, w, h } = view
  const approach = smootherstep(t, 0, 1)
  const align = smootherstep(t, 0, .76)
  const descend = smootherstep(t, .13, .92)
  const yaw = lerp(plan.yaw, turn, smootherstep(t, .08, .84))
  const pitch = plan.pitch * (1 - descend)
  const start = width * unit
  // Blend constant optical speed with constant screen speed. The plaque
  // stays legible on the last part of the approach without a late surge.
  const span = lerp(start * (paperWidth / start) ** approach, lerp(start, paperWidth, approach), .43)
  const pixels = span / width
  const left = (dx + unit * pin.x) * (1 - align)
  // Leave room above the sign when the viewport's close control cannot
  // fit beside it. Apply that offset to the whole shot, including the park.
  const lift = -paperHeight * .026
  const restingY = w - paperWidth < 116 ? Math.max(lift, 58 - (h - paperHeight) / 2) : lift
  const top = (dy + unit * pin.y) * (1 - align) + restingY * approach
  const focal = Math.max(w * .91, h, paperWidth * 1.15) / Math.max(.01, smootherstep(t, .24, .9))
  return {
    yaw, pitch, pixels, focal, left, top, approach,
    scaleX: span / paperWidth,
    scaleY: span * lerp(height / width, paperHeight / paperWidth, descend) / paperHeight,
    mapX: left - pixels * pin.x, mapY: top - pixels * pin.y, zoom: pixels / unit,
    street: smootherstep(t, .16, .36),
    reading: smootherstep(t, .45, .66),
  }
}

export type BoardFrame = ReturnType<typeof boardFlight>

// Off-axis projection: the board can be near an edge when clicked. Centre
// the image, not the building, as we descend from the orthographic map.
export function boardCamera(frame: BoardFrame, w: number, h: number) {
  const { focal, yaw, pitch, left, top, pixels } = frame
  const distance = focal / pixels
  const camera = new PerspectiveCamera(MathUtils.radToDeg(2 * Math.atan(h / (2 * focal))), w / h,
    Math.max(.05, distance * .02), distance + 230)
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    .multiplyScalar(distance)
  camera.position.x += x
  camera.position.y += center
  camera.position.z += z
  camera.lookAt(x, center, z)
  camera.setViewOffset(w, h, -left, -top, w, h)
  camera.updateMatrixWorld()
  return camera
}
