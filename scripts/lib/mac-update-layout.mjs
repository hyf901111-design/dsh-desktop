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

export function usesDeltaDeflate({ name, compressed, header, size }) {
  return (hot.test(name) || (name.endsWith('.so') && compressed >= 2 * 1024 * 1024)) &&
    header.readUInt16LE(10) === 8 && size >= 512 * 1024 && size <= 128 * 1024 * 1024
}

function priority({ name, size }) {
  // The legacy bridge stores detached signatures in AppleDouble entries.
  // Keep signed resources together at the end; never strip those attributes.
  const file = name.replace(/^__MACOSX\//, '').replace(/\/\._([^/]+)$/, '/$1')
  if (hot.test(file)) return 4
  if (name.startsWith('__MACOSX/') && size > 512) return 3
  // pnpm records the build directory here. Keep this tiny variable-length
  // file (and its sidecar) out of the middle of the stable plugin tree.
  if (file.endsWith('/sherlock-plugin-profile/modules/.pnpm-workspace-state-v1.json')) return 2
  if (/\/(?:Info\.plist|[^/]+\.(?:so|dylib|node|tgz)|RECORD|\.modules\.yaml|\.pnpm\/lock\.yaml|pnpm-lock\.yaml|app-update\.yml)$/.test(file) ||
      /\/(?:MacOS|_CodeSignature|native|bin|Frameworks)\//.test(file) ||
      /\/(?:spawn-helper|Resources\/app\/(?:package\.json|out\/.*))$/.test(file)) return 2
  if (file.includes('/sherlock-plugin-profile/')) return 1
  return 0
}

// ZIP stores an absolute local-header offset in every directory record. When
// a file disappears, a small private extra field in the preceding local header
// can restore a long run of offsets. No archive member or payload is added.
function planPadding(entries, previous) {
  if (!previous?.size) return
  // Compute contiguous runs once, even for archives with many small files.
  const span = new Uint32Array(entries.length)
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]
    if (entry.priority >= 2) continue
    const old = previous.get(entry.name)
    if (old === undefined) continue
    span[i] = entry.header.length
    if (span[i + 1] && previous.get(entries[i + 1].name) === old + (entry.end - entry.offset)) {
      span[i] += span[i + 1]
    }
  }
  const deferred = new Set()
  let offset = 0
  let budget = 128 * 1024

  function fits(entry, gap) {
    if (gap === 0) return !entry.padding
    if (entry.padding || gap < 4 || gap > Math.min(budget, 60 * 1024)) return false
    const extraLength = entry.localLength - 30 - entry.header.readUInt16LE(28)
    return extraLength + gap <= 0xffff
  }
  // An insertion can shift megabytes of otherwise identical ZIP directory
  // records. Look back from the start of each long run with a sliding window.
  // Move only whole regular files, keeping each AppleDouble sidecar with its
  // file. Charge both the padding and the affected headers against the saving.
  const threshold = 128 * 1024
  let lastAnchor = 0
  let anchor = -1
  const sidecarName = name => '__MACOSX/' + name.replace(/[^/]+$/, '._$&')
  function deferBefore(i, excess) {
    if (excess <= 0 || excess > 4 * 1024 * 1024 || i < 2 || deferred.size >= 1024) return
    const available = Math.min(1024 - deferred.size, 512)
    let best, end = i, bytes = 0, indexCost = 0
    // Each record is visited at most once between successive anchors.
    const limit = Math.max(lastAnchor + 1, i - 2048)
    function consider(start) {
      if (start === end || end - start > available) return
      const gap = bytes - excess
      if (gap < 0 || gap > 8192 || !fits(entries[start - 1], gap)) return
      const cost = gap + indexCost
      if (cost < span[i] / 2 && (!best || cost < best.cost)) best = { start, end, gap, cost }
    }
    for (let k = i - 1; k >= limit; k--) {
      let entry = entries[k]
      indexCost += entry.header.length
      const sidecar = entry.name.startsWith('__MACOSX/')
      if (sidecar && k > limit && entry.name === sidecarName(entries[k - 1].name)) {
        entry = entries[--k]
        indexCost += entry.header.length
      }
      if (entry.name.startsWith('__MACOSX/') || entry.name.endsWith('/') ||
          (entry.header.readUInt32LE(38) >>> 28) !== 8 || entry.padding || (sidecar && entries[k + 1].padding) ||
          (!sidecar && entries[k + 1]?.name === sidecarName(entry.name))) {
        bytes = 0
        end = k
        continue
      }
      bytes += entry.end - entry.offset + (sidecar ? entries[k + 1].end - entries[k + 1].offset : 0)
      while (bytes >= excess && end > k) {
        consider(k)
        if (best && indexCost >= best.cost) break
        const last = entries[--end]
        const first = last.name.startsWith('__MACOSX/') ? entries[--end] : last
        bytes -= last.end - last.offset + (first !== last ? first.end - first.offset : 0)
      }
      if (best && indexCost >= best.cost) break
    }
    if (!best) return
    for (let k = best.start; k < best.end; k++) deferred.add(entries[k])
    entries[best.start - 1].padding = best.gap
    budget -= best.gap
    offset -= excess
  }

  for (let i = 0; i < entries.length && budget >= 4; i++) {
    const entry = entries[i]
    if (entry.priority >= 2) break
    const length = entry.end - entry.offset
    const next = entries[i + 1]
    if (i && span[i] >= threshold && span[i - 1] !== span[i] + entries[i - 1].header.length) {
      // A growing file can leave its sidecar at the head of an unchanged run.
      // Anchor after the pair so the window never cuts it in half.
      anchor = entry.name === sidecarName(entries[i - 1].name) ? i + 1 : i
    }
    if (i === anchor && span[i]) {
      deferBefore(i, offset - previous.get(entry.name))
      lastAnchor = i
    }
    offset += length
    if (!span[i + 1]) continue
    const gap = previous.get(next.name) - offset
    // Pay at most half of the directory bytes the alignment could save.
    if (gap <= 0 || span[i + 1] < 2 * gap || !fits(entry, gap)) continue
    entry.padding = gap
    offset += gap
    budget -= gap
  }
  if (deferred.size) {
    let cursor = 0
    // Compact in place so priority 2+ (including rewritten files) stays untouched.
    for (const entry of entries) {
      if (entry.priority >= 2) break
      if (!deferred.has(entry)) entries[cursor++] = entry
    }
    for (const entry of deferred) entries[cursor++] = entry
  }
}

// Called only for the disposable release copy after ZIP validation. Keep
// directory records before their children. Leave uncommon ZIP variants intact.
export async function layoutMacUpdate({ filename, read, central, centralPosition, centralEnd, endPosition, size, entries, zip64, previous }) {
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
  planPadding(entries, previous)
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
      const rewrite = usesDeltaDeflate(e)
      if (end !== e.offset || rewrite || e.padding) await flush()
      if (written + end - start >= 0xffffffff) return
      e.header.writeUInt32LE(written + end - start, 42)
      if (e.padding) {
        const local = await read(e.offset, e.localLength)
        const extra = Buffer.alloc(e.padding)
        extra.writeUInt16LE(0x4f44, 0)
        extra.writeUInt16LE(e.padding - 4, 2)
        local.writeUInt16LE(local.readUInt16LE(28) + e.padding, 28)
        await append(local)
        await append(extra)
        start = e.offset + e.localLength
        end = e.end
      } else if (rewrite) {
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
