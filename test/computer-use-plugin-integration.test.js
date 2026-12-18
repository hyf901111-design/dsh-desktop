import { afterEach, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import { Context } from '@deepseek-ai/cordis'
import { SessionStore } from '@deepseek-ai/dsh-session'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { DEFAULT_COMPUTER_USE_PLUGIN_ID } from '../src/main/integrations/bundled-computer-use'
import { IntegrationService } from '../src/main/integrations/service'
import { startIntegrationBridge } from '../src/main/integrations/runtime-bridge'
import { bindGroupComputerUse } from '../packages/dsh-integration-runtime/computer-use-tools.js'
import { registerConversationComponentsPolicy } from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import { createIntegrationRuntime, inject } from '../packages/dsh-integration-runtime/index.js'

const cleanups = []
afterEach(async () => { for (const close of cleanups.splice(0).reverse()) await close() })
const bundle = resolve('packages/dsh-integration-runtime')
async function fixture(binary = process.execPath, hasWorkspace = true, sessionId = 'computer-plugin-test', respond) {
  const requests = []
  const data = Buffer.from([1, 2, 3])
  const screenshot = { dataBase64: data.toString('base64'), mimeType: 'image/png' }
  const image = { attachmentId: 'computer-screenshot', mediaType: screenshot.mimeType, bytes: data.length, width: 1, height: 1 }
  const saveImage = vi.fn(async () => image)
  const fetchRequest = async (url, init) => {
    if (new URL(url).pathname !== '/computer') return fetch(url, init)
    const input = JSON.parse(init.body)
    requests.push(input)
    service.assertComputerUseAccess(input)
    if (respond) return Response.json(respond(input,screenshot))
    return new Response(JSON.stringify({ data: { op: input.op, ...(input.op === 'tools' && {tools:[{name:'see',inputSchema:{type:'object'}},{name:'click',inputSchema:{type:'object'}}]}) }, screenshots: input.op === 'call' ? [screenshot] : [] }))
  }
  const root = await mkdtemp(join(tmpdir(), 'ework-computer-plugin-'))
  let owner = 'one', revoked = 0
  const service = await IntegrationService.open({ root, getOwnerId: () => owner, bundledComputerUseRoot: bundle, onComputerUseRevoked: () => { revoked++ },
    encryption: { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s), decryptString: b => b.toString() } })
  const bridge = await startIntegrationBridge(service), ctx = new Context()
  new SessionStore(ctx); new AgentRegistry(ctx); new SystemPrompt(ctx, {}); new ToolRuntime(ctx); new SkillRegistry(ctx)
  const llm = new LlmRuntime(ctx)
  const resolveModelInfo = vi.spyOn(llm, 'resolveModelInfo').mockResolvedValue({ inputModalities: ['image'] })
  ctx.provide('attachments', { saveImage })
  new AgentLoop(ctx, { agents: [], maxParallelToolCalls: 1 })
  ctx.provide('workspaceRegistry', { resolveByPath: async () => hasWorkspace ? { id: 'owned', path: '/tmp/computer-plugin-test' } : undefined })
  const agent = (await ctx.agents.create({ sessionId, meta: { cwd: '/tmp/computer-plugin-test' }, agentOptions: { provider: 'test-vision-provider', model: 'test-vision-model' } })).agent
  let runtime
  cleanups.push(async () => { await runtime?.dispose(); await ctx.fiber.dispose(); await bridge.dispose(); await service.dispose(); await rm(root, { recursive: true, force: true }) })
  await ctx.inject(inject, async pluginContext => {
    runtime = createIntegrationRuntime(pluginContext, { env: { EWORK_INTEGRATION_BRIDGE: JSON.stringify(bridge),
      EWORK_COMPUTER_USE_EXECUTABLES: JSON.stringify({ [DEFAULT_COMPUTER_USE_PLUGIN_ID]: binary }),
      SHERLOCK_LOCAL_SEARCH_URL: 'http://127.0.0.1:1234', SHERLOCK_LOCAL_SEARCH_TOKEN: 'test-only-token' }, fetch: fetchRequest, pollIntervalMs: 0 })
    await runtime.ready
  })
  const row = async () => { const reply = await service.request({ type: 'snapshot' }); if (reply.type !== 'snapshot') throw Error('No snapshot'); return reply.snapshot.rows.find(r => r.id === DEFAULT_COMPUTER_USE_PLUGIN_ID) }
  const toggle = async (enabled) => {
    const current = await row(), result = await service.request({ type: 'set-enabled', kind: 'plugin', id: current.id, enabled, meta: { requestId: crypto.randomUUID(), expectedRevision: current.revision } })
    if (result.type !== 'operation') throw Error('No operation')
    await service.operations.wait(result.operation.id)
  }
  const invoke = (op = 'tools') => ctx.tools.execute({ name: 'computer_use', arguments: { op, name: 'get_window_state', arguments_json: '{}' }, callId: op, agent, signal: new AbortController().signal })
  return { service, runtime, ctx, agent, row, toggle, invoke, requests, data, saveImage, resolveModelInfo, revoked: () => revoked, owner: (value) => { owner = value; service.rotateIdentity() } }
}

