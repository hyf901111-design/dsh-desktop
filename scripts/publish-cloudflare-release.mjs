#!/usr/bin/env node

import { spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'yaml'
import { activeInstaller, deferredActivation } from './deferred-mac-installer.mjs'
import { buildCloudflareReleasePlan } from './cloudflare-release-plan.mjs'
import { releaseFileDigest, requireDesktopReleaseSource, verifyDesktopReleaseCohort } from './desktop-release-cohort.mjs'
import {
  copyR2Object,
  fetchCloudflareWorker,
  selectUploadTransport,
  uploadFileMultipart,
  validateExistingImmutableResponse
} from './cloudflare-r2-multipart-client.mjs'

import { DESKTOP_UPDATE_FEEDS, WINDOWS_STABLE_FEED, WINDOWS_PREVIEW_INSTALLER, windowsPreviewInstallerKey } from './desktop-release-channels.mjs'
import { reportMacReleaseDifferentials, verifyMacReleaseArchives } from './lib/macos-release-preflight.mjs'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export function parsePublisherArguments(argv) {
  const values = new Map()
  let dryRun = false
  let resume = false
  let windowsPreview = false
  let phase

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (['--stage-updates', '--activate-updates', '--finish-dmg'].includes(argument)) {
      if (phase) throw Error('Choose only one publication phase.')
      phase = argument.slice(2)
      continue
    }
    if (argument === '--dry-run') {
      dryRun = true
      continue
    }
    if (argument === '--windows-preview') {
      windowsPreview = true
      continue
    }
    if (argument === '--resume') {
      resume = true
      continue
    }
    if (!argument.startsWith('--')) throw new Error(`Unexpected argument: ${argument}`)
    const value = argv[index + 1]
    if (!value || value.startsWith('--')) throw new Error(`${argument} requires a value.`)
    values.set(argument.slice(2), value)
    index += 1
  }

  for (const required of ['bucket', 'version', 'assets', 'prepared']) {
    if (!values.get(required)) throw new Error(`--${required} is required.`)
  }
  const bucket = values.get('bucket')
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
    throw new Error(`Invalid R2 bucket name: ${bucket}`)
  }

  return {
    bucket,
    version: values.get('version'),
    tag: values.get('tag'),
    sourceCommit: values.get('source-commit'),
    acceptanceFile: values.get('acceptance'),
    assetDirectory: path.resolve(values.get('assets')),
    outputDirectory: path.resolve(values.get('prepared')),
    dryRun,
    ...(phase ? { phase } : {}),
    ...(windowsPreview ? { windowsPreview: true } : {}),
    resume
  }
}

