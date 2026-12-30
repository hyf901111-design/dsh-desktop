import * as T from 'three'
import type { VenueArrival } from './venue-home'
import { halfX, halfZ, workEnd, rearOffset, officePlan, type FloorPlan } from './layout'
import { libraryPlan } from './library-plan'
import { pavilion, stageX, theaterPlan } from './theater-plan'
import town from '../assets/venues/community.json'
import { TAU } from './kit'
import { Visit, type OfficeCamera } from './visit'
import { CameraTravel } from './camera-travel'

export const areas = [
  'all',
  'welcome',
  'work',
  'meeting',
  'lounge',
  'coffee',
  'passage',
  'salon',
  'print',
  'booth',
  'lockers',
  'entry',
  'director',
  'row',
  'seats',
] as const
export type Area = (typeof areas)[number]
export const baseYaw = 0.313
export const focus = 52
export const clamp = T.MathUtils.clamp
const lerp = T.MathUtils.lerp

// The same coordinate system is used by the room builders, framing and picking.
const shots = {
  welcome: { x: -8.032, y: 1.302, z: 2.529, yaw: 0.344, pitch: 0.389, width: 6.136, height: 4.464 },
  work: { x: 5.392, y: 1.04, z: 4.577, yaw: -0.237, pitch: 0.77, width: 14.359, height: 14.192 },
  meeting: { x: -7.362, y: 1.292, z: -5.968, yaw: 0.426, pitch: 0.557, width: 8.718, height: 6.427 },
  lounge: { x: -3.276, y: 1.117, z: 0.023, yaw: -1.971, pitch: 0.46, width: 6.392, height: 4.897 },
  coffee: { x: -8.579, y: 1.28, z: -0.727, yaw: 1.254, pitch: 0.457, width: 7.052, height: 5.364 },
  passage: { x: -3.746, y: 1.146, z: 3.423, yaw: 2.344, pitch: 0.539, width: 8.369, height: 5.754 },
  salon: { x: -3.39, y: 1.115, z: 6.509, yaw: 2.803, pitch: 0.446, width: 6.992, height: 4.864 },
  print: {
    x: 4.046,
    y: 1.234,
    z: 7.296 + rearOffset,
    yaw: -2.829,
    pitch: 0.502,
    width: 7.233,
    height: 5.425,
  },
  booth: { x: -2.94, y: 1.191, z: -6.047, yaw: 0.122, pitch: 0.618, width: 4.995, height: 5.529 },
  lockers: { x: -0.743, y: 1.368, z: 0.317, yaw: 1.368, pitch: 0.366, width: 5.347, height: 4.192 },
  director: { x: 5.633, y: 1.142, z: -5.91, yaw: 0.343, pitch: 0.574, width: 8.575, height: 6.172 },
  seats: { x: 5.526, y: 0.81, z: 5.18, yaw: 0, pitch: 1.3, width: 12.316, height: 18.672 },
  row: { x: 7.861, y: 1.04, z: 6.77 + rearOffset, yaw: -2.85, pitch: 0.596, width: 7.94, height: 5.287 },
  entry: { x: -7.517, y: 1.262, z: 4.55, yaw: -2.935, pitch: 0.421, width: 7.284, height: 5.1 },
}

const restaurantShots: Partial<typeof shots> = {
  welcome: { x: 2.1, y: 1.793, z: -4.94, yaw: 0.149, pitch: 0.486, width: 17.792, height: 8.291 },
  work: { x: 0.133, y: 1.29, z: 2.344, yaw: 0.297, pitch: 0.698, width: 20.1, height: 14.2 },
  lounge: { x: -8.142, y: 1.471, z: 2.486, yaw: 1.161, pitch: 0.39, width: 9.941, height: 6.003 },
  coffee: { x: -1.826, y: 1.572, z: -5.358, yaw: 0.412, pitch: 0.487, width: 6.07, height: 5.186 },
  entry: { x: 1.286, y: 1.733, z: 8.931, yaw: 0.205, pitch: 0.305, width: 18.733, height: 7.201 },
  salon: { x: 1.331, y: 1.007, z: 1.37, yaw: 0.319, pitch: 0.531, width: 6.276, height: 5.16 },
  booth: { x: -8.61, y: 1.12, z: 5.431, yaw: 1.32, pitch: 0.382, width: 4.56, height: 3.465 },
  director: { x: 5.261, y: 1.512, z: -6.581, yaw: 0.304, pitch: 0.764, width: 8.936, height: 6.204 },
  print: { x: 7.531, y: 1.45, z: -3.449, yaw: 0.46, pitch: 0.516, width: 6.632, height: 5.21 },
  row: { x: -4.414, y: 1.32, z: 10.377, yaw: -0.317, pitch: 0.499, width: 13.218, height: 6.76 },
}