it('loads the recommended native tool and releases its session through the persisted plugin switch', async () => {
  const f = await fixture()
  expect(await f.row()).toMatchObject({ name: '电脑控制', enabled: true, status: '已启用', removable: false, toolCount: 1 })
  expect((await f.row()).detail).not.toContain('三选一')
  expect((await f.invoke()).isError).toBe(false)
  expect(f.ctx.tools.get('computer_use_plus')).toBeUndefined()
  expect(f.requests[0]).toMatchObject({ op: 'tools', name: 'get_window_state', ownerAccountId: 'one', runtimeEpoch: f.service.runtimeEpoch })
  await f.toggle(false)
  expect(f.revoked()).toBe(1)
  expect(() => f.service.assertComputerUseAccess(f.requests[0])).toThrow()
  // No poll yet: the execute boundary must re-read the desktop switch itself.
  expect((await f.invoke()).isError).toBe(true)
  expect(f.ctx.tools.get('computer_use')).toBeUndefined()
  expect(f.requests[1]).toMatchObject({ op: 'release', sessionId: f.requests[0].sessionId })
  expect(await f.row()).toMatchObject({ enabled: false, status: '已停用', toolCount: 0 })
  await f.toggle(true); await f.runtime.sync()
  expect((await f.invoke()).isError).toBe(false)
  expect(f.requests.at(-1).sessionId).not.toBe(f.requests[0].sessionId)
  await expect(f.service.request({ type: 'uninstall', kind: 'plugin', id: DEFAULT_COMPUTER_USE_PLUGIN_ID, meta: { requestId: 'remove', expectedRevision: (await f.row()).revision } })).rejects.toMatchObject({ code: 'ACCESS_DENIED' })
})

it('exposes the active group desktop tool without adding workspace rights while retaining the plugin switch', async () => {
  const f = await fixture(process.execPath, false)
  expect((await f.invoke()).isError).toBe(true)
  const release = bindGroupComputerUse(f.agent)
  try {
    // Refresh managed tool masks on the same hook used by the model request.
    await f.ctx.parallel('tools/change')
    expect((await f.invoke()).isError).toBe(false)
    expect(f.requests.at(-1)).toMatchObject({ op: 'tools', agentSessionId: f.agent.id })
    await f.toggle(false)
    expect((await f.invoke()).isError).toBe(true)
  } finally { release() }
  await f.toggle(true)
  await f.runtime.sync()
  expect((await f.invoke()).isError).toBe(true)
})

it('publishes a screenshot attachment through the plugin context for the active vision route', async () => {
  const f = await fixture()
  expect((await f.invoke('call')).isError).toBe(false)
  expect(f.resolveModelInfo).toHaveBeenCalledWith('test-vision-provider', 'test-vision-model', expect.any(AbortSignal))
  expect(f.saveImage).toHaveBeenCalledWith({ data: f.data, mediaType: 'image/png', name: '桌面当前观察.png' })
})

