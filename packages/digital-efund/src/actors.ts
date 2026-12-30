import type { OfficeCamera } from './visit'
import * as T from 'three'
import type { Surfaces } from './surfaces'
import { Kit } from './kit'
import { chair } from './props'
import { chairJacket } from './workspace'
import { floorHeight, presenter, theaterPlan, type AudienceSeat } from './theater-plan'
import { look, standIns, type Identity, type Look } from './identity'
import { conference, desks, inRoom, officePlan, type FloorPlan, type Place } from './layout'
import type { Task } from './collaboration'
import { Floors } from './floors'
import { sculpt, type Rig } from './sculpt'
import { animate } from './motion'

type Figure = { person: Identity; style: Look; rig: Rig; shadow: T.Group }
export type StageLayout = { plan: FloorPlan; meals?: Map<Place, T.Group> }
export function makeStaff(scene: T.Scene, surfaces: Surfaces, screenSignal = false, stage?: StageLayout) {
  const staff: T.Group = new T.Group()
  staff.name = '主智能体'
  scene.add(staff)
  const coating = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.91, metalness: 0 })
  const officeChairs = new T.Group()
  officeChairs.name = '办公室座椅'
  officeChairs.visible = !stage
  staff.add(officeChairs)
  const seats = [...desks, ...conference].map((place, i) => {
    const task = place.kind === 'work'
    const mesh = Kit.build(place.id, surfaces, (k) => {
      chair(k, task ? [0x7e953b, 0x859541, 0x9ca351, 0x758347][i % 4] : 0x90918a, task)
      if (task) chairJacket(k, i)
    })
    mesh.position.set(place.x, 0, place.z)
    mesh.rotation.y = place.yaw
    officeChairs.add(mesh)
    return { place, mesh }
  })
  const selected = Kit.build('当前对话', surfaces, (k) =>
    k.ring(0, 0, 0, 0.372, 0.018, 0xfbd589, surfaces.light, 1.64),
  )
  selected.visible = false
  staff.add(selected)
  // One small pulse per pending assignment. It lives in world space so it
  // follows the worker and is occluded by the room like every other prop.
  const signal = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 1),
    new T.MeshBasicMaterial({ color: new T.Color(0xffdd91).multiplyScalar(1.62) }),
    Math.max(...[officePlan, theaterPlan].map(plan => plan.homeDesks.length + plan.visitorPlaces.length)) * 3,
  )
  signal.count = 0
  signal.frustumCulled = false
  signal.instanceMatrix.setUsage(T.DynamicDrawUsage)
  staff.add(signal)
  const dot = new T.Matrix4()
  let voiceIndex = -1
  const figures: Figure[] = []
  const plans = new Map<FloorPlan, Floors>()
  function simulation() {
    const plan = stage?.plan ?? officePlan
    if (!plans.has(plan)) plans.set(plan, new Floors(plan))
    return plans.get(plan)!
  }
  let floors = simulation()
  let last: Parameters<typeof assign> | undefined
  function relocate(next: T.Scene, layout?: StageLayout) {
    next.add(staff)
    stage = layout
    officeChairs.visible = !stage
    const previous = floors.visible
    floors = simulation()
    if (last) {
      assign(...last)
      if (last[3] && last[3].id === previous.meeting?.directive.id) floors.visible.continueMeeting(previous)
    }
  }
  function discard({ rig, shadow }: Figure) {
    rig.mesh.skeleton.dispose()
    rig.mesh.geometry.dispose()
    shadow.traverse((o) => {
      if (o instanceof T.Mesh) o.geometry.dispose()
    })
    staff.remove(rig.mesh, shadow)
  }

  function remove() {
    figures.forEach(discard)
    figures.length = 0
  }

  // Hit-test the projected head and torso. A few extra pixels on the head
  // keep moving targets touchable at a distance without stealing drag input.
  const projected = new T.Vector3()
  function pick(camera: OfficeCamera, x: number, y: number, canvas: HTMLCanvasElement) {
    let near = Infinity,
      foreground = Infinity,
      match: Identity | undefined
    const pixels = canvas.clientHeight
    const perspective = camera instanceof T.PerspectiveCamera
    const scale = perspective
      ? pixels * camera.projectionMatrix.elements[5] * 0.5
      : pixels / (camera.top - camera.bottom)
    function hit(local: T.Vector3, person: Figure, r: number) {
      const mesh = person.rig.mesh
      projected.copy(local).applyQuaternion(mesh.quaternion).add(mesh.position).project(camera)
      const dx = x - (projected.x + 1) * canvas.clientWidth * 0.5,
        dy = y - (1 - projected.y) * canvas.clientHeight * 0.5
      if (projected.z > 1 || projected.z < -1) return
      const depth = perspective
        ? (camera.near * camera.far) / (camera.far - (projected.z + 1) * 0.5 * (camera.far - camera.near))
        : 1
      const threshold = Math.max(11, (r * scale) / depth + 3)
      const score = (dx * dx + dy * dy) / (threshold * threshold)
      // Only the solid part of the face or torso occludes a computer.
      // The larger touch target should not swallow the screen beside it.
      if (dx * dx + dy * dy < ((r * .64 * scale) / depth) ** 2)
        foreground = Math.min(foreground, projected.z)
      const priority = score + projected.z * 3.75
      if (score <= 1 && priority < near) {
        near = priority
        match = person.person
      }
    }
    for (const fig of figures) {
      if (!fig.rig.mesh.visible) continue
      const { face, body } = fig.rig
      hit(face.position, fig, 0.347)
      hit(body.position.clone().lerp(face.position, 0.51), fig, 0.328)
      hit(body.position, fig, 0.266)
    }
    return { person: match, foreground }
  }
  function assign(people: Identity[], key: string, tasks: Set<string>, job?: Task) {
    last = [people, key, tasks, job]
    // Never put a full office into the smaller venue while its roster loads.
    const plan = stage?.plan ?? officePlan
    const visitors = people.filter(p => p.visiting).length
    if (visitors > plan.visitorPlaces.length || people.length - visitors > plan.homeDesks.length)
      people = []
    // A change in the settings dialog should replace one rig, not rebuild
    // an entire floor of colleagues in the middle of a meeting.
    while (figures.length > people.length) discard(figures.pop()!)
    people.forEach((person, i) => {
      const previous = figures[i]?.person
      if (
        previous?.id === person.id &&
        previous.character === person.character &&
        (previous.appearance === person.appearance ||
          JSON.stringify(previous.appearance) === JSON.stringify(person.appearance))
      ) {
        figures[i].person = person
        return
      }
      const style = look(person)
      const rig = sculpt(style, surfaces, coating)
      const shadow = Kit.build('接触影', surfaces, (k) => k.shadow(0, 0, 0, 1.037, 0.779))
      if (previous) discard(figures[i])
      staff.add(shadow, rig.mesh)
      figures[i] = { person, style, rig, shadow }
    })
    floors.assign(people, key, tasks, job)
    if (stage?.plan === theaterPlan) {
      const owner = people.findIndex((p) => p.mine)
      // Only the bundled offline cast has a stand-in. Never borrow another
      // member's avatar when a signed-in account has no main agent.
      const index = owner < 0 && people[0] === standIns[0] ? 0 : owner
      floors.visible.enterTheater(index, people[index]?.id)
    }
  }
  function update(time: number, yaw: number, eye?: { x: number; z: number }) {
    signal.count = 0
    const life = floors.visible
    const onStage = stage?.plan === theaterPlan ? life.workers.find(w => w.place === presenter && !w.journey) : undefined
    const speaker = voiceIndex >= 0 ? life.workers[voiceIndex] : life.speaker()
    selected.visible = false
    if (!stage) for (const { place, mesh } of seats) mesh.rotation.y = place.yaw
    else if (stage.meals) for (const food of stage.meals.values()) food.matrix.identity()
    life.workers.forEach((w, i) => {
      const { rig, style, shadow } = figures[i]
      const p = w.pose
      // In walkthrough mode the camera can cross the same aisle as a
      // moving colleague. Avoid putting the viewer inside the head mesh.
      rig.mesh.visible = shadow.visible = !eye || (w !== life.viewer && Math.hypot(eye.x - p.x, eye.z - p.z) > 0.83)
      const seat = seats.find((s) => s.place === p.place)
      if (seat) seat.mesh.rotation.y = p.chair
      const height = stage?.plan === theaterPlan ? floorHeight(p.x, p.z) : 0
      const ground = height + 0.011
      if (!rig.mesh.visible) return
      shadow.position.set(p.x, ground, p.z)
      if (w.focus) {
        selected.visible = true
        selected.position.set(p.x, ground + 0.013, p.z)
      }
      animate(rig, style, w, time, speaker, i === voiceIndex, stage?.meals?.get(p.place), onStage)
      rig.mesh.position.y = height
      // Keep depth-tested marks for the first-person view. The client uses
      // one screen-size mark in the overhead view, even at a distance.
      const speaking =
        (!screenSignal || !!eye) && !!life.meeting && life.meeting.phase !== 'complete' && speaker === w
      // A single moving light identifies a small group's route across a busy floor.
      const approaching =
        life.meeting?.phase === 'gathering' &&
        life.meeting.directive.attending.length < life.workers.length &&
        !!w.journey &&
        inRoom(w.destination) &&
        life.meeting.directive.attending.includes(i)
      if (approaching) {
        const r = 0.072 + 0.009 * Math.sin(3 * time - w.phase)
        dot.makeScale(r, r, r).setPosition(p.x, height + rig.face.position.y + 0.632, p.z)
        signal.setMatrixAt(signal.count++, dot)
      } else if (
        speaking ||
        (w.busy && !w.journey && w.place === w.desk && life.meeting?.phase !== 'gathering')
      ) {
        for (let j = -1; j <= 1; j++) {
          const wave = Math.pow((Math.cos(5 * time - w.phase - j * 1.26) + 1) * 0.5, 3)
          const r = 0.035 + wave * 0.023
          dot
            .makeScale(r, speaking ? 0.083 + wave * 0.091 : r, r)
            .setPosition(
              p.x + j * 0.143 * Math.cos(yaw),
              height + rig.face.position.y + 0.657 + (speaking ? 0 : wave * 0.081),
              p.z - j * 0.143 * Math.sin(yaw),
            )
          signal.setMatrixAt(signal.count++, dot)
        }
      }
    })
    if (signal.count) signal.instanceMatrix.needsUpdate = true
    return life.meeting?.progress()
  }
  // Anchor text to the same animated head used for picking, including
  // seated height, turns, and the speaker leaning toward the table.
  function head(index: number, target: T.Vector3, lift = 0.6) {
    const rig = figures[index]?.rig
    if (!rig?.mesh.visible) return false
    target.copy(rig.face.position).applyQuaternion(rig.mesh.quaternion).add(rig.mesh.position)
    target.y += lift
    return true
  }
  function otherHeads(index: number, camera: T.OrthographicCamera, width: number, height: number) {
    const others = []
    for (let i = 0; i < figures.length; i++) {
      if (i === index || !head(i, projected, 0)) continue
      projected.project(camera)
      if (Math.abs(projected.z) <= 1)
        others.push({ x: (1 + projected.x) * width * 0.5, y: (1 - projected.y) * height * 0.5 })
    }
    return others
  }
  function greet(index: number) {
    const worker = floors.visible.workers[index]
    if (worker && !worker.journey && !worker.conversing) worker.greetAt = worker.lastFrame
  }
  return {
    assign,
    observeStage(id?: string, walk = false) {
      floors.visible.observeStage(id ? figures.findIndex(figure => figure.person.id === id) : -1, walk)
    },
    observeSeats(seating: AudienceSeat[], host: string | undefined, walk: boolean) {
      floors.visible.observeSeats(figures.map(f => f.person.id), seating, host, walk)
    },
    get life() {
      return floors.visible
    },
    get ownerAnchor() {
      // Mesh transforms may still be from the previous room on its first frame.
      // Use the live pose on this floor, including the raised auditorium rows.
      const i = figures.findIndex(figure => figure.person.mine)
      const p = floors.visible.workers[i]?.pose
      if (!p) return
      const ground = stage?.plan === theaterPlan ? floorHeight(p.x, p.z) : 0
      const h = figures[i].style.height
      const hip = T.MathUtils.lerp(.773 * h, p.place.seat + .093, p.seat)
      return {id: figures[i].person.id, x: p.x, y: ground + hip + .766 * h, z: p.z}
    },
    seatEyeHeight(place: { seat: number }) {
      const me = floors.visible.viewer
      if (!me) return
      const style = figures[me.index]?.style
      return style && place.seat + 0.093 + 0.766 * style.height + 0.012
    },
    relocate,
    advance(dt: number) { floors.advance(dt) },
    update,
    pick,
    remove,
    head,
    otherHeads,
    greet,
    voice(index: number) {
      voiceIndex = index
    },
  }
}
