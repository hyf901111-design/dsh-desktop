import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { stringify } from 'yaml'
import { expect, it, vi } from 'vitest'
import { buildCloudflareReleasePlan } from '../scripts/cloudflare-release-plan.mjs'
import { publishCloudflareRelease } from '../scripts/publish-cloudflare-release.mjs'
import worker from '../scripts/sherlock-stable-download-worker.mjs'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))
vi.mock('../scripts/cloudflare-release-plan.mjs', () => ({ buildCloudflareReleasePlan: vi.fn() }))
vi.mock('../scripts/desktop-release-cohort.mjs', async importOriginal => ({
  ...await importOriginal(), requireDesktopReleaseSource: vi.fn(), verifyDesktopReleaseCohort: vi.fn()
}))
vi.mock('../scripts/lib/macos-release-preflight.mjs', () => ({
  verifyMacReleaseArchives: vi.fn(), reportMacReleaseDifferentials: vi.fn()
}))

it('publishes working update URLs first, pins the previous DMG and resumes only identical activations', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'deferred-dmg-'))
  t.onTestFinished(async () => { vi.unstubAllGlobals(); await rm(dir, { recursive: true, force: true }) })
  const digest = bytes => createHash('sha512').update(bytes).digest('base64')
  const key = 'channels/desktop-stable.json'
  const zip = 'releases/v2.1.3/sherlock-mac-arm64.zip'
  const dmg = zip.replace('.zip', '.dmg')
  const old = dmg.replace('2.1.3', '2.1.2')
  const current = 'notarized/latest/latest-mac.yml'
  function release(version) {
    const feeds = Object.fromEntries([current, 'latest/latest-mac.yml', 'latest/latest-linux.yml', 'latest/latest.yml']
      .map(name => [name, stringify({ version })]))
    if (version === '2.1.3') {
      const archive = { url: '../../' + zip, sha512: digest('zip'), size: 3 }
      feeds[current] = stringify({ version, files: [archive, { url: '../../' + dmg, sha512: digest('dmg'), size: 3 }],
        path: archive.url, sha512: archive.sha512 })
    }
    return JSON.stringify({ schemaVersion: 1, version, feeds })
  }
  const data = new Map([[key, release('2.1.2')], [old, 'old']])
  const bucket = {
    head: async name => {
      const body = data.get(name)
      if (body) return { size: body.length, customMetadata: { sha512: digest(body) },
        etag: 'test', httpEtag: '"test"', uploaded: new Date(), writeHttpMetadata() {} }
    },
    get: async (name, options) => {
      if (name === key) return { json: async () => JSON.parse(data.get(name)) }
      const body = data.get(name)
      return { body: options?.range ? body.slice(0, 1) : body }
    }
  }
  vi.stubGlobal('fetch', (url, init) => worker.fetch(new Request(url, init), { SHERLOCK_RELEASES: bucket }))
  const plan = []
  for (const [name, body] of [[zip, 'zip'], [dmg, 'dmg'], [key, release('2.1.3')]]) {
    const source = path.join(dir, path.basename(name))
    await writeFile(source, body)
    plan.push({ phase: name === key ? 'activation' : 'immutable', source, key: name })
  }
  buildCloudflareReleasePlan.mockResolvedValue(plan)
  spawn.mockImplementation((_, args) => {
    expect(args.slice(0, 3)).toEqual(['r2', 'object', 'put'])
    data.set(args[3].slice('sherlock-releases/'.length), readFileSync(args[args.indexOf('--file') + 1], 'utf8'))
    const child = new EventEmitter()
    queueMicrotask(() => child.emit('exit', 0))
    return child
  })
  const run = (phase, options = {}) => publishCloudflareRelease({ bucket: 'sherlock-releases', version: '2.1.3',
    sourceCommit: 'a'.repeat(40), acceptanceFile: 'test', phase, ...options })
  expect(await run('stage-updates', { dryRun: true })).toEqual([plan[0]])
  await run('stage-updates')
  expect(data.get(key)).toBe(release('2.1.2'))
  expect(data.has(dmg)).toBe(false)
  data.set(dmg, 'bad')
  await expect(run('activate-updates')).rejects.toThrow(/checksum/)
  data.delete(dmg)
  await run('activate-updates')
  const pending = JSON.parse(data.get(key))
  expect(pending.dmgVersion).toBe('2.1.2')
  expect(pending.feeds[current]).not.toContain('.dmg')
  expect(data.get(zip)).toBe('zip')
  expect(data.has(dmg)).toBe(false)
  await run('activate-updates', { resume: true })
  expect(spawn).toHaveBeenCalledTimes(2)
  data.set(key, JSON.stringify({ ...pending, feeds: { ...pending.feeds, [current]: 'unexpected' } }))
  await expect(run('finish-dmg')).rejects.toThrow(/does not match/)
  data.set(key, JSON.stringify(pending))
  await run('finish-dmg')
  expect(data.get(dmg)).toBe('dmg')
  expect(data.get(key)).toBe(release('2.1.3'))
  await run('finish-dmg', { resume: true })
  expect(spawn).toHaveBeenCalledTimes(4)
})