it('keeps account preferences isolated and rejects a stale runtime status after account rotation', async () => {
  const f = await fixture(), old = f.service.runtimeSnapshot()
  await f.toggle(false); await f.runtime.sync()
  f.owner('two'); await f.runtime.sync()
  expect(await f.row()).toMatchObject({ enabled: true, status: '已启用' })
  expect(() => f.service.reportPluginStatus({ id: 'builtin:computer-use', version: '0.1.0', registered: true, runtimeEpoch: old.runtimeEpoch, ownerAccountId: old.ownerAccountId })).toThrow()
  f.owner('one'); await f.runtime.sync()
  expect(await f.row()).toMatchObject({ enabled: false, status: '已停用' })
  expect(f.ctx.tools.get('computer_use')).toBeUndefined()
})

it('does not call a missing native executable ready or register an unusable tool', async () => {
  const f = await fixture('/missing/ework-cua-driver')
  expect(await f.row()).toMatchObject({ status: '等待运行时连接', toolCount: 0 })
  expect(f.ctx.tools.get('computer_use')).toBeUndefined()
  expect(f.runtime.snapshot).toBeDefined()
})

it('retains byte-identical public plugin exports from the pinned distribution', async () => {
  const archived = join(bundle, 'vendor/computer-use')
  const receipt = JSON.parse(await readFile(join(archived, 'source-receipt.json'), 'utf8'))
  for (const [file, expected] of Object.entries(receipt.files)) expect(createHash('sha256').update(await readFile(join(archived, file))).digest('hex'), file).toBe(expected)
  expect(receipt.archiveSha256).toBe('066d1c5e003a5e4776d322aff58cce74ffff0c4a2cda4de7eb6d7033adc73c9b')
})

it('only exposes the platform driver and rejects other platform and retired plugin requests', async () => {
  const f = await fixture()
  await f.invoke()
  const activeRequest = f.requests[0]
  const reply = await f.service.request({ type: 'snapshot' })
  expect(reply.snapshot.rows.filter(row => row.id.startsWith('builtin:computer-use')).map(row => row.id)).toEqual([DEFAULT_COMPUTER_USE_PLUGIN_ID])
  const mismatchedPlugin = process.platform === 'linux' ? 'builtin:computer-use-peekaboo' : 'builtin:computer-use-linux'
  for (const pluginId of ['builtin:computer-use', 'builtin:computer-use-uitars', mismatchedPlugin]) {
    expect(() => f.service.assertComputerUseAccess({ ...activeRequest, pluginId })).toThrow()
    await expect(f.service.request({ type: 'set-enabled', kind: 'plugin', id: pluginId, enabled: true,
      meta: { requestId: crypto.randomUUID(), expectedRevision: 1 } })).rejects.toThrow()
  }
  expect(f.service.runtimeSnapshot().plugins.filter(p => p.id.startsWith('builtin:computer-use')).map(p => p.id)).toEqual([DEFAULT_COMPUTER_USE_PLUGIN_ID])
  expect((await f.invoke()).isError).toBe(false)
  expect(f.requests.at(-1).pluginId).toBe(DEFAULT_COMPUTER_USE_PLUGIN_ID)
})

it.runIf(process.platform==='darwin')('reads metadata only once on an admitted command and never screenshots on discovery',async()=>{
  const f = await fixture(process.execPath,true,'quick-command-qa')
  const hooks = new Map()
  const dispose = registerConversationComponentsPolicy({
    tools:f.ctx.tools, systemPrompt:{context:()=>()=>{}},
    on:(name,fn)=>{hooks.set(name,fn);return ()=>{}}
  })
  const controller = new AbortController()
  const wire = (step,tools) => hooks.get('agent/request-context')({
    agent:f.agent, signal:controller.signal, turn:1, step
  },async()=>({tools}))
  try {
    const enabled = [{name:'computer_use',description:'桌面'}]
    await wire(1,[])
    expect(f.requests).toHaveLength(0)
    const [first,duplicate] = await Promise.all([wire(1,enabled),wire(1,enabled)])
    expect(f.requests.map(r=>r.op)).toEqual(['tools'])
    expect(first.system).toContain('"name":"see"')
    expect(duplicate.system).toEqual(first.system)
    expect(first.system).not.toContain('"name":"click"')
    const next = await wire(2,enabled)
    expect(next.system.startsWith(first.system)).toBe(true)
    expect(next.system).toContain('"name":"click"')
    expect(f.requests).toHaveLength(1)
    expect(f.saveImage).not.toHaveBeenCalled()
    controller.abort()
    await expect(wire(1,enabled)).rejects.toMatchObject({name:'AbortError'})
  } finally {dispose()}
})

