import type { SessionSummary } from '@deepseek-ai/dsh-host-apiproxy/api'
import { createHash } from 'node:crypto'
import { historySessionId } from '../shared/history-search'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import type { TheaterItem, TheaterKind, TheaterMaterial, TheaterRef } from '../shared/theater-sources'
import type { DigitalOfficeStore } from './digital-office-store'
import type { NotesStore } from './notes/store'
import type { SpreadsheetStore } from './spreadsheet/store'
import { presentationSpeakerNotes, type PresentationStore, type Deck } from './presentation/store'
import type { OfficeSessionAccess } from './state/office-session-access'
import type { ImageFactoryCanvases } from './state/image-factory-canvases'
import type { Rpc } from './scheduled/task-runner'
import { conversationBlocks, noteBlocks, officeBlocks, workbookBlocks } from './theater-content'
import { researchMaterial } from './theater-research'

type Catalog = { items: SessionSummary[] }
type Workspaces = { archivedSessionIds?: string[] }
type Access = {
  rpc: Rpc
  allowed: (id: string) => boolean
  research: (id: string) => Parameters<typeof researchMaterial>[0]
  hasResearch: (id: string) => boolean
  shared: (id: string) => boolean
  project: (profile: string, id: string) => string | undefined
  view: (id: string) => string | null
  office?: DigitalOfficeStore
  access: OfficeSessionAccess
  notes: NotesStore
  sheets: SpreadsheetStore
  decks: PresentationStore
  images: ImageFactoryCanvases
  pdf: (deck: Deck) => Promise<Uint8Array>
}
type Scope = { profile: string; owner: string; active: string; check: () => void }
const groups: Record<string, string> = {
  research: '研究',
  browser: '浏览器',
  knowledge: '知识库',
  'image-factory': '图像',
  'app-factory': '应用',
  presentation: '演示',
  notes: '笔记',
  note: '笔记',
  spreadsheet: '表格',
}

// Use the same root sessions and saved documents as the sidebar. The catalogue
// never loads session.history or starts a task, switches a tab or reads a draft.
export function theaterSessions(access: Access, { owner, profile, active, check }: Scope) {
  const org = active && access.office?.projectionScope(profile, active)
  const digital = new Map((org ? (access.office?.list(profile, org, 'theater', true) ?? []) : []).map((row) => [row.id, row]))
  async function catalog(only?: string, presentationsOnly = false) {
    const signal = AbortSignal.timeout(20_000)
    const [sessions, workspaces] = await Promise.all([
      access.rpc<Catalog>('session.list', only ? { identitySessionId: only } : {}, undefined, signal),
      access.rpc<Workspaces>('workspace.list', {}, undefined, signal),
    ])
    check()
    const archived = new Set(workspaces.archivedSessionIds)
    const rows: TheaterItem[] = []
    for (const session of sessions.items) {
      const { sessionId: id, updatedAt, blank } = session
      if (
        (only && only !== id) ||
        session.parentSessionId ||
        session.origin === 'subagent' ||
        archived.has(id) ||
        !historySessionId.test(id) ||
        !access.allowed(id) ||
        access.access.reason(id)
      )
        continue
      const key = { owner, sessionId: id }
      const name = session.projections?.values.title
      const title = typeof name === 'string' && name.trim() ? name.trim() : ''
      const add = (kind: TheaterKind, group: string, label = title, detail = '', time = updatedAt) => {
        rows.push({ id, kind, group, title: label, detail, updatedAt: time })
      }
      try {
        const shared = access.shared(id)
        if (!presentationsOnly && access.hasResearch(id)) add('research', '研究')
        if (shared) continue
        if (access.decks.hasRecord(key) && !access.access.reason(id, 'presentation')) {
          const deck = access.decks.activeTitle(key)
          if (deck) add('presentation', '演示', deck, title !== deck ? title : '')
        }
        if (presentationsOnly) continue
        if (access.notes.hasRecord(owner, id) && !access.access.reason(id, 'note')) add('notes', '笔记')
        if (access.sheets.hasRecord(key) && !access.access.reason(id, 'spreadsheet')) add('spreadsheet', '表格')
        if (access.images.hasSavedCanvas(id)) add('image-factory', '图像')
        const room = digital.get(id)
        if (room) add('digital-office', '易方达小镇', room.title, '群聊', room.updatedAt)
        if (!blank) {
          const project = access.project(profile, id)
          const mode = access.view(id)
          if (project !== digitalEfundAppId)
            add('conversation', '对话', title, project ? '应用' : groups[mode ?? ''] || '')
        }
      } catch {
        /* Unavailable content in one application cannot block the rest of the list. */
      }
    }
    check()
    return rows.sort((a, b) => b.updatedAt - a.updatedAt)
  }

  const version = (deck: Deck) => createHash('sha256').update(JSON.stringify(deck)).digest('hex')
  async function prepare(title: string, createdSession?: string) {
    const normalize = (s: string) => s.normalize('NFKC').trim().toLowerCase()
    // A new draft is pinned to the navigation receipt, even when the user
    // already has a deck of the same name. Ordinary title lookups stay strict.
    const matches = (await catalog(createdSession, true)).filter(row => normalize(row.title) === normalize(title))
    if (!matches.length) throw Error('找不到本人已保存的同名演示文稿，请核对完整标题。')
    if (matches.length !== 1) throw Error('有多份同名演示文稿，请先改为唯一标题。')
    const sessionId = matches[0]!.id
    check()
    const deck = access.decks.read({ owner, sessionId }).deck
    if (!deck?.slides.length || normalize(deck.title) !== normalize(title)) throw Error('演示文稿为空或标题已变化。')
    const missing = presentationSpeakerNotes(deck).findIndex(note => !note)
    if (missing >= 0) throw Error('第 ' + (missing + 1) + ' 页缺少演讲备注，请先补齐。')
    return { sessionId, title: deck.title, pages: deck.slides.length, version: version(deck) }
  }
  async function read({ id, kind }: TheaterRef): Promise<TheaterMaterial> {
    const selected = (await catalog(id)).find((row) => row.id === id && row.kind === kind)
    if (!selected) throw Error('这个会话已不可用，请重新选择。')
    const key = { owner, sessionId: id }
    switch (kind) {
      case 'presentation': {
        const deck = access.decks.read(key).deck
        if (!deck?.slides.length) throw Error('此会话尚未保存幻灯片。')
        return { kind: 'pdf', name: deck.title, bytes: await access.pdf(deck), notes: presentationSpeakerNotes(deck), version: version(deck) }
      }
      case 'notes': {
        const note = access.notes.load(owner, id).saved
        const blocks = noteBlocks(note.blocks)
        if (!blocks.length && note.title) blocks.push({ text: note.title })
        return { kind: 'document', blocks }
      }
      case 'spreadsheet':
        return { kind: 'document', blocks: workbookBlocks(access.sheets.workbookWithContent(key)) }
      case 'research':
        return researchMaterial(access.research(id), check)
      case 'image-factory':
        return { kind: 'image-factory', content: await access.images.read(id) }
      case 'digital-office':
        if (!org || !access.office || access.office.projectionScope(profile, active) !== org)
          throw Error('请重新进入方达剧院。')
        return { kind: 'document', blocks: officeBlocks(access.office.history(profile, org, id, 'theater')) }
      case 'conversation':
        return { kind: 'document', blocks: await conversationBlocks(access.rpc, id, check) }
      default:
        throw Error('无法读取会话。')
    }
  }
  return { catalog, read, prepare }
}
