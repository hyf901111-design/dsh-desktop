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

export async function connectHostedComposerVoice(options: {
  origin: string
  authorization: string
  signal: AbortSignal
  receive(event: HostedVoiceEvent): void
}): Promise<HostedComposerVoice | undefined> {
  if (options.signal.aborted) return undefined
  const url = new URL('/v1/hosted-ai/composer-asr', options.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return new Promise(resolve => {
    const socket = new WebSocket(url, {
      headers: { authorization: options.authorization, 'x-ework-request-id': randomUUID() },
      handshakeTimeout: 3500,
      maxPayload: 64_000,
      perMessageDeflate: false
    })
    let opened = false, closed = false
    const close = () => {
      if (closed) return
      closed = true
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
    options.signal.addEventListener('abort', abort, { once: true })
    socket.on('error', fail)
    socket.on('close', fail)
    socket.once('open', () => {
      if (closed) return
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
  signal: AbortSignal, receive: (event: HostedVoiceEvent) => void
) => Promise<HostedComposerVoice | undefined>
export type CommandTranscriber = (signal: AbortSignal) => Promise<string | undefined>

// One already segmented command per authenticated socket. Only transport
// failures allow local fallback. An empty result or cancellation is a veto.
export function transcribeCommand(pcm: Uint8Array, open: OpenHostedVoice, signal: AbortSignal): Promise<string | undefined> {
  if (signal.aborted) return Promise.resolve('')
  if (!pcm.byteLength || pcm.byteLength % 2 || pcm.byteLength > 12 * 32_000) return Promise.resolve(undefined)
  return new Promise(resolve => {
    const lifetime = new AbortController()
    let connection: HostedComposerVoice | undefined
    let sent = false
    const cancel = () => finish('')
    const timer = setTimeout(() => finish(undefined), 5000)
    function finish(result: string | undefined) {
      if (lifetime.signal.aborted) return
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      lifetime.abort()
      connection?.close()
      resolve(result)
    }
    signal.addEventListener('abort', cancel, {once:true})
    const recognize = async () => {
      connection = await open(lifetime.signal, event => {
        if (event.type === 'cancelled') cancel()
        else if (event.type === 'error') finish(undefined)
        else if (event.type === 'final') finish(sent ? event.text.trim() : '')
        else if (event.type === 'state' && !sent) cancel()
      })
      if (lifetime.signal.aborted) { connection?.close(); return }
      if (!connection) return finish(undefined)
      // Drain each binary frame before writing another. Live dictation is
      // naturally paced by the microphone, a buffered clip is not.
      for (let at = 0; at < pcm.byteLength; at += 6400) {
        if (lifetime.signal.aborted) return
        const frame = pcm.subarray(at, at+6400)
        if (connection.writeFrame) await connection.writeFrame(frame)
        else connection.write(frame)
      }
      if (lifetime.signal.aborted) return
      sent = true
      connection.finish()
    }
    void recognize().catch(() => finish(undefined))
  })
}
