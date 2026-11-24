import { expect, it } from 'vitest'
import { mkdtemp, realpath, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context, Service } from '@deepseek-ai/cordis'
import Storage from '@deepseek-ai/dsh-storage'
import { JsonStorageBackend } from '@deepseek-ai/dsh-storage-json'
import { DomainFacility } from '@deepseek-ai/dsh-storage-domain'
import WorkspaceRegistry, { workspaceDomainState } from '@deepseek-ai/dsh-workspace'
import { SessionStore } from '@deepseek-ai/dsh-session'
import Persistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import Agents from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import Llm from '@deepseek-ai/dsh-llm'
import Tools from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Questions from '@deepseek-ai/dsh-user-questions'
import { createApiProxy, InProcessApiClient, toFetchHandler } from '@deepseek-ai/dsh-host-apiproxy'

async function start(root) {
  const ctx = new Context()
  new Storage(ctx)
  const backend = new JsonStorageBackend(join(root, 'store'))
  ctx.storage.backend.register('json', backend)
  const domain = new DomainFacility(ctx, { backend: 'json' })
  ctx.provide('storageDomain', domain)
  new SessionStore(ctx)
  new Persistence(ctx, { root: join(root, 'sessions'), compression: 'none' })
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
