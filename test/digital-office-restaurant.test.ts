import { expect, it } from 'vitest'
import { OfficeLife } from '../packages/digital-efund/src/life'
import { capacity } from '../packages/digital-efund/src/identity'
import { officePlan } from '../packages/digital-efund/src/layout'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import { findPath } from '../packages/digital-efund/src/routes'

it('maps every dining seat, kiosk and service point to a reachable aisle in the selected venue', () => {
  const plan = restaurantPlan
  expect(plan.homeDesks.length).toBe(capacity)
  expect(new Set(plan.initial).size).toBe(capacity)
  expect(plan.byId.size).toBe(plan.places.length)
  for (const p of plan.places) {
    expect(plan.clearance(p.door.x, p.door.z), p.id).toBeGreaterThan(0.27)
    const goal = plan.byId.get(p.id === 'pickup' ? 'patio' : 'pickup')!
    const path = findPath(p, goal, [], plan)
    expect(path, p.id).toBeDefined()
    for (let d = 0; d < path!.length; d += 0.076) {
      const { x, z } = path!.at(d)
      if (plan.clearance(x, z) < 0.21) throw Error(p.id + ' crosses furniture at ' + x + ', ' + z)
    }
  }
  // A cached cost map must not leak into the room we switch back to.
  for (const layout of [officePlan, restaurantPlan, officePlan]) {
    expect(findPath(layout.homeDesks[0]!, layout.byId.get('m4')!, [], layout)).toBeDefined()
  }
}, 12000)

it.each([3, 12, 17])(
  'gathers and returns %i digital twins around the community table without collisions',
  (count) => {
    const life = new OfficeLife(
      Array.from({ length: count }, (_, i) => (153 + i * 956) % 991),
      restaurantPlan,
    )
    const attending = life.workers.map((w) => w.index)
    const cue = { id: 'session', attending, voices: attending }
    life.direct({ ...cue, stage: 'discussion' })
    let gathered = false
    let distance = Infinity
    for (let step = 0; step < 1720; step++) {
      life.advance(0.1)
      if (life.meeting!.phase === 'meeting' && !gathered) {
        gathered = true
        expect(life.meeting!.progress().present.length).toBe(count)
        life.direct({ ...cue, stage: 'done' })
      }
      for (const [i, w] of life.workers.entries())
        for (const v of life.workers.slice(0, i))
          distance = Math.min(distance, Math.hypot(w.pose.x - v.pose.x, w.pose.z - v.pose.z))
      if (life.meeting!.phase === 'complete') break
    }
    expect(distance).toBeGreaterThan(0.65)
    expect(gathered).toBe(true)
    expect(life.meeting!.phase).toBe('complete')
    expect(life.workers.every((w) => w.place === w.desk)).toBe(true)
  },
  15000,
)

it('carries arrivals and the current speaker through scene changes without replaying earlier replies', () => {
  const seeds = [0, 320, 530, 702, 954, 996]
  const office = new OfficeLife(seeds, officePlan)
  const store = new OfficeLife(seeds, restaurantPlan)
  const next = (area: OfficeLife, ready: () => boolean) => {
    for (let n = 0; n < 1350 && !ready(); n++) area.advance(0.1)
    expect(ready()).toBe(true)
  }
  const cue = {
    id: 'active',
    attending: seeds.map((_, i) => i),
    voices: [] as number[],
    stage: 'discussion' as const,
  }
  office.direct(cue)
  next(office, () => office.meeting!.progress().present.length >= 2)
  const arrived = office.meeting!.progress().present
  expect(arrived.length).toBeLessThan(seeds.length)
  store.direct(cue)
  store.continueMeeting(office)
  expect(store.meeting!.progress().present).toEqual(arrived)
  expect(store.workers.every((worker) => !worker.journey)).toBe(true)
  next(store, () => store.meeting!.phase === 'meeting')

  const debate = { ...cue, voices: [2, 1] }
  store.direct(debate)
  store.advance(0.1)
  expect(store.speaker()?.index).toBe(2)
  office.direct(debate)
  office.continueMeeting(store)
  expect(office.meeting!.phase).toBe('meeting')
  expect(office.workers.map((w) => w.place.id)).toEqual(store.workers.map((w) => w.place.id))
  expect(office.speaker()).toBe(office.workers[2])
  next(office, () => office.speaker()?.index === 1)
  store.continueMeeting(office)
  expect(store.speaker()).toBe(store.workers[1])
  next(store, () => !store.speaker())
  office.continueMeeting(store)
  office.advance(0.1)
  expect(office.speaker()).toBeUndefined()

  office.direct({ ...debate, stage: 'work' })
  next(office, () => office.meeting!.phase === 'returning')
  store.direct({ ...debate, stage: 'work' })
  store.continueMeeting(office)
  next(store, () => store.meeting!.phase === 'working')
  expect(store.workers.every((w) => w.place === w.desk && w.place.activity === 'dine')).toBe(true)
  office.direct({ ...cue, revision: 1 })
  office.continueMeeting(store)
  expect(office.meeting!.phase).toBe('gathering')
  expect(office.meeting!.directive.revision).toBe(1)
}, 15000)
