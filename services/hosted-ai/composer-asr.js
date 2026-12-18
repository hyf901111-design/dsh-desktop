import { Buffer } from 'node:buffer'
import { gzipSync, gunzipSync } from 'node:zlib'

const arkEndpoint = 'https://openspeech.bytedance.com/api/v3/plan/sauc/bigmodel_async'
const resource = 'volc.seedasr.sauc.duration'
const bytesPerSecond = 32_000
const unitsPerSecond = 125_000 // 450 AFP per hour, with 1,000,000 ledger units per AFP.
const maximumBytes = bytesPerSecond * 90
const maximumFrame = 256_000

const configuration = Buffer.from(JSON.stringify({
  user: { uid: 'ework-composer' },
  audio: { format: 'pcm', codec: 'raw', rate: 16000, bits: 16, channel: 1 },
  request: { model_name: 'bigmodel', enable_itn: true, enable_punc: true, show_utterances: false }
}))

function arkFrame(type, sequence, bytes, final = false) {
  const body = gzipSync(bytes)
  const header = Buffer.alloc(12)
  header[0] = 0x11
  header[1] = type << 4 | (final ? 3 : 1)
  header[2] = type === 1 ? 0x11 : 0x01
  header.writeInt32BE(final ? -sequence : sequence, 4)
  header.writeUInt32BE(body.length, 8)
  return Buffer.concat([header, body])
}

export function decodeArkAsr(data) {
  const frame = Buffer.from(data)
  if (frame.length < 8 || frame.length > maximumFrame || frame[0] >>> 4 !== 1) throw Error('invalid ASR frame')
  const type = frame[1] >>> 4
  const flags = frame[1] & 15
  const headerSize = (frame[0] & 15) * 4
  if (headerSize < 4 || type !== 9 || flags > 3 || frame[2] >>> 4 !== 1) throw Error('invalid ASR response')
  const offset = headerSize + (flags & 1 ? 4 : 0)
  if (offset + 4 > frame.length || frame.readUInt32BE(offset) !== frame.length - offset - 4) throw Error('invalid ASR payload')
  const body = frame.subarray(offset + 4)
  const compression = frame[2] & 15
  if (compression > 1) throw Error('invalid ASR compression')
  const value = JSON.parse((compression ? gunzipSync(body, { maxOutputLength: maximumFrame }) : body).toString('utf8'))
  if (value.code !== undefined && value.code !== 0 && value.code !== 20_000_000) throw Error('ASR rejected request')
  return { text: typeof value.result?.text === 'string' ? value.result.text.slice(0, 12_000) : '', final: Boolean(flags & 2) }
}

function closeSocket(socket) {
  try { if (socket.readyState === 1) socket.close() } catch { /* Peer already closed. */ }
}

