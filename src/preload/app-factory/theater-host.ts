import type {
  ProjectionCommand,
  ProjectionReply,
  ProjectionItem,
} from '../../../packages/digital-efund/src/projection-link'
import type { TheaterItem, TheaterCollection } from '../../shared/theater-sources'
import type { ScheduledDeck } from '../../shared/agent-theater'
import type { openTheaterBook } from './theater-render'
import type { TheaterBook } from './theater-pages'
import { mountScreenDrop } from './theater-drop'
import type { theaterNarration } from './theater-narration'
import { knowledgeFormat, knowledgeFormats } from '../../shared/knowledge-library'

export type TheaterService = {
  profile?: string
  collection: (session: string) => TheaterCollection
  open: typeof openTheaterBook
  connect?: (session:string) => MessagePort
}

export function mountTheaterHost(
  frame: HTMLIFrameElement,
  service: TheaterService,
  active: () => boolean,
  session: () => string,
  onDrop: (item: ProjectionItem) => void,
  audience: () => boolean,
  occupied: () => void,
  narration?: ReturnType<typeof theaterNarration>,
) {
  let onScreen: { book: string; index: number } | undefined
  const items = new Map<string, TheaterItem & { scheduled?: ScheduledDeck }>()
  // The old book must remain usable while the scene decodes the replacement.
  // At most the live book and one pending first page can be retained.
  const books = new Map<string, TheaterBook>()
  let catalog = 0,
    opening = 0,
    epoch = 0
  const changed = () => Error('放映内容已切换。')
  function register(ref: TheaterItem & { scheduled?: ScheduledDeck }): ProjectionItem {
    const key = crypto.randomUUID()
    items.set(key, ref)
    const { title, group, detail, updatedAt } = ref
    return { key, title, group, detail, updatedAt }
  }
  const drop = mountScreenDrop(frame, active, (file) => {
    if (audience()) return occupied()
    onDrop(
      register({
        id: file.id,
        kind: 'knowledge',
        title: file.label,
        group: knowledgeFormats[knowledgeFormat(file.label)],
        updatedAt: 0,
      }),
    )
  }, audience)
  function release(id: string) {
    narration?.release(id)
    if (onScreen?.book === id) onScreen = undefined
    books.get(id)?.close()
    books.delete(id)
  }
  function reset() {
    narration?.stop()
    onScreen = undefined
    epoch++
    items.clear()
    drop.clear()
    for (const id of books.keys()) release(id)
  }
  async function request(command: ProjectionCommand): Promise<ProjectionReply> {
    const start = epoch
    const live = () => active() && epoch === start
    if (!live() || !command) throw changed()
    const client = service.collection(session())
    switch (command.op) {
      case 'narrate': {
        const view = books.get(command.book)
        if (!narration || !view || view.board || !onScreen || onScreen.book !== command.book || onScreen.index !== command.index)
          throw changed()
        narration.request(command, view.cue?.(command.index))
        return { kind: 'narration' }
      }
      case 'list': {
        if (!['sessions', 'knowledge', 'received', 'cloud'].includes(command.source)) throw changed()
        const turn = ++catalog
        const { items: list, next } = await client.list(command.source, command.query, command.offset)
        if (!live() || catalog !== turn) throw changed()
        if (!command.offset) items.clear()
        return { kind: 'items', rows: list.map(register), next }
      }
      case 'open': {
        const item = items.get(command.key)
        if (!item) throw Error('列表已变化，请重新选择。')
        if (item.scheduled) items.delete(command.key)
        narration?.stop()
        const turn = ++opening
        for (const id of books.keys()) if (id !== command.keep) release(id)
        const current = () => live() && opening === turn
        const material = await client.read({ id: item.id, kind: item.kind })
        if (!current()) {
          if (material.kind === 'research') void client.board?.(material.token, { type:'close' }).catch(() => {})
          throw changed()
        }
        const scheduled = item.scheduled
        if (scheduled && (material.kind !== 'pdf' || material.version !== scheduled.version ||
            material.notes?.length !== scheduled.pages || material.notes.some(note => !note.trim())))
          throw Error('演示文稿或备注已变化，请核对后重新安排。')
        const result = await service.open(frame.ownerDocument, item.title, item.group, material, client.board)
        if (scheduled && (result instanceof File || result.count !== scheduled.pages)) {
          if (!(result instanceof File)) result.close()
          throw Error('演示页数与预约不一致。')
        }
        if (result instanceof File) {
          if (!current()) throw changed()
          return { kind: 'media', file: result }
        }
        try {
          if (!current()) throw changed()
          const page = await result.render(0)
          if (!current()) throw changed()
          const id = crypto.randomUUID()
          books.set(id, result)
          onScreen = {book:id, index:0}
          return { kind: 'book', id, count: result.count, title: item.title, page, cue: result.cue?.(0), board: result.board?.position }
        } catch (err) {
          result.close()
          throw err
        }
      }
      case 'board': {
        const view = books.get(command.book)
        if (!view?.board || !['watch','jump','move','click','scroll','leave','dismiss'].includes(command.gesture?.type)) throw changed()
        const frame = await view.board.update(command.gesture)
        if (!live() || view !== books.get(command.book)) throw changed()
        return { kind:'board', ...frame }
      }
      case 'page': {
        const view = books.get(command.book)
        if (!view || view.board || !Number.isSafeInteger(command.index) || command.index < 0 || command.index >= view.count)
          throw changed()
        narration?.stop()
        const page = await view.render(command.index)
        if (view !== books.get(command.book) || !live()) throw changed()
        onScreen = {book:command.book, index:command.index}
        return { kind: 'page', page, cue: view.cue?.(command.index) }
      }
      case 'close':
        if (!command.book) ++opening
        else release(command.book)
        return { kind: 'closed' }
      default:
        throw changed()
    }
  }
  return {
    registerTalk: (deck: ScheduledDeck) => register({ id: deck.sessionId, title: deck.title, kind: 'presentation',
      group: '演示', updatedAt: 0, scheduled: deck }),
    request,
    reset,
    screen: drop.update,
    screenRelease: drop.release,
    dispose() {
      reset()
      drop.dispose()
    },
  }
}
