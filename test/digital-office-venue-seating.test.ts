import { expect, it } from 'vitest'
import { Floors } from '../packages/digital-efund/src/floors'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import { libraryPlan } from '../packages/digital-efund/src/library-plan'
import { auditorium, centralSeat, theaterPlan } from '../packages/digital-efund/src/theater-plan'
import { deskLabel, floorCapacity, venuePlans } from '../packages/digital-efund/tools/seating.mjs'

it('uses every dining seat, without treating the counter, terrace or discussion area as home seats', () => {
  const plan = venuePlans.mcdonalds
  expect(plan.deskIds).toHaveLength(28)
  expect(plan.deskIds).toEqual(restaurantPlan.places.filter(p => p.kind === 'work' && p.activity === 'dine').map(p => p.id))
})

it('keeps the cinema entry and the central viewer seat free', () => {
  const plan = venuePlans.theater
  expect(plan.deskIds).toHaveLength(53)
  expect(plan.deskIds).toEqual(auditorium.filter(p => p !== centralSeat).map(p => p.id))
  expect(plan.deskIds).not.toContain('cinema-entry')
})

for (const [venue, scene] of [['mcdonalds', restaurantPlan], ['theater', theaterPlan], ['library', libraryPlan]] as const) {
  it('matches the 3D plan, home seats and seat names for ' + venue, () => {
    const plan = venuePlans[venue]
    expect(plan.automaticDesks).toHaveLength(floorCapacity)
    expect(plan.automaticDesks).toEqual(scene.homeDesks.map(p => p.id))
    expect(new Set(plan.deskIds.map(deskLabel)).size).toBe(plan.deskIds.length)
    for (const id of plan.deskIds) {
      const floors = new Floors(scene)
      floors.assign([{ id:'a', name:'测试', owner:'测试', mine:false, character:'athena', deskId:id, floor:1 }], '', new Set())
      const worker = floors.visible.workers[0]!
      expect(worker.desk, id).toBe(scene.byId.get(id))
      expect(worker.place, id).toBe(scene.byId.get(id))
    }
  })
}
