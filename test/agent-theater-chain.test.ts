import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'
import { afterEach, expect, it, vi } from 'vitest'
import { venuePlans, type VenueId } from '../packages/digital-efund/tools/seating.mjs'
import { createAgentTheater } from '../src/main/agent-theater'
import { agentTheaterClient } from '../src/main/agent-theater-client'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { bindTheaterScene, theaterCommands } from '../src/preload/app-factory/agent-theater'
import type { TheaterCommand, TheaterResult } from '../src/shared/agent-theater'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
import { beijingSeconds, type TheaterTalk } from '../src/shared/theater-talks'
import { officeFixture } from './digital-office-fixture'

const deck = { title: '季度回顾', sessionId: 'private-deck', version: 'saved-version', pages: 3 }
const booking = { action: 'reserve', org: 'same', title: '季度交流', deckTitle: deck.title,
  startsAt: '2027-01-03T16:00', endsAt: '2027-01-03T16:30' }
const startsAt = beijingSeconds(booking.startsAt)
const cancel = { action: 'cancel', id: 7, revision: 1 }
const cleanup: (() => void)[] = []
afterEach(() => {
  cleanup.splice(0).forEach(fn => fn())
  vi.useRealTimers()
})

// Only the transport, BrowserWindow and scene are doubles. A real office
// session, bound to a temporary project, determines the trusted room.
function chain() {
  vi.useFakeTimers({ now: (startsAt - 60) * 1000 })
  const root = mkdtempSync(join(tmpdir(), 'theater-chain-'))
  const store = new FactoryProjectStore(root)
  const session = 'session-' + randomUUID()
  store.request('bindConversation', 'fixture', digitalEfundAppId, { sessionId: session, scope: 'published' })
  const f = officeFixture([], undefined, () => store.office)
  const { account } = f
  const native = account.messagingRequest.bind(account)
  const presence = { venue: 'office', revision: 0, allowed: ['office', 'theater'] }
  const calls: { method: string; org: string | null; area: string | null; body?: Record<string, unknown> }[] = []
  let talk: TheaterTalk | undefined
  account.messagingRequest = async (path, init) => {
    const headers = new Headers(init.headers)
    if (path === '/digital-office/presence') {
      presence.venue = JSON.parse(String(init.body)).venue
      presence.revision++
      return Response.json(presence)
    }
    if (path === '/digital-office/talks') {
      const body = init.body && JSON.parse(String(init.body))
      calls.push({ method: init.method!, org: headers.get('x-ework-organization'), area: headers.get('x-ework-area'), body })
      if (init.method === 'POST') {
        talk = body.action === 'reserve' ? { id: 7, revision: 1, title: body.title, speaker: '本人', mine: true,
          startsAt: body.startsAt, endsAt: body.endsAt } : undefined
        return Response.json({ ok: true })
      }
      return Response.json({ now: Math.floor(Date.now() / 1000), after: null, items: talk ? [talk] : [] })
    }
    const reply = await native(path, init)
    if (path !== '/directory') return reply
    const directory = await reply.json()
    const venue = (headers.get('x-ework-digital-venue') ?? 'office') as VenueId
    return Response.json({ ...directory, organizations: directory.organizations.slice(0, 1), digitalOffice: {
      id: 'main', name: '主办公区', organizationId: 'same', layout: venuePlans[venue].layout, presence, seats: [],
    } })
  }

  let active = false
  const profile = () => account.accountId === 'reader' ? 'fixture' : 'other'
  const open = vi.fn(async () => {
    const reply = await f.request({ action: 'attach', venue: 'office', officeSession: session })
    if (reply.status !== 200) throw Error(String(reply.body.error))
    active = true
  })
  const register = vi.fn(() => ({ key: 'temporary-key', title: deck.title, group: '演示', updatedAt: 10 }))
  type Command = Parameters<Parameters<typeof bindTheaterScene>[0]['send']>[0]
  const sent: Command[] = []
  const scene = bindTheaterScene({
    profile: 'fixture', active: () => active, ready: () => active, session: () => session,
    // Deliberately let the scene claim any organization. The native side must
    // still match the requested organization to the loaded session.
    sharedStage: () => true, register,
    send(command) {
      sent.push(command)
      if (command.action !== 'enter') return
      void f.request({ action: 'enter-venue', venue: 'theater', officeSession: session }).then(reply =>
        scene.result({ id: command.id, ok: reply.status === 200, error: String(reply.body.error ?? '') }))
    },
  })

  const contents = Object.assign(new EventEmitter(), {
    isDestroyed: () => false,
    send(channel: string, command: TheaterCommand) { contents.emit(channel, structuredClone(command)) },
  })
  const win = {
    webContents: contents, isDestroyed: () => false, isMinimized: () => false, isVisible: () => true,
  } as unknown as BrowserWindow
  const scope = vi.fn(f.service.theaterScope)
  const client = agentTheaterClient({ window: () => win, account, profile, scope })
  const reply = vi.fn((result: TheaterResult) => client.result(structuredClone(result)))
  contents.on('athena:theater', theaterCommands(profile, open, reply))
  const notify = vi.fn()
  const tasks = createAgentTheater({
    root, account, enter: client.enter, present: client.present, prepare: async () => ({ ...deck }), notify,
  })
  const call = (args: Record<string, unknown>) => tasks.execute(account.accountId, 'booking-1', args, new AbortController().signal)
  cleanup.push(() => {
    tasks.dispose()
    scene.dispose()
    f.service.dispose()
    store.close()
    rmSync(root, { recursive: true, force: true })
  })
  const status = () => call({ action: 'status' })
  const play = async () => {
    await call(booking)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await status()).toMatchObject({ items: [{ status: 'running' }] })
    return sent.find(c => c.action === 'present')!.id
  }
  return {
    sent, calls, open, client, scene, contents, scope, notify, register, session, reply, call, status, play,
    switchAccount() { account.accountId = 'other'; f.switch() },
    reschedule() { talk!.revision++ },
  }
}

