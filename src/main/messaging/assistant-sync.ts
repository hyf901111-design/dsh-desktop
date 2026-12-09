import { createHash } from 'node:crypto'
import { DEFAULT_ATHENA_PROFILE, normalizeAthenaProfile, portableAthenaProfile, type PortableAthenaProfile } from '../../shared/athena-profile'
import { readAssistantMemorySyncValue, type AssistantMemorySyncValue } from '../../shared/assistant-memory-sync'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import type { AssistantMemories } from '../memory/assistant-memories'
import type { MessagingCloud } from './cloud'
import type { MessagingStore } from './store'

export type AssistantSyncKind = 'profile' | 'memory'
export type AssistantSyncMetadata = { assistantId: string; kind: AssistantSyncKind; revision: number; deleted: boolean }
export type AssistantSyncRemote = { revision: number; value: unknown }
export type AssistantSyncCheckpoint = { revision: number; hashes: Record<string, string> }

type Options = {
  owner: string
  store: MessagingStore
  memories?: AssistantMemories
  cloud: MessagingCloud
  signal: AbortSignal
  current(): void
  memoryAvailable(id: string): boolean
  deleteAssistant(id: string): void
  changed(): void
}

const emptyMemory: AssistantMemorySyncValue = { enabled: true, records: [] }
const profileFields = ['character', 'name', 'persona', 'model', 'knowledgeFolderId'] as const

function hash(value: unknown) {
  const json = JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)
  return createHash('sha256').update(json ?? '').digest('hex')
}

function profileHashes(profile: PortableAthenaProfile | null) {
  return profile ? Object.fromEntries(profileFields.map(key => [key, hash(profile[key])])) : {}
}

function memoryHashes(value: AssistantMemorySyncValue) {
  return { enabled: hash(value.enabled), ...Object.fromEntries(value.records.map(record => [record.id, hash(record)])) }
}

function mergeProfile(id: string, local: PortableAthenaProfile | undefined, remote: PortableAthenaProfile, base?: Record<string, string>) {
  if (!local) return remote
  const hashes = base ?? (id === MESSAGING_ATHENA ? profileHashes(DEFAULT_ATHENA_PROFILE) : undefined)
  // Preserve independent field edits. A same-field conflict uses the current cloud value.
  const merged = Object.fromEntries(profileFields.map(key => {
    const value = hashes
      ? hash(remote[key]) === hashes[key] ? local[key] : remote[key]
      : remote[key] ?? local[key]
    return [key, value]
  }))
  return portableAthenaProfile(normalizeAthenaProfile(merged))
}

function mergeMemory(local: AssistantMemorySyncValue, remote: AssistantMemorySyncValue, base?: Record<string, string>): AssistantMemorySyncValue {
  const localRecords = new Map(local.records.map(record => [record.id, record]))
  const remoteRecords = new Map(remote.records.map(record => [record.id, record]))
  const records = [...new Set([...localRecords.keys(), ...remoteRecords.keys()])].sort().flatMap(id => {
    const left = localRecords.get(id), right = remoteRecords.get(id), previous = base?.[id]
    // Once the two devices have seen a record, either device can delete it.
    if (previous && (!left || !right)) return []
    const record = right && hash(right) !== previous ? right : left ?? right
    return record ? [record] : []
  })
  const enabled = base ? hash(remote.enabled) === base.enabled ? local.enabled : remote.enabled : local.enabled && remote.enabled
  return { enabled, records }
}

