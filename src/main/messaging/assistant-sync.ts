import { createHash, randomUUID } from 'node:crypto'
import { DEFAULT_ATHENA_PROFILE, athenaKnowledgeFields, normalizeAthenaProfile, portableAthenaProfile, type PortableAthenaProfile } from '../../shared/athena-profile'
import { readAssistantMemorySyncValue, type AssistantMemorySyncValue } from '../../shared/assistant-memory-sync'
import { MESSAGING_ATHENA } from '../../shared/messaging'
import { assistantGuideIds, restoreGuideSelections, skillsForCatalog } from '../../shared/assistant-guides'
import type { AssistantMemories } from '../memory/assistant-memories'
import { MessagingCloudError, type MessagingCloud } from './cloud'
import type { MessagingStore } from './store'

export type AssistantSyncKind = 'profile' | 'memory'
export type AssistantSyncMetadata = { assistantId: string; kind: AssistantSyncKind; revision: number; deleted: boolean }
export type AssistantSyncRemote = { revision: number; value: unknown }
export type AssistantSyncCheckpoint = { revision: number; hashes: Record<string, string>; catalogHash?: string }
export type AssistantMemoryUpload = { id: string; revision: number; digest: string; nextPart: number }

type Options = {
  owner: string
  store: MessagingStore
  memories?: AssistantMemories
  memoryPages?: true
  nativeSkills?: string[]
  appearance?: true
  outfitCount?: number
  voice?: true
  cloud: MessagingCloud
  signal: AbortSignal
  current(): void
  memoryAvailable(id: string): boolean
  deleteAssistant(id: string): void
  changed(): void
}

const emptyMemory: AssistantMemorySyncValue = { enabled: true, records: [] }
const profileFields = ['character', 'appearance', 'voice', 'name', 'persona', 'model', 'skillIds', 'instructionSkills', 'groupMentionEnabled', 'groupSharedMemory', ...athenaKnowledgeFields] as const

