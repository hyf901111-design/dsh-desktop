import { expect, it, vi } from 'vitest'
import * as T from 'three'
import { arrivalTiming, building, plan, project as projectMap, walkingLanes, laneSamples } from '../packages/digital-efund/src/community'
import { neighbourVisibility, parkLens } from '../packages/digital-efund/src/park-view'
import { southRiver } from '../packages/digital-efund/src/hills-river'
import { entranceWalks } from '../packages/digital-efund/src/town-sites'
import { parkSurroundings } from '../packages/digital-efund/src/hills-trails'
import { riverStations, southBridge } from '../packages/digital-efund/src/town-stream'
import { hillside, groundHeight, residentialAreas, siteBoundary } from '../packages/digital-efund/src/hills-plan'
import { pointAt, streetYaw, gatePin, townPoint, valley, entrance } from '../packages/digital-efund/src/hills-overview'
import { Tour } from '../packages/digital-efund/src/camera'
import { streetCamera, boardFlight, fountainFlight } from '../packages/digital-efund/src/town-camera'
import { emergence, plazaFountain, jet } from '../packages/digital-efund/src/fountain'
import { baseY, pool } from '../packages/digital-efund/src/fountain-stone'
import { spout } from '../packages/digital-efund/src/fountain-mascot'
import { district } from '../packages/digital-efund/tools/community-scene.mjs'
import { auditorium, canopyAt, pavilion, centralSeat, landing, levelAt, screen, theaterPlan } from '../packages/digital-efund/src/theater-plan'
import { speakerEye, speakerLens } from '../packages/digital-efund/src/presenter-view'
import { libraryPlan } from '../packages/digital-efund/src/library-plan'
import { ledger, stacks } from '../packages/digital-efund/src/library-targets'
import { aisleShelf, wallShelf, shelfLayout, shelfEye } from '../packages/digital-efund/src/library-shelf'
import { officePlan } from '../packages/digital-efund/src/layout'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import framing from '../packages/digital-efund/assets/venues/framing.json'

function setup(plan = theaterPlan, width = 920, height = 764) {
  const preference = { matches: false }
  const tour = new Tour(() => {}, preference)
  tour.resize(width, height)
  tour.useFloor(plan)
  tour.update(100)
  return { tour, preference }
}
function watch(tour, seat = centralSeat) {
  tour.visit.watch(seat.x, levelAt(seat.row) + 1.36, seat.z - 0.17)
}
it('keeps every pair of town pedestrians apart on the ground and in the projected map, including turns', () => {
  const occupied = []
  let clearance = Infinity, separation = Infinity
  for (const [name, path] of Object.entries(plan.paths)) {
    const [start,end] = walkingLanes[name]
    const curve = new T.CatmullRomCurve3(path.map(([x,z]) => new T.Vector3(x,0,z)))
    const points = curve.getSpacedPoints(laneSamples*4).slice(start*4,end*4+1)
    expect(points.length).toBeGreaterThan(90)
    const lane = points.map(({x,z})=>({x,z,pixel:projectMap(x,z)}))
    for(const {x,z,pixel} of lane) {
      for(const other of occupied) {
        clearance = Math.min(clearance,(x-other.x)**2+(z-other.z)**2)
        separation = Math.min(separation,(pixel.x-other.pixel.x)**2+(pixel.y-other.pixel.y)**2)
      }
      // The two trees beside the northern path and the theatre bend.
      expect(Math.hypot(x+2.71,z+2.96)).toBeGreaterThan(1.4)
      expect(Math.hypot(x-28.78,z+6.06)).toBeGreaterThan(1.4)
    }
    occupied.push(...lane)
  }
  expect(Math.sqrt(clearance)).toBeGreaterThan(2.8)
  expect(Math.sqrt(separation)).toBeGreaterThan(1.85)
})

const project = (tour, { x, y, z } = screen) => new T.Vector3(x,y,z).project(tour.camera).setZ(0)
const matrix = (tour) => new T.Matrix4().multiplyMatrices(tour.camera.projectionMatrix,tour.camera.matrixWorldInverse)

it('aligns both rows with the actual shelf boards and clears the adjacent stacks on the way in and out', () => {
  const collisions = []
  for (const [width,height] of [[380,775],[980,750],[1520,680]]) {
    for (const {slot,z} of stacks) for (const reverse of slot < 4 ? [false,true] : [false]) {
      const {tour} = setup(libraryPlan,width,height)
      if (reverse) tour.orbit(Math.PI)
      tour.update(120)
      const layout = shelfLayout(slot,width,height)
      const eye = shelfEye(slot,reverse)
      const board = slot < 4 ? aisleShelf : wallShelf
      tour.visit.atDesk(eye,()=>layout.fov,'shelf')
      function travel(from) {
        for (let i=0;i<1400;i+=16) {
          tour.update(from+i)
          const p = tour.camera.position
          if (stacks.some(bank => Math.abs(bank.x-p.x) < bank.width/2 && p.y < bank.height+.03 &&
            Math.abs(bank.z-p.z) < bank.depth/2+.03)) {
            collisions.push({slot,reverse,width,from,i})
            break
          }
        }
        tour.update(from+1400)
      }
      travel(150)
      for (const row of [-1,0,1]) {
        const edge = project(tour,{x:eye.x,y:eye.y + row*board.step,z:z + (reverse?-1:1)*board.face})
        expect(edge.y*height/2).toBeCloseTo(layout.row*row,3)
      }
      tour.visit.leave()
      travel(1600)
    }
  }
  expect(collisions).toEqual([])
})