function nearestAngle(start: number, target: number) {
  return target + Math.round((start - target) / TAU) * TAU
}

export function easing(t: number) {
  return t * t * (3 - 2 * t)
}

type Pose = { framing: number; x: number; y: number; z: number; yaw: number; pitch: number; height: number }
type Anchor = Pick<Pose, 'x' | 'y' | 'z'>
type Owner = Anchor & { id: string }
type Tracking = {
  owner: string
  before: { end: Pose; area: Area; manual: boolean; resume?: () => void }
  from: Anchor
  focus: Anchor
  began: number
  last: number
}
const followDuration = 710

// Keep a little space towards the room, especially for a window seat.
// The theatre needs headroom for the screen and the library for the book desk.
function arrivalShot(owner: Anchor, plan: FloorPlan, aspect: number): Pose {
  const hall = plan === theaterPlan, library = plan === libraryPlan, office = plan === officePlan
  // The landing looks across the audience towards the stage. Reserve the
  // higher, whole-pavilion composition for the explicit overview.
  const width = hall ? 27.8 : library ? 17.6 : office ? 19.1 : 15.7
  const height = hall ? 25.2 : library ? 15.4 : office ? 17.9 : 13.92
  return {
    framing: 0,
    x: lerp(owner.x, hall ? stageX : 0, hall ? .59 : .115),
    y: owner.y + (hall ? 3.04 : office ? -1.08 : .22),
    z: lerp(owner.z, library ? 5.2 : hall ? -3 : 1.8, hall ? .37 : .14),
    yaw: hall ? .224 : library ? .418 : office ? .618 : .478,
    pitch: hall ? .382 : library ? .483 : office ? .482 : .462,
    height: Math.max(height, width / aspect),
  }
}

// Orthographic extremes of the circular plinth and upper rim.
// The same bounds apply when the camera is orbiting the stage from behind.
function theaterFrame(yaw: number, pitch: number, aspect: number, available: number) {
  const { base, crown, slope, eave, x, z } = pavilion
  const c = Math.cos(pitch),
    s = Math.sin(pitch)
  const radius = eave * Math.hypot(Math.sin(yaw) * s, Math.cos(yaw) * s * Math.cos(slope) + c * Math.sin(slope))
  const top = Math.max((crown + 0.38) * c + radius, 10.12 * c + 12.98 * s)
  const bottom = -(base + 1.16) * s - 0.52 * c
  const height = Math.max((2 * Math.max(base, eave) + 0.46) / (0.94 * aspect), (top - bottom) / (available - 0.035))
  return { framing: 0, x, y: (top + bottom) / 2 / c, z, yaw, pitch, height }
}

// Size the orbit to the whole building, including the plinth below the
// occupied storey. Reuse its centre for zoom-out and orbit to avoid a jump.
function buildingFrame(plan: FloorPlan, yaw: number, pitch: number, aspect: number, available: number) {
  if (plan === theaterPlan) return theaterFrame(yaw, pitch, aspect, available)
  const office = plan === officePlan, library = plan === libraryPlan
  const site = office ? town.sites.office : library ? town.sites.library : town.sites.mcdonalds
  const w = office ? 24.2 : library ? 24 : 24.7
  const d = office ? 25.3 : library ? 25.9 : 22.8
  const top = office ? 4.86 : library ? 8.61 : 7.2
  const bottom = -0.52 - (office ? town.sites.office.rise : 0)
  const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw))
  const height = Math.max(
    (w * c + d * s) / (0.942 * aspect),
    ((w * s + d * c) * Math.sin(pitch) + (top - bottom) * Math.cos(pitch)) / available,
  )
  return {framing:0,x:0,y:(top+bottom)/2,z:site.center,yaw,pitch,height}
}