export async function publishCloudflareRelease(options) {
  const production = options.bucket === 'sherlock-releases' && !options.dryRun
  if (production && !options.sourceCommit) throw new Error('Production publication requires --source-commit and a complete desktop release cohort.')
  if (production && !options.acceptanceFile) throw new Error('Production publication requires --acceptance for every packaged desktop target.')
  if (options.sourceCommit) await verifyDesktopReleaseCohort(options)
  if (production) await requireDesktopReleaseSource(options.version, options.sourceCommit)
  const plan = await buildCloudflareReleasePlan({
    ...options,
    activateDesktopCohort: options.bucket === 'sherlock-releases' && Boolean(options.sourceCommit)
  })
  const { phase } = options
  if (options.dryRun && !phase) return plan
  if (phase && (options.bucket !== 'sherlock-releases' || !options.sourceCommit || !['stage-updates', 'activate-updates', 'finish-dmg'].includes(phase))) {
    throw Error('Phased publishing requires a verified production release.')
  }
  const finishing = phase === 'finish-dmg'
  const staging = phase === 'stage-updates'
  const activating = phase === 'activate-updates'
  const activation = plan.find(entry => entry.phase === 'activation')
  const updateFiles = plan.filter(entry => entry.phase === 'immutable' && !entry.key.endsWith('.dmg'))
  const installers = plan.filter(entry => entry.phase === 'immutable' && entry.key.endsWith('.dmg'))
  const preview = phase && options.windowsPreview
    ? updateFiles.filter(entry => path.basename(entry.key).startsWith(WINDOWS_PREVIEW_INSTALLER))
      .map(entry => ({ ...entry, key: windowsPreviewInstallerKey(options.version) + (entry.key.endsWith('.blockmap') ? '.blockmap' : '') }))
    : []
  if (phase && options.windowsPreview && preview.length !== 2) throw Error('Expected the Windows preview installer and index.')
  let publish = plan
  let before, early
  if (phase) {
    if (installers.length !== 1 || !activation) throw Error('Expected one Mac installer and activation record')
    before = await activeInstaller()
    const alreadyActive = before.version === options.version
    const complete = alreadyActive && before.dmgVersion === options.version
    if (!complete) early = await deferredActivation(activation, before)
    if (alreadyActive && !staging && options.resume && (complete || activating)) {
      // Response lost after the final PUT. Accept only identical feeds and verified artifacts.
      await verifyDesktopActivation(complete ? activation : early)
      await verifyPublishedArtifacts([...(complete ? plan : updateFiles), ...preview])
      if (complete && before.sha512 !== (await releaseFileDigest(installers[0].source)).sha512) {
        throw Error('Unexpected installer for completed release.')
      }
      return []
    }
    if (finishing ? !alreadyActive || complete : alreadyActive || before.version !== before.dmgVersion) {
      throw Error('Unexpected active release or pending Mac installer.')
    }
    publish = staging ? updateFiles : activating ? [early] : [...installers, activation]
    if (options.dryRun) return publish
  }
  if (finishing) {
    // A same-version finish is permitted only for this exact temporary activation.
    await verifyDesktopActivation(early)
    await verifyMacReleaseArchives(plan)
  } else if (production) await preflightProductionPublication(plan, { ...options, resume: options.resume || activating })
  else await verifyMacReleaseArchives(plan)

  let uploads = await Promise.all(
    publish.map(async (entry) => ({
      entry,
      transport: selectUploadTransport((await stat(entry.source)).size)
    }))
  )
  if (options.resume || finishing) uploads = await skipVerifiedImmutableUploads(uploads, production)
  const needsMultipart = uploads.some(({ transport }) => transport === 'multipart')
  const multipart = needsMultipart
    ? await startMultipartWorker({ bucket: options.bucket, version: options.version })
    : undefined

  try {
    let verifiedImmutableUploads = false
    for (const { entry, transport } of uploads) {
      if (production && !verifiedImmutableUploads && entry.phase !== 'immutable') {
        await verifyPublishedArtifacts([...(activating ? updateFiles : plan), ...preview])
        if (phase) {
          if (JSON.stringify(before) !== JSON.stringify(await activeInstaller())) {
            throw Error('Desktop activation changed while publishing.')
          }
          if (finishing) await verifyDesktopActivation(early)
        }
        verifiedImmutableUploads = true
      }
      if (multipart && entry.key === 'download/sherlock-mac-arm64.dmg') {
        await copyR2Object({
          endpoint: multipart.endpoint,
          token: multipart.token,
          version: options.version,
          sourceKey: `releases/v${options.version}/sherlock-mac-arm64.dmg`,
          targetKey: entry.key,
          contentType: entry.contentType,
          cacheControl: entry.cacheControl
        })
      } else if (transport === 'multipart') {
        if (!multipart) throw new Error('Multipart upload proxy is unavailable.')
        await uploadFileMultipart({
          endpoint: multipart.endpoint,
          token: multipart.token,
          version: options.version,
          key: entry.key,
          source: entry.source,
          contentType: entry.contentType,
          cacheControl: entry.cacheControl,
          sha512: production && entry.phase === 'immutable' ? (await releaseFileDigest(entry.source)).sha512 : undefined,
          onProgress({ key, completedBytes, totalBytes }) {
            const percent = Math.floor((completedBytes / totalBytes) * 100)
            process.stderr.write(`R2 multipart ${key}: ${percent}%\n`)
          }
        })
      } else {
        await runWrangler([
          'r2',
          'object',
          'put',
          `${options.bucket}/${entry.key}`,
          '--remote',
          '--file',
          entry.source,
          '--content-type',
          entry.contentType,
          '--cache-control',
          entry.cacheControl
        ])
      }
    }
  } finally {
    await multipart?.stop()
  }
  if (staging) await verifyPublishedArtifacts(updateFiles)
  else if (production) await verifyDesktopActivation(activating ? early : activation)
  if (activating || finishing) {
    const live = await activeInstaller()
    const sameInstaller = live.dmgVersion === before.dmgVersion && live.sha512 === before.sha512 && live.size === before.size
    if (live.version !== options.version || (activating ? !sameInstaller : live.dmgVersion !== options.version)) {
      throw Error('Unexpected public Mac installer after activation.')
    }
    if (finishing && live.sha512 !== (await releaseFileDigest(installers[0].source)).sha512) {
      throw Error('The public installer differs from the verified Mac build.')
    }
  }
  return plan
}