it('runs reservation, timed re-entry, verified projection and completion through both IPC directions', async () => {
  const c = chain()
  const id = await c.play()
  expect(c.open).toHaveBeenCalledTimes(1)
  expect(c.sent.map(command => command.action)).toEqual(['enter', 'enter', 'present'])
  expect(c.calls.map(call => call.method)).toEqual(['POST', 'GET', 'GET', 'GET'])
  expect(c.calls.every(call => call.org === 'same' && call.area === 'main')).toBe(true)
  expect(c.calls[0]?.body).toMatchObject({ action: 'reserve', recipients: [], startsAt })
  expect(c.scope).toHaveBeenCalledWith('fixture', c.session)
  expect(c.register).toHaveBeenCalledWith(deck)
  expect(c.sent.at(-1)?.item?.key).toEqual('temporary-key')
  expect(JSON.stringify(c.sent)).not.toMatch(/private-deck|saved-version/)
  c.scene.result({ id: 'unrelated', ok: true, pages: 3 })
  c.client.result({ id: c.sent[0]!.id, ok: true, sessionId: c.session, pages: 3 })
  c.contents.emit('did-start-navigation', {}, '', false, false)
  c.contents.emit('did-start-navigation', {}, '', true, true)
  await vi.advanceTimersByTimeAsync(0)
  expect(c.notify).not.toHaveBeenCalled()
  c.scene.result({ id, ok: true, pages: deck.pages, sessionId: 'untrusted-scene-session' })
  await vi.advanceTimersByTimeAsync(0)
  expect(c.reply).toHaveBeenLastCalledWith({ id, ok: true, pages: 3, sessionId: c.session })
  expect(await c.status()).toMatchObject({ items: [{ status: 'completed' }] })
  c.scene.result({ id, ok: true, pages: 3 })
  expect(c.notify).toHaveBeenCalledExactlyOnceWith('reader', expect.stringContaining('已完成'))
  expect(c.contents.listenerCount('did-start-navigation')).toBe(0)
})

