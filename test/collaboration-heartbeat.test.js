import { afterEach, expect, it, vi } from 'vitest'
import { ResearchNotifications } from '../services/collaboration/notifications.js'
import { ResearchBoardRoom } from '../services/collaboration/room.js'

afterEach(() => vi.useRealTimers())

function fixture() {
  vi.useFakeTimers()
  vi.setSystemTime(1_800_000_000_000)
  const sockets = [],
    revoked = new Set()
  let deadline = null
  const storage = {
    getAlarm: async () => deadline,
    setAlarm: vi.fn(async (at) => {
      deadline = at
    }),
    get: async () => 'board'
  }
  const ctx = {
    storage,
    getWebSockets: () => sockets.filter((s) => s.readyState === 1),
    blockConcurrencyWhile: (fn) => fn()
  }
  const read = vi.fn(async (query, ...args) => {
    if (query.includes('FROM sessions'))
      return revoked.has(args[0]) ? null : { id: args[1] }
    if (query.includes('FROM board_members')) return { role: 'editor' }
    if (query.includes('FROM research_boards'))
      return {
        state: JSON.stringify({
          board: {
            sharingEpoch: 1,
            sharingState: 'shared',
            lifecycle: 'active'
          },
          tasks: []
        })
      }
    throw Error('unexpected query')
  })
  const env = {
    ACCOUNTS_DB: {
      prepare: (query) => ({
        bind: (...args) => ({
          first: () => read(query, ...args),
          all: async () => ({ results: [] })
        })
      })
    }
  }
  const connect = (session, id = 'user') => {
    let a = {
      user: { id, session_hash: session },
      boardId: 'board',
      epoch: 1,
      joinedAt: Date.now(),
      seenAt: Date.now()
    }
    const socket = {
      readyState: 1,
      send: vi.fn(),
      close: vi.fn(() => {
        socket.readyState = 3
      }),
      serializeAttachment: (data) => {
        a = structuredClone(data)
      },
      deserializeAttachment: () => structuredClone(a)
    }
    sockets.push(socket)
    return socket
  }
  const notifications = () => new ResearchNotifications(ctx, env)
  const tick = async (ms) => {
    const end = Date.now() + ms
    let wakeups = 0
    while (deadline !== null && deadline <= end) {
      if (++wakeups > 10) throw Error('alarm loop')
      vi.setSystemTime(deadline)
      deadline = null
      await notifications().alarm()
    }
    vi.setSystemTime(end)
    return wakeups
  }
  return { ctx, env, connect, notifications, revoked, read, tick }
}

const ping = '{"type":"ping"}'
it('uses authenticated notification pings instead of a second polling loop across hibernation', async () => {
  const { ctx, connect, notifications, tick, read } = fixture()
  const socket = connect('one')
  await notifications().webSocketMessage(socket, ping)
  expect(await ctx.storage.getAlarm()).toBe(Date.now() + 30_000)
  let alarms = 0
  for (let i = 0; i < 60; i++) {
    alarms += await tick(10_000)
    await notifications().webSocketMessage(socket, ping)
  }
  expect(alarms).toBe(0)
  expect(read).toHaveBeenCalledTimes(61)
  expect(socket.send).toHaveBeenCalledTimes(61)
  expect(ctx.storage.setAlarm.mock.calls.length).toBeLessThanOrEqual(31)
  socket.close()
  await tick(31_000)
  expect(await ctx.storage.getAlarm()).toBeNull()
})

it('does not postpone a silent device’s session check when another device keeps pinging', async () => {
  const { connect, notifications, tick, revoked } = fixture()
  const phone = connect('phone'),
    desktop = connect('desktop')
  await notifications().webSocketMessage(phone, ping)
  await notifications().webSocketMessage(desktop, ping)
  revoked.add('phone')
  for (let i = 0; i < 3; i++) {
    await tick(10_000)
    await notifications().webSocketMessage(desktop, ping)
  }
  expect(phone.close).toHaveBeenCalledWith(4003, 'LOGIN_REQUIRED')
  expect(desktop.close).not.toHaveBeenCalled()
  expect(desktop.send).toHaveBeenLastCalledWith('{"type":"pong"}')
})

