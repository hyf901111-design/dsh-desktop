import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { expect, it, vi } from 'vitest'
import { connectHostedComposerVoice } from '../src/main/hosted-composer-voice'

it('runs the complete authenticated, metered WebSocket route in workerd', async () => {
  const { outputFiles: [worker] } = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { Buffer } from 'node:buffer'
      import { gzipSync } from 'node:zlib'
      import { createHostedAiHandler } from './services/hosted-ai/worker.js'
      let settled = null, connections = 0
      const ledger = {
        eligible: async () => true,
        reserve: async value => ({ heldUnits: value.amountUnits, duplicate: false }),
        settle: async value => { settled = value.actualUnits }
      }
      function providerResult(text, last) {
        const body = gzipSync(JSON.stringify({ result: { text } }))
        const header = Buffer.alloc(12)
        header.set([0x11, last ? 0x93 : 0x91, 0x11, 0])
        header.writeInt32BE(last ? -3 : 1, 4)
        header.writeUInt32BE(body.length, 8)
        return Buffer.concat([header, body])
      }
      const handle = createHostedAiHandler({ ledgerFor: () => ledger, send: async (url, options) => {
        // Exercise workerd's Request validation before the fixture takes over.
        const upstream = new Request(url, options)
        if (upstream.redirect !== 'manual' || !url.endsWith('/plan/sauc/bigmodel_async') || options.headers['X-Api-Key'] !== 'worker-secret') {
          return new Response(null, { status: 403 })
        }
        connections++
        const {0:client,1:server} = new WebSocketPair()
        server.binaryType = 'arraybuffer'
        server.accept()
        server.addEventListener('message', event => {
          const header = new Uint8Array(event.data)
          const audio = header[1] >>> 4 === 2
          const final = Boolean(header[1] & 2)
          server.send(providerResult(audio ? final ? '市场研究' : '市场' : '', final))
        })
        return new Response(null, {status: 101, webSocket: client})
      }})
      export default { fetch(request, env, ctx) {
        if (new URL(request.url).pathname === '/record') return Response.json({ settled, connections })
        return handle(request, {
          ACCOUNTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id:'fixture-user' }) }) }) },
          ARK_LIMITER: { limit: async () => ({ success: true }) },
          ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'worker-secret', ARK_ENABLE_ASR: 'true'
        }, ctx)
      }}
    ` },
    bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['node:*']
  })
  const miniflare = new Miniflare(convertV4MiniflareOptions({
    workers: [{ modules: true, script: worker!.text, compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'] }]
  }))
  try {
    const url = await miniflare.ready
    const unauthenticated = await miniflare.dispatchFetch(new URL('/v1/hosted-ai/composer-asr', url))
    expect(unauthenticated.status).toBe(401)
    const receive = vi.fn()
    const voice = await connectHostedComposerVoice({
      origin: url.origin, authorization: 'Bearer ' + '1'.repeat(64), receive, signal: new AbortController().signal
    })
    expect(voice).toBeDefined()
    voice!.write(new Uint8Array(6400))
    voice!.write(new Uint8Array(3200))
    await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'partial', text: '市场' })
    voice!.finish()
    await expect.poll(() => receive.mock.calls.at(-1)?.[0]).toEqual({ type: 'final', text: '市场研究' })
    await expect.poll(async () => (await miniflare.dispatchFetch(new URL('/record', url))).json()).toEqual({
      settled: 37_500, connections: 1
    })
  } finally {
    await miniflare.dispose()
  }
}, 15_000)
