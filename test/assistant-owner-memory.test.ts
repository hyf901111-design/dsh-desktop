import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { AssistantMemories } from '../src/main/memory/assistant-memories'
import { MemoryService } from '../src/main/memory/service'
import { MemoryStore } from '../src/main/memory/store'
import { MESSAGING_ATHENA as primary } from '../src/shared/messaging'

const encryption = {
  isEncryptionAvailable: () => true,
  encryptString: (value: string) => Buffer.from(value),
  decryptString: (value: Buffer) => value.toString(),
}
const owner = 'owner'
const child = 'athena:11111111-1111-4111-8111-111111111111'
const available = () => true
const fact = '我喜欢在每周汇报里先写结论。'
const session = 'athena-' + 'd'.repeat(64)
let root: string
let memories: AssistantMemories
const read = (account = owner, assistant: string = primary) =>
  memories.request(account, assistant, available, { type: 'document-read' })
const save = (id: string, text = fact) => memories.saveExplicit(owner, primary, available, id, text)

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'assistant-owner-memory-'))
  memories = new AssistantMemories(root, encryption)
})
afterEach(async () => {
  await memories.clear()
  await rm(root, { recursive: true, force: true })
})

it('persists an explicit fact in the primary assistant document, recall and sync after restart', async () => {
  expect(await save('msg-1')).toBe('saved')
  await memories.clear()
  memories = new AssistantMemories(root, encryption)
  const document = await read()
  expect(document.content).toContain(fact)
  expect(document.rows).toMatchObject([{ content: fact, kind: 'preference' }])
  const exported = await memories.readForSync(owner, primary, available)
  expect(exported.records).toMatchObject([{ id: document.rows[0]!.id, status: 'active', manualLocked: true, content: fact }])
  expect(JSON.stringify(exported)).not.toContain('msg-1')
  memories.bind(owner, primary, session, available)
  const service = await memories.forSession(session)
  expect((await service!.request({ type: 'source', id: document.rows[0]!.id })).source)
    .toMatchObject({ kind: 'conversation', messageId: 'msg-1', excerpt: fact })
  expect((await service!.recall({ sessionId: session, query: '每周汇报' })).candidates).toMatchObject([{ content: fact }])
  expect((await read('another')).rows).toEqual([])
  expect((await read(owner, child)).rows).toEqual([])
  await expect(memories.saveExplicit(owner, child, available, 'msg-2', fact)).rejects.toThrow()
  expect(await save('msg-1')).toBe('unchanged')
})

it('preserves concurrent saves, retries and subsequent edits without duplicate memories', async () => {
  const other = '我的猫叫团子。'
  const results = await Promise.all([save('first'), save('first'), save('second', other), save('third')])
  expect(results.sort()).toEqual(['saved', 'saved', 'unchanged', 'unchanged'])
  const document = await read()
  expect(document.rows.map(row => row.content).sort()).toEqual([fact, other].sort())
  const revised = '我喜欢在每周汇报里先写进度。'
  await memories.request(owner, primary, available, {
    type: 'document-save', expectedHash: document.hash, content: document.content.replace(fact, revised),
  })
  await expect(save('first')).rejects.toThrow('已更改')
  expect((await read()).rows.map(row => row.content).sort()).toEqual([revised, other].sort())
})

it('uses the same sync record for independent deliveries of one message on two devices', async () => {
  const other = new AssistantMemories(join(root, 'second-device'), encryption)
  try {
    await save('replayed')
    const original = await memories.readForSync(owner, primary, available)
    await other.saveExplicit(owner, primary, available, 'replayed', fact)
    const replica = await other.readForSync(owner, primary, available)
    expect(replica.records[0]!.id).toBe(original.records[0]!.id)
    expect(await other.applyFromSync(owner, primary, available, replica, original)).toBe(true)
    expect(await other.saveExplicit(owner, primary, available, 'replayed', fact)).toBe('unchanged')
    expect(await other.readForSync(owner, primary, available)).toEqual(original)
  } finally { await other.clear() }
})

