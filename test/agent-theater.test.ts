import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { createAgentTheater } from '../src/main/agent-theater'
import { beijingSeconds, type TheaterTalk } from '../src/shared/theater-talks'

const booking = { action: 'reserve', title: '年度回顾', startsAt: '2027-01-05T09:00', endsAt: '2027-01-05T09:01' }
const scripted = { ...booking, deckTitle: '年度总结' }
const start = beijingSeconds(booking.startsAt)
const talk = { id: 17, title: booking.title, speaker: '本人', startsAt: start, endsAt: start + 60, revision: 1, mine: true }
const deck = { title: scripted.deckTitle, pages: 3, sessionId: 'session-1', version: 'saved-v7' }
const cancel = { action: 'cancel', id: talk.id, revision: 1 }
const cleanups: (() => void)[] = []
afterEach(() => {
  cleanups.splice(0).forEach(fn => fn())
  vi.useRealTimers()
})

function fixture() {
  vi.useFakeTimers({ now: (start - 60) * 1000 })
  const root = mkdtempSync(join(tmpdir(), 'agent-theater-'))
  let member = 'me'
  let onSession = () => {}
  let items: TheaterTalk[] = [{ ...talk }]
  const requests: RequestInit[] = []
  const account = {
    get accountId() { return member },
    authenticated: true, generation: 3,
    subscribeSessionChanged(fn: () => void) { onSession = fn; return () => { onSession = () => {} } },
    messagingRequest: vi.fn(async (route: string, data: RequestInit) => {
      expect(route).toBe('/digital-office/talks')
      requests.push(data)
      return data.method === 'POST' ? Response.json({ ok: true }) :
        Response.json({ now: Math.floor(Date.now() / 1000), items, after: null })
    }),
  }
  const enter = vi.fn(async () => ({ org: 'org', area: 'main', generation: account.generation }))
  const prepare = vi.fn(async () => ({ ...deck }))
  const present = vi.fn(async (_owner: string, _org: string, _deck: typeof deck, _signal: AbortSignal) => ({ pages: deck.pages }))
  const notify = vi.fn()
  const open = () => createAgentTheater({ root, account, enter, prepare, present, notify })
  let service = open()
  cleanups.push(() => { service.dispose(); rmSync(root, { recursive: true, force: true }) })
  const call = (args: Record<string, unknown>, operation = 'turn/1:booking', signal = new AbortController().signal) =>
    service.execute(member, operation, args, signal)
  return {
    root, account, requests, enter, prepare, present, notify, call,
    setItems(value: TheaterTalk[]) { items = value },
    status: () => call({ action: 'status' }),
    switchTo(owner: string) { member = owner; account.generation++; onSession() },
    restart() { service.dispose(); service = open() },
    hold() {
      present.mockImplementation((_owner, _org, _deck, signal) =>
        new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })))
    },
  }
}

it('uses an authenticated theater and exact Beijing slot with no recipients, including on replay', async () => {
  const f = fixture()
  const result = await f.call({ ...booking, area: 'fake', recipients: ['other'] })
  expect(result).toMatchObject({ ...booking, id: 17, revision: 1, status: 'reserved', org: 'org', area: 'main' })
  expect(f.enter).toHaveBeenCalledWith('me', undefined, expect.any(AbortSignal))
  expect(JSON.parse(String(f.requests[0]?.body))).toEqual({
    action: 'reserve', operationId: expect.stringMatching(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/),
    title: booking.title, startsAt: start, endsAt: start + 60, recipients: [],
  })
  const headers = new Headers(f.requests[1]?.headers)
  expect(headers.get('x-ework-area')).toBe('main')
  expect(headers.get('x-ework-after')).toBe(String(start - 60))
  expect(await f.call(booking)).toEqual(result)
  await expect(f.call(scripted)).rejects.toThrow('另一项预约')
  expect(f.requests).toHaveLength(2)
  expect(await f.call({ action: 'list' })).toMatchObject({ items: [expect.objectContaining({ startsAt: booking.startsAt, mine: true })] })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(f.present).not.toHaveBeenCalled()
  expect(f.prepare).not.toHaveBeenCalled()
})