function preset(area: Area, aspect: number, available = 0.86, plan = officePlan): Pose {
  if (plan === theaterPlan) {
    const yaw = clamp(0.224 + (aspect - 1.2) * 0.064, 0.138, 0.308)
    const pitch = clamp(0.679 + (1.2 - aspect) * 0.068, 0.652, 0.743)
    return theaterFrame(yaw, pitch, aspect, available)
  }
  if (plan === libraryPlan && area === 'all') {
    const yaw = clamp(0.55 - 0.247 * (aspect - 1), 0.32, 0.694)
    const pitch = clamp(0.63 - 0.13 * (aspect - 1), 0.46, 0.716)
    return buildingFrame(plan, yaw, pitch, aspect, available)
  }
  const dining = plan !== officePlan
  if (area === 'all') {
    const portrait = easing(clamp((1.46 - aspect) / 0.865, 0, 1))
    const yaw = dining ? lerp(0.413, 0.702, portrait) : lerp(baseYaw, 1.493, portrait)
    const pitch = dining
      ? clamp(0.717 + (1.2 - aspect) * 0.177, 0.578, 0.84)
      : clamp(0.692 + (1.6 - aspect) * 0.173 + 0.089 * portrait, 0.51, 0.931)
    return buildingFrame(plan, yaw, pitch, aspect, available)
  }
  const { x, y, z, yaw, pitch, width, height } = (dining && restaurantShots[area]) || shots[area]
  return {
    framing: 0,
    x,
    y,
    z,
    yaw,
    pitch: pitch + clamp(1 - aspect, 0, 0.5) * 0.31,
    height: Math.max(height, width / aspect),
  }
}

