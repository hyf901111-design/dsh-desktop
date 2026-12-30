import { expect, it } from 'vitest'
import { Floors, visiblePeople } from '../packages/digital-efund/src/floors'
import { restaurantPlan } from '../packages/digital-efund/src/restaurant-plan'
import { libraryPlan } from '../packages/digital-efund/src/library-plan'
import { auditorium, centralSeat, theaterPlan } from '../packages/digital-efund/src/theater-plan'
import { deskLabel, isCinemaSeat, seatOrder, venuePlans } from '../packages/digital-efund/tools/seating.mjs'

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
  expect(auditorium.every(p => isCinemaSeat(p.id))).toBe(true)
  expect(['cinema-entry', 'cinema-lectern', 'cinema-6-2', 'cinema-0-9', 'd1'].some(isCinemaSeat)).toBe(false)
})

for (const [venue, scene] of [['mcdonalds', restaurantPlan], ['theater', theaterPlan], ['library', libraryPlan]] as const) {
  it('fits every seat and the owner in a full ' + venue + ' without paging', () => {
    const residents = venuePlans[venue].deskIds.map(deskId =>
      ({id:deskId, deskId, name:'成员', owner:'成员', character:'athena', mine:false}))
    const guests = Array.from({length:scene.visitorPlaces.length + 2}, (_, i) =>
      ({id:'guest-'+i, name:'访客', owner:'访客', character:'athena', visiting:true, mine:i === scene.visitorPlaces.length + 1}))
    const all = [...residents, ...guests]
    const shown = visiblePeople(all, venue)
    expect(shown).toHaveLength(residents.length + scene.visitorPlaces.length)
    expect(shown).toContain(guests.at(-1))
    expect(all.length).toBe(shown.length + 2)
    const floors = new Floors(scene)
    floors.assign(shown, '', new Set())
    const spots = floors.visible.workers.map(w => w.place)
    expect(new Set(spots).size).toBe(shown.length)
    expect(spots).not.toContain(centralSeat)
    for (const p of scene.visitorPlaces) {
      expect(scene.clearance(p.x,p.z),p.id).toBeGreaterThan(.32)
      for (const q of spots) if (q !== p)
        expect(Math.hypot(q.x-p.x,q.z-p.z), p.id + ' / ' + q.id).toBeGreaterThan(.9)
    }
  })
  it('matches the 3D plan, home seats and seat names for ' + venue, () => {
    const plan = venuePlans[venue]
    expect(scene.homeDesks).toHaveLength(plan.deskIds.length)
    expect(seatOrder(plan)).toEqual(scene.homeDesks.map(p => p.id))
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
