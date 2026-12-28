import * as T from 'three'
import { attendant, guardPoint, hitEntrance } from './hills-entrance'
import type { Resident } from './resident'
import { district, districtLights, type Parcel } from './hills-park'
import { Avenue, streetFinishes } from './hills-kit'
import { plan } from './community'
import {
  outerLens,
  pointAt,
  townPoint,
  streetYaw,
  pitch,
  valley,
  valleyFlight,
  featherVerge,
  overviewFrame,
} from './hills-overview'
import type { MapView } from './town-camera'
import { firstCrossing, groundHeight, plotFor, workshopSite } from './hills-plan'
import { interior } from './hills-interior'
import { shell } from './hills-villas'
import { houseScale } from './home-design'
import { shelfLayout, wallShelf, shelfDistance } from './library-shelf'
import type { Surfaces } from './surfaces'

const { sin, cos, min, max } = Math
const { clamp, smoothstep, lerp } = T.MathUtils
const direction = (yaw: number, pitch: number) =>
  new T.Vector3(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
const eyeDistance = 740
const ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10)
type Shot = {
  center: T.Vector3
  span: number
  yaw: number
  pitch: number
  indoors: number
  reading: number
  gate?: number
}
type Flight = {
  start: Shot
  end: Shot
  duration: number
  first?: number
  done?: () => void
  arc?: ReturnType<typeof scenicArc>
}

// An address selected from search may be well beyond the current viewport.
// Follow a circular arc in (ground distance, lens span), parameterised by
// visible travel. This lifts the lens above intervening streets and tilts
// into the room only on the last leg. Leaving traces the same arc in reverse.
function scenicArc(a: Shot, b: Shot) {
  const distance = a.center.distanceTo(b.center) * 1.62
  const aClose = a.indoors + (a.gate ?? 0),
    bClose = b.indoors + (b.gate ?? 0)
  if (aClose === bClose || distance < 1.18 * max(a.span, b.span)) return
  const mid = (distance ** 2 + b.span ** 2 - a.span ** 2) / (2 * distance)
  const radius = Math.hypot(a.span, mid)
  const start = Math.asinh(-mid / a.span)
  const end = Math.asinh((distance - mid) / b.span)
  return {
    duration: min(765, (end - start) * 129),
    at(progress: number) {
      const angle = lerp(start, end, progress)
      const arrival = bClose > aClose ? max(0, angle / end) : min(1, 1 - angle / start)
      return { span: radius / Math.cosh(angle), pan: (mid + radius * Math.tanh(angle)) / distance, amount: arrival }
    },
  }
}

