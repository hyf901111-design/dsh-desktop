import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { afterEach, expect, it } from 'vitest'
import { stringify } from 'yaml'

const exec = promisify(execFile)
const roots = []
const version = '1.8.5'
const commit = 'a'.repeat(40)
const targets = {
  'macos-arm64': [
    'sherlock-mac-arm64.zip', 'sherlock-mac-arm64.zip.blockmap',
    'sherlock-mac-arm64-legacy.zip', 'sherlock-mac-arm64-legacy.zip.blockmap',
    'sherlock-mac-arm64.dmg', 'latest-mac.yml', 'latest-mac-notarized.yml'
  ],
  'linux-x64': ['sherlock-linux-x64.AppImage', 'sherlock-linux-x64.deb', 'latest-linux.yml'],
  'windows-x64': ['sherlock-windows-x64-setup.exe', 'sherlock-windows-x64-setup.exe.blockmap', 'latest.yml']
}
const feeds = {
  'latest-mac.yml': ['sherlock-mac-arm64-legacy.zip'],
  'latest-mac-notarized.yml': ['sherlock-mac-arm64.zip', 'sherlock-mac-arm64.dmg'],
  'latest-linux.yml': ['sherlock-linux-x64.AppImage'],
  'latest.yml': ['sherlock-windows-x64-setup.exe']
}

const digest = (data) => createHash('sha512').update(data).digest('base64')

afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

async function fixture(options = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'ework-desktop-release-'))
  roots.push(root)
  for (const [target, files] of Object.entries(targets)) {
    const artifacts = {}
    for (const file of files) {
      const fileList = feeds[file]?.map(url => ({
        url,
        size: Buffer.byteLength(url),
        sha512: digest(url),
        ...(url.endsWith('.AppImage') ? { blockMapSize: 4 } : {})
      }))
      const text = fileList ? stringify({ version, files: fileList, path: fileList[0].url, sha512: fileList[0].sha512 }) : file
      artifacts[file] = { size: Buffer.byteLength(text), sha512: digest(text) }
      await writeFile(path.join(root, file), text)
    }
    if (options.omit !== target) {
      await writeFile(path.join(root, 'desktop-build-' + target + '.json'), JSON.stringify({
        schemaVersion: 1,
        target,
        version,
        commit: options.mismatch === target ? 'b'.repeat(40) : commit,
        artifacts,
        ...(target === 'windows-x64' ? { publisher: 'Example Publisher', signerThumbprint: 'A'.repeat(40) } : {})
      }))
    }
  }
  if (options.tamper) await writeFile(path.join(root, options.tamper), 'different data')
  return root
}

function preview(root, ...args) {
  return exec(process.execPath, [
    'scripts/publish-cloudflare-release.mjs', '--bucket', 'sherlock-releases',
    '--version', version, '--assets', root, '--prepared', path.join(root, 'prepared'),
    '--source-commit', commit, '--dry-run', ...args
  ])
}

it('assembles a single activation record after the three platforms’ immutable assets', async () => {
  const output = await preview(await fixture())
  const plan = JSON.parse(output.stdout)
  expect(plan.slice(0, -1).every(entry => entry.phase === 'immutable')).toBe(true)
  expect(plan.at(-1)).toMatchObject({ phase: 'activation', key: 'channels/desktop-stable.json' })
  const active = JSON.parse(await readFile(plan.at(-1).source, 'utf8'))
  expect(active.version).toBe(version)
  expect(Object.keys(active.feeds)).toEqual([
    'latest/latest.yml', 'latest/latest-linux.yml', 'latest/latest-mac.yml',
    'notarized/latest/latest-mac.yml'
  ])
  expect(plan.some(entry => entry.key.includes('desktop-build-'))).toBe(false)
})

it.each([
  [{ omit: 'linux-x64' }, /desktop-build-linux-x64/],
  [{ mismatch: 'windows-x64' }, /does not match.*source commit/],
  [{ tamper: 'sherlock-linux-x64.deb' }, /does not match.*sherlock-linux-x64.deb/]
])('rejects a missing, cross-commit, or modified build before planning publication', async (options, message) => {
  await expect(preview(await fixture(options))).rejects.toThrow(message)
})

