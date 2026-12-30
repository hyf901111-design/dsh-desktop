import { expect, it, vi } from 'vitest'
import { parse, stringify } from 'yaml'
import { encodeReleasePart } from '../scripts/release-delta-upload.mjs'
import { rebuildReleasePart, priorReleaseKey } from '../scripts/release-delta-parts.mjs'
import { activeInstaller, updateOnlyRecord } from '../scripts/deferred-mac-installer.mjs'
import { parsePublisherArguments } from '../scripts/publish-cloudflare-release.mjs'

const key = 'releases/v2.1.3/sherlock-mac-arm64.zip'
const chunk = Buffer.concat([Buffer.from('a'), Buffer.alloc(6000, 7), Buffer.from('bc')])
const delta = { previous: '2.1.2', previousSize: 7000, operations: [{ offset: 1, length: 6000, previousOffset: 500 }] }

it('ships only the gaps, validates the rebuilt part, and restricts reads to this archive in an older release', async () => {
  const { header, body } = encodeReleasePart(delta, 0, chunk)
  const plan = JSON.parse(header)
  expect(body.toString()).toEqual('abc')
  const bucket = { get: vi.fn(async (name, { range }) => {
    expect(name).toBe('releases/v2.1.2/sherlock-mac-arm64.zip')
    expect(range).toEqual({ offset: 500, length: 6000 })
    return { size: 7000, range, arrayBuffer: async () => Buffer.alloc(6000, 7) }
  }) }
  expect(Buffer.from(await rebuildReleasePart(bucket, key, '2.1.3', plan, body))).toEqual(chunk)
  await expect(rebuildReleasePart(bucket, key, '2.1.3', plan, Buffer.from('abd'))).rejects.toThrow(/checksum/)
  for (const changes of [{ previous: '2.1.3' }, { previous: '../2.0.1' }, { copies: [[1, 500, 9000]] },
    { copies: [[1, 500, 6000], [100, 0, 20]] }, { length: -1 }]) {
    await expect(rebuildReleasePart(bucket, key, '2.1.3', { ...plan, ...changes }, body)).rejects.toThrow()
  }
  expect(bucket.get).toHaveBeenCalledTimes(2)
  expect(priorReleaseKey('preview/windows/releases/v2.1.3/a.exe', '2.1.3', '2.0.9')).toBe('preview/windows/releases/v2.0.9/a.exe')
  expect(priorReleaseKey(key, '2.1.3', '2.10.2')).toBeUndefined()
})

it('never advertises a missing installer and preserves the archive digest, release notes and other feeds', () => {
  const name = 'notarized/latest/latest-mac.yml'
  const zip = { url: '../../' + key, sha512: 'archive', size: 100 }
  const dmg = { url: zip.url.replace('.zip', '.dmg'), sha512: 'dmg', size: 10 }
  const mac = { version: '2.1.3', files: [zip, dmg], sha512: zip.sha512, path: zip.url, releaseNotes: '中文\nEnglish' }
  const release = { version: mac.version, feeds: { [name]: stringify(mac), other: 'unchanged' } }
  const current = { dmgVersion: '2.1.2', size: 123, sha512: Buffer.alloc(64).toString('base64') }
  const early = updateOnlyRecord(release, current)
  expect(parse(early.feeds[name])).toEqual({ ...mac, files: [zip] })
  expect(early.feeds.other).toBe('unchanged')
  expect(early.dmgVersion).toBe('2.1.2')
  expect(release.feeds[name]).toContain('.dmg')
  expect(() => updateOnlyRecord(release, { ...current, dmgVersion: '2.1.3' })).toThrow()
})

it('rejects unsupported workers, inconsistent Mac aliases and conflicting publication flags', async () => {
  const headers = { 'x-sherlock-release-route': 'r2', 'cache-control': 'no-store',
    'x-sherlock-desktop-version': '2.1.3', 'x-sherlock-sha512': Buffer.alloc(64).toString('base64'), 'content-length': '100' }
  const response = async () => new Response(null, { headers })
  await expect(activeInstaller(response)).rejects.toThrow()
  headers['x-sherlock-dmg-version'] = '2.1.2'
  expect((await activeInstaller(response)).dmgVersion).toBe('2.1.2')
  await expect(activeInstaller(async url => {
    if (url.pathname.includes('sherlock')) headers['content-length'] = '101'
    return response()
  })).rejects.toThrow()
  expect(() => parsePublisherArguments(['--stage-updates', '--finish-dmg'])).toThrow(/phase/)
})