it.each([
  ['office', officePlan], ['mcdonalds', restaurantPlan], ['theater', theaterPlan], ['library', libraryPlan],
])('flies from the actual %s card down to the signed-in avatar and leaves the orbit free', (venue, plan) => {
  const crop = framing[venue].entry
  for (const [width,height] of [[440,780],[932,760],[1390,682]]) {
    const {tour} = setup(plan,width,height)
    const rect = {width:Math.min(width*0.73,height*0.72),height:height*0.72,top:height*0.11}
    rect.left = width/2-rect.width/2
    const desk = plan.homeDesks.at(-1)
    const owner = {x:desk.x,y:1.37,z:desk.z}
    tour.landAt(owner)
    const first = tour.update(120,{rect,crop,progress:0})
    expect(first.pitch).toBeCloseTo(crop.pitch)
    expect(first.height).toBeCloseTo(crop.width*height/rect.width)
    const start = project(tour,owner)
    // The first live frame must place a desk exactly where it appeared
    // inside the open roof, including the rotated auditorium.
    const dx = owner.x * Math.cos(crop.yaw) - (owner.z-1.8) * Math.sin(crop.yaw)
    const dz = owner.x * Math.sin(crop.yaw) + (owner.z-1.8) * Math.cos(crop.yaw)
    const dy = (owner.y-3) * Math.cos(crop.pitch) - dz * Math.sin(crop.pitch)
    const scale = rect.width / crop.width
    expect((1 + start.x) * width/2).toBeCloseTo(rect.left + rect.width/2 + (dx - crop.x) * scale, 3)
    expect((1 - start.y) * height/2).toBeCloseTo(rect.top + rect.height/2 - (dy - crop.y) * scale, 3)
    let previous = first
    const sample = []
    for (let step=1;step<=30;step++) {
      const view = tour.update(120+step*33,{rect,crop,progress:step/30})
      expect(view.pitch).toBeLessThan(previous.pitch)
      expect(view.height).toBeLessThan(previous.height)
      sample.push(project(tour,owner))
      previous = view
    }
    const last = tour.update(1300)
    const end = project(tour,owner)
    expect(last.moving).toBe(false)
    expect(Math.max(Math.abs(end.x),Math.abs(end.y))).toBeLessThan(0.32)
    expect(last.pitch).toBeLessThan(crop.pitch-0.07)
    expect(last.height).toBeLessThan(first.height*0.67)
    expect(end.distanceTo(sample.at(-1))).toBeLessThan(1e-6)
    expect(sample[14].distanceTo(start.clone().lerp(end,.5))).toBeLessThan(.055)
    tour.resize(height,width)
    tour.update(1320)
    expect(project(tour,owner).length()).toBeLessThan(.39)
    tour.orbit(.27)
    expect(tour.update(1330).yaw).toBeCloseTo(last.yaw+.27)
  }
})

it.each([['office', officePlan], ['restaurant', restaurantPlan], ['theater', theaterPlan], ['library', libraryPlan]])(
  'pushes in smoothly, follows a moving owner and restores the prior %s framing', (_, plan) => {
    const { tour } = setup(plan)
    const owner = { id: 'mine', x: 3, y: 1.54, z: 3.7 }
    tour.landAt(owner)
    tour.update(performance.now())
    tour.orbit(.4, .12)
    const original = tour.update(performance.now())
    const before = matrix(tour)
    const start = performance.now()
    const frame = ms => tour.update(start + ms, undefined, owner)
    tour.follow(owner)
    expect(frame(0).height).toBeCloseTo(original.height)
    const halfway = frame(350)
    expect(halfway.height).toBeLessThan(original.height)
    expect(halfway.height).toBeGreaterThan(frame(800).height)
    for (let tick = 1; tick <= 90; tick++) {
      owner.x -= .044
      owner.z += .014
      if (tick === 16) owner.y += .46
      if (tick === 38) tour.orbit(.42, -.16)
      if (tick === 48) tour.zoom(1.2, 42, 610, 0)
      const view = frame(800 + tick * 33)
      expect(Math.abs(view.x - owner.x)).toBeLessThan(.13)
      expect(Math.abs(project(tour, owner).x)).toBeLessThan(.08)
      if (tick === 16) expect(view.y).toBeLessThan(owner.y - .45)
    }
    expect(frame(4700).height).toBeLessThan(5.1)
    expect(tour.following).toBe(true)
    tour.endFollow()
    frame(5700)
    expect(tour.following).toBe(false)
    expect(matrix(tour).elements).toEqual(before.elements)
  },
)

it('keeps owner framing across resizes and yields immediately to panning, a new view or a missing owner', () => {
  const { tour, preference } = setup()
  preference.matches = true
  const actor = { id: 'owner', x: -2, y: 1.54, z: 3 }
  tour.follow(actor)
  tour.update(100, undefined, actor)
  expect(project(tour, actor).x).toBeCloseTo(0)
  tour.resize(425, 748)
  tour.update(200, undefined, actor)
  expect(project(tour, actor).x).toBeCloseTo(0)
  tour.pan(50, -30)
  tour.update(250, undefined, actor)
  expect(tour.following).toBe(false)
  expect(Math.abs(project(tour, actor).x)).toBeGreaterThan(.1)
  tour.follow(actor)
  tour.update(300, undefined, { ...actor, id: 'someone-else' })
  expect(tour.following).toBe(false)
  tour.follow(actor)
  watch(tour)
  tour.update(350, undefined, actor)
  expect(tour.following).toBe(false)
  expect(tour.visit.kind).toBe('seat')
})

it('drops a prior seat and never borrows another avatar when re-entering without a main agent', () => {
  const {tour} = setup()
  const all = matrix(tour)
  tour.landAt({x:3,y:2.3,z:5})
  tour.update(130)
  watch(tour)
  tour.update(170)
  tour.update(2200)
  tour.landAt(undefined)
  expect(tour.update(2210).eye).toBe(false)
  expect(matrix(tour).elements).toEqual(all.elements)
})

