import { readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { expect, it } from 'vitest'
import { patchStoredSessionIdentity } from '../scripts/lib/session-identity-list.mjs'

const source = patchStoredSessionIdentity(readFileSync('node_modules/@deepseek-ai/dsh-session-persistence-jsonl/lib/index.js', 'utf8'))
const method = source.match(/async listArtifacts(?:Unlocked)?\(signal\) \{([\s\S]*?return artifacts;\s*)\}/)[1]
const list = new Function('join', 'logSuffix', 'parseHeaderMeta', 'return async function(signal){'+method+'}')(
  posix.join, compression => compression === 'none' ? '.jsonl' : '.jsonl.zstd', JSON.parse,
)
const tick = () => new Promise(resolve => setTimeout(resolve, 1))

function fixture(projects) {
  const counts = { headers: 0, enumerations: 0, maxHeaders: 0, maxEnumerations: 0 }
  const backend = {
    compression: 'zstd',
    ensureRootEncoding() {},
    listProjectDirs: async () => projects.map((_, index) => index),
    listSessionDirs: async (index, signal) => {
      counts.enumerations++
      counts.maxEnumerations = Math.max(counts.maxEnumerations, counts.enumerations)
      try {
        await tick()
        signal?.throwIfAborted()
        if (projects[index] instanceof Error) throw projects[index]
        return projects[index]
      } finally { counts.enumerations-- }
    },
    oppositeCompression: () => 'none',
    exists: async path => path.endsWith('session.jsonl.zstd'),
    readFirstZstdLine: async path => {
      counts.headers++
      counts.maxHeaders = Math.max(counts.maxHeaders, counts.headers)
      try {
        await tick()
        return JSON.stringify({ id: path.split('/')[1] })
      } finally { counts.headers-- }
    },
    assertStoredIdentity: async () => {},
  }
  return { backend, counts }
}

it.each([1, 48])('preserves inventory order and bounds project and file reads for %i projects', async projectCount => {
  const projects = Array.from({length: projectCount}, (_, i) =>
    Array.from({length: projectCount === 1 ? 64 : 2}, (_, j) => '/row-'+i+'-'+j))
  const { backend, counts } = fixture(projects)
  const rows = await list.call(backend)
  expect(rows.map(row => row.header.id)).toEqual(projects.flat().map(dir => dir.slice(1)))
  expect(counts.maxHeaders).toBe(16)
  expect(counts.maxEnumerations).toBe(Math.min(16, projectCount))
  expect(counts.headers + counts.enumerations).toBe(0)
})

it('rejects the first directory or file failure in traversal order and waits for outstanding readers', async () => {
  const broken = Error('legacy project layout')
  for (const [projects, expected] of [
    [[['/duplicate'], ['/duplicate'], broken], 'duplicate JSONL session id'],
    [[broken, ['/duplicate'], ['/duplicate']], 'legacy project layout'],
  ]) {
    const { backend, counts } = fixture(projects)
    await expect(list.call(backend)).rejects.toThrow(expected)
    expect(counts.headers + counts.enumerations).toBe(0)
  }
})

it.each(['empty root', 'last empty project', 'last header'])('propagates cancellation during %s before releasing the inventory', async where => {
  const controller = new AbortController()
  const { backend, counts } = fixture(where === 'empty root' ? [] : where === 'last empty project' ? [[]] : [['/one']])
  const name = where === 'empty root' ? 'listProjectDirs' : where === 'last empty project' ? 'listSessionDirs' : 'assertStoredIdentity'
  const original = backend[name]
  backend[name] = async (...args) => {
    const result = await original(...args)
    controller.abort(Error('stop inventory'))
    return result
  }
  await expect(list.call(backend, controller.signal)).rejects.toThrow('stop inventory')
  expect(counts.headers + counts.enumerations).toBe(0)
})

