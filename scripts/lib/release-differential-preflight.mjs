import { createRequire } from 'node:module'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { gunzipSync } from 'node:zlib'

const require = createRequire(import.meta.url)
const { buildBlockMap } = require('app-builder-lib/out/targets/blockmap/blockmap')
const { computeOperations, OperationKind } = require('electron-updater/out/differentialDownloader/downloadPlanBuilder')
const logger = { info() {}, warn() {}, error() {} }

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

export async function inspectReleaseDifferential({ archive, blockmap, label, previous, fetchImpl = fetch }) {
  const directory = await mkdtemp(path.join(tmpdir(), 'sherlock-release-blockmap-'))
  try {
    const rebuilt = path.join(directory, 'rebuilt.blockmap')
    const { size } = await buildBlockMap(archive, 'gzip', rebuilt)
    const currentMap = readBlockmap(await readFile(blockmap), size, label)
    const rebuiltMap = readBlockmap(await readFile(rebuilt), size, label)
    if (!isDeepStrictEqual(currentMap, rebuiltMap)) throw new Error(`The local blockmap does not match ${label}.`)
    if (!previous) return undefined

    const response = await fetchImpl(previous.url, {
      redirect: 'error', signal: AbortSignal.timeout(30_000)
    })
    if (!response.ok) throw new Error(`Could not read the previous blockmap for ${label}: HTTP ${response.status}.`)
    const oldMap = readBlockmap(Buffer.from(await response.arrayBuffer()), previous.size, previous.url.pathname)
    const downloads = computeOperations(oldMap, currentMap, logger).filter(operation => operation.kind === OperationKind.DOWNLOAD)
    const downloadBytes = downloads.reduce((total, operation) => total + operation.end - operation.start, 0)
    const reusedBytes = size - downloadBytes
    if (reusedBytes === 0) throw new Error(`No reusable blocks for ${label}. Publication stopped before upload.`)
    return { archiveBytes: size, downloadBytes, reusedBytes, ranges: downloads.length }
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}