export function bridgeComposerAsr({ client, ark, maxBytes, settled }) {
  let sequence = 1, sentBytes = 0, pending, finishing = false, closed = false, latest = ''
  let resolveReady
  const ready = new Promise(resolve => { resolveReady = resolve })
  let timer = setTimeout(() => fail(), 5_000)
  let initialized = false

  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    resolveReady(false)
    pending = undefined
    closeSocket(client)
    closeSocket(ark)
    settled(Math.ceil(sentBytes * unitsPerSecond / bytesPerSecond))
  }
  function reply(value) {
    try { if (client.readyState === 1) client.send(JSON.stringify(value)) } catch { close() }
  }
  function fail() {
    try { reply({ type: 'error' }) } finally { close() }
  }
  function sendAudio(bytes, final) {
    ark.send(arkFrame(2, ++sequence, bytes, final))
    sentBytes += bytes.byteLength
  }
  function finish() {
    if (finishing) return
    finishing = true
    reply({ type: 'state', state: 'transcribing' })
    if (closed) return
    if (!pending) {
      reply({ type: 'final', text: '' })
      close()
      return
    }
    sendAudio(pending, true)
    pending = undefined
    clearTimeout(timer)
    timer = setTimeout(() => fail(), 12_000)
  }

  client.addEventListener('message', ({ data }) => {
    if (closed || finishing) return
    try {
      if (data === 'finish') { finish(); return }
      if (!(data instanceof ArrayBuffer) || data.byteLength === 0 || data.byteLength > 6400 || data.byteLength % 2) throw Error('invalid PCM')
      if (sentBytes + (pending?.byteLength ?? 0) + data.byteLength > maxBytes) {
        finish()
        return
      }
      if (pending) sendAudio(pending, false)
      pending = data
    } catch { fail() }
  })
  ark.addEventListener('message', ({ data }) => {
    if (closed) return
    try {
      const { text, final } = decodeArkAsr(data)
      if (!initialized) {
        initialized = true
        clearTimeout(timer)
        timer = setTimeout(() => { try { finish() } catch { fail() } }, 95_000)
        resolveReady(true)
      }
      if (text) latest = text
      if (final) {
        reply({ type: 'final', text: latest })
        close()
      } else if (text) reply({ type: 'partial', text })
    } catch { fail() }
  })
  client.addEventListener('close', close)
  client.addEventListener('error', close)
  ark.addEventListener('close', () => { if (!closed) fail() })
  ark.addEventListener('error', () => { if (!closed) fail() })
  try { ark.send(arkFrame(1, sequence, configuration)) } catch { fail() }
  return ready
}

export async function openComposerAsr({ env, ctx, send, ledger, userId, requestId, signal }) {
  const key = { userId, requestId }
  const { duplicate, heldUnits } = await ledger.reserve({
    ...key, amountUnits: maximumBytes * unitsPerSecond / bytesPerSecond, minimumUnits: unitsPerSecond
  })
  if (duplicate) return new Response(null, { status: 409 })
  let ark, status = 0
  let stage = 'connect'
  const upstreamAbort = new AbortController()
  const handshake = setTimeout(() => upstreamAbort.abort(), 3500)
  try {
    const upstream = await send(arkEndpoint, {
      headers: {
        Upgrade: 'websocket', 'X-Api-Key': env.ARK_AGENT_PLAN_KEY, 'X-Api-Resource-Id': resource,
        'X-Api-Connect-Id': requestId, 'X-Api-Request-Id': requestId, 'X-Api-Sequence': '-1'
      }, redirect: 'manual', signal: signal ? AbortSignal.any([signal, upstreamAbort.signal]) : upstreamAbort.signal
    })
    status = upstream.status
    stage = 'upgrade'
    ark = upstream.webSocket
    if (status !== 101 || !ark) {
      await upstream.body?.cancel()
      throw Error('ASR upgrade failed')
    }
    stage = 'accept'
    ark.binaryType = 'arraybuffer'
    ark.accept()
  } catch {
    // Only log the handshake stage and numeric status. Never include
    // provider response bodies, headers, audio or transcripts.
    console.warn('composer_asr_failed', requestId, upstreamAbort.signal.aborted ? 'timeout' : stage, status)
    if (ark) closeSocket(ark)
    await ledger.settle({ ...key, actualUnits: 0 })
    return new Response(null, { status: 503 })
  } finally { clearTimeout(handshake) }
  const { 0: client, 1: server } = new WebSocketPair()
  server.binaryType = 'arraybuffer'
  server.accept()
  const settled = actualUnits => ctx.waitUntil(ledger.settle({ ...key, actualUnits }).catch(() => {
    console.warn('composer_asr_settlement_failed', requestId)
  }))
  const maxBytes = Math.min(maximumBytes, Math.floor(heldUnits * bytesPerSecond / unitsPerSecond / 2) * 2)
  const ready = await bridgeComposerAsr({ client: server, ark, maxBytes, settled })
  if (!ready) {
    console.warn('composer_asr_failed', requestId, 'initialize', status)
    return new Response(null, { status: 503 })
  }
  return new Response(null, { status: 101, webSocket: client })
}