it('requires installed-package acceptance tied to the exact build receipts', async () => {
  const root = await fixture()
  const evidenceDir = await mkdtemp(path.join(tmpdir(), 'ework-desktop-acceptance-'))
  roots.push(evidenceDir)
  const acceptance = path.join(evidenceDir, 'acceptance.json')
  const results = {}
  for (const target of Object.keys(targets)) {
    const receipt = await readFile(path.join(root, `desktop-build-${target}.json`))
    results[target] = {
      outcome: 'passed',
      evidence: `QA notes for ${target}`,
      buildReceiptSha512: createHash('sha512').update(receipt).digest('hex')
    }
  }
  const writeAcceptance = () => writeFile(acceptance, JSON.stringify({ schemaVersion: 1, version, commit, targets: results }))
  await writeAcceptance()
  await expect(preview(root, '--acceptance', acceptance)).resolves.toHaveProperty('stdout')
  const windows = results['windows-x64']
  for (const change of [{ outcome: 'failed' }, { buildReceiptSha512: '0'.repeat(128) }]) {
    results['windows-x64'] = { ...windows, ...change }
    await writeAcceptance()
    await expect(preview(root, '--acceptance', acceptance)).rejects.toThrow('exact build of windows-x64')
  }
  const { publishCloudflareRelease } = await import('../scripts/publish-cloudflare-release.mjs')
  await expect(publishCloudflareRelease({ bucket: 'sherlock-releases', version, sourceCommit: commit }))
    .rejects.toThrow('requires --acceptance')
})

it('checks versions, Worker reachability and immutable keys before activating a cohort', async () => {
  const { preflightProductionPublication } = await import('../scripts/publish-cloudflare-release.mjs')
  const plan = [
    { phase: 'immutable', key: 'releases/v1.8.5/sherlock-linux-x64.AppImage' },
    { phase: 'metadata', key: 'latest/latest-mac.yml' },
    { phase: 'metadata', key: 'latest/latest.yml' }
  ]
  const options = { version: '1.8.5', resume: false }
  function fetchWith({ current = '1.8.4', artifact = 404, routed = true, armFeed = 404 } = {}) {
    return async (url, request) => {
      if (request.method === 'HEAD') return new Response(null, {
        status: artifact, headers: routed ? { 'x-sherlock-release-route': 'r2' } : {}
      })
      if (url.pathname.endsWith('latest-mac.yml')) return new Response('version: ' + current)
      return new Response(null, { status: url.pathname.endsWith('linux-arm64.yml') ? armFeed : 404 })
    }
  }
  await expect(preflightProductionPublication(plan, options, fetchWith())).resolves.toBeUndefined()
  await expect(preflightProductionPublication(plan, options, fetchWith({ current: '1.8.5' }))).rejects.toThrow('must be newer')
  await expect(preflightProductionPublication(plan, options, fetchWith({ artifact: 200 }))).rejects.toThrow('Refusing to overwrite')
  await expect(preflightProductionPublication(plan, options, fetchWith({ routed: false }))).rejects.toThrow('Worker is not ready')
  await expect(preflightProductionPublication(plan, options, fetchWith({ armFeed: 200 }))).rejects.toThrow('requires an ARM64')
})

it('ships a manually installed Windows development build without advertising it to the signed updater', async () => {
  const root = await fixture()
  const installer = 'sherlock-dev-windows-x64-setup.exe'
  const target = 'windows-x64-preview'
  for (const filename of [...targets['windows-x64'], 'desktop-build-windows-x64.json']) {
    await rm(path.join(root, filename))
  }
  await writeFile(path.join(root, installer), 'preview')
  const receipt = {
    schemaVersion: 1, version, commit, target, channel: 'development', signatureStatus: 'NotSigned',
    artifacts: { [installer]: { size: 7, sha512: digest('preview') } }
  }
  await writeFile(path.join(root, 'desktop-build-' + target + '.json'), JSON.stringify(receipt))
  await expect(preview(root)).rejects.toThrow('desktop-build-windows-x64.json')
  const { stdout } = await preview(root, '--windows-preview')
  const plan = JSON.parse(stdout)
  const release = JSON.parse(await readFile(plan.at(-1).source, 'utf8'))
  expect(release.windowsPreview).toBe(installer)
  expect(release.feeds).not.toHaveProperty('latest/latest.yml')
  expect(plan.some(entry => entry.key === 'releases/v1.8.5/' + installer)).toBe(true)
  const { preflightProductionPublication } = await import('../scripts/publish-cloudflare-release.mjs')
  await expect(preflightProductionPublication([plan.at(-1)], { version }, async () =>
    new Response('version: 1.8.4', { headers: { 'x-sherlock-release-route': 'r2' } })))
    .rejects.toThrow('Windows stable feed')
  await writeFile(path.join(root, 'latest.yml'), 'version: 1.8.5')
  await expect(preview(root, '--windows-preview')).rejects.toThrow('Unexpected release asset')
})
