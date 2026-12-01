import { mkdir, mkdtemp, readFile, rm, symlink, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { expect, it, vi } from 'vitest'
import { KnowledgeStore } from '../src/main/knowledge/store'
import { scanKnowledgeHistory } from '../src/main/knowledge/history-backfill'

vi.mock('node:fs/promises', { spy: true })

it.each([{ parentSession: 'parent' }, { origin: 'subagent' }])('remembers an excluded child revision per owner and rechecks a changed log (%o)', async child => {
  const root = await mkdtemp(join(tmpdir(), 'ework-history-child-'))
  try {
    const sessionRoot = join(root, 'sessions')
    const directory = join(sessionRoot, 'project', 'example')
    await mkdir(directory, { recursive: true })
    const file = join(directory, 'session.jsonl.zstd')
    const header = { type: 'session', id: 'example', cwd: root }
    await writeFile(file, zstdCompressSync(JSON.stringify({ ...header, ...child }) + '\n'))
    let owner = 'first'
    const open = () => new KnowledgeStore(join(root, 'library'), () => ({ owner, generation: 0 }), () => {})
    const run = (store = open()) => scanKnowledgeHistory({ sessionRoot, store, allowSession: () => true, check: () => {} })
    expect(await run()).toMatchObject({ scanned: 0, collected: 0, failed: 0 })
    const reopened = open()
    expect(Object.keys(await reopened.historicalScanRevisions())).toHaveLength(1)
    const saveRevisions = vi.spyOn(reopened, 'saveHistoricalScanRevisions')
    expect(await run(reopened)).toMatchObject({ scanned: 0, failed: 0 })
    expect(saveRevisions).not.toHaveBeenCalled()
    owner = 'second'
    expect(await open().historicalScanRevisions()).toEqual({})
    owner = 'first'
    await writeFile(file, zstdCompressSync(JSON.stringify(header) + '\n'))
    expect(await run()).toMatchObject({ scanned: 1, collected: 0, failed: 0 })
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps the original delivery receipt when a same-id archived child is added or changed', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-history-receipts-'))
  try {
    const sessionRoot = join(root, 'sessions')
    const activeDir = join(sessionRoot, 'project', 'example')
    const archivedDir = join(root, 'archived_sessions', 'project', 'example')
    const active = join(activeDir, 'session.jsonl'), archived = join(archivedDir, 'session.jsonl')
    const header = { type: 'session', id: 'example', cwd: root }
    await mkdir(activeDir, { recursive: true })
    await writeFile(join(root, 'result.md'), 'report')
    await writeFile(active, [
      header,
      { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: '[result](result.md)' }] } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } }
    ].map(row => JSON.stringify(row)).join('\n'))
    const store = new KnowledgeStore(join(root, 'library'), () => ({ owner: 'local', generation: 0 }), () => {})
    const scan = async (expectedLogs: string[], expectedCollected = 0) => {
      vi.mocked(readFile).mockClear()
      const result = await scanKnowledgeHistory({ sessionRoot, store, allowSession: () => true, check: () => {} })
      expect(result).toMatchObject({ collected: expectedCollected, failed: 0 })
      expect(vi.mocked(readFile).mock.calls.map(([path]) => path).filter(path => path === active || path === archived)).toEqual(expectedLogs)
    }
    await scan([active], 1)
    const originalReceipt = (await store.historicalScanRevisions()).example
    await mkdir(archivedDir, { recursive: true })
    await writeFile(archived, JSON.stringify({ ...header, origin: 'subagent' }))
    await scan([archived])
    expect((await store.historicalScanRevisions()).example).toBe(originalReceipt)
    await scan([])
    await scan([])
    await writeFile(archived, JSON.stringify({ ...header, parentSession: 'another-parent' }))
    await scan([archived])
    await scan([])
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})

it('keeps invalid and mismatched child headers eligible for retry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-history-retry-'))
  try {
    const sessionRoot = join(root, 'sessions')
    const header = { type: 'session', origin: 'subagent', cwd: root }
    const files = {
      broken: '{',
      mismatched: JSON.stringify({ ...header, id: 'other-session' }),
      incomplete: JSON.stringify({ ...header, id: 'incomplete', cwd: 'relative' }),
      malformed: JSON.stringify({ ...header, id: 'malformed', parentSession: {} })
    }
    for (const [id, content] of Object.entries(files)) {
      const directory = join(sessionRoot, 'project', id)
      await mkdir(directory, { recursive: true })
      await writeFile(join(directory, 'session.jsonl'), content + '\n')
    }
    const store = new KnowledgeStore(join(root, 'library'), () => ({ owner: 'local', generation: 0 }), () => {})
    const run = () => scanKnowledgeHistory({ sessionRoot, store, allowSession: () => true, check: () => {} })
    expect(await run()).toMatchObject({ scanned: 0, failed: 1 })
    expect(await store.historicalScanRevisions()).toEqual({})
    expect(await run()).toMatchObject({ scanned: 0, failed: 1 })
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})