it('starts from the rendered crop, eases into the seat, and recovers the manually framed overview', () => {
  const {tour} = setup()
  tour.orbit(0.42, 0.09)
  tour.zoom(1.4, 440, 411, 0)
  tour.update(200)
  const original = matrix(tour)
  const old = project(tour)
  watch(tour)
  expect(tour.update(210).moving).toBe(true)
  expect(project(tour).distanceTo(old)).toBeLessThan(0.0001)
  tour.update(660)
  const middle = project(tour)
  expect(middle.distanceTo(old)).toBeGreaterThan(0.05)
  expect(tour.update(2300).moving).toBe(false)
  expect(tour.camera).toBe(tour.visit.camera)
  expect(middle.distanceTo(project(tour))).toBeGreaterThan(0.02)
  tour.back()
  expect(tour.update(2350).moving).toBe(true)
  tour.update(4700)
  expect(matrix(tour).elements).toEqual(original.elements)
})

it('arrives below the map view with a closer stage, leaving the screen and viewer clear of the controls', () => {
  for (const [width,height] of [[386,779], [620,735], [920,764], [1500,690], [965,430]]) {
    const {tour} = setup(theaterPlan,width,height)
    const owner = {...landing, y:2.28}
    tour.landAt(owner)
    const view = tour.update(120)
    expect(view.pitch).toBeLessThan(.41)
    expect(view.height).toBeLessThan(Math.max(31.68,34.78*height/width)*.84)
    for (const side of [-.5,.5]) {
      const top = project(tour,{x:screen.x+screen.width*side,y:screen.y+screen.height/2,z:screen.z})
      expect(Math.abs(top.x)).toBeLessThan(.95)
      expect((1-top.y)*height/2).toBeGreaterThan(58)
    }
    expect(project(tour,owner).length()).toBeLessThan(.36)
    tour.go('all', true)
    expect(tour.update(160).pitch).toBeGreaterThan(.62)
  }
})

it.each([[920,53],[420,8],[1480,45]])('keeps the screen in frame across the seats at width %i', (width,index) => {
  const {tour} = setup(theaterPlan,width,764)
  watch(tour, auditorium[0])
  tour.update(101)
  tour.update(2100)
  watch(tour, auditorium[index])
  let peak = 0, count = 0
  for (let now = 2110; now <= 3950; now += 20) {
    tour.update(now)
    if (!tour.travelling) break
    count++
    const {x,y,z} = tour.camera.position
    expect([x,y,z].every(Number.isFinite)).toBe(true)
    peak = Math.max(y, peak)
    for (const i of [-.5,.5]) for (const j of [-.5,.5]) {
      const corner = project(tour,{ x:screen.x+i*screen.width, y:screen.y+j*screen.height, z:screen.z })
      expect(Math.max(Math.abs(corner.x),Math.abs(corner.y))).toBeLessThan(0.99)
    }
  }
  expect(count).toBeGreaterThan(23)
  expect(peak).toBeGreaterThan(levelAt(auditorium[index].row) + 1.36)
  expect(tour.camera).toBe(tour.visit.camera)
})

it('glides to the lectern without clipping the back wall, supports interrupted return and a stable final lens', () => {
  const {tour} = setup()
  tour.visit.atDesk(speakerEye,speakerLens)
  tour.update(150)
  tour.update(820)
  const before = project(tour, speakerEye)
  tour.back()
  tour.update(830)
  expect(project(tour, speakerEye).distanceTo(before)).toBeLessThan(0.0001)
  tour.update(2430)
  tour.visit.atDesk(speakerEye,speakerLens)
  for (let now=2500;now<=4350;now+=16) {
    const view = tour.update(now)
    expect(tour.camera.projectionMatrixInverse.elements.every(Number.isFinite)).toBe(true)
    if (view.eye) {
      const {x,y,z} = tour.camera.position
      expect(x).toBeGreaterThan(-10.1)
      expect(z).toBeGreaterThan(-7)
      expect(y).toBeLessThan(9.75)
    }
  }
  expect(tour.camera).toBe(tour.visit.camera)
  expect(tour.camera.position.distanceTo(new T.Vector3(speakerEye.x,speakerEye.y,speakerEye.z))).toBeLessThan(1e-6)
})

it('respects motion preferences, resize and venue resets, including a paused desk approach', () => {
  const {tour, preference} = setup(libraryPlan)
  const { x,y,z,pitch,distance } = ledger
  tour.visit.atDesk({x,y:y+distance*Math.sin(pitch),z:z+distance*Math.cos(pitch),pitch,yaw:0},()=>44)
  tour.update(200)
  tour.resize(380,690)
  expect(tour.update(440).moving).toBe(true)
  preference.matches=true
  expect(tour.update(450).moving).toBe(false)
  expect(project(tour, ledger).length()).toBeLessThan(0.0001)
  tour.visit.leave()
  expect(tour.update(460).moving).toBe(false)
  expect(tour.camera.isOrthographicCamera).toBe(true)
  preference.matches=false
  tour.useFloor(theaterPlan)
  tour.update(470)
  watch(tour)
  tour.update(480)
  expect(tour.travelling).toBe(true)
  tour.useFloor(libraryPlan)
  expect(tour.update(500).moving).toBe(false)
  expect(tour.camera.isOrthographicCamera).toBe(true)
})

it('keeps street-level steps, occupied storey and eaves in the rotating overview', () => {
  // Test architectural points, independent of the camera fit calculation.
  expect(plan.sites.office.rise).toBeGreaterThan(6)
  for (const [floor, foot, edges] of [
    [officePlan, -8.07, [[12,-8.73,15.63], [11.48,-9.24,13.78,4.31], [4,15,16.63]]],
    [libraryPlan, -.51, [[11.91,-9.624,15.136], [5.69,-9.479,14.104,8.6], [2.79,15.6,16.72]]],
    [restaurantPlan, -.51, [[10.9,-8.6,13.16], [11.85,-9.24,9.24,4.41], [11.54,-.08,.08,6.74]]],
  ]) {
    for (const [width, height] of [[380, 775], [980, 750], [1520, 680]]) {
      const { tour } = setup(floor, width, height)
      for (const pitch of [.3, .68, 1.25]) {
        tour.orbit(0, pitch - tour.update(120).pitch)
        for (let i = 0; i < 12; i++) {
          tour.orbit(Math.PI/6)
          tour.update(160)
          for (const [radius, back, front, y=foot] of edges) {
            for (const x of [-radius,radius]) for (const z of [back,front]) {
              const q = project(tour,{ x,y,z })
              expect(Math.max(Math.abs(q.x), Math.abs(q.y))).toBeLessThan(1)
            }
          }
        }
      }
    }
  }
})

