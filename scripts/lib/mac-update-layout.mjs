// Keep a single standard DEFLATE stream per file. A full flush starts a new
// byte-aligned dictionary without changing the file seen by Squirrel or codesign.
import { constants, deflateRawSync, inflateRawSync } from 'node:zlib'
import { open, rename, rm } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const hot = /\/(?:app\/out\/(?:main\/index\.js|preload\/index\.cjs)|app\/node_modules\/@deepseek-ai\/dsh-client-ui-conversation\/lib\/client\.js|native\/cua-driver|libcua_driver_sdk\.dylib|_CodeSignature\/CodeResources)$/

export function deltaDeflate(bytes) {
  const pieces = []
  let start = 0
  // Content-defined cuts resynchronize after an insertion. A rolling hash of
  // the last 32 bytes keeps this independent of absolute offsets and filenames.
  let hash = 0
  for (let i = 0; i < bytes.length - 1; i++) {
    hash = (hash * 2 + Math.imul(bytes[i] + 1, 0x9e3779b1)) >>> 0
    const length = i + 1 - start
    if (length < 65536 || ((hash & 0x1ffff) && length < 524288)) continue
    pieces.push(deflateRawSync(bytes.subarray(start, i + 1), { level: 6, finishFlush: constants.Z_FULL_FLUSH }))
    start = i + 1
  }
  pieces.push(deflateRawSync(bytes.subarray(start), { level: 6 }))
  const packed = Buffer.concat(pieces)
  if (!inflateRawSync(packed, { maxOutputLength: bytes.length }).equals(bytes)) throw Error('Lossless ZIP repack failed')
  return packed
}

function priority({ name, size }) {
  // The legacy bridge stores detached signatures in AppleDouble entries.
  // Keep signed resources together at the end; never strip those attributes.
  const file = name.replace(/^__MACOSX\//, '').replace(/\/\._([^/]+)$/, '/$1')
  if (hot.test(file)) return 4
  if (name.startsWith('__MACOSX/') && size > 512) return 3
  if (/\/(?:Info\.plist|[^/]+\.(?:so|dylib|node|tgz)|RECORD|\.modules\.yaml|\.pnpm\/lock\.yaml|pnpm-lock\.yaml|app-update\.yml)$/.test(file) ||
      /\/(?:MacOS|_CodeSignature|native|bin|Frameworks)\//.test(file) ||
      /\/(?:spawn-helper|Resources\/app\/(?:package\.json|out\/.*))$/.test(file)) return 2
  if (file.includes('/sherlock-plugin-profile/')) return 1
  return 0
}

// Called only for the disposable release copy after ZIP validation. Keep
// directory records before their children. Leave uncommon ZIP variants intact.
export async function layoutMacUpdate({ filename, read, central, centralPosition, centralEnd, endPosition, size, entries, zip64 }) {
  if (size >= 0xffffffff || !entries.some(e => hot.test(e.name))) return
  let offset = 0
  for (const e of entries) {
    if (e.offset !== offset || e.header.readUInt32LE(42) === 0xffffffff ||
        e.header.readUInt32LE(20) === 0xffffffff || e.header.readUInt32LE(24) === 0xffffffff ||
        ![0, 12, 16].includes(e.descriptor)) return
    offset = e.end
    e.priority = priority(e)
  }
  if (offset !== centralPosition) return
  entries.sort((a, b) => a.priority - b.priority)
  const temp = filename + '.' + randomUUID()
  const output = await open(temp, 'wx')
  try {
    let written = 0
    async function append(data) {
      for (let i = 0; i < data.length;) {
        const { bytesWritten } = await output.write(data, i, data.length - i)
        if (!bytesWritten) throw Error('Short ZIP write')
        i += bytesWritten
        written += bytesWritten
      }
    }
    // Batch adjacent unchanged local records, including their extra fields.
    let start = 0, end = 0
    async function flush() {
      while (start < end) {
        const count = Math.min(end - start, 8 * 1024 * 1024)
        await append(await read(start, count))
        start += count
      }
    }
    const directory = Buffer.allocUnsafe(central.length)
    let cursor = 0
    for (const e of entries) {
      const rewrite = (hot.test(e.name) || (e.name.endsWith('.so') && e.compressed >= 2 * 1024 * 1024)) && e.header.readUInt16LE(10) === 8 &&
        e.size >= 512 * 1024 && e.size <= 128 * 1024 * 1024
      if (end !== e.offset || rewrite) await flush()
      if (written + end - start >= 0xffffffff) return
      e.header.writeUInt32LE(written + end - start, 42)
      if (rewrite) {
        const local = await read(e.offset, e.localLength)
        const content = inflateRawSync(await read(e.offset + e.localLength, e.compressed), { maxOutputLength: e.size })
        if (content.length !== e.size) throw Error('Incorrect ZIP payload size')
        const packed = deltaDeflate(content)
        e.header.writeUInt32LE(packed.length, 20)
        if (!e.descriptor || local.readUInt32LE(18)) local.writeUInt32LE(packed.length, 18)
        await append(local)
        await append(packed)
        if (e.descriptor) {
          const descriptor = await read(e.end - e.descriptor, e.descriptor)
          descriptor.writeUInt32LE(packed.length, e.descriptor - 8)
          await append(descriptor)
        }
      } else {
        if (start === end) start = e.offset
        end = e.end
      }
      cursor += e.header.copy(directory, cursor)
    }
    await flush()
    if (written + directory.length + size - centralEnd >= 0xffffffff) return
    const tail = await read(centralEnd, size - centralEnd)
    if (zip64) {
      tail.writeBigUInt64LE(BigInt(written), 48)
      tail.writeBigUInt64LE(BigInt(written + directory.length), endPosition - centralEnd - 12)
    }
    const position = endPosition - centralEnd + 16
    if (tail.readUInt32LE(position) !== 0xffffffff) tail.writeUInt32LE(written, position)
    await append(directory)
    await append(tail)
    await output.sync()
    await output.close()
    await rename(temp, filename)
    return written
  } finally {
    await output.close()
    await rm(temp, { force: true })
  }
}
