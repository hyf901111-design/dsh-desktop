import { createHash } from 'node:crypto'
import type { AssistantMemorySyncValue } from '../../shared/assistant-memory-sync'
import { MESSAGING_ATHENA, type AssistantMemoryCommand, type AssistantMemoryDocument } from '../../shared/messaging'
import type { MemoryRecall } from '../../shared/memory'
import { MemoryService } from './service'
import type { MemoryEncryption } from './store'

export function isAssistantRuntimeSession(value: unknown): value is string {
  return typeof value === 'string' && /^athena-(?:work-)?[a-f0-9]{64}$/u.test(value)
}

export const unboundAssistantRecall: MemoryRecall & { unbound: true } = {
  enabled: false, autoEnabled: false, ownerEpoch: 'unbound-assistant', revision: 0, scopeEpoch: 0,
  entries: [], candidates: [], block: '', selectionRequired: true, unbound: true
}

type Scope = {
  owner: string
  assistantId: string
  available(): boolean
  revoked: boolean
  service?: Promise<MemoryService>
}

/** Messaging binds only private turns and group turns explicitly addressed by the assistant’s owner. */
export class AssistantMemories {
  private readonly profiles = new Map<string, Scope>()
  private readonly sessions = new Map<string, Scope>()
  private readonly groupSessions = new Set<string>()
  private readonly captureOnlySessions = new Set<string>()
  private closing = Promise.resolve()

  constructor(private readonly root: string, private readonly encryption: MemoryEncryption) {}

  private profile(accountId: string, assistantId: string, available: () => boolean) {
    const owner = createHash('sha256').update(JSON.stringify([accountId, assistantId])).digest('hex')
    let scope = this.profiles.get(owner)
    if (!scope) {
      scope = { owner, assistantId, available, revoked: false }
      this.profiles.set(owner, scope)
    }
    return scope
  }

  private canUse(scope: Scope) {
    return !scope.revoked && scope.available()
  }

  private open(scope: Scope) {
    const owner = () => {
      if (!this.canUse(scope)) throw Error('当前智能体的记忆已不可用。')
      return scope.owner
    }
    owner()
    scope.service ??= this.closing.then(() => {
      owner()
      return MemoryService.open({
        root: this.root, encryption: this.encryption, owner, assistantScoped: true,
        isShared: sessionId => !this.canUse(scope) || this.sessions.get(sessionId) !== scope,
        workspaceRoot: async () => null
      })
    }).catch(error => {
      scope.service = undefined
      throw error
    })
    return scope.service
  }

  bind(accountId: string, assistantId: string, sessionId: string, available: () => boolean, group = false) {
    const scope = this.profile(accountId, assistantId, available)
    if (!isAssistantRuntimeSession(sessionId) || !this.canUse(scope)) return
    this.sessions.set(sessionId, scope)
    this.captureOnlySessions.delete(sessionId)
    if (group) this.groupSessions.add(sessionId)
  }

  bindWork(chatSessionId: string, workSessionId: string) {
    const scope = this.sessions.get(chatSessionId)
    if (!scope || !this.canUse(scope) || !this.groupSessions.has(chatSessionId) || !/^athena-work-[a-f0-9]{64}$/u.test(workSessionId)) return
    this.sessions.set(workSessionId, scope)
    this.groupSessions.add(workSessionId)
  }

  isGroupSession(sessionId: string) {
    return this.groupSessions.has(sessionId)
  }

  forSession(sessionId: string, capture = false) {
    const scope = this.sessions.get(sessionId)
    return scope && this.canUse(scope) && (capture || !this.captureOnlySessions.has(sessionId)) ? this.open(scope) : undefined
  }

  async pending(sessionId: string) {
    const scope = this.sessions.get(sessionId)
    if (!scope || !this.canUse(scope) || this.captureOnlySessions.has(sessionId)) return { items: [] }
    const result = await (await this.open(scope)).pending()
    if (!this.canUse(scope)) return { items: [] }
    // These older session IDs came from this assistant's own persisted capture jobs.
    const items = result.items.filter(({ turn }) => isAssistantRuntimeSession(turn.sessionId) &&
      (!this.sessions.has(turn.sessionId) || this.sessions.get(turn.sessionId) === scope))
    for (const { turn } of items) {
      if (this.sessions.has(turn.sessionId)) continue
      this.sessions.set(turn.sessionId, scope)
      this.captureOnlySessions.add(turn.sessionId)
    }
    return { items }
  }

  async request(accountId: string, assistantId: string, available: () => boolean, command: AssistantMemoryCommand): Promise<AssistantMemoryDocument> {
    if (!command || !['document-read', 'document-save', 'settings'].includes(command.type)) throw Error('未知智能体记忆操作。')
    const service = await this.open(this.profile(accountId, assistantId, available))
    if (command.type === 'settings') await service.request(command)
    const snapshot = await service.request(command.type === 'document-save' ? command : { type: 'document-read' })
    return {
      enabled: snapshot.settings.use, content: snapshot.document!.content!, hash: snapshot.document!.hash!,
      error: snapshot.document?.error,
      rows: snapshot.rows.filter(row => row.status === 'active' && (!row.expiresAt || row.expiresAt > Date.now()))
        .sort((a, b) => b.lastConfirmedAt - a.lastConfirmedAt)
        .map(({ id, title, content, kind, lastConfirmedAt }) => ({ id, title, content, kind, lastConfirmedAt }))
    }
  }

  async saveExplicit(accountId: string, assistantId: string, available: () => boolean, messageId: string, content: string,
    current: () => boolean = () => true): Promise<'saved' | 'unchanged' | 'disabled'> {
    if (assistantId !== MESSAGING_ATHENA || !accountId.trim()) throw Error('智能体或账号无效。')
    if (!available()) throw Error('当前账号已不可用。')
    const service = await this.open(this.profile(accountId, assistantId, available))
    // A message can be recalled independently of the account's lifetime.
    return service.saveExplicitAssistantMemory(messageId, content, () => available() && current())
  }

  async readForSync(accountId: string, assistantId: string, available: () => boolean): Promise<AssistantMemorySyncValue> {
    if (!available()) throw Error('当前智能体的记忆已不可用。')
    const service = await this.open(this.profile(accountId, assistantId, available))
    return service.readAssistantMemoryForSync()
  }

  async applyFromSync(accountId: string, assistantId: string, available: () => boolean, expected: AssistantMemorySyncValue, value: AssistantMemorySyncValue) {
    if (!available()) throw Error('当前智能体的记忆已不可用。')
    const service = await this.open(this.profile(accountId, assistantId, available))
    return service.applyAssistantMemoryFromSync(expected, value)
  }

  forget(assistantId: string) {
    for (const scope of this.profiles.values()) if (scope.assistantId === assistantId) this.revoke(scope)
  }

  clear() {
    for (const scope of this.profiles.values()) this.revoke(scope)
    return this.closing
  }

  private revoke(scope: Scope) {
    scope.revoked = true
    this.profiles.delete(scope.owner)
    for (const [id, value] of this.sessions) {
      if (value !== scope) continue
      this.sessions.delete(id)
      this.groupSessions.delete(id)
      this.captureOnlySessions.delete(id)
    }
    if (scope.service) {
      const service = scope.service
      this.closing = Promise.all([this.closing, service.then(value => value.close()).catch(() => {})]).then(() => {})
    }
  }
}
