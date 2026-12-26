import * as T from 'three'
import { screen, theaterPlan } from './theater-plan'
import { officePlan, rearOffset } from './layout'

type Stop = { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }
function at(x: number, z: number, yaw: number, pitch = 0.081, fov = 66, y = 1.54): Stop {
  return { x, z, yaw, pitch, fov, y }
}
// The eye stations follow the two passes through the supplied film, including
// the reverse view from the desks and the two turns inside the reception suite.
export const stations = {
  welcome: at(-9.455, 4.5, -0.264, 0.066, 67),
  passage: at(-6.773, 3.491, -1.593, 0.088, 68),
  coffee: at(-5.29, -1.396, 1.9, 0.132, 75),
  lounge: at(-6.009, -0.911, -1.939, 0.146, 72),
  meeting: at(-4.818, -3.936, 1.024, 0.112, 66),
  booth: at(-2.472, -3.753, 0.196, 0.115, 71),
  work: at(-0.107, 1.58, -1.899, 0.085, 73),
  print: at(0.078, 5.959 + rearOffset, -2.369, 0.119, 74),
  salon: at(-1.124, 6.062, 1.717, 0.103, 71),
  entry: at(-8.493, 6.777, -0.066, 0.094, 65),
  island: at(-5.982, 1.176, 0.75, 0.065, 76),
  bar: at(-6.232, -1.903, 2.061, 0.066, 72),
  books: at(-4.319, -1.406, -2.686, 0.156, 67),
  hall: at(-4.732, -2.14, -1.34, 0.087, 73),
  window: at(8.774, -2.522, 1.627, 0.113, 71),
  lockers: at(1.289, -2.114, 2.318, 0.058, 68),
  corridor: at(0.341, 3.446, 1.594, 0.09, 71),
  orchids: at(1.012, 7.364 + rearOffset, -1.345, 0.102, 72),
  copier: at(1.031, 6.478 + rearOffset, -2.382, 0.134, 76),
  couch: at(-2.473, 5.305, 2.657, 0.124, 72),
  screen: at(-1.693, 6.739, 0.954, 0.066, 69),
  middle: at(1.98, -3.775, 0.692, 0.121, 68),
  end: at(8.772, -2.446, -0.198, 0.053, 68),
  director: at(8.173, -5.501, 1.776, 0.152, 78),
  officeDoor: at(9.959, -4.785, 1.019, 0.102, 73),
  row: at(5.323, 7.281 + rearOffset, -1.805, 0.138, 74),
  desks: at(0.135, 6.548 + rearOffset, -0.558, 0.137, 70),
  bays: at(-1.947, 3.921, -1.636, 0.155, 67),
  rear: at(0.135, 7.247, -1.976, 0.133, 73),
  utilities: at(0.345, 8.981, 1.551, 0.136, 75),
}
export type Station = keyof typeof stations
const restaurantStops: Partial<Record<Station, Stop>> = {
  welcome: at(1.57, 7.66, 0.013, 0.035, 70),
  entry: at(1.74, 12.85, -0.008, -0.105, 73),
  passage: at(-0.239, 3.127, -0.31, 0.028, 73),
  coffee: at(-3.537, -1.368, -0.449, -0.119, 77),
  lounge: at(-6.109, 2.619, 1.596, 0.092, 78),
  meeting: at(-4.743, -3.948, 1.042, 0.08, 75),
  booth: at(-6.014, -2.485, 0.556, 0.096, 71),
  work: at(3.148, -0.833, 0, -0.118, 81),
  print: at(7.43, -1.444, -0.169, 0.036, 73),
  salon: at(1.53, 4.27, 0, 0.068, 79),
  bar: at(2.591, -2.118, -0.129, -0.156, 83),
  island: at(4.113, 3.06, -0.941, 0.09, 68),
  window: at(8.918, 7.522, 0.129, 0.119, 73),
  rear: at(-4.143, -1.947, -1.051, -0.07, 74),
  hall: at(-5.511, 9.832, -1.998, 0.128, 79),
}
export const shortcuts = Object.keys(stations).slice(0, 9) as Station[]
const clamp = T.MathUtils.clamp
const lerp = T.MathUtils.lerp
export class Visit {
  plan = officePlan
  readonly camera = new T.PerspectiveCamera(65, 1, 0.038, 80)
  private pose?: Stop
  private motion = new Set<string>()
  private last = 0
  private walk = 0
  private elapsed = 0
  get active() {
    return !!this.pose
  }
  // A reader or presenter has a fixed physical viewpoint. Keep the glass or
  // page in frame as the client split resizes without altering the seat lens.
  private fixedLens?: (aspect: number) => number
  get anchored() {
    return !!this.fixedLens
  }
  atDesk(pose: Omit<Stop, 'fov'>, lens: (aspect: number) => number) {
    this.leave()
    this.pose = { ...pose, fov: 60 }
    this.fixedLens = lens
  }
  // A cinema lens has exactly one position, supplied by the seated owner's rig.
  watch(x: number, y: number, z: number) {
    if (this.plan !== theaterPlan) return
    this.leave()
    // Shift the projection centre vertically instead of tilting the lens.
    // From centre seats the four edges stay parallel, even in the first row.
    // Side seats still look inwards and show the actual horizontal parallax.
    const yaw = Math.atan2(x - screen.x, z - screen.z) * 0.68
    const pitch = 0
    const cam = this.camera
    cam.position.set(x, y, z)
    cam.rotation.set(-pitch, yaw, 0, 'YXZ')
    cam.updateMatrixWorld()
    let left = Infinity,
      right = -Infinity,
      top = -Infinity,
      bottom = Infinity
    for (const a of [-0.5, 0.5])
      for (const b of [-0.5, 0.5]) {
        const corner = new T.Vector3(
          screen.x + a * screen.width,
          screen.y + b * screen.height,
          screen.z,
        ).applyMatrix4(cam.matrixWorldInverse)
        const u = corner.x / -corner.z,
          v = corner.y / -corner.z
        left = Math.min(left, u)
        right = Math.max(right, u)
        bottom = Math.min(bottom, v)
        top = Math.max(top, v)
      }
    this.aperture = { left, right, bottom, top }
    this.pose = { x, y, z, yaw, pitch, fov: 65 }
  }
  private aperture?: { left: number; right: number; bottom: number; top: number }
  enter(station: string) {
    if (this.plan === theaterPlan || !Object.hasOwn(stations, station)) return false
    this.leave()
    const place = station as Station
    this.pose = {
      ...(this.plan === officePlan ? stations[place] : (restaurantStops[place] ?? restaurantStops.welcome!)),
    }
    return true
  }
  leave() {
    this.fixedLens = undefined
    this.aperture = undefined
    this.pose = undefined
    this.motion.clear()
    this.last = this.elapsed = this.walk = 0
  }
  turn(yaw: number, pitch: number) {
    if (!this.pose || this.fixedLens) return

    this.pose.yaw += yaw
    this.pose.pitch = clamp(this.pose.pitch + pitch, -1.13, 1.23)
  }
  lens(factor: number) {
    if (!this.pose || this.fixedLens) return

    this.pose.fov = clamp(this.pose.fov / factor, 34, 88)
  }
  key(name: string, down: boolean) {
    if (!down) this.motion.delete(name)
    else if (this.pose && !this.aperture && !this.fixedLens) {
      this.motion.add(name)
    }
  }
  stop() {
    this.motion.clear()
  }
  private step(dx: number, dz: number) {
    const p = this.pose!
    const { clearance } = this.plan
    const ok = (x: number, z: number) => {
      const to = clearance(x, z)
      if (to > 0.213) return true
      return to > clearance(p.x, p.z) && to > 0.045
    }
    if (ok(p.x + dx, p.z)) p.x += dx
    if (ok(p.x, p.z + dz)) p.z += dz
  }
  update(now: number, aspect: number) {
    if (!this.pose) return
    const dt = this.last ? clamp((now - this.last) / 1000, 0, 0.09) : 0
    this.last = now
    const p = this.pose
    const down = (k: string) => Number(this.motion.has(k))
    const f = down('w') - down('s'),
      s = down('d') - down('a')
    this.walk = lerp(this.walk, f || s ? 1 : 0, 1 - Math.exp(-10 * dt))
    const step = (1.352 * dt) / Math.max(1, Math.hypot(f, s))
    if (s || f)
      this.step(
        (s * Math.cos(p.yaw) - f * Math.sin(p.yaw)) * step,
        -(f * Math.cos(p.yaw) + s * Math.sin(p.yaw)) * step,
      )
    this.elapsed += dt * this.walk
    const cam = this.camera
    cam.fov = T.MathUtils.radToDeg(
      2 * Math.atan(Math.tan(T.MathUtils.degToRad(p.fov) * 0.5) * clamp(1.371 / aspect, 0.856, 1.426)),
    )
    cam.aspect = aspect
    if (this.fixedLens) cam.fov = this.fixedLens(aspect)
    cam.position.set(p.x, p.y + Math.sin(this.elapsed * 10.6) * this.walk * 0.013, p.z)
    cam.rotation.set(-p.pitch, p.yaw, 0, 'YXZ')
    if (this.aperture) {
      const { left, right, bottom, top } = this.aperture
      // Fit the four corners at the selected seat without flattening their
      // perspective. Keep distant rows visibly further from the image.
      const span =
        Math.max(((right - left) * 0.568) / aspect, (top - bottom) * 0.683, 0.701 / aspect, 0.396) * (p.fov / 65)
      cam.fov = T.MathUtils.radToDeg(2 * Math.atan(span))
      cam.updateProjectionMatrix()
      cam.projectionMatrix.elements[8] = ((left + right) * 0.5) / (span * aspect)
      cam.projectionMatrix.elements[9] = ((top + bottom) * 0.5) / span - 0.038
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    } else cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return {
      x: p.x,
      y: p.y,
      z: p.z,
      framing: 0,
      yaw: p.yaw,
      pitch: p.pitch,
      aspect,
      height: 4.65,
      meeting: false,
      eye: true,
      moving: this.motion.size > 0 || this.walk > 0.01,
      closeUp: 0,
    }
  }
}
export type OfficeCamera = T.OrthographicCamera | T.PerspectiveCamera
