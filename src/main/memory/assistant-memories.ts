import { createHash } from 'node:crypto'
import type { AssistantMemoryCommand, AssistantMemoryDocument } from '../../shared/messaging'
import type { MemoryRecall } from '../../shared/memory'
import { MemoryService } from './service'
import type { MemoryEncryption } from './store'

export function isAssistantRuntimeSession(value: unknown): value is string {
  return typeof value === 'string' && /^athena-[a-f0-9]{64}$/u.test(value)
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

/** Only a locally sent, authenticated private turn binds a runtime session to an assistant. */
export class AssistantMemories {
  private readonly profiles = new Map<string, Scope>()
  private readonly sessions = new Map<string, Scope>()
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

  bind(accountId: string, assistantId: string, sessionId: string, available: () => boolean) {
    const scope = this.profile(accountId, assistantId, available)
    if (isAssistantRuntimeSession(sessionId) && this.canUse(scope)) this.sessions.set(sessionId, scope)
  }

  forSession(sessionId: string) {
    const scope = this.sessions.get(sessionId)
    return scope && this.canUse(scope) ? this.open(scope) : undefined
  }

  async pending(sessionId: string) {
    const scope = this.sessions.get(sessionId)
    if (!scope || !this.canUse(scope)) return { items: [] }
    const result = await (await this.open(scope)).pending()
    if (!this.canUse(scope)) return { items: [] }
    // These older session IDs came from this assistant's own persisted capture jobs.
    const items = result.items.filter(({ turn }) => isAssistantRuntimeSession(turn.sessionId) &&
      (!this.sessions.has(turn.sessionId) || this.sessions.get(turn.sessionId) === scope))
    for (const { turn } of items) this.sessions.set(turn.sessionId, scope)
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
        .map(({ id, title, content }) => ({ id, title, content }))
    }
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
    for (const [id, value] of this.sessions) if (value === scope) this.sessions.delete(id)
    if (scope.service) {
      const service = scope.service
      this.closing = Promise.all([this.closing, service.then(value => value.close()).catch(() => {})]).then(() => {})
    }
  }
}