export type Subject = 'meeting' | 'floor' | 'work'
export class Tour {
  readonly visit = new Visit()
  private readonly travel = new CameraTravel()
  get travelling() { return this.travel.active }
  get interior() { return this.travel.interior }
  get speaking() { return this.travel.speaking }
  useFloor(plan: FloorPlan) {
    this.tracking = undefined
    this.travel.reset()
    this.visit.plan = plan
    if (this.saved)
      this.saved = {
        area: 'all',
        manual: false,
        end: preset('all', this.aspect, this.available, this.visit.plan),
      }
    this.go('all', true)
  }
  private readonly overview = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 120)
  private mapFrame = false
  get camera(): OfficeCamera {
    return this.travel.camera ?? (this.visit.active && !this.mapFrame ? this.visit.camera : this.overview)
  }
  back() {
    if (this.tracking) return this.endFollow()
    if (!this.visit.active) return this.go('all')
    this.visit.leave()
    this.draw()
  }
  see(station: string) {
    if (this.panel) return
    if (this.visit.enter(station)) {
      this.endFollow(false)
      this.draw()
    }
  }
  area: Area = 'all'
  private width = 1
  private height = 1
  private aspect = 1
  private center = 0.5
  private available = 0.9
  private view = preset('all', 1.6)
  private end = { ...this.view }
  private start = { ...this.view }
  private began = 0
  private duration = 0
  private manual = false
  private landing?: Anchor
  private tracking?: Tracking
  get following() { return !!this.tracking }
  follow(owner: Owner) {
    if (this.tracking || this.panel || this.visit.anchored || this.visit.kind === 'seat') return
    const now = performance.now()
    this.tracking = {
      owner: owner.id,
      before: { end: { ...this.end }, area: this.area, manual: this.manual, resume: this.visit.suspendWalk() },
      from: { ...this.view }, focus: { x: owner.x, y: owner.y - .28, z: owner.z },
      began: now, last: now,
    }
    this.manual = true
    // Keep the direction the user chose. In a portrait pane, leave room on
    // both sides of the owner for adjacent desks and walking companions.
    const height = Math.max(this.visit.plan === theaterPlan ? 5.9 : 5.2, 3.8 / this.aspect)
    this.move({ ...this.view, framing: 0, height: Math.min(this.view.height, height),
      pitch: clamp(this.view.pitch, .52, .77) }, followDuration)
  }
  endFollow(restore = true) {
    const track = this.tracking
    if (!track) return
    this.tracking = undefined
    if (!restore) {
      this.end = { ...this.view }
      this.duration = 0
      this.draw()
      return
    }
    const { manual, area, end, resume } = track.before
    this.manual = manual
    this.area = area
    const dest = manual ? end : this.framing()
    dest.yaw = nearestAngle(this.view.yaw, dest.yaw)
    resume?.()
    this.move(dest, followDuration)
  }
  private trackOwner(now: number, owner: Owner) {
    const track = this.tracking!
    const dt = Math.max(0, now - track.last)
    track.last = now
    // Track the hips and floor elevation, not the animated head. Dampen the
    // vertical axis a little more for stairs and the sit/stand transition.
    const t = this.reduce.matches ? 1 : easing(clamp((now - track.began) / followDuration, 0, 1))
    for (const axis of ['x', 'y', 'z'] as const) {
      const target = axis === 'y' ? owner.y - .28 : owner[axis]
      const alpha = this.reduce.matches ? 1 : 1 - Math.exp(-dt / (axis === 'y' ? 160 : 93))
      track.focus[axis] = lerp(track.focus[axis], target, alpha)
      this.end[axis] = this.view[axis] = lerp(track.from[axis], track.focus[axis], t)
    }
    return t < 1
  }
  private saved?: { end: Pose; manual: boolean; area: Area }
  private insetX = 0
  private insetY = 0
  private panel?: HTMLElement
  private subject: Subject = 'meeting'
  private fitRoom() {
    const p = preset('meeting', this.aspect, this.available, this.visit.plan)
    const r = this.panel!.getBoundingClientRect()
    // The room occupies the free portion of the viewport beside or above
    // the transcript. The full-size WebGL canvas stays interactive.
    const side = r.width < this.width * 0.56 && r.top < 90
    const w = side && r.width ? r.left : this.width
    const h = side ? this.height : r.top
    this.insetX = (1 - w / this.width) * 0.5
    this.insetY = h / (2 * this.height) - this.center
    if (this.visit.plan === theaterPlan) {
      const fit = preset('all', w / h, 0.93, theaterPlan)
      return { ...fit, height: (fit.height * this.height) / h, framing: 1 }
    }
    p.framing = 1
    if (this.subject === 'floor') {
      // Include the rear desks, even beside a narrow conversation pane.
      const pitch = 0.757 + clamp(1 - w / h, 0, 0.55) * 0.26
      const yaw = nearestAngle(this.view.yaw, 0.139)
      const height = Math.max((2*halfX+0.24)*this.height/(w*0.926),
        ((halfZ+workEnd+0.21)*Math.sin(pitch)+4.17*Math.cos(pitch))*this.height/(h*0.943))
      return { framing: 1, x: 0, y: 1.294, z: rearOffset / 2, yaw, pitch, height }
    }
    const { x, y, z, width, height, yaw, pitch } =
      this.subject === 'work'
        ? { ...(this.visit.plan !== officePlan ? restaurantShots.work! : shots.work), y: 1.179, yaw: -0.21 }
        : { ...shots.meeting, width: 8.846, height: 6.671, y: 1.4, yaw: 0.42, pitch: 0.53 }
    p.x = x
    p.y = y
    p.z = z
    p.height = Math.max((width * this.height) / w, (height * this.height) / h)
    p.pitch = pitch + clamp(1 - w / h, 0, 0.55) * 0.26
    p.yaw = nearestAngle(this.view.yaw, yaw)
    return p
  }
  frameRoom(panel: HTMLElement, subject: Subject) {
    this.endFollow(false)
    if (this.saved) {
      if (this.subject !== subject && !this.manual) {
        this.subject = subject
        this.move(this.fitRoom(), subject === 'meeting' ? 710 : 1220)
      }
      return
    }
    this.visit.leave()
    this.subject = subject
    this.saved = { area: this.area, manual: this.manual, end: { ...this.end } }
    this.panel = panel
    this.area = 'meeting'
    this.manual = false
    this.move(this.fitRoom(), 775)
  }
  // A deliberate click on a group avatar can point to someone outside
  // the current crop. Keep the user's framing if the head is already visible.
  reveal(head: T.Vector3) {
    if (this.tracking || this.panel || this.visit.anchored || (this.visit.plan === theaterPlan && this.visit.active)) return
    const point = head.clone().project(this.camera)
    if (!this.duration && Math.abs(point.x) < 0.88 && point.y > -0.71 && point.y < 0.7 && Math.abs(point.z) <= 1)
      return
    this.visit.leave()
    this.manual = true
    this.move({ ...this.end, framing: 0, x: head.x, y: head.y, z: head.z }, 410)
  }
  reframe() {
    if (this.panel && !this.manual) this.move(this.fitRoom(), 320)
  }
  leaveRoom() {
    const before = this.saved
    if (!before) return
    this.manual = before.manual
    this.area = before.area
    this.saved = undefined
    this.panel = undefined
    const dest = before.manual ? before.end : this.framing()
    dest.yaw = nearestAngle(this.view.yaw, dest.yaw)
    this.move(dest, 650)
  }
  constructor(
    private draw: () => void,
    private reduce: MediaQueryList,
  ) {}

  // Snapshot only the local character. Once the card has opened, the orbit
  // belongs to the user, even if their avatar walks away or the roster changes.
  landAt(owner?: Anchor) {
    this.tracking = undefined
    this.travel.reset()
    this.visit.leave()
    this.area = 'all'
    this.manual = false
    this.landing = owner
    this.move(this.framing(), 0)
  }
  requestFrame() { this.draw() }
  bookmark() {
    const walk = this.visit.kind === 'walk' ? this.visit.target : undefined
    return { view: { ...this.view }, area: this.area, walk: walk && { ...walk } }
  }
  restoreBookmark(bookmark: ReturnType<Tour['bookmark']>) {
    this.tracking = this.landing = undefined
    this.area = bookmark.area
    this.manual = true
    this.travel.reset()
    this.visit.restoreWalk(bookmark.walk)
    this.move({ ...bookmark.view }, 0)
  }
  private framing() {
    return this.landing && !this.manual
      ? arrivalShot(this.landing, this.visit.plan, this.aspect)
      : preset(this.area, this.aspect, this.available, this.visit.plan)
  }
  resize(w: number, h: number) {
    const aspect = w / h
    this.width = w
    this.height = h
    // The one-line composer and its bottom inset stay fixed while editing.
    const dock = h <= 420 ? 48 : 58
    const inset = clamp(dock / h, 0.054, 0.245)
    this.center = 0.5 - inset * 0.5
    this.available = 0.936 - inset
    if (this.tracking) {
      this.aspect = aspect
      this.move({ ...this.end }, 0)
    } else if (this.panel) {
      this.aspect = aspect
      this.move(this.fitRoom(), 0)
    } else if (!this.manual || Math.abs(aspect - this.aspect) > 0.36) {
      this.aspect = aspect
      if (this.manual) this.landing = undefined
      const dest = this.framing()
      this.manual = false
      this.move(dest, 0)
    } else {
      this.aspect = aspect
      this.move({ ...this.end }, 0)
    }
  }

  private move(p: Pose, ms: number) {
    p.x = clamp(p.x, -halfX + 0.23, halfX - 0.23)
    p.z = clamp(p.z, -halfZ + 0.23, workEnd - 0.23)
    p.pitch = clamp(p.pitch, 0.282, 1.305)
    p.height = clamp(
      p.height,
      Math.max(2.31, 2.19 / this.aspect),
      Math.max(
        1.15 * buildingFrame(this.visit.plan, p.yaw, p.pitch, this.aspect, this.available).height,
        preset('all', this.aspect, this.available, this.visit.plan).height,
      ),
    )
    this.end = p
    this.start = { ...this.view }
    this.began = performance.now()
    this.duration = this.reduce.matches ? 0 : ms
    if (!this.duration) this.view = { ...p }
    this.draw()
  }

  go(area: Area, snap = false) {
    this.tracking = undefined
    this.landing = undefined
    this.visit.leave()
    const dest = this.panel ? this.fitRoom() : preset(area, this.aspect, this.available, this.visit.plan)
    dest.yaw = nearestAngle(this.view.yaw, dest.yaw)
    this.area = area
    this.manual = false
    this.move(dest, snap ? 0 : 655)
  }

  update(now: number, arrival?: VenueArrival, owner?: Owner) {
    // Keep a seated visit intact for Escape. The last rendered eye flies up
    // into the moving map crop before the roof closes over the room.
    this.mapFrame = !!arrival && (!!arrival.returning || arrival.progress === 0)
    if (this.tracking && (arrival || this.visit.active)) this.endFollow(false)
    if (this.tracking && this.tracking.owner !== owner?.id) this.endFollow()
    const view = this.destination(now, arrival, owner)
    const inside = this.visit.active && !this.mapFrame
    const cam = inside ? this.visit.camera : this.overview
    const phase = arrival?.returning ? 1 - arrival.progress : inside ? arrival?.progress : undefined
    const flight = this.travel.update(now, cam, inside ? this.visit.kind : 'overview',
      inside ? this.visit.target : undefined, focus, this.aspect, this.reduce.matches || (!!arrival && phase === undefined), phase)
    if (!flight) return view
    return { ...view, ...flight, closeUp: 0 }
  }

  private destination(now: number, arrival?: VenueArrival, owner?: Owner) {
    const station = this.mapFrame ? undefined : this.visit.update(now, this.aspect)
    if (station) return station
    const t = this.duration ? clamp((now - this.began) / this.duration, 0, 1) : 1
    if (t >= 1) {
      this.duration = 0
      this.view = { ...this.end }
    } else {
      const f = easing(t)
      for (const key of Object.keys(this.view) as (keyof Pose)[])
        this.view[key] = lerp(this.start[key], this.end[key], f)
    }
    const approaching = this.tracking && owner && this.trackOwner(now, owner)
    // The still was cropped from an orthographic camera looking at (0,3,1.8).
    // Interpolate its actual lens and crop, without touching the saved orbit.
    let pose = this.view
    let center = this.center, shift = 0
    if (arrival && arrival.rect.width) {
      const { rect, crop, progress } = arrival
      const f = easing(progress)
      const scale = crop.width / rect.width
      const initial = scale * this.height
      // A constant ratio of magnification per step gives a soft push in.
      // Interpolate the subject in screen space so it cannot rush across
      // the last few frames as the visible span shrinks.
      const height = initial * (this.view.height / initial) ** f
      const remaining = (1 - f) * height / initial
      const yaw = lerp(nearestAngle(this.view.yaw, crop.yaw), this.view.yaw, f)
      const pitch = lerp(crop.pitch, this.view.pitch, f)
      const { x, y, z } = this.view
      const right = (a: number) => x * Math.cos(a) - (z - 1.8) * Math.sin(a)
      const up = (a: number, b: number) => (y - 3) * Math.cos(b) -
        (x * Math.sin(a) + (z - 1.8) * Math.cos(a)) * Math.sin(b)
      pose = {
        framing: this.view.framing * f,
        x: x * (1 - remaining), y: lerp(y, 3, remaining), z: lerp(z, 1.8, remaining),
        yaw, pitch, height,
      }
      shift = (crop.x + (this.width / 2 - rect.left - rect.width / 2) * scale +
        right(yaw) - right(crop.yaw)) * remaining
      center = lerp((rect.top + rect.height / 2) / this.height +
        (crop.y + up(yaw, pitch) - up(crop.yaw, crop.pitch)) / initial, this.center, f)
    }
    const { x, y, z, yaw, pitch, height } = pose
    const cam = this.overview
    cam.position.set(
      x + focus * Math.sin(yaw) * Math.cos(pitch),
      y + focus * Math.sin(pitch),
      z + focus * Math.cos(yaw) * Math.cos(pitch),
    )
    cam.lookAt(x, y, z)
    const offset = pose.framing
    cam.left = shift + height * this.aspect * (-0.5 + this.insetX * offset)
    cam.right = cam.left + height * this.aspect
    cam.top = (center + this.insetY * offset) * height
    cam.bottom = cam.top - height
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    return {
      ...pose,
      aspect: this.aspect,
      moving: t < 1 || !!approaching || !!arrival,
      eye: false,
      meeting:
        (offset > 0.39 && x < -1.93) || (x < -3.99 && z < -3.443 && height < Math.max(11.5, 9.45 / this.aspect)),
      closeUp: clamp((12 - height) / 6, 0, 1),
    }
  }

  pan(dx: number, dy: number, ms = 0) {
    if (dx || dy) this.endFollow(false)
    if (this.visit.active) {
      this.visit.turn(dx * 0.0058, -dy * 0.0048)
      this.draw()
      return
    }
    const p = { ...(ms ? this.end : this.view) }
    const c = Math.cos(p.yaw),
      s = Math.sin(p.yaw),
      v = dy / Math.sin(p.pitch)
    p.x -= ((dx * c + v * s) * p.height) / this.height
    p.z -= ((v * c - dx * s) * p.height) / this.height
    this.manual = true
    this.move(p, ms)
  }

  orbit(yaw: number, pitch = 0, ms = 0) {
    if (this.visit.active) {
      this.visit.turn(ms ? yaw : -yaw, -pitch)
      this.draw()
      return
    }
    const p = { ...(ms ? this.end : this.view) }
    const follow =
      !this.tracking && this.area === 'all' && p.height >= buildingFrame(this.visit.plan, p.yaw, p.pitch, this.aspect, this.available).height * 0.985
    p.yaw += yaw
    p.pitch = clamp(p.pitch + pitch, 0.282, 1.305)
    if (follow) Object.assign(p, buildingFrame(this.visit.plan, p.yaw, p.pitch, this.aspect, this.available))
    this.manual = true
    this.move(p, ms)
  }

  zoom(factor: number, x = this.width / 2, y = this.height * this.center, ms = 123) {
    if (this.visit.anchored) return
    if (this.visit.active) {
      if (this.visit.plan !== theaterPlan && factor < 1 && this.visit.camera.fov > 78) this.back()
      else {
        this.visit.lens(factor)
        this.draw()
      }
      return
    }
    const p = { ...(this.duration > 240 ? this.view : this.end) }
    const anchor = buildingFrame(this.visit.plan, p.yaw, p.pitch, this.aspect, this.available)
    const fit = anchor.height
    const h = clamp(
      p.height / factor,
      Math.max(2.31, 2.19 / this.aspect),
      1.15 * fit,
    )
    const dx = (x - this.width * (0.5 - this.insetX * p.framing)) / this.height
    const v = (y / this.height - this.center - this.insetY * p.framing) / Math.sin(p.pitch)
    p.x += (dx * Math.cos(p.yaw) + v * Math.sin(p.yaw)) * (p.height - h)
    p.z += (v * Math.cos(p.yaw) - dx * Math.sin(p.yaw)) * (p.height - h)
    p.height = h
    // Re-centre smoothly over the last part of a zoom-out.
    if (!this.tracking && !this.panel && factor < 1 && p.height > 0.72 * fit) {
      const k = clamp((fit - p.height) / Math.max(0.001, fit - this.view.height, 0.1), 0, 1)
      p.x = lerp(anchor.x, p.x, k)
      p.z = lerp(anchor.z, p.z, k)
      p.y = lerp(anchor.y, p.y, k)
      p.height = Math.min(fit, p.height)
      this.area = 'all'
    }
    this.manual = true
    this.move(p, ms)
  }
}
