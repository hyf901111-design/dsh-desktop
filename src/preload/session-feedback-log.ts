import { Unzip, UnzipInflate } from 'fflate'
import { isFeedbackLog } from '../../packages/dsh-research-collaboration/feedback-log.js'

export const feedbackLogImportEvent = 'sherlock:feedback-import-session-log'
export const feedbackLogFilename = 'ework-session-diagnostics.txt'
const journalLimit = 64 * 1024 * 1024
const lineLimit = 64 * 1024
const eventLimit = 200
const eventTypes = new Set(['turn/start', 'turn/end', 'step/start', 'step/end', 'tool/result'])
const reasons = new Set(['completed', 'aborted', 'blocked', 'error', 'max-tokens', 'interrupted'])
const errorCodes = new Set([
  'AUTH', 'RATE_LIMIT', 'TIMEOUT', 'NETWORK', 'CANCELLED', 'ABORTED', 'TRANSPORT',
  'CONTEXT_LENGTH', 'CONTEXT_OVERFLOW', 'INVALID_REQUEST', 'OVERLOADED', 'NO_ADAPTER',
  'MODEL_NOT_FOUND', 'UNKNOWN_MODEL', 'PROVIDER_ERROR', 'BAD_RESPONSE', 'MALFORMED_RESPONSE',
  'UNAVAILABLE', 'UNSUPPORTED', 'UNSUPPORTED_CONTENT', 'EMPTY_RESPONSE', 'CONNECTION_ERROR',
  'STREAM_ERROR', 'STREAM_CLOSED', 'STREAM_INTERRUPTED', 'QUOTA_EXCEEDED', 'SERVER_ERROR'
])
const integer = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

type JournalEvent = {
  type: string
  seq?: unknown
  time?: unknown
  data?: {
    turn?: unknown
    step?: unknown
    reason?: { kind: string; error?: { code: string; status?: unknown } }
    error?: unknown
    message?: { isError?: boolean; content?: Array<{ isError?: boolean }> }
  }
}

export function isFeedbackSessionId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/u.test(value)
}

function projectEvent(row: JournalEvent) {
  if (!eventTypes.has(row.type) || !integer(row.seq) || !integer(row.data?.turn)) return
  const data = row.data
  const parts = [`#${row.seq}`]
  if (integer(row.time)) parts.push(`time=${row.time}`)
  parts.push(row.type, `turn=${data.turn}`)
  if (integer(data.step)) parts.push(`step=${data.step}`)
  if (row.type === 'tool/result') {
    const failed = !!data.error || data.message?.isError === true ||
      (Array.isArray(data.message?.content) && data.message.content.some(block => block?.isError === true))
    parts.push(failed ? 'status=error' : 'status=completed')
  }
  if (row.type === 'turn/end') {
    const reason = data.reason?.kind
    parts.push(`reason=${reason && reasons.has(reason) ? reason : 'other'}`)
    if (reason === 'error') {
      const { code, status } = data.reason?.error ?? {}
      parts.push(`error=${code && errorCodes.has(code) ? code : 'UNKNOWN'}`)
      if (integer(status) && status >= 100 && status <= 599) parts.push(`http=${status}`)
    }
  }
  return parts.join(' ')
}

/** Read the first entry of the native export and cancel before reading attachments. */
export async function readSessionFeedbackLog(origin: string, sessionId: string, signal: AbortSignal, fetcher = fetch) {
  if (!isFeedbackSessionId(sessionId)) throw Error('Invalid session id')
  const url = new URL('/api/session.export', origin)
  url.searchParams.set('sessionId', sessionId)
  const response = await fetcher(url, { signal, credentials: 'same-origin', redirect: 'error' })
  if (!response.ok || !response.body) throw Error('Session log unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const events: string[] = []
  let discovered = false, verified = false, finished = false, truncated = false
  let count = 0, decodedBytes = 0, compressedBytes = 0
  let pending = '', skipLine = false

  function line(text: string) {
    if (!verified) {
      const header = JSON.parse(text)
      if (header?.type !== 'session' || header.id !== sessionId) throw Error('Session log identity mismatch')
      verified = true
      return
    }
    if (!text) return
    let row
    try { row = JSON.parse(text) } catch { return }
    const event = row && projectEvent(row)
    if (!event) return
    events[count % eventLimit] = event
    count++
  }
  function append(chunk: string) {
    let from = 0
    while (from < chunk.length) {
      const newline = chunk.indexOf('\n', from)
      const end = newline < 0 ? chunk.length : newline
      if (!skipLine && pending.length + end - from <= lineLimit) pending += chunk.slice(from, end)
      else if (!verified) throw Error('Session log header exceeds its limit')
      else { skipLine = true; pending = '' }
      if (newline < 0) break
      if (!skipLine) line(pending)
      pending = ''
      skipLine = false
      from = newline + 1
    }
  }
  const unzip = new Unzip(entry => {
    if (discovered) return
    discovered = true
    if (entry.name !== 'session.jsonl') throw Error('Session log entry missing')
    entry.ondata = (error, data, final) => {
      if (error) throw error
      if (truncated) return
      decodedBytes += data.length
      if (decodedBytes > journalLimit) { truncated = true; return }
      append(decoder.decode(data, { stream: !final }))
      if (final) {
        if (pending && !skipLine) line(pending)
        finished = true
      }
    }
    entry.start()
  })
  unzip.register(UnzipInflate)
  try {
    while (!finished && !truncated) {
      signal.throwIfAborted()
      const { value, done } = await reader.read()
      if (done) { unzip.push(new Uint8Array(), true); break }
      for (let offset = 0; offset < value.length && !finished && !truncated; offset += 4096) {
        const chunk = value.subarray(offset, offset + 4096)
        compressedBytes += chunk.length
        if (compressedBytes > journalLimit) { truncated = true; break }
        unzip.push(chunk)
      }
    }
  } finally {
    void reader.cancel().catch(() => {})
    reader.releaseLock()
  }
  signal.throwIfAborted()
  if (!verified || (!finished && !truncated)) throw Error('Incomplete session log')
  const start = count > eventLimit ? count % eventLimit : 0
  const log = [
    'EWork Odyssey session diagnostics',
    `session=${sessionId}`,
    `events=${events.length} of ${count}`,
    ...(truncated ? ['journal=partial (size limit)'] : []),
    ...events.slice(start), ...events.slice(0, start), ''
  ].join('\n')
  if (!isFeedbackLog(log)) throw Error('Invalid diagnostic log')
  return log
}
