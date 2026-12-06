import { getDocument } from 'pdfjs-dist'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import * as localWorker from 'pdfjs-dist/build/pdf.worker.mjs'
import maps from 'document-compare-pdf-cmaps'
import { makeDocument, type BlockDraft } from './compare'

// Use the bundled PDF.js handler without fetching a script or creating a Worker.
const runtime = globalThis as typeof globalThis & { pdfjsWorker?: typeof localWorker }
runtime.pdfjsWorker ??= localWorker

class LocalCMaps {
  async fetch({ name }: { name: string }) {
    const contents = maps[name]
    if (!contents) throw Error('PDF 使用了无法读取的字体编码。')
    return { cMapData: Uint8Array.from(atob(contents), character => character.charCodeAt(0)), compressionType: 1 }
  }
}

function pageLines(items: TextItem[]) {
  const lines: string[] = []
  let line = '', previous: TextItem | undefined
  for (const item of items) {
    if (previous && Math.abs(item.transform[5] - previous.transform[5]) > Math.max(3, previous.height * .55)) {
      if (line.trim()) lines.push(line.trim())
      line = ''
    }
    if (line && previous && item.str && item.transform[4] - previous.transform[4] - previous.width > Math.max(2, previous.height * .18))
      line += ' '
    line += item.str
    if (item.hasEOL) {
      if (line.trim()) lines.push(line.trim())
      line = ''
    }
    previous = item
  }
  if (line.trim()) lines.push(line.trim())
  return lines
}

export async function readPdf(data: Uint8Array, name: string) {
  const task = getDocument({
    data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false,
    cMapPacked: true, useWorkerFetch: false, CMapReaderFactory: LocalCMaps
  })
  const blocks: BlockDraft[] = []
  const unreadable: number[] = []
  try {
    const document = await task.promise
    if (document.numPages > 120) throw Error('PDF 超出 120 页，请拆分后再试。')
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber)
      try {
        const { items } = await page.getTextContent()
        const lines = pageLines(items.filter((item): item is TextItem => 'str' in item))
        if (!lines.length) unreadable.push(pageNumber)
        for (const text of lines) blocks.push({ text, location: `第 ${pageNumber} 页` })
      } finally { page.cleanup() }
    }
    if (unreadable.length)
      throw Error(`PDF 第 ${unreadable.slice(0, 6).join('、')}${unreadable.length > 6 ? ' 等' : ''} 页没有可读取的文本，请先进行 OCR。`)
    return makeDocument(name, blocks)
  } finally { await task.destroy() }
}
