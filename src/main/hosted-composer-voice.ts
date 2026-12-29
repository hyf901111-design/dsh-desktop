import { randomUUID } from 'node:crypto'
import WebSocket from 'ws'

export type HostedVoiceEvent =
  | { type: 'partial' | 'final'; text: string }
  | { type: 'error'; code: string; message: string }
  | { type: 'cancelled' }
  | { type: 'state'; state: 'transcribing' }

export type HostedComposerVoice = {
  write(bytes: Uint8Array): void
  writeFrame?(bytes: Uint8Array): Promise<void>
  finish(): void
  close(): void
}

export type HandshakeRejection = { status: number; retryAfter?: string }

// There is no background retry loop and audio is never sent twice. The
// next eligible utterance may open a new connection. Transient failures
// recover faster than a refusal (disabled account, auth or rate limit).
export class VoiceConnectionBackoff {
  private until = 0
  private delay = 3000

  get ready() {
    return Date.now() >= this.until
  }

  reset() {
    this.until = 0
    this.delay = 3000
  }

  settled(connected: boolean, refusal?: HandshakeRejection) {
    const now = Date.now()
    // A late result from a simultaneous attempt must not erase a pause.
    if (connected) {
      if (this.ready) this.reset()
      return
    }
    const transient = !refusal || refusal.status === 408 || refusal.status >= 500
    if (now < this.until && transient && !refusal?.retryAfter) return
    const wait = transient ? this.delay : 30_000
    this.delay = Math.min(30_000, wait * 2)
    const hint = refusal?.retryAfter?.trim()
    const retry = hint ? (/^\d+$/u.test(hint) ? Number(hint) * 1000 : Date.parse(hint) - now) : 0
    this.until = Math.max(this.until, now + Math.max(wait, Number.isFinite(retry) ? retry : 0))
  }
}

type HostedConnectionOptions = {
  origin: string
  authorization: string
  signal: AbortSignal
  receive(event: HostedVoiceEvent): void
  rejected?(failure:HandshakeRejection): void
  retryOpening?(): boolean
}

// Only the foreground online phrase can recover a stalled transport.
// No socket is handed to the sender until the handshake succeeds. Never
// race two sockets, retry an HTTP response or replay a byte of speech.
export async function connectHostedComposerVoice(options: HostedConnectionOptions): Promise<HostedComposerVoice | undefined> {
  if (options.signal.aborted) return undefined
  if (!options.retryOpening) return openVoiceSocket(options, 3500)
  const deadline = performance.now() + 4800
  let interrupted = false
  // A fresh transport needs time for both TLS and the speech service.
  // Leave 2.6 s of the shared budget for recovery. Never start it on
  // a service response or once a connection has accepted any audio.
  const first = await openVoiceSocket(options, 2200, () => { interrupted = true })
  if (first || !interrupted || options.signal.aborted || !options.retryOpening()) return first
  const remaining = Math.floor(deadline - performance.now())
  if (remaining >= 650 && !options.signal.aborted) return openVoiceSocket(options, Math.min(3000, remaining))
}