it('keeps the inclined theatre eave and the circular base in frame when orbiting the overview', () => {
  const { x, z, base, eave, slope, crown } = pavilion
  const frame = new T.Matrix4().makeRotationX(slope).setPosition(x, crown, z)
  const rim = []
  for (let i = 0; i < 96; i++) {
    const a = i * Math.PI / 48
    rim.push(new T.Vector3(x + base * Math.sin(a), -0.51, z + base * Math.cos(a)))
    rim.push(new T.Vector3(eave * Math.sin(a), 0.345, eave * Math.cos(a)).applyMatrix4(frame))
  }
  for (const [width, height] of [[380, 775], [980, 750], [1520, 680]]) {
    const { tour } = setup(theaterPlan, width, height)
    for (const pitch of [.3, .68, 1.25]) {
      const pose = tour.update(120)
      tour.orbit(0, pitch - pose.pitch)
      for (let i = 0; i < 12; i++) {
        tour.orbit(Math.PI / 6)
        tour.update(160)
        const edge = Math.max(...rim.map(p => {
          const q = project(tour, p)
          return Math.max(Math.abs(q.x), Math.abs(q.y))
        }))
        expect(edge).toBeLessThan(1)
      }
    }
  }
})

it('keeps the skylight open until the camera clears the sloped ceiling on entry and return', () => {
  for (const [width, height] of [[392, 870], [1120, 828], [1446, 664]]) {
    for (const seat of auditorium) {
      const { tour } = setup(theaterPlan, width, height)
      watch(tour, seat)
      let clearance = Infinity
      for (const start of [200, 1800]) {
        if (start === 1800) tour.back()
        for (let frame = start; frame <= start + 1400; frame += 16) {
          if (tour.update(frame).eye) {
            const { y, z } = tour.camera.position
            clearance = Math.min(clearance, canopyAt(z - pavilion.z) - y)
          }
        }
      }
      expect(clearance).toBeGreaterThan(0.5)
      expect(clearance).toBeLessThan(Infinity)
    }
  }
})

it('keeps the stage, door and eave aligned to the moving map through the theatre dissolve', () => {
  const crop = framing.theater.entry
  const targets = [
    screen,
    { x: pavilion.x, y: 3, z: pavilion.z + pavilion.glass },
    { x: pavilion.x + pavilion.eave, y: pavilion.crown, z: pavilion.z },
  ]
  const { tour } = setup(theaterPlan, 960, 780)
  tour.landAt({ x: 1.39, y: 2.28, z: 1.74 })
  for (let frame = 0; frame <= 100; frame++) {
    const { travel, opacity, progress } = arrivalTiming('theater', frame / 100)
    if (!opacity) continue
    const width = 312 * (1 + travel * 0.61)
    const rect = { width, height: width / 1.2, left: 589 - 370 * travel, top: 96 + 82 * travel }
    tour.update(200 + frame, { rect, crop, progress })
    for (const target of targets) {
      const point = project(tour, target)
      const { x, y, z } = target
      const depth = x * Math.sin(crop.yaw) + (z - 1.8) * Math.cos(crop.yaw)
      const right = x * Math.cos(crop.yaw) - (z - 1.8) * Math.sin(crop.yaw)
      const up = (y - 3) * Math.cos(crop.pitch) - depth * Math.sin(crop.pitch)
      expect((1 + point.x) * 480).toBeCloseTo(rect.left + width / 2 + (right - crop.x) * width / crop.width, 3)
      expect((1 - point.y) * 390).toBeCloseTo(rect.top + rect.height / 2 + (crop.y - up) * width / crop.width, 3)
    }
  }
  expect(arrivalTiming('theater', 1).progress).toBe(1)
})

it('pulls a seated eye back into the map crop and resumes the same seat without a camera jump', () => {
  const { tour } = setup()
  const crop = framing.theater.entry
  const rect = { left: 531, top: 74, width: 324, height: 270 }
  watch(tour, auditorium[27])
  tour.update(180)
  tour.update(2300)
  const start = project(tour)
  const eye = tour.visit.target
  const frame = (progress, returning) => ({ rect, crop, progress, returning })
  tour.update(2400, frame(1, true))
  expect(project(tour).distanceTo(start)).toBeLessThan(.0001)
  tour.update(2750, frame(.5, true))
  expect(tour.travelling).toBe(true)
  expect(tour.interior).toBeCloseTo(.5)
  tour.update(3110, frame(0, true))
  expect(tour.camera).toBeInstanceOf(T.OrthographicCamera)
  expect(tour.visit.target).toBe(eye)
  const map = matrix(tour)
  tour.update(4400, frame(0, false))
  expect(matrix(tour).elements).toEqual(map.elements)
  tour.update(4570, frame(.4, false))
  expect(tour.travelling).toBe(true)
  tour.update(5100)
  expect(tour.camera).toBe(tour.visit.camera)
  expect(project(tour).distanceTo(start)).toBeLessThan(.0001)
})

