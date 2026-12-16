import { buffer } from 'node:stream/consumers'
import { gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import tar from 'tar-stream'
import { stableSource } from '../scripts/stabilize-editor-source.mjs'

async function source(gid, content = 'source', mode = 0o644) {
  const output = tar.pack()
  const result = buffer(output)
  const files = [['src/main.js', content], ['LICENSE', 'terms']]
  for (const [name, body] of gid ? files : files.reverse()) {
    output.entry({ name, mode, gid, mtime: new Date(1000 + gid * 1000) }, body)
  }
  output.finalize()
  return gzipSync(await result)
}

it('ignores checkout metadata and ordering but preserves source edits and permissions', async () => {
  const old = await source(20)
  const fresh = await source(0)
  expect(fresh.equals(old)).toBe(false)
  expect(await stableSource(fresh, old)).toBe(old)
  const portable = await stableSource(fresh)
  expect(await stableSource(old)).toEqual(portable)
  expect(await stableSource(portable, Buffer.from('invalid'))).toEqual(portable)
  for (const change of [await source(0, 'edited'), await source(0, 'source', 0o755)]) {
    const result = await stableSource(change, old)
    expect(result).not.toEqual(portable)
    expect(result).toEqual(await stableSource(change))
  }
})
