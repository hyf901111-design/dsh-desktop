import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { recordUpdateDiagnostic, updateLogCategory } from '../src/main/update/update-diagnostics'
import type { UpdateStatus } from '../src/shared/contracts'

let directory: string
beforeEach(async () => { directory = await mkdtemp(join(tmpdir(), 'odyssey-update-log-')) })
afterEach(async () => {
  vi.restoreAllMocks()
  await rm(directory, { recursive: true, force: true })
})

const base: UpdateStatus = { currentVersion: '2.0.6', availableVersion: '2.1.2', phase: 'downloading', manual: false }
it('limits updater console diagnostics to known codes, HTTP status and fixed categories', () => {
  expect(updateLogCategory(Error('Local update metadata HTTP 503 from /private'))).toBe('HTTP 503')
  expect(updateLogCategory('aborted /private')).toBe('interrupted')
  expect(updateLogCategory('ERR_UPDATER_INVALID_SIGNATURE /private')).toBe('ERR_UPDATER_INVALID_SIGNATURE')
  expect(updateLogCategory('sha512 checksum mismatch, expected AAAA, got BBBB')).toBe('checksum')
  expect(updateLogCategory('response body /private')).toBe('unknown')
  expect(updateLogCategory({ toString() { throw Error('do not stringify unknown objects') } })).toBe('unknown')
})

async function entries(count: number) {
  return vi.waitFor(async () => {
    const output = await readFile(join(directory, 'update.jsonl'), 'utf8')
    const lines = output.trim().split('\n').map(line => JSON.parse(line))
    expect(lines).toHaveLength(count)
    return lines
  })
}

it('logs preparation stages and final elapsed time without per-chunk noise or error details', async () => {
  const now = Date.now()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
  for (let percent = 0; percent <= 100; percent++) recordUpdateDiagnostic(directory, { ...base, percent })
  const preparing = { ...base, phase: 'preparing', prepareStartedAt: now } as const
  recordUpdateDiagnostic(directory, { ...preparing, prepareStage: 'checksum' })
  clock.mockReturnValue(now + 250)
  recordUpdateDiagnostic(directory, { ...preparing, prepareStage: 'verifying' })
  clock.mockReturnValue(now + 31000)
  const error = {
    ...base, phase: 'error', errorStage: 'install', failureReason: 'signature',
    message: 'ERR_UPDATER_INVALID_SIGNATURE at /Users/private/test.app?token=secret',
    releaseNotes: 'https://private.example/'
  } as const
  recordUpdateDiagnostic(directory, error)
  recordUpdateDiagnostic(directory, error)
  clock.mockRestore()
  const lines = await entries(4)
  expect(lines).toEqual([
    { ...base, at: now },
    { ...base, phase: 'preparing', at: now, prepareStage: 'checksum', prepareMs: 0 },
    { ...base, phase: 'preparing', at: now + 250, prepareStage: 'verifying', prepareMs: 250 },
    { ...base, phase: 'error', at: now + 31000, errorStage: 'install', failureReason: 'signature',
      code: 'ERR_UPDATER_INVALID_SIGNATURE', prepareMs: 31000 }
  ])
})

it('rotates the bounded log and drops malformed metadata, paths and unknown error codes', async () => {
  const capacity = 512 * 1024
  await writeFile(join(directory, 'update.jsonl'), Buffer.alloc(capacity))
  recordUpdateDiagnostic(directory, { ...base, phase: 'private' } as unknown as UpdateStatus)
  recordUpdateDiagnostic(directory, {
    ...base, phase: 'error', availableVersion: '2.1.2?token=secret', currentVersion: '/private',
    message: 'UNKNOWN_PRIVATE_CODE https://private.example', failureReason: 'timeout',
    errorStage: 'private' as UpdateStatus['errorStage']
  })
  expect(await entries(1)).toEqual([
    { at: expect.any(Number), phase: 'error', manual: false, failureReason: 'timeout' }
  ])
  expect((await stat(join(directory, 'update.previous.jsonl'))).size).toBe(capacity)
})

it('tolerates an inaccessible log directory', async () => {
  const file = join(directory, 'file')
  await writeFile(file, 'original')
  expect(() => recordUpdateDiagnostic(file, base)).not.toThrow()
  recordUpdateDiagnostic(directory, base)
  await entries(1)
  expect(await readFile(file, 'utf8')).toBe('original')
})