it('clears approaching roofs as a whole without losing distant buildings or popping during an orbit', () => {
  const eye = new T.OrthographicCamera()
  for (const [venue, site] of Object.entries(plan.sites)) {
    for (const [key, other] of Object.entries(plan.sites)) {
      if (key === venue) continue
      const toward = Math.atan2(other.x - site.x, other.z - site.z)
      const coverage = (angle, pitch = .282, arrival = 1) => {
        eye.rotation.set(-pitch, toward + angle, 0, 'YXZ')
        eye.updateMatrixWorld()
        return neighbourVisibility(venue, key, eye, 10, arrival)
      }
      expect(coverage(0, .38, 0)).toBe(1)
      // A low orbit still clears every intervening roof. Across the river
      // the distant restaurant and theatre can already peek over the horizon.
      expect(coverage(0, .18)).toBe(0)
      const acrossRiver = [venue,key].includes('mcdonalds') && ![venue,key].includes('library')
      if (acrossRiver) expect(coverage(0)).toBeGreaterThan(0)
      else expect(coverage(0)).toBe(0)
      expect(coverage(Math.PI)).toBe(1)
      expect(coverage(Math.PI / 2)).toBeCloseTo(1)
      let delta = 0
      for (let i = 0, last = coverage(0); i <= 1440; i++) {
        const next = coverage(i * Math.PI / 720)
        delta = Math.max(delta, Math.abs(next - last))
        last = next
      }
      expect(delta).toBeLessThan(.1)
    }
  }
  eye.rotation.set(-1.305, Math.atan2(5.2, 29.95), 0, 'YXZ')
  eye.updateMatrixWorld()
  expect(neighbourVisibility('theater', 'mcdonalds', eye, 6)).toBe(1)
})

it('keeps the nearby streets registered to the cutaway as the map dissolves, rotates and pulls in', () => {
  for (const [venue, site] of Object.entries(plan.sites)) {
    const { entry, ...streetCrop } = framing[venue]
    expect(entry).toEqual(streetCrop)
    for (let i = 0; i <= 100; i++) {
      const {opacity, progress} = arrivalTiming(venue, i / 100)
      if (opacity > 0) expect(progress).toBe(0)
    }
    const anchor = new T.Matrix4().makeRotationY(site.turn).scale(new T.Vector3().setScalar(site.scale))
    anchor.setPosition(site.x, .214, site.z)
    anchor.multiply(new T.Matrix4().makeTranslation(-(site.centerX ?? 0), .51+(site.rise ?? 0), -site.center))
    const { tour } = setup({ office: officePlan, theater: theaterPlan, mcdonalds: restaurantPlan, library: libraryPlan }[venue], 960, 780)
    const plot = building(venue)
    const rect = { left: 231, top: 173, width: 382, height: 341 }
    const unit = rect.width / plot.width
    tour.update(120, { rect, progress: 0, crop: framing[venue].entry })
    const opening = parkLens(tour.camera, venue, anchor)
    for (const [x, z] of [[0, 0], [-11, 17], [19, -15]]) {
      const expected = projectMap(x, z)
      const street = new T.Vector3(x, 0, z).project(opening)
      expect((1 + street.x) * 480).toBeCloseTo(rect.left + rect.width / 2 + (expected.x - plot.x) * unit, 4)
      expect((1 - street.y) * 390).toBeCloseTo(rect.top + rect.height / 2 + (expected.y - plot.y) * unit, 4)
    }
    for (const source of [new T.OrthographicCamera(-11, 22, 16, -9, .1, 120), new T.PerspectiveCamera(18, .84, 108, 199)]) {
      source.position.set(15, 29, 52)
      source.lookAt(2, 2, -3)
      source.updateMatrixWorld()
      if (source.isPerspectiveCamera) {
        source.projectionMatrix.elements[8] = .08
        source.projectionMatrix.multiply(new T.Matrix4().makeTranslation(0, 0, -92))
      }
      const original = source.matrixWorld.clone()
      const camera = parkLens(source, venue, anchor)
      expect(source.matrixWorld.equals(original)).toBe(true)
      for (const point of [[0, 0, 0], [-10, -0.51, -9], [9, 1, 5]]) {
        const local = new T.Vector3(...point).project(source)
        const street = new T.Vector3(...point).applyMatrix4(anchor).project(camera)
        expect(street.x).toBeCloseTo(local.x, 8)
        expect(street.y).toBeCloseTo(local.y, 8)
      }
    }
  }
})

it('centres the sign in one reversible shot while descending from a panned or zoomed street', () => {
  const { x, z, width, height, turn } = plan.bulletin
  const pin = projectMap(x, z, .19 + height / 2)
  for (const [w, h, fw, fh, dx, dy, unit] of [
    [1060, 790, 860, 720, 231, -167, 17], [345, 705, 330, 631, -133, 154, 8],
  ]) {
    const view = { w, h, dx, dy, unit }
    const path = t => boardFlight(t, view, fw, fh)
    expect(path(0)).toMatchObject({ pitch:plan.pitch, yaw:plan.yaw, street:0, reading:0 })
    expect(path(0).zoom).toBeCloseTo(1, 9)
    expect(path(1)).toMatchObject({ pitch:0, yaw:turn, street:1, reading:1 })
    expect(path(1).left).toBeCloseTo(0, 9)
    expect((h - fh) / 2 + path(1).top).toBeGreaterThanOrEqual(58)
    expect(path(1).scaleX).toBeCloseTo(1, 9)
    expect(path(1).scaleY).toBeCloseTo(1, 9)
    let previous = path(0)
    for (let i = 0; i <= 120; i++) {
      const f = path(i / 120)
      const cam = streetCamera(f, w, h)
      const at = new T.Vector3(x, .19 + height / 2, z).project(cam)
      expect(at.x * w / 2).toBeCloseTo(f.left, 6)
      expect(-at.y * h / 2).toBeCloseTo(f.top, 6)
      expect(f.mapX + f.pixels * pin.x).toBeCloseTo(f.left, 7)
      expect(f.mapY + f.pixels * pin.y).toBeCloseTo(f.top, 7)
      expect(f.pitch).toBeLessThanOrEqual(previous.pitch)
      expect(f.pixels).toBeGreaterThanOrEqual(previous.pixels)
      expect(f.scaleX - previous.scaleX).toBeLessThan(.025)
      previous = f
    }
    expect(path(.001).scaleX - path(0).scaleX).toBeLessThan(.00001)
    expect(path(1).scaleX - path(.999).scaleX).toBeLessThan(.00001)
  }
})

