import { expect, it } from 'vitest'
import { bounded, building, plan, project, viewLimits, townFraming } from '../packages/digital-efund/src/community'
import framing from '../packages/digital-efund/assets/venues/framing.json'
import { pavilion } from '../packages/digital-efund/src/theater-plan'
import { venues } from '../packages/digital-efund/src/venue-switch'
import { officeFixture } from './digital-office-fixture'

it('places the four shells and interiors on one camera axis and keeps their entrances reachable', () => {
  expect(venues).toHaveLength(4)
  for (const key of venues) {
    const { x, z, turn, scale } = plan.sites[key]
    const frame = framing[key]
    expect(frame.pitch).toBeCloseTo(plan.pitch)
    expect(frame.yaw + turn).toBeCloseTo(plan.yaw)
    const anchor = project(x, z)
    const box = building(key)
    expect(box.width).toBeCloseTo(frame.width * scale)
    expect(Math.abs(box.x - anchor.x)).toBeLessThan(box.width / 6)
    expect(Math.abs(box.y - anchor.y)).toBeLessThan(box.width / 5)
    for (const [width, height] of [
      [340, 790],
      [907, 830],
      [1280, 830],
      [950, 790],
      [1680, 620],
    ] as const) {
      const { entry } = viewLimits(width, height)
      const start = townFraming(height, entry)
      const offset = bounded(start.x, start.y, entry, width, height)
      expect(Math.abs(box.x * entry + offset.x) + (box.width * entry) / 2).toBeLessThan(width / 2 - 8)
      expect(Math.abs(box.y * entry + offset.y)).toBeLessThan(height / 2)
    }
  }
})

it('keeps grass under all four corners after zoom and extreme dragging in either direction', () => {
  for (const [w, h] of [
    [300, 1000],
    [400, 840],
    [950, 790],
    [1680, 620],
    [2440, 550],
  ] as const) {
    const { min, fit, entry, max } = viewLimits(w, h)
    expect(min).toBeLessThanOrEqual(fit)
    expect(max).toBeGreaterThan(fit)
    for (const scale of [min, fit, entry, max])
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const { x, y } = bounded(100000 * sx, 100000 * sy, scale, w, h)
          expect(Math.abs(x) + w / 2).toBeLessThan((plan.width * scale) / 2)
          expect(Math.abs(y) + h / 2).toBeLessThan((plan.height * scale) / 2)
          expect(bounded(x, y, scale, w, h)).toEqual({ x, y })
        }
  }
})

it('shows only enabled twins with a directly shared organization, even with empty Fukai seats', async () => {
  const f = officeFixture()
  const native = f.account.messagingRequest.bind(f.account)
  let assigned = true
  f.account.messagingRequest = async (path, init) => {
    const response = await native(path, init)
    if (path !== '/directory') return response
    const headers = new Headers(init.headers)
    const room = headers.get('x-ework-digital-office')
    const raw = await response.json()
    const org = { id: 'local', name: '本地组织' }
    const other = { id: 'second', name: '其他组织' }
    const directory = {
      ...raw, organization: assigned ? org : other, organizations: assigned ? [org, other] : [other],
      contacts: [
        { id: 'u0', name: '小岚', organizationIds: ['local'] },
        { id: 'u1', name: '翎风', organizationIds: ['outside'] },
        { id: 'closed', name: '关闭', organizationIds: ['local'] },
      ],
      externalContacts: [raw.contacts[2]], personalContacts: [raw.contacts[2]],
      rooms: [{ memberIds: ['reader','u2'] }],
      contactAssistants: [...raw.contactAssistants,
        { ownerId: 'closed', name: '关闭', character: 'helen', unavailable: true }],
    }
    if (room) return Response.json({ ...directory, digitalOffice: {
      id:'main', name:'数字富凯', organizationId:'local', layout:'efund-v1', seats:[],
      presence:{ venue:'theater', revision:1, allowed:['theater'] },
    } })
    expect(init.method).toBe('GET')
    expect(headers.has('x-ework-digital-venue')).toBe(false)
    return Response.json(directory)
  }
  try {
    const attached = await f.request({ action:'attach', venue:'office' })
    expect(attached.status).toBe(200)
    expect(attached.body.agents).toEqual([])
    const start = f.routes.length
    expect((await f.request({ action:'community', fromVenue:'library' })).status).toBe(409)
    const get = () => f.request({ action:'community', fromVenue:'office', organizationId:'second' })
    expect(await get()).toEqual({ status:200, body:{ visitors:[
      { id:'u0', name:'小岚的数字分身', owner:'小岚', character:'helen', mine:false },
    ] } })
    assigned = false
    expect(await get()).toEqual({ status:200, body:{ visitors:[] } })
    expect(f.routes.slice(start)).toEqual(['/directory','/directory'])
    expect(f.history).toHaveLength(0)
    expect(f.hosted).toEqual([])
    expect(f.delivered).toEqual([])
  } finally {
    f.service.dispose()
  }
})

