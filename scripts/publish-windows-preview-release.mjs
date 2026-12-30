import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { WINDOWS_PREVIEW_INSTALLER, WINDOWS_PREVIEW_MANIFEST_PATH, windowsPreviewInstallerKey } from './desktop-release-channels.mjs'
import { releaseFileDigest, requireDesktopReleaseSource } from './desktop-release-cohort.mjs'
import { uploadFileMultipart } from './cloudflare-r2-multipart-client.mjs'
import { inspectReleaseDifferential } from './lib/release-differential-preflight.mjs'
import { verifyPreviewUpdateManifest } from './lib/windows-preview-update.mjs'
import { compareVersions, runWrangler, startMultipartWorker, verifyPublishedArtifact, verifyPublishedArtifacts } from './publish-cloudflare-release.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const origin = 'https://updates.evanarts.com'
const bucket = 'sherlock-releases'
const manifestKey = WINDOWS_PREVIEW_MANIFEST_PATH.slice(1)
const noCache = 'no-store, no-cache, max-age=0, must-revalidate'
const immutableCache = 'public, max-age=31536000, immutable'
const request = { cache: 'no-store', redirect: 'error' }

const { values } = parseArgs({ options: {
  assets: { type: 'string' }, manifest: { type: 'string' }, acceptance: { type: 'string' }, publish: { type: 'boolean' }, stage: { type: 'boolean' }
} })
if (!values.assets || !values.manifest || !values.acceptance) {
  throw Error('Provide --assets, --manifest and --acceptance. Add --publish to write to the Windows preview channel.')
}

const receiptBytes = await readFile(path.join(values.assets, 'desktop-build-windows-x64-preview.json'))
const receipt = JSON.parse(receiptBytes)
const { version, commit, previewUpdatePublicKey } = receipt
if (receipt.schemaVersion !== 1 || receipt.target !== 'windows-x64-preview' || receipt.channel !== 'development' ||
    receipt.signatureStatus !== 'NotSigned' || !/^[a-f0-9]{40}$/.test(commit ?? '')) {
  throw Error('A matching unsigned Windows preview build receipt is required.')
}
await requireDesktopReleaseSource(version, commit)
const acceptance = JSON.parse(await readFile(values.acceptance, 'utf8'))
const verification = acceptance.targets?.['windows-x64-preview']
if (acceptance.schemaVersion !== 1 || acceptance.version !== version || acceptance.commit !== commit ||
    verification?.outcome !== 'passed' || verification.buildReceiptSha512 !== createHash('sha512').update(receiptBytes).digest('hex') ||
    typeof verification.evidence !== 'string' || !verification.evidence.trim()) {
  throw Error('Passed Windows installation acceptance must match the build receipt.')
}

const files = [WINDOWS_PREVIEW_INSTALLER, `${WINDOWS_PREVIEW_INSTALLER}.blockmap`]
if (Object.keys(receipt.artifacts ?? {}).length !== files.length) throw Error('Expected the installer and its blockmap in the build receipt.')
const plan = await Promise.all(files.map(async (file, index) => {
  const source = path.resolve(values.assets, file)
  const actual = await releaseFileDigest(source)
  const declared = receipt.artifacts[file]
  if (declared?.sha512 !== actual.sha512 || declared.size !== actual.size) throw Error(`Unexpected bytes in ${file}.`)
  return {
    source, key: windowsPreviewInstallerKey(version) + (index ? '.blockmap' : ''),
    phase: 'immutable', contentType: 'application/octet-stream', ...actual
  }
}))
const manifestFile = path.resolve(values.manifest)
const manifest = await readFile(manifestFile, 'utf8')
const info = verifyPreviewUpdateManifest(manifest, previewUpdatePublicKey)
const [installer, blockmap] = plan
if (info.version !== version || info.files[0].sha512 !== installer.sha512 || info.files[0].size !== installer.size) {
  throw Error('The signed manifest must match this installer and its version.')
}

const previous = await readPublishedManifest()
const previousInfo = previous !== undefined && previous !== manifest
  ? verifyPreviewUpdateManifest(previous, previewUpdatePublicKey)
  : undefined
