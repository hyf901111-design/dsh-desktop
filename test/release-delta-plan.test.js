import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'vitest'
import { deflateRawSync, gzipSync } from 'node:zlib'
import { planReleaseDelta } from '../scripts/release-delta-plan.mjs'

async function files(t, extension) {
  const dir = await mkdtemp(join(tmpdir(), 'release-delta-'))
  t.onTestFinished(() => rm(dir, { recursive: true, force: true }))
  return Promise.all(['previous', 'next'].map(async name => {
    await mkdir(join(dir, name))
    return join(dir, name, 'app.' + extension)
  }))
}

async function pack(path, blocks, edit = () => {}) {
  const entry = { name: 'file', offset: 0, sizes: blocks.map(b => b.length), checksums: blocks.map(b => b[0].repeat(24)) }
  const map = { version: '2', files: [entry] }
  edit(entry, map)
  const json = JSON.stringify(map)
  const body = Buffer.from(blocks.join(''))
  if (path.endsWith('.AppImage')) {
    const raw = deflateRawSync(json)
    const size = Buffer.alloc(4)
    size.writeUInt32BE(raw.length)
    await writeFile(path, Buffer.concat([body, raw, size]))
  } else {
    await writeFile(path, body)
    await writeFile(path + '.blockmap', gzipSync(json))
  }
}

test('ZIP coalesces uploads and contiguous copies, retaining old offset zero', async t => {
  const [old, next] = await files(t, 'zip')
  await pack(old, ['AAA', 'B', 'CC', 'AAA'])
  await pack(next, ['CC', 'AAA', 'B', 'XX', 'Y', 'AAA', 'B'])
  assert.deepEqual(await planReleaseDelta(old, next), {
    previousSize: 9, size: 13, operations: [
      { offset: 0, length: 2, previousOffset: 4 },
      { offset: 2, length: 4, previousOffset: 0 },
      { offset: 6, length: 3 },
      { offset: 9, length: 4, previousOffset: 0 }
    ]
  })
})

test('EXE does not reuse a matching checksum of a different length', async t => {
  const [old, next] = await files(t, 'exe')
  await pack(old, ['A', 'B'])
  await pack(next, ['AA', 'C'])
  assert.deepEqual((await planReleaseDelta(old, next)).operations, [{ offset: 0, length: 3 }])
})

test('AppImage uploads the complete trailer, merging a changed final block', async t => {
  const [old, next] = await files(t, 'AppImage')
  await pack(old, ['A', 'B'])
  for (const final of ['B', 'C']) {
    await pack(next, ['A', final])
    const copy = final === 'B' ? 2 : 1
    const target = await readFile(next)
    assert.deepEqual(await planReleaseDelta(old, next), {
      previousSize: (await readFile(old)).length, size: target.length,
      operations: [{ offset: 0, length: copy, previousOffset: 0 }, { offset: copy, length: target.length - copy }]
    })
  }
  await writeFile(next, Buffer.from([1, 0, 0, 0, 9]))
  await assert.rejects(planReleaseDelta(old, next), /bounds/)
})

test('rejects unsupported paths, invalid blocks and incomplete coverage on either side', async t => {
  const [old, next] = await files(t, 'zip')
  await assert.rejects(planReleaseDelta('app.zip', next), /matching/)
  await assert.rejects(planReleaseDelta(old, next + '.exe'), /matching/)
  await assert.rejects(planReleaseDelta(old + '.dmg', next + '.dmg'), /matching/)
  await pack(old, ['A'])
  for (const edit of [
    (_, m) => { m.version = '1' }, (_, m) => m.files.push({}),
    e => { e.offset = 1 }, e => { e.name = 'other' },
    e => e.checksums.pop(), e => { e.checksums[0] = '' },
    e => { e.sizes = [0] }, e => { e.sizes = [0.5] }, e => { e.sizes = [32769] },
    e => { e.sizes = [2] }
  ]) {
    await pack(next, ['A'], edit)
    await assert.rejects(planReleaseDelta(old, next), /block|payload/)
    await assert.rejects(planReleaseDelta(next, old), /block|payload/)
  }
})
