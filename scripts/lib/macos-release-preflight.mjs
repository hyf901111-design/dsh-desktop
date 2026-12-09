import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'
import { DESKTOP_UPDATE_FEEDS } from '../desktop-release-channels.mjs'
import { verifyZipTimestamps } from './normalize-zip-timestamps.mjs'

const require = createRequire(import.meta.url)
const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap')
const { computeOperations, OperationKind } = require('electron-updater/out/differentialDownloader/downloadPlanBuilder')
const logger = { info() {}, warn() {}, error() {} }

export async function verifyMacReleaseArchives(plan) {
  const archives = []
  for (const entry of plan) {
    if (entry.phase !== 'immutable') continue
    const name = path.posix.basename(entry.key)
    const match = /^sherlock-mac-(?:arm64|x64)(-legacy)?\.zip$/.exec(name)
    if (!match) continue
    try {
      await verifyZipTimestamps(entry.source)
    } catch (error) {
      throw new Error(`${name}: ZIP timestamp verification failed: ${error.message} Use the final dist-release output from prepare-macos-dual-release.mjs.`, { cause: error })
    }
    const feed = DESKTOP_UPDATE_FEEDS[match[1] ? 'latest-mac.yml' : 'latest-mac-notarized.yml']
    archives.push({ name, feed, entry })
  }
  return archives
}

function readBlockmap(bytes, expectedSize, label) {
  if (bytes.length > 4 * 1024 * 1024) throw new Error(`Oversized blockmap for ${label}.`)
  let map
  try {
    map = JSON.parse(gunzipSync(bytes, { maxOutputLength: 32 * 1024 * 1024 }).toString('utf8'))
  } catch (error) {
    throw new Error(`Invalid blockmap for ${label}.`, { cause: error })
  }
  const file = map?.files?.[0]
  if (map?.version !== '2' || !Array.isArray(map.files) || map.files.length !== 1 ||
      file?.name !== 'file' || file.offset !== 0 || !Array.isArray(file.sizes) ||
      !file.sizes.length || file.sizes.length > 200_000 || !Array.isArray(file.checksums) ||
      file.sizes.length !== file.checksums.length ||
      file.sizes.some(size => !Number.isSafeInteger(size) || size <= 0) ||
      file.checksums.some(checksum => typeof checksum !== 'string' || !checksum || checksum.length > 128) ||
      file.sizes.reduce((total, size) => total + size, 0) !== expectedSize) {
    throw new Error(`Invalid blockmap or archive size for ${label}.`)
  }
  return map
}

export async function reportMacReleaseDifferentials(archives, plan, previousFeeds, { version, origin, fetchImpl }) {
  if (!archives.length) return
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'sherlock-release-blockmap-'))
  try {
    for (const { name, entry, feed } of archives) {
      const previous = previousFeeds.get(feed)
      const oldKey = `releases/v${previous?.version}/${name}`
      const expectedUrl = new URL(oldKey, origin).href
      const feedUrl = new URL(feed, origin)
      const oldArchive = Array.isArray(previous?.files) && previous.files.find(file =>
        typeof file?.url === 'string' && new URL(file.url, feedUrl).href === expectedUrl
      )
      if (!Number.isSafeInteger(oldArchive?.size) || oldArchive.size <= 0) {
        throw new Error(`The current feed ${feed} does not identify the previous archive for ${name}.`)
      }
      const blockmap = plan.find(asset => asset.phase === 'immutable' && asset.key === entry.key + '.blockmap')
      if (!blockmap) throw new Error(`Missing local blockmap for ${name}.`)
      const candidate = path.join(temporaryDirectory, name + '.blockmap')
      const { size } = await buildBlockMap(entry.source, 'gzip', candidate)
      const currentMap = readBlockmap(await readFile(blockmap.source), size, name)
      const rebuiltMap = readBlockmap(await readFile(candidate), size, name)
      if (!isDeepStrictEqual(currentMap, rebuiltMap)) throw new Error(`The local blockmap does not match ${name}.`)

      const response = await fetchImpl(new URL(oldKey + '.blockmap', origin), {
        redirect: 'error', signal: AbortSignal.timeout(30_000)
      })
      if (!response.ok) throw new Error(`Could not read the previous blockmap for ${name}: HTTP ${response.status}.`)
      const oldMap = readBlockmap(Buffer.from(await response.arrayBuffer()), oldArchive.size, oldKey)
      const downloads = computeOperations(oldMap, currentMap, logger).filter(operation => operation.kind === OperationKind.DOWNLOAD)
      const bytes = downloads.reduce((total, operation) => total + operation.end - operation.start, 0)
      console.error(`macOS differential ${name} ${previous.version} → ${version}: ${bytes}/${size} bytes (${(100 * bytes / size).toFixed(1)}%), ${size - bytes} bytes reused, ${downloads.length} planned ranges.`)
      if (bytes === size) throw new Error(`No reusable blocks for ${name}. Publication stopped before upload.`)
    }
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
