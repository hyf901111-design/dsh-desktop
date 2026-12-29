import { expect, it } from 'vitest'
import { Floors } from '../packages/digital-efund/src/floors'
import { capacity, floorOf, occupiedFloors, onFloor, type Identity } from '../packages/digital-efund/src/identity'
import { desks, homeDesks, meetingPlaces, visitorPlaces, clearance, distance, places } from '../packages/digital-efund/src/layout'
import { findPath } from '../packages/digital-efund/src/routes'
import { automaticDesks, deskIds, deskLabel, floorCapacity, officeRows } from '../packages/digital-efund/tools/seating.mjs'

const person = (id:string, deskId:string, floor:number): Identity =>
  ({id, name:'同名', owner:'同名', character:'athena', mine:false, deskId, floor})

it('keeps existing pins and inserts the missing column between the planter and the window desks', () => {
  expect(officeRows.map(row => row.length)).toEqual([6,6,6,6,6,6,4])
  const seats = new Map(desks.map(d => [d.id,d]))
  const extra = officeRows.map(row => row.at(-4)!)
  expect(extra.map(deskLabel)).toEqual(['A11','A12','B11','B12','C11','C12','D04'])
  expect(new Set(extra.map(id => seats.get(id)!.x)).size).toBe(1)
  for (const row of officeRows) {
    const xs = row.map(id => seats.get(id)!.x)
    expect(xs).toEqual([...xs].sort((a,b) => a-b))
  }
  for (let i=0;i<33;i++) {
    expect(deskLabel('d'+i)).toBe('ABCD'[Math.floor(i/10)] + String(1 + i%10).padStart(2,'0'))
  }
})

it('maps each of the 41 work seats, including the separate office, to a navigable real chair', () => {
  expect(desks).toHaveLength(41)
  expect(desks.map(d => d.id)).toEqual(deskIds)
  expect(homeDesks.map(d => d.id)).toEqual(automaticDesks)
  expect(new Set(deskIds.map(deskLabel)).size).toBe(desks.length)
  expect(capacity).toBe(floorCapacity)
  for (const desk of desks) {
    const floors = new Floors()
    floors.assign([person('one',desk.id,1)], '', new Set())
    const worker = floors.visible.workers[0]!
    expect(worker.desk).toBe(desk)
    expect(worker.place).toBe(desk)
    expect(findPath(desk,meetingPlaces[0]!),desk.id).toBeTruthy()
    expect(findPath(meetingPlaces[0]!,desk),desk.id).toBeTruthy()
  }
})

it('refreshes a moved desk even when the participants stay the same and navigates sparse floors', () => {
  const floors = new Floors()
  const team = [person('a','d0',1),person('b','d4',3),person('c','d1',1)]
  expect(occupiedFloors(team)).toEqual([1,3])
  expect(occupiedFloors([])).toEqual([])
  expect(floorOf(team,1)).toBe(3)
  const visible = () => team.filter((_, i) => floorOf(team,i) === 1)
  floors.assign(visible(),'a',new Set())
  expect(floors.visible.workers.map(w => w.desk.id)).toEqual(['d0','d1'])
  team[0]!.deskId = 'director'
  floors.assign(visible(),'a',new Set())
  expect(floors.visible.workers.map(w => w.desk.id)).toEqual(['director','d1'])
  expect(floors.visible.workers[0]?.focus).toBe(true)
  const legacy = Array.from({length:18}, (_,i) => ({...team[0]!, id:String(i), floor:undefined, deskId:undefined}))
  expect(occupiedFloors(legacy)).toEqual([1,2])
})

it.each([
  { group:'existing seats', end:['d6','d23','d27','d15','d2','d3','d25'] },
  { group:'all seven added seats', end:['d33','d34','d35','d36','d37','d38','d39'] },
])('brings an entire floor to a meeting and back to its configured desks ($group)', ({end}) => {
  const floors = new Floors()
  const ids = ['director','d32','d31','d30','d24','d19','d14','d9','d4','d11',...end]
  floors.assign(ids.map((desk,i) => person('p'+i,desk,1)),'',new Set())
  const life = floors.visible
  const attending = life.workers.map(w => w.index)
  const cue = {id:'configured',attending,voices:attending}
  life.direct({...cue,stage:'discussion'})
  for (let step=0;step<1900;step++) {
    life.advance(0.1)
    if (life.meeting?.phase==='meeting') life.direct({...cue,stage:'done'})
    if (life.meeting?.phase==='complete') break
  }
  expect(life.meeting?.phase).toBe('complete')
  expect(life.workers.map(w=>w.place.id)).toEqual(ids)
},15000)

it.each([18, 41])('keeps all %i colleagues on one floor, including meeting participants at their own desks', count => {
  const floors = new Floors()
  const team = automaticDesks.slice(0, count).map((id, i) => person('agent-'+i,id,1))
  expect(team).toHaveLength(count)
  expect(occupiedFloors(team)).toEqual([1])
  floors.assign(team, '', new Set())
  const life = floors.visible
  const attending = life.workers.map(w => w.index)
  const cue = {id:'single-office',attending,voices:[count-1]}
  life.direct({...cue,stage:'discussion'})
  let heard = false, gathered = false
  for (let step=0;step<2400;step++) {
    life.advance(.1)
    const meeting = life.meeting!
    if (meeting.speaker?.index === count-1) heard = true
    if (!gathered && meeting.phase === 'meeting') {
      gathered = true
      expect(meeting.progress().present).toHaveLength(count)
      expect(new Set(life.workers.map(w => w.place.id)).size).toBe(count)
      expect(life.workers.slice(meetingPlaces.length).every(w => w.place === w.desk)).toBe(true)
      life.direct({...cue,stage:'done'})
    }
    if (meeting.phase === 'complete') break
  }
  expect(gathered).toBe(true)
  expect(heard).toBe(true)
  expect(life.meeting?.phase).toBe('complete')
  expect(life.workers.map(w => w.place.id)).toEqual(team.map(p => p.deskId))
},15000)

it('未指定工位的来访者站在可通行的公共区域，满员时自己仍可到访、聚焦', () => {
  const floors = new Floors()
  const pinned = deskIds.map(id => person(id,id,1))
  const visitors = Array.from({length:visitorPlaces.length + 2}, (_,i) => ({
    ...person('guest'+i,'',1),visiting:true,deskId:undefined,mine:i===visitorPlaces.length+1
  }))
  const visible = onFloor([...pinned,...visitors],1)
  expect(visible.filter(p=>p.mine)).toHaveLength(1)
  expect(visible.map(p=>p.deskId).filter(Boolean)).toEqual(deskIds)
  floors.assign(visible,visitors.at(-1)!.id,new Set())
  const guests = floors.visible.workers.slice(desks.length)
  expect(guests.map(w=>w.place)).toEqual(visitorPlaces)
  expect(guests.at(-1)!.focus).toBe(true)
  for (const spot of visitorPlaces) {
    expect(spot.kind).toBe('visit')
    expect(spot.seat).toBe(0)
    expect(clearance(spot.x,spot.z)).toBeGreaterThan(.42)
    const other = visitorPlaces.filter(p=>p!==spot)
    expect(Math.min(...other.map(p=>distance(p,spot)))).toBeGreaterThan(1.1)
    expect(Math.min(...places.map(p=>distance(p,spot)))).toBeGreaterThan(.91)
    expect(findPath(spot,meetingPlaces[0]!,other)).toBeTruthy()
  }
})
