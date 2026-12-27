import { expect, it } from 'vitest'
import { bounded, building, plan, project, viewLimits } from '../packages/digital-efund/src/community'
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
      [950, 790],
      [1680, 620],
    ] as const) {
      const { fit } = viewLimits(width, height)
      expect(Math.abs(box.x) * fit).toBeLessThan(width / 2)
      expect(Math.abs(box.y + 3.52) * fit).toBeLessThan(height / 2)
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
    const { min, fit, max } = viewLimits(w, h)
    expect(min).toBeLessThanOrEqual(fit)
    expect(max).toBeGreaterThan(fit)
    for (const scale of [min, fit, max])
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          const { x, y } = bounded(100000 * sx, 100000 * sy, scale, w, h)
          expect(Math.abs(x) + w / 2).toBeLessThan((plan.width * scale) / 2)
          expect(Math.abs(y) + h / 2).toBeLessThan((plan.height * scale) / 2)
          expect(bounded(x, y, scale, w, h)).toEqual({ x, y })
        }
  }
})

it('reads only the visible Fukai figures without moving anyone, fetching a private profile or creating a thread', async () => {
  const f = officeFixture()
  const native = f.account.messagingRequest.bind(f.account)
  f.account.messagingRequest = async (path, init) => {
    const response = await native(path, init)
    if (path !== '/directory' || new Headers(init.headers).get('x-ework-digital-venue')) return response
    expect(init.method).toBe('GET')
    return Response.json({
      ...(await response.json()),
      digitalOffice: {
        id: 'main',
        name: '数字富凯',
        organizationId: 'same',
        layout: 'efund-v1',
        seats: [
          { userId: 'u0', floor: 1, deskId: 'd32' },
          { userId: 'u2', floor: 1, deskId: 'director' },
        ],
      },
    })
  }
  try {
    expect((await f.request({ action: 'attach', venue: 'theater' })).status).toBe(200)
    const start = f.routes.length
    expect((await f.request({ action: 'community', fromVenue: 'library' })).status).toBe(409)
    const reply = await f.request({ action: 'community', fromVenue: 'theater' })
    expect(reply).toEqual({
      status: 200,
      body: { visitors: [{ id: 'u0', name: '小岚的数字分身', owner: '小岚', character: 'helen', mine: false }] },
    })
    expect(f.routes.slice(start)).toEqual(['/directory'])
    expect(f.history).toHaveLength(0)
    expect(f.hosted).toEqual([])
    expect(f.delivered).toEqual([])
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
