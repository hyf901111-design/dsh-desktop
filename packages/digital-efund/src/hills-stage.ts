import * as T from 'three'
import { approachMs, approachProgress } from './computer-flight'
import { scenePixelRatio } from './desktop'
import type { Resident, TownAvatar } from './resident'
import { district, districtLights, terrace, type Parcel } from './hills-park'
import { Avenue, paintAtlas, streetFinishes } from './hills-kit'
import { areaFraming, streetYaw, pitch, valley, valleyFlight, overviewFrame } from './hills-overview'
import type { MapView } from './town-camera'
import { marketHall } from './hills-hall'
import { hallDepth, hallWidth, marketLayer } from './hills-workshop'
import { residentialAreas, firstCrossing, plotFor, workshopSite } from './hills-plan'
import { buildSeconds, construction, constructionPhase } from './hills-construction'
import { monitors, screenPose } from './kit'
import { projectMonitor, type MonitorOutline } from './monitor-outline'
import { loftScale } from './studio-stairs'
import { paintRoofs, type RoofTile } from './hills-roofs'
import { interior } from './hills-interior'
import { homeEntrances } from './home-entrances'
import { shell, garden } from './hills-villas'
import { houseScale, houseZ, type HomeDesign } from './home-design'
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
  computer?: number
  desk?: number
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
  const aClose = a.indoors,
    bClose = b.indoors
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

