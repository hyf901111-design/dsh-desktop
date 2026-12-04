import { canvasHumanText } from '../../../packages/dsh-research-task-runtime/canvas-task-routing.js'
import { setTimeout as pause } from 'node:timers/promises'
import { historyCitation, historySessionId, type HistoryHit } from '../../shared/history-search'
import type { Rpc } from '../scheduled/task-runner'

type WorkspaceList = { items: Array<{ sessionIds?: string[] }>; archivedSessionIds: string[] }
type SessionList = { items: Array<{ sessionId: string; origin?: string; parentSessionId?: string }> }
type SearchResult = { items: Array<{ sessionId: string; seq?: number; snippet: string }>; hasMore: boolean }
type Message = {
  source?: { kind?: string }
  content?: Array<{ type: string; text?: string }> | string
}
type History = { events: Array<{ event: { seq: number; type: string; data?: Message & { message?: Message } } }> }

export class HistorySearch {
  private indexing?: { identity: string; controller: AbortController; ready: Promise<true> }

  constructor(private readonly options: {
    rpc: Rpc
    identity: () => string
    allowed: (sessionId: string) => boolean
  }) {}

  async search(query: unknown, input: { currentId?: string; projectOnly?: boolean; projectSessionId?: string; limit: number }, signal?: AbortSignal) {
    if (typeof query !== 'string' || !query.trim() || query.length > 400 || query.includes('\0')) throw Error('请输入有效的会话检索词。')
    const identity = this.options.identity()
    // A first search can populate the SQLite index from archived logs on disk.
    const timeout = AbortSignal.timeout(25_000)
    const operation = signal ? AbortSignal.any([timeout, signal]) : timeout
    const check = () => {
      operation.throwIfAborted()
      if (identity !== this.options.identity()) throw Error('当前账户或执行服务已变化。')
    }
    if (!await Promise.race([this.prepareIndex(identity), pause(900, false, { signal: operation, ref: false })])) {
      check()
      return { items: [], hasMore: false, indexing: true }
    }
    check()
    const [result, workspaces] = await Promise.all([
      this.options.rpc<SearchResult>('session.search', { query: query.trim() }, undefined, operation),
      this.options.rpc<WorkspaceList>('workspace.list', {}, undefined, operation)
    ])
    check()
    const archived = new Set(workspaces.archivedSessionIds)
    const project = input.projectOnly ? workspaces.items.find(item => item.sessionIds?.includes(input.projectSessionId ?? input.currentId ?? '')) : undefined
    if (input.projectOnly && !project) return { items: [], hasMore: false, projectAvailable: false }
    const projectIds = project ? new Set(project.sessionIds) : undefined
    const candidates = result.items.filter(hit => hit.sessionId !== input.currentId && historySessionId.test(hit.sessionId) &&
      Number.isSafeInteger(hit.seq) && hit.seq! >= 0 && !archived.has(hit.sessionId) &&
      (!projectIds || projectIds.has(hit.sessionId)) && this.options.allowed(hit.sessionId))
    const items: HistoryHit[] = []
    for (let start = 0; start < candidates.length && items.length < input.limit; start += 4) {
      const batch = candidates.slice(start, start + 4)
      const hits = await Promise.all(batch.map(async hit => {
        try {
          if (!await this.isRootSession(hit.sessionId, operation)) return
          check()
          return await this.message(hit.sessionId, hit.seq!, hit.snippet, operation, query)
        } catch { return undefined }
      }))
      check()
      for (const hit of hits) if (hit && this.options.allowed(hit.sessionId)) items.push(hit)
    }
    return { items: items.slice(0, input.limit), hasMore: result.hasMore || items.length > input.limit, projectAvailable: true }
  }

  async open(id: unknown, seq: unknown) {
    if (typeof id !== 'string' || !historySessionId.test(id) || typeof seq !== 'number' ||
        !Number.isSafeInteger(seq) || seq < 0 || !this.options.allowed(id)) throw Error('会话来源不可用。')
    const identity = this.options.identity()
    const [available, workspaces] = await Promise.all([
      this.isRootSession(id),
      this.options.rpc<WorkspaceList>('workspace.list', {})
    ])
    if (!available || workspaces.archivedSessionIds.includes(id)) throw Error('会话来源不可用。')
    const hit = await this.message(id, seq)
    if (!hit || identity !== this.options.identity() || !this.options.allowed(id)) throw Error('会话来源不可用。')
    return hit
  }

  private prepareIndex(identity: string) {
    if (this.indexing?.identity === identity) return this.indexing.ready
    this.indexing?.controller.abort()
    const controller = new AbortController()
    const operation = AbortSignal.any([controller.signal, AbortSignal.timeout(480_000)])
    // The user's field may close or change while a cold corpus is being built.
    // Keep that one local operation independent of the individual UI requests.
    const ready = this.options.rpc<SearchResult>('session.search', { query: 'ework-index-bootstrap' }, undefined, operation)
      .then(() => true as const)
      .catch(error => {
        if (this.indexing?.controller === controller) this.indexing = undefined
        throw error
      })
    this.indexing = { identity, controller, ready }
    return ready
  }

  private async isRootSession(id: string, signal?: AbortSignal) {
    const listing = await this.options.rpc<SessionList>('session.list', { identitySessionId: id }, undefined, signal)
    return listing.items.some(item => item.sessionId === id && !item.parentSessionId && item.origin !== 'subagent')
  }

  private async message(id: string, seq: number, snippet?: string, signal?: AbortSignal, query?: string): Promise<HistoryHit | undefined> {
    const result = await this.options.rpc<History>('session.history', { sessionId: id, beforeSeq: seq + 1, maxMessages: 1 }, undefined, signal)
    const event = result.events.find(item => item.event.seq === seq)?.event
    const message = event?.data?.message ?? event?.data
    const role = event?.type === 'assistant/message' ? 'assistant' :
      event?.type === 'user/message' && message?.source?.kind === 'user' ? 'user' : undefined
    const content = message?.content
    const raw = typeof content === 'string' ? content : (content ?? [])
      .filter(part => part.type === 'text' && typeof part.text === 'string').map(part => part.text).join('\n')
    const text = role === 'user' ? canvasHumanText(raw) : raw
    if (!role || !text?.trim()) return
    const needle = snippet?.replace(/^[…\s]+|[…\s]+$/gu, '') ?? ''
    const lower = text.toLowerCase()
    const queryMatch = query ? lower.indexOf(query.trim().toLowerCase()) : -1
    const match = queryMatch >= 0 ? queryMatch : needle ? lower.indexOf(needle.toLowerCase()) : -1
    const start = match >= 0 ? Math.max(0, match - 120) : 0
    const excerpt = text.slice(start, start + (snippet ? 1100 : 180)).trim()
    return { sessionId: id, seq, excerpt, role, citation: historyCitation(id, seq) }
  }
}
