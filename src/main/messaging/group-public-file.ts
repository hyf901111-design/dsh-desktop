import { basename, extname } from 'node:path'
import { load } from 'cheerio'
import { MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import { networkFetch } from '../integrations/adapters/network-policy'
import { creditUrl, publicFileUrl, readPublicFileBytes, type PublicFileDownload } from '../public-file-download'
import { attachmentName, packageAttachment } from './attachments'

const extensions: Record<string, string> = {
  'image/png': '.png', 'image/jpeg': '.jpg', 'image/gif': '.gif', 'image/webp': '.webp', 'application/pdf': '.pdf'
}
const poster = /海报|poster|key[ _-]?art/iu
const publicDownload: PublicFileDownload = (url, init) =>
  networkFetch(url, init, {}, { timeoutMs: 20_000, maxResponseBytes: MESSAGING_ATTACHMENT_LIMIT })

function publicFile(bytes: Buffer, url: URL, kind: 'image' | 'pdf') {
  let name = basename(url.pathname)
  try { name = decodeURIComponent(name) } catch { /* Keep the encoded name. */ }
  const file = packageAttachment(name || (kind === 'image' ? '公开图片' : '公开文档'), bytes)
  const mime = file.attachment.mime
  const extension = extensions[mime]
  if (!extension || (kind === 'image' ? !mime.startsWith('image/') : mime !== 'application/pdf')) return
  if (extname(file.attachment.name).toLowerCase() !== extension) {
    const stem = basename(file.attachment.name, extname(file.attachment.name)).slice(0, 160)
    file.attachment.name = attachmentName((stem || '公开附件') + extension)
  }
  return file
}

function pageImages(content: Buffer, page: URL, preferPoster: boolean) {
  const $ = load(content.subarray(0, 1_500_000).toString('utf8'))
  const candidates = new Map<string, number>()
  function offer(value: string | undefined, score: number, text = '') {
    if (!value) return
    try {
      const url = publicFileUrl(new URL(value.trim(), page).href)
      const label = text + ' ' + url.pathname
      if (preferPoster && !poster.test(label)) return
      const rank = score + (preferPoster && /poster|海报/iu.test(label) ? 3 : 0)
      candidates.set(url.href, Math.max(candidates.get(url.href) ?? -1, rank))
    } catch { /* Ignore invalid or non-public image addresses. */ }
  }
  $('meta[property="og:image"], meta[property="og:image:secure_url"], meta[name="twitter:image"], link[rel="image_src"]')
    .each((_, el) => offer($(el).attr('content') ?? $(el).attr('href'), 3,
      $('meta[property="og:image:alt"]').first().attr('content')))
  $('img').each((_, el) => {
    const image = $(el)
    const url = image.attr('data-src') ?? image.attr('src')
    const label = image.attr('alt') ?? ''
    if (url && poster.test(label + ' ' + url)) offer(url, 2, label)
  })
  return [...candidates].sort((left, right) => right[1] - left[1]).slice(0, 4).map(([url]) => new URL(url))
}

export async function readGroupPublicFile(value: unknown, kind: 'image' | 'pdf', task: string,
  signal: AbortSignal, download = publicDownload) {
  const source = publicFileUrl(value)
  const { bytes, declared } = await readPublicFileBytes(source, signal, kind === 'image' ? 'image/*, text/html;q=0.9' : 'application/pdf', download)
  const file = publicFile(bytes, source, kind)
  if (file) return { file, source: creditUrl(source) }
  if (kind === 'image' && (declared === 'text/html' || declared === 'application/xhtml+xml')) {
    for (const candidate of pageImages(bytes, source, poster.test(task))) {
      try {
        const result = await readPublicFileBytes(candidate, signal, 'image/*', download)
        const image = publicFile(result.bytes, candidate, 'image')
        if (image) return { file: image, source: creditUrl(source) }
      } catch {
        signal.throwIfAborted()
      }
    }
  }
  throw Error(kind === 'image' ? '此来源没有取得可作为群附件发送的图片，请核对其他公开来源。'
    : '此来源没有返回 PDF 文件，请提供实际文件地址。')
}
