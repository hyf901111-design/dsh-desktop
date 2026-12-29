import { expect, it } from 'vitest'
import { combineSeats } from '../services/messaging/digital-office.js'
import { arrange, singleLevelPins, venuePlans } from '../packages/digital-efund/tools/seating.mjs'
import { scope } from '../packages/digital-efund/tools/ework.mjs'
import { Office } from '../packages/digital-efund/tools/tasks.mjs'

function managedRoom(overrides) {
  const moves = []
  const account = { venue: 'office', revision: 4, allowed: ['office', 'theater'] }
  const directory = venue => ({
    orgId: 'org', accountId: 'self', area: { id: venue, venue },
    presence: structuredClone(account),
    agents: account.venue === venue ? [{ id: 'self', mine: true }] : [],
  })
  const office = new Office({
    roster: async venue => directory(venue),
    setPresence: async (venue, revision) => {
      moves.push({ venue, revision })
      if (overrides) return overrides(account)
      account.venue = venue
      account.revision++
    },
  }, directory('office'))
  const enter = venue => office.command({ action:'enter-venue', venue, revision: 0, idOfUser:'another' })
  return { account, enter, moves }
}

it('reads the current seat and permission at entry and moves the account only once', async () => {
  const { account, enter, moves } = managedRoom()
  account.revision = 6
  expect((await enter('theater')).agents).toEqual([{ id: 'self', mine: true }])
  expect((await enter('theater')).presence.revision).toBe(7)
  expect((await enter('mcdonalds')).agents).toEqual([])
  await expect(enter('unknown')).rejects.toThrow(/场景无效/)
  expect(moves).toEqual([{ venue: 'theater', revision: 6 }])
})

it('respects a concurrent change of access without retrying or displaying a stale twin', async () => {
  const { enter, moves } = managedRoom(account => {
    account.allowed = ['office']
    account.revision++
    throw Object.assign(new Error('access changed'), { status: 403 })
  })
  const result = await enter('theater')
  expect(result).toMatchObject({ agents: [], area:{venue:'theater'}, presence:{venue:'office', revision:5} })
  expect(moves).toHaveLength(1)
})

it('accepts an already completed move but never overwrites a newer visit from another device', async () => {
  for (const destination of ['theater', 'office']) {
    const { enter, moves } = managedRoom(account => {
      account.venue = destination
      account.revision++
      throw Object.assign(new Error('visit changed'), { status: 409 })
    })
    if (destination === 'office') await expect(enter('theater')).rejects.toThrow('visit changed')
    else expect((await enter('theater')).agents).toEqual([{ id: 'self', mine: true }])
    expect(moves).toHaveLength(1)
  }
})

for (const venue of ['office','mcdonalds','theater','library']) {
  it('projects old ' + venue + ' pins consistently when a first-floor occupant leaves', () => {
    const plan = venuePlans[venue]
    const seat = plan.deskIds[0]
    const area = {layout:plan.layout, seats:[
      {memberId:'old', floor:2, deskId:seat}, {memberId:'fixed', floor:1, deskId:seat},
      {memberId:'other', floor:3, deskId:plan.deskIds[1]},
    ]}
    const pins = singleLevelPins(area.seats, plan)
    expect(pins.map(s=>s.floor)).toEqual([1,1,1])
    expect(new Set(pins.map(s=>s.deskId)).size).toBe(3)
    expect(pins.find(s=>s.memberId==='fixed').deskId).toBe(seat)
    const guests = area.seats.map(s=>({membershipId:s.memberId, id:s.memberId, available:true}))
    const desk = members => arrange(area,members).find(s=>s.memberId==='old').deskId
    expect(desk(guests)).toBe(desk([guests[0]]))
    expect(desk(guests)).not.toBe(seat)
    expect(area.seats[0].floor).toBe(2)
  })

  it('merges shared groups without duplicate people or overlapping reserved seats in ' + venue, () => {
    const plan = venuePlans[venue]
    const group = (name) => plan.automaticDesks.slice(0,17).map((deskId, i) =>
      ({ userId: i === 1 ? 'both' : name+i, floor:1, deskId, fixed:i === 0 }))
    const first = group('a'), second = group('b')
    second[1].fixed = true
    second[1].deskId = plan.automaticDesks[3]
    const seats = combineSeats([...first,...second],venue)
    if (venue === 'office') {
      expect(seats).toEqual([
        {userId:'a0',floor:1,deskId:first[0].deskId},
        {userId:'both',floor:1,deskId:second[1].deskId},
      ])
    } else expect(seats.length).toBe(Math.min(first.length+second.length-1, plan.deskIds.length))
    expect(new Set(seats.map(s=>s.userId)).size).toBe(seats.length)
    expect(new Set(seats.map(s=>s.floor+'/'+s.deskId)).size).toBe(seats.length)
    expect(seats.every(s=>s.floor===1)).toBe(true)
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
  expect(roster().agents).toEqual([])
  self.organizationIds = ['east']
  expect(roster).toThrow(/组织/)
  self.organizationIds.push('west')
  seats.push({userId:'me',floor:1,deskId:plan.deskIds[3]})
  expect(roster).toThrow(/场景/)
  presence.venue = 'theater'
  expect(roster().agents.map(a=>a.id)).toEqual(['me'])
  // Keep a deliberately stale union of contacts and seats. Neither side of
  // the transport may broaden a selection made by this signed-in account.
  presence.theaters=orgs.map(({id})=>({org:id,area:'main'}))
  const room = org=>scope(directory,{name:'自己',character:'athena'},'me','theater',org)
  expect(()=>room('west')).toThrow(/组织/)
  digitalOffice.theaterOrg = presence.theaterOrg = 'east'
  expect(room('east').agents.map(a=>a.id)).toEqual(['me','east'])
  expect(()=>room('west')).toThrow(/组织/)
  digitalOffice.theaterOrg='west'
  expect(room('west').agents.map(a=>a.id)).toEqual(['me'])
  presence.theaterOrg='west'
  expect(room('west').agents.map(a=>a.id)).toEqual(['me','west'])
  delete digitalOffice.theaterOrg
  presence.allowed = ['office']
  expect(roster).toThrow(/场景/)
})
