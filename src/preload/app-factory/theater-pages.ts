import type { TheaterBlock } from '../../shared/theater-sources'
import { encode } from '../image-factory/raster'

export interface TheaterBook {
  count: number
  render(index: number): Promise<Blob>
  // Text for the rendered page only. The speaker may replace it locally.
  cue?(index: number): string | undefined
  close(): void
}

const family = '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
const width = 1600,
  height = 900,
  pad = 86,
  body = width - pad * 2
const ink = '#1d2833',
  accent = '#196f64'
type Brush = CanvasRenderingContext2D
type Painter = (ctx: Brush) => string
const font = (px: number, weight = 450) => weight + ' ' + px + 'px ' + family

function fitted(ctx: Brush, text: string, available: number) {
  if (ctx.measureText(text).width <= available) return text
  let value = text.slice(0, 120)
  while (value && ctx.measureText(value + '…').width > available) value = value.slice(0, -1)
  return value.trimEnd() + '…'
}

// Cap each measured run. Quadratic measurement of a single very long line
// (e.g. a pasted URL or transcript) otherwise freezes the desktop.
function wrap(ctx: Brush, source: string, available: number): string[] {
  const lines: string[] = []
  for (const para of source.replace(/\r\n?/g, '\n').split('\n')) {
    let text = para.trim()
    while (text) {
      let low = 1,
        high = Math.min(text.length, 180)
      while (low < high) {
        const mid = Math.ceil((low + high) / 2)
        if (ctx.measureText(text.slice(0, mid)).width <= available) low = mid
        else high = mid - 1
      }
      if (low < text.length) {
        const token = /[a-zA-Z0-9_-]+$/u.exec(text.slice(0, low))
        if (token && token.index > low * 0.6 && /[\w-]/.test(text[low]!)) low = token.index
        if (low > 1 && /[\uDC00-\uDFFF]/.test(text[low]!)) low--
        if (low > 2 && /^[，。！？、；：）】》”]/.test(text[low]!)) low--
      }
      lines.push(text.slice(0, low).trimEnd())
      text = text.slice(low).trimStart()
    }
  }
  return lines
}

function pageTable(ctx: Brush, block: { rows: string[][]; label?: string }, add: (paint: Painter) => void) {
  const rows = block.rows.filter((row) => row.some((value) => value.trim()))
  if (!rows.length) return
  const total = rows.reduce((max, row) => Math.max(max, row.length), 0)
  if (total > 2048 || total * rows.length > 250_000) throw Error('表格过大，请按工作表分段放映。')
  for (let from = 0; from < total; from += from ? 5 : 6) {
    // Carry the row label across wide tables as well as repeating headers.
    const cols = Array.from({ length: Math.min(total - from, from ? 5 : 6) }, (_, i) => from + i)
    if (from) cols.unshift(0)
    const w = body / cols.length,
      px = cols.length > 4 ? 32 : 37
    ctx.font = font(px, 550)
    const wrapped = (row: string[]) => cols.map((c) => wrap(ctx, row[c] ?? '', w - 36))
    const header = wrapped(rows[0]!)
    const heightOf = (row: string[][]) => Math.max(1, ...row.map((c) => c.length))
    // Split tall cells at line boundaries. Repeat only compact table headings.
    const repeat = heightOf(header) <= 3
    let lines: { cells: string[][]; head: boolean; space: number }[] = []
    let left = 625
    const emit = () => {
      const chunk = lines
      if (chunk.length)
        add((c) => {
          c.font = font(37, 600)
          c.fillStyle = accent
          c.fillText(fitted(c, block.label ?? '', body), pad, 190)
          let y = block.label ? 225 : 156
          chunk.forEach(({ cells, head, space }, i) => {
            c.fillStyle = head ? '#214a4b' : i % 2 ? '#edf2f1' : '#f8f9f8'
            c.fillRect(pad, y, body, space)
            c.font = font(px, head ? 600 : 450)
            c.fillStyle = head ? '#ffffff' : ink
            cells.forEach((cell, j) =>
              cell.forEach((line, k) => c.fillText(line, pad + j * w + 18, y + 15 + px + 45 * k, w - 34)),
            )
            y += space
          })
          return [block.label, ...chunk.map(({cells}) => cells.map(cell => cell.join('')).join('  '))]
            .filter(Boolean).join('\n')
        })
      lines = []
      left = 625
    }
    const insert = (cells: string[][], head: boolean) => {
      const space = heightOf(cells) * 45 + 28
      lines.push({ cells, head, space })
      left -= space
    }
    for (let r = 0; r < rows.length; r++) {
      let cells = r ? wrapped(rows[r]!) : header
      do {
        if (lines.length && (left < 73 || (left < heightOf(cells) * 45 + 28 && lines.length > 1))) {
          emit()
          if (r && repeat) insert(header, true)
        }
        const n = Math.max(1, Math.floor((left - 28) / 45))
        insert(
          cells.map((cell) => cell.slice(0, n)),
          r === 0,
        )
        cells = cells.map((cell) => cell.slice(n))
      } while (cells.some((cell) => cell.length))
    }
    emit()
  }
}

