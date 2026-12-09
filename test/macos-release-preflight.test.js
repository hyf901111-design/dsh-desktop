import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, expect, it, vi } from 'vitest'
import { stringify } from 'yaml'
import { preflightProductionPublication } from '../scripts/publish-cloudflare-release.mjs'
import { normalizeZipTimestamps } from '../scripts/lib/normalize-zip-timestamps.mjs'

const require = createRequire(import.meta.url)
const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap')
const roots = []
const version = '1.9.7'
const previous = '1.9.6'
const channels = [
  ['latest/latest-mac.yml', 'sherlock-mac-arm64-legacy.zip'],
  ['notarized/latest/latest-mac.yml', 'sherlock-mac-arm64.zip']
]
const decode = data => JSON.parse(gunzipSync(data).toString('utf8'))

afterEach(async () => {
  vi.restoreAllMocks()
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture({ rawChannel } = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'ework-macos-publish-'))
  roots.push(root)
  await writeFile(path.join(root, 'entry'), Buffer.alloc(96 * 1024, 'a'))
  const plan = []
  const feeds = new Map()
  const oldMaps = new Map()
  const archives = new Map()
  const header = { 'x-sherlock-release-route': 'r2' }
  for (const [feed, archive] of channels) {
    const source = path.join(root, archive)
    execFileSync('/usr/bin/zip', ['-q', '-0', source, 'entry'], { cwd: root })
    if (feed !== rawChannel) await normalizeZipTimestamps(source)
    const sourceMap = source + '.blockmap'
    const { size } = await buildBlockMap(source, 'gzip', sourceMap)
    const key = `releases/v${version}/${archive}`
    plan.push({ phase: 'metadata', key: feed }, { phase: 'immutable', key, source },
      { phase: 'immutable', key: key + '.blockmap', source: sourceMap })
    const oldMap = decode(await readFile(sourceMap))
    const oldFile = oldMap.files[0]
    expect(oldFile.sizes.length).toBeGreaterThan(1)
    oldFile.checksums[oldFile.checksums.length - 1] = 'AAAAAAAAAAAAAAAAAAAAAAAA'
    const oldKey = `releases/v${previous}/${archive}`
    const file = { url: '/' + oldKey, size }
    feeds.set(feed, stringify({ version: previous, files: [file] }))
    oldMaps.set(oldKey + '.blockmap', gzipSync(JSON.stringify(oldMap)))
    archives.set(feed, { source, sourceMap, archive, size, difference: oldFile.sizes.at(-1) })
  }
  const fetchPublic = vi.fn(async (url, options) => {
    const key = url.pathname.slice(1)
    if (options?.method === 'HEAD') return new Response(null, { status: 404, headers: header })
    if (feeds.has(key)) return new Response(feeds.get(key), { headers: header })
    if (oldMaps.has(key)) return new Response(oldMaps.get(key), { headers: header })
    return new Response(null, { status: 404, headers: header })
  })
  return { plan, fetchPublic, archives, oldMaps }
}

it.each(channels)('blocks a raw ZIP for %s before making network requests', async (feed, archive) => {
  const { plan, fetchPublic, archives } = await fixture({ rawChannel: feed })
  const { source } = archives.get(feed)
  const original = await readFile(source)
  await expect(preflightProductionPublication(plan, { version }, fetchPublic)).rejects.toThrow(
    new RegExp(`${archive}.*timestamp`, 'i')
  )
  expect(fetchPublic).not.toHaveBeenCalled()
  expect(await readFile(source)).toEqual(original)
})

it('reports exact differential and archive bytes for both channels from their current public blockmaps', async () => {
  const { plan, fetchPublic, archives } = await fixture()
  const report = vi.spyOn(console, 'error').mockImplementation(() => {})
  for (const { source } of archives.values()) await chmod(source, 0o444)
  await preflightProductionPublication(plan, { version }, fetchPublic)
  for (const { archive, size, difference } of archives.values()) {
    const line = report.mock.calls.flat().find(value => value.includes(archive))
    expect(line).toContain(`${difference}/${size} bytes`)
    expect(fetchPublic.mock.calls.some(([url]) => url.pathname === `/releases/v${previous}/${archive}.blockmap`)).toBe(true)
  }
})

it('blocks a stale local blockmap even when its size still matches the ZIP', async () => {
  const { plan, fetchPublic, archives } = await fixture()
  const { sourceMap } = archives.get(channels[0][0])
  const stale = decode(await readFile(sourceMap))
  stale.files[0].checksums[0] = 'AAAAAAAAAAAAAAAAAAAAAAAA'
  await writeFile(sourceMap, gzipSync(JSON.stringify(stale)))
  await expect(preflightProductionPublication(plan, { version }, fetchPublic)).rejects.toThrow(/blockmap.*does not match/i)
})

it('blocks a missing previous blockmap for either active macOS channel', async () => {
  const { plan, fetchPublic, oldMaps } = await fixture()
  oldMaps.delete(`releases/v${previous}/${channels[1][1]}.blockmap`)
  await expect(preflightProductionPublication(plan, { version }, fetchPublic)).rejects.toThrow(/blockmap.*404/i)
})

it('blocks when the computed difference would require a full download', async () => {
  const { plan, fetchPublic, oldMaps } = await fixture()
  const key = `releases/v${previous}/${channels[0][1]}.blockmap`
  const oldMap = decode(oldMaps.get(key))
  oldMap.files[0].checksums.fill('AAAAAAAAAAAAAAAAAAAAAAAA')
  oldMaps.set(key, gzipSync(JSON.stringify(oldMap)))
  await expect(preflightProductionPublication(plan, { version }, fetchPublic)).rejects.toThrow(/no reusable blocks/i)
})