it('keeps the mascot and shell basin in frame and the water anchored while orbiting the fountain', () => {
  const { group, step } = plazaFountain(true)
  const { x, z, turn } = plan.fountain
  group.updateMatrixWorld()
  expect(group.position.toArray()).toEqual([x, 0, z])
  expect(group.rotation.y).toBe(turn)
  expect(jet(0)).toEqual(spout)
  const end = jet(1)
  expect(end.y).toBeCloseTo(pool.y, 6)
  expect((end.x / pool.x) ** 2 + ((end.z - pool.z) / pool.depth) ** 2).toBeLessThan(0.7)
  const spray = group.children.find(part => part.isInstancedMesh)
  const still = Array.from(spray.instanceMatrix.array)
  step(.42)
  expect(Array.from(spray.instanceMatrix.array)).not.toEqual(still)
  const stone = group.children.find(part => part.castShadow)
  const forward = new T.Vector3(0, 0, -1).transformDirection(group.matrixWorld)
  const frontAt = (x, y) => {
    const ray = new T.Raycaster(group.localToWorld(new T.Vector3(x, y, 1)), forward)
    return group.worldToLocal(ray.intersectObject(stone)[0].point).z
  }
  // The tube starts inside the stone. The map highlights meet its visible edge.
  expect(frontAt(0, spout.y) - spout.z).toBeGreaterThan(.04)
  const visible = jet(emergence)
  const gap = visible.z - frontAt(0, visible.y)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThan(.05)
  const vertices = stone.geometry.getAttribute('position')
  const point = new T.Vector3()
  // Beyond the torso and feet, and below the ears, only the arms remain.
  // Compare both hands to the original model's reach and to the level plinth.
  const arms = [new T.Box3(), new T.Box3()]
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i)
    const height = point.y - Math.fround(baseY)
    if (height > 0 && height < 1.21 && Math.abs(point.x) > .84) {
      arms[Number(point.x > 0)].expandByPoint(point)
    }
  }
  for (const arm of arms) {
    expect(arm.min.y - baseY).toBeCloseTo(.29, 2)
    expect(arm.max.y - arm.min.y).toBeCloseTo(.78, 1)
  }
  expect(arms[0].min.x).toBeCloseTo(-arms[1].max.x, 2)
  for (const x of [.3, .46, .74, .89]) {
    const y = spout.y + .09
    expect(Math.abs(frontAt(x, y) - frontAt(-x, y))).toBeLessThan(.025)
  }
  for (const [w, h] of [[340, 720], [950, 790], [1620, 640]]) {
    const view = { w, h, unit: 12, dx: -78, dy: 123 }
    expect(fountainFlight(0, view)).toMatchObject({ mapX: view.dx, mapY: view.dy, zoom: 1, street: 0 })
    for (const angle of [-.64, 0, .86]) {
      const shot = fountainFlight(1, view, angle)
      const camera = streetCamera(shot, w, h)
      const projection = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse).multiply(stone.matrixWorld)
      let extent = 0
      for (let i = 0; i < vertices.count; i++) {
        point.fromBufferAttribute(vertices, i).applyMatrix4(projection)
        extent = Math.max(extent, Math.abs(point.x), Math.abs(point.y))
      }
      expect(extent).toBeLessThan(.97)
      expect(extent).toBeGreaterThan(.54)
    }
  }
})

it('keeps the entire bulletin footing off the fountain square, paths and theater steps', () => {
  const { x, z, turn, width } = plan.bulletin
  const theater = plan.sites.theater
  const margin = (px, pz) => {
    const dx = px - x, dz = pz - z
    const u = dx * Math.cos(turn) - dz * Math.sin(turn)
    const v = dx * Math.sin(turn) + dz * Math.cos(turn)
    return Math.hypot(Math.max(0, Math.abs(u) - width / 2 - .15), Math.max(0, Math.abs(v) - .46))
  }
  expect(margin(.35, .92)).toBeGreaterThan(5.14 + .2)
  const outer = Math.max(pavilion.base * theater.scale + pavilion.apron, pavilion.eave * theater.scale)
  expect(margin(theater.x, theater.z)).toBeGreaterThan(outer + .15)
  for (const [points, span] of [[plan.paths.north, 3.15], [plan.paths.east, 3.62]]) {
    const path = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)))
    const gap = Math.min(...path.getSpacedPoints(200).map(p => margin(p.x, p.z))) - span / 2
    expect(gap).toBeGreaterThan(.25)
  }
})

// Use the actual seeded park. Only painted grass and glow textures
// need a stand-in canvas when there is no browser.
function surveyDistrict() {
  const pen = new Proxy({}, { get: () => () => ({ addColorStop() {} }) })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => pen }) })
  try {
    return district(false, 32)
  } finally {
    vi.unstubAllGlobals()
  }
}

it('keeps lamp bases apart and outside tree crowns and walking lanes around the venues', () => {
  const { parkRoot, walks } = surveyDistrict()
  const lamps = [], trees = []
  parkRoot.updateMatrixWorld(true)
  parkRoot.traverse(node => {
    if (node.name !== 'park-light' && node.name !== 'tree-trunk') return
    const { x, z } = node.getWorldPosition(new T.Vector3())
    if (node.name === 'park-light') lamps.push({ x, z })
    else trees.push({ x, z, radius: node.scale.y / .54 * .32 })
  })
  expect(lamps.length).toBeGreaterThan(40)
  expect(trees.length).toBeGreaterThan(50)
  const paths = walks.slice(0, 8).map(([curve, width]) => ({
    points: curve.getSpacedPoints(Math.ceil(curve.getLength() * 8)), r: width / 2,
  }))
  for (const [i, { x, z }] of lamps.entries()) {
    const distance = p => Math.hypot(x - p.x, z - p.z)
    expect(lamps.slice(i + 1).filter(p => distance(p) < 1.9)).toEqual([])
    expect(trees.filter(p => distance(p) < p.radius + .28)).toEqual([])
    for (const { points, r } of paths)
      expect(points.some(p => distance(p) < r + .06), 'lamp at ' + [x, z]).toBe(false)
  }
})

