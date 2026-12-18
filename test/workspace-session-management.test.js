import { expect, it } from 'vitest'
import { mkdtemp, realpath, rm, readFile, writeFile, mkdir, rename, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { JsonStorageBackend } from '@deepseek-ai/dsh-storage-json'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import WorkspaceRegistry, { workspaceDomainState } from '@deepseek-ai/dsh-workspace'
import { SessionStore } from '@deepseek-ai/dsh-session'
import SessionTitle from '@deepseek-ai/dsh-session-title'
import Persistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import Agents from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import Llm from '@deepseek-ai/dsh-llm'
import Tools from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Questions from '@deepseek-ai/dsh-user-questions'
import { createApiProxy, InProcessApiClient, toFetchHandler } from '@deepseek-ai/dsh-host-apiproxy'
import { isCommandWorkspace, patchQuickCommandCatalog } from '../scripts/lib/quick-command-catalog.mjs'

async function start(root, compression = 'none') {
  const ctx = new Context()
  new Storage(ctx)
  const backend = new JsonStorageBackend(join(root, 'store'))
  ctx.storage.backend.register('json', backend)
  const domain = new DomainFacility(ctx, { backend: 'json' })
  ctx.provide('storageDomain', domain)
  new SessionStore(ctx)
  new Persistence(ctx, { root: join(root, 'sessions'), compression })
  new Agents(ctx); new Llm(ctx); new SystemPrompt(ctx, {}); new Tools(ctx)
  new AgentLoop(ctx, { agents: [], maxParallelToolCalls: 1 }); new Questions(ctx)
  const registry = new WorkspaceRegistry(ctx)
  await registry[Service.init]()
  const wire = new InProcessApiClient(toFetchHandler(createApiProxy(ctx, { cwd: root, defaultModelSelection: () => ({ provider: 'unused', model: 'unused' }) })))
  return { wire, ctx, close: async () => { await ctx.fiber.dispose(); await domain.closeAll(); await backend.close() } }
}

it('reads legacy archive state and defaults its deletion list to empty', () => {
  expect(workspaceDomainState.parse({ initialized: true, workspaceIds: [], archivedSessionIds: ['old'] }).deletedSessionIds).toEqual([])
})

it('restores the original directory order and persists deletion across a real host restart', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'odyssey-session-archive-')))
  let host = await start(root)
  try {
    const value = async promise => {
      const { result } = await promise
      expect(result.ok, JSON.stringify(result)).toBe(true)
      return result.value
    }
    const manage = (sessionId, action) => value(host.wire.workspace.archiveSession({ sessionId, action }))
    const list = () => value(host.wire.workspace.list({}))
    const { workspace } = await value(host.wire.workspace.create({ path: root }))
    await writeFile(join(root, 'report.txt'), 'keep')
    for (const id of ['old', 'live']) {
      await value(host.wire.sessions.create({ sessionId: id, workspaceId: workspace.workspaceId }))
      const session = host.ctx.sessions.get(id)
      session.append('user/message', { id, role:'user', source:{kind:'user'}, content:[{type:'text',text:id}] }, {surfaceOp:'append'})
      await host.ctx.sessions.flush(session)
    }
    const order = (await list()).items[0].sessionIds
    await manage('old')
    await host.close(); host = await start(root)
    expect((await list()).archivedSessionIds).toEqual(['old'])
    expect((await manage('old', 'restore')).archivedSessionIds).toEqual([])
    expect((await list()).items[0].sessionIds).toEqual(order)
    await Promise.all([manage('live', 'delete'), manage('live', 'delete')])
    await manage('old', 'archive')
    await manage('old', 'delete')
    await host.close(); host = await start(root)
    const state = await list()
    expect(state.deletedSessionIds.sort()).toEqual(['live', 'old'])
    expect(state.archivedSessionIds.filter(id => !state.deletedSessionIds.includes(id))).toEqual([])
    expect((await value(host.wire.sessions.list({}))).items).toEqual([])
    expect((await host.wire.sessions.create({sessionId:'old', workspaceId:workspace.workspaceId})).result.error.code).toBe('session-not-found')
    expect((await host.wire.workspace.archiveSession({sessionId:'old',action:'restore'})).result.error.code).toBe('session-not-found')
    expect(await readFile(join(root,'report.txt'),'utf8')).toBe('keep')
  } finally { await host.close(); await rm(root, { recursive:true, force:true }) }
}, 20000)


