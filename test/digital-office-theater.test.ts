import { expect, it } from 'vitest'
import { OfficeLife } from '../packages/digital-efund/src/life'
import { officePlan } from '../packages/digital-efund/src/layout'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import {
  auditorium,
  columns,
  rows,
  centralSeat,
  floorHeight,
  landing,
  lectern,
  presenter,
  levelAt,
  theaterPlan,
} from '../packages/digital-efund/src/theater-plan'
import { findPath } from '../packages/digital-efund/src/routes'

const seeds = Array.from({ length: 17 }, (_, i) => i * 3467)
it('shows matching audience poses to both owners across entry, a walk, roster changes, handoff and departure', () => {
  const show = (ids: string[], mine: string) => {
    const life = new OfficeLife(ids.map(id => id.charCodeAt(0)), theaterPlan,
      ids.map(id => id === 'a' ? 'cinema-2-6' : id === 'b' ? 'cinema-1-3' : 'cinema-0-1'))
    life.enterTheater(ids.indexOf(mine), mine)
    return {
      life, ids,
      actor: (id: string) => life.workers[ids.indexOf(id)]!,
      sync(seats: { id: string; seat: string; moving: boolean }[], host?: string, walk = false) {
        life.observeSeats(ids, seats, host, walk)
      },
    }
  }
  const a = show(['a', 'b'], 'a'), b = show(['b', 'a'], 'b')
  const same = (other = b) => {
    for (const id of ['a', 'b']) {
      const { x, z, seat } = a.actor(id).pose
      expect(other.actor(id).pose).toMatchObject({ x, z, seat })
      expect(other.actor(id).destination).toBe(a.actor(id).destination)
    }
  }
  a.sync([])
  b.sync([])
  same()
  expect(a.life.takeSeat(centralSeat)).toBe(true)
  const first = { id: 'a', seat: centralSeat.id, moving: true }
  a.sync([first], undefined, true)
  b.sync([first], undefined, true)
  expect(b.actor('a').journey?.to).toBe(centralSeat)
  for (let i = 0; i < 12; i++) {
    a.life.advance(.1)
    b.life.advance(.1)
  }
  same()
  advance(a.life, () => !a.actor('a').journey)
  first.moving = false
  b.sync([first])
  same()
  const newcomer = show(['c','b','a'], 'c')
  newcomer.sync([first])
  same(newcomer)
  const second = { id: 'b', seat: 'cinema-2-6', moving: false }
  a.sync([first, second])
  b.sync([second, first])
  same()
  expect(b.actor('b').place).toBe(a.actor('a').desk)
  expect(a.life.takeStage()).toBe(true)
  advance(a.life, () => !a.actor('a').journey)
  b.life.observeStage(1)
  a.sync([second], 'a')
  b.sync([second], 'a')
  same()
  expect(b.actor('a').place).toBe(presenter)
  a.life.leaveStage()
  b.life.observeStage(-1)
  for (const room of [a,b]) room.sync([second])
  same()
  expect(a.actor('a').place).not.toBe(a.actor('b').place)
  for (const room of [a,b]) room.sync([])
  same()
  expect(a.actor('a').place).toBe(a.actor('a').desk)
  expect(a.actor('b').place).toBe(a.actor('b').desk)
})

it('resolves a reallocated default chair identically with opposite roster orders and no invented avatars', () => {
  const claims = [{ id: 'a', seat: 'cinema-1-2', moving: false }, { id: 'absent', seat: 'cinema-2-4', moving: true }]
  for (const ids of [['a','b'],['b','a']]) {
    const life = new OfficeLife([1,2], theaterPlan, ids.map(id => id === 'a' ? 'cinema-0-0' : 'cinema-1-2'))
    life.enterTheater(0, ids[0])
    life.observeSeats(ids, claims, undefined, false)
    expect(life.workers[ids.indexOf('a')]!.place.id).toBe('cinema-1-2')
    expect(life.workers[ids.indexOf('b')]!.place.id).not.toBe('cinema-1-2')
    expect(life.workers).toHaveLength(2)
    expect(life.workers.some(w => w.place === centralSeat)).toBe(false)
  }
})
it('leaves every figure a distinct place if a roster refresh fills a previously available house', () => {
  const all = [...theaterPlan.homeDesks, ...theaterPlan.visitorPlaces]
  const ids = all.map(p => p.id)
  const life = new OfficeLife(ids.map((_, i) => i), theaterPlan, all)
  life.enterTheater(0, ids[0])
  const live = theaterPlan.visitorPlaces.map((p,i) => ({ id: p.id, seat: ids[i]!, moving: false }))
  life.observeSeats(ids, live, undefined, false)
  expect(new Set(life.workers.map(w => w.destination.id)).size).toBe(all.length)
  for (const { id, seat } of live) expect(life.workers[ids.indexOf(id)]!.place.id).toBe(seat)
})

