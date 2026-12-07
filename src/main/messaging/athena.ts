import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { ATHENA_APPS, type AthenaApp, MESSAGING_ATTACHMENT_COUNT } from '../../shared/messaging'
import { packageAttachment } from './attachments'
import type { MessagingStore, StoredAttachment } from './store'

const outputLimit = 64 * 1024 * 1024
const documentApps = ['note', 'spreadsheet', 'presentation', 'research']
const sources = ['knowledge', 'shared', 'document', 'memory', 'sessions', 'messaging'] as const
export type AthenaSource = typeof sources[number]
export type AthenaNavigation = { operation: 'open' | 'create'; app: AthenaApp }

type Turn = {
  sessionId: string
  id: string
  text: string
  source?: string
  files: StoredAttachment[]
  messages: MessagingStore['searchMessages']
  isVisible(): boolean
  signal: AbortSignal
}

export class AthenaService {
  private readonly active = new Map<string, Turn>()

  constructor(private readonly options: {
    root: string
    runtime(): string | undefined
    token: string
    retrieve(source: Exclude<AthenaSource, 'messaging'>, query: string, offset: number, sessionId: string, signal: AbortSignal): Promise<unknown>
    navigate(command: AthenaNavigation, signal: AbortSignal): Promise<unknown>
  }) {}

  async action(value: unknown, requestSignal: AbortSignal) {
    const { turnId, operation, source, query, title, offset = 0, app } = (value ?? {}) as Record<string, unknown>
    const turn = typeof turnId === 'string' && this.active.get(turnId)
    if (!turn) throw Error('Athena 会话已结束。')
    const signal = AbortSignal.any([requestSignal, turn.signal])
    signal.throwIfAborted()
    if (operation === 'open' || operation === 'create') {
      if (!turn.isVisible() || !ATHENA_APPS.some(item => item === app) ||
          operation === 'create' && !documentApps.some(item => item === app)) throw Error('此客户端操作当前不可用。')
      return this.options.navigate({ operation, app: app as AthenaApp }, signal)
    }
    if (operation !== 'search' || !sources.some(item => item === source) ||
        typeof query !== 'string' || (!query.trim() && !(source === 'messaging' && typeof title === 'string' && title.trim())) || query.length > 400 || query.includes('\0') ||
        typeof offset !== 'number' || !Number.isSafeInteger(offset) || offset < 0 || offset > 10_000 ||
        (title !== undefined && (typeof title !== 'string' || title.length > 180))) throw Error('Athena 检索参数无效。')
    if (source === 'messaging') {
      const items = turn.messages(query.trim(), typeof title === 'string' ? title.trim() : undefined, offset)
      return { items, nextOffset: items.length === 15 ? offset + items.length : null }
    }
    const result = await this.options.retrieve(source as Exclude<AthenaSource, 'messaging'>, query.trim(), offset, turn.sessionId, signal)
    signal.throwIfAborted()
    return result
  }

  async run(turn: Turn): Promise<{ text: string; files: StoredAttachment[] }> {
    const host = this.options.runtime()
    if (!host) throw Error('Athena 正在连接，请稍后重试。')
    const sessionId = turn.sessionId
    const cwd = join(this.options.root, sessionId)
    const transfer = await mkdtemp(join(tmpdir(), 'ework-athena-'))
    this.active.set(turn.id, turn)
    try {
      await mkdir(cwd, { recursive: true, mode: 0o700 })
      const input = await Promise.all(turn.files.map(async ({ attachment, bytes }, index) => {
        const file = 'input-' + index + extname(attachment.name).replace(/[^.a-z0-9]/giu, '').slice(0, 16)
        await writeFile(join(transfer, file), bytes, { flag: 'wx', mode: 0o600, signal: turn.signal })
        return { file, name: attachment.name, mime: attachment.mime }
      }))
      const response = await fetch(new URL('/sherlock/athena/turn', host), {
        method: 'POST', redirect: 'error', signal: turn.signal,
        headers: { authorization: 'Bearer ' + this.options.token, 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId, cwd, transfer, id: turn.id, text: turn.text, source: turn.source, input })
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw Error('Athena 暂时无法完成回复。')
      }
      const result = await response.json() as { text?: string; media?: { name: string; file: string }[] }
      const files: StoredAttachment[] = []
      for (const media of (result.media ?? []).slice(0, MESSAGING_ATTACHMENT_COUNT)) {
        if (!/^output-[0-3]$/u.test(media.file) || typeof media.name !== 'string') continue
        const path = join(transfer, media.file)
        const stat = await lstat(path)
        if (!stat.isFile() || stat.size > outputLimit) continue
        const bytes = await readFile(path, { signal: turn.signal })
        files.push(packageAttachment(media.name, bytes, outputLimit))
      }
      const text = typeof result.text === 'string' ? result.text : ''
      if (!text.trim() && !files.length) throw Error('Athena 没有返回可显示的内容。')
      return { text, files }
    } finally {
      this.active.delete(turn.id)
      await rm(transfer, { recursive: true, force: true }).catch(() => {})
    }
  }
}
