import { once } from 'node:events'
import { createServer } from 'node:http'
import { afterEach, expect, it, vi } from 'vitest'
import { WebSocketServer } from 'ws'
import { connectHostedComposerVoice } from '../src/main/hosted-composer-voice'
import { canGrantComposerMicrophone } from '../src/main/security-policy'

const cleanup: Array<() => void> = []
afterEach(() => { for (const close of cleanup.splice(0).reverse()) close() })
const origin = 'http://127.0.0.1:8000'
it('admits microphone permission only for the current shell frame and one live capture', () => {
  expect(canGrantComposerMicrophone(origin + '/sessions', origin, true, true, ['audio'])).toBe(true)
  expect(canGrantComposerMicrophone(origin, origin, false, true, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone(origin, origin, true, false, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone(origin, origin, true, true, ['audio', 'video'])).toBe(false)
  expect(canGrantComposerMicrophone('http://127.0.0.1:8001', origin, true, true, ['audio'])).toBe(false)
  expect(canGrantComposerMicrophone('https://example.invalid', origin, true, true, ['audio'])).toBe(false)
})

async function socketFixture(allow: boolean) {
  const server = createServer()
  const sockets = new WebSocketServer({ noServer: true })
  const headers = vi.fn()
  server.on('upgrade', (request, socket, head) => {
    headers(request.headers)
    if (!allow) { socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n'); return }
    sockets.handleUpgrade(request, socket, head, connection => { sockets.emit('connection', connection) })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  cleanup.push(() => { for (const client of sockets.clients) client.terminate(); sockets.close(); server.close() })
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('No test listener')
  return { sockets, headers, url: 'http://127.0.0.1:' + address.port }
}

it('handles cloud partial, finish and final messages over a real authenticated socket', async () => {
  const server = await socketFixture(true)
  const messages = vi.fn()
  server.sockets.on('connection', socket => socket.on('message', (frame, binary) => {
    messages(binary ? Buffer.from(frame as Buffer) : frame.toString())
    socket.send(JSON.stringify(binary ? { type: 'partial', text: '研究' } : { type: 'final', text: '研究报告' }))
  }))
  const receive = vi.fn()
  const voice = await connectHostedComposerVoice({ origin: server.url, authorization: 'Bearer fixture', signal: new AbortController().signal, receive })
  expect(voice).toBeDefined()
  expect(server.headers.mock.calls[0]?.[0]).toMatchObject({ authorization: 'Bearer fixture', 'x-ework-request-id': expect.any(String) })
  voice!.write(new Uint8Array([0, 1]))
  await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'partial', text: '研究' })
  voice!.finish()
  await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'final', text: '研究报告' })
  expect(messages.mock.calls).toEqual([[Buffer.from([0, 1])], ['finish']])
})

it('permits a clean local fallback on denial and closes the socket on account invalidation', async () => {
  const denied = await socketFixture(false)
  const deniedReceive = vi.fn()
  expect(await connectHostedComposerVoice({ origin: denied.url, authorization: 'Bearer fixture', signal: new AbortController().signal, receive: deniedReceive })).toBeUndefined()
  expect(deniedReceive).not.toHaveBeenCalled()

  const server = await socketFixture(true)
  const abort = new AbortController(), receive = vi.fn()
  const voice = await connectHostedComposerVoice({ origin: server.url, authorization: 'Bearer fixture', signal: abort.signal, receive })
  expect(voice).toBeDefined()
  abort.abort()
  expect(receive).toHaveBeenCalledExactlyOnceWith({ type: 'cancelled' })
  await expect.poll(() => server.sockets.clients.size).toBe(0)
})
