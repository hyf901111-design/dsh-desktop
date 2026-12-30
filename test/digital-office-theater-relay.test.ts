import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { MessagePortMain } from 'electron'
import type WebSocket from 'ws'
import { relayTheater, type TheaterScope } from '../src/main/theater-relay'

const stage = {
  type: 'stage',
  mine: true,
  host: { id: 'a', name: '观众甲' },
  viewers: 1,
  epoch: 12,
  waiting: false,
  requests: [],
}
const frame = (epoch = 12, kind = 1) => {
  const packet = new Uint8Array([kind, 0, 0, 0, 0, 255, 216, 255, 217])
  new DataView(packet.buffer).setUint32(1, epoch)
  return packet.buffer
}
function setup(authorized = true, org = 'hall', probe?: (signal: AbortSignal) => Promise<boolean>) {
  let access: TheaterScope | undefined = authorized ? { org, area: 'main', generation: 3 } : undefined
  const port = Object.assign(new EventEmitter(), {
    start: vi.fn(),
    close: vi.fn(),
    postMessage: vi.fn(),
    receive(this: EventEmitter, value: unknown) {
      this.emit('message', { data: value })
    },
  })
  const open = () =>
    Object.assign(new EventEmitter(), {
      readyState: 1,
      bufferedAmount: 0,
      send: vi.fn(),
      terminate: vi.fn(function (this: EventEmitter) {
        this.emit('close', 1006)
      }),
      message(this: EventEmitter, msg: object) {
        this.emit('message', Buffer.from(JSON.stringify(msg)), false)
      },
    })
  const sockets: ReturnType<typeof open>[] = []
  let logout: () => void = () => {}
  const unsubscribe = vi.fn()
  const close = relayTheater(
    port as unknown as MessagePortMain,
    () => access,
    () => {
      const socket = open()
      sockets.push(socket)
      return socket as unknown as WebSocket
    },
    (fn) => {
      logout = fn
      return unsubscribe
    },
    probe,
  )
  return {
    port,
    sockets,
    close,
    logout,
    unsubscribe,
    change(next?: TheaterScope) {
      access = next
    },
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

it('requires the active authenticated theater and never joins an organization from a private screening', () => {
  const denied = setup(false)
  expect(denied.port.close).toHaveBeenCalledOnce()
  expect(denied.sockets).toHaveLength(0)
  const single = setup(true, 'private:viewer')
  expect(single.port.postMessage).toHaveBeenCalledWith({ type: 'personal' })
  expect(single.sockets).toHaveLength(0)
  single.close()
})

it('allows only current host frames and strips unexpected command fields, then revokes on sign-out', () => {
  const a = setup()
  const socket = a.sockets[0]!
  socket.message({ ...stage, mine: false })
  a.port.receive(frame())
  a.port.receive({ op: 'take', epoch: 10 })
  a.port.receive({ op: 'other', epoch: 12 })
  expect(socket.send).not.toHaveBeenCalled()
  a.port.receive({ op: 'ask', epoch: 12, id: 'unknown', username: 'fake', room: 'new', path: 'private' })
  expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({ op: 'ask', epoch: 12 })
  socket.message(stage)
  a.port.receive(frame(10))
  socket.bufferedAmount = 550000
  a.port.receive(frame(12, 2))
  a.port.receive(frame())
  expect(socket.send).toHaveBeenCalledTimes(2)
  expect(socket.send).toHaveBeenLastCalledWith(frame())
  a.logout()
  a.port.receive(frame())
  vi.advanceTimersByTime(30000)
  expect(a.sockets).toHaveLength(1)
  expect(socket.send).toHaveBeenCalledTimes(2)
  expect(a.unsubscribe).toHaveBeenCalledOnce()
  expect(a.port.close).toHaveBeenCalledOnce()
})

it('drops a lost grant permanently on reconnect and never replays private media or a request', () => {
  const a = setup()
  const socket = a.sockets[0]!
  socket.message(stage)
  socket.terminate()
  expect(a.port.postMessage).toHaveBeenLastCalledWith({ type: 'offline' })
  vi.advanceTimersByTime(800)
  const other = a.sockets[1]!
  other.message({ ...stage, epoch: 13, mine: false })
  a.port.receive(frame(12))
  a.port.receive(frame(13))
  socket.message(stage)
  expect(other.send).not.toHaveBeenCalled()
  other.emit('message', frame(13), true)
  expect(a.port.postMessage).toHaveBeenLastCalledWith(frame(13))
  a.change({ org: 'hall', area: 'new', generation: 3 })
  other.emit('message', frame(13), true)
  expect(a.port.postMessage).toHaveBeenLastCalledWith({ type: 'offline', ended: true })
  expect(a.port.close).toHaveBeenCalledOnce()
})

it('forwards only an audience chair and its current epoch, never a claimed identity, coordinate or lectern', () => {
  const a = setup()
  const socket = a.sockets[0]!
  const select = { op: 'seat', epoch: 12, seat: 'cinema-2-4' }
  a.port.receive(select)
  socket.message({ ...stage, mine: false, seating: [] })
  a.port.receive({ ...select, epoch: 11 })
  for (const seat of ['cinema-lectern', 'cinema-entry', 'cinema-6-0', 'cinema-1-9', 3])
    a.port.receive({ ...select, seat })
  expect(socket.send).not.toHaveBeenCalled()
  a.port.receive({ ...select, id: 'other', x: 1, room: 'other' })
  a.port.receive({ ...select, op: 'seated' })
  socket.message(stage)
  a.port.receive(select)
  expect(socket.send.mock.calls.map(([raw]) => JSON.parse(raw))).toEqual([select, { ...select, op: 'seated' }])
  a.close()
})

it('checks for an enabled service before using credentials, and discards a late response on logout', async () => {
  const old = setup(true, 'hall', async () => false)
  await Promise.resolve()
  expect(old.sockets).toHaveLength(0)
  expect(old.port.postMessage).toHaveBeenLastCalledWith({ type: 'personal' })
  old.close()
  const a = setup(true, 'hall', async () => true)
  a.logout()
  await Promise.resolve()
  expect(a.sockets).toHaveLength(0)
  expect(a.port.close).toHaveBeenCalledOnce()
})

it.each([401, 403, 404, 503])('keeps denied or failed joins distinct from an absent service (%i)', (code) => {
  const a = setup()
  const socket = a.sockets[0]!
  socket.emit('unexpected-response', {}, { statusCode: code, resume: vi.fn() })
  vi.advanceTimersByTime(820)
  const retry = code === 503 || code === 404
  expect(a.sockets.length).toBe(retry ? 2 : 1)
  expect(a.port.postMessage).toHaveBeenLastCalledWith(
    retry ? { type: 'offline' } : { type: 'offline', ended: true, reason: code === 401 ? 'login' : 'access' },
  )
  expect(a.port.close).toHaveBeenCalledTimes(retry ? 0 : 1)
  a.close()
})

it('releases a disconnected window even if the operating system drops its port-close event', () => {
  const a = setup()
  const socket = a.sockets[0]!
  socket.message(stage)
  for (let i = 0; i < 5; i++) {
    socket.message({ type: 'pong' })
    vi.advanceTimersByTime(5000)
  }
  expect(a.port.close).toHaveBeenCalledOnce()
  expect(socket.terminate).toHaveBeenCalledOnce()
  expect(a.unsubscribe).toHaveBeenCalledOnce()
})

it('does not keep a lectern alive while leaving the theater, even when a reconnect is pending', () => {
  const a = setup()
  a.sockets[0]!.terminate()
  a.port.receive({ op: 'exit' })
  vi.advanceTimersByTime(60000)
  expect(a.sockets).toHaveLength(1)
  expect(a.port.close).toHaveBeenCalledOnce()
})
