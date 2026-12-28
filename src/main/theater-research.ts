import { randomUUID } from 'node:crypto'
import { parseResearchContainerSpec } from '../../packages/dsh-research-task-runtime/artifact-validator.js'
import { isBoardTabsRecovery } from '../../packages/dsh-research-task-runtime/board-tabs-contract.js'
import { calendarSharedSpec, type SharedCalendarEvent } from '../../packages/dsh-research-task-runtime/shared-calendar-contract.js'
import { researchInteractionVersion, validResearchInteractionState } from '../../packages/dsh-research-task-runtime/html-artifact.js'
import type { TheaterMaterial } from '../shared/theater-sources'
import type { CalendarEvent } from '../shared/calendar-tool'

type AgendaItem = Pick<CalendarEvent, 'id' | 'date' | 'time' | 'timezone' | 'title' | 'repeat' | 'completedDates' | 'notes'>
type Preview = () => Promise<{ path: string; name: string } | null>

type Canvas = {
  artifacts: unknown[]
  files: unknown[]
  grid?: (suffix: string) => string | null
  calendar?: (id: string) => CalendarEvent[]
  attachment?: (nodeId: string, authorizationId: string) => ReturnType<Preview>
  authorize?: () => void
}
type Card = {
  title: string
  section: string
  height: number
  spec: Record<string, unknown>
  interaction?: unknown
  events?: AgendaItem[]
  previews?: Map<number, Preview>
}
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && !!value && !Array.isArray(value)
const name = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 256) : ''
const number = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

function gridPositions(raw?: string | null) {
  const positions = new Map<string, { x: number; y: number }>()
  if (raw) {
    try {
      const grid = JSON.parse(raw)
      if (Array.isArray(grid?.cells)) {
        for (const cell of grid.cells)
          if (typeof cell?.id === 'string' && Number.isFinite(cell.x) && Number.isFinite(cell.y))
            positions.set(cell.id, { x: cell.x, y: cell.y })
      }
    } catch { /* A damaged layout must not discard the saved components. */ }
  }
  return positions
}

// Older canvases stored the finished Markdown directly on the node. Never
// fall back to the generation request or the source of a failed component.
function legacySpec(node: Record<string, unknown>, title: string) {
  if (node.generationStatus && node.generationStatus !== 'completed') return null
  if (!['pasted-text', 'assistant-result', 'assistant-excerpt', 'generated-summary', 'generated-mind-map'].includes(String(node.kind)))
    return null
  const markdown = { version: 1, title: title || '正文', type: 'markdown', content: node.excerpt }
  if (node.kind === 'generated-mind-map') {
    const map = parseResearchContainerSpec({ ...markdown, type: 'mind-map' })
    if (map) return map
  }
  return parseResearchContainerSpec(markdown)
}

function calendarEvents(spec: Record<string, unknown>, node: Record<string, unknown>, canvas: Canvas): AgendaItem[] {
  const items: AgendaItem[] = []
  for (const [key, raw] of Object.entries(spec)) {
    if (!key.startsWith('calendarEvent:')) continue
    const { id, date, time, title, timezone, repeat, completed, notes } = raw as SharedCalendarEvent
    items.push({ id, date, time, title, timezone, repeat, completedDates: Object.keys(completed), notes })
  }
  if (items.length || typeof node.id !== 'string' || !node.id.trim()) return items
  return (canvas.calendar?.(node.id) ?? []).map(({ id, date, time, title, timezone, repeat, completedDates, notes }) =>
    ({ id, date, time, title, timezone, repeat, completedDates, notes }))
}

// A shared snapshot has no local file grants. Even on a private board a
// preview is resolved using the registry and never a path supplied by a node.
function attachments(card: Card, nodeId: string, items: Record<string,unknown>[], resolve: Canvas['attachment']) {
  const previews = new Map<number, Preview>()
  const display = items.map((item, index) => {
    const { authorizationId, permissions } = item
    if (resolve && nodeId && typeof authorizationId === 'string' && authorizationId &&
        (!object(permissions) || permissions.preview !== false) && /\.(png|webp|gif|jpe?g)$/i.test(name(item.name))) {
      const id = typeof item.id === 'string' ? nodeId + ':attachment:' + item.id : nodeId
      previews.set(index, () => resolve(id, authorizationId))
    }
    return { name: name(item.name), sizeBytes: number(item.sizeBytes, 0), date: name(item.date),
      description: name(item.description), preview: previews.has(index) }
  })
  card.previews = previews
  card.spec = { type: card.spec.type, items: display }
}