it('uses the single organization wire format and drops peers after leaving the organization', async () => {
  const f = officeFixture()
  const native = f.account.messagingRequest.bind(f.account)
  let joined = true
  f.account.messagingRequest = async (path, init) => {
    const response = await native(path,init)
    if (path !== '/directory') return response
    const {self, contactAssistants} = await response.json()
    return Response.json({self, organization:joined ? { id:'town', name:'本地组织' } : null,
      contacts:[{ id:'u0', name:'小岚' }], contactAssistants})
  }
  try {
    expect((await f.request({action:'attach',venue:'theater'})).status).toBe(200)
    const get = () => f.request({action:'community',fromVenue:'theater'})
    expect((await get()).body.visitors).toMatchObject([{id:'u0'}])
    joined = false
    expect((await get()).body.visitors).toEqual([])
  } finally {
    f.service.dispose()
  }
})

it('uses the actual theatre for the map cutaway and the first frame after entry', () => {
  const { entry, ...frame } = framing.theater
  const { centerX, center } = plan.sites.theater
  expect({ centerX, center }).toEqual({ centerX: pavilion.x, center: pavilion.z })
  expect(entry).toEqual(frame)
  expect(frame.width).toBeGreaterThan(2 * pavilion.eave)
})

it('reads notices only through the current account and drops an in-flight result after an account change', async () => {
  const f = officeFixture()
  const calls: string[] = []
  const notice = { id: 3, title: '读书会', body: '下周见', organization: '同事', publishedAt: 1689093000, updatedAt: 1689093200 }
  f.account.messagingRequest = async (path, init) => {
    calls.push(path)
    expect(init).toEqual({ method: 'GET', cache: 'no-store' })
    return Response.json({ items: [{ ...notice, organizationId: 'hidden', revision: 8 }], before: 3, admin: true })
  }
  try {
    for (const before of ['5&org=other', 0, -1, 42.3, null, Number.MAX_SAFE_INTEGER + 1])
      expect((await f.request({ action: 'notices', before })).status).toBe(400)
    expect(await f.request({ action: 'notices', before: 12, organizationId: 'other', actionType: 'publish' })).toEqual({
      status: 200, body: { items: [notice], before: 3 },
    })
    expect((await f.request({ action: 'notices', before: 3 })).status).toBe(502)
    const pending = f.request({ action: 'notices' })
    f.switch()
    expect((await pending).status).toBe(401)
    f.account.authenticated = false
    expect((await f.request({ action: 'notices' })).status).toBe(401)
    expect(calls).toEqual(['/digital-office/notices?before=12', '/digital-office/notices?before=3', '/digital-office/notices'])
    expect(f.history).toHaveLength(0)
    expect(f.hosted).toHaveLength(0)
  } finally {
    f.service.dispose()
  }
})

it('reads only an authorized bulletin revision and transfers the exact media bytes without exposing bucket keys', async () => {
  const f = officeFixture()
  const calls: string[] = []
  const media = { revision: 4, seconds: 3, types: ['image/gif', 'video/webm'] }
  const poster = { id: 42, media }
  const reader = { action:'notice-media', id:42, revision:4, index:0 }
  const gif = Uint8Array.from(Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'))
  let next = () => Response.json({ id: 42, media: { ...media, files: ['private'] }, admin: true })
  f.account.messagingRequest = async (url, init) => {
    calls.push(url)
    expect(init).toEqual({ method: 'GET', cache: 'no-store' })
    return next()
  }
  try {
    for (const invalid of [{ id:'42' }, { revision:-1 }, { index:0.2 }, { index:8 }, { index:-1 }, { index:'?org=2' }])
      expect((await f.request({ ...reader, ...invalid })).status).toBe(400)
    expect(calls).toHaveLength(0)
    expect(await f.request({ action:'notice-screen', organizationId:'other' })).toEqual({status:200, body:poster})
    const notice = { ...poster, organization:'同事', title:'演讲', body:'周五', publishedAt:123, updatedAt:456 }
    next = () => Response.json({items:[{...notice, files:['private']}], before:null})
    expect(await f.request({action:'notices'})).toEqual({status:200, body:{items:[notice],before:null}})
    next = () => new Response(gif, {headers:{'content-type':'image/gif'}})
    const response = await f.request(reader)
    expect(response.status).toBe(200)
    expect(response.body.type).toBe('image/gif')
    expect(Array.from(new Uint8Array(response.body.bytes as ArrayBuffer))).toEqual(Array.from(gif))
    expect(calls).toEqual(['/digital-office/notices?screen=1', '/digital-office/notices', '/digital-office/notices?media=42-4-0'])
    next = () => new Response(gif, {headers:{'content-type':'video/mp4'}})
    expect((await f.request(reader)).status).toBe(502)
    next = () => new Response(gif, {headers:{'content-type':'image/gif', 'content-length':String(32*1024*1024+1)}})
    expect((await f.request(reader)).status).toBe(502)
    next = () => Response.json({...poster,media:{...media,types:['text/html']}})
    expect((await f.request({action:'notice-screen'})).status).toBe(502)
    next = () => new Response('withdrawn',{status:404})
    expect((await f.request(reader)).status).toBe(404)
    next = () => new Response(gif, {headers:{'content-type':'image/gif'}})
    const pending = f.request(reader)
    f.switch()
    expect((await pending).status).toBe(401)
    f.account.authenticated = false
    expect((await f.request(reader)).status).toBe(401)
    expect(f.history).toHaveLength(0)
    expect(f.hosted).toHaveLength(0)
  } finally {
    f.service.dispose()
  }
})
