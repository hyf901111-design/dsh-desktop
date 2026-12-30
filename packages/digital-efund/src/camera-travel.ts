import * as T from 'three'
import { approachMs, approachProgress } from './computer-flight'
import { ledger } from './library-targets'
import { shelfDistance } from './library-shelf'
import { canopyAt, pavilion, programSign, screen } from './theater-plan'
import { seatLens } from './seat-lens'
import type { OfficeCamera } from './visit'

export type Viewpoint = 'overview' | 'walk' | 'seat' | 'lectern' | 'catalog' | 'shelf' | 'program' | 'computer'
export const computerDistance = 0.44
type Frame = {
  kind: Viewpoint
  aim: T.Vector3
  yaw: number
  pitch: number
  height: number
  slope: number
  shiftX: number
  shiftY: number
  inside: number
  speaking: number
}
const { clamp, lerp, radToDeg } = T.MathUtils
const turn = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))

// Frame the same plane with either lens. Height is its visible span in metres.
// A parallel lens has zero slope. Moving the optical centre back as the slope
// decreases avoids a change in apparent scale when the projection changes.
function read(camera: OfficeCamera, kind: Viewpoint, focus: number): Frame {
  const forward = camera.getWorldDirection(new T.Vector3())
  const m = camera.projectionMatrix.elements
  const parallel = camera instanceof T.OrthographicCamera
  let distance = focus
  if (!parallel) {
    if (kind === 'seat') distance = Math.max(2, (camera.position.z - screen.z) * -forward.z +
      (screen.x - camera.position.x) * forward.x)
    else if (kind === 'computer') distance = computerDistance
    else if (kind === 'catalog') distance = ledger.distance
    else if (kind === 'shelf') distance = shelfDistance
    else if (kind === 'program') distance = programSign.distance
    else distance = kind === 'lectern' ? 2.08 : 3.26
  }
  return {
    kind, aim: forward.clone().multiplyScalar(distance).add(camera.position),
    yaw: Math.atan2(-forward.x, -forward.z), pitch: Math.asin(clamp(-forward.y, -1, 1)),
    height: 2 * (parallel ? 1 : distance) / m[5], slope: parallel ? 0 : 1 / m[5],
    shiftX: parallel ? -m[12] : m[8], shiftY: parallel ? -m[13] : m[9],
    inside: Number(!parallel), speaking: Number(kind === 'lectern'),
  }
}

function origin(f: Frame, r = f.height / (2 * f.slope)) {
  const base = r * Math.cos(f.pitch)
  return new T.Vector3(Math.sin(f.yaw) * base, Math.sin(f.pitch) * r, Math.cos(f.yaw) * base).add(f.aim)
}

function duration(from: Frame, to: Frame) {
  const angle = Math.abs(turn(from.yaw, to.yaw))
  if (to.kind === 'computer') return approachMs + Math.min(30, angle * 18)
  if (from.kind === 'seat' && to.kind === 'seat')
    return 510 + Math.min(570, origin(from).distanceTo(origin(to)) * 48)
  const stage = from.kind === 'lectern' || to.kind === 'lectern'
  const desk = from.kind === 'catalog' || to.kind === 'catalog'
  const ms = (stage ? 910 : desk ? 720 : 840) + Math.min(470, angle * 168)
  return ms * (to.kind === 'overview' ? 0.88 : 1)
}