function cutaway(p: Parcel, night: boolean, s: Surfaces) {
  const inside = interior(p, s, night)
  // Slice the walls that face the viewer, even when the street camera
  // looks in from the back garden. As it turns toward the front door,
  // the walls slide back into view. Shared materials stay untouched.
  const planes = [new T.Plane(), new T.Plane(), new T.Plane()]
  const materials: T.Material[] = []
  for (const node of inside.structure.children) {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material)) continue
    const mat: T.Material = node.material.clone()
    mat.clippingPlanes = planes
    mat.clipShadows = true
    node.material = mat
    materials.push(mat)
  }
  function section(yaw: number, reading: number) {
    const angle = yaw - p.plot.yaw
    const side = sin(angle)
    const spanX = p.design.width / 2
    const spanZ = p.design.depth / 2
    inside.structure.updateWorldMatrix(true, false)
    function edge(plane: T.Plane, x: number, z: number, width: number, alignment: number) {
      const open = smoothstep(alignment, 0.15, 0.46) * (1 - reading)
      plane
        .setComponents(x, -0.84, z, width + lerp(3.82, 0.41, open))
        .normalize()
        .applyMatrix4(inside.structure.matrixWorld)
    }
    edge(planes[0]!, 1, 0, spanX, -side)
    edge(planes[1]!, -1, 0, spanX, side)
    edge(planes[2]!, 0, 1, spanZ, -cos(angle))
  }
  const finishes = streetFinishes()
  const roof = new Avenue(night, finishes)
  shell(roof.at(), p.design)
  const outside = roof.finish()
  outside.position.copy(p.center)
  outside.rotation.y = p.plot.yaw
  for (const m of [finishes.stone, finishes.light]) m.transparent = true
  const root = new T.Group()
  root.add(inside.structure, outside)
  // Give rooms their own warm daylight, without brightening the rest
  // of the district when the exterior is in evening mode.
  const glow = new T.PointLight(0xffd59c, 0, 9, 1.36)
  glow.position.copy(p.center).add(new T.Vector3(0, 4.63, 0))
  const skylight = new T.PointLight(0xffe7bf, 0, 4.46, 1.22)
  skylight.position.copy(inside.focus).add(direction(inside.shelfYaw, 0.596).multiplyScalar(1.66))
  const entrance = new T.PointLight(0xffefd4, 0, 5.17, 1.73)
  entrance.position.copy(p.center).add(direction(p.plot.yaw, 0.47).multiplyScalar(3.35))
  root.add(glow, skylight, entrance)
  return {
    root,
    inside,
    parcel: p,
    update(amount: number, reading: number, yaw: number) {
      section(yaw, reading)
      const reveal = smoothstep(amount, 0.39, 0.954)
      outside.visible = reveal < 1
      inside.structure.visible = reveal > 0.003
      finishes.stone.opacity = finishes.light.opacity = 1 - reveal
      finishes.shade.opacity = finishes.glow.opacity = 0.412 * (1 - reveal)
      glow.intensity = reveal * (night ? 19 : 5)
      entrance.intensity = reveal * (night ? 5.7 : 2.2)
      skylight.intensity = reveal * (night ? 3.65 : 0.97) + reading * 1.7
      // Light an adjacent property if applicable, but do not let a tall
      // plant or the former rooftop cast a shadow across the living room.
      outside.traverse((n) => {
        if (n instanceof T.Mesh && n.material === finishes.stone) n.castShadow = reveal < 0.08
      })
    },
    dispose() {
      for (const m of materials) m.dispose()
      inside.dispose()
      roof.dispose()
      finishes.dispose()
      root.removeFromParent()
    },
  }
}

function mapShot(homes: Parcel[], ratio: number): Shot {
  const first = homes.find((p) => p.home.mine) ?? homes[0]
  const center = new T.Vector3()
  if (first) {
    const block = homes.filter((p) => p.center.distanceTo(first.center) < 37)
    for (const p of block) center.add(p.center)
    center.multiplyScalar(1 / block.length).lerp(first.center, 0.24)
  }
  if (!first || first.home.lot <= 4) center.lerp(new T.Vector3(firstCrossing.x, 0, firstCrossing.z), first ? 0.53 : 1)
  center.y += 0.9
  return {
    center,
    span: homes.length > 2 ? max(57, 67 / ratio) : max(51, 53 / ratio),
    yaw: streetYaw,
    pitch,
    indoors: 0,
    reading: 0,
  }
}