it('honours disabled memories and a settings change queued before the write', async () => {
  await save('first')
  const initial = await memories.readForSync(owner, primary, available)
  await memories.applyFromSync(owner, primary, available, initial, {
    enabled: true, records: initial.records.map(row => ({ ...row, status: 'disabled' })),
  })
  expect(await save('first')).toBe('disabled')
  expect(await save('again')).toBe('disabled')
  const [, result] = await Promise.all([
    memories.request(owner, primary, available, { type: 'settings', use: false }),
    save('another', '我喜欢喝茶。'),
  ])
  expect(result).toBe('disabled')
  expect(await save('last', '我喜欢喝咖啡。')).toBe('disabled')
  expect(await read()).toMatchObject({ enabled: false, rows: [] })
  expect((await memories.readForSync(owner, primary, available)).records).toEqual([{ ...initial.records[0], status: 'disabled' }])
})

it('checks each message before writing and keeps revocation separate from account availability', async () => {
  await read()
  let current = true
  const pending = memories.saveExplicit(owner, primary, available, 'recalled', fact, () => current)
  // Let the registry enqueue a turn, then recall it before the queued write.
  await Promise.resolve()
  current = false
  await expect(pending).rejects.toThrow('已不可用')
  await expect(memories.saveExplicit(owner, primary, () => false, 'old-session', fact)).rejects.toThrow('已不可用')
  expect((await read()).rows).toEqual([])
  expect(await save('fresh')).toBe('saved')
})

it('keeps unrelated capture jobs, bindings and in-flight memory extraction intact', async () => {
  memories.bind(owner, primary, session, available)
  const service = (await memories.forSession(session))!
  const evidence = '以后每周一上午十点开周会。'
  const anchor = await service.recall({ sessionId: session, query: evidence })
  const capture = await service.capture({
    sessionId: session, turnId: 'pending', anchor,
    events: [{ seq: 1, role: 'user', text: evidence }],
  })
  expect(capture.enabled).toBe(true)
  expect(await save('explicit')).toBe('saved')
  expect((await memories.pending(session)).items).toHaveLength(1)
  expect(await memories.forSession(session)).toBe(service)
  await service.commitExtraction({ captureId: capture.captureId, candidates: [{
    title: '周会时间', content: evidence, evidence, sourceSeq: 1, explicit: true, kind: 'decision', scope: 'global',
  }] })
  expect((await read()).rows.map(row => row.content).sort()).toEqual([fact, evidence].sort())
})

it('does not change the auto-capture setting or allow writes to workspace memory', async () => {
  memories.bind(owner, primary, session, available)
  const service = (await memories.forSession(session))!
  const snapshot = await service.request({ type: 'document-read' })
  await memories.clear()
  const store = await MemoryStore.open(root, encryption)
  try {
    const state = store.read<{ settings: { auto: boolean } }>(snapshot.owner)!
    state.settings.auto = false
    store.write(snapshot.owner, state)
  } finally { store.close() }
  memories = new AssistantMemories(root, encryption)
  expect(await save('explicit')).toBe('saved')
  memories.bind(owner, primary, session, available)
  const reopened = (await memories.forSession(session))!
  expect((await reopened.request({ type: 'snapshot' })).settings).toMatchObject({ use: true, auto: false })
  const workspace = await MemoryService.open({
    root, encryption, owner: () => owner, isShared: () => false, workspaceRoot: async () => null,
  })
  try {
    await expect(workspace.saveExplicitAssistantMemory('explicit', fact, available)).rejects.toThrow('智能体')
    expect((await workspace.request({ type: 'snapshot' })).rows).toEqual([])
  } finally { await workspace.close() }
})

it('rejects secrets, quotes, unresolved references and invalid lengths without saving them', async () => {
  for (const bad of [' ', 'x'.repeat(601), '我的密码是123456', 'api_key: abcdef', '验证码：000033', 'Bearer token',
    '卡号 1234567890123456', '> 引用他人的消息', '用我的上次格式，跟之前一样']) {
    await expect(save('invalid', bad)).rejects.toThrow()
  }
  expect((await read()).rows).toEqual([])
  expect(await save('limit', '甲'.repeat(600))).toBe('saved')
})