it('rejects forged scope, missing cues, bad time and unconfirmed owner before scheduling', async () => {
  const f = fixture()
  await expect(f.call({ ...scripted, startsAt: '2027-02-30T09:30' })).rejects.toThrow('北京时间')
  f.prepare.mockRejectedValueOnce(Error('第 3 页没有演讲备注'))
  await expect(f.call(scripted)).rejects.toThrow('第 3 页')
  expect(f.enter).not.toHaveBeenCalled()
  await expect(f.call({ ...scripted, org: 'unauthorized' })).rejects.toThrow('权限')
  expect(f.requests).toHaveLength(0)
  f.setItems([{ ...talk, mine: false }])
  await expect(f.call(scripted)).rejects.toThrow('未核实本人排期')
  expect(await f.status()).toEqual({ action: 'status', items: [] })
  await vi.advanceTimersByTimeAsync(60_000)
  expect(f.present).not.toHaveBeenCalled()
})

it('restores a scheduled show, validates before and at start, and never replays a completed show', async () => {
  const f = fixture()
  expect(await f.call(scripted)).toMatchObject({ status: 'scheduled', deckTitle: deck.title, pages: 3 })
  f.restart()
  await vi.advanceTimersByTimeAsync(59_999)
  expect(f.enter).toHaveBeenCalledTimes(2)
  expect(f.present).not.toHaveBeenCalled()
  expect(f.requests).toHaveLength(3)
  await vi.advanceTimersByTimeAsync(1)
  expect(f.requests).toHaveLength(4)
  expect(f.present).toHaveBeenCalledWith('me', 'org', deck, expect.any(AbortSignal))
  expect(f.notify).toHaveBeenCalledWith('me', expect.stringContaining('已完成'))
  f.restart()
  expect(await f.status()).toMatchObject({ items: [{ id: talk.id, status: 'completed' }] })
  await vi.advanceTimersByTimeAsync(20_000)
  expect(f.present).toHaveBeenCalledTimes(1)
})

it('cancels during preflight, with idempotent cancellation receipts even after restart', async () => {
  const f = fixture()
  await f.call(scripted)
  await vi.advanceTimersByTimeAsync(50_000)
  expect(await f.call(cancel)).toMatchObject({ cancelled: true })
  expect(JSON.parse(String(f.requests.at(-1)?.body))).toEqual({ action: 'withdraw', id: talk.id, revision: 1 })
  f.restart()
  expect(await f.call(cancel)).toMatchObject({ cancelled: true })
  expect(f.requests).toHaveLength(4)
  await vi.advanceTimersByTimeAsync(12_000)
  expect(f.present).not.toHaveBeenCalled()
  expect(await f.status()).toMatchObject({ items: [{ status: 'cancelled' }] })
})

it.each([{ revision: 2 }, { mine: false }, { id: 18 }, { title: '已修改' }])('fails closed if the schedule changes at start %o', async change => {
  const f = fixture()
  await f.call(scripted)
  await vi.advanceTimersByTimeAsync(59_999)
  f.setItems([{ ...talk, ...change }])
  await vi.advanceTimersByTimeAsync(1)
  expect(f.present).not.toHaveBeenCalled()
  expect(await f.status()).toMatchObject({ items: [{ status: 'failed' }] })
  expect(f.notify).toHaveBeenCalledWith('me', expect.stringContaining('排期有变化'))
})

