import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { expect, it } from 'vitest'
import { inspectReleaseDifferential } from '../scripts/lib/release-differential-preflight.mjs'

const require = createRequire(import.meta.url)
const { compute7zCompressArgs } = require('app-builder-lib/out/targets/archive')
const { configureDifferentialAwareArchiveOptions } = require('app-builder-lib/out/targets/differentialUpdateInfoBuilder')
const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap')

it('keeps the differential NSIS compression profile independent of builder settings', () => {
  const original = process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
  process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL = '5'
  try {
    const args = compute7zCompressArgs('7z', configureDifferentialAwareArchiveOptions({}))
    expect(args.filter(arg => arg.startsWith('-mx='))).toEqual(['-mx=9'])
    expect(args.filter(arg => arg.startsWith('-mmt='))).toEqual(['-mmt=2'])
    expect(args).toEqual(expect.arrayContaining(['-md=1m', '-ms=off', '-mtm=off']))
    expect(compute7zCompressArgs('7z')).not.toContain('-mmt=2')
    expect(compute7zCompressArgs('zip')).toContain('-mx=5')
  } finally {
    if (original === undefined) delete process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL
    else process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL = original
  }
})

it('verifies the Windows installer blockmap and measures the difference against its predecessor', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'ework-windows-differential-'))
  try {
    const archive = path.join(root, 'installer.exe')
    const blockmap = archive + '.blockmap'
    await writeFile(archive, randomBytes(96 * 1024))
    const { size } = await buildBlockMap(archive, 'gzip', blockmap)
    const original = JSON.parse(gunzipSync(await readFile(blockmap)))
    const oldMap = structuredClone(original)
    const oldFile = oldMap.files[0]
    const difference = oldFile.sizes.at(-1)
    expect(difference).toBeLessThan(size)
    oldFile.checksums[oldFile.checksums.length - 1] = 'AAAAAAAAAAAAAAAAAAAAAAAA'

    const url = new URL('https://example.test/preview/windows/releases/v1.9.7/installer.exe.blockmap')
    const inspect = () => inspectReleaseDifferential({
      archive, blockmap, label: 'installer.exe',
      previous: { url, size },
      fetchImpl: async requested => {
        expect(requested).toEqual(url)
        return new Response(gzipSync(JSON.stringify(oldMap)))
      }
    })
    await expect(inspect()).resolves.toEqual({
      archiveBytes: size, downloadBytes: difference, reusedBytes: size - difference, ranges: 1
    })

    oldFile.checksums.fill('AAAAAAAAAAAAAAAAAAAAAAAA')
    await expect(inspect()).rejects.toThrow(/no reusable blocks/i)

    original.files[0].checksums[0] = 'AAAAAAAAAAAAAAAAAAAAAAAA'
    await writeFile(blockmap, gzipSync(JSON.stringify(original)))
    await expect(inspect()).rejects.toThrow(/local blockmap does not match/i)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
