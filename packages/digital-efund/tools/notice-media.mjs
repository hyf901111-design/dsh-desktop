// This contract is shared by the admin uploader, both workers and the desktop.
export const maxNoticeFiles = 8
export const maxNoticeBytes = 32 * 1024 * 1024
export const noticeTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
export const validSeconds = seconds => Number.isInteger(seconds) && seconds >= 2 && seconds <= 60
export const validMediaId = id => Number.isSafeInteger(id) && id > 0

export function matchesMediaHeader(type, bytes) {
  if (bytes.length < 12) return false
  const head = String.fromCharCode(...bytes.subarray(0, 12))
  switch (type) {
    case 'image/jpeg': return head.startsWith('\xff\xd8\xff')
    case 'image/png': return head.startsWith('\x89PNG\r\n\x1a\n')
    case 'image/gif': return /^GIF8[79]a/.test(head)
    case 'image/webp': return head.startsWith('RIFF') && head.endsWith('WEBP')
    case 'video/mp4': return head.slice(4, 8) === 'ftyp' && !head.endsWith('avif') && !head.endsWith('heic')
    case 'video/webm': return head.startsWith('\x1a\x45\xdf\xa3')
    default: return false
  }
}

// Send playback metadata, never storage keys or administrator-supplied URLs.
export function playback(row) {
  if (!row?.media) return null
  const { seconds, items } = JSON.parse(row.media)
  return { revision: row.revision, seconds, types: items.map(item => item.type) }
}

export function validPlayback(value) {
  return validMediaId(value?.revision) && validSeconds(value.seconds) &&
    Array.isArray(value.types) && value.types.length > 0 && value.types.length <= maxNoticeFiles &&
    value.types.every(type => noticeTypes.includes(type))
}

export async function noticeMediaResponse(bucket, row, index) {
  if (!row?.media || !bucket || !Number.isInteger(index) || index < 0 || index >= maxNoticeFiles) return
  const item = JSON.parse(row.media).items[index]
  if (!item || !noticeTypes.includes(item.type) || !/^town\/[a-f0-9-]{36}$/.test(item.key)) return
  const file = await bucket.get(item.key)
  if (!file || file.size !== item.size) return
  return new Response(file.body, { headers: {
    'content-type': item.type, 'content-length': String(item.size),
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
    'cross-origin-resource-policy': 'same-origin',
  }})
}