function openVoiceSocket(options: HostedConnectionOptions, handshakeTimeout: number, interrupted?: () => void): Promise<HostedComposerVoice | undefined> {
  const url = new URL('/v1/hosted-ai/composer-asr', options.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new Promise(resolve => {
    const socket = new WebSocket(url, {
      headers: { authorization: options.authorization, 'x-ework-request-id': randomUUID() },
      handshakeTimeout,
      maxPayload: 64_000,
      perMessageDeflate: false
    })
    let opened = false, closed = false, answered = false
    let deadline: ReturnType<typeof setTimeout> | undefined
    socket.once('upgrade', () => { answered = true; clearTimeout(deadline) })
    const close = () => {
      if (closed) return
      closed = true
      clearTimeout(deadline)
      options.signal.removeEventListener('abort', abort)
      socket.terminate()
      if (!opened) resolve(undefined)
    }
    const fail = () => {
      if (closed) return
      close()
      if (opened) options.receive({ type: 'error', code: 'cloud-asr-failed', message: '云端语音连接已中断，已识别的文字已保留。' })
    }
    const abort = () => {
      if (closed) return
      close()
      if (opened) options.receive({ type: 'cancelled' })
    }
    if (options.retryOpening) {
      deadline = setTimeout(() => {
        if (closed || opened || answered || options.signal.aborted) return
        interrupted?.()
        close()
      }, handshakeTimeout)
    }
    options.signal.addEventListener('abort', abort, { once: true })
    socket.on('error', (error: NodeJS.ErrnoException) => {
      // ws emits a plain Error without an errno on its own open timeout.
      if (!answered && !closed && !opened && (error.message === 'Opening handshake has timed out' ||
          ['ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN'].includes(error.code ?? ''))) interrupted?.()
      fail()
    })
    socket.on('close', fail)
    socket.once('unexpected-response', (_request, response) => {
      answered = true
      if (!closed) options.rejected?.({ status: response.statusCode ?? 0, retryAfter: response.headers['retry-after'] })
      // The WS library hands ownership of a rejected HTTP response to
      // this listener. Do not forward its body or headers to the UI.
      response.destroy()
      fail()
    })
    socket.once('open', () => {
      if (closed) return
      clearTimeout(deadline)
      opened = true
      resolve({
        write(bytes) {
          if (closed || socket.bufferedAmount > 64_000) throw Error('Cloud ASR cannot accept PCM')
          socket.send(bytes)
        },
        writeFrame(bytes) {
          return new Promise<void>((sent, failed) => {
            if (closed) return failed(Error('Voice session closed'))
            socket.send(bytes, error => error ? failed(error) : sent())
          })
        },
        finish() { if (!closed) socket.send('finish') },
        close
      })
    })
    socket.on('message', (bytes, binary) => {
      if (!opened || closed) return
      try {
        if (binary) throw Error('Unexpected binary result')
        const message = JSON.parse(bytes.toString())
        if (message?.type === 'state' && message.state === 'transcribing') {
          options.receive({ type: 'state', state: 'transcribing' })
          return
        }
        if (!['partial', 'final'].includes(message?.type) || typeof message.text !== 'string') throw Error('Invalid ASR result')
        if (message.type === 'final') close()
        options.receive({ type: message.type, text: message.text.slice(0, 12_000) })
      } catch { fail() }
    })
  })
}

export type OpenHostedVoice = (
  signal: AbortSignal, receive: (event: HostedVoiceEvent) => void, retryOpening?: () => boolean
) => Promise<HostedComposerVoice | undefined>
export type CommandTranscriber = {
  // Keep a provisional local decode only when the controller has
  // accepted the final as eligible for independent confirmation.
  (signal: AbortSignal, pending?: 'verify-choice'): Promise<string | undefined>
  // Only corroborate the two complete readings of an already parsed
  // fixed UI choice. No audio or extra transcript leaves the main side.
  confirmChoice?: (words: string, signal: AbortSignal, visibleLabel?: (remote: string) => boolean) => Promise<boolean>
  // Only after a hosted final, for two complete readings of the same
  // single list search. The decoder cannot introduce a third candidate.
  // A short term revised during recognition may also be vetoed, never
  // replaced, when the extra reading confirms the abandoned prefix.
  matchSearch?: (device: string, hosted: string, signal: AbortSignal) => Promise<'device' | 'hosted' | 'conflict' | undefined>
  // A narrow disagreement can only confirm a literal sidebar command
  // already heard by the hosted recognizer. Never propose a replacement.
  confirmSidebar?: (hosted: string, signal: AbortSignal) => Promise<boolean>
  // A local reading may veto a disputed final quantity. It cannot supply
  // text, an amount, or an alternative to the normal hosted confirmation.
  amountConflict?: (signal: AbortSignal) => Promise<boolean>
  // Only confirm a disputed row marker from the same completed clip.
  // No local text or workbook data is returned through this path.
  rowConfirmed?: (device: string, hosted: string) => boolean
  // The new column name must already be literal in all three readings.
  headerConfirmed?: (device: string, hosted: string) => boolean
  pixelsConfirmed?: (device: string, hosted: string) => boolean
  // A local-only repair of one reversible option. No network fallback.
  localRevision?: true | 'visible-pair'
  // Release a speculative socket without invoking transcription.
  discard?: () => void
}

// Keep this in sync with CommandAudio::prepare, including pre-roll and silence.
const commandAudioSeconds = 30
export const maxCommandAudioBytes = commandAudioSeconds * 32_000

// One authenticated socket per utterance. Audio may arrive before the
// handshake. Serialize writes and finish behind them, never behind the
// previous command's recognition. An empty result or cancellation is a veto.
export class HostedCommandStream {
  private readonly lifetime = new AbortController()
  private connection?: HostedComposerVoice
  private drain: Promise<void>
  private sent = false
  private reserved = false
  private readyAt?: number
  private bytes = 0
  private timer?: ReturnType<typeof setTimeout>
  private resolve!: (text: string | undefined) => void
  readonly result = new Promise<string | undefined>(resolve => { this.resolve = resolve })
  partial?: (text: string) => void
  // A late partial is evidence for this utterance only. It must never
  // update a newer utterance's preview or resolve an action.
  observe?: (text: string) => void

  constructor(open: OpenHostedVoice) {
    this.deadline(5000)
    this.drain = this.connect(open).catch(() => this.complete(undefined))
  }

  get closed() { return this.lifetime.signal.aborted }

  // A local reservation buys the gate some time, but cannot extend
  // the upstream recognizer's silent socket lifetime. Recheck immediately
  // before dispatch, never reconnect or replay after sending audio.
  idleExpired(allowance=0) {
    return !this.bytes && this.readyAt!==undefined && Date.now()-this.readyAt>=5000-allowance
  }

  // A connection warmed by the previous command can be nearly five
  // seconds old when the next utterance begins. Give the local gate one
  // bounded window to hear its object. Never send keepalives, renew an
  // idle timer in a loop, or extend an unfinished handshake.
  reserveForSpeech() {
    if (this.reserved || !this.connection || this.bytes || this.closed) return
    this.reserved = true
    this.deadline(5000)
  }

  private async connect(open: OpenHostedVoice) {
    const connection = await open(this.lifetime.signal, event => {
      if (this.closed) return
      if (event.type === 'error') this.complete(undefined)
      else if (event.type === 'cancelled' || (event.type === 'state' && !this.sent)) this.cancel()
      else if (event.type === 'final') this.complete(this.sent ? event.text.trim() : '')
      else if (event.type === 'partial' && this.bytes) {
        this.observe?.(event.text)
        if (!this.sent) this.partial?.(event.text)
      }
    })
    if (this.closed) return connection?.close()
    if (!connection) return this.complete(undefined)
    this.connection = connection
    this.readyAt = Date.now()
    // Authentication should not consume the ready socket's idle budget.
    if (!this.bytes) this.deadline(5000)
  }

  private deadline(ms: number) {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.complete(undefined), ms)
  }

  private complete(text: string | undefined) {
    if (this.closed) return
    clearTimeout(this.timer)
    this.partial = undefined
    this.observe = undefined
    this.lifetime.abort()
    this.connection?.close()
    this.resolve(text)
  }

  cancel() { this.complete('') }

  write(pcm: Uint8Array) {
    if (this.closed) return
    if (!pcm.byteLength || pcm.byteLength % 2 || this.bytes + pcm.byteLength > maxCommandAudioBytes) return this.cancel()
    if (!this.bytes) this.deadline((commandAudioSeconds+1)*1000)
    this.bytes += pcm.byteLength
    this.drain = this.drain.then(async () => {
      const socket = this.connection
      if (!socket || this.closed) return
      for (let at = 0; at < pcm.byteLength; at += 6400) {
        if (this.closed) return
        const frame = pcm.subarray(at,at+6400)
        if (socket.writeFrame) await socket.writeFrame(frame)
        else socket.write(frame)
      }
    }).catch(() => this.complete(undefined))
  }

  finish() {
    if (this.closed) return
    this.partial = undefined
    this.deadline(5000)
    this.drain = this.drain.then(() => {
      if (this.closed || this.sent || !this.connection) return
      this.sent = true
      this.connection.finish()
    }).catch(() => this.complete(undefined))
  }

  async read(signal: AbortSignal) {
    if (signal.aborted) { this.cancel(); return '' }
    const cancel = () => this.cancel()
    signal.addEventListener('abort', cancel, {once:true})
    try { return await this.result }
    finally { signal.removeEventListener('abort', cancel) }
  }
}

export function transcribeCommand(pcm: Uint8Array, open: OpenHostedVoice | HostedCommandStream, signal: AbortSignal): Promise<string | undefined> {
  if (signal.aborted) return Promise.resolve('')
  if (!pcm.byteLength || pcm.byteLength % 2 || pcm.byteLength > maxCommandAudioBytes) return Promise.resolve(undefined)
  const stream = typeof open === 'function' ? new HostedCommandStream(open) : open
  stream.write(pcm)
  stream.finish()
  return stream.read(signal)
}
