import type { MemoryKind, MemoryStatus } from './memory'

export type AssistantMemorySyncRecord = {
  id: string
  title: string
  content: string
  kind: MemoryKind
  status: Exclude<MemoryStatus, 'candidate'>
  manualLocked: boolean
  pinned: boolean
  createdAt: number
  updatedAt: number
  lastConfirmedAt: number
  expiresAt?: number
}

export type AssistantMemorySyncValue = { enabled: boolean; records: AssistantMemorySyncRecord[] }

const kinds = new Set<unknown>(['preference', 'background', 'decision', 'progress'])
const statuses = new Set<unknown>(['active', 'disabled', 'superseded'])
const recordKeys = new Set<string>(['id', 'title', 'content', 'kind', 'status', 'manualLocked', 'pinned',
  'createdAt', 'updatedAt', 'lastConfirmedAt', 'expiresAt'])
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown, limit: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= limit
}

function timestamp(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
}

/** Used by both the authenticated service and the desktop memory store. */
export function parseAssistantSyncMemory(value: unknown): AssistantMemorySyncValue | undefined {
  if (!object(value) || Object.keys(value).some(key => key !== 'enabled' && key !== 'records') ||
      typeof value.enabled !== 'boolean' || !Array.isArray(value.records) || value.records.length > 1000) return

  const records: AssistantMemorySyncRecord[] = [], ids = new Set<string>()
  for (const row of value.records) {
    if (!object(row) || Object.keys(row).some(key => !recordKeys.has(key))) return
    const { id, title, content, kind, status, manualLocked, pinned, createdAt, updatedAt, lastConfirmedAt, expiresAt } = row
    if (typeof id !== 'string' || !uuid.test(id) || ids.has(id) || !text(title, 120) || !text(content, 600) ||
        !kinds.has(kind) || !statuses.has(status) || typeof manualLocked !== 'boolean' || typeof pinned !== 'boolean' ||
        !timestamp(createdAt) || !timestamp(updatedAt) || !timestamp(lastConfirmedAt) ||
        (expiresAt !== undefined && !timestamp(expiresAt))) return
    ids.add(id)
    records.push({ id, title, content, kind: kind as MemoryKind, status: status as AssistantMemorySyncRecord['status'],
      manualLocked, pinned, createdAt, updatedAt, lastConfirmedAt, ...(expiresAt !== undefined && { expiresAt }) })
  }
  return { enabled: value.enabled, records: records.sort((a, b) => a.id.localeCompare(b.id)) }
}

export function readAssistantMemorySyncValue(value: unknown): AssistantMemorySyncValue {
  const parsed = parseAssistantSyncMemory(value)
  if (!parsed) throw Error('智能体记忆同步数据无效或超出上限。')
  return parsed
}
