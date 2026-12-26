import { expect, it } from 'vitest'
import { libraryPlan, readingSeats, stacks } from '../packages/digital-efund/src/library-plan'
import { capacity } from '../packages/digital-efund/src/identity'
import { conference, meetingPlaces } from '../packages/digital-efund/src/layout'
import { findPath } from '../packages/digital-efund/src/routes'
import { OfficeLife } from '../packages/digital-efund/src/life'
import { deskLabel, venuePlans } from '../packages/digital-efund/tools/seating.mjs'
import { knowledgeSharedCategories } from '../src/shared/knowledge-library'

it('matches every reservable reading seat to its admin id and a distinct category to each bookcase', () => {
  expect(libraryPlan.homeDesks).toHaveLength(capacity)
  expect(readingSeats.map(p => p.id)).toEqual(venuePlans.library.deskIds)
  expect(new Set(readingSeats.map(p => deskLabel(p.id))).size).toBe(18)
  expect(libraryPlan.initial).toEqual(venuePlans.library.automaticDesks)
  expect(stacks.map(s => knowledgeSharedCategories[s.category])).toEqual(knowledgeSharedCategories)
  expect(new Set(libraryPlan.initial).size).toBe(capacity)
  const assigned = readingSeats.slice(1).map(s => s.id).reverse()
  const floor = new OfficeLife(assigned.map((_, i) => i * 137), libraryPlan, assigned)
  expect(floor.workers.map(w => w.desk.id)).toEqual(assigned)
  expect(floor.workers.every(w => w.desk.activity === 'study')).toBe(true)
  expect(meetingPlaces.every(p => libraryPlan.byId.get(p.id) === p)).toBe(true)
})

it('keeps paths from the reading areas, display cases and the lounge to the discussion table unobstructed', () => {
  for (const p of libraryPlan.places) {
    expect(libraryPlan.clearance(p.door.x,p.door.z), p.id).toBeGreaterThan(0.225)
    const destination = p === conference[1] ? readingSeats[0]! : conference[1]!
    const route = findPath(p, destination, [], libraryPlan)
    expect(route, p.id).toBeDefined()
    for (let d = 0; d < route!.length; d += 0.067) {
      const {x, z} = route!.at(d)
      if (libraryPlan.clearance(x,z) < 0.21) throw Error(p.id + ' crossed furniture at ' + x + ', ' + z)
    }
  }
})
