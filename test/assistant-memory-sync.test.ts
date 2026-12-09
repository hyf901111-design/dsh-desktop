import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { AssistantMemories } from '../src/main/memory/assistant-memories'
import { MemoryService } from '../src/main/memory/service'
import { parseAssistantSyncMemory, type AssistantMemorySyncRecord } from '../src/shared/assistant-memory-sync'

const key = randomBytes(32)
const encryption = {
  isEncryptionAvailable: () => true,
  encryptString(value: string) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv)
    return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()])
  },
  decryptString(value: Buffer) {
    const cipher = createDecipheriv('aes-256-gcm', key, value.subarray(0, 12))
    cipher.setAuthTag(value.subarray(-16))
    return Buffer.concat([cipher.update(value.subarray(12, -16)), cipher.final()]).toString('utf8')
  }
}
const roots: string[] = [], registries: AssistantMemories[] = []
const owner = 'account-owner', assistant = 'athena:personal', session = 'athena-' + 'b'.repeat(64)
const available = () => true
const preference = (content: string) => ({ title: '答复规范', content, kind: 'preference' as const, scope: 'global' as const })

async function newDevice() {
  const root = await mkdtemp(join(tmpdir(), 'ework-assistant-memory-sync-'))
  roots.push(root)
  const registry = new AssistantMemories(root, encryption)
  registries.push(registry)
  registry.bind(owner, assistant, session, available)
  const memory = await registry.forSession(session)!
  return { root, registry, memory, read: () => registry.readForSync(owner, assistant, available) }
}