it('keeps four removable gardens clear of permanent fixtures and connects the diner across the bridge', () => {
  const { parkRoot: garden, walks, lots, parks, trails } = surveyDistrict()
  const paths = walks.map(([path, width]) => ({
    points: path.getSpacedPoints(Math.ceil(path.getLength() * 8)),
    radius: width / 2,
  }))
  for (const [i, [route]] of entranceWalks().entries()) {
    const [x, z] = route.at(-1)
    const links = i === 3 ? [paths[22]] : paths.slice(0, 8)
    expect(links.some(({ points }) => points.some(p => Math.hypot(p.x - x, p.z - z) < .25))).toBe(true)
  }
  expect(plan.sites.mcdonalds.z).toBeGreaterThan(40)
  expect(parks.map(p => p.name)).toEqual(['orchard', 'reading', 'pergola', 'meadow'])
  expect(trails.length).toBe(parks.length)
  for (const [i, group] of parks.entries()) {
    const { x, z, turn } = plan.expansion[i]
    expect(group.position.toArray()).toEqual([x, 0, z])
    expect(group.rotation.y).toBe(turn)
    expect(group.children.length).toBeGreaterThan(10)
    for (const p of [trails[i][0][0], trails[i][0].at(-1)]) {
      const connections = paths.concat(trails.filter((_, n) => n !== i).map(([points, w]) => ({ points, radius: w / 2 })))
      expect(connections.some(({ points, radius }) => points.some(q => q.distanceTo(p) < radius))).toBe(true)
    }
    group.removeFromParent()
  }
  const others = ['office', 'library', 'theater'].map(key => building(key).width)
  expect(building('mcdonalds').width).toBeLessThan(Math.min(...others) * .8)
  expect(plan.expansion.length).toBeGreaterThanOrEqual(4)
  // The theatre is circular. Its enclosing rectangle covers usable corners.
  lots.theater.removeFromParent()
  const theater = plan.sites.theater
  const radius = Math.max(pavilion.eave * theater.scale, pavilion.base * theater.scale + pavilion.apron)
  garden.updateMatrixWorld(true)
  for (const { x, z, turn, width, depth } of plan.expansion) {
    expect(width * depth).toBeGreaterThan(60)
    const local = new T.Matrix4().makeRotationY(-turn).multiply(new T.Matrix4().makeTranslation(-x, 0, -z))
    const site = new T.Box3(new T.Vector3(-width / 2, .18, -depth / 2), new T.Vector3(width / 2, 30, depth / 2))
    const gap = (x, z) => site.distanceToPoint(new T.Vector3(x, 1, z).applyMatrix4(local))
    expect(gap(theater.x, theater.z)).toBeGreaterThan(radius + .25)
    const road = Math.min(...paths.map(({ points, radius }) => Math.min(...points.map(p => gap(p.x, p.z))) - radius))
    expect(road).toBeGreaterThan(.25)
    expect(road).toBeLessThan(2)
    garden.traverse(mesh => {
      if (!mesh.isMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(mesh.matrixWorld))
      if (box.intersectsBox(site)) throw Error('Expansion site blocked at ' + [x, z] + ' by ' + mesh.geometry.type)
    })
  }
})

it('keeps trees and street lamps clear of the descending camera in front of the notice board', () => {
  const { parkRoot: garden, lots } = surveyDistrict()
  for (const lot of Object.values(lots)) lot.removeFromParent()
  const { x, z, turn, width } = plan.bulletin
  const local = new T.Matrix4().makeRotationY(-turn).multiply(new T.Matrix4().makeTranslation(-x, 0, -z))
  const obstacles = []
  garden.updateMatrixWorld(true)
  garden.traverse((mesh) => {
    if (!mesh.isMesh) return
    const p = new T.Vector3().setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(local)
    if (p.y > 1.55 && Math.abs(p.x) < width / 2 && p.z > 0 && p.z < 13) obstacles.push(p.toArray())
  })
  expect(obstacles).toEqual([])
})

it('keeps the bulletin and passing avatars independently reachable on every street', () => {
  const { x, z, width, height } = plan.bulletin
  const board = projectMap(x, z, 0.19 + height / 2)
  const base = projectMap(x, z, 0.19)
  for (const [name, points] of Object.entries(plan.paths)) {
    const path = new T.CatmullRomCurve3(points.map(([x, z]) => new T.Vector3(x, 0, z)))
    const clear = path.getSpacedPoints(150).every(({ x, z }) => {
      const person = projectMap(x, z, 0.165 + 0.91 * 1.31)
      const dx = person.x - board.x, dy = person.y - board.y
      // Nearer walkers must miss the sign's centre. Farther ones must
      // clear its entire hit area, even at the small-screen minimum size.
      if (projectMap(x, z, 0.165).y > base.y) return Math.hypot(dx, dy) > 1.8
      const w = Math.max(width, plan.width * 0.0325)
      return Math.abs(dx) > w / 2 || Math.abs(dy) > (height * w) / width / 2
    })
    expect(clear, name).toBe(true)
  }
})

