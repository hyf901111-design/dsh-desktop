import { MESSAGING_ATTACHMENT_LIMIT } from './messaging'

export const cloudKnowledgeFileLimit = MESSAGING_ATTACHMENT_LIMIT
export const cloudKnowledgeTextLimit = 240_000
export const cloudKnowledgePageSize = 50
export const cloudKnowledgeQueryLimit = 160

export const cloudKnowledgeDisplayName = (assistantName?: string) => assistantName ? `${assistantName}的知识库` : '云端知识库'

export function validCloudKnowledgeName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 180 &&
    !/[\/\\\p{Cc}]/u.test(value) && !['.', '..'].includes(value.trim())
}

export type CloudKnowledgeDocument = {
  id: string; name: string; size: number; updatedAt: number; indexed: boolean
  folder: string
}
export type CloudKnowledgePage = { items: CloudKnowledgeDocument[]; nextOffset: number | null }
export type CloudKnowledgePreview = { document: CloudKnowledgeDocument; text: string; truncated: boolean }
export type CloudKnowledgeUpload = { added: number; failed: Array<{ name: string; message: string }> }

export type CloudKnowledgeCommand =
  | { action: 'list'; query: string; offset: number }
  | { action: 'upload' }
  | { action: 'preview' | 'download' | 'remove'; id: string }
  | { action: 'edit'; id: string; name: string; folder: string }

export type CloudKnowledgeClient = {
  (command: Extract<CloudKnowledgeCommand, { action: 'list' }>): Promise<CloudKnowledgePage>
  (command: Extract<CloudKnowledgeCommand, { action: 'upload' }>): Promise<CloudKnowledgeUpload>
  (command: { action: 'preview'; id: string }): Promise<CloudKnowledgePreview>
  (command: { action: 'download' | 'remove'; id: string } | Extract<CloudKnowledgeCommand, { action: 'edit' }>): Promise<void>
}