it('rechecks an archived top-level log with the same id, size and mtime as a child', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-history-archive-'))
  try {
    const sessionRoot = join(root, 'sessions')
    const store = new KnowledgeStore(join(root, 'library'), () => ({ owner: 'local', generation: 0 }), () => {})
    const run = () => scanKnowledgeHistory({ sessionRoot, store, allowSession: () => true, check: () => {} })
    const header = { type: 'session', id: 'example', cwd: root }
    const child = JSON.stringify({ ...header, parentSession: 'parent' })
    const modified = new Date('2026-01-01T00:00:00Z')
    for (const [tree, line] of [['sessions', child], ['archived_sessions', JSON.stringify(header).padEnd(child.length)]] as const) {
      const directory = join(root, tree, 'project', 'example')
      await mkdir(directory, { recursive: true })
      const file = join(directory, 'session.jsonl')
      await writeFile(file, line + '\n')
      await utimes(file, modified, modified)
      if (tree === 'sessions') expect((await run()).scanned).toBe(0)
    }
    expect(await run()).toMatchObject({ scanned: 1, failed: 0 })
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})

it.each(['sessions', 'archived_sessions'])('recovers historical deliveries from %s without collecting inputs, failed turns or external files', async logFolder => {
  const root = await mkdtemp(join(tmpdir(), 'ework-knowledge-history-'))
  try {
    const cwd = join(root, '原项目')
    const sessions = join(root, 'sessions')
    const session = join(root, logFolder, 'project', 'session-main')
    await mkdir(join(cwd, 'outputs'), { recursive: true })
    await mkdir(session, { recursive: true })
    await Promise.all(['outputs/报告.pdf', 'outputs/数据.xlsx', '未交付.md', '中断.md'].map(name => writeFile(join(cwd, name), name)))
    const external = join(root, '外部.pdf')
    await writeFile(external, '外部')
    await symlink(external, join(cwd, '跳转.pdf'))
    const message = (turn: number, text: string) => ({ type: 'assistant/message', data: { turn, message: { content: [{ type: 'text', text }] } } })
    const end = (turn: number, kind: string) => ({ type: 'turn/end', data: { turn, reason: { kind } } })
    const frame = (...events: object[]) => zstdCompressSync(events.map(event => JSON.stringify(event)).join('\n') + '\n')
    await writeFile(join(session, 'session.jsonl.zstd'), Buffer.concat([
      frame({ type: 'session', id: 'session-main', cwd }, { type: 'session/title', data: { title: '历史研究' } }),
      frame(message(1, '[报告](outputs/报告.pdf) [越界](跳转.pdf)'), end(1, 'completed'),
        message(2, '[中断](中断.md)'), end(2, 'aborted')),
      frame(message(3, '[数据](outputs/数据.xlsx)'), end(3, 'completed'), message(4, '[进行中](未交付.md)'))
    ]))
    const store = new KnowledgeStore(join(root, 'library'), () => ({ owner: 'local', generation: 0 }), () => {})
    const run = () => scanKnowledgeHistory({ sessionRoot: sessions, store, allowSession: () => true, check: () => {} })
    await run()
    const before = (await store.snapshot()).documents
    expect(before.map(row => row.name).sort()).toEqual(['报告.pdf', '数据.xlsx'].sort())
    expect(before.every(row => row.source === 'generated' && row.sessionId === 'session-main' && row.sessionTitle === '历史研究')).toBe(true)
    await store.edit({ type: 'remove', id: before.find(row => row.name === '报告.pdf')!.id })
    await run()
    expect((await store.snapshot()).documents.map(row => [row.name, row.sessionId])).toEqual([['数据.xlsx', 'session-main']])
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})

it('leaves generated image attachments in their conversations without importing them', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-knowledge-factory-'))
  try {
    const sessionId = 'session-main'
    const directory = join(root, 'sessions', 'project', sessionId)
    await mkdir(directory, { recursive: true })
    const image = { attachmentId: 'sha256:' + 'a'.repeat(64), mediaType: 'image/png' }
    const receipt = { kind: 'odyssey-image-generation', version: 1, ok: true, image,
      factory: { id: 'e6a48a78-afdf-4e08-8c8b-b7e987012fab', title: '活动海报' } }
    await writeFile(join(directory, 'session.jsonl'), [
      { type: 'session', id: sessionId, cwd: root },
      { type: 'tool/code-dispatch', data: { name: 'image_generate', content: [
        { type: 'text', text: JSON.stringify(receipt) }, { type: 'image', attachment: image },
      ] } },
    ].map(row => JSON.stringify(row)).join('\n') + '\n')
    const store = new KnowledgeStore(join(root, 'library'), () => ({ owner: 'local', generation: 0 }), () => {})
    const result = await scanKnowledgeHistory({ sessionRoot: join(root, 'sessions'), store, allowSession: () => true, check: () => {} })
    expect(result).toMatchObject({ scanned: 1, collected: 0, failed: 0 })
    expect((await store.snapshot()).documents).toEqual([])
  } finally {
    await rm(root, { force: true, recursive: true })
  }
})