it('shows the assigned speaker at the stand, protects the audience seat and returns the stand on handoff',()=>{
  const life=new OfficeLife(seeds,theaterPlan)
  life.enterTheater(1)
  const seated=life.workers[0]!.place
  life.observeStage(0)
  expect(life.workers[0]!.place).toBe(presenter)
  expect(life.viewer?.place).toBe(landing)
  expect(life.takeSeat(seated)).toBe(true)
  advance(life,()=>!life.viewer?.journey)
  life.observeStage(2)
  expect(life.workers[0]!.place).not.toBe(seated)
  expect(life.workers[2]!.place).toBe(presenter)
  expect(life.viewer?.place).toBe(seated)
  expect(new Set(life.workers.map(w=>w.place)).size).toBe(seeds.length)
  life.observeStage(-1)
  expect(life.takeStage()).toBe(true)
  advance(life,()=>!life.viewer?.journey)
  life.leaveStage(seated)
  expect(life.viewer?.place).toBe(seated)
  expect(life.workers.some(w=>w.place===presenter)).toBe(false)
})
function advance(life: OfficeLife, done: () => boolean) {
  for (let i = 0; i < 1550 && !done(); i++) life.advance(0.1)
  expect(done()).toBe(true)
}
it('keeps the same speaker walking through a roster change and eases the hidden part of their journey', () => {
  const initial = new OfficeLife([32, 15], theaterPlan)
  initial.enterTheater(0, 'speaker')
  expect(initial.takeStage()).toBe(true)
  const trip = initial.viewer!.journey!
  const before = initial.viewer!.pose
  for (let i = 0; i < 30; i++) initial.advance(1 / 30)
  const pose = initial.viewer!.pose
  expect(Math.hypot(pose.x - before.x, pose.z - before.z)).toBeGreaterThan(0.1)
  const joined = new OfficeLife([15, 20, 32], theaterPlan)
  joined.enterTheater(2, 'speaker')
  expect(joined.continueView(initial)).toBe(true)
  expect(joined.viewer!.pose).toEqual(pose)
  expect(initial.viewer!.journey).toBeUndefined()
  const elapsed = trip.time
  initial.advance(0.1)
  expect(trip.time).toBe(elapsed)
  for (let i = 0; i < 32; i++) {
    const last = trip.time
    trip.rideWithCamera(0.64)
    expect(trip.time).toBe(last)
    joined.advance(0.02)
    expect(trip.time).toBeGreaterThan(last)
    if (i === 0 || i === 31) expect(trip.time - last).toBeLessThan(0.035)
  }
  expect(trip.time).toBeCloseTo(trip.duration)
  joined.advance(0.03)
  expect(joined.viewer!.place).toBe(presenter)
  const other = new OfficeLife([5, 6], theaterPlan)
  other.enterTheater(1, 'different')
  expect(other.continueView(joined)).toBe(false)
  expect(other.viewer!.place).toBe(landing)
  const back = new OfficeLife([32], theaterPlan)
  back.enterTheater(0, 'speaker')
  expect(back.continueView(joined)).toBe(true)
  expect(back.viewer!.place).toBe(presenter)
  expect(back.viewer!.journey).toBeUndefined()
})
it('walks a new host to the lectern for current spectators but starts late arrivals at the live position', () => {
  const life = new OfficeLife(seeds, theaterPlan)
  life.enterTheater(1)
  const speaker = life.workers[0]!
  life.observeStage(0, true)
  expect(speaker.place).not.toBe(presenter)
  expect(speaker.journey?.to).toBe(presenter)
  life.advance(0.1)
  life.observeStage(0)
  expect(speaker.journey?.time).toBeCloseTo(0.1)
  advance(life, () => !speaker.journey)
  expect(speaker.place).toBe(presenter)
  life.observeStage(2)
  expect(life.workers[2]!.place).toBe(presenter)
  expect(life.viewer!.place).toBe(landing)
})
it('assigns the requested owner, routes them to vacant seats and keeps everyone else seated', () => {
  const life = new OfficeLife(seeds, theaterPlan)
  expect(life.takeSeat(centralSeat)).toBe(false)
  life.enterTheater(-1)
  expect(life.viewer).toBeUndefined()
  life.enterTheater(7)
  const me = life.viewer!
  expect(me).toBe(life.workers[7])
  expect(me.place).toBe(landing)
  expect(life.takeSeat(life.workers[0]!.place)).toBe(false)
  expect(life.takeSeat(officePlan.homeDesks[0]!)).toBe(false)
  const others = life.workers.filter((w) => w !== me)
  const neighbours = others.map((w) => w.place)
  expect(new Set(neighbours).size).toBe(16)
  const vacant = auditorium.filter((p) => !neighbours.includes(p))
  expect(vacant).toHaveLength(38)
  let narrow = Infinity
  for (const p of [centralSeat, ...vacant]) {
    expect(life.takeSeat(p), p.id).toBe(true)
    expect(me.journey).toBeDefined()
    expect(life.takeSeat(centralSeat)).toBe(false)
    life.enterTheater(7)
    advance(life, () => {
      for (const other of others)
        narrow = Math.min(narrow, Math.hypot(other.pose.x - me.pose.x, other.pose.z - me.pose.z))
      return !me.journey
    })
    expect(me.place).toBe(p)
    expect(me.pose.seat).toBe(1)
    expect(floorHeight(me.pose.x, me.pose.z)).toBeCloseTo(levelAt(p.row))
  }
  expect(narrow).toBeGreaterThan(0.65)
  for (let i = 0; i < 880; i++) life.advance(0.1)
  expect(me.place).toBe(vacant.at(-1))
  expect(others.map((w) => w.place)).toEqual(neighbours)
}, 15000)
it('walks the owner up the stage without giving a seat or someone else’s avatar to the speaker', () => {
  const life = new OfficeLife(seeds, theaterPlan)
  expect(life.takeStage()).toBe(false)
  expect(theaterPlan.byId.has(presenter.id)).toBe(false)
  life.enterTheater(7)
  const owner = life.viewer!
  const occupied = life.workers.filter(actor => actor !== owner).map(actor => actor.place)
  for (const from of [landing, ...auditorium.filter(place => !occupied.includes(place))]) {
    if (from !== landing) {
      expect(life.takeSeat(from), from.id).toBe(true)
      advance(life, () => !owner.journey)
    }
    expect(life.takeStage(), from.id).toBe(true)
    expect(life.takeStage()).toBe(false)
    let last = floorHeight(owner.pose.x, owner.pose.z)
    advance(life, () => {
      const {x,z} = owner.pose
      const y = floorHeight(x,z)
      if (Math.abs(last - y) > 0.143) throw Error('stage height changed abruptly')
      last = y
      return !owner.journey
    })
    expect(owner.place).toBe(presenter)
    expect(last).toBeCloseTo(lectern.y)
    expect(owner.pose.seat).toBe(0)
    expect(owner.pose.yaw).toBeCloseTo(lectern.yaw)
  }
  expect(life.workers.filter(actor => actor !== owner).map(actor => actor.place)).toEqual(occupied)
}, 20000)
it('reserves the actual chair on descent and completes the ride without moving other spectators', () => {
  const life = new OfficeLife(seeds, theaterPlan)
  life.enterTheater(0)
  const owner = life.viewer!
  const occupied = life.workers[1]!.place
  const free = auditorium.filter(s => !life.workers.some(w => w.place === s))
  for (const seat of [free[0]!, free.at(-1)!]) {
    expect(life.takeStage()).toBe(true)
    advance(life, () => !owner.journey)
    expect(life.takeSeat(occupied)).toBe(false)
    expect(life.takeSeat(seat)).toBe(true)
    expect(owner.destination).toBe(seat)
    const path = owner.journey!
    path.rideWithCamera(0.78)
    for (let i = 0; i < 10; i++) life.advance(.09)
    expect(owner.journey).toBeUndefined()
    expect(owner.place).toBe(seat)
    expect(life.workers[1]!.place).toBe(occupied)
    expect(life.workers.some(w => w.destination === presenter)).toBe(false)
  }
})
it('curves all six rows toward the screen while retaining the existing seat ids', () => {
  for (let row = 0; row < rows; row++) {
    const seats = auditorium.slice(row * columns, (row + 1) * columns)
    const middle = seats[4]!
    expect(middle.id).toBe('cinema-' + row + '-4')
    for (const seat of [seats[0]!, seats[8]!]) {
      expect(seat.z).toBeLessThan(middle.z - 0.8)
      expect((seat.x - middle.x) * Math.sin(seat.yaw)).toBeLessThan(0)
    }
  }
  expect(centralSeat.id).toBe('cinema-2-4')
})
it('gives every cinema seat a level dismount and a clear path from the aisle', () => {
  expect(auditorium).toHaveLength(54)
  expect(theaterPlan.byId.size).toBe(54)
  for (const p of auditorium) {
    expect(floorHeight(p.x, p.z)).toBeCloseTo(levelAt(p.row))
    expect(floorHeight(p.door.x, p.door.z)).toBeCloseTo(levelAt(p.row))
    const path = findPath(landing, p, [], theaterPlan)
    expect(path, p.id).toBeDefined()
    for (let t = 0; t < path!.length; t += 0.071) {
      const { x, z } = path!.at(t)
      if (theaterPlan.clearance(x, z) < 0.23) throw Error(p.id + ' crosses a seat')
    }
  }
})
it('continues a discussion in the audience without forcing the viewer back to an assigned desk', () => {
  const group = seeds.slice(0, 6)
  const store = new OfficeLife(group, restaurantPlan)
  const cinema = new OfficeLife(group, theaterPlan)
  cinema.enterTheater(5)
  const cue = {
    id: 'review',
    attending: [0, 1, 2, 3, 4, 5],
    voices: [] as number[],
    stage: 'discussion' as const,
  }
  store.direct(cue)
  advance(store, () => store.meeting?.phase === 'meeting')
  const debate = { ...cue, voices: [3, 4] }
  store.direct(debate)
  store.advance(0.1)
  cinema.direct(debate)
  cinema.continueMeeting(store)
  expect(cinema.speaker()?.index).toBe(3)
  expect(cinema.takeSeat(centralSeat)).toBe(true)
  advance(cinema, () => cinema.speaker()?.index === 4)
  expect(cinema.workers.every((w) => w.place.activity === 'watch')).toBe(true)
  advance(cinema, () => !cinema.viewer?.journey)
  expect(cinema.viewer?.place).toBe(centralSeat)
  const office = new OfficeLife(group)
  office.direct(debate)
  office.continueMeeting(cinema)
  advance(office, () => office.meeting?.phase === 'meeting')
  expect(office.speaker()).toBeUndefined()
  cinema.continueMeeting(office)
  cinema.direct({ ...cue, stage: 'done' })
  advance(cinema, () => cinema.meeting?.phase === 'complete')
  expect(cinema.viewer?.place).toBe(centralSeat)
  expect(cinema.workers.every((w) => !w.journey)).toBe(true)
  office.direct({ ...cue, stage: 'done' })
  office.continueMeeting(cinema)
  advance(office, () => office.meeting?.phase === 'complete')
  expect(office.workers.every((w) => !w.journey && w.place === w.desk)).toBe(true)
})