const RELEASE_ORIGIN = 'https://updates.evanarts.com/'
const PUBLIC_REQUEST = { cache: 'no-store', redirect: 'error', headers: { 'user-agent': 'EWork Release Check' } }

// GenericProvider appends noCache even when the response itself forbids caching.
// Cloudflare matches the query as part of the route, so probe both public entry points.
async function readPublicFeed(key, fetchImpl, { requireWorker, activatedVersion } = {}) {
  const canonical = new URL(key, RELEASE_ORIGIN)
  const client = new URL(canonical)
  client.searchParams.set('noCache', Date.now().toString(32))
  const requests = [
    [canonical, PUBLIC_REQUEST],
    [client, { ...PUBLIC_REQUEST, headers: { 'user-agent': 'electron-builder', 'cache-control': 'no-cache' } }]
  ]
  const [bare, queried] = await Promise.all(requests.map(async ([url, options]) => {
    const response = await fetchImpl(url, options)
    const body = Buffer.from(await response.arrayBuffer())
    if (requireWorker && response.headers.get('x-sherlock-release-route') !== 'r2') {
      throw new Error(`The public release Worker is not ready for ${url.pathname}${url.search}.`)
    }
    if (activatedVersion && (response.headers.get('x-sherlock-desktop-version') !== activatedVersion ||
        !(response.headers.get('cache-control') ?? '').includes('no-store'))) {
      throw new Error(`Unexpected activation version or cache policy for ${url.pathname}${url.search}.`)
    }
    return { status: response.status, body }
  }))
  if (bare.status !== queried.status || (bare.status === 200 && !bare.body.equals(queried.body))) {
    throw new Error(`Canonical and electron-updater noCache responses differ for ${key}.`)
  }
  return bare
}

export async function verifyDesktopActivation(entry, fetchImpl = fetch) {
  const { version, feeds } = JSON.parse(await readFile(entry.source, 'utf8'))
  await Promise.all(Object.values(DESKTOP_UPDATE_FEEDS).map(async key => {
    const { status, body } = await readPublicFeed(key, fetchImpl, { requireWorker: true, activatedVersion: version })
    if (Object.hasOwn(feeds, key)) {
      if (status !== 200 || !body.equals(Buffer.from(feeds[key]))) {
        throw new Error(`Published feed does not match the desktop activation record for ${key}.`)
      }
    } else if (status !== 404) {
      throw new Error(`Inactive desktop update feed ${key} returned HTTP ${status}.`)
    }
  }))
}

export function compareVersions(left, right) {
  const leftParts = left.split('.').map(Number)
  const rightParts = right.split('.').map(Number)
  for (let index = 0; index < 3; index++) {
    if (leftParts[index] !== rightParts[index]) return leftParts[index] - rightParts[index]
  }
  return 0
}

