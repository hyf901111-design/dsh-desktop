import { createServer } from 'node:http'
import { once } from 'node:events'
import { expect, it, vi } from 'vitest'
import { connectHostedComposerVoice, VoiceConnectionBackoff } from '../src/main/hosted-composer-voice'

it('distinguishes an unavailable connection from a service refusal without retrying the request', async () => {
  const server = createServer()
  let requests = 0
  server.on('upgrade', (_req, socket) => {
    requests++
    socket.end('HTTP/1.1 429 Too Many Requests\r\nRetry-After: 45\r\nContent-Length: 6\r\n\r\nhidden')
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const addr = server.address()
    if (!addr || typeof addr === 'string') throw Error('expected test port')
    const rejected = vi.fn(),
      receive = vi.fn()
    const connection = await connectHostedComposerVoice({
      origin: 'http://127.0.0.1:' + addr.port,
      authorization: 'fixture',
      signal: new AbortController().signal,
      rejected,
      retryOpening: () => true,
      receive,
    })
    expect(connection).toBeUndefined()
    expect(requests).toBe(1)
    expect(rejected.mock.calls).toEqual([[{ status: 429, retryAfter: '45' }]])
    expect(receive).not.toHaveBeenCalled()
  } finally {
    server.close()
  }
})

it('bounds transient retries, preserves explicit refusals, and clears the gate on account changes', () => {
  vi.useFakeTimers()
  try {
    const gate = new VoiceConnectionBackoff()
    const wait = (ms: number) => {
      vi.advanceTimersByTime(ms - 1)
      expect(gate.ready).toBe(false)
      vi.advanceTimersByTime(1)
      expect(gate.ready).toBe(true)
    }
    gate.settled(false)
    wait(3000)
    gate.settled(false, { status: 503 })
    wait(6000)
    gate.settled(true)
    gate.settled(false)
    wait(3000)
    gate.settled(false) // the second concurrent attempt receives a longer server cooldown
    gate.settled(false, { status: 429, retryAfter: '45' })
    gate.settled(true)
    wait(45_000)
    gate.settled(false, { status: 401 })
    wait(30_000)
    gate.settled(false, { status: 403 })
    expect(gate.ready).toBe(false)
    gate.reset()
    expect(gate.ready).toBe(true)
    gate.settled(false, { status: 503, retryAfter: 'not a date' })
    wait(3000)
  } finally {
    vi.useRealTimers()
  }
})
