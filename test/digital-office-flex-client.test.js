import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { scope } from '../packages/digital-efund/tools/ework.mjs'
import { venuePlans } from '../packages/digital-efund/tools/seating.mjs'
import { officeFixture } from './digital-office-fixture'

const interval = 4 * 60_000
const services = []
beforeEach(() => vi.useFakeTimers({ toFake:['setInterval', 'clearInterval'] }))
afterEach(() => {
  for (const service of services.splice(0)) service.dispose()
  vi.useRealTimers()
})

// All requests stop in this in-memory fixture. The directory may also
// change independently of the client to simulate a second signed-in device.
function setup() {
  const f = officeFixture()
  services.push(f.service)
  const state = { revision:3, venue:'office', current:null, enabled:true, free:['d1','d2','director'] }
  const writes = [], reads = []
  const native = f.account.messagingRequest.bind(f.account)
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/desk') {
      const body = JSON.parse(init.body)
      writes.push(body)
      if (init.method !== 'POST' || new Headers(init.headers).has('authorization')) throw Error('Bad transport')
      if (state.onWrite) return state.onWrite(body)
      if (!state.enabled || state.venue !== 'office') return Response.json({}, {status:403})
      if (body.revision !== state.revision || (body.renew && body.deskId !== state.current))
        return Response.json({}, {status:409})
      if (!body.renew) {
        state.current = body.deskId
        state.revision++
      }
      return Response.json({ok:true})
    }
    const result = await native(path, init)
    if (path !== '/directory') return result
    const headers = new Headers(init.headers)
    reads.push(headers.get('x-ework-single-level'))
    const venue = headers.get('x-ework-digital-venue') ?? 'office'
    const current = state.current
    const atOffice = venue === 'office' && state.venue === venue
    const flex = atOffice && state.enabled ? {
      available:state.free.filter(id => id !== current), ...(current && {current}), private:'hidden',
    } : undefined
    const digitalOffice = {
      id:'floor', name:'演练区', layout:venuePlans[venue].layout, organizationId:'same',
      presence:{venue:state.venue, revision:state.revision, allowed:['office','library'], flex},
      seats:atOffice && current ? [{userId:'reader',floor:1,deskId:current}] : [],
      visitors:atOffice && !current ? ['reader'] : [],
    }
    return Response.json({ ...await result.json(), digitalOffice })
  }
  const request = data => f.request({officeSession:'current', ...data})
  const attach = async () => (await request({action:'attach'})).body
  const choose = (version, deskId, extra) => request({action:'set-desk', version, deskId, ...extra})
  const release = extra => f.request({action:'release-desk', ...extra})
  return { f, state, writes, reads, request, attach, choose, release }
}

it('validates office vacancies and the matching seat, without exposing extra directory fields', () => {
  const self = {id:'self', name:'甲'}
  const digitalOffice = {
    id:'a',name:'办公区',organizationId:'org',layout:'efund-v1',
    seats:[{userId:'self',floor:1,deskId:'d3'},{userId:'peer',floor:1,deskId:'d4'}],
  }
  function view(flex, name='易方达', revision=1) {
    const presence={venue:'office',revision,allowed:['office'],flex}
    return scope({self,organizations:[{id:'org',name}],digitalOffice:{...digitalOffice,presence}},null,'self')
  }
  const valid = {available:['d2'],current:'d3'}
  expect(view({...valid,otherUser:'peer'}).presence.flex).toEqual(valid)
  expect(view(undefined).presence.flex).toBeUndefined()
  expect(() => view(valid,'其他组织')).toThrow()
  expect(() => view(valid,'易方达',0)).toThrow()
  for (const available of [['d3'],['d4'],['d1','d1'],['d99'],['reading-a1'],null])
    expect(() => view({available,current:'d3'})).toThrow()
  expect(() => view({...valid,current:'d0'})).toThrow()
  expect(() => view({available:[]})).toThrow()
})

it('uses the bound scope, trusted revision and committed directory to sit, change desks and stand', async () => {
  const {request,attach,choose,writes,reads} = setup()
  const first = await attach()
  expect(first.presence.flex).toEqual({available:['d1','d2','director']})
  expect((await choose(first.version,'d2',{officeSession:'other'})).status).toBe(409)
  expect((await choose(first.version,'d2',{fromVenue:'library'})).status).toBe(409)
  expect((await choose(first.version,'d9')).status).toBe(409)
  expect((await choose(first.version,null)).status).toBe(409)
  expect((await choose(first.version,'d2',{renew:true})).status).toBe(400)
  expect(writes).toEqual([])
  const picked = await choose(first.version,'d1',{org:'other',area:'other',revision:9,userId:'other'})
  expect(picked.status).toBe(200)
  expect(writes).toEqual([{org:'same',area:'floor',revision:3,deskId:'d1'}])
  expect(picked.body.presence).toMatchObject({revision:4,flex:{current:'d1',available:['d2','director']}})
  expect(picked.body.agents).toMatchObject([{id:'reader',mine:true,deskId:'d1'}])
  expect(picked.body.version).not.toBe(first.version)
  expect(picked.body.changed).toBeGreaterThan(first.changed)
  const moved = await choose(picked.body.version,'director')
  expect(moved.body.version).not.toBe(picked.body.version)
  expect(moved.body.changed).toBeGreaterThan(picked.body.changed)
  expect((await choose(picked.body.version,null)).status).toBe(409)
  expect(writes).toHaveLength(2)
  expect((await request({action:'status',changed:picked.body.changed})).body).toMatchObject(moved.body)
  const left = await choose(moved.body.version,null)
  expect(left.status).toBe(200)
  expect(left.body.presence.flex.current).toBeUndefined()
  expect(left.body.agents[0].visiting).toBe(true)
  expect(writes.at(-1)).toEqual({org:'same',area:'floor',revision:5,deskId:null})
  expect(reads).toEqual(['1','1','1','1'])
  await vi.advanceTimersByTimeAsync(3*interval)
  expect(writes).toHaveLength(3)
})

