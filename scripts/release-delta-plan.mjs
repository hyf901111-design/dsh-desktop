// Electron blockmap v2 only. Copy ranges are hints, not proof of content:
// the publisher must verify the assembled parts against the release artifact.
import { lstat, open } from 'node:fs/promises'
import { basename, extname, isAbsolute } from 'node:path'
import { gunzipSync, inflateRawSync } from 'node:zlib'

const maxCompressed = 4 * 1024 * 1024
const maxOutputLength = 16 * 1024 * 1024

async function regularSize(file) {
  const info = await lstat(file)
  if (!info.isFile() || !Number.isSafeInteger(info.size) || info.size < 1) throw Error('Invalid release file')
  return info.size
}

async function readRange(file, start, length) {
  if (start < 0 || length < 1 || length > maxCompressed) throw Error('Invalid blockmap bounds')
  const bytes = Buffer.alloc(length)
  const fd = await open(file, 'r')
  try {
    for (let n = 0; n < length;) {
      const { bytesRead } = await fd.read(bytes, n, length - n, start + n)
      if (!bytesRead) throw Error('Truncated blockmap')
      n += bytesRead
    }
    return bytes
  } finally {
    await fd.close()
  }
}

async function readMap(file) {
  const size = await regularSize(file)
  let bodySize = size
  let data
  if (file.endsWith('.AppImage')) {
    const length = (await readRange(file, size - 4, 4)).readUInt32BE()
    bodySize -= length + 4
    const raw = await readRange(file, bodySize, length)
    const { buffer, engine } = inflateRawSync(raw, { maxOutputLength, info: true })
    if (engine.bytesWritten !== raw.length) throw Error('Trailing embedded blockmap data')
    data = buffer
  } else {
    const sidecar = file + '.blockmap'
    data = gunzipSync(await readRange(sidecar, 0, await regularSize(sidecar)), { maxOutputLength })
  }
  const map = JSON.parse(data.toString('utf8'))
  const entry = map?.files?.[0]
  if (map?.version !== '2' || !Array.isArray(map.files) || map.files.length !== 1 ||
      entry?.name !== 'file' || entry.offset !== 0) throw Error('Unsupported release blockmap')
  const { sizes, checksums } = entry
  if (!Array.isArray(sizes) || !Array.isArray(checksums) || !sizes.length ||
      sizes.length > 262144 || sizes.length !== checksums.length) throw Error('Invalid blockmap entries')
  let covered = 0
  for (const [i, length] of sizes.entries()) {
    const hash = checksums[i]
    if (!Number.isInteger(length) || length < 1 || length > 32768 ||
        typeof hash !== 'string' || !/^[a-zA-Z0-9+/]{24}$/.test(hash)) throw Error('Invalid release block')
    covered += length
  }
  if (covered !== bodySize) throw Error('Blockmap does not cover payload')
  return { size, sizes, checksums }
}

export async function planReleaseDelta(previousFile, source) {
  if (!isAbsolute(previousFile) || !isAbsolute(source) || basename(previousFile) !== basename(source) ||
      !['.zip', '.exe', '.AppImage'].includes(extname(source))) throw Error('Expected matching absolute ZIP, EXE or AppImage paths')
  const [old, next] = await Promise.all([readMap(previousFile), readMap(source)])
  const blocks = new Map()
  let offset = 0
  for (const [i, hash] of old.checksums.entries()) {
    // Like electron-updater, keep the first occurrence of a repeated checksum.
    const length = old.sizes[i]
    if (!blocks.has(hash)) blocks.set(hash, { offset, length })
    offset += length
  }

  const operations = []
  offset = 0
  function append(length, previousOffset) {
    const last = operations.at(-1)
    if (last && (last.previousOffset === undefined
      ? previousOffset === undefined
      : last.previousOffset + last.length === previousOffset)) last.length += length
    else operations.push(previousOffset === undefined ? { offset, length } : { offset, length, previousOffset })
    offset += length
  }
  for (const [i, hash] of next.checksums.entries()) {
    const block = blocks.get(hash)
    const length = next.sizes[i]
    append(length, block?.length === length ? block.offset : undefined)
  }
  // AppImage's compressed map and its four-byte length are outside the map.
  if (offset < next.size) append(next.size - offset)
  return { previousSize: old.size, size: next.size, operations }
}
