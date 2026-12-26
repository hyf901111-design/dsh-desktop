import { expect, it } from 'vitest'
import { combineSeats } from '../services/messaging/digital-office.js'
import { floorCapacity, venuePlans } from '../packages/digital-efund/tools/seating.mjs'
import { scope } from '../packages/digital-efund/tools/ework.mjs'

for (const venue of ['office','mcdonalds','theater']) {
  it('merges shared groups without duplicate people or overlapping reserved seats in ' + venue, () => {
    const plan = venuePlans[venue]
    const group = (name) => plan.automaticDesks.map((deskId, i) =>
      ({ userId: i === 1 ? 'both' : name+i, floor:1, deskId, fixed:i === 0 }))
    const first = group('a'), second = group('b')
    second[1].fixed = true
    second[1].deskId = plan.automaticDesks[3]
    const seats = combineSeats([...first,...second],venue)
    expect(seats.length).toBe(2*floorCapacity-1)
    expect(new Set(seats.map(s=>s.userId)).size).toBe(seats.length)
    expect(new Set(seats.map(s=>s.floor+'/'+s.deskId)).size).toBe(seats.length)
    expect(seats.filter(s=>s.floor===1)).toHaveLength(floorCapacity)
    expect(seats.find(s=>s.userId==='a0')).toMatchObject({floor:1,deskId:first[0].deskId})
    expect(seats.find(s=>s.userId==='both')).toMatchObject({floor:1,deskId:second[1].deskId})
    expect(seats.every(s=>plan.deskIds.includes(s.deskId))).toBe(true)
  })
}

it('checks direct shared organizations and the selected seat even with stale chat data', () => {
  const orgs = [{id:'east',name:'东区'},{id:'west',name:'西区'}]
  const self = { id:'me', name:'本人', organizationIds:['east','west'] }
  const contacts = ['east','west','unrelated','missing'].map(id=>({id,name:id,organizationIds:[id]}))
  const contactAssistants = contacts.map(c=>({ownerId:c.id,name:c.name,character:'athena'}))
  const plan = venuePlans.theater
  const seats = ['east','west','unrelated'].map((userId,i)=>({ userId, floor:1, deskId:plan.deskIds[i] }))
  const presence = {venue:'office',revision:2,allowed:['office','theater']}
  const digitalOffice = {id:'main',name:'主办公区',organizationId:'east',layout:plan.layout,seats,presence}
  const directory = { self, organizations:orgs, contacts, contactAssistants, digitalOffice }
  const roster = () => scope(directory,{name:'自己',character:'athena'},'me','theater')
  expect(roster().agents.map(a=>a.id)).toEqual(['east','west'])
  self.organizationIds = ['east']
  expect(roster).toThrow(/组织/)
  self.organizationIds.push('west')
  seats.push({userId:'me',floor:1,deskId:plan.deskIds[3]})
  expect(roster).toThrow(/场景/)
  presence.venue = 'theater'
  expect(roster().agents.map(a=>a.id)).toEqual(['me','east','west'])
  presence.allowed = ['office']
  expect(roster).toThrow(/场景/)
})