const parkSpan = (ratio: number) => Math.min(plan.height - 2, (plan.width - 2) / ratio) / outerLens.scale
function parkShot(ratio: number): Shot {
  // Fit the twelve riverside plots with a margin for the controls.
  const { x, z } = pointAt(outerLens, -3.6, 0.5, 0)
  return {
    center: new T.Vector3(x, 0, z),
    span: min(parkSpan(ratio), max(95, 116 / ratio) / outerLens.scale),
    yaw: outerLens.yaw,
    pitch: outerLens.pitch,
    indoors: 0,
    reading: 0,
  }
}
export const portraitSpan = 22
export class HillsStage {
  private renderer: T.WebGLRenderer
  private scene = new T.Scene()
  private readingLens = new T.PerspectiveCamera()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1600)
  private park: ReturnType<typeof district>
  private lights: ReturnType<typeof districtLights>
  private guard: ReturnType<typeof attendant>
  private asking = false
  private speakingUntil = 0
  private house?: ReturnType<typeof cutaway>
  private flight?: Flight
  private frame = 0
  private lastTick = 0
  private lastShadow = new T.Vector3(1e4, 0, 0)
  private shadowSpan = 0
  private street: Shot
  private current: Shot
  private w = 1
  private h = 1
  private dpr = 1
  constructor(
    canvas: HTMLCanvasElement,
    homes: Resident[],
    private night: boolean,
    private surfaces: Surfaces,
    private reduced: MediaQueryList,
    private redraw: () => void,
    aerial = false,
    available: number[] = [],
    readonly outer = false,
  ) {
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.localClippingEnabled = true
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.setClearColor(night ? 0x142537 : 0x9eb78a, outer ? 0 : 1)
    this.park = district(homes, night, available, outer)
    this.lights = districtLights(night, 98, new T.Vector3(), outer)
    this.guard = attendant(night)
    this.scene.add(this.park.root, this.lights.root)
    if (!outer) this.scene.add(this.guard.root)
    this.w = canvas.clientWidth || 1
    this.h = canvas.clientHeight || 1
    this.current = this.street = outer ? parkShot(this.w / this.h) : mapShot(this.parcels, this.w / this.h)
    if (!aerial) this.resize(this.w, this.h, true)
  }
  get canvas() {
    return this.renderer.domElement
  }
  get lens() {
    return this.park.lens
  }
  get parcels() {
    return this.park.parcels
  }
  get currentParcel() {
    return this.house?.parcel
  }
  get moving() {
    return !!this.flight
  }
  get span() {
    return this.current.span
  }
  private insideShot(reading = false): Shot {
    const { inside, parcel } = this.house!
    const { design, plot, center } = parcel
    if (reading) {
      const row = shelfLayout(4, this.w, this.h).row
      return {
        center: inside.focus,
        span: (this.h * wallShelf.step * houseScale) / row,
        yaw: inside.shelfYaw,
        pitch: 0,
        indoors: 1,
        reading: 1,
      }
    }
    const span = max(
      design.level === 1 ? 10.62 : design.level === 2 ? 11.6 : 0,
      (design.width * (design.sideStudy ? 1.363 : 1.267) * this.h) / this.w,
      design.depth * (design.sideStudy ? 1.465 : 1.29),
    )
    return {
      center: center.clone().add(new T.Vector3(0, 0.768, 0)),
      span: span * houseScale,
      yaw: plot.yaw + design.living * (design.sideStudy ? 0.34 : 0.125),
      pitch: design.sideStudy ? 0.873 : 0.81,
      indoors: 1,
      reading: 0,
    }
  }
  private invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  private fly(end: Shot, duration: number, done?: () => void) {
    const arc = scenicArc(this.current, end)
    this.flight = {
      start: this.current,
      end,
      duration: this.reduced.matches ? 0 : duration + (arc?.duration ?? 0),
      done,
      arc,
    }
    this.invalidate()
  }
  private tick = (time: number) => {
    this.frame = 0
    if (!this.flight && (this.house || this.asking) && !this.reduced.matches && time - this.lastTick < 45) {
      this.invalidate()
      return
    }
    this.lastTick = time
    const f = this.flight
    let completed: Flight | undefined
    if (f) {
      f.first ??= time
      const t = f.duration ? clamp((time - f.first) / f.duration, 0, 1) : 1
      const v = ease(t)
      const a = f.start,
        b = f.end
      // In optical space, equal travel per second is a ratio, not a fixed
      // number of metres. Pan before diving and pull up before panning back.
      const arc = f.arc?.at(v)
      const span = arc?.span ?? Math.exp(lerp(Math.log(a.span), Math.log(b.span), v))
      const pan = arc?.pan ?? (Math.abs(a.span - b.span) < 0.001 ? v : (a.span - span) / (a.span - b.span))
      const amount = arc?.amount ?? v
      const turn = Math.atan2(sin(b.yaw - a.yaw), cos(b.yaw - a.yaw))
      this.current = {
        center: a.center.clone().lerp(b.center, pan),
        span,
        yaw: a.yaw + turn * amount,
        pitch: lerp(a.pitch, b.pitch, amount),
        indoors: lerp(a.indoors, b.indoors, amount),
        reading: lerp(a.reading, b.reading, amount),
        gate: lerp(a.gate ?? 0, b.gate ?? 0, amount),
      }
      if (t >= 1) {
        this.current = b
        this.flight = undefined
        completed = f
      }
    }
    const shot = this.current
    if (this.house) {
      if (f) {
        this.house.update(shot.indoors, shot.reading, shot.yaw)
        this.lights.sky.intensity = lerp(this.night ? 1.36 : 1.87, 1.96, shot.indoors)
      }
      this.house.inside.animateOwner(this.reduced.matches ? 0 : time / 1000)
    }
    if (this.asking)
      this.guard.animate(this.reduced.matches ? 0 : time / 1000, !this.reduced.matches && time < this.speakingUntil)
    this.draw()
    if (f || (!this.house && !this.asking)) this.redraw()
    completed?.done?.()
    if (this.flight || ((this.house || this.asking) && !this.reduced.matches && shot.reading < 1)) this.invalidate()
  }
  private draw() {
    const { camera, renderer, current: p } = this
    const wide = (p.span * this.w) / this.h
    // Shift continuously from the map lens to a reader's perspective.
    // The sheet of interactive covers never changes its projected width.
    const t = smoothstep(p.reading, 0.08, 0.991)
    const distance = 1 / lerp(1 / eyeDistance, 1 / (shelfDistance * houseScale), t)
    const lens = t > 0 ? this.readingLens : camera
    if (lens instanceof T.PerspectiveCamera) {
      lens.aspect = this.w / this.h
      lens.fov = (Math.atan(p.span / (2 * distance)) * 360) / Math.PI
    } else {
      lens.top = p.span / 2
      lens.bottom = -p.span / 2
      lens.right = wide / 2
      lens.left = -wide / 2
    }
    lens.position.copy(direction(p.yaw, p.pitch)).multiplyScalar(distance).add(p.center)
    lens.lookAt(p.center)
    const far = min(eyeDistance - 0.1, max(wide, p.span) * 2 + 24)
    // Once inside the study the lens is in front of its shelves. The rest
    // of the valley must never cut through the cover of a book.
    const close = smoothstep(p.reading, 0.15, 0.93)
    const nearRoom = lerp(far, max(p.span * 1.1, 9), smoothstep(p.indoors, 0.41, 1))
    const nearGate = lerp(nearRoom, 3.02, smoothstep(p.gate ?? 0, 0.32, 0.91))
    lens.near = max(0.045, distance - lerp(nearGate, 0.412, close))
    lens.far = distance + lerp(far, 2.4, close)
    lens.updateProjectionMatrix()
    this.shadows()
    renderer.render(this.scene, lens)
  }
  private shadows() {
    const {
      current: p,
      lights: { sun },
    } = this
    const span = p.indoors > 0.65 ? 24 : max(86, Math.ceil((p.span * max(1, this.w / this.h)) / 70) * 84)
    if (this.shadowSpan === span && this.lastShadow.distanceTo(p.center) < span * 0.177) return
    this.lastShadow.copy(p.center)
    this.shadowSpan = span
    sun.position.copy(p.center).addScaledVector(this.lights.lightDirection, span)
    sun.target.position.copy(p.center)
    Object.assign(sun.shadow.camera, {
      left: -span / 2,
      right: span / 2,
      top: span / 2,
      bottom: -span / 2,
      near: 0.1,
      far: span * 3,
    })
    sun.shadow.camera.updateProjectionMatrix()
    this.renderer.shadowMap.needsUpdate = true
  }
  resize(w: number, h: number, first = false) {
    if (!w || !h) return
    const dpr = min(window.devicePixelRatio || 1, 2, 2688 / max(w, h))
    if (!first && this.w === w && this.h === h && this.dpr === dpr) return
    this.dpr = dpr
    this.w = w
    this.h = h
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    if (this.asking) {
      if (this.flight) {
        this.flight.end = this.guardShot()
        this.flight.arc = scenicArc(this.flight.start, this.flight.end)
      } else this.current = this.guardShot()
    } else if (this.house) {
      if (this.flight?.end.indoors === 1) {
        this.flight.end = this.insideShot(!!this.flight.end.reading)
        this.flight.arc = scenicArc(this.flight.start, this.flight.end)
      } else if (!this.flight) this.current = this.insideShot(!!this.current.reading)
    }
    this.draw()
  }
  // Render only the neighbourhood of the house, in the unmodified map
  // projection. The resident, garden and room use their real world positions.
  // No pan or zoom is applied, and no file or conversation is requested.
  preview(p: Parcel, layer: HTMLCanvasElement) {
    if (this.house || this.asking || this.flight) return false
    const { renderer, canvas } = this
    const xy = this.project(p.center, 1.63)
    const dpr = renderer.getPixelRatio()
    const size = Math.ceil((22.8 * canvas.height) / this.span)
    const x = Math.round(xy.x * dpr - size / 2)
    const y = Math.round(xy.y * dpr - size / 2)
    const left = max(x, 0),
      top = max(y, 0)
    const w = min(canvas.width, x + size) - left
    const h = min(canvas.height, y + size) - top
    if (w <= 0 || h <= 0) return false
    if (this.outer) {
      // On the riverbank the patch has a transparent background. Fade
      // out the matching disk of the original roof as its rooms appear.
      canvas.style.setProperty('--roof-center', xy.x + 'px ' + xy.y + 'px')
      canvas.style.setProperty('--roof-radius', size / (2 * dpr) + 'px')
    }
    layer.width = layer.height = size
    layer.style.left = (100 * x) / canvas.width + '%'
    layer.style.top = (100 * y) / canvas.height + '%'
    layer.style.width = (100 * size) / canvas.width + '%'
    layer.style.height = (100 * size) / canvas.height + '%'
    const opened = cutaway(p, this.night, this.surfaces)
    this.scene.add(opened.root)
    this.park.roof(p.home.lot)
    try {
      opened.update(1, 0, this.current.yaw)
      renderer.setScissor(left / dpr, (canvas.height - top - h) / dpr, w / dpr, h / dpr)
      renderer.setScissorTest(true)
      this.shadowSpan = 0
      this.draw()
      layer.getContext('2d')!.drawImage(canvas, left, top, w, h, left - x, top - y, w, h)
      return true
    } finally {
      renderer.setScissorTest(false)
      this.park.roof()
      opened.dispose()
      this.shadowSpan = 0
      if (canvas.isConnected) this.draw()
    }
  }
  // One pass covers every driveway, including the approaches that extend
  // beyond a garden. Lift the individual roofs into separate CSS layers.
  streetSheet(image: HTMLCanvasElement, unit: number) {
    this.w = image.width
    this.h = image.height
    this.current = { ...this.street, center: new T.Vector3(), span: this.h / (unit * outerLens.scale) }
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(this.w, this.h, false)
    this.shadowSpan = 0
    this.draw()
    image.getContext('2d')!.drawImage(this.canvas, 0, 0)
  }
  portrait(p: Parcel, layer: HTMLCanvasElement) {
    const { x, z } = p.plot
    this.current = { ...this.street, center: new T.Vector3(x, 1.25, z), span: portraitSpan }
    this.w = this.h = layer.width = layer.height = 248
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(this.w, this.h, false)
    const section = cutaway(p, this.night, this.surfaces)
    this.scene.add(section.root)
    this.park.roof(p.home.lot)
    try {
      section.update(1, 0, this.current.yaw)
      this.shadowSpan = 0
      this.draw()
      layer.getContext('2d')!.drawImage(this.canvas, 0, 0)
    } finally {
      this.park.roof()
      section.dispose()
    }
  }
  // Capture before opening a roof. Neither resident names nor file information
  // are rasterized, and this transient canvas is never persisted.
  aerial(target: HTMLCanvasElement, restore: boolean) {
    if (this.house) return
    if (!restore) {
      this.flight = undefined
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
    const { w, h, current } = this
    const { center, span } = overviewFrame(this.park.lens)
    this.current = { ...this.street, center: new T.Vector3(center.x, center.y, center.z), span }
    this.w = valley.width * 26
    this.h = valley.height * 26
    target.width = this.w / 2
    target.height = this.h / 2
    this.renderer.setPixelRatio(1)
    this.renderer.setSize(this.w, this.h, false)
    const { land } = this.park
    this.park.setOverview(true)
    this.shadowSpan = 0
    try {
      this.draw()
      const context = target.getContext('2d')!
      context.imageSmoothingQuality = 'high'
      context.drawImage(this.canvas, 0, 0, target.width, target.height)
      land.visible = false
      this.renderer.setClearAlpha(0)
      this.renderer.render(this.scene, this.camera)
      featherVerge(
        target,
        this.canvas,
        this.parcels.map((p) => p.plot),
        this.park.groves,
        this.park.lens,
      )
    } finally {
      this.renderer.setClearAlpha(1)
      land.visible = true
      this.shadowSpan = 0
      if (restore) {
        this.park.setOverview(false)
        this.current = current
        this.resize(w, h, true)
      }
    }
  }
  // The overview and the full-size view use the same GPU objects. Reuse
  // them across the flight and release them when the roster is invalidated.
  arrive(w: number, h: number) {
    this.park.setOverview(false)
    this.current = this.street = this.outer ? parkShot(w / h) : mapShot(this.parcels, w / h)
    this.resize(w, h, true)
  }
  align(t: number, view: MapView) {
    const frame = valleyFlight(t, view, this.street, this.park.lens)
    if (!this.asking && !this.house && (t < 1 || (this.current !== this.street && !this.flight))) {
      this.flight = undefined
      const { x, y, z } = frame.center
      this.current = t === 1 ? this.street : { ...this.street, center: new T.Vector3(x, y, z), span: frame.span }
      if (t > 0.19) this.draw()
    }
    return frame
  }
  parkFrame(view: MapView) {
    return { ...valleyFlight(1, view, this.current, outerLens), indoors: this.current.indoors }
  }
  approachLot(lot: number) {
    const { x, z } = plotFor(lot)
    this.current = this.street = {
      ...this.street,
      center: new T.Vector3(x, 0.85, z),
      span: max(47, (49 * this.h) / this.w),
    }
    this.draw()
  }
  approach(p: Parcel) {
    const center = p.center.clone()
    center.y += 1.35
    this.current = this.street = { ...this.street, center }
  }
  overview() {
    this.street = this.outer ? parkShot(this.w / this.h) : mapShot(this.parcels, this.w / this.h)
    this.fly(this.street, 675)
  }
  pan(dx: number, dy: number, factor = 1, cx = 0, cy = 0) {
    if (this.house || this.asking) return
    this.flight = undefined
    const { center, span } = this.current
    const size = clamp(
      span * factor,
      18,
      this.outer ? parkSpan(this.w / this.h) : max(28, min(258, (437 * this.h) / this.w)),
    )
    const along = (cx * (span - size) - dx * span) / this.h
    if (this.outer) {
      const pt = townPoint(center, outerLens)
      const left = max(0, (plan.width - (size * outerLens.scale * this.w) / this.h) / 2 - 0.5)
      const top = max(0, (plan.height - size * outerLens.scale) / 2 - 0.5)
      const u = clamp(pt.x + along * outerLens.scale, -left, left)
      const v = clamp(pt.y + ((cy * (span - size) - dy * span) / this.h) * outerLens.scale, -top, top)
      const { x, z } = pointAt(outerLens, u, v, 0)
      this.current = this.street = { ...this.street, center: new T.Vector3(x, 0, z), span: size }
      this.invalidate()
      return
    }
    const down = (cy * (span - size) - dy * span) / this.h / sin(pitch)
    const x = clamp(center.x + cos(streetYaw) * along + sin(streetYaw) * down, -187, 196)
    const z = clamp(center.z - sin(streetYaw) * along + cos(streetYaw) * down, -136, 106)
    this.current = this.street = { ...this.street, center: new T.Vector3(x, groundHeight(x, z) + 0.98, z), span: size }
    this.invalidate()
  }
  private guardShot(): Shot {
    const ratio = this.w / this.h
    const span = max(3.85, 2.68 / ratio)
    const yaw = streetYaw + 0.089
    return {
      center: guardPoint.clone().add(new T.Vector3(0, 1.24, 0)),
      span,
      yaw,
      pitch: 0.158,
      indoors: 0,
      reading: 0,
      gate: 1,
    }
  }
  gatePoint() {
    return this.project(guardPoint, 3.68)
  }
  ask(on: boolean, done: () => void) {
    this.asking = on
    if (on) this.guard.root.add(this.guard.key)
    else this.guard.key.removeFromParent()
    this.fly(on ? this.guardShot() : this.street, 870, done)
  }
  speak() {
    this.speakingUntil = performance.now() + 1240
  }
  // Centre the chosen parcel in the clear space above the confirmation sheet.
  // Keep the browsing camera intact so cancelling always restores its framing.
  frameLot(lot?: number) {
    if (!lot) return this.fly(this.street, 490)
    const { x, z } = plotFor(lot)
    const span = max(34, (25 * this.h) / this.w)
    const down = (min(0.22, 98 / this.h) * span) / sin(this.street.pitch)
    const center = new T.Vector3(
      x + sin(this.street.yaw) * down,
      this.outer ? 0 : groundHeight(x, z),
      z + cos(this.street.yaw) * down,
    )
    this.fly({ ...this.street, center, span }, 610)
  }
  holdLot() {
    // Preserve the exact shot across the directory rebuild. A long flight
    // from the address picker can still be in progress at confirmation.
    this.flight = undefined
    this.street = this.current
  }
  guide(p: Parcel, done: () => void) {
    this.asking = false
    this.guard.key.removeFromParent()
    this.street = {
      center: p.center.clone().add(new T.Vector3(0, 1.23, 0)),
      span: max(22, (23 * this.h) / this.w),
      yaw: this.outer ? outerLens.yaw : streetYaw,
      pitch: this.outer ? outerLens.pitch : pitch,
      indoors: 0,
      reading: 0,
    }
    this.fly(this.street, 995, done)
  }
  /**
   * Intersect against the oriented volume of a villa and its garden, in
   * front-to-back order. Glows, water and shadows never consume a click.
   */
  workshopPoint() {
    return this.project(new T.Vector3(workshopSite.x, 5, workshopSite.z))
  }
  pick(x: number, y: number) {
    if (this.house || this.asking) return
    const pointer = new T.Raycaster()
    pointer.setFromCamera(new T.Vector2((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), this.camera)
    const normal = new T.Vector3(0, 1, 0)
    const hit = new T.Vector3()
    let nearest = Infinity,
      parcel: Parcel | undefined
    for (const p of this.parcels) {
      const local = pointer.ray.clone()
      local.origin.sub(p.center).applyAxisAngle(normal, -p.plot.yaw)
      local.direction.applyAxisAngle(normal, -p.plot.yaw)
      const w = (p.design.width * houseScale) / 2 + 0.3
      const z = (p.design.depth * houseScale) / 2 + 0.28
      for (const [width, h, back, front] of [
        [w, p.design.height, -z, z + 0.21],
        [6, 0.97, -4.76, 7.2],
      ] as const) {
        const box = new T.Box3(new T.Vector3(-width, -0.234, back), new T.Vector3(width, h, front))
        if (local.intersectBox(box, hit)) {
          const d = hit.distanceToSquared(local.origin)
          if (d < nearest) {
            nearest = d
            parcel = p
          }
        }
      }
    }
    if (this.outer) return parcel
    if (hitEntrance(pointer.ray) < nearest) return 'guard' as const
    const site = pointer.ray
    site.origin.sub(new T.Vector3(workshopSite.x, 0, workshopSite.z)).applyAxisAngle(normal, -workshopSite.yaw)
    site.direction.applyAxisAngle(normal, -workshopSite.yaw)
    const stall = new T.Box3(new T.Vector3(-4.715, 0, -3.827), new T.Vector3(4.715, 4.78, 2.196))
    const yard = new T.Box3(new T.Vector3(-5.47, 0, -1.149), new T.Vector3(5.47, 1.221, 4.644))
    if ((site.intersectBox(stall, hit) || site.intersectBox(yard, hit)) && hit.distanceToSquared(site.origin) < nearest)
      return 'market' as const
    return parcel
  }
  project(point: T.Vector3, height = 0) {
    const p = point.clone()
    p.y += height
    p.project(this.camera)
    return { x: ((1 + p.x) * this.w) / 2, y: ((1 - p.y) * this.h) / 2 }
  }
  study() {
    if (!this.house) return
    const { x, y } = this.project(this.house.inside.focus)
    const side = this.house.parcel.design.sideStudy
    return {
      x,
      y,
      w: (this.h / this.span) * houseScale * (side ? 2.45 : 3.86),
      h: (this.h / this.span) * houseScale * (side ? 3.55 : 2.5),
    }
  }
  private clearRoom() {
    if (!this.house) return
    this.house.dispose()
    this.house = undefined
    this.park.roof()
    this.shadowSpan = 0
  }
  enter(p: Parcel, done: () => void, revealed = 0) {
    this.street = { ...this.current, indoors: 0, reading: 0 }
    this.house = cutaway(p, this.night, this.surfaces)
    this.park.roof(p.home.lot)
    this.scene.add(this.house.root)
    if (revealed > 0) {
      // Inverse smoothstep. Pick up the dissolve exactly where the click
      // interrupted it, including when a pointer is moving away.
      const t = 0.5 - Math.sin(Math.asin(1 - 2 * revealed) / 3)
      this.current = { ...this.current, indoors: 0.39 + (0.954 - 0.39) * t }
    }
    this.fly(this.insideShot(), 1090, done)
  }
  read(on: boolean, done: () => void) {
    if (this.house) this.fly(this.insideShot(on), 793, done)
  }
  exit(done: () => void) {
    this.fly(this.street, 885, () => {
      this.clearRoom()
      this.draw()
      done()
    })
  }
  restore(from: HillsStage, reading: boolean) {
    if (this.outer === from.outer) this.street = this.current = from.street
    const same = this.parcels.find((p) => p.home.id === from.currentParcel?.home.id)
    if (from.asking && !this.outer) {
      this.asking = true
      this.guard.root.add(this.guard.key)
      this.current = this.guardShot()
      this.invalidate()
    } else if (same) {
      this.house = cutaway(same, this.night, this.surfaces)
      this.park.roof(same.home.lot)
      this.scene.add(this.house.root)
      this.current = this.insideShot(reading)
      this.house.update(1, this.current.reading, this.current.yaw)
      this.lights.sky.intensity = 1.96
      this.house.inside.animateOwner(0)
      if (!this.current.reading && !this.reduced.matches) this.invalidate()
    }
    this.draw()
  }
  dispose() {
    cancelAnimationFrame(this.frame)
    this.flight = undefined
    this.clearRoom()
    this.guard.dispose()
    this.park.dispose()
    this.lights.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
