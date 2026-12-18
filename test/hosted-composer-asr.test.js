import { Buffer } from 'node:buffer'
import { gzipSync, gunzipSync } from 'node:zlib'
import { EventEmitter } from 'node:events'
import { expect, it, vi } from 'vitest'
import { createHostedAiHandler } from '../services/hosted-ai/worker.js'
import { bridgeComposerAsr, decodeArkAsr, openComposerAsr } from '../services/hosted-ai/composer-asr.js'

function providerResult(text, last = false) {
  const body = gzipSync(JSON.stringify({ result: { text } }))
  const header = Buffer.alloc(12)
  header.set([0x11, last ? 0x93 : 0x91, 0x11, 0])
  header.writeInt32BE(last ? -2 : 1, 4)
  header.writeUInt32BE(body.length, 8)
  return Buffer.concat([header, body])
}

class Socket extends EventEmitter {
  sent = []
  readyState = 1
  addEventListener(...args) { this.on(...args) }
  send(data) { this.sent.push(data) }
  close() { this.readyState = 3 }
  message(data) { this.emit('message', { data }) }
}

it('recognizes cumulative text and the final bit, and rejects unbounded or malformed responses', () => {
  expect(decodeArkAsr(providerResult('中国'))).toEqual({ text: '中国', final: false })
  expect(decodeArkAsr(providerResult('中国市场', true))).toEqual({ text: '中国市场', final: true })
  expect(() => decodeArkAsr(providerResult('文字').subarray(0, 14))).toThrow()
  expect(() => decodeArkAsr(providerResult('a'.repeat(300_000)))).toThrow()
})

it('forwards PCM, returns incremental text and settles only the audio actually sent', async () => {
  const client = new Socket(), ark = new Socket(), settled = vi.fn(async () => {})
  bridgeComposerAsr({ client, ark, maxBytes: 64_000, settled })
  expect(ark.sent[0][1]).toBe(0x11)
  const config = JSON.parse(gunzipSync(ark.sent[0].subarray(12)))
  expect(config.audio).toMatchObject({ format: 'pcm', rate: 16000, bits: 16, channel: 1 })
  client.message(new ArrayBuffer(6400))
  client.message(new ArrayBuffer(3200))
  ark.message(providerResult('市场'))
  expect(JSON.parse(client.sent.at(-1))).toEqual({ type: 'partial', text: '市场' })
  client.message('finish')
  expect(ark.sent.at(-1)[1] & 0x0f).toBe(3)
  ark.message(providerResult('市场研究', true))
  expect(JSON.parse(client.sent.at(-1))).toEqual({ type: 'final', text: '市场研究' })
  expect(settled).toHaveBeenCalledExactlyOnceWith(37_500)
  expect(client.readyState).toBe(3)
})

it('stops uploading and settles once on disconnect or over-budget audio', () => {
  const client = new Socket(), ark = new Socket(), settled = vi.fn()
  bridgeComposerAsr({ client, ark, maxBytes: 6400, settled })
  client.message(new ArrayBuffer(3200))
  client.message(new ArrayBuffer(6400))
  client.emit('close')
  expect(ark.sent).toHaveLength(2)
  expect(settled).toHaveBeenCalledExactlyOnceWith(12_500)
  expect(ark.readyState).toBe(3)
})

it('requires EWork authentication before reserving quota or opening the provider', async () => {
  const send = vi.fn()
  const handle = createHostedAiHandler({ send, ledgerFor: () => { throw Error('unexpected quota lookup') } })
  const request = new Request('https://local.test/v1/hosted-ai/composer-asr', { headers: { Upgrade: 'websocket' } })
  const response = await handle(request, { ARK_ENABLE_ASR: 'true' })
  expect(response.status).toBe(401)
  expect(send).not.toHaveBeenCalled()
})

it('diagnoses a failed upgrade without logging credentials or provider content and releases the reservation', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const ledger = { reserve: async () => ({ heldUnits: 125000 }), settle: vi.fn() }
  try {
    const response = await openComposerAsr({
      env: { ARK_AGENT_PLAN_KEY: 'private-key' }, ledger, userId: 'user', requestId: 'trace',
      send: async () => new Response('private-detail', { status: 403 })
    })
    expect(response.status).toBe(503)
    expect(warn.mock.calls).toEqual([['composer_asr_failed', 'trace', 'upgrade', 403]])
    expect(ledger.settle).toHaveBeenCalledExactlyOnceWith({ userId: 'user', requestId: 'trace', actualUnits: 0 })
  } finally { warn.mockRestore() }
})
