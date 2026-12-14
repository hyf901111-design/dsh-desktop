import { randomUUID } from 'node:crypto'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import type { KnowledgeDocument } from '../../shared/knowledge-library'
import { ResearchFilePreviewRegistry, type ResearchPreviewAuthorizationRecord } from '../state/research-file-preview'
import { attachmentName } from './attachments'
import type { StoredAttachment } from './store'

const maxOpenPreviews = 24
const previewLifetime = 15 * 60_000
const readonlyPreview = { editablePresentation: false } as const

export type MessagingAttachmentLease = {
  file: StoredAttachment
  available(): boolean
}

type NativeAttachmentPreview = { document: KnowledgeDocument } & (
  | { kind: 'binary' }
  | { kind: 'text'; text: string; contentType?: 'text/html' }
  | { kind: 'media'; url: string; contentType: string; editablePresentation: false }
)

type Grant = {
  scope: string
  canonical: string
  directory: string
  source: NativeAttachmentPreview
  authorizationId: string | undefined
  available: () => boolean
  timer?: NodeJS.Timeout
}

export function messagingPreviewAttachmentId(value: unknown) {
  if (typeof value !== 'string') return undefined
  return /^messaging:([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/u.exec(value)?.[1]
}

export class MessagingNativePreview {
  private readonly grants = new Map<string, Grant>()
  private generation = 0
  private queue: Promise<unknown> = Promise.resolve()
  readonly registry = new ResearchFilePreviewRegistry({
    storage: { load: () => [], save: () => true },
    capabilityTtlMs: previewLifetime,
    authorizeManagedFile: async record => this.authorize(record)
  })

  constructor(private readonly lease: (id: string) => MessagingAttachmentLease | Promise<MessagingAttachmentLease>) {}

  private authorize(record: ResearchPreviewAuthorizationRecord) {
    const grant = this.grants.get(record.nodeId)
    return !!grant && grant.scope === record.sessionId && grant.canonical === record.path &&
      grant.authorizationId === record.authorizationId && grant.available()
  }

  status(id: string) {
    const grant = this.grants.get(id)
    return grant?.available() ? grant.source.document : null
  }

  reset() {
    this.generation++
    for (const id of this.grants.keys()) this.release(id)
  }

  private release(id: string) {
    const grant = this.grants.get(id)
    if (!grant) return
    this.grants.delete(id)
    clearTimeout(grant.timer)
    this.registry.revokeSession(grant.scope)
    void rm(grant.directory, { recursive: true, force: true }).catch(() => {})
  }

  open(id: string) {
    const generation = this.generation
    const result = this.queue.then(() => this.openCurrent(id, generation))
    this.queue = result.catch(() => {})
    return result
  }

  private async openCurrent(id: string, generation: number): Promise<NativeAttachmentPreview> {
    const stale = () => Error('账号或附件已变化，请从聊天重新打开文件。')
    if (generation !== this.generation) throw stale()
    const existing = this.grants.get(id)
    if (existing?.available()) return existing.source
    if (existing) this.release(id)
    const { file, available } = await this.lease(id)
    const current = () => this.generation === generation && available()
    if (!current()) throw stale()

    const name = attachmentName(file.attachment.name)
    const document: KnowledgeDocument = {
      id, name, size: file.attachment.size, updatedAt: Date.now(), source: 'upload', saved: false, starred: false
    }
    const directory = await mkdtemp(join(tmpdir(), 'ework-messaging-preview-'))
    const scope = 'messaging-preview:' + randomUUID()
    const suffix = extname(name).toLowerCase().replace(/[^.a-z0-9]/gu, '')
    try {
      if (!current()) throw stale()
      const path = join(directory, 'attachment' + suffix)
      await writeFile(path, file.bytes, { mode: 0o600, flag: 'wx' })
      const canonical = await realpath(path)
      if (!current()) throw stale()
      const descriptor = await this.registry.admitManaged({ sessionId: scope, nodeId: id, path: canonical })
      if (!current()) throw stale()

      let source: NativeAttachmentPreview = { document, kind: 'binary' }
      if (descriptor) {
        source = /^(text\/|application\/json)/u.test(descriptor.contentType)
          ? {
              document, kind: 'text', text: Buffer.from(file.bytes).toString('utf8').replace(/^\uFEFF/u, ''),
              ...((suffix === '.html' || suffix === '.htm') && { contentType: 'text/html' as const })
            }
          : { document, kind: 'media', url: descriptor.url, contentType: descriptor.contentType, ...readonlyPreview }
      }
      if (this.grants.size >= maxOpenPreviews) this.release(this.grants.keys().next().value!)
      const timer = setTimeout(() => this.release(id), previewLifetime)
      timer.unref()
      this.grants.set(id, { scope, canonical, directory, source, authorizationId: descriptor?.authorizationId, available: current, timer })
      return source
    } finally {
      if (!this.grants.has(id)) {
        this.registry.revokeSession(scope)
        await rm(directory, { recursive: true, force: true }).catch(() => {})
      }
    }
  }
}
