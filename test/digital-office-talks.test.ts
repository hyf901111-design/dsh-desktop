import { expect, it } from 'vitest'
import { requestTalks } from '../src/main/theater-talks'
import { beijingInput, beijingSeconds, suggestedTalk, talkTime, validAnnouncements } from '../src/shared/theater-talks'
import { officeFixture } from './digital-office-fixture'

const start = beijingSeconds('2027-01-06T23:30')
const end = beijingSeconds('2027-01-07T00:30')
const item = { id: 1, title: '新年交流会', speaker: '讲者', startsAt: start, endsAt: end, revision: 1, mine: true }
const page = { items: [item], now: start - 600, after: null }
const scope = () => ({ org: 'ef', area: 'main', generation: 1 })

it('uses Beijing wall time across midnight and rejects malformed dates and duplicate reminders', () => {
  expect(beijingInput(start)).toBe('2027-01-06T23:30')
  expect(talkTime(item)).toBe('2027-01-06 23:30–2027-01-07 00:30')
  expect(beijingSeconds('2027-02-30T15:00')).toBeNaN()
  expect(suggestedTalk(start - 500)).toEqual({ start: '2027-01-06T23:30', end: '2027-01-07T00:30' })
  const card = { ...item, organization: '剧院', kind: 'edit', updatedAt: start, unread: true }
  expect(validAnnouncements([card])).toBe(true)
  expect(validAnnouncements([card, card])).toBe(false)
  for (const change of [{ title: '\n' }, { kind: '__proto__' }, { startsAt: end }, { unread: 1 }])
    expect(validAnnouncements([{ ...card, ...change }])).toBe(false)
})

it('binds the booker to the loaded theater, strips foreign fields and discards responses across account changes', async () => {
  const f = officeFixture()
  try {
    expect((await f.request({ action: 'talks', officeSession: 'absent' })).status).toBe(403)
    const data = { action: 'talks', org: 'injected', area: 'untrusted', headers: { authorization: 'invalid' } }
    const replies: unknown[] = [
      { ...page, items: [{ ...item, members: ['private'] }], identity: 'private' },
      { members: [{ id: 'p', name: '来宾', membership: 'private' }] },
      { ok: true },
      page,
    ]
    const calls: RequestInit[] = []
    f.account.messagingRequest = async (route, init) => {
      expect(route).toMatch(/^\/digital-office\/talks(\/members)?$/)
      expect(new Headers(init.headers).get('x-ework-organization')).toBe('ef')
      expect(new Headers(init.headers).get('x-ework-area')).toBe('main')
      expect(new Headers(init.headers).has('authorization')).toBe(false)
      calls.push(init)
      return Response.json(replies.shift())
    }
    const run = (input: Record<string, unknown>) => requestTalks(f.account, input, scope)
    expect((await requestTalks(f.account, data, () => ({ ...scope(), org: 'private:me' }))).status).toBe(403)
    expect((await run({ ...data, after: 'bad' })).status).toBe(400)
    expect((await run(data)).body).toEqual(page)
    expect((await run({ action: 'talk-members' })).body).toEqual({ members: [{ id: 'p', name: '来宾' }] })
    const body = {
      operationId: crypto.randomUUID(),
      title: '预约主题',
      startsAt: start,
      endsAt: end,
      recipients: ['p'],
    }
    expect((await run({ ...body, action: 'reserve-talk', recipients: ['p', 'p'] })).status).toBe(400)
    expect((await run({ ...body, action: 'reserve-talk', speaker: '不能冒名' })).status).toBe(200)
    expect(JSON.parse(String(calls[2]?.body))).toEqual({ ...body, action: 'reserve' })
    let current = true
    const pending = requestTalks(f.account, data, () => (current ? scope() : undefined))
    current = false
    expect((await pending).status).toBe(409)
    expect(calls).toHaveLength(4)
  } finally {
    f.service.dispose()
  }
})