afterEach(async () => {
  await Promise.all(registries.splice(0).map(registry => registry.clear()))
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it('moves durable assistant memory and its switch between account devices with no device data in the snapshot', async () => {
  const source = await newDevice(), target = await newDevice()
  const remembered = '默认用中文回答使用案例'
  const sourceRows = await source.memory.request({ type: 'save', input: {
    ...preference(remembered),
    source: { kind: 'conversation', sessionId: session, seq: 123, title: '本机来源', excerpt: '不上传的会话片段', createdAt: Date.now() }
  } })
  const disabled = await source.memory.request({ type: 'save', input: preference('已停用的简洁风格') })
  const disabledId = disabled.rows.find(row => row.content === '已停用的简洁风格')!.id
  await source.memory.request({ type: 'action', action: 'disable', ids: [disabledId] })
  await source.memory.request({ type: 'settings', use: false })

  const { projects: [project] } = await target.memory.request({ type: 'project', name: '本机项目', path: '/tmp/assistant-only-workspace' })
  const projectInput = { ...preference('目标设备独有的项目规则'), scope: 'project' as const, projectId: project!.id }
  await target.memory.request({ type: 'save', input: projectInput })

  const portable = await source.read()
  expect(portable.enabled).toBe(false)
  expect(portable.records.map(row => row.id)).toEqual([sourceRows.rows[0]!.id, disabledId].sort())
  expect(portable.records).toContainEqual(expect.objectContaining({ content: remembered, status: 'active' }))
  expect(portable.records).toContainEqual(expect.objectContaining({ id: disabledId, status: 'disabled' }))
  expect(JSON.stringify(portable)).not.toMatch(/不上传的会话片段|本机来源|scope|sources|sessionId|projectId|semanticKey|revision/u)
  expect(await target.registry.applyFromSync(owner, assistant, available, await target.read(), portable)).toBe(true)
  expect(await target.read()).toEqual(portable)
  const document = await target.registry.request(owner, assistant, available, { type: 'document-read' })
  expect(document).toMatchObject({ enabled: false, rows: expect.arrayContaining([expect.objectContaining({ content: remembered })]) })
  expect(document.content).toContain(projectInput.content)
  expect(await target.memory.recall({ sessionId: session, query: remembered })).toMatchObject({ enabled: false, candidates: [] })
  expect(await target.registry.readForSync('other-account', assistant, available)).toEqual({ enabled: true, records: [] })
  const sqlite = await readFile(join(target.root, 'memory.sqlite'))
  expect(sqlite.includes(remembered)).toBe(false)
  expect(sqlite.includes(projectInput.content)).toBe(false)
})

it('rejects stale apply, preserves provenance for matching records and removes deleted memories from recall', async () => {
  const device = await newDevice(), original = '默认中文答复'
  const { rows: [saved] } = await device.memory.request({ type: 'save', input: preference(original) })
  const base = await device.read()
  const anchor = await device.memory.recall({ sessionId: session, query: original })
  await device.memory.request({ type: 'save', input: preference('本机同时新增一条约定') })
  await expect(device.registry.applyFromSync(owner, assistant, available, base, { enabled: false, records: [] })).resolves.toBe(false)
  const current = await device.read()
  expect(current.records).toHaveLength(2)
  const statusChanged = { ...current, records: current.records.map(row => row.id === saved!.id ? { ...row, pinned: true } : row) }
  await expect(device.registry.applyFromSync(owner, assistant, available, current, statusChanged)).resolves.toBe(true)
  expect((await device.memory.request({ type: 'source', id: saved!.id })).source).toMatchObject({ title: '手动保存', excerpt: original })
  const remoteDeletion = { enabled: true, records: statusChanged.records.filter(row => row.id !== saved!.id) }
  await expect(device.registry.applyFromSync(owner, assistant, available, statusChanged, remoteDeletion)).resolves.toBe(true)
  expect((await device.memory.request({ type: 'document-read' })).document!.content).not.toContain(original)
  expect((await device.memory.recall({ sessionId: session, query: original })).candidates).not.toContainEqual(expect.objectContaining({ id: saved!.id }))
  expect(await device.memory.validate({ sessionId: session, ownerEpoch: anchor.ownerEpoch, revision: anchor.revision, scopeEpoch: anchor.scopeEpoch })).toEqual({ valid: false })
})

it('validates the shared snapshot and confines sync to the assistant memory namespace', async () => {
  const device = await newDevice()
  await device.memory.request({ type: 'save', input: preference('默认中文答复') })
  const { records: [record] } = await device.read()
  expect(parseAssistantSyncMemory({ enabled: true, records: [record, record] })).toBeUndefined()
  expect(parseAssistantSyncMemory({ enabled: true, records: [{ ...record, localPath: '/tmp/local-only' }] })).toBeUndefined()
  expect(parseAssistantSyncMemory({ enabled: true, records: [{ ...record, status: 'candidate' }] })).toBeUndefined()
  const shared = await MemoryService.open({ root: device.root, encryption, owner: () => owner, isShared: () => false, workspaceRoot: async () => null })
  try {
    await expect(shared.readAssistantMemoryForSync()).rejects.toThrow()
    await expect(shared.applyAssistantMemoryFromSync({ enabled: true, records: [] }, { enabled: true, records: [record!] })).rejects.toThrow()
    expect((await shared.request({ type: 'snapshot' })).rows).toEqual([])
  } finally { await shared.close() }
})

it('restores, recalls and edits synced assistant memory above the generic document limits', async () => {
  const device = await newDevice()
  const largeBody = '用于跨设备长记忆同步的词句。'.repeat(45).slice(0, 600)
  const timestamps = { createdAt: 1, updatedAt: 1, lastConfirmedAt: 1 }
  const records = Array.from({ length: 9_600 }, (_, i): AssistantMemorySyncRecord => ({
    id: '00000000-0000-4000-8000-' + String(i).padStart(12, '0'), title: '长期条目 ' + i, content: largeBody,
    kind: 'background', status: 'active', manualLocked: true, pinned: false, ...timestamps
  }))
  records.push({ ...records[0]!, id: '00000000-0000-4000-8000-999999999999', title: '渡轮会合约定',
    content: '渡轮会合点在三号泊位。', kind: 'decision', pinned: true })
  const next = { enabled: true, records }
  expect(parseAssistantSyncMemory(next)?.records).toHaveLength(9_601)
  expect(await device.registry.applyFromSync(owner, assistant, available, await device.read(), next)).toBe(true)
  const recall = await device.memory.recall({ sessionId: session, query: '渡轮会合约定' })
  expect(recall.candidates).toContainEqual(expect.objectContaining({ content: '渡轮会合点在三号泊位。' }))
  const document = await device.registry.request(owner, assistant, available, { type: 'document-read' })
  expect(Buffer.byteLength(document.content, 'utf8')).toBeGreaterThan(16 * 1024 * 1024)
  const edited = await device.registry.request(owner, assistant, available, {
    type: 'document-save', expectedHash: document.hash, content: document.content.replace('三号泊位', '五号泊位')
  })
  expect(edited.rows).toHaveLength(9_601)
  expect((await device.read()).records.at(-1)).toMatchObject({ content: '渡轮会合点在五号泊位。' })
}, 30_000)
