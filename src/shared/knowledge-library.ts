import type { KnowledgeSessionShare } from './knowledge-sessions'

export const knowledgeCategories = {
  all: '所有文件',
  images: '我的图像',
  saved: '手动收藏',
  starred: '重点文件',
  shared: '我的共享',
  received: '他人共享'
} as const

export const knowledgeFormats = {
  pdf: 'PDF', ppt: 'PPT', markdown: 'Markdown', word: 'Word', excel: 'Excel',
  image: '图片', audio: '音频', video: '视频', other: '其他'
} as const

export const knowledgeSharedCategories = ['行业研究', '产品设计', '业务流程', '写作模板', '技术文档', '数据分析', '其他'] as const
export const knowledgeShareLimit = 25 * 1024 * 1024

export const knowledgeSources = { generated: '会话生成', upload: '手动上传' } as const
export const maxEditableKnowledgeBytes = 128 * 1024
export const knowledgeFileCitationUrl = (id: string) => 'sherlock-knowledge://file/' + id

export function knowledgeRequestError(error: unknown): string {
  const message = typeof (error as Error)?.message === 'string' ? (error as Error).message : String(error ?? '')
  return message.replace(/^Error invoking remote method (['"])knowledge:(?:cloud-)?request\1:\s*(?:Error:\s*)?/u, '')
}

export function knowledgeSharedCatalogError(error: unknown): string {
  switch (knowledgeRequestError(error).replace(/^ResearchBoardsError:\s*/u, '').trim()) {
    case 'LOGIN_REQUIRED':
    case '请先登录账户。':
    case '请登录后查看他人共享。':
      return '请登录后查看他人共享。'
    case 'SESSION_CHANGED':
    case '账号已变化，请重新打开知识库。':
      return '账号已变化，请重试。'
    default:
      return '暂时无法加载他人共享。'
  }
}

export type KnowledgeCategory = keyof typeof knowledgeCategories
export type KnowledgeFormat = keyof typeof knowledgeFormats
export type KnowledgeSource = keyof typeof knowledgeSources

export interface KnowledgeFolder {
  id: string
  name: string
}

export interface KnowledgeDocument {
  id: string
  name: string
  size: number
  updatedAt: number
  source: KnowledgeSource
  folderId?: string
  sessionId?: string
  sessionTitle?: string
  generatedBy?: 'image-factory' | 'presentation-guide' | 'spreadsheet-guide'
  imageProject?: { canvasId: string; scope: import('./image-factory-canvas').CanvasScope }
  saved: boolean
  starred: boolean
  share?: { id: string; category: string }
  received?: { owner: string; category: string }
}

export interface KnowledgeSnapshot {
  documents: KnowledgeDocument[]
  folders: KnowledgeFolder[]
  sessionShares?: Record<string, KnowledgeSessionShare>
}

/** Only the fields needed by Explore. Never hand out a filesystem path. */
export interface RecentKnowledgeFile {
  id: string
  name: string
  usedAt: number
  location?: string
}

export const recentKnowledgePageSize = 8
export const recentKnowledgePageCount = 3
// The final slot takes the user to the full library.
export const recentKnowledgeFileLimit = recentKnowledgePageSize * recentKnowledgePageCount - 1

export interface KnowledgeFilter {
  query?: string
  category?: KnowledgeCategory
  folderId?: string
  sharedCategory?: string
  sources?: KnowledgeSource[]
  formats?: KnowledgeFormat[]
  savedOnly?: boolean
  sort?: 'name' | 'size' | 'updatedAt'
  ascending?: boolean
}

// This only narrows an already-authorized result. It cannot select
// a folder or session, change a filter, or request file contents.
export interface KnowledgeSubset {
  format?: KnowledgeFormat
  source?: KnowledgeSource
  saved?: boolean
  minBytes?: number
  maxBytes?: number
}

export function validKnowledgeSubset(value: unknown): value is KnowledgeSubset {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const keys = Object.keys(value)
  if (!keys.length || !keys.every(key => ['format','source','saved','minBytes','maxBytes'].includes(key))) return false
  const {format,source,saved,minBytes,maxBytes}=value as KnowledgeSubset
  const bound = (n: unknown) => typeof n==='number' && Number.isSafeInteger(n) && n>=0
  return (!keys.includes('format') || typeof format==='string' && Object.hasOwn(knowledgeFormats,format)) &&
    (!keys.includes('source') || typeof source==='string' && Object.hasOwn(knowledgeSources,source)) &&
    (!keys.includes('saved') || typeof saved==='boolean') &&
    (!keys.includes('minBytes') || bound(minBytes)) && (!keys.includes('maxBytes') || bound(maxBytes)) &&
    (minBytes===undefined || maxBytes===undefined || minBytes<=maxBytes)
}

export function matchesKnowledgeSubset(row:KnowledgeDocument, subset:KnowledgeSubset) {
  return (!subset.format || knowledgeFormat(row.name)===subset.format) &&
    (!subset.source || row.source===subset.source) && (subset.saved===undefined || row.saved===subset.saved) &&
    (subset.minBytes===undefined || row.size>=subset.minBytes) && (subset.maxBytes===undefined || row.size<=subset.maxBytes)
}

const extensions: Record<Exclude<KnowledgeFormat, 'other'>, string[]> = {
  pdf: ['pdf'],
  ppt: ['ppt', 'pptx', 'pptm', 'pps', 'ppsx', 'ppsm', 'pot', 'potx', 'potm', 'odp'],
  markdown: ['md', 'markdown', 'mdx'],
  word: ['doc', 'docx', 'odt', 'rtf'],
  excel: ['xls', 'xlsx', 'xlsm', 'csv', 'tsv', 'ods'],
  image: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'heic', 'avif', 'bmp', 'tif', 'tiff'],
  audio: ['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'opus', 'aiff', 'caf'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi']
}
const formatsByExtension = new Map(Object.entries(extensions).flatMap(([format, values]) =>
  values.map(value => [value, format as KnowledgeFormat] as const)
))

export function knowledgeFormat(name: string): KnowledgeFormat {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? formatsByExtension.get(name.slice(dot + 1).toLowerCase()) ?? 'other' : 'other'
}

export function canOpenKnowledgeImage(name: string) {
  return /\.(png|jpe?g)$/i.test(name)
}

export function canAutomaticallyCollect(name: string): boolean {
  return !name.startsWith('.') && knowledgeFormat(name) !== 'other'
}

export function listKnowledgeDocuments<T extends KnowledgeDocument>(
  snapshot: { folders: KnowledgeFolder[]; documents: T[] }, filter: KnowledgeFilter
): T[] {
  const words = filter.query?.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean) ?? []
  const folderNames = new Map(snapshot.folders.map(folder => [folder.id, folder.name]))
  const category = filter.category ?? 'all'
  const sort = filter.sort ?? 'updatedAt'
  const direction = (filter.ascending ?? sort === 'name') ? 1 : -1
  return snapshot.documents.filter(row => {
    if (Boolean(row.received) !== (category === 'received')) return false
    if (category === 'saved' && !row.saved || category === 'starred' && !row.starred || category === 'shared' && !row.share) return false
    if (category === 'images' && !row.imageProject) return false
    if (filter.folderId && row.folderId !== filter.folderId) return false
    if (filter.sharedCategory && row.received?.category !== filter.sharedCategory) return false
    if (filter.sources?.length && !filter.sources.includes(row.source)) return false
    if (filter.formats?.length && !filter.formats.includes(knowledgeFormat(row.name))) return false
    if (filter.savedOnly && !row.saved) return false
    if (!words.length) return true
    const text = [row.name, row.sessionTitle, row.received?.owner, row.received?.category, row.share?.category, folderNames.get(row.folderId ?? '')].join(' ').toLocaleLowerCase()
    return words.every(word => text.includes(word))
  }).sort((a, b) => {
    const order = sort === 'name' ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a[sort] - b[sort]
    return order * direction || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  })
}

export const knowledgeRanks = ['first', 'last', 'largest', 'smallest', 'newest', 'oldest'] as const
export type KnowledgeRank = (typeof knowledgeRanks)[number]
export interface RankedDocument {
  rank: KnowledgeRank
  index: number
  ties: number
  document: Pick<KnowledgeDocument, 'id' | 'name' | 'size' | 'updatedAt' | 'source'>
}

// The renderer owns the complete, committed ordering. Keep it intact, even when
// a spoken question singles out a document beyond the first IPC page.
export function knowledgeRank(rows: readonly KnowledgeDocument[], rank: KnowledgeRank): RankedDocument | undefined {
  if (!rows.length || !knowledgeRanks.includes(rank)) return
  let index = rank === 'last' ? rows.length - 1 : 0
  let ties = 1
  if (rank !== 'first' && rank !== 'last') {
    const field = rank === 'largest' || rank === 'smallest' ? 'size' : 'updatedAt'
    const ascending = rank === 'smallest' || rank === 'oldest'
    for (const [i, row] of rows.entries()) {
      const value = row[field]
      if (!Number.isSafeInteger(value) || value < 0 || (field === 'updatedAt' && !value)) return
      if (!i) continue
      const best = rows[index]![field]
      if (value === best) ties++
      else if (ascending ? value < best : value > best) {
        index = i
        ties = 1
      }
    }
  }
  const { id, name, size, updatedAt, source } = rows[index]!
  return { rank, index, ties, document: { id, name, size, updatedAt, source } }
}

export interface KnowledgeTotals {
  format: KnowledgeFormat
  source: KnowledgeSource
  saved: boolean
  count: number
  bytes: number
}

// Count the committed result, including rows beyond the IPC preview. The
// number of buckets is bounded by the format × source × saved vocabulary.
// No file names, IDs, paths or text from additional rows cross the bridge.
export function knowledgeTotals(rows: readonly KnowledgeDocument[]): KnowledgeTotals[] {
  const groups = new Map<string, KnowledgeTotals>()
  for (const { name, source, saved, size } of rows) {
    const format = knowledgeFormat(name)
    const key = [format, source, saved].join('.')
    const bucket = groups.get(key) ?? { format, source, saved, count: 0, bytes: 0 }
    bucket.count++
    bucket.bytes += size
    groups.set(key, bucket)
  }
  return [...groups.values()]
}

export type KnowledgeEdit =
  | { type: 'create-folder'; name: string }
  | { type: 'rename-folder'; id: string; name: string }
  | { type: 'remove-folder'; id: string }
  | { type: 'rename'; id: string; name: string }
  | { type: 'move'; id: string; folderId?: string }
  | { type: 'star'; id: string; value: boolean }
  | { type: 'save'; id: string; value: boolean }
  | { type: 'remove'; id: string }

export interface KnowledgeImportResult {
  added: KnowledgeDocument[]
  failed: Array<{ name: string; message: string }>
}

export interface KnowledgeImportProgress {
  copied: number
  total: number
}