it('keeps a remote deletion when an older archive reply arrives late and rejects unsupported hosts', async () => {
  const source = await readFile('node_modules/@deepseek-ai/dsh-client-runtime/lib/client.js', 'utf8')
  let Manager
  const loader = { load({ factory }) {
    Manager = factory(name => name === '@deepseek-ai/cordis' ? { Service } : {}).WorkspaceManager
  } }
  new Function('window', source.replace('exports.WorkspaceRuntime =', 'exports.WorkspaceManager = WorkspaceManager; exports.WorkspaceRuntime ='))({ __ModuleLoader__: loader })
  let finish
  const manager = new Manager({ workspace: { archiveSession: () => new Promise(resolve => { finish = resolve }) } })
  await expect(manager.archiveSession('old', 'delete')).rejects.toThrow('session-management-unavailable')
  manager.installArchived([], [])
  const pending = manager.archiveSession('old', 'archive')
  manager.handleHostEnvelope({payload:{type:'host/archived-sessions-changed', archivedSessionIds:['old'], deletedSessionIds:['old']}})
  finish({result:{ok:true,value:{archivedSessionIds:['old'],deletedSessionIds:[]}}})
  await pending
  expect(manager.getSnapshot().deletedSessionIds).toEqual(['old'])
})

async function appendMessage(ctx, session, text) {
  session.append('user/message', { id: text, role: 'user', source: {kind: 'user'}, content: [{type: 'text', text}] }, {surfaceOp: 'append'})
  await ctx.sessions.flush(session)
}

it('keeps quick commands private in live, cold and streamed catalogs while retaining their history', async () => {
  const source = await readFile('node_modules/@deepseek-ai/dsh-host-apiproxy/lib/index.js', 'utf8')
  expect(patchQuickCommandCatalog(source)).toBe(source)
  const owner = 'e'.repeat(64)
  expect(isCommandWorkspace({path:'C:\\Users\\test\\quick-commands\\' + owner})).toBe(true)
  expect(isCommandWorkspace({path:'/projects/quick-commands/demo'})).toBe(false)
  const root = await realpath(await mkdtemp(join(tmpdir(), 'odyssey-command-list-')))
  const path = join(root, 'quick-commands', owner)
  const command = 'quick-command-' + crypto.randomUUID()
  const abort = new AbortController()
  let host = await start(root)
  const value = async promise => {
    const { result } = await promise
    expect(result.ok, JSON.stringify(result)).toBe(true)
    return result.value
  }
  try {
    await mkdir(path, {recursive:true})
    new SessionTitle(host.ctx, {fallbackMaxWords:12, fallbackMaxBytes:128, maxTitleBytes:256})
    const stream = host.wire.events.host({}, abort.signal)
    const first = stream.next()
    const {workspace} = await value(host.wire.workspace.create({path}))
    await value(host.wire.workspace.rename({workspaceId:workspace.workspaceId, title:'随声指令'}))
    await value(host.wire.sessions.create({workspaceId:workspace.workspaceId, sessionId:command}))
    await appendMessage(host.ctx, host.ctx.sessions.get(command), '打开网页')
    // Older clients offered the internal folder as the default for New Work.
    // Preserve those ordinary conversations as ungrouped items.
    await value(host.wire.sessions.create({workspaceId:workspace.workspaceId, sessionId:'session-manual'}))
    await appendMessage(host.ctx, host.ctx.sessions.get('session-manual'), '普通工作')
    const {workspace:normal} = await value(host.wire.workspace.create({path:root}))
    await value(host.wire.workspace.rename({workspaceId:normal.workspaceId, title:'随声指令'}))
    await value(host.wire.sessions.create({workspaceId:normal.workspaceId, sessionId:'ordinary'}))
    await value(host.wire.sessions.rename({sessionId:'ordinary', title:'随声指令'}))
    await appendMessage(host.ctx, host.ctx.sessions.get('ordinary'), '随声指令')
    for (let event = await first; ; event = await stream.next()) {
      const payload = event.value.payload
      expect(payload.workspace?.workspaceId).not.toBe(workspace.workspaceId)
      expect(payload.sessionId).not.toBe(command)
      if (payload.type === 'host/session-added' && payload.sessionId === 'ordinary') break
    }
    abort.abort()
    await stream.return()
    const check = async () => {
      const visible = await value(host.wire.sessions.list({}))
      expect(visible.items.map(row => row.sessionId).sort()).toEqual(['ordinary','session-manual'])
      expect((await value(host.wire.workspace.list({}))).items.map(row => row.workspaceId)).toEqual([normal.workspaceId])
      expect((await value(host.wire.sessions.list({identitySessionId:command}))).items).toEqual([])
      expect((await value(host.wire.sessions.history({sessionId:command}))).events.length).toBeGreaterThan(0)
    }
    await check()
    await host.close()
    host = await start(root)
    await check()
  } finally {
    abort.abort()
    await host.close()
    await rm(root, {recursive:true, force:true})
  }
})

