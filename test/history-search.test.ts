import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { expect, it } from 'vitest'
import { HistorySearch } from '../src/main/history/search'
import type { Rpc } from '../src/main/scheduled/task-runner'

const id = (n: number) => 'session-00000000-0000-0000-0000-' + String(n).padStart(12, '0')

it('returns promptly for the sidebar while a chat search waits for the same cold index', async () => {
  let openIndex!: () => void
  const cold = new Promise<void>(resolve => { openIndex = resolve })
  const searches: string[] = []
  const rpc = (async (method: string, args: { query?: string }) => {
    if (method === 'session.search') {
      searches.push(args.query!)
      if (args.query === 'ework-index-bootstrap') await cold
      return { hasMore: false, items: args.query === '北辰灰鹭' ? [{ sessionId: id(1), seq: 7, snippet: '北辰灰鹭' }] : [] }
    }
    if (method === 'workspace.list') return { items: [], archivedSessionIds: [] }
    if (method === 'session.list') return { items: [{ sessionId: id(1) }] }
    return { events: [{ event: { seq: 7, type: 'user/message', data: { source: { kind: 'user' }, content: '北辰灰鹭定在周三。' } } }] }
  }) as Rpc
  const service = new HistorySearch({ rpc, allowed: () => true, identity: () => 'account' })
  try {
    const sidebar = await service.search('北辰灰鹭', { limit: 5 })
    expect(sidebar).toMatchObject({ indexing: true, items: [] })
    const chat = service.search('北辰灰鹭', { limit: 5, waitForIndex: true })
    const beforeReady = await Promise.race([chat, new Promise(resolve => setTimeout(() => resolve('waiting'), 1050))])
    expect(beforeReady).toBe('waiting')
    openIndex()
    await expect(chat).resolves.toMatchObject({ items: [{ sessionId: id(1), seq: 7, role: 'user' }] })
    expect(searches).toEqual(['ework-index-bootstrap', '北辰灰鹭'])
  } finally { openIndex() }
})

it('retrieves actual original messages from allowed sessions and enforces project and source boundaries', async () => {
  const calls: string[] = []
  const rpc = (async (method: string, args: { sessionId?: string }) => {
    if (method === 'session.search') return {
      hasMore: false, items: [1, 2, 3, 4, 5].map(n => ({ sessionId: id(n), seq: 36, snippet: '工具协议' }))
    }
    if (method === 'workspace.list') return { items: [{ sessionIds: [id(8), id(1), id(2), id(3), id(4)] }], archivedSessionIds: [id(3)] }
    if (method === 'session.list') return { items: [1, 2, 3, 4, 5].map(n => ({ sessionId: id(n),
      ...(n === 4 ? { origin: 'subagent', parentSessionId: id(1) } : {}) })) }
    calls.push(args.sessionId!)
    return { events: [{ event: { seq: 36, type: 'user/message', data: {
      source: { kind: 'user' }, content: [{ type: 'text', text: '决定用工具协议交付演示文稿' }]
    } } }] }
  }) as Rpc
  const service = new HistorySearch({ rpc, allowed: session => session !== id(2), identity: () => 'a' })
  const result = await service.search('工具协议', { currentId: id(8), projectOnly: true, limit: 5 })
  expect(calls).toEqual([id(1)])
  expect(result.items).toEqual([{ sessionId: id(1), seq: 36, role: 'user', excerpt: '决定用工具协议交付演示文稿',
    citation: 'sherlock-history://session/' + id(1) + '/36' }])
  await expect(service.open(id(2), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(3), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(4), 36)).rejects.toThrow('会话来源不可用')
  await expect(service.open(id(1), 36)).resolves.toMatchObject({ seq: 36, role: 'user' })
})


it('enables the desktop SQLite index and finds substrings in a real compressed Harness session', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ework-history-harness-'))
  const project = join(root, 'project')
  const sessionId = id(67)
  const projectKey = '--' + project.replace(/[\\/:]+/gu, '-').replace(/^-+/u, '') + '--'
  const directory = join(root, 'sessions', projectKey, sessionId)
  await mkdir(directory, { recursive: true })
  await mkdir(project)
  const now = Date.now()
  const text = 'EWork 平台研发工作总结采用逐页引用。验收标记 evidence-verify'
  const message = createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
  const lines = [
    { type: 'session', version: SESSION_FORMAT_VERSION, id: sessionId, createdAt: now, delegationDepth: 0, cwd: project },
    { seq: 0, time: now, type: 'user/message', surfaceOp: 'append', data: message }
  ]
  await writeFile(join(directory, 'session.jsonl.zstd'), Buffer.concat(lines.map(line =>
    zstdCompressSync(Buffer.from(JSON.stringify(line) + '\n')))))
  const desktop = await readFile('build/dsh-desktop.patch.yml', 'utf8')
  const overlay = /^- id: session-query-sqlite\n(?: +.*\n)+/mu.exec(desktop)?.[0]
  expect(overlay).toContain('openAt: first-search')
  const patch = join(root, 'history.patch.yml')
  await writeFile(patch, overlay!)
  const socket = createServer().listen(0, '127.0.0.1')
  await once(socket, 'listening')
  const address = socket.address()
  if (!address || typeof address === 'string') throw Error('Could not reserve Harness test port')
  await new Promise<void>(done => socket.close(() => done()))
  const child = spawn(process.execPath, [
    resolve('build/harness-node-entry.mjs'), resolve('node_modules/@deepseek-ai/dsh/lib/bin.js'),
    'web', '--patch', patch, '--host', '127.0.0.1', '--port', String(address.port)
  ], { env: { ...process.env, DSH_HOME: root }, stdio: ['ignore', 'pipe', 'pipe'] })
  const ended = once(child, 'exit')
  let log = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', block => { log = (log + String(block)).slice(-5000) })
  const rpc = async (method: string, payload: unknown) => {
    const response = await fetch('http://127.0.0.1:' + address.port + '/api/' + method, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'client-request', rpcId: 'history-test', method, payload }),
      signal: AbortSignal.timeout(4000)
    })
    return (await response.json()).result
  }
  try {
    let ready = false
    for (let attempt = 0; !ready && attempt < 40 && child.exitCode === null; attempt++) {
      try { ready = (await rpc('host.describe', {})).ok === true } catch {}
      if (!ready) await new Promise(done => setTimeout(done, 100))
    }
    expect(ready, log).toBe(true)
    for (const query of ['平台研发', 'evidence-verify', '研发']) {
      const search = await rpc('session.search', { query })
      expect(search.error).toBeUndefined()
      expect(search.value.items).toMatchObject([{ sessionId, seq: 0 }])
    }
    expect((await stat(join(root, 'session-search-index.sqlite'))).isFile()).toBe(true)
    const realRpc: Rpc = async (method, payload) => {
      const result = await rpc(method, payload)
      if (!result.ok) throw Error(result.error?.message)
      return result.value
    }
    const history = new HistorySearch({ rpc: realRpc, identity: () => 'fixture', allowed: () => true })
    const results = await history.search('平台研发', { limit: 5 })
    expect(results.items).toMatchObject([{ sessionId, seq: 0, excerpt: text, role: 'user' }])
    await expect(history.open(sessionId, 0)).resolves.toMatchObject({ excerpt: text, role: 'user' })
    const original = await rpc('session.history', { sessionId, beforeSeq: 1, maxMessages: 1 })
    expect(original.value.events[0].event.data.content).toEqual([{ type: 'text', text }])
  } finally {
    if (child.exitCode === null) child.kill()
    await ended
    await rm(root, { recursive: true, force: true })
  }
}, 15_000)
