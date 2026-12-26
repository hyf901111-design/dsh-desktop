import { expect, it } from 'vitest'
import { Floors } from '../packages/digital-efund/src/floors'
import { capacity, floorOf, occupiedFloors, type Identity } from '../packages/digital-efund/src/identity'
import { desks, homeDesks, meetingPlaces } from '../packages/digital-efund/src/layout'
import { findPath } from '../packages/digital-efund/src/routes'
import { automaticDesks, deskIds, deskLabel, floorCapacity } from '../packages/digital-efund/tools/seating.mjs'

const person = (id:string, deskId:string, floor:number): Identity =>
  ({id, name:'同名', owner:'同名', character:'athena', mine:false, deskId, floor})

it('maps each of the 34 work seats, including the separate office, to a navigable real chair', () => {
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

it('brings an entire assigned floor to a meeting and back to the configured desks', () => {
  const floors = new Floors()
  const ids = ['director','d32','d31','d30','d24','d19','d14','d9','d4','d11','d6','d23','d27','d15','d2','d3','d25']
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
