import { canvasHumanText } from '../../packages/dsh-research-task-runtime/canvas-task-routing.js'
import { visibleGroupWorkMessage } from '../../packages/dsh-research-task-runtime/group-work-display.js'
import type { TheaterBlock } from '../shared/theater-sources'
import { noteText } from '../shared/workspace-notes'
import { styleOf, type Workbook, type Cell } from '../shared/spreadsheet/workbook'
import { researchContainerText } from './state/research-context-bridge'
import type { Rpc } from './scheduled/task-runner'

type Message = { source?: { kind?: string }; content?: string | { type: string; text?: string }[] }
type Entry = { event: { seq: number; type: string; data?: Message & { message?: Message } } }
const string = (x: unknown) => (typeof x === 'string' ? x.trim() : '')
const cell = (x: unknown) => (typeof x === 'number' || typeof x === 'boolean' ? String(x) : string(x))
const tooLong = () => Error('内容过长，请选择较短的会话或分段放映。')

export async function conversationBlocks(rpc: Rpc, sessionId: string, check: () => void) {
  const turns = new Map<number, TheaterBlock>()
  let beforeSeq: number | undefined,
    size = 0
  const signal = AbortSignal.timeout(35_000)
  for (;;) {
    const page: { events: Entry[]; hasMore: boolean } = await rpc(
      'session.history',
      { sessionId, maxMessages: 100, ...(beforeSeq !== undefined && { beforeSeq }) },
      undefined,
      signal,
    )
    check()
    let earliest = Infinity
    for (const { event } of page.events) {
      if (!Number.isSafeInteger(event.seq)) continue
      earliest = Math.min(earliest, event.seq)
      const msg = event.data?.message ?? event.data
      const user = event.type === 'user/message' && msg?.source?.kind === 'user'
      if (!user && event.type !== 'assistant/message') continue
      const content = visibleGroupWorkMessage(msg)?.content
      const raw =
        typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content
                .filter((p) => p.type === 'text' && typeof p.text === 'string')
                .map((p) => p.text)
                .join('\n')
            : ''
      const text = string(user ? canvasHumanText(raw) : raw)
      if (!text || turns.has(event.seq)) continue
      if ((size += text.length) > 1_000_000 || turns.size >= 5000) throw tooLong()
      turns.set(event.seq, { label: user ? '我' : '助手', text })
    }
    if (!page.hasMore || earliest <= 0) break
    if (!Number.isFinite(earliest) || earliest >= (beforeSeq ?? Infinity))
      throw Error('会话历史未完整加载，请重试。')
    beforeSeq = earliest
  }
  return [...turns].sort(([a], [b]) => a - b).map(([, block]) => block)
}

// Only submitted group work. Keep private conversations, internal prompts,
// queued tasks, tool traces and unfinished drafts outside the projector.
type Line = { agent?: { name?: string }; answer?: string; answeredAt?: number }
type Job = {
  target: string
  created: number
  text: string
  summary?: string
  reportedAt?: number
  parts: Line[]
  discussion?: Line[]
  interventions?: { at: number; text?: string }[]
}
export function officeBlocks(entries: { job: Job }[]): TheaterBlock[] {
  const lines: { label: string; text: string; at: number }[] = []
  for (const { job } of entries) {
    if (job.target !== '*' || !job.created) continue
    lines.push({ label: '我', text: job.text, at: job.created })
    for (const note of job.interventions ?? [])
      if (note.text) lines.push({ label: '我', text: note.text, at: note.at })
    for (const part of [...(job.discussion ?? []), ...job.parts]) {
      if (part.answer && part.answeredAt)
        lines.push({ label: part.agent?.name || '助手', text: part.answer, at: part.answeredAt })
    }
    if (job.summary) lines.push({ label: '协作成果', text: job.summary, at: job.reportedAt ?? job.created })
  }
  return lines.sort((a, b) => a.at - b.at).map(({ label, text }) => ({ label, text }))
}