it('南岸固定在实际桥头，所有院落远离河道和公园步道', () => {
  const { turn, length, x, z } = southBridge
  const lens = valley
  const lots = hillside.plots
  expect(gatePin(lens)).toEqual(townPoint({ ...entrance, y: groundHeight(entrance.x, entrance.z) + 4 }, lens))
  const river = southRiver(lens)
  expect(river.walk.at(-1).x).toBeCloseTo(river.end.x)
  expect(river.walk.at(-1).z).toBeCloseTo(river.end.z)
  for (const delta of [-length / 2, length / 2]) {
    const pt = townPoint(delta < 0 ? river.start : river.end, lens)
    const projected = projectMap(x + Math.sin(turn) * delta, z + Math.cos(turn) * delta, 0.155)
    expect(pt.x).toBeCloseTo(projected.x, 4)
    expect(pt.y).toBeCloseTo(projected.y, 4)
  }
  expect(lots.filter((lot) => river.wet(lot, 8))).toEqual([])
  const { walks } = surveyDistrict()
  const edges = lots.flatMap(siteBoundary).map((p) => {
    const q = townPoint(p)
    const d = (q.y + 0.155 * Math.cos(plan.pitch)) / Math.sin(plan.pitch)
    return {
      x: q.x * Math.cos(plan.yaw) + d * Math.sin(plan.yaw),
      z: d * Math.cos(plan.yaw) - q.x * Math.sin(plan.yaw),
    }
  })
  for (const [line, width] of walks) {
    const samples = line.getSpacedPoints(Math.ceil(line.getLength() * 5))
    const nearby = samples.filter((p) => p.z > 37)
    for (const q of nearby) {
      if (edges.some((p) => Math.abs(p.z - q.z) < width + 1 && Math.hypot(p.x - q.x, p.z - q.z) < width / 2 + 0.4))
        throw new Error('南桥住宅与公园步道相交 ' + q.toArray())
    }
  }
})

it('keeps every outer home on dry, walkable land free of vegetation, props and other buildings', () => {
  const { parkRoot: garden, walks, lots } = surveyDistrict()
  // The pavilion is circular, its rectangular bounds overlap the east path.
  const theater = plan.sites.theater
  const radius = Math.max(pavilion.eave * theater.scale, pavilion.base * theater.scale + pavilion.apron)
  lots.theater.removeFromParent()
  const paths = walks.map(([path, w]) => ({ points: path.getSpacedPoints(Math.ceil(path.getLength() * 8)), r: w / 2 }))
  const obstacles = []
  garden.updateMatrixWorld(true)
  garden.traverse((mesh) => {
    if (!mesh.isMesh) return
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    const box = mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
    if (box.max.y >= 0.18) obstacles.push({ mesh, box })
  })
  const conflicts = []
  const sites = []
  const forward = new T.Vector3(Math.sin(plan.yaw), 0, Math.cos(plan.yaw))
  for (const region of residentialAreas) {
    const { area, plots, town, lens, scale } = region
    const reach = Math.min(
      ...paths.map(
        ({ points, r }) => Math.min(...points.map((p) => Math.hypot(p.x - area.gateX, p.z - area.gateZ))) - r,
      ),
    )
    expect(reach).toBeLessThan(0)
    const { reserved } = parkSurroundings(region)
    expect(reserved(region.paths[0][0], 0)).toBe(true)
    for (const plot of plots) {
      const { x, z } = town(plot)
      const lot = plot.lot
      const turn = plot.yaw + plan.yaw - streetYaw
      for (const p of siteBoundary(plot)) {
        const q = townPoint(p, lens)
        const back = pointAt(lens, q.x, q.y, p.y)
        expect(back.x).toBeCloseTo(p.x, 6)
        expect(back.z).toBeCloseTo(p.z, 6)
        expect(reserved(p, 0.9)).toBe(false)
        expect(Math.abs(q.x)).toBeLessThan(64)
        expect(Math.abs(q.y)).toBeLessThan(48)
      }
      const local = new T.Matrix4().makeRotationY(-turn).multiply(new T.Matrix4().makeTranslation(-x, 0, -z))
      const bounds = new T.Box3(
        new T.Vector3(-6.05 * scale, 0.18, -6.05 * scale),
        new T.Vector3(6.05 * scale, 30, 6.05 * scale),
      )
      const walk = new T.Box3(new T.Vector3(-scale, 0.19, 5.93 * scale), new T.Vector3(scale, 2.7, 11.45 * scale))
      const gap = (p) => {
        const dx = p.x - x,
          dz = p.z - z
        if (Math.abs(dx) > 8 || Math.abs(dz) > 8) return Infinity
        return bounds.distanceToPoint(new T.Vector3(p.x, 1, p.z).applyMatrix4(local))
      }
      const podium = new T.Vector3(theater.x, 0.22, theater.z).applyMatrix4(local)
      expect(Math.min(walk.distanceToPoint(podium), bounds.distanceToPoint(podium))).toBeGreaterThan(radius)
      const roads = Math.min(...paths.map(({ points, r }) => Math.min(...points.map(gap)) - r))
      const bank = Math.min(...riverStations.map((p) => gap(p) - p.r))
      if (roads < 0.3 || bank < 0.96) conflicts.push({ lot, roads, bank })
      for (const other of sites) {
        if (area !== other.area && Math.hypot(x - other.x, z - other.z) < 8.57 * (scale + other.scale))
          conflicts.push([lot, other.lot])
      }
      sites.push({ area, lot, x, z, scale })
      for (const { mesh, box } of obstacles) {
        const world = new T.Vector3().setFromMatrixPosition(mesh.matrixWorld)
        if (mesh.geometry.type === 'CylinderGeometry' && world.y > 1 && Math.hypot(world.x - x, world.z - z) < 9) {
          for (let h = 0; h < world.y; h += 0.27) {
            const flat = world
              .clone()
              .addScaledVector(forward, -h / Math.tan(plan.pitch))
              .applyMatrix4(local)
            flat.y = 1
            if (walk.distanceToPoint(flat) < 0.1 || bounds.distanceToPoint(flat) < 0.1) {
              conflicts.push([lot, 'obscured lamp', world.x, world.z])
              break
            }
          }
        }
        if (box.min.x > x + 2 || box.max.x < x - 2 || box.min.z > z + 2 || box.max.z < z - 2) continue
        const object = mesh.geometry.boundingBox.clone().applyMatrix4(local.clone().multiply(mesh.matrixWorld))
        if (object.intersectsBox(bounds) || object.intersectsBox(walk))
          conflicts.push([lot, mesh.geometry.type, world.toArray().map((v) => +v.toFixed(2))])
      }
    }
  }
  expect(sites).toHaveLength(288)
  expect(conflicts).toEqual([])
})
