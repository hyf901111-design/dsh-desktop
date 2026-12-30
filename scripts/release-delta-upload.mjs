import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { planReleaseDelta } from './release-delta-plan.mjs'
import { DELTA_PART_SIZE, MAX_COPY_RANGES, priorReleaseKey } from './release-delta-parts.mjs'

export async function prepareReleaseDelta({ key, version, source, sha512, deltaBase = process.env.SHERLOCK_DELTA_BASE }) {
  if (!sha512 || !/\.(?:zip|exe|AppImage)$/.test(key) || path.basename(source) !== path.basename(key)) return
  const output = path.dirname(path.resolve(source))
  if (!deltaBase && path.basename(output) === 'archive' && path.basename(path.dirname(output)) === version) {
    const root = path.dirname(path.dirname(output))
    const [previous] = (await readdir(root)).filter(v => priorReleaseKey(key, version, v))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
    if (previous) deltaBase = path.join(root, previous, 'archive')
  }
  if (!deltaBase) return
  const previous = path.basename(path.dirname(deltaBase))
  if (!priorReleaseKey(key, version, previous)) throw Error('Expected an older version/archive directory')
  const name = path.basename(key)
  const base = path.resolve(deltaBase, name)
  const accepted = JSON.parse(await readFile(path.join(deltaBase, '..', 'acceptance.json'), 'utf8'))
  if (accepted.version !== previous) throw Error('Unexpected baseline version')
  const result = await planReleaseDelta(base, source)
  return { previous, ...result }
}

export function encodeReleasePart(delta, position, chunk) {
  if (!delta || chunk.length > DELTA_PART_SIZE) return
  const end = position + chunk.length
  const copies = []
  for (const op of delta.operations) {
    if (op.offset >= end) break
    if (op.previousOffset === undefined || op.offset + op.length <= position) continue
    const start = Math.max(position, op.offset)
    const length = Math.min(end, op.offset + op.length) - start
    if (length >= 4096) copies.push([start - position, op.previousOffset + start - op.offset, length])
  }
  // Cap R2 read requests even when a highly fragmented artifact changes.
  if (copies.length > MAX_COPY_RANGES) {
    copies.sort((a, b) => b[2] - a[2])
    copies.length = MAX_COPY_RANGES
    copies.sort((a, b) => a[0] - b[0])
  }
  if (!copies.length) return
  const gaps = []
  let cursor = 0
  for (const [start, , length] of copies) {
    gaps.push(chunk.subarray(cursor, start))
    cursor = start + length
  }
  gaps.push(chunk.subarray(cursor))
  const sha256 = createHash('sha256').update(chunk).digest('hex')
  const header = JSON.stringify({ previous: delta.previous, previousSize: delta.previousSize, length: chunk.length, copies, sha256 })
  return { header, body: Buffer.concat(gaps) }
}