function cutaway(p: Parcel, night: boolean, s: Surfaces, viewer?: TownAvatar) {
  const inside = interior(p, s, night, viewer)
  // Slice the walls that face the viewer, even when the street camera
  // looks in from the back garden. As it turns toward the front door,
  // the walls slide back into view. Shared materials stay untouched.
  const planes = [new T.Plane(), new T.Plane(), new T.Plane()]
  const materials: T.Material[] = []
  for (const node of inside.structure.children) {
    if (!(node instanceof T.Mesh) || node instanceof T.SkinnedMesh || Array.isArray(node.material)) continue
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
  const root = new T.Group()
  root.add(inside.structure)
  // A direct return or a map preview shows only the interior. The extra
  // transparent shell is needed only while entering or leaving the room.
  function makeShell() {
    const finishes = streetFinishes()
    const roof = new Avenue(night, finishes)
    shell(roof.at(), p.design)
    const outside = roof.finish()
    outside.position.copy(p.center)
    outside.rotation.y = p.plot.yaw
    for (const m of [finishes.stone, finishes.light]) m.transparent = true
    root.add(outside)
    return { finishes, roof, outside }
  }
  let exterior: ReturnType<typeof makeShell> | undefined
  // Give rooms their own warm daylight, without brightening the rest
  // of the district when the exterior is in evening mode.
  const glow = new T.PointLight(0xffd59c, 0, 9, 1.36)
  glow.position.copy(p.center).add(new T.Vector3(0, 4.63, 0))
  const skylight = new T.PointLight(0xffe7bf, 0, 4.46, 1.22)
  skylight.position.copy(inside.focus).add(direction(inside.shelfYaw, 0.596).multiplyScalar(1.66))
  const entrance = new T.PointLight(0xffefd4, 0, 5.17, 1.73)
  entrance.position.copy(p.center).add(direction(p.plot.yaw, 0.47).multiplyScalar(3.35))
  const loft = new T.PointLight(0xffe4be, 0, 3.3, 1.52)
  loft.position.copy(inside.structure.localToWorld(new T.Vector3(0, 5.53, -inside.design.depth / 2)))
  root.add(glow, skylight, entrance, loft)
  return {
    root,
    inside,
    parcel: p,
    update(amount: number, reading: number, yaw: number) {
      section(yaw, reading)
      const reveal = smoothstep(amount, 0.39, 0.954)
      inside.structure.visible = reveal > 0.003
      loft.intensity = reveal * (night ? 1.51 : 0.65)
      glow.intensity = reveal * (night ? 19 : 5)
      entrance.intensity = reveal * (night ? 5.7 : 2.2)
      skylight.intensity = reveal * (night ? 3.65 : 0.97) + reading * 1.7
      // Light an adjacent property if applicable, but do not let a tall
      // plant or the former rooftop cast a shadow across the living room.
      if (reveal < 1) exterior ??= makeShell()
      if (exterior) {
        const { outside, finishes } = exterior
        outside.visible = reveal < 1
        finishes.stone.opacity = finishes.light.opacity = 1 - reveal
        finishes.shade.opacity = finishes.glow.opacity = 0.412 * (1 - reveal)
        outside.traverse((n) => {
          if (n instanceof T.Mesh && n.material === finishes.stone) n.castShadow = reveal < 0.08
        })
      }
    },
    dispose() {
      for (const m of materials) m.dispose()
      inside.dispose()
      exterior?.roof.dispose()
      exterior?.finishes.dispose()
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

function areaShot(page: number, w: number, h: number): Shot {
  const { center, span } = areaFraming(residentialAreas[-page - 1]!.plots, w, h)
  return {
    center: new T.Vector3(center.x, center.y, center.z),
    span,
    yaw: streetYaw,
    pitch,
    indoors: 0,
    reading: 0,
  }
}
export class HillsStage {
  private renderer: T.WebGLRenderer
  private scene = new T.Scene()
  private readingLens = new T.PerspectiveCamera()
  private camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1600)
  private park: ReturnType<typeof district>
  private lights: ReturnType<typeof districtLights>
  private house?: ReturnType<typeof cutaway>
  private focused = false
  private flight?: Flight
  private blueprint?: Avenue
  private site?: {
    work: ReturnType<typeof construction>
    first?: number
    lastShadow: number
    message: (label: string) => void
    done: () => void
  }
  private frame = 0
  private lastTick = 0
  private lastShadow = new T.Vector3(1e4, 0, 0)
  private shadowSpan = 0
  private street: Shot
  private current: Shot
  private w = 1
  private h = 1
  private dpr = 0
  constructor(
    canvas: HTMLCanvasElement,
    homes: Resident[],
    private night: boolean,
    private surfaces: Surfaces,
    private reduced: MediaQueryList,
    private redraw: (rendered: HTMLCanvasElement) => void,
    readonly page = 0,
    roomLot?: number,
  ) {
    this.renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' })
    this.renderer.localClippingEnabled = true
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.setClearColor(night ? 0x142537 : 0x9eb78a, 1)
    this.park = district(homes, night, page, roomLot)
    this.lights = districtLights(night, 98, new T.Vector3())
    this.scene.add(this.park.root, this.lights.root)
    this.w = canvas.clientWidth || 1
    this.h = canvas.clientHeight || 1
    this.current = this.street = page < 0 ? areaShot(page, this.w, this.h) : mapShot(this.parcels, this.w / this.h)
  }
  get canvas() {
    return this.renderer.domElement
  }
  get width() {
    return this.w
  }
  get height() {
    return this.h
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
    return !!this.flight || !!this.site
  }
  get span() {
    return this.current.span
  }
  get studio() {
    return this.house?.inside.studio
  }
  private get computerLayer() {
    return this.studio?.open ? this.studio.room.layer : this.house?.inside.structure
  }
  private monitor?: number
  computers() {
    const layer = this.computerLayer
    if (!layer) return []
    return monitors(layer).map(({ matrix }) => screenPose(new T.Matrix4().multiplyMatrices(layer.matrixWorld, matrix)))
  }
  private computerProjection(layer: T.Object3D) {
    return new T.Matrix4()
      .multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse)
      .multiply(layer.matrixWorld)
  }
  computerOutlines() {
    const layer = this.computerLayer
    if (!layer) return []
    const projection = this.computerProjection(layer)
    return monitors(layer).map(screen => projectMonitor(screen, projection, this.w, this.h))
  }
  computer(index: number | undefined, done: (outline?: MonitorOutline) => void, restore = false) {
    if (!this.house) return
    this.monitor = index
    this.fly(this.insideShot(), restore ? 0 : approachMs, () => {
      // A resident refresh can rebuild the room during the flight. Sample
      // the layer that was just rendered, including on a restored landing.
      const layer = this.computerLayer
      if (index === undefined || !layer) return done()
      const screen = monitors(layer)[index]
      done(screen && projectMonitor(screen, this.computerProjection(layer), 1, 1))
    })
  }
  private insideShot(reading = false): Shot {
    const { inside, parcel } = this.house!
    const { plot, center } = parcel
    const { design } = inside
    if (this.monitor !== undefined) {
      const screen = this.computers()[this.monitor]
      if (screen) return {
        center: screen.center, yaw: screen.yaw, pitch: screen.pitch,
        span: screen.span(this.w / this.h), indoors: 1, reading: 0, computer: 1,
      }
    }
    const studio = inside.studio
    if (studio.open) {
      const { room } = studio
      const desk = room.plan.positions[studio.index]
      const { width, depth } = room.plan
      const ratio = this.w / this.h
      const span = desk ? max(1.99, 2.82 / ratio) : max(depth * 0.68 + 2.22, (width + 0.87) / ratio)
      return {
        center: desk ? room.world(desk.x + 0.03 * desk.side, 1.195, desk.z) : room.world(0, 1.193, -0.025),
        span: span * loftScale * houseScale,
        yaw: plot.yaw + (desk ? 0.222 * desk.side : 0.034),
        pitch: desk ? 0.308 : depth > 5 ? 0.657 : 0.53,
        indoors: 1, reading: 0, desk: desk ? 1 : 0,
      }
    }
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
    if (this.focused && inside.self) {
      return {
        center: inside.self.center(),
        span: max(4.65, 3.85 * this.h / this.w) * houseScale,
        yaw: plot.yaw + design.living * 0.38,
        pitch: 0.5,
        indoors: 1,
        reading: 0,
      }
    }
    const span = max(
      design.depth * 0.751 + 8.38,
      (max(design.width + 3.8, design.width * (design.sideStudy ? 1.363 : 1.267)) * this.h) / this.w,
      design.depth * (design.sideStudy ? 1.465 : 1.29),
    )
    return {
      center: center.clone().add(direction(plot.yaw, -0.81).multiplyScalar(-1.37)).add(new T.Vector3(0, 0.511, 0)),
      span: span * houseScale,
      yaw: plot.yaw + design.living * (parcel.home.interior && inside.peer && inside.self ? 0.495 : design.sideStudy ? 0.34 : 0.125),
      pitch: design.sideStudy ? 0.873 : 0.81,
      indoors: 1,
      reading: 0,
    }
  }
  private invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  private fly(end: Shot, duration: number, done?: () => void) {
    const arc = duration ? scenicArc(this.current, end) : undefined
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
    if (!this.flight && this.house && !this.reduced.matches && time - this.lastTick < 45) {
      this.invalidate()
      return
    }
    this.lastTick = time
    const f = this.flight
    let completed: Flight | undefined
    if (f) {
      f.first ??= time
      const t = f.duration ? clamp((time - f.first) / f.duration, 0, 1) : 1
      const v = f.end.computer ? approachProgress(t) : ease(t)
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
        desk: lerp(a.desk ?? 0, b.desk ?? 0, amount),
        computer: lerp(a.computer ?? 0, b.computer ?? 0, amount),
      }
      if (t >= 1) {
        this.current = b
        this.flight = undefined
        completed = f
      }
    }
    if (this.site) {
      const s = this.site
      s.first ??= time
      const elapsed = (time - s.first) / 1000
      if (elapsed >= buildSeconds || this.reduced.matches) {
        this.completeBuild()
        return
      }
      s.work.update(elapsed)
      const label = constructionPhase(elapsed)
      if (this.canvas.dataset.construction !== label) {
        this.canvas.dataset.construction = label
        s.message(label)
      }
      // Re-bake moving shadows at a lower rate than camera movement.
      if (time - s.lastShadow >= 55) {
        this.renderer.shadowMap.needsUpdate = true
        s.lastShadow = time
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
    this.draw()
    if (!this.site && (f || !this.house)) this.redraw(this.canvas)
    completed?.done?.()
    if (this.flight || this.site || (this.house && !this.reduced.matches && shot.reading < 1 && !shot.computer)) this.invalidate()
  }
  private projectCamera() {
    const { camera, current: p } = this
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
    // Isolate the laptop as the camera swings around its lid. A chair,
    // wall or visitor behind the desk must not obscure the screen.
    // Clip the nearer row when looking across it to a rear workstation.
    const nearDesk = lerp(nearRoom, 1.19 * loftScale * houseScale, smoothstep(p.desk ?? 0, .25, .95))
    const clearance = lerp(nearDesk, 0.12 * houseScale, smoothstep(p.computer ?? 0, .18, .85))
    lens.near = max(0.045, distance - lerp(clearance, 0.412, close))
    lens.far = distance + lerp(far, 2.4, close)
    lens.updateProjectionMatrix()
    return lens
  }
  private draw() {
    const lens = this.projectCamera()
    this.park.ensureTerrain?.(lens)
    this.shadows()
    this.renderer.render(this.scene, lens)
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
    const dpr = min(scenePixelRatio(), 2, 2688 / max(w, h))
    if (!first && this.w === w && this.h === h && this.dpr === dpr) return
    if (!first && this.page < 0 && !this.house && !this.flight && this.current === this.street) {
      const previous = areaShot(this.page, this.w, this.h)
      if (previous.span === this.street.span && previous.center.equals(this.street.center))
        this.current = this.street = areaShot(this.page, w, h)
    }
    this.dpr = dpr
    this.w = w
    this.h = h
    // Setting the ratio separately first reallocates the old aerial buffer
    // at the new density, just before we replace it with the smaller room.
    this.renderer.setDrawingBufferSize(w, h, dpr)
    if (this.house) {
      if (this.flight?.end.indoors === 1) {
        this.flight.end = this.insideShot(!!this.flight.end.reading)
        this.flight.arc = scenicArc(this.flight.start, this.flight.end)
      } else if (!this.flight) this.current = this.insideShot(!!this.current.reading)
    }
    this.draw()
  }
  // The 2D atlas now owns the pixels. Preserve the lens for hit testing
  // and the scene for the next flight, but not its MSAA or shadow targets.
  private parkBuffers() {
    this.renderer.setDrawingBufferSize(1, 1, 1)
    const { shadow } = this.lights.sun
    shadow.map?.dispose()
    shadow.map = null
    this.shadowSpan = 0
  }
  // Borrow this view's renderer even when only the outlying addresses
  // changed. Never keep a second street or a WebGL context per house.
  drawRoofs(tiles: RoofTile[], reveal = false) {
    const opened = reveal ? cutaway(tiles[0]!.parcel, this.night, this.surfaces) : undefined
    const { renderer } = this
    try {
      renderer.setClearAlpha(0)
      opened?.update(1, 0, streetYaw)
      paintRoofs(renderer, tiles, this.night, opened?.root)
    } finally {
      opened?.dispose()
      renderer.setClearAlpha(1)
      if (this.canvas.isConnected) this.resize(this.w, this.h, true)
      else this.parkBuffers()
    }
  }
  // Render only the neighbourhood of the house, in the unmodified map
  // projection. The resident, garden and room use their real world positions.
  // No pan or zoom is applied, and no file or conversation is requested.
  preview(p: Parcel | 'market', layer: HTMLCanvasElement, overview?: HTMLCanvasElement) {
    if (this.house || this.moving) return false
    const { renderer, canvas } = this
    const xy = p === 'market' ? this.workshopPoint(2.36) : this.project(p.center, 1.63)
    const dpr = renderer.getPixelRatio()
    // On the town map a pixel is a 2×2 block in the WebGL buffer. Align
    // the cut to that grid, otherwise fixed objects shift by half a pixel.
    const sample = overview ? 2 : 1
    const width = overview ? this.w : canvas.width
    const height = overview ? this.h : canvas.height
    const size = sample * Math.ceil(((p === 'market' ? 32 : 22.8) * height) / (sample * this.span))
    const x = sample * Math.round((xy.x * dpr - size / 2) / sample)
    const y = sample * Math.round((xy.y * dpr - size / 2) / sample)
    const left = max(x, 0),
      top = max(y, 0)
    const w = min(width, x + size) - left
    const h = min(height, y + size) - top
    if (w <= 0 || h <= 0) return false
    if (overview) {
      layer.width = overview.width
      layer.height = overview.height
      layer.style.inset = '0'
    } else {
      layer.width = layer.height = size
      layer.style.left = (100 * x) / canvas.width + '%'
      layer.style.top = (100 * y) / canvas.height + '%'
      layer.style.width = (100 * size) / canvas.width + '%'
      layer.style.height = (100 * size) / canvas.height + '%'
    }
    const opened = p === 'market' ? marketHall(this.surfaces, this.night, false) : cutaway(p, this.night, this.surfaces)
    if (p === 'market') {
      opened.root.position.set(workshopSite.x, 0.255, workshopSite.z)
      opened.root.rotation.y = workshopSite.yaw
    }
    this.scene.add(opened.root)
    this.park.roof(p === 'market' ? marketLayer : p.home.lot)
    try {
      if (overview) {
        // Keep the full map projection, translated into a patch-sized
        // buffer. The GL viewport origin is at the bottom left.
        renderer.setClearAlpha(0)
        renderer.setDrawingBufferSize(w, h, 1)
        renderer.setViewport(-left, top + h - height, width, height)
      } else {
        renderer.setScissor(left / dpr, (height - top - h) / dpr, w / dpr, h / dpr)
        renderer.setScissorTest(true)
      }
      if ('update' in opened) opened.update(1, 0, this.current.yaw)
      this.shadowSpan = 0
      this.draw()
      const ctx = layer.getContext('2d')!
      if (overview) {
        // Replace this rectangle, including transparent texels where the
        // old roof used to be. The tree and lamp atlas underneath stays put.
        ctx.drawImage(overview, 0, 0)
        ctx.clearRect(left / 2, top / 2, w / 2, h / 2)
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(canvas, left / 2, top / 2, w / 2, h / 2)
      } else ctx.drawImage(canvas, left, top, w, h, left - x, top - y, w, h)
      return true
    } finally {
      if (overview) {
        renderer.setClearAlpha(1)
        this.parkBuffers()
      } else renderer.setScissorTest(false)
      this.park.roof()
      opened.dispose()
      this.shadowSpan = 0
      if (!overview && canvas.isConnected) this.draw()
    }
  }
  aerial(target: HTMLCanvasElement, restore: boolean, reuse = false, roofs?: (renderer: T.WebGLRenderer) => void) {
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
    this.park.setOverview(true)
    if (reuse && !restore && target.width === this.w / 2 && target.height === this.h / 2) {
      // Return to the same verified atlas. Only the picking camera changed.
      this.projectCamera().updateMatrixWorld()
      this.parkBuffers()
      return
    }
    target.width = this.w / 2
    target.height = this.h / 2
    this.shadowSpan = 0
    try {
      this.renderer.setClearAlpha(0)
      paintAtlas(this.renderer, target, 2, () => this.draw())
      roofs?.(this.renderer)
    } finally {
      this.renderer.setClearAlpha(1)
      this.shadowSpan = 0
      if (restore) {
        this.park.setOverview(false)
        this.current = current
        this.resize(w, h, true)
      } else this.parkBuffers()
    }
  }
  // The overview and the full-size view use the same GPU objects. Reuse
  // them across the flight and release them when the roster is invalidated.
  arrive(w: number, h: number) {
    this.park.setOverview(false)
    this.current = this.street = this.page < 0 ? areaShot(this.page, w, h) : mapShot(this.parcels, w / h)
    this.resize(w, h, true)
  }
  align(t: number, view: MapView) {
    const frame = valleyFlight(t, view, this.street, this.park.lens)
    if (!this.house && !this.site && (t < 1 || (this.current !== this.street && !this.flight))) {
      this.flight = undefined
      const { x, y, z } = frame.center
      this.current = t === 1 ? this.street : { ...this.street, center: new T.Vector3(x, y, z), span: frame.span }
      if (t > 0.19) this.draw()
    }
    return frame
  }
  approach(p: Parcel, ratio?: number) {
    const center = p.center.clone()
    center.y += 1.35
    const span = ratio ? mapShot([p], ratio).span : this.street.span
    this.current = this.street = { ...this.street, center, span }
  }
  overview() {
    this.street = this.page < 0 ? areaShot(this.page, this.w, this.h) : mapShot(this.parcels, this.w / this.h)
    this.fly(this.street, 675)
  }
  pan(dx: number, dy: number, factor = 1, cx = 0, cy = 0) {
    if (this.house) return
    this.flight = undefined
    const { center, span } = this.current
    const size = clamp(
      span * factor,
      18,
      this.page < 0 ? max(144, (181 * this.h) / this.w) : max(28, min(258, (437 * this.h) / this.w)),
    )
    const along = (cx * (span - size) - dx * span) / this.h
    const down = (cy * (span - size) - dy * span) / this.h / sin(pitch)
    const x = clamp(
      center.x + cos(streetYaw) * along + sin(streetYaw) * down,
      this.page < 0 ? -124 : -187,
      this.page < 0 ? 124 : 196,
    )
    const z = clamp(
      center.z - sin(streetYaw) * along + cos(streetYaw) * down,
      this.page < 0 ? -124 : -136,
      this.page < 0 ? 124 : 106,
    )
    this.current = this.street = {
      ...this.street,
      center: new T.Vector3(x, this.park.level(x, z) + 0.98, z),
      span: size,
    }
    this.invalidate()
  }
  // Centre the chosen parcel in the clear space above the confirmation sheet.
  // Keep the browsing camera intact so cancelling always restores its framing.
  // Temporary fit check at the surveyed address. Never add the model to
  // the resident list or hit tests until the server has accepted the claim.
  fitLot(lot?: number, d?: HomeDesign) {
    if (this.blueprint) {
      this.blueprint.dispose()
      this.blueprint = undefined
    }
    if (lot && d) {
      const plot = plotFor(lot)
      this.blueprint = new Avenue(this.night, this.park.finishes)
      const site = this.blueprint.at(plot.x, terrace(plot), plot.z, plot.yaw)
      garden(site, d)
      shell(site.at(0, 0.14, houseZ), d)
      this.scene.add(this.blueprint.finish())
    }
    this.shadowSpan = 0
    this.invalidate()
  }
  // Fade the try-on model while the server checks the claim. Its materials
  // are normally shared by the neighbourhood, including adjacent houses.
  async withdrawSample() {
    const sample = this.blueprint
    if (!sample || this.reduced.matches) return
    const overlays = new Map<T.Material, T.Material>()
    for (const node of sample.root.children) {
      if (!(node instanceof T.Mesh)) continue
      const source: T.Material = node.material
      if (!overlays.has(source)) {
        const mat = source.clone()
        mat.transparent = true
        overlays.set(source, mat)
      }
      node.material = overlays.get(source)
      node.castShadow = false
    }
    this.shadowSpan = 0
    try {
      const start = performance.now()
      while (sample === this.blueprint && this.canvas.isConnected && !document.hidden) {
        const t = smoothstep(performance.now() - start, 0, 265)
        for (const [source, mat] of overlays) mat.opacity = source.opacity * (1 - t)
        this.draw()
        if (t >= 1) break
        await new Promise(requestAnimationFrame)
      }
    } finally {
      if (sample === this.blueprint) this.fitLot()
      for (const mat of overlays.values()) mat.dispose()
    }
  }
  frameLot(lot?: number, reserved = 0) {
    if (!lot) return this.fly(this.street, 490)
    const { x, z } = plotFor(lot)
    const visible = max(this.h * 0.34, this.h - reserved)
    const span = max((22 * this.h) / visible, (25 * this.h) / this.w)
    const down = ((this.h - visible) * 0.5 * span) / this.h / sin(this.street.pitch)
    const center = new T.Vector3(
      x + sin(this.street.yaw) * down,
      this.park.level(x, z),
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
  get constructing() {
    return !!this.site
  }
  // The directory and town atlas already have the final model. Swap just
  // the confirmed plot for its live assembly before the next screen paint.
  guide(p: Parcel, done: () => void, message?: (label: string) => void) {
    if (message && !this.reduced.matches) {
      const work = construction(p, this.night, this.park.finishes)
      this.park.roof(p.home.lot)
      this.park.hideYard(p.home.lot)
      this.scene.add(work.root)
      work.update(0)
      this.site = { work, lastShadow: 0, message, done }
      this.canvas.dataset.construction = constructionPhase(0)
      message(constructionPhase(0))
      this.shadowSpan = 0
      this.draw()
    }
    this.street = {
      center: p.center.clone().add(new T.Vector3(0, this.site ? 0.61 : 1.23, 0)),
      span: this.site ? max(14.3, (18 * this.h) / this.w) : max(22, (23 * this.h) / this.w),
      yaw: streetYaw,
      pitch,
      indoors: 0,
      reading: 0,
    }
    this.fly(this.street, this.site ? 1180 : 995, this.site ? undefined : done)
  }
  private removeSite() {
    this.site?.work.dispose()
    this.site = undefined
    delete this.canvas.dataset.construction
  }
  completeBuild() {
    if (!this.site) return
    const { done } = this.site
    this.removeSite()
    this.park.roof()
    this.park.hideYard()
    this.flight = undefined
    this.current = this.street
    this.shadowSpan = 0
    this.draw()
    this.redraw(this.canvas)
    done()
  }
  /**
   * Intersect against the oriented volume of a villa and its garden, in
   * front-to-back order. Glows, water and shadows never consume a click.
   */
  workshopPoint(height = 6.47) {
    return this.project(new T.Vector3(workshopSite.x, height, workshopSite.z))
  }
  pick(x: number, y: number) {
    if (this.house) return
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
    if (this.page < 0) return parcel
    const site = pointer.ray
    site.origin.sub(new T.Vector3(workshopSite.x, 0, workshopSite.z)).applyAxisAngle(normal, -workshopSite.yaw)
    site.direction.applyAxisAngle(normal, -workshopSite.yaw)
    const w = hallWidth / 2 + 0.27,
      d = hallDepth / 2 + 0.4
    const stall = new T.Box3(new T.Vector3(-w, 0, -d), new T.Vector3(w, 4.6, d))
    const lantern = new T.Box3(new T.Vector3(-3.26, 4.6, -d), new T.Vector3(3.26, 6.68, d))
    for (const box of [lantern, stall])
      if (site.intersectBox(box, hit) && hit.distanceToSquared(site.origin) < nearest) return 'market' as const
    return parcel
  }
  project(point: T.Vector3, height = 0) {
    const p = point.clone()
    p.y += height
    p.project(this.camera)
    return { x: ((1 + p.x) * this.w) / 2, y: ((1 - p.y) * this.h) / 2 }
  }
  showcase() {
    const focus = this.house?.inside.showcase
    if (focus) return { ...this.project(focus), size: (this.h / this.span) * houseScale * 1.95 }
  }
  entrances() {
    if (!this.house || this.studio?.open || this.focused || this.moving || this.current.reading) return
    return homeEntrances(this.house.inside, p => this.project(p), this.w, this.h)
  }
  studioCreation() {
    const studio = this.studio
    if (!studio?.open || studio.selected || this.moving || this.monitor !== undefined ||
        !this.currentParcel?.home.mine || !studio.agents || studio.unavailable) return
    const { cart } = studio.room
    const scale = this.h * houseScale * loftScale / this.span
    return { ...this.project(studio.room.world(cart.x, 0, cart.z + 0.25)), scale }
  }
  studioNames() {
    const studio = this.studio
    if (!studio?.open || this.moving) return []
    const { room } = studio
    const scale = this.h * houseScale * loftScale / this.span
    return room.plan.positions.map(({ x, z, side, kind }, index) => {
      const rear = room.agents.length > 3 && z < 0 && !studio.selected
      const shared = kind === 'run'
      const pin = this.project(rear
        ? room.world(x - 0.53 * side, 2.29, z - 0.29)
        : room.world(x - (shared ? 0.67 : 0.566) * side, studio.selected ? 0.951 : 0.651, z + (shared ? 0.4 : 0.181)))
      // A readable label has a minimum pixel height even when its desk
      // shrinks with a narrow window. Leave the entire bezel clickable.
      if (rear) pin.y -= Math.max(0, 24 - scale * 0.19)
      // The animated face and the desk label have different projections,
      // especially for the rear row. Only owners get a settings target.
      const portrait = this.currentParcel?.home.mine && !studio.unavailable && (!studio.selected || index === studio.index)
        ? { ...this.project(room.portrait(index)), size: Math.max(24, scale * 0.58) } : undefined
      // Three desks across leave just one label slot by the cart, even
      // when the end desk is a standalone drafting table.
      const threeAcross = !studio.selected && (room.agents.length === 3 || room.agents.length === 6)
      return { ...pin, width: scale * (shared || threeAcross ? 1.76 : 2.15), portrait }
    })
  }
  frameStudio(entering: boolean, done: () => void) {
    if (!this.studio || this.moving) return
    this.focused = false
    if ((entering || this.studio.selected) && !this.reduced.matches) this.studio.room.greet(this.studio.index, performance.now() / 1000)
    this.fly(this.insideShot(), this.studio.open && this.studio.selected ? 560 : 786, done)
  }
  studioChanged() {
    if (!this.studio) return
    this.renderer.shadowMap.needsUpdate = true
    if (this.moving) return
    if (this.studio.open && this.monitor === undefined) this.current = this.insideShot()
    this.studio.room.update(this.reduced.matches ? 0 : performance.now() / 1000)
    this.draw()
  }
  people() {
    const inside = this.house?.inside
    if (!inside || inside.studio.open || this.moving || this.current.reading) return
    return {
      focused: this.focused,
      self: inside.self?.bounds(this.camera, this.w, this.h),
      peer: inside.peer?.bounds(this.camera, this.w, this.h),
    }
  }
  toggleSelf(done: () => void) {
    if (!this.house?.inside.self || this.moving || this.current.reading) return
    this.focused = !this.focused
    this.fly(this.insideShot(), 630, done)
  }
  private clearRoom() {
    if (!this.house) return
    this.monitor = undefined
    this.house.dispose()
    this.focused = false
    this.house = undefined
    this.park.roof()
    this.shadowSpan = 0
  }
  enter(p: Parcel, done: () => void, revealed = 0, viewer?: TownAvatar) {
    this.street = { ...this.current, indoors: 0, reading: 0 }
    this.house = cutaway(p, this.night, this.surfaces, viewer)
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
    this.focused = false
    if (this.house) this.fly(this.insideShot(on), 793, done)
  }
  exit(done: () => void) {
    this.park.ensureTerrain?.()
    this.fly(this.street, 885, () => {
      this.clearRoom()
      this.draw()
      done()
    })
  }
  private placeInside(p: Parcel, reading: boolean, focused: boolean, viewer?: TownAvatar) {
    this.house = cutaway(p, this.night, this.surfaces, viewer)
    this.focused = !reading && focused && !!this.house.inside.self
    this.park.roof(p.home.lot)
    this.scene.add(this.house.root)
    this.current = this.insideShot(reading)
    this.house.update(1, this.current.reading, this.current.yaw)
    this.lights.sky.intensity = 1.96
    this.house.inside.animateOwner(0)
    if (!this.current.reading && !this.reduced.matches) this.invalidate()
  }
  resumeHouse(p: Parcel, focused: boolean, viewer?: TownAvatar, agent?: string) {
    this.placeInside(p, false, !agent && focused, viewer)
    if (agent && this.studio) {
      this.studio.open = true
      this.studio.selected = focused ? agent : undefined
    }
    this.resize(this.w, this.h, true)
  }
  bookmark() {
    return { page: this.page, street: this.street, resident: this.currentParcel?.home.id, focused: this.focused, studio: this.studio?.snapshot() }
  }
  restore(from: ReturnType<HillsStage['bookmark']>, reading: boolean, viewer?: TownAvatar) {
    if (this.page === from.page) this.street = this.current = from.street
    const same = this.parcels.find((p) => p.home.id === from.resident)
    if (same) {
      this.placeInside(same, reading, from.focused, viewer)
      if (from.studio) {
        this.studio?.restore(from.studio)
        this.current = this.insideShot(reading)
      }
    }
    this.draw()
  }
  dispose() {
    cancelAnimationFrame(this.frame)
    this.flight = undefined
    this.clearRoom()
    this.blueprint?.dispose()
    this.blueprint = undefined
    this.removeSite()
    this.park.dispose()
    this.lights.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
  }
}