it.each(['organization', 'generation', 'session'])('rejects a positive scene receipt with the wrong %s before reservation', async mismatch => {
  const c = chain()
  if (mismatch === 'generation') c.scope.mockReturnValueOnce({ org: 'same', area: 'main', generation: 2 })
  if (mismatch === 'session') c.reply.mockImplementationOnce(result => c.client.result({ ...result, sessionId: 'not-loaded' }))
  await expect(c.call({ ...booking, org: mismatch === 'organization' ? 'second' : 'same' })).rejects.toThrow('共享剧院')
  expect(c.calls).toEqual([])
  expect(c.register).not.toHaveBeenCalled()
})

it('rechecks the reservation revision at the actual start after successful preflight', async () => {
  const c = chain()
  await c.call(booking)
  await vi.advanceTimersByTimeAsync(59_999)
  expect(c.sent.map(command => command.action)).toEqual(['enter', 'enter'])
  c.reschedule()
  await vi.advanceTimersByTimeAsync(1)
  expect(c.register).not.toHaveBeenCalled()
  expect(await c.status()).toMatchObject({ items: [{ status: 'failed' }] })
  expect(c.notify).toHaveBeenCalledWith('reader', expect.stringContaining('排期有变化'))
})

it('rejects an incomplete page receipt after authenticating the office session', async () => {
  const c = chain()
  const id = await c.play()
  c.scene.result({ id, ok: true, pages: deck.pages - 1 })
  await vi.advanceTimersByTimeAsync(0)
  expect(await c.status()).toMatchObject({ items: [{ status: 'failed' }] })
  expect(c.notify).toHaveBeenCalledWith('reader', expect.stringContaining('未收到所有页面'))
})

it.each(['account', 'cancel', 'navigation', 'leave'])('stops a live projection on %s and ignores delayed completion', async reason => {
  const c = chain()
  const id = await c.play()
  if (reason === 'account') c.switchAccount()
  if (reason === 'cancel') expect(await c.call(cancel)).toMatchObject({ cancelled: false })
  if (reason === 'navigation') c.contents.emit('did-start-navigation', {}, '', false, true)
  if (reason === 'leave') c.scene.leave()
  await vi.advanceTimersByTimeAsync(0)
  expect(c.sent.filter(command => command.action === 'stop')).toEqual([{ id, action: 'stop' }])
  c.scene.result({ id, ok: true, pages: 3 })
  c.client.result({ id, ok: true, sessionId: c.session, pages: 3 })
  await vi.advanceTimersByTimeAsync(0)
  if (reason === 'account') {
    expect(await c.status()).toMatchObject({ items: [] })
    expect(c.notify).not.toHaveBeenCalled()
  } else {
    expect(await c.status()).toMatchObject({ items: [{ status: reason === 'cancel' ? 'stopped' : 'failed' }] })
  }
  expect(c.notify).not.toHaveBeenCalledWith(expect.anything(), expect.stringContaining('已完成'))
  expect(c.contents.listenerCount('did-start-navigation')).toBe(0)
})

it('withdraws an upcoming talk through the real room binding and never registers the deck', async () => {
  const c = chain()
  await c.call(booking)
  await vi.advanceTimersByTimeAsync(59_900)
  expect(await c.call(cancel)).toMatchObject({ cancelled: true })
  await vi.advanceTimersByTimeAsync(5000)
  expect(c.calls.at(-1)?.body).toEqual({ action: 'withdraw', id: 7, revision: 1 })
  expect(c.register).not.toHaveBeenCalled()
  expect(await c.status()).toMatchObject({ items: [{ status: 'cancelled' }] })
})
