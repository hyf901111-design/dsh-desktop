import { strToU8, Zip, ZipDeflate, zipSync } from 'fflate'
import { expect, it, vi } from 'vitest'
import { readSessionFeedbackLog } from '../src/preload/session-feedback-log'

const id = 'session-current'
const archive = (headerId = id) => zipSync({
  'session.jsonl': strToU8([
    { type: 'session', id: headerId, cwd: '/private/workspace' },
    { type: 'user/message', data: { content: [{ type: 'text', text: 'private prompt' }] } },
    { type: 'turn/start', seq: 2, time: 10, data: { turn: 1 } },
    { type: 'tool/result', seq: 3, time: 20, data: { turn: 1, message: { isError: true, content: ['private tool output'] } } },
    { type: 'turn/end', seq: 4, time: 30, data: { turn: 1, reason: { kind: 'error', error: {
      code: 'RATE_LIMIT', status: 429, message: 'private bearer token', requestId: 'private provider request'
    } } } }
  ].map(row => JSON.stringify(row)).join('\n') + '\n'),
  'subagents/another/session.jsonl': strToU8('another session'),
  'media/picture.png': strToU8('raw attachment')
})

it('extracts only diagnostic events from the root session ZIP and drops message contents and files', async () => {
  const bytes = archive()
  const fetcher = vi.fn<typeof fetch>(async () => new Response(new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < bytes.length; offset += 17) controller.enqueue(bytes.slice(offset, offset + 17))
      controller.close()
    }
  })))
  const result = await readSessionFeedbackLog('http://127.0.0.1:4321', id, new AbortController().signal, fetcher)
  expect(String(fetcher.mock.calls[0]?.[0])).toBe('http://127.0.0.1:4321/api/session.export?sessionId=session-current')
  expect(result).toContain('turn/start turn=1')
  expect(result).toContain('tool/result turn=1 status=error')
  expect(result).toContain('turn/end turn=1 reason=error error=RATE_LIMIT http=429')
  expect(result).not.toMatch(/private|another session|raw attachment/)
})

it('rejects a mismatched journal and an unsuccessful download', async () => {
  const signal = new AbortController().signal
  await expect(readSessionFeedbackLog('http://127.0.0.1:4321', id, signal, async () =>
    new Response(Uint8Array.from(archive('other'))))).rejects.toThrow()
  await expect(readSessionFeedbackLog('http://127.0.0.1:4321', id, signal, async () =>
    new Response(null, { status: 404 }))).rejects.toThrow()
})

it('accepts the streamed ZIP format from the native exporter and skips following entries', async () => {
  let cancelled = false
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const zip = new Zip((error, bytes) => error ? controller.error(error) : controller.enqueue(bytes))
      const journal = new ZipDeflate('session.jsonl')
      zip.add(journal)
      journal.push(strToU8(JSON.stringify({ type: 'session', id }) + '\n'), false)
      journal.push(strToU8(JSON.stringify({ type: 'turn/end', seq: 2, data: { turn: 1, reason: { kind: 'completed' } } }) + '\n'), true)
      const media = new ZipDeflate('media/unrelated.png')
      zip.add(media)
      media.push(strToU8('other data'), false)
    },
    cancel() { cancelled = true }
  })
  const result = await readSessionFeedbackLog('http://127.0.0.1:4321', id, AbortSignal.timeout(2000),
    async () => new Response(stream))
  expect(result).toContain('turn/end turn=1 reason=completed')
  expect(result).not.toContain('other data')
  expect(cancelled).toBe(true)
})