async function syncProfile(options: Options, id: string, item: AssistantSyncMetadata | undefined) {
  const { store, cloud, signal } = options
  const local = store.assistantSyncProfile(id)
  const checkpoint = store.assistantSyncCheckpoint('profile', id)
  let revision = item?.revision ?? 0
  if (!item && checkpoint) throw Error('智能体云端同步暂不可用。')
  if (item?.deleted) {
    if (local !== null) options.deleteAssistant(id)
    if (checkpoint?.revision !== revision) store.recordAssistantSync('profile', id, { revision, hashes: {} })
    return true
  }
  if (local === null) {
    revision = await cloud.assistantSyncWrite('profile', id, revision, null, signal)
    options.current()
    store.recordAssistantSync('profile', id, { revision, hashes: {} })
    return true
  }
  if (!item && (local === undefined || id === MESSAGING_ATHENA && hash(local) === hash(DEFAULT_ATHENA_PROFILE))) return true
  let desired = local
  let currentHashes = checkpoint?.hashes
  if (item && revision !== checkpoint?.revision) {
    const incoming = await cloud.assistantSyncRead('profile', id, signal)
    options.current()
    revision = incoming.revision
    if (incoming.value === null && id !== MESSAGING_ATHENA) {
      options.deleteAssistant(id)
      store.recordAssistantSync('profile', id, { revision, hashes: {} })
      return true
    }
    const remote = portableAthenaProfile(normalizeAthenaProfile(incoming.value))
    if (hash(store.assistantSyncProfile(id)) !== hash(local)) return false
    desired = mergeProfile(id, local, remote, checkpoint?.hashes)
    currentHashes = profileHashes(remote)
  }
  if (!desired) return true
  const desiredHashes = profileHashes(desired)
  if (hash(local) !== hash(desired)) {
    store.restoreAthenaProfile(id, desired)
    options.changed()
  }
  if (hash(currentHashes) !== hash(desiredHashes)) {
    revision = await cloud.assistantSyncWrite('profile', id, revision, desired, signal)
    options.current()
  }
  if (checkpoint?.revision !== revision || hash(checkpoint.hashes) !== hash(desiredHashes))
    store.recordAssistantSync('profile', id, { revision, hashes: desiredHashes })
  return true
}

async function syncMemory(options: Options, id: string, item: AssistantSyncMetadata | undefined) {
  const { store, memories, cloud, signal, owner } = options
  if (!memories || !options.memoryAvailable(id)) return true
  const available = () => options.memoryAvailable(id)
  const local = await memories.readForSync(owner, id, available)
  options.current()
  if (!available()) return false
  const checkpoint = store.assistantSyncCheckpoint('memory', id)
  if (!item && checkpoint) throw Error('智能体云端记忆暂不可用。')
  if (!item && hash(local) === hash(emptyMemory)) return true
  let revision = item?.revision ?? 0
  let desired = local
  let currentHashes = checkpoint?.hashes
  if (item && revision !== checkpoint?.revision) {
    const incoming = await cloud.assistantSyncRead('memory', id, signal)
    options.current()
    revision = incoming.revision
    const remote = readAssistantMemorySyncValue(incoming.value)
    desired = mergeMemory(local, remote, checkpoint?.hashes)
    currentHashes = memoryHashes(remote)
    if (hash(local) !== hash(desired)) {
      if (!available() || !await memories.applyFromSync(owner, id, available, local, desired)) return false
      options.current()
      options.changed()
    }
  }
  const hashes = memoryHashes(desired)
  if (hash(currentHashes) !== hash(hashes)) {
    if (!available()) return false
    revision = await cloud.assistantSyncWrite('memory', id, revision, desired, signal)
    options.current()
  }
  if (available() && (checkpoint?.revision !== revision || hash(checkpoint.hashes) !== hash(hashes)))
    store.recordAssistantSync('memory', id, { revision, hashes })
  return true
}

export async function syncAccountAssistants(options: Options) {
  const items = await options.cloud.assistantSyncList(options.signal)
  options.current()
  const profiles = new Map(items.filter(item => item.kind === 'profile').map(item => [item.assistantId, item]))
  const memories = new Map(items.filter(item => item.kind === 'memory').map(item => [item.assistantId, item]))
  const ids = new Set([...options.store.assistantSyncIds(), ...profiles.keys()])
  let settled = true
  let failure: unknown
  for (const id of ids) {
    options.current()
    try {
      const profileSettled = await syncProfile(options, id, profiles.get(id))
      settled = profileSettled && await syncMemory(options, id, memories.get(id)) && settled
    } catch (error) {
      if (options.signal.aborted) throw error
      failure ??= error
    }
  }
  if (failure) throw failure
  return settled
}