it('keeps an older directory usable and refreshes a contested choice without a second write', async () => {
  const {state,request,attach,choose,writes} = setup()
  state.enabled = false
  const old = await attach()
  expect(old.presence.flex).toBeUndefined()
  expect((await choose(old.version,'d1')).status).toBe(403)
  expect(writes).toHaveLength(0)
  state.enabled = true
  const first = (await request({action:'refresh'})).body
  expect(first.version).not.toBe(old.version)
  state.onWrite = () => {
    state.free = ['d2']
    return Response.json({}, {status:409})
  }
  expect(await choose(first.version,'d1')).toMatchObject({status:409,body:{error:expect.stringContaining('重新选择')}})
  const fresh = (await request({action:'status',changed:first.changed})).body
  expect(fresh.presence.flex).toEqual({available:['d2']})
  expect((await choose(fresh.version,'d1')).status).toBe(409)
  expect(writes).toHaveLength(1)
})

it('renews only a locally claimed desk at four minute intervals while no scene is mounted', async () => {
  const {state,attach,choose,writes,release} = setup()
  state.current = 'd1'
  const remote = await attach()
  expect((await release()).body.released).toBe(false)
  await vi.advanceTimersByTimeAsync(2*interval)
  expect(writes).toHaveLength(0)
  const local = await choose(remote.version,'d2')
  await vi.advanceTimersByTimeAsync(interval - 1)
  expect(writes).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(interval+1)
  const renewal = {deskId:'d2',revision:4,area:'floor',org:'same',renew:true}
  expect(writes.slice(1)).toEqual([renewal,renewal])
  expect((await release({officeSession:'other'})).body.released).toBe(false)
  expect((await release({version:remote.version})).body.released).toBe(false)
  expect((await release({version:local.body.version})).body.released).toBe(true)
  expect((await release()).body.released).toBe(false)
  expect(writes.at(-1)).toEqual({deskId:null,revision:4,area:'floor',org:'same'})
  await vi.advanceTimersByTimeAsync(4*interval)
  expect(writes).toHaveLength(4)
})

it.each(['other-device','rejected','revoked','venue','logout','dispose'])('stops renewing after %s', async reason => {
  const {f,state,request,attach,choose,writes,release} = setup()
  const local = await choose((await attach()).version,'d1')
  if (reason === 'logout') f.switch()
  if (reason === 'dispose') f.service.dispose()
  if (reason === 'revoked') {
    state.enabled = false
    await request({action:'refresh'})
  }
  if (reason === 'venue') {
    state.venue = 'library'
    await request({action:'refresh',venue:'library'})
  }
  if (reason === 'other-device' || reason === 'rejected') {
    state.revision++
    if (reason === 'other-device') await request({action:'refresh'})
  }
  await vi.advanceTimersByTimeAsync(5*interval)
  if (reason === 'rejected') {
    expect(writes.slice(1)).toEqual([{deskId:'d1',revision:4,area:'floor',org:'same',renew:true}])
    const fresh = await request({action:'status',changed:local.body.changed})
    expect(fresh.body.presence.revision).toBe(5)
  } else if (reason === 'dispose') {
    expect(writes.slice(1)).toEqual([{deskId:null,revision:4,area:'floor',org:'same'}])
  } else expect(writes).toHaveLength(1)
  if (reason !== 'dispose') expect((await release()).body.released).toBe(false)
})

it('releases a pending claim when leaving the map, without racing another claim', async () => {
  const {state,attach,choose,writes,release} = setup()
  const first = await attach()
  let done, started
  const blocked = new Promise(resolve => { done = resolve })
  const pending = new Promise(resolve => { started = resolve })
  state.onWrite = async () => {
    started()
    await blocked
    state.onWrite = undefined
    state.current = 'd1'
    state.revision++
    return Response.json({ok:true})
  }
  const pick = choose(first.version,'d1')
  await pending
  expect((await choose(first.version,'d2')).status).toBe(409)
  const leave = release()
  done()
  expect((await pick).status).toBe(200)
  expect((await leave).body.released).toBe(true)
  expect(writes.map(d => d.deskId)).toEqual(['d1',null])
  await vi.advanceTimersByTimeAsync(2*interval)
  expect(writes).toHaveLength(2)
})