it.each(['none', 'zstd'])('moves a whole session tree byte-for-byte and restores one log (%s)', async compression => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'odyssey-log-tree-')))
  let host = await start(root, compression)
  try {
    const store = host.ctx.sessionPersistence
    const paths = new Map()
    for (const [id, parentSession, origin] of [
      ['root'], ['fork', 'root'], ['agent', 'fork', 'subagent'], ['lazy', 'root', 'subagent'], ['neighbor']
    ]) {
      const session = host.ctx.sessions.create(id, { meta: { cwd: root, parentSession, origin } })
      const active = store.locate(session.header).path
      const archive = join(root, 'archived_sessions', relative(join(root, 'sessions'), active))
      if (id !== 'lazy') await appendMessage(host.ctx, session, id)
      const bytes = id === 'lazy' ? undefined : await readFile(active)
      paths.set(id, {active, archive, bytes})
    }
    const manage = async (sessionId, action) => {
      const { result } = await host.wire.workspace.archiveSession({ sessionId, action })
      expect(result.ok, JSON.stringify(result)).toBe(true)
      return result.value.archivedSessionIds
    }
    expect((await manage('root', 'archive')).sort()).toEqual(['agent', 'fork', 'lazy', 'root'])
    for (const [id, {active, archive, bytes}] of paths) {
      if (id === 'neighbor') {
        expect(await readFile(active)).toEqual(bytes)
        await expect(stat(archive)).rejects.toHaveProperty('code', 'ENOENT')
      } else {
        await expect(stat(active)).rejects.toHaveProperty('code', 'ENOENT')
        if (bytes) expect(await readFile(archive)).toEqual(bytes)
      }
    }
    // Cover a running child, a pending first write, and a read racing restore.
    for (const id of ['agent', 'lazy']) await appendMessage(host.ctx, host.ctx.sessions.get(id), 'after-archive-' + id)
    await host.close()
    host = await start(root, compression)
    const [restored, raw] = await Promise.all([
      manage('fork', 'restore'), host.ctx.sessionPersistence.readRaw('fork')
    ])
    expect(restored.sort()).toEqual(['agent', 'lazy', 'root'])
    expect(raw.meta.id).toBe('fork')
    expect(await readFile(paths.get('fork').active)).toEqual(paths.get('fork').bytes)
    await expect(stat(paths.get('fork').archive)).rejects.toHaveProperty('code', 'ENOENT')
    for (const id of ['agent', 'lazy']) {
      expect((await host.ctx.sessionPersistence.readRaw(id)).content).toContain('after-archive-' + id)
      await expect(stat(paths.get(id).active)).rejects.toHaveProperty('code', 'ENOENT')
    }
    expect((await manage('root', 'archive')).sort()).toEqual(['agent', 'fork', 'lazy', 'root'])
  } finally {
    await host.close()
    await rm(root, { recursive: true, force: true })
  }
}, 20000)

