import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { open } from 'node:fs/promises'
import { basename, extname, isAbsolute } from 'node:path'
import { MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import type { StoredAttachment } from './store'

const securePreviewTypes = new Set([
  'image/png', 'image/jpeg', 'image/gif', 'image/webp',
  'application/pdf', 'video/webm', 'video/mp4', 'audio/wav', 'audio/mpeg'
])
const downloadTypes: Record<string, string> = {
  '.zip': 'application/zip',
  '.csv': 'text/csv',
  '.txt': 'text/plain',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
}
const previewExtensions: Record<string, string[]> = {
  'image/png': ['.png'], 'image/jpeg': ['.jpg', '.jpeg'], 'image/gif': ['.gif'], 'image/webp': ['.webp'],
  'application/pdf': ['.pdf'], 'video/webm': ['.webm'], 'video/mp4': ['.mp4'],
  'audio/wav': ['.wav'], 'audio/mpeg': ['.mp3']
}

export function attachmentName(value: string) {
  const safe = basename(value.replace(/\\/g, '/'))
    .replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu, '').trim().slice(0, 180).replace(/\p{Cs}/gu, '')
  return !safe || safe === '.' || safe === '..' ? '附件' : safe
}

function detectedMime(bytes: Uint8Array) {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const prefix = buffer.subarray(0, 16)
  if (prefix.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (prefix.subarray(0, 3).equals(Buffer.from([255, 216, 255]))) return 'image/jpeg'
  const ascii = prefix.toString('ascii')
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif'
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp'
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') return 'audio/wav'
  if (ascii.startsWith('%PDF-')) return 'application/pdf'
  if (prefix.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) &&
      buffer.subarray(4, 128).includes('webm')) return 'video/webm'
  if (ascii.slice(4, 8) === 'ftyp') return 'video/mp4'
  if (ascii.startsWith('ID3') || (prefix[0] === 255 && ((prefix[1] ?? 0) & 0xe0) === 0xe0)) return 'audio/mpeg'
  return null
}

export function recordingFormat(bytes: Uint8Array) {
  const mime = detectedMime(bytes)
  if (mime === 'video/mp4') return { extension: 'mp4', filterName: 'MP4 视频' } as const
  if (mime === 'video/webm') return { extension: 'webm', filterName: 'WebM 视频' } as const
  throw Error('录屏返回了无效的视频文件。')
}

export function canPreview(attachment: StoredAttachment) {
  return securePreviewTypes.has(attachment.attachment.mime) &&
    detectedMime(attachment.bytes) === attachment.attachment.mime
}

export function canOpen(file: StoredAttachment) {
  const extension = extname(attachmentName(file.attachment.name)).toLowerCase()
  if (canPreview(file)) return previewExtensions[file.attachment.mime]?.includes(extension) === true
  const expected = downloadTypes[extension]
  if (!expected || expected !== file.attachment.mime) return false
  if (extension === '.txt' || extension === '.csv') return true
  const { bytes } = file
  return bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5)
}

export function packageAttachment(originalName: string, bytes: Uint8Array, maxBytes = MESSAGING_ATTACHMENT_LIMIT): StoredAttachment {
  if (!bytes.length) throw Error('不能添加空文件。')
  if (bytes.length > maxBytes) throw Error(`附件最大支持 ${maxBytes / (1024 * 1024)} MB。`)
  const name = attachmentName(originalName)
  const mime = detectedMime(bytes) ?? downloadTypes[extname(name).toLowerCase()] ?? 'application/octet-stream'
  return { attachment: { id: randomUUID(), name, mime, size: bytes.byteLength }, bytes }
}

export async function readAttachment(path: string, name = basename(path), noFollow = false): Promise<StoredAttachment> {
  if (!isAbsolute(path)) throw Error('请选择有效的附件文件。')
  const file = await open(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0) | (noFollow ? constants.O_NOFOLLOW ?? 0 : 0))
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw Error('只能添加普通文件。')
    if (!stat.size || stat.size > MESSAGING_ATTACHMENT_LIMIT) throw Error('请选择有效的附件文件，大小须在 20 MB 以内。')
    const bytes = Buffer.alloc(stat.size)
    let length = 0
    while (length < bytes.length) {
      const read = await file.read(bytes, length, bytes.length - length, length)
      if (!read.bytesRead) throw Error('附件在读取时发生变化，请重新添加。')
      length += read.bytesRead
    }
    if ((await file.stat()).size !== bytes.byteLength) throw Error('附件在读取时发生变化，请重新添加。')
    return packageAttachment(name, bytes)
  } finally {
    await file.close()
  }
}

export async function limitedResponse(response: Response, limit: number): Promise<Buffer> {
  const length = response.headers.get('content-length')
  if (length !== null && Number(length) > limit) {
    await response.body?.cancel()
    throw Error('服务返回的数据超过大小限制。')
  }
  const body = response.body?.getReader()
  if (!body) return Buffer.alloc(0)
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await body.read()
      if (done) break
      size += value.byteLength
      if (size > limit) {
        await body.cancel()
        throw Error('服务返回的数据超过大小限制。')
      }
      chunks.push(value)
    }
    return Buffer.concat(chunks, size)
  } finally {
    body.releaseLock()
  }
}
