import { getDocument } from 'pdfjs-dist'
import type { PDFPageProxy, TextItem } from 'pdfjs-dist/types/src/display/api'
import * as localWorker from 'pdfjs-dist/build/pdf.worker.mjs'
import maps from 'document-compare-pdf-cmaps'
import fonts from 'document-compare-pdf-fonts'
import { makeDocument, type BlockDraft, type PdfBounds, type PdfSource } from './compare'

// Use the bundled PDF.js handler without fetching a script or creating a Worker.
const runtime = globalThis as typeof globalThis & { pdfjsWorker?: typeof localWorker }
runtime.pdfjsWorker ??= localWorker

export function embeddedBytes(contents: string) {
  return Uint8Array.from(atob(contents), character => character.charCodeAt(0))
}

class LocalCMaps {
  async fetch({ name }: { name: string }) {
    if (!Object.hasOwn(maps, name)) throw Error('PDF 使用了无法读取的字体编码。')
    return { cMapData: embeddedBytes(maps[name]!), compressionType: 1 }
  }
}

class LocalStandardFonts {
  async fetch({ filename }: { filename: string }) {
    if (!Object.hasOwn(fonts, filename)) throw Error('PDF 引用了不可用的标准字体。')
    return embeddedBytes(fonts[filename]!)
  }
}

export function openPdf(data: Uint8Array) {
  return getDocument({
    data, isEvalSupported: false, useSystemFonts: false, cMapPacked: true, useWorkerFetch: false,
    CMapReaderFactory: LocalCMaps, StandardFontDataFactory: LocalStandardFonts, canvasMaxAreaInBytes: 64_000_000
  })
}

type PdfCoordinates = [left: number, bottom: number, right: number, top: number]

function textBounds(item: TextItem): PdfCoordinates {
  const [a, b, c, d, x, y] = item.transform as [number, number, number, number, number, number]
  const advance = Math.hypot(a, b) || 1
  const ascent = Math.hypot(c, d) || 1
  const width = item.width || advance
  const height = item.height || ascent
  const xs = [x, x + a / advance * width]
  const ys = [y, y + b / advance * width]
  const offsetsX = [-c / ascent * height * .23, c / ascent * height * .86]
  const offsetsY = [-d / ascent * height * .23, d / ascent * height * .86]
  return [
    Math.min(...xs) + Math.min(...offsetsX), Math.min(...ys) + Math.min(...offsetsY),
    Math.max(...xs) + Math.max(...offsetsX), Math.max(...ys) + Math.max(...offsetsY)
  ]
}

function pageLines(items: TextItem[], page: number, viewport: ReturnType<PDFPageProxy['getViewport']>) {
  const blocks: BlockDraft[] = []
  let line = ''
  let bounds: PdfCoordinates | undefined
  let previous: TextItem | undefined
  const flush = () => {
    if (line.trim() && bounds) {
      const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(bounds) as [number, number, number, number]
      const fraction = (value: number, total: number) => Math.max(0, Math.min(1, value / total))
      const normalized: PdfBounds = [
        fraction(Math.min(x1, x2) - 1, viewport.width), fraction(Math.min(y1, y2) - 1, viewport.height),
        fraction(Math.max(x1, x2) + 1, viewport.width), fraction(Math.max(y1, y2) + 1, viewport.height)
      ]
      blocks.push({ text: line.trim(), location: `第 ${page} 页`, pdf: { page, bounds: normalized } })
    }
    line = ''
    bounds = undefined
  }
  for (const item of items) {
    if (previous && Math.abs(item.transform[5] - previous.transform[5]) > Math.max(3, previous.height * .55)) flush()
    if (line && previous && item.str && item.transform[4] - previous.transform[4] - previous.width > Math.max(2, previous.height * .18))
      line += ' '
    line += item.str.replace(/\p{Radical}/gu, character => character.normalize('NFKC'))
    if (item.str.trim()) {
      const rect = textBounds(item)
      bounds = bounds ? [
        Math.min(bounds[0], rect[0]), Math.min(bounds[1], rect[1]),
        Math.max(bounds[2], rect[2]), Math.max(bounds[3], rect[3])
      ] : rect
    }
    if (item.hasEOL) flush()
    previous = item
  }
  flush()
  return blocks
}

export async function readPdf(data: Uint8Array, name: string) {
  const task = openPdf(data.slice())
  const blocks: BlockDraft[] = []
  const textlessPages: number[] = []
  const pageSizes: PdfSource['pageSizes'] = []
  try {
    const document = await task.promise
    if (document.numPages > 120) throw Error('PDF 超出 120 页，请拆分后再试。')
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const page = await document.getPage(pageNumber)
      try {
        const viewport = page.getViewport({ scale: 1 })
        if (!Number.isFinite(viewport.width) || !Number.isFinite(viewport.height) || viewport.width <= 0 || viewport.height <= 0)
          throw Error('PDF 的页面尺寸不可读取。')
        pageSizes.push({ width: viewport.width, height: viewport.height })
        const { items } = await page.getTextContent()
        const lines = pageLines(items.filter((item): item is TextItem => 'str' in item), pageNumber, viewport)
        if (!lines.length) textlessPages.push(pageNumber)
        blocks.push(...lines)
      } finally { page.cleanup() }
    }
    if (!blocks.length) throw Error('PDF 没有可比较的文本。扫描件请先进行 OCR，再导入。')
    return { ...makeDocument(name, blocks), pdf: { data, pages: document.numPages, pageSizes, textlessPages } }
  } finally { await task.destroy() }
}
