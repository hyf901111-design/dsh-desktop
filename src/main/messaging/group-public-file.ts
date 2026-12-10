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
const userAgent = 'EWork-Odyssey/1.9 (https://github.com/awake-ai-lab/EWork-Odyssey-Desktop)'
const publicDownload: PublicFileDownload = (url, init) => {
  const headers = new Headers(init.headers)
  if (!headers.has('User-Agent')) headers.set('User-Agent', userAgent)
  return networkFetch(url, { ...init, headers }, {}, { timeoutMs: 20_000, maxResponseBytes: MESSAGING_ATTACHMENT_LIMIT })
}

export type GroupPublicImage = {
  id: string
  title: string
  description: string
  source: string
  credit: string
  files: URL[]
}
export type GroupPublicAttachment = { file: ReturnType<typeof packageAttachment>; source: string; credit?: string }

type CommonsImage = {
  url?: string
  thumburl?: string
  descriptionurl?: string
  mime?: string
  size?: number
  extmetadata?: Record<string, { value?: unknown }>
}

function catalogUrl(value: unknown, hosts: string[]) {
  try {
    const url = publicFileUrl(value)
    if (hosts.includes(url.hostname) && !url.port) return url
  } catch { /* Ignore malformed catalog entries. */ }
}

function catalogText(value: unknown, limit: number) {
  return typeof value === 'string' ? load(value.slice(0, 8192), {}, false).text()
    .replace(/[\p{Cc}\p{Cf}\s]+/gu, ' ').trim().slice(0, limit) : ''
}

export async function searchGroupPublicImages(query: string, signal: AbortSignal, download = publicDownload): Promise<GroupPublicImage[]> {
  const url = new URL('https://commons.wikimedia.org/w/api.php')
  url.search = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrnamespace: '6',
    gsrsearch: query, gsrlimit: '8', prop: 'imageinfo', iiurlwidth: '960',
    iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'ImageDescription|Artist|LicenseShortName'
  }).toString()
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(9000)])
  const response = await download(url, { signal: deadline, headers: { Accept: 'application/json', 'User-Agent': userAgent } })
  if (!response.ok) {
    await response.body?.cancel()
    throw Error('公开图片目录暂不可用，请搜索其他公开来源。')
  }
  const body = await response.json() as { query?: { pages?: Array<{ pageid: number; index: number; title: string; imageinfo?: CommonsImage[] }> } }
  deadline.throwIfAborted()
  if (!Array.isArray(body.query?.pages)) return []
  return body.query.pages.slice(0, 8).sort((a, b) => a.index - b.index).flatMap(page => {
    const info = page.imageinfo?.[0]
    if (!info || !Number.isSafeInteger(page.pageid) || typeof page.title !== 'string' || !info.mime ||
        !info.mime.startsWith('image/') || !extensions[info.mime]) return []
    const source = catalogUrl(info.descriptionurl, ['commons.wikimedia.org'])
    const hosts = ['upload.wikimedia.org', 'thumb.wikimedia.org']
    const preview = catalogUrl(info.thumburl, hosts)
    const original = typeof info.size === 'number' && info.size <= MESSAGING_ATTACHMENT_LIMIT ? catalogUrl(info.url, hosts) : undefined
    const files = [preview, original && original.href !== preview?.href ? original : undefined].filter((file): file is URL => !!file)
    if (!source || !files.length) return []
    const metadata = info.extmetadata
    return [{
      id: String(page.pageid), title: page.title.replace(/^File:/u, '').slice(0, 250),
      description: catalogText(metadata?.ImageDescription?.value, 450), source: creditUrl(source), files,
      credit: [catalogText(metadata?.Artist?.value, 150), catalogText(metadata?.LicenseShortName?.value, 65)].filter(Boolean).join(' · ')
    }]
  })
}

export async function downloadGroupPublicImages(candidates: GroupPublicImage[], signal: AbortSignal,
  download = publicDownload): Promise<GroupPublicAttachment> {
  for (const candidate of candidates) {
    for (const url of candidate.files) {
      try {
        const attempt = AbortSignal.any([signal, AbortSignal.timeout(3800)])
        const { bytes } = await readPublicFileBytes(url, attempt, 'image/*', download)
        const file = publicFile(bytes, url, 'image', candidate.title)
        if (file) return { file, source: candidate.source, credit: candidate.credit }
      } catch { signal.throwIfAborted() }
    }
  }
  throw Error('所选图片没有取得可发送的文件，请选择其他搜索结果或公开来源。')
}

function publicFile(bytes: Buffer, url: URL, kind: 'image' | 'pdf', title?: string) {
  let name = title ?? basename(url.pathname)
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
  signal: AbortSignal, download = publicDownload): Promise<GroupPublicAttachment> {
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