export function noteBlocks(items: any[]): TheaterBlock[] {
  const blocks: TheaterBlock[] = []
  let label = '',
    lines: string[] = []
  const emit = () => {
    if (lines.length) blocks.push({ label, text: lines.join('\n') })
    lines = []
  }
  function visit(items: any[], depth: number) {
    if (depth > 32) return
    for (const item of items) {
      const body = noteText(item?.content).trim()
      if (item?.type === 'heading') {
        emit()
        label = body
      } else if (Array.isArray(item?.content?.rows)) {
        emit()
        const rows = item.content.rows.map((r: any) => (r?.cells ?? []).map((c: any) => noteText(c?.content ?? c)))
        if (rows.length) blocks.push({ label, rows })
      } else if (body) {
        const prefix =
          item.type === 'checkListItem'
            ? item.props?.checked
              ? '✓ '
              : '□ '
            : item.type === 'bulletListItem'
              ? '• '
              : ''
        lines.push(prefix + body)
      } else if (item?.type === 'research' && typeof item.props?.payload === 'string') {
        try {
          const node = JSON.parse(item.props.payload)
          const body = researchContainerText(node.containerSpec ?? node).text
          if (body) lines.push(body)
        } catch {
          /* A damaged embedded component must not hide the remaining text. */
        }
      }
      if (Array.isArray(item?.children)) visit(item.children, depth + 1)
    }
  }
  visit(items, 0)
  emit()
  if (!blocks.length && label) blocks.push({ text: label })
  return blocks
}

export function researchBlocks(canvas: { files: unknown[]; artifacts: unknown[] }): TheaterBlock[] {
  const blocks: TheaterBlock[] = []
  for (const entry of [...canvas.artifacts, ...canvas.files]) {
    if (!entry || typeof entry !== 'object') continue
    const node = entry as Record<string, unknown>
    const spec = node.containerSpec as Record<string, unknown> | undefined
    const label = string(node.title) || string(spec?.title)
    if (spec?.type === 'board-tabs') continue
    if (spec?.type === 'table' && Array.isArray(spec.columns) && Array.isArray(spec.rows)) {
      blocks.push({
        label,
        rows: [spec.columns.map(cell), ...spec.rows.filter(Array.isArray).map((row) => row.map(cell))],
      })
      continue
    }
    const content = researchContainerText(spec)
    const text = content.text.trim() || string(node.excerpt) || string(node.sourceText)
    if (text) blocks.push({ label, text: text + (content.truncated ? '\n（已显示部分内容）' : '') })
  }
  return blocks
}

function displayedCell(book: Workbook, item: Cell): string {
  const value = item.v
  // Use the saved result. Formulas can reference other, hidden worksheets.
  if (value == null) return item.f ? '（未计算）' : ''
  if (typeof value !== 'number') return cell(value)
  const pattern = styleOf(book, item).n?.pattern
  if (typeof pattern !== 'string') return cell(value)
  if (pattern === ';;;') return ''
  const percent = /^0(?:\.(0{1,12}))?%$/.exec(pattern)
  if (percent) return (value * 100).toFixed(percent[1]?.length ?? 0) + '%'
  if (/^(?:y{2,4}[-/.])?m{1,2}[-/.]d{1,2}(?:[-/.]y{2,4})?$/i.test(pattern) && value >= 61 && value <= 2_958_465)
    return new Date((Math.floor(value) - 25_569) * 86_400_000).toISOString().slice(0, 10)
  const number = /^(#,##)?0(?:\.(0{1,12}))?$/.exec(pattern)
  if (number) {
    const [whole, fraction] = value.toFixed(number[2]?.length ?? 0).split('.')
    return (number[1] ? whole!.replace(/\B(?=(\d{3})+(?!\d))/g, ',') : whole!) + (fraction ? '.' + fraction : '')
  }
  return cell(value)
}

export function workbookBlocks(book: Workbook | null): TheaterBlock[] {
  const blocks: TheaterBlock[] = []
  if (!book) return blocks
  let budget = 250_000
  for (const id of book.sheetOrder) {
    const sheet = book.sheets[id]
    if (!sheet || sheet.hidden === 1 || sheet.hidden === true) continue
    const columns = new Set<number>()
    const lines: Map<number, string>[] = []
    for (const [r, values] of Object.entries(sheet.cellData)) {
      if (sheet.rowData?.[+r]?.hd === 1) continue
      const line = new Map<number, string>()
      for (const [c, value] of Object.entries(values)) {
        if (!value || sheet.columnData?.[+c]?.hd === 1) continue
        const v = displayedCell(book, value)
        if (v) {
          columns.add(+c)
          line.set(+c, v)
        }
      }
      if (line.size) lines.push(line)
    }
    if (!lines.length) continue
    if ((budget -= columns.size * lines.length) < 0) throw Error('表格过大，请选择较小的工作簿或导出为 PDF。')
    const order = [...columns].sort((a, b) => a - b)
    blocks.push({ label: sheet.name, rows: lines.map((line) => order.map((c) => line.get(c) ?? '')) })
  }
  return blocks
}