if (previousInfo && compareVersions(version, previousInfo.version) <= 0) {
  throw Error('A new Windows preview must be newer than the current preview channel version.')
}
const differential = await inspectReleaseDifferential({
  archive: installer.source, blockmap: blockmap.source, label: WINDOWS_PREVIEW_INSTALLER,
  previous: previousInfo && {
    url: new URL(windowsPreviewInstallerKey(previousInfo.version) + '.blockmap', origin),
    size: previousInfo.files[0].size
  }
})
if (differential) {
  const { archiveBytes, downloadBytes, reusedBytes, ranges } = differential
  console.error(`Windows Dev differential ${previousInfo.version} → ${version}: ${downloadBytes}/${archiveBytes} bytes (${(100 * downloadBytes / archiveBytes).toFixed(1)}%), ${reusedBytes} bytes reused, ${ranges} planned ranges.`)
  if (downloadBytes > reusedBytes) {
    console.error('Windows Dev differential downloads more bytes than it reuses. Review the build and compression inputs before activation.')
  }
}

if (values.stage && values.publish) throw Error('Select either --stage or --publish.')
if (!values.publish && !values.stage) {
  console.log(JSON.stringify({ version, commit, assets: plan.map(({ key, size }) => ({ key, size })), activation: manifestKey }, null, 2))
} else {
  execFileSync(process.execPath, ['scripts/verify-formal-git-state.mjs'], { cwd: root, stdio: 'inherit' })
  const missing = []
  for (const entry of plan) {
    const response = await fetch(`${origin}/${entry.key}`, { ...request, method: 'HEAD' })
    if (response.headers.get('x-sherlock-release-route') !== 'r2') throw Error(`The preview route is missing for ${entry.key}.`)
    if (response.status === 404) missing.push(entry)
    else await verifyPublishedArtifact(entry, response)
  }
  for (const entry of missing) {
    if (entry === installer) {
      const uploader = await startMultipartWorker({ bucket, version, windowsPreviewOnly: true })
      try {
        await uploadFileMultipart({
          ...uploader, version, ...entry, cacheControl: immutableCache,
          onProgress: ({ completedBytes, totalBytes }) => console.error(`Windows preview upload ${Math.floor(completedBytes / totalBytes * 100)}%`)
        })
      } finally {
        await uploader.stop()
      }
    } else {
      await putObject(entry.key, entry.source, entry.contentType, immutableCache)
    }
  }
  await verifyPublishedArtifacts(plan)
  if (await readPublishedManifest() !== previous) throw Error('The Windows preview channel changed during the upload.')
  if (!values.stage) {
    if (previous !== manifest) await putObject(manifestKey, manifestFile, 'application/json', noCache)
    try {
      for (const query of ['', `?noCache=${Date.now()}`]) {
        const published = await readPublishedManifest(query)
        if (published !== manifest || verifyPreviewUpdateManifest(published, previewUpdatePublicKey).version !== version) {
          throw Error('The public Windows preview manifest does not match the signed release.')
        }
      }
    } catch (error) {
      if (previous !== manifest) await restoreManifest(previous)
      throw error
    }
    console.log(`${origin}/${installer.key}`)
  }
}

async function readPublishedManifest(query = '') {
  const response = await fetch(`${origin}${WINDOWS_PREVIEW_MANIFEST_PATH}${query}`, request)
  if (response.headers.get('x-sherlock-release-route') !== 'r2') throw Error('The Windows preview manifest route is missing.')
  if (response.status === 404) return undefined
  if (!response.ok || !response.headers.get('cache-control')?.includes('no-store')) {
    throw Error(`Windows preview manifest is unavailable or cacheable (HTTP ${response.status}).`)
  }
  return await response.text()
}

function putObject(key, file, type, cacheControl) {
  return runWrangler(['r2', 'object', 'put', `${bucket}/${key}`, '--remote', '--file', file,
    '--content-type', type, '--cache-control', cacheControl])
}

async function restoreManifest(previous) {
  if (previous === undefined) return runWrangler(['r2', 'object', 'delete', `${bucket}/${manifestKey}`, '--remote'])
  const directory = await mkdtemp(path.join(tmpdir(), 'ework-windows-preview-rollback-'))
  try {
    const backup = path.join(directory, 'manifest.json')
    await writeFile(backup, previous)
    await putObject(manifestKey, backup, 'application/json', noCache)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