function between(a: Frame, b: Frame, u: number, aspect: number): Frame {
  const arc = 4 * u * (1 - u)
  const f: Frame = {
    kind: b.kind, aim: a.aim.clone().lerp(b.aim, u),
    yaw: a.yaw + turn(a.yaw, b.yaw) * u, pitch: lerp(a.pitch, b.pitch, u),
    height: a.height * Math.pow(b.height / a.height, u), slope: lerp(a.slope, b.slope, u),
    shiftX: lerp(a.shiftX, b.shiftX, u), shiftY: lerp(a.shiftY, b.shiftY, u),
    inside: lerp(a.inside, b.inside, u), speaking: lerp(a.speaking, b.speaking, u),
  }
  const seat = a.kind === 'seat' && b.kind === 'seat'
  const stage = a.kind === 'lectern' || b.kind === 'lectern'
  if (a.inside === 1 && b.inside === 1) {
    // While already inside, travel between eyes, not between the two
    // points of interest. Lift the trajectory above the occupied rows.
    const start = origin(a), end = origin(b)
    const lift = Math.min(stage ? 2.1 : 1.52, start.distanceTo(end) * 0.32)
    const p = start.clone().lerp(end, u)
    p.y += arc * lift
    if (seat) {
      const left = seatLens(start, aspect), right = seatLens(end, aspect)
      const zoom = lerp(a.slope / left.slope, b.slope / right.slope, u)
      const lens = seatLens(p, aspect, zoom)
      f.yaw += lens.yaw - lerp(left.yaw, right.yaw, u)
      f.slope = lens.slope
      f.shiftX = lens.shiftX
      f.shiftY = lens.shiftY
    } else if (stage) f.pitch += arc * 0.19
    const distance = f.height / (2 * f.slope)
    const base = distance * Math.cos(f.pitch)
    f.aim.set(p.x - Math.sin(f.yaw) * base, p.y - Math.sin(f.pitch) * distance, p.z - Math.cos(f.yaw) * base)
  } else {
    // Approach through the open roof of the cutaway before lowering to eye level.
    if (a.kind === 'computer' || b.kind === 'computer') {
      // Centre the desk before lowering the lens between the seated
      // operator and the screen. Reverse the same path on the way out.
      const toward = b.kind === 'computer'
      const along = toward ? 1 - (1 - u) ** 4 : u ** 4
      f.aim.lerpVectors(a.aim, b.aim, along)
      f.pitch += Math.min(.84, 1.44 - f.pitch) * (1 - (1 - arc) ** 2)
    } else if (a.kind === 'shelf' || b.kind === 'shelf') {
      // Come down *between* the two banks. Finish the horizontal approach
      // early and keep looking down until the eye clears the next shelf.
      const toShelf = b.kind === 'shelf'
      const along = toShelf ? 1 - (1-u)**2 : u*u
      f.aim.lerpVectors(a.aim,b.aim,along)
      f.pitch += Math.min(.68, 1.42 - f.pitch) * (1 - (1-arc)**4)
    } else f.pitch += Math.min(stage ? .34 : .22, 1.42 - Math.max(a.pitch,b.pitch)) * arc
  }
  return f
}

// Capture only the last *rendered* pose. Reversing or choosing another
// destination mid-flight never snaps back to the original camera.
export class CameraTravel {
  private readonly lens = new T.PerspectiveCamera()
  private readonly correction = new T.Matrix4()
  private last?: Frame
  private target?: object
  private path?: { from: Frame; start: number; ms: number; map: boolean }
  get active() { return !!this.path }
  get camera() { return this.path && this.lens }
  get interior() { return this.last?.inside ?? 0 }
  get speaking() { return this.last?.speaking ?? 0 }
  reset() {
    this.path = this.last = this.target = undefined
  }
  update(now: number, destination: OfficeCamera, kind: Viewpoint, target: object | undefined,
    focus: number, aspect: number, snap: boolean, mapProgress?: number) {
    const end = read(destination, kind, focus)
    const map = mapProgress !== undefined
    if (snap) this.path = undefined
    else if (this.last && (this.target !== target || (map && this.path && !this.path.map))) {
      const from = this.last
      this.path = { from, start: now, ms: duration(from, end), map }
    }
    this.target = target
    const path = this.path
    const t = mapProgress ?? (path && !path.map ? clamp((now - path.start) / path.ms, 0, 1) : 1)
    if (!path || t >= 1) {
      this.last = end
      this.path = undefined
      return
    }
    const u = kind === 'computer' ? approachProgress(t) : t * t * (3 - 2 * t)
    const f = this.last = between(path.from, end, u, aspect)
    const cam = this.lens
    // A long focal length at the start of a dolly needs a near plane close
    // to the room. This also keeps the depth buffer usable for the film pass.
    f.slope = Math.max(0.00002, f.slope)
    const distance = f.height / (2 * f.slope)
    // The virtual eye can be hundreds of kilometres away for the first
    // frame. Keep the actual view transform near the room and fold the
    // excess distance into the projection before it reaches the GPU.
    const radius = Math.min(focus, distance)
    cam.position.copy(origin(f, radius))
    cam.rotation.set(-f.pitch, f.yaw, 0, 'YXZ')
    cam.aspect = aspect
    cam.fov = radToDeg(2 * Math.atan(f.slope))
    cam.near = Math.max(0.038, distance - 35)
    cam.far = Math.max(80, distance + 44)
    cam.updateProjectionMatrix()
    cam.projectionMatrix.elements[8] = f.shiftX
    cam.projectionMatrix.elements[9] = f.shiftY
    if (radius < distance)
      cam.projectionMatrix.multiply(this.correction.makeTranslation(0, 0, radius - distance))
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    cam.updateMatrixWorld()
    const {x,y,z} = cam.position
    const house = stageOrSeat(path.from.kind) || stageOrSeat(end.kind)
    // Close the cutaway only after the lens clears the recessed lights.
    const eye = house
      ? y < canopyAt(z - pavilion.z) - 0.72 && x > -10 && x < 5.37 && z > -6.98 && z < 11.12
      : y < (kind === 'catalog' || path.from.kind === 'catalog' ? 4.3 : 3.02)
    return { x, y, z, eye, yaw:f.yaw, pitch:f.pitch, height:f.height, moving:true }
  }
}
function stageOrSeat(kind: Viewpoint) {
  return kind === 'seat' || kind === 'lectern'
}