it.each(['withdraw', 'permission', 'timeout', 'switch', 'stop', 'restart'])('stops a live show on %s without broadcasting twice', async why => {
  const f = fixture()
  f.hold()
  await f.call(scripted)
  await vi.advanceTimersByTimeAsync(60_000)
  const signal = f.present.mock.calls[0]![3]
  expect(signal.aborted).toBe(false)
  if (why === 'withdraw') f.setItems([])
  if (why === 'permission') f.account.messagingRequest.mockResolvedValueOnce(Response.json({}, { status: 403 }))
  if (why === 'switch') {
    f.switchTo('other')
    expect(await f.status()).toEqual({ action: 'status', items: [] })
    f.switchTo('me')
  }
  if (why === 'stop') {
    f.enter.mockRejectedValueOnce(Error('已有演讲操作正在进行。'))
    expect(await f.call(cancel)).toMatchObject({ cancelled: false, message: expect.stringContaining('已停止本机') })
    expect(await f.call(cancel)).toMatchObject({ cancelled: false, message: expect.stringContaining('已停止本机') })
    expect(f.enter).toHaveBeenCalledTimes(2)
  }
  if (why === 'restart') f.restart()
  await vi.advanceTimersByTimeAsync(why === 'timeout' ? 60_000 : 10_000)
  expect(signal.aborted).toBe(true)
  expect(await f.status()).toMatchObject({ items: [{ status: why === 'stop' ? 'stopped' : 'failed' }] })
  expect(f.present).toHaveBeenCalledTimes(1)
  expect(f.notify.mock.calls.every(([owner]) => owner === 'me')).toBe(true)
})

it('preserves unreadable local records without starting playback or requesting a new booking', async () => {
  const f = fixture()
  await f.call(scripted)
  const file = join(f.root, readdirSync(f.root)[0]!)
  writeFileSync(file, 'damaged')
  f.restart()
  await expect(f.call(booking)).rejects.toThrow('原文件已保留')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(f.present).not.toHaveBeenCalled()
  expect(f.requests).toHaveLength(2)
  expect(readFileSync(file, 'utf8')).toBe('damaged')
})

it('keeps local playback stopped if the remote withdrawal fails', async () => {
  const f = fixture()
  await f.call(scripted)
  await vi.advanceTimersByTimeAsync(59_900)
  f.account.messagingRequest.mockResolvedValueOnce(Response.json({}, { status: 503 }))
  await expect(f.call(cancel)).rejects.toThrow('已停止本机自动演讲，未确认撤销排期')
  f.restart()
  await vi.advanceTimersByTimeAsync(10_000)
  expect(f.present).not.toHaveBeenCalled()
  expect(await f.status()).toMatchObject({ items: [{ status: 'stopped' }] })
})

it.each(['lookup', 'disk', 'abort'])('reports a confirmed remote reservation even when %s prevents local scheduling', async why => {
  const f = fixture()
  const task = new AbortController()
  if (why === 'disk') {
    rmSync(f.root, { recursive: true })
    writeFileSync(f.root, 'occupied')
  } else {
    f.account.messagingRequest.mockResolvedValueOnce(Response.json({ ok: true }))
      .mockImplementationOnce(async () => {
        if (why === 'abort') task.abort()
        return Response.json({}, { status: 503 })
      })
  }
  const signal = why === 'abort' ? task.signal : undefined
  await expect(f.call(scripted, 'reserve', signal)).rejects.toThrow('剧院已确认预约。未安排本机自动演讲')
  expect(f.notify).toHaveBeenCalledWith('me', expect.stringContaining('剧院已确认预约。未安排本机自动演讲'))
  await vi.advanceTimersByTimeAsync(60_000)
  expect(f.present).not.toHaveBeenCalled()
})

it('switching account during preparation prevents entering or writing to another account', async () => {
  const f = fixture()
  f.prepare.mockImplementationOnce(async () => { f.switchTo('other'); return deck })
  await expect(f.call(scripted)).rejects.toThrow('登录账号已切换')
  expect(f.enter).not.toHaveBeenCalled()
  expect(f.requests).toHaveLength(0)
  expect(await f.status()).toEqual({ action: 'status', items: [] })
})

it('waits for the authoritative server clock at the boundary and uses the original saved version on replay', async () => {
  const f = fixture()
  f.prepare.mockResolvedValueOnce({ ...deck, title: 'ABC' })
  const first = await f.call({ ...scripted, deckTitle: 'ａｂｃ' })
  expect(await f.call({ ...scripted, deckTitle: 'ａｂｃ' })).toEqual(first)
  expect(f.prepare).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(59_999)
  f.account.messagingRequest.mockResolvedValueOnce(Response.json({ now: start - 1, items: [talk], after: null }))
  await vi.advanceTimersByTimeAsync(1)
  expect(f.present).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(1000)
  expect(f.present).toHaveBeenCalledTimes(1)
})