export async function preflightProductionPublication(plan, { version, resume }, fetchImpl = fetch) {
  const macArchives = await verifyMacReleaseArchives(plan)
  const activation = plan.find(entry => entry.phase === 'activation')
  const feeds = activation
    ? Object.keys(JSON.parse(await readFile(activation.source, 'utf8')).feeds)
    : plan.filter(entry => entry.phase === 'metadata').map(entry => entry.key)
  const feedOptions = { requireWorker: Boolean(activation) }
  if (activation && !feeds.includes(WINDOWS_STABLE_FEED)) {
    const { status } = await readPublicFeed(WINDOWS_STABLE_FEED, fetchImpl, feedOptions)
    if (status !== 404) {
      throw new Error('An existing or unreadable Windows stable feed cannot be replaced by a development preview.')
    }
  }
  const armFeed = DESKTOP_UPDATE_FEEDS['latest-linux-arm64.yml']
  if (!feeds.includes(armFeed)) {
    const { status } = await readPublicFeed(armFeed, fetchImpl, feedOptions)
    if (status !== 404) throw new Error('A previous Linux ARM64 feed or an unreadable feed requires an ARM64 release cohort.')
  }

  const previousFeeds = new Map()
  await Promise.all(feeds.map(async key => {
    const { status, body } = await readPublicFeed(key, fetchImpl, feedOptions)
    if (status === 404 && !key.endsWith('latest-mac.yml')) return
    if (status !== 200) throw new Error(`Could not read the current update feed ${key}: HTTP ${status}.`)
    const metadata = parse(body.toString('utf8'))
    const previous = metadata?.version
    if (typeof previous !== 'string' || !/^\d+\.\d+\.\d+$/.test(previous)) throw new Error(`Invalid current version in ${key}.`)
    if (compareVersions(version, previous) <= 0) throw new Error(`The release must be newer than ${previous} in ${key}.`)
    previousFeeds.set(key, metadata)
  }))
  await reportMacReleaseDifferentials(macArchives, plan, previousFeeds, { version, origin: RELEASE_ORIGIN, fetchImpl })
  await Promise.all(plan.filter(entry => entry.phase === 'immutable').map(async entry => {
    const response = await fetchImpl(new URL(entry.key, RELEASE_ORIGIN), { ...PUBLIC_REQUEST, method: 'HEAD' })
    if (response.headers.get('x-sherlock-release-route') !== 'r2') {
      throw new Error(`The public release Worker is not ready for ${entry.key}.`)
    }
    if (response.status === 404) return
    if (resume && response.ok) return verifyPublishedArtifact(entry, response)
    if (response.ok) throw new Error(`Refusing to overwrite the immutable release object ${entry.key}.`)
    throw new Error(`Could not verify that ${entry.key} is unused: HTTP ${response.status}.`)
  }))
}

export async function verifyPublishedArtifacts(plan) {
  await Promise.all(plan.filter(entry => entry.phase === 'immutable').map(async entry => {
    const response = await fetch(new URL(entry.key, RELEASE_ORIGIN), { ...PUBLIC_REQUEST, method: 'HEAD' })
    await verifyPublishedArtifact(entry, response)
    if (!entry.key.endsWith('.blockmap')) {
      const range = await fetch(new URL(entry.key, RELEASE_ORIGIN), {
        ...PUBLIC_REQUEST, headers: { ...PUBLIC_REQUEST.headers, range: 'bytes=0-0' }
      })
      if (range.status !== 206 || range.headers.get('content-range') !== `bytes 0-0/${(await stat(entry.source)).size}`) {
        await range.body?.cancel()
        throw new Error(`Could not verify single-range downloads for ${entry.key}.`)
      }
      if ((await range.arrayBuffer()).byteLength !== 1) throw new Error(`Incorrect single-range response for ${entry.key}.`)
    }
  }))
}

export async function verifyPublishedArtifact(entry, response) {
  validateExistingImmutableResponse({ key: entry.key, localSize: (await stat(entry.source)).size, response })
  const remoteSha512 = response.headers.get('x-sherlock-sha512')
  if (remoteSha512) {
    if (remoteSha512 === (await releaseFileDigest(entry.source)).sha512) return
  } else {
    // R2 exposes its own computed checksum for objects uploaded in one PUT.
    const remoteMd5 = response.headers.get('x-sherlock-md5')
    if (remoteMd5) {
      const hash = createHash('md5')
      for await (const chunk of createReadStream(entry.source)) hash.update(chunk)
      if (remoteMd5 === hash.digest('hex')) return
    }
  }
  throw new Error(`Could not verify immutable object checksum for ${entry.key}.`)
}

async function skipVerifiedImmutableUploads(uploads, production) {
  const pending = []
  for (const upload of uploads) {
    if (upload.entry.phase !== 'immutable') {
      pending.push(upload)
      continue
    }
    const response = await fetch(`https://updates.evanarts.com/${upload.entry.key}`, {
      ...PUBLIC_REQUEST,
      method: 'HEAD'
    })
    if (response.status === 404) {
      pending.push(upload)
      continue
    }
    if (production) await verifyPublishedArtifact(upload.entry, response)
    else validateExistingImmutableResponse({ key: upload.entry.key, localSize: (await stat(upload.entry.source)).size, response })
    process.stderr.write(`R2 resume verified existing ${upload.entry.key}\n`)
  }
  return pending
}

