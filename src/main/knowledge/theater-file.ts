import { open } from 'node:fs/promises'
import { extname } from 'node:path'
import { load } from 'cheerio'
import { knowledgeFormat } from '../../shared/knowledge-library'
import { sharedKnowledgeSessionFile } from '../../shared/knowledge-sessions'
import type { TheaterMaterial } from '../../shared/theater-sources'
import { noteBlocks, workbookBlocks } from '../theater-content'
import { researchMaterial } from '../theater-research'
import { presentationFileBytes } from '../presentation/import-file'
import { pptxSpeakerNotes } from '../pptx/content'
import { readWorkbookFile } from '../spreadsheet/files'
import { validOfficePackage } from '../state/research-file-preview'
import type { KnowledgeContent } from './content'
import { readKnowledgeSessionSnapshot } from './session-share'

type DocumentInfo = { name: string; source: string; size: number }
const sizeLimit = (name: string) => (['video', 'audio'].includes(knowledgeFormat(name)) ? 256 : 64) * 1024 * 1024

// The path can only come from KnowledgeStore.file, never from a drag payload.
async function readOriginal(row: DocumentInfo, source: string | Buffer) {
  const limit = sizeLimit(row.name)
  if (!Number.isSafeInteger(row.size) || row.size <= 0) throw Error('文件为空或已变更，请重新选择。')
  if (row.size > limit) throw Error('文件太大，放映上限为 ' + limit / 1024 / 1024 + ' MB。')
  if (typeof source !== 'string') {
    if (source.length !== row.size) throw Error('文件下载不完整。')
    return source
  }
  const file = await open(source, 'r')
  try {
    const stat = await file.stat()
    if (!stat.isFile() || stat.size !== row.size || !stat.size) throw Error('文件已变更或为空，请刷新后重试。')
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset)
      if (!bytesRead) throw Error('文件读取不完整，请重试。')
      offset += bytesRead
    }
    return bytes
  } finally {
    await file.close()
  }
}

export async function theaterFile(
  row: DocumentInfo,
  source: string | Buffer,
  content: KnowledgeContent,
  printSlides: (data: Buffer) => Promise<Buffer>,
  check: () => void,
): Promise<TheaterMaterial> {
  const { name } = row
  const ext = extname(name).toLowerCase(),
    format = knowledgeFormat(name)
  const bytes = await readOriginal(row, source)
  check()
  if (sharedKnowledgeSessionFile(name, row.source)) {
    const data = readKnowledgeSessionSnapshot(row, bytes)
    if (data.mode === 'research') return researchMaterial({
      ...data.canvas,
      grid: suffix => data.layout?.find(([key, id]) => key === 'ework.research.grid.v1:' && id === suffix)?.[2] ?? null,
    }, check)
    const blocks = data.mode === 'notes' ? noteBlocks(data.note.blocks) : workbookBlocks(data.workbook)
    return { kind: 'document', blocks }
  }
  if (format === 'pdf') return { kind: 'pdf', name, bytes }
  if (['image', 'video', 'audio'].includes(format)) return { kind: 'media', name, bytes }
  if (format === 'ppt') {
    const slideBytes = await presentationFileBytes(name, row.size, bytes)
    check()
    if (!validOfficePackage(slideBytes, 'pptx')) throw Error('演示文稿已损坏或加密。')
    const printed = await printSlides(slideBytes)
    check()
    return { kind: 'pdf', name, bytes: printed, ...pptxSpeakerNotes(slideBytes) }
  }
  if (ext === '.xlsx' || ext === '.xlsm' || ext === '.csv') {
    const book = await readWorkbookFile(bytes, name.replace(/\.xlsm$/i, '.xlsx'), 'theater', { visibleOnly: true })
    return { kind: 'document', blocks: workbookBlocks(book) }
  }
  if (ext === '.tsv') {
    if (bytes.length > 2_000_000) throw Error('表格过大，请导出为 PDF 后放映。')
    return {
      kind: 'document',
      blocks: [
        {
          rows: bytes
            .toString('utf8')
            .trimEnd()
            .split(/\r?\n/)
            .map((line) => line.split('\t')),
        },
      ],
    }
  }
  if (/\.(?:md|mdx|markdown|txt|json|html?|log|xml|srt|vtt)$/i.test(name)) {
    if (bytes.length > 4_000_000) throw Error('文本过长，请分段放映。')
    let text = bytes.toString('utf8').replace(/^\uFEFF/u, '')
    if (/\.html?$/i.test(name)) {
      const doc = load(text)
      doc('script,style,template,noscript,iframe,object,[hidden]').remove()
      doc('h1,h2,h3,h4,p,li,tr,br,div,section').append('\n')
      text = doc('body').text()
    }
    return { kind: 'document', blocks: [{ text }] }
  }
  const body = await content.read({ name, size: bytes.length }, bytes)
  if (body?.text.trim())
    return { kind: 'document', blocks: [{ text: body.text + (body.truncated ? '\n（仅显示部分正文）' : '') }] }
  throw Error('此文件没有可放映的内容，请选择 PDF、演示稿、文档、表格或媒体文件。')
}
