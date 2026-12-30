// Shared by the publisher and its temporary R2 Worker. No change to download URLs.
export const DELTA_PART_SIZE = 8 * 1024 * 1024
export const MAX_COPY_RANGES = 24

export function priorReleaseKey(key, version, previous) {
  if (!/^\d+\.\d+\.\d+$/.test(previous) || !/^\d+\.\d+\.\d+$/.test(version)) return
  const before = previous.split('.').map(Number)
  const after = version.split('.').map(Number)
  const diff = after.findIndex((n, i) => n !== before[i])
  if (diff < 0 || after[diff] < before[diff]) return
  const prefix = '/v' + version + '/'
  if (!key.includes(prefix)) return
  return key.replace(prefix, '/v' + previous + '/')
}

// Ranges refer to [offset in this part, offset in the old object, length].
// The body contains the gaps, concatenated in target order.
export async function rebuildReleasePart(bucket, key, version, plan, literals) {
  const { previous, previousSize, length, copies, sha256 } = plan
  const source = priorReleaseKey(key, version, previous)
  if (!source || !Number.isSafeInteger(previousSize) || previousSize < 1 ||
      !Number.isSafeInteger(length) || length < 1 || length > DELTA_PART_SIZE ||
      !Array.isArray(copies) || copies.length < 1 || copies.length > MAX_COPY_RANGES ||
      !/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid release delta header')

  let end = 0
  let bytes = literals.byteLength
  for (const range of copies) {
    if (!Array.isArray(range) || range.length !== 3 || !range.every(Number.isSafeInteger)) throw Error('Invalid copy range')
    const [target, offset, count] = range
    if (target < end || offset < 0 || count < 1 || target + count > length || offset + count > previousSize) {
      throw Error('Out-of-bounds copy range')
    }
    bytes += count
    end = target + count
  }
  if (bytes !== length) throw Error('Wrong literal byte count')

  const part = new Uint8Array(length)
  end = 0
  let used = 0
  for (const [target, offset, count] of copies) {
    const next = used + target - end
    part.set(literals.subarray(used, next), end)
    const old = await bucket.get(source, { range: { offset, length: count } })
    if (!old || old.size !== previousSize || old.range?.offset !== offset || old.range.length !== count) {
      throw Error('Release baseline unavailable')
    }
    const chunk = new Uint8Array(await old.arrayBuffer())
    if (chunk.length !== count) throw Error('Truncated baseline range')
    part.set(chunk, target)
    used = next
    end = target + count
  }
  part.set(literals.subarray(used), end)
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', part))
  if (digest.some((byte, i) => byte !== parseInt(sha256.slice(2 * i, 2 * i + 2), 16))) {
    throw Error('Rebuilt release part checksum mismatch')
  }
  return part
}
