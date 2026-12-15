import { link, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { alignUpdateAssets, prepareAlignedBundles } from '../scripts/lib/align-update-assets.mjs'

const block = 128 * 1024
const prefix = '// 字节 ' + 'a'.repeat(8 * block) + '\n'
const literal = JSON.stringify('图片'.repeat(block))
const script = prefix + 'const asset = ' + literal + '\nasset.length'

it('keeps assets aligned across edits and preserves the value and line count', () => {
  const first = alignUpdateAssets(script)
  const second = alignUpdateAssets('// edit\n' + script)
  const start = source => Buffer.byteLength(source.slice(0, source.indexOf('const asset')))
  expect(start(first) % block).toBe(0)
  expect(start(second)).toBe(start(first))
  expect(first.split('\n')).toHaveLength(script.split('\n').length)
  expect(runInNewContext(first)).toBe(2 * block)
  expect(alignUpdateAssets(first)).toBe(first)
  const template = prefix + 'const text = \na => \x60\nconst embedded = ' + literal + '\n\x60'
  expect(alignUpdateAssets(template)).toBe(template)
})

it('replaces only the staged copy, even when hard-linked to a source dependency', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'update-alignment-'))
  try {
    const source = path.join(root, 'original.js')
    const packed = path.join(root, 'out/main/index.js')
    await mkdir(path.dirname(packed), { recursive: true })
    await writeFile(source, script)
    await link(source, packed)
    await prepareAlignedBundles(root)
    await prepareAlignedBundles(root)
    expect(await readFile(source, 'utf8')).toBe(script)
    expect(await readFile(packed, 'utf8')).toBe(alignUpdateAssets(script))
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