function readable(s: string) {
  return s
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^[ \t]*\x60\x60\x60[\w-]*[ \t]*$/gm, '')
    .trim()
}

// Store line layout only. Exactly one canvas is painted for each page request.
export function textBook(doc: Document, title: string, group: string, blocks: TheaterBlock[]): TheaterBook {
  const canvas = doc.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const pages: Painter[] = []
  function add(paint: Painter) {
    if (pages.length >= 3000) throw Error('资料过长，请分段放映。')
    pages.push(paint)
  }
  type Line = { text: string; label: boolean; y: number }
  let page: Line[] = [],
    y = 0
  const emit = () => {
    const lines = page
    if (!lines.length) return
    add((c) => {
      for (const line of lines) {
        c.fillStyle = line.label ? accent : ink
        c.font = line.label ? font(38, 630) : font(46)
        c.fillText(line.text, pad, 198 + line.y, body)
      }
      return lines.map(line => line.text).join('\n')
    })
    y = 0
    page = []
  }
  for (const block of blocks) {
    if ('rows' in block) {
      emit()
      pageTable(ctx, block, add)
      continue
    }
    ctx.font = font(46)
    const lines = wrap(ctx, readable(block.text), body - 5)
    for (let i = 0; i < lines.length; ) {
      if (y + (block.label ? 66 : 0) + (lines.length - i > 1 ? 69 : 0) > 622) emit()
      if (block.label) {
        ctx.font = font(38, 630)
        page.push({ text: fitted(ctx, block.label, body), y, label: true })
        y += 66
      }
      while (i < lines.length && y <= 622) {
        page.push({ text: lines[i++]!, y, label: false })
        y += 69
      }
      y += 26
      if (i < lines.length) emit()
    }
  }
  emit()
  if (!pages.length) throw Error('还没有可放映的正文，请选择其他内容。')
  let rendered: {index: number; text: string} | undefined
  return {
    count: pages.length,
    cue: index => rendered?.index === index ? rendered.text : undefined,
    async render(index) {
      ctx.fillStyle = '#fafbf9'
      ctx.fillRect(0, 0, width, height)
      ctx.fillStyle = '#586974'
      ctx.font = font(32, 520)
      ctx.fillText(fitted(ctx, title, body - 270), pad, 79)
      ctx.textAlign = 'right'
      ctx.fillText(group, width - pad, 79, 249)
      ctx.textAlign = 'left'
      ctx.fillStyle = '#ced8d6'
      ctx.fillRect(pad, 118, body, 2)
      rendered = {index, text:pages[index]!(ctx).slice(0,12000)}
      return encode(canvas)
    },
    close() {
      rendered = undefined
      pages.length = 0
      canvas.width = canvas.height = 1
    },
  }
}
