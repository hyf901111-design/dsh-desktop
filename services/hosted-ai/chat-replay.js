const pageBytes = 64 * 1024
const pagesPerStream = 128
export const replayWindowBytes = pagesPerStream * pageBytes
const maxReaders = 4

export const replayRetentionMs = 120_000

const replayHeaders = requestId => ({
  'cache-control': 'no-store, no-transform',
  'x-content-type-options': 'nosniff',
  'x-ework-stream-resume': '1',
  'x-ework-request-id': requestId
})

const replayMessages = {
  HOSTED_AI_STREAM_GONE: '本次模型响应已无法续取。',
  HOSTED_AI_STREAM_OFFSET: '请求的字节位置超出可续取范围。',
  HOSTED_AI_STREAM_ROUTE_UNAVAILABLE: '模型响应暂时无法连接。',
  HOSTED_AI_STREAM_BUSY: '续取请求较多，请稍后重试。'
}

export function replayStatus(requestId, code, status) {
  const headers = replayHeaders(requestId)
  if (status === 202 || status === 429 || status === 503) headers['retry-after'] = '1'
  const result = status === 202 ? { status: 'pending', requestId } : { error: { code, message: replayMessages[code], requestId } }
  return Response.json(result, { status, headers })
}

export function streamOffset(request) {
  const value = request.headers.get('x-ework-stream-offset')
  if (!/^(0|[1-9][0-9]{0,15})$/.test(value ?? '')) return undefined
  const offset = Number(value)
  return Number.isSafeInteger(offset) ? offset : undefined
}

// Each reader pulls one private page slice at a time. A stalled connection never
// queues the provider's output or holds pages outside the 8 MiB sliding window.
export class ChatReplay {
  constructor(requestId) {
    this.requestId = requestId
    this.pages = []
    this.end = 0
    this.readers = new Set()
    this.expiresAt = undefined
  }

  get earliest() { return Math.max(0, this.end - replayWindowBytes) }

  get allocatedBytes() { return this.pages.length * pageBytes }

  wakeReaders() {
    for (const reader of this.readers) reader.wake?.()
  }

  append(bytes) {
    let copied = 0
    while (copied < bytes.byteLength) {
      const index = Math.floor(this.end / pageBytes) % pagesPerStream
      const start = this.end % pageBytes
      const count = Math.min(pageBytes - start, bytes.byteLength - copied)
      const page = this.pages[index] ??= new Uint8Array(pageBytes)
      page.set(bytes.subarray(copied, copied + count), start)
      copied += count
      this.end += count
    }
    this.wakeReaders()
  }

  finish() {
    this.expiresAt = Date.now() + replayRetentionMs
    this.wakeReaders()
  }

  expire() {
    this.pages.length = 0
    this.expiresAt = 0
    this.wakeReaders()
    this.readers.clear()
  }

  response(offset, resume) {
    const reject = (code, status) => replayStatus(this.requestId, code, status)
    if (offset < this.earliest || offset > this.end) return reject('HOSTED_AI_STREAM_OFFSET', 416)
    if (this.readers.size >= maxReaders) return reject('HOSTED_AI_STREAM_BUSY', 429)
    const reader = {}
    this.readers.add(reader)
    const release = () => {
      this.readers.delete(reader)
      reader.wake?.()
    }
    const body = new ReadableStream({
      pull: async controller => {
        while (this.readers.has(reader)) {
          if (this.expiresAt === 0 || offset < this.earliest) break
          if (offset < this.end) {
            const index = Math.floor(offset / pageBytes) % pagesPerStream
            const start = offset % pageBytes
            const count = Math.min(pageBytes - start, this.end - offset)
            controller.enqueue(this.pages[index].slice(start, start + count))
            offset += count
            return
          }
          if (this.expiresAt !== undefined) {
            release()
            controller.close()
            return
          }
          await new Promise(resolve => { reader.wake = resolve })
          reader.wake = undefined
        }
        release()
        controller.error(new Error('Hosted stream range unavailable'))
      },
      cancel: release
    }, { highWaterMark: 0 })
    const headers = { ...replayHeaders(this.requestId), 'content-type': 'text/event-stream' }
    if (resume) headers['x-ework-stream-offset'] = String(offset)
    return new Response(body, { headers })
  }
}