it('rolls back a partial tree move and reconciles both directions on restart', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'odyssey-log-recovery-')))
  let host = await start(root)
  try {
    const paths = {}
    for (const [id, parentSession] of [['root'], ['child', 'root']]) {
      const session = host.ctx.sessions.create(id, { meta: {cwd: root, parentSession} })
      await appendMessage(host.ctx, session, id)
      const active = host.ctx.sessionPersistence.locate(session.header).path
      paths[id] = {active, archive: join(root, 'archived_sessions', relative(join(root, 'sessions'), active))}
    }
    // Simulate an unusable target for the second move after the parent moved.
    const blocker = dirname(paths.child.archive)
    await mkdir(dirname(blocker), {recursive:true})
    await writeFile(blocker, 'unrelated file')
    const archive = () => host.ctx.workspaceRegistry.archiveSession('root')
    await expect(archive()).rejects.toThrow()
    expect(host.ctx.workspaceRegistry.archivedSessionIds).toEqual([])
    expect(await readFile(blocker, 'utf8')).toBe('unrelated file')
    await expect(stat(paths.root.archive)).rejects.toHaveProperty('code', 'ENOENT')
    expect((await host.ctx.sessionPersistence.readRaw('root')).meta.id).toBe('root')
    await rm(blocker)
    await host.close()

    // A crash between physical rename and registry commit leaves an orphan move.
    await rename(paths.root.active, paths.root.archive)
    host = await start(root)
    expect((await stat(paths.root.active)).isFile()).toBe(true)
    await archive()
    await host.close()

    // Legacy archives (and an interrupted restore) have flags but active logs.
    await rename(paths.child.archive, paths.child.active)
    host = await start(root)
    expect((await stat(paths.child.archive)).isFile()).toBe(true)
    await expect(stat(paths.child.active)).rejects.toHaveProperty('code', 'ENOENT')
    expect([...host.ctx.workspaceRegistry.archivedSessionIds].sort()).toEqual(['child', 'root'])
  } finally {
    await host.close()
    await rm(root, { recursive: true, force: true })
  }
}, 20000)

it('queues a live append and a history read while a move is awaiting its registry commit', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'odyssey-log-inflight-')))
  const host = await start(root)
  let finishCommit
  try {
    const session = host.ctx.sessions.create('running', {meta: {cwd: root}})
    await appendMessage(host.ctx, session, 'before')
    const registry = host.ctx.workspaceRegistry
    const store = host.ctx.sessionPersistence
    const active = store.locate(session.header).path
    const reached = Promise.withResolvers()
    const release = Promise.withResolvers()
    finishCommit = release.resolve
    const setState = registry.setState.bind(registry)
    registry.setState = async state => {
      reached.resolve()
      await release.promise
      return setState(state)
    }
    const moving = registry.archiveSession(session.id)
    await reached.promise
    const writing = appendMessage(host.ctx, session, 'during move')
    const reading = store.readRaw(session.id)
    finishCommit()
    await Promise.all([moving, writing, reading])
    expect((await store.readRaw(session.id)).content).toContain('during move')
    expect(store.locate(session.header).path).toContain('/archived_sessions/')
    await expect(stat(active)).rejects.toHaveProperty('code', 'ENOENT')
  } finally {
    finishCommit?.()
    await host.close()
    await rm(root, {recursive:true, force:true})
  }
}, 20000)