it.runIf(process.platform==='darwin')('observes one exact window once through the real guarded plugin and scopes its evidence to the command', async()=>{
  const f = await fixture(process.execPath,true,'quick-command-exact',(input,screenshot)=>{
    if (input.op==='tools') return {data:{tools:['app','window','see','click'].map(name=>({name,inputSchema:{type:'object'}}))}}
    const text = {
      app:'[info] OtherApp (PID: 100)\n[info] 测试程序 (PID: 42)',
      window:'[ok] Found 1 window for 测试程序 (qa.demo) - PID: 42\nWindows:\n1. "测试" [ID: 7, ON-SCREEN, Bounds: 0, 10 480×240, Observation: combined_eligible]',
      see:'Snapshot ID: qa-only'
    }[input.name]
    return {data:{isError:false,content:[{type:'text',text}],metadata:{target_receipt:{pid:42,window_id:7}}},screenshots:input.name==='see'?[screenshot]:[]}
  })
  const hooks = new Map()
  const dispose = registerConversationComponentsPolicy({
    tools:f.ctx.tools, systemPrompt:{context:()=>()=>{}},
    on:(name,fn)=>{hooks.set(name,fn);return ()=>{}}
  })
  const messages = []
  function add(text,id) {
    const message={id,role:'user',source:{kind:'user',clientMode:'conversation',rpcId:id},content:[{type:'text',text}]}
    messages.push(message)
    f.agent.session.append('user/message',message,{surfaceOp:'append'})
  }
  const wire = step => hooks.get('agent/request-context')({
    agent:f.agent, signal:new AbortController().signal, turn:1, step
  },async()=>({tools:[{name:'computer_use'}],messages}))
  try {
    add('帮我在测试程序里填写上海','request-one')
    const [request,duplicate] = await Promise.all([wire(1),wire(1)])
    expect(f.requests.map(v=>v.name??v.op)).toEqual(['tools','app','window','see'])
    expect(f.requests.at(-1)).toMatchObject({commandRpcId:'request-one',arguments:{app_target:'PID:42',window_id:7,fresh:true}})
    expect(f.resolveModelInfo).toHaveBeenCalled()
    expect(f.saveImage).toHaveBeenCalledOnce()
    expect(request.messages[0].content.at(-1)).toMatchObject({type:'image',attachment:{attachmentId:'computer-screenshot'}})
    expect(request.system).toContain('"name":"click"')
    expect(request.system).not.toContain('qa-only')
    expect(JSON.stringify(request)).not.toContain('OtherApp')
    expect(duplicate.messages).toEqual(request.messages)
    expect((await wire(2)).messages).toEqual(request.messages)
    expect(messages[0].content).toHaveLength(1)
    const observation = id => ({role:'tool',source:{kind:'tool'},content:[{type:'tool-result',toolCallId:id,
      content:[{type:'text',text:'snapshot-'+id},{type:'image',attachment:{attachmentId:id}}]}]})
    messages.push(observation('old'),observation('latest'))
    const updated = await wire(3)
    expect(JSON.stringify(updated.messages)).not.toContain('snapshot-old')
    expect(JSON.stringify(updated.messages)).not.toContain('qa-only')
    expect(updated.messages.at(-1)).toEqual(observation('latest'))
    expect(messages[1]).toEqual(observation('old'))
    add('请解释“查看测试程序”','request-two')
    expect(JSON.stringify(await wire(1))).not.toContain('snapshot-latest')
    expect(JSON.stringify(await wire(1))).not.toContain('qa-only')
    expect(f.requests.filter(v=>v.name==='see')).toHaveLength(1)
    add('再次查看测试程序','request-three')
    add('查看测试程序','request-four')
    const steered = await wire(4)
    expect(steered.messages.at(-1).content.at(-1).type).toBe('image')
    expect(f.requests.at(-1)).toMatchObject({commandRpcId:'request-four',name:'see'})
    expect(JSON.stringify(steered.messages)).not.toContain('snapshot-latest')
    expect(steered.tools[0].parameters.properties.op.enum).toEqual(['call'])
  } finally {dispose()}
})