it('does not reuse a heartbeat decision for delivery and protects sessions on the same account', async () => {
  const { connect, notifications, revoked } = fixture()
  const old = connect('old'),
    live = connect('current')
  await notifications().webSocketMessage(old, ping)
  revoked.add('old')
  const notification = { type: 'invitation', notificationId: 'event' }
  await notifications().fetch(
    new Request('https://internal/deliver', {
      method: 'POST',
      body: JSON.stringify({ userId: 'user', notification })
    })
  )
  expect(old.close).toHaveBeenCalledWith(4003, 'LOGIN_REQUIRED')
  expect(old.send).toHaveBeenCalledTimes(1)
  expect(live.send).toHaveBeenCalledWith(
    JSON.stringify({ type: 'notification', notification })
  )
})

it('renews board leases without per-peer fanout, while the room alarm still removes stale members', async () => {
  const { ctx, env, connect, read } = fixture()
  const room = new ResearchBoardRoom(ctx, env)
  const peers = Array.from({ length: 10 }, (_, i) => connect('s' + i, 'u' + i))
  vi.advanceTimersByTime(20_000)
  for (const peer of peers) await room.webSocketMessage(peer, ping)
  expect(read).toHaveBeenCalledTimes(30)
  for (const peer of peers) {
    expect(peer.send).toHaveBeenCalledTimes(1)
    expect(peer.send).toHaveBeenCalledWith('{"type":"pong"}')
    expect(peer.deserializeAttachment().seenAt).toBe(Date.now())
  }
  vi.advanceTimersByTime(20_000)
  await room.webSocketMessage(peers[0], ping)
  await room.alarm()
  expect(JSON.parse(peers[0].send.mock.lastCall[0]).presence).toHaveLength(10)
  vi.advanceTimersByTime(11_000)
  await room.alarm()
  for (const peer of peers.slice(1))
    expect(peer.close).toHaveBeenCalledWith(4000, 'PRESENCE_EXPIRED')
  expect(peers[0].close).not.toHaveBeenCalled()
  expect(
    JSON.parse(peers[0].send.mock.lastCall[0]).presence.map((p) => p.userId)
  ).toEqual(['u0'])
})

it('checks pre-upgrade sockets without timestamps and continues checking a silent session', async () => {
  const { connect, notifications, tick, revoked, read } = fixture()
  const old = connect('legacy')
  await notifications().alarm()
  expect(read).toHaveBeenCalledTimes(1)
  expect(old.deserializeAttachment().checkedAt).toBe(Date.now())
  revoked.add('legacy')
  expect(await tick(30_000)).toBe(1)
  expect(old.close).toHaveBeenCalledWith(4003, 'LOGIN_REQUIRED')
  expect(await tick(30_000)).toBe(0)
})

it('immediately restores a late heartbeat before the next room sweep', async () => {
  const { ctx, env, connect } = fixture()
  const room = new ResearchBoardRoom(ctx, env)
  const peer = connect('late', 'u1')
  vi.advanceTimersByTime(31_000)
  const active = connect('live', 'u2')
  expect((await room.presence()).map((p) => p.userId)).toEqual(['u2'])
  await room.webSocketMessage(peer, ping)
  expect(
    JSON.parse(active.send.mock.lastCall[0]).presence.map((p) => p.userId)
  ).toEqual(['u1', 'u2'])
})

it('keeps the earliest room sweep scheduled during a burst of saves', async () => {
  const { ctx, env } = fixture()
  const room = new ResearchBoardRoom(ctx, env)
  ctx.storage.put = vi.fn()
  const deadline = Date.now() + 10_000
  for (let i = 0; i < 5; i++) {
    await room.checkpoint({ board: { boardId: 'board' } })
    vi.advanceTimersByTime(1_000)
  }
  expect(await ctx.storage.getAlarm()).toBe(deadline)
  expect(ctx.storage.setAlarm).toHaveBeenCalledTimes(1)
})
