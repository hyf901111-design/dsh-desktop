import { setTimeout as delay } from 'node:timers/promises'
import { createHostedChatIdleDeadline, hostedChatBridgeTimeoutMs } from '../../packages/dsh-research-task-runtime/hosted-ai-timeouts.js'

type ChatRequest = {
  send: typeof fetch
  origin: string
  body: Uint8Array<ArrayBuffer>
  authorization: string
  requestId: string
  signal: AbortSignal
}

const idHeader = 'x-ework-request-id'
const resumeHeader = 'x-ework-stream-resume'
const offsetHeader = 'x-ework-stream-offset'
const maximumBackoff = 10_000
// At the capped interval these allow the original ten-minute model call to settle.
const maxAttemptsWithoutBytes = 72
const maxResumeRequests = 128

function retryAfter(response: Response) {
  const value = response.headers.get('retry-after')
  if (!value) return 0
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isNaN(ms) ? 0 : Math.max(0, ms)
}

function discard(response: Response) {
  void response.body?.cancel().catch(() => {})
}

function confirmsResume(response: Response, id: string) {
  return response.headers.get(resumeHeader) === '1' && response.headers.get(idHeader) === id
}

function resumable(response: Response, id: string) {
  return response.status === 200 && response.body !== null &&
    /^text\/event-stream(?:\s*;|$)/i.test(response.headers.get('content-type')?.trim() ?? '') &&
    confirmsResume(response, id)
}

// The Worker emits canonical single-line SSE events. Track only the short terminal
// records across reads. Payload and offset always use the original bytes.
function streamTerminal() {
  let tail = '\n'
  return (bytes: Uint8Array) => {
    const text = tail + Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('latin1')
    tail = text.slice(-1100)
    return /\ndata: ?(?:\[DONE\]|\{"error":\{[^\r\n]{1,1024}\}\})\r?\n\r?\n/.test(text)
  }
}

export async function requestHostedChat(options: ChatRequest): Promise<Response> {
  const deadline = createHostedChatIdleDeadline(hostedChatBridgeTimeoutMs)
  const signal = AbortSignal.any([options.signal, deadline.signal])
  try {
    return await openHostedChat({ ...options, signal }, deadline)
  } catch (error) {
    deadline.dispose()
    throw error
  }
}

async function openHostedChat(
  { send, origin, body, authorization, requestId, signal }: ChatRequest,
  deadline: ReturnType<typeof createHostedChatIdleDeadline>
): Promise<Response> {
  const base = origin + '/v1/hosted-ai/chat/'
  const headers = { authorization, [idHeader]: requestId, [resumeHeader]: '1' }
  const post = () => send(base + 'completions', { method: 'POST', redirect: 'error', signal,
    headers: { ...headers, 'content-type': 'application/json' }, body })
  let offset = 0, attemptsWithoutBytes = 0, totalAttempts = 0, waitMs = 0
  let admissionPending = false

  async function resume(lifetime: AbortSignal) {
    for (;;) {
      lifetime.throwIfAborted()
      if (attemptsWithoutBytes >= maxAttemptsWithoutBytes || totalAttempts >= maxResumeRequests)
        throw Error('Hosted chat resume limit reached')
      if (waitMs) await delay(waitMs, undefined, { signal: lifetime })
      totalAttempts++
      attemptsWithoutBytes++
      waitMs = Math.min(maximumBackoff, 500 * 2 ** Math.min(5, attemptsWithoutBytes - 1))
      let response: Response
      try {
        response = await send(base + 'resume', { method: 'GET', redirect: 'error', signal: lifetime,
          headers: { ...headers, [offsetHeader]: String(offset) } })
      } catch (error) {
        lifetime.throwIfAborted()
        if (!(error instanceof TypeError)) throw error
        continue
      }
      if (response.status === 202 && confirmsResume(response, requestId)) admissionPending = true
      if (offset === 0 && response.status === 504 && confirmsResume(response, requestId) &&
          response.headers.get('x-ework-stream-terminal') === '1') return response
      const busy = response.status === 429 && confirmsResume(response, requestId) && response.headers.has('retry-after') &&
        (await response.clone().json().catch(() => undefined))?.error?.code === 'HOSTED_AI_STREAM_BUSY'
      if (busy || response.status === 202 || response.status >= 500) {
        // The captured signal interrupts a busy reader's Retry-After at the original deadline.
        waitMs = Math.max(waitMs, Math.min(busy ? hostedChatBridgeTimeoutMs : maximumBackoff, retryAfter(response)))
        discard(response)
        continue
      }
      if (response.status < 400 && (!resumable(response, requestId) || response.headers.get(offsetHeader) !== String(offset))) {
        discard(response)
        throw Error('Invalid hosted chat resume response')
      }
      return response
    }
  }

  let response: Response | undefined
  try {
    response = await post()
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof TypeError)) throw error
    waitMs = 500
  }
  if (response && [408, 502, 503, 504, 524].includes(response.status) && response.headers.get(idHeader) !== requestId && retryAfter(response) <= maximumBackoff) {
    waitMs = Math.max(500, retryAfter(response))
    discard(response)
    response = undefined
  }
  if (!response) {
    response = await resume(signal)
    // A lost initial POST may never have reached the gateway. Keep its original ID
    // so the ledger rejects a second admission even if a prior stream has expired.
    const noEndpoint = [404, 405].includes(response.status) && response.headers.get(resumeHeader) !== '1'
    const noStream = response.status === 410 && confirmsResume(response, requestId)
    if (!admissionPending && (noEndpoint || noStream)) {
      discard(response)
      signal.throwIfAborted()
      response = await post()
    }
  }
  if (response.status === 202 && confirmsResume(response, requestId)) {
    waitMs = Math.min(maximumBackoff, retryAfter(response))
    discard(response)
    response = await resume(signal)
  }
  if (!resumable(response, requestId)) {
    deadline.dispose()
    return response
  }

  const cancelled = new AbortController()
  const lifetime = AbortSignal.any([signal, cancelled.signal])
  let reader = response.body!.getReader()
  const terminal = streamTerminal()
  const stopReader = () => { void reader.cancel(lifetime.reason).catch(() => {}) }
  const dispose = () => {
    deadline.dispose()
    lifetime.removeEventListener('abort', stopReader)
  }
  lifetime.addEventListener('abort', stopReader, { once: true })
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        for (;;) {
          lifetime.throwIfAborted()
          const part = await reader.read().catch(() => undefined)
          lifetime.throwIfAborted()
          if (part && !part.done) {
            if (!part.value.byteLength) continue
            deadline.touch()
            controller.enqueue(part.value)
            offset += part.value.byteLength
            attemptsWithoutBytes = 0
            waitMs = 0
            if (terminal(part.value)) {
              controller.close()
              dispose()
              stopReader()
            }
            return
          }
          reader.releaseLock()
          const next = await resume(lifetime)
          if (next.status !== 200) {
            discard(next)
            throw Error('Hosted chat resume failed with HTTP ' + next.status)
          }
          reader = next.body!.getReader()
        }
      } catch (error) {
        dispose()
        stopReader()
        controller.error(error)
      }
    },
    cancel(reason) {
      cancelled.abort(reason)
      dispose()
    }
  })
  return new Response(stream, { status: response.status, headers: response.headers })
}