function hash(value: unknown) {
  const json = JSON.stringify(value, (_key, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item)
  return createHash('sha256').update(json ?? '').digest('hex')
}

function profileHashes(profile: PortableAthenaProfile | null) {
  // No new hash for a missing preset. Old clients, children and profiles
  // with no voice choice should not trigger an upload on upgrade.
  return profile ? Object.fromEntries(profileFields.filter(key => key !== 'voice' || profile.voice !== undefined)
    .map(key => [key, hash(profile[key])])) : {}
}

function memoryHashes(value: AssistantMemorySyncValue) {
  return { enabled: hash(value.enabled), ...Object.fromEntries(value.records.map(record => [record.id, hash(record)])) }
}

function mergeProfile(id: string, local: PortableAthenaProfile | undefined, remote: PortableAthenaProfile, base?: Record<string, string>) {
  if (!local) return remote
  const hashes = base ?? (id === MESSAGING_ATHENA ? profileHashes(DEFAULT_ATHENA_PROFILE) : undefined)
  const remoteKnowledge = athenaKnowledgeFields.some(key => hashes
    ? hash(remote[key]) !== (hashes[key] ?? hash(undefined)) : remote[key] !== undefined)
  // Preserve independent field edits. A same-field conflict uses the current cloud value.
  const merged = Object.fromEntries(profileFields.map(key => {
    // Consent belongs to the selected source. Keep them together when resolving conflicts.
    const value = athenaKnowledgeFields.some(field => field === key) ? (remoteKnowledge ? remote[key] : local[key]) : hashes
      ? hash(remote[key]) === (hashes[key] ?? hash(undefined)) ? local[key] : remote[key]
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

async function readMemory(options: Options, id: string) {
  const { cloud, signal } = options
  if (!options.memoryPages) return cloud.assistantSyncRead('memory', id, signal)
  const first = await cloud.assistantMemoryPage(id, 0, undefined, signal)
  options.current()
  const { revision, value } = first
  let more = first.more
  for (let part = 1; more; part++) {
    const page = await cloud.assistantMemoryPage(id, part, revision, signal)
    options.current()
    if (page.value.enabled !== value.enabled) throw Error('智能体云端记忆分页状态不一致。')
    value.records.push(...page.value.records)
    more = page.more
  }
  return { revision, value }
}

function* memoryParts({ enabled, records }: AssistantMemorySyncValue) {
  // Bound the individual request, reserving room for the upload envelope.
  const bytesPerPage = 240 * 1024
  let page: AssistantMemorySyncValue['records'] = []
  let bytes = 0
  for (const record of records) {
    const size = Buffer.byteLength(JSON.stringify(record)) + 1
    if (bytes + size > bytesPerPage && page.length) {
      yield { enabled, records: page }
      page = []
      bytes = 0
    }
    bytes += size
    page.push(record)
  }
  yield { enabled, records: page }
}

async function writeMemory(options: Options, id: string, revision: number, value: AssistantMemorySyncValue) {
  const { cloud, signal, store } = options
  if (!options.memoryPages) return cloud.assistantSyncWrite('memory', id, revision, value, signal)
  const digest = hash(value)
  const previous = store.assistantMemoryUpload(id)
  const upload: AssistantMemoryUpload = previous?.revision === revision && previous.digest === digest ? previous :
    { id: randomUUID(), revision, digest, nextPart: 0 }
  store.recordAssistantMemoryUpload(id, upload)
  let part = 0
  try {
    for (const page of memoryParts(value)) {
      options.current()
      if (!options.memoryAvailable(id)) throw Error('智能体已删除。')
      if (part >= upload.nextPart) {
        await cloud.stageAssistantMemory(id, upload.id, part, revision, page, signal)
        options.current()
        if (!options.memoryAvailable(id)) throw Error('智能体已删除。')
        upload.nextPart = part + 1
        store.recordAssistantMemoryUpload(id, upload)
      }
      part++
    }
    return await cloud.commitAssistantMemory(id, upload.id, part, revision, signal)
  } catch (error) {
    options.current()
    if (error instanceof MessagingCloudError && error.code === 'ASSISTANT_SYNC_UPLOAD_INCOMPLETE')
      store.clearAssistantMemoryUpload(id)
    throw error
  }
}

async function syncProfile(options: Options, id: string, item: AssistantSyncMetadata | undefined) {
  const { store, cloud, signal, nativeSkills } = options
  const syncAppearance = options.appearance && id === MESSAGING_ATHENA
  const syncVoice = options.voice && id === MESSAGING_ATHENA
  const catalogHash = hash(syncAppearance || syncVoice
    ? { ...(syncAppearance && { appearance: true }), ...(syncVoice && { voice: true }), nativeSkills, guides: assistantGuideIds }
    : nativeSkills && { nativeSkills, guides: assistantGuideIds })
  // A directory with a skill catalog always supports instruction snapshots.
  // Keep one selection per skill locally, independent of the server version.
  const supported = nativeSkills && [...new Set([...nativeSkills, ...assistantGuideIds])]
  const portable = (profile: PortableAthenaProfile | undefined | null): PortableAthenaProfile | undefined | null => {
    if (!profile) return profile
    // Older messaging services reject unknown profile fields. Keep the
    // appearance on this device until the directory advertises support.
    if (!syncAppearance && profile.appearance) {
      profile = { ...profile }
      delete profile.appearance
    }
    if (!syncVoice && profile.voice) {
      profile = { ...profile }
      delete profile.voice
    }
    if (supported) return portableAthenaProfile({ ...profile, skillIds: profile.skillIds?.filter(id => supported.includes(id)) })
    const { skillIds, instructionSkills, ...legacy } = profile
    return legacy
  }
  const local = portable(store.assistantSyncProfile(id, supported ?? []))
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
  let desired = local
  let currentHashes = checkpoint?.hashes
  // After an upgrade or a capability change, re-read before writing an empty skill list.
  if (item && (revision !== checkpoint?.revision || checkpoint.catalogHash !== catalogHash)) {
    const incoming = await cloud.assistantSyncRead('profile', id, signal)
    options.current()
    revision = incoming.revision
    if (incoming.value === null && id !== MESSAGING_ATHENA) {
      options.deleteAssistant(id)
      store.recordAssistantSync('profile', id, { revision, hashes: {} })
      return true
    }
    const received = normalizeAthenaProfile(incoming.value)
    const restored = nativeSkills && restoreGuideSelections(received, nativeSkills)
    const remote = portable(restored?.profile ?? received)!
    if (hash(portable(store.assistantSyncProfile(id, supported ?? []))) !== hash(local)) return false
    desired = mergeProfile(id, local, remote, checkpoint?.hashes)
    // Names from older clients are not profile edits for the primary.
    // Keep the actual remote hashes below so the same sync repairs them.
    const primary = id === MESSAGING_ATHENA && store.verifiedPrimaryName()
    if (primary) desired = { ...desired, name: primary }
    // Rewrite an older text representation once when the native entry arrives.
    currentHashes = restored?.upgrade ? undefined : profileHashes(remote)
  }
  if (!desired) return true
  const desiredHashes = profileHashes(desired)
  // A client may update before its service. Preserve the server's last known
  // look and sync unrelated fields now. The next capable directory makes
  // this field dirty again even if no other setting changed.
  const localOutfit = desired.appearance && desired.appearance.outfit >= (options.outfitCount ?? 6)
  if (localOutfit) desiredHashes.appearance = currentHashes?.appearance ?? hash(undefined)
  if (hash(local) !== hash(desired)) {
    store.restoreAthenaProfile(id, desired, supported)
    options.changed()
  }
  if (hash(currentHashes) !== hash(desiredHashes)) {
    // Absence means an older client. An explicit empty list revokes cloud skills.
    const value = nativeSkills ? { ...desired, ...skillsForCatalog(desired, nativeSkills) } : { ...desired }
    if (localOutfit) delete value.appearance
    revision = await cloud.assistantSyncWrite('profile', id, revision, value, signal)
    options.current()
  }
  if (checkpoint?.revision !== revision || checkpoint.catalogHash !== catalogHash || hash(checkpoint.hashes) !== hash(desiredHashes))
    store.recordAssistantSync('profile', id, { revision, hashes: desiredHashes, catalogHash })
  return true
}

async function syncMemory(options: Options, id: string, item: AssistantSyncMetadata | undefined) {
  const { store, memories, owner } = options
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
    const incoming = await readMemory(options, id)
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
    revision = await writeMemory(options, id, revision, desired)
    options.current()
  }
  if (available()) {
    if (checkpoint?.revision !== revision || hash(checkpoint.hashes) !== hash(hashes))
      store.recordAssistantSync('memory', id, { revision, hashes })
    store.clearAssistantMemoryUpload(id)
  }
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