export async function startMultipartWorker({ bucket, version, windowsPreviewOnly = false }) {
  const root = await mkdtemp(path.join(tmpdir(), 'sherlock-r2-multipart-'))
  const config = path.join(root, 'wrangler.toml')
  const workerName = `sherlock-release-upload-${randomBytes(4).toString('hex')}`
  await writeFile(
    config,
    [
      `name = "${workerName}"`,
      'compatibility_date = "2026-08-25"',
      'workers_dev = true',
      '',
      '[[r2_buckets]]',
      'binding = "SHERLOCK_RELEASES"',
      `bucket_name = "${bucket}"`,
      ''
    ].join('\n'),
    'utf8'
  )
  const token = randomBytes(32).toString('hex')
  let deployed = false
  let endpoint
  try {
    const output = await runWranglerCaptured(
      [
        'deploy',
        path.join(projectRoot, 'scripts', 'cloudflare-r2-multipart-worker.mjs'),
        '--config',
        config,
        '--var',
        `RELEASE_UPLOAD_TOKEN:${token}`,
        '--var',
        `RELEASE_VERSION:${version}`,
        ...(windowsPreviewOnly ? ['--var', 'RELEASE_NAMESPACE:windows-preview'] : [])
      ],
      token
    )
    deployed = true
    endpoint = output.match(/https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/)?.[0]
    if (!endpoint) throw new Error(`Wrangler did not report the multipart Worker URL.\n${output}`)
    await waitForMultipartWorker({ endpoint, token })
  } catch (error) {
    if (deployed) {
      await runWrangler(['delete', workerName, '--config', config, '--force']).catch(() => {})
    }
    await rm(root, { recursive: true, force: true })
    throw error
  }

  let stopped = false
  return {
    endpoint,
    token,
    async stop() {
      if (stopped) return
      stopped = true
      try {
        await runWrangler(['delete', workerName, '--config', config, '--force'])
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    }
  }
}

function runWranglerCaptured(arguments_, redactedValue) {
  const executable = wranglerExecutable()
  return new Promise((resolve, reject) => {
    const child = spawn(
      executable,
      [...arguments_, '--install-skills=false'],
      {
        cwd: projectRoot,
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32'
      }
    )
    let output = ''
    const collect = (chunk) => {
      output += chunk
    }
    child.stdout.on('data', collect)
    child.stderr.on('data', collect)
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      const sanitized = redactedValue ? output.replaceAll(redactedValue, '[REDACTED]') : output
      if (code === 0) resolve(sanitized)
      else {
        reject(
          new Error(
            `Wrangler exited with ${signal ? `signal ${signal}` : `code ${code}`}.\n${sanitized}`
          )
        )
      }
    })
  })
}

async function waitForMultipartWorker({ endpoint, token }) {
  const deadline = Date.now() + 120_000
  while (Date.now() < deadline) {
    try {
      const response = await fetchCloudflareWorker(`${endpoint}/health`, {
        headers: { authorization: `Bearer ${token}` }
      })
      if (response.ok) return
    } catch {
      // The new workers.dev route has not propagated yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`Timed out waiting for multipart Worker at ${endpoint}.`)
}

export function runWrangler(arguments_) {
  const executable = wranglerExecutable()
  return new Promise((resolve, reject) => {
    const child = spawn(executable, [...arguments_, '--install-skills=false'], {
      cwd: projectRoot,
      env: process.env,
      stdio: 'inherit',
      shell: process.platform === 'win32'
    })
    child.once('error', reject)
    child.once('exit', (code, signal) => {
      if (code === 0) resolve()
      else reject(new Error(`Wrangler exited with ${signal ? `signal ${signal}` : `code ${code}`}.`))
    })
  })
}

function wranglerExecutable() {
  return path.join(
    projectRoot,
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler'
  )
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : ''
if (invokedPath === fileURLToPath(import.meta.url)) {
  try {
    const options = parsePublisherArguments(process.argv.slice(2))
    const plan = await publishCloudflareRelease(options)
    if (options.dryRun) process.stdout.write(`${JSON.stringify(plan, null, 2)}\n`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