// Keep the original components and their display order. No task, credential,
// attachment grant, file path or generation instructions leave the canvas.
export function researchCards(canvas: Canvas): Card[] {
  const nodes = [...canvas.artifacts, ...canvas.files].filter(object)
  const nav = nodes.find(node => object(node.containerSpec) && node.containerSpec.type === 'board-tabs')
  const tabs = nav ? parseResearchContainerSpec(nav.containerSpec)?.tabs : undefined
  if (nav && !Array.isArray(tabs)) throw Error('看板的分页信息无效。')
  const ordered: Card[] = []
  function add(section: string, members: Record<string, unknown>[], suffix = '') {
    const cells = gridPositions(canvas.grid?.(suffix))
    const position = (node: Record<string, unknown>) => cells.get(name(node.id)) ??
      { y: number(node.y, number(node.workbenchIndex, 0)), x: number(node.x, 0) }
    members.sort((a, b) => position(a).y - position(b).y || position(a).x - position(b).x)
    for (const node of members) {
      if (node === nav || node.hidden === true) continue
      const source = node.containerSpec
      const title = name(node.title) || (object(source) && name(source.title)) || name(node.name)
      const container = object(source) && { version: 1, title, ...source }
      const spec = !container ? legacySpec(node, title) : 'type' in container && container.type === 'calendar-tool'
        ? calendarSharedSpec(container) : parseResearchContainerSpec(container)
      if (!spec && canvas.files.includes(node) && title) {
        const card: Card = { title, section, height: 290, spec: { type: 'files' } }
        attachments(card, name(node.id), [{ name: title, authorizationId: node.authorizationId }], canvas.attachment)
        ordered.push(card)
        continue
      }
      if (!spec || spec.type === 'board-tabs') continue
      const height = Math.round(Math.min(1500, Math.max(176, number(node.height, 460) - 36)))
      const card: Card = { title: title || spec.title, section, height, spec }
      if (spec.type === 'calendar-tool') {
        card.events = calendarEvents(spec, node, canvas)
        card.spec = { type: spec.type, title: spec.title, version: 1 }
      } else if (spec.type === 'html') {
        const saved = object(node.config) && node.config.interactionState
        if (object(saved) && saved.version === researchInteractionVersion(spec.html) && validResearchInteractionState(saved))
          card.interaction = saved
      } else if (spec.type === 'files' || spec.type === 'gallery') {
        attachments(card, name(node.id), spec.items, canvas.attachment)
      }
      ordered.push(card)
    }
  }
  if (nav && Array.isArray(tabs)) {
    for (const tab of tabs) {
      if (isBoardTabsRecovery(tab.id)) continue
      const ids = new Set(tab.nodeIds)
      add(tab.name, nodes.filter(node => ids.has(node.id)), ':tabs:' + nav.id + ':' + tab.id)
    }
  } else add('', nodes)
  return ordered
}

// The transport to the installed scene carries images only. A selected board
// gets a short-lived native handle. A replacement can load before the current
// projection closes, and abandoned handles release even after a window reload.
type Source = { cards: Card[]; check: () => void; dispose?: () => void; expiry?: NodeJS.Timeout }
const sources = new Map<string, Source>()

export function releaseResearchBoard(token: string) {
  const source = sources.get(token)
  sources.delete(token)
  clearTimeout(source?.expiry)
  source?.dispose?.()
}

export function researchSource(token: string) {
  const source = sources.get(token)
  if (!source) throw Error('看板已关闭，请重新选择。')
  try {
    source.check()
  } catch (error) {
    releaseResearchBoard(token)
    throw error
  }
  clearTimeout(source.expiry)
  source.expiry = setTimeout(() => releaseResearchBoard(token), 90_000).unref()
  return source
}

export function researchMaterial(canvas: Canvas, check: () => void): Extract<TheaterMaterial, { kind: 'research' }> {
  check()
  const cards = researchCards(canvas)
  if (!cards.length) throw Error('此看板还没有可放映的组件。')
  const token = randomUUID()
  if (sources.size >= 3) {
    const abandoned = [...sources].find(([, source]) => !source.dispose)
    if (!abandoned) throw Error('请先关闭其他看板。')
    releaseResearchBoard(abandoned[0])
  }
  const authorize = canvas.authorize
  sources.set(token, { cards, check: () => { check(); authorize?.() } })
  researchSource(token)
  return { kind: 'research', token, count: cards.length }
}
