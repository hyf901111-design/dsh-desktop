import { afterAll, beforeAll, expect, it } from 'vitest'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { EventEmitter } from 'node:events'
import { Context } from '@deepseek-ai/cordis'
import { SessionStore } from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime, { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
import ToolRuntime, { defineTool } from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import { registerWorkbenchExecutionPolicy } from '../packages/dsh-research-task-runtime/workbench-execution-policy.js'
import { registerAppFactory } from '../packages/dsh-research-task-runtime/app-factory.js'

const require = createRequire(import.meta.url)
const { patchMemoryRequestContext } = require('../scripts/lib/memory-request-context.mjs')
const { patchHumanSteeringYield } = require('../scripts/lib/human-steering-yield.mjs')
const { patchFirstResponseEffort } = require('../scripts/lib/first-response-effort.mjs')
const { patchWorkbenchOutputLimit } = require('../scripts/lib/workbench-output-limit.mjs')
let folder, AgentLoop
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'workbench-output-limit-'))
  await symlink(join(process.cwd(), 'node_modules'), join(folder, 'node_modules'), 'dir')
  const raw = await readFile('node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js', 'utf8')
  const install = source => patchWorkbenchOutputLimit(patchFirstResponseEffort(patchHumanSteeringYield(patchMemoryRequestContext(source))))
  const installed = install(raw)
  expect(install(installed)).toBe(installed)
  const file = join(folder, 'loop.mjs')
  await writeFile(file, installed)
  AgentLoop = (await import(pathToFileURL(file).href)).default
})
afterAll(async () => { if (folder) await rm(folder, { recursive: true, force: true }) })

const finish = kind => ({ type: 'finish', reason: { kind } })
const text = (value, kind = 'stop') => [{ type: 'block-end', index: 0, block: { type: 'text', text: value } }, finish(kind)]
const create = 'research_workbench_create'
const call = (id, name, args = {}) => [{ type: 'block-end', index: 0,
  block: { type: 'tool-call', id, name, arguments: JSON.stringify(args) } }, finish('tool-calls')]
const limited = [{ type: 'tool-call-delta', index: 0, id: 'unfinished', name: create, argumentsDelta: '{"partial":' },
  { ...finish('max-tokens'), replayState: { partial: 'unsafe-tool-replay' } }]
const notices = events => events.filter(e => e.type === 'user/message' && e.data.source?.plugin === 'sherlock-workbench-output-limit')

async function run(generate, { prompt = '请建立一个显示披露数据的工作台', mode = 'research', onEvent, preparePrompt,
  agentOptions = {provider:'fixture',model:'selected',maxTokens:16384}, adapterMaxTokens = 16384 } = {}) {
  const ctx = new Context(), requests = [], calls = [], errors = []
  try {
    new SessionStore(ctx); new AgentRegistry(ctx); new LlmRuntime(ctx); new SystemPrompt(ctx, {})
    new ToolRuntime(ctx); new AgentLoop(ctx, { agents: [], maxParallelToolCalls: 1 })
    ctx.on('agent/error', ({ error }) => errors.push(error.message))
    const receipts = { read: '已读取原始记录', [create]: JSON.stringify({ status: 'prepared', planId: 'existing-plan' }) }
    for (const [name, receipt] of Object.entries(receipts)) ctx.tools.register(defineTool({
      name, description: name, parameters: {}, output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
      execute: async () => { calls.push(name); return receipt }
    }))
    registerWorkbenchExecutionPolicy(ctx)
    class Adapter extends LlmAdapter {
      async resolveModel(provider, id) { return { provider, id, name: id, ...(adapterMaxTokens ? { defaultMaxTokens: adapterMaxTokens } : {}) } }
      async *stream(request) {
        requests.push(request)
        if (requests.length > 9) throw Error('Unexpected extra request')
        yield* generate(requests.length, request)
      }
    }
    ctx.llm.registerAdapter([agentOptions.provider], new Adapter())
    const { agent } = await ctx.agents.create({ sessionId: 'board-test', agentOptions })
    if (onEvent) ctx.on('session/event', (session, event) => { if (session === agent.session) onEvent(agent, event) })
    if (preparePrompt) prompt = await preparePrompt(ctx, agent, prompt)
    agent.followup(createUserMessage({ source: { kind: 'user', clientMode: mode }, content: [{ type: 'text', text: prompt }] }))
    await agent.whenIdle()
    const events = agent.session.events
    expect(errors).toEqual([])
    return { events, requests, calls, end: events.findLast(e => e.type === 'turn/end').data.reason }
  } finally { await ctx.fiber.dispose() }
}

it('continues a capped workbench plan in the original human turn, retaining read evidence and creating one plan', async () => {
  const planning = [{ type: 'block-end', index: 1, block: { type: 'reasoning', text: '审阅'.repeat(16320) } },
    { type: 'usage', usage: { inputTokens: 1024, outputTokens: 16384, totalTokens: 17408 } }, ...text('准备按已读资料提交。', 'max-tokens')]
  const result = await run(n => [call('read-md', 'read'), planning,
    call('commit', create), text('已提交。')][n - 1])
  expect(result.end.kind).toBe('completed')
  expect(result.calls).toEqual(['read', create])
  expect(notices(result.events)).toHaveLength(1)
  expect(result.events.filter(e => e.type === 'turn/start')).toHaveLength(1)
  expect(result.requests[2].messages.some(m => m.source?.callId === 'read-md')).toBe(true)
  expect(result.events.some(e => e.type === 'assistant/message' && e.data.usage?.outputTokens === 16384)).toBe(true)
  expect(result.requests.every(req => req.maxTokens === 16384 && req.model === 'selected')).toBe(true)
})

it('does not run or replay a truncated tool call, and stops after a retry with no new evidence', async () => {
  const result = await run(() => limited)
  expect(result.end.kind).toBe('max-tokens')
  expect(result.calls).toEqual([])
  expect(result.requests).toHaveLength(2)
  expect(notices(result.events)).toHaveLength(1)
  expect(JSON.stringify(result.requests[1].messages)).not.toMatch(/unfinished|unsafe-tool-replay|partial/)
})

it('allows one further retry after a new receipt but terminates repeated probes', async () => {
  const result = await run(n => [limited, call('read-1', 'read'), limited, call('read-2', 'read'), limited][n - 1])
  expect(result.end.kind).toBe('max-tokens')
  expect(notices(result.events)).toHaveLength(2)
  expect(result.requests).toHaveLength(5)
})

it('uses the accepted plan receipt on recovery and removes creation tools from its closing request', async () => {
  const result = await run(n => [call('commit', create), limited, call('duplicate', create), text('已准备好。')][n - 1])
  expect(result.end.kind).toBe('completed')
  expect(result.calls).toEqual([create])
  expect(result.requests[2].tools ?? []).toEqual([])
  expect(JSON.stringify(result.requests[2].messages)).toContain('existing-plan')
})

it('never automatically continues ordinary chat or a user cancellation', async () => {
  const plain = await run(() => limited, { prompt: '解释一下周末的天气现象', mode: 'chat' })
  expect(plain.end.kind).toBe('max-tokens')
  expect(notices(plain.events)).toHaveLength(0)
  const stopped = await run(() => limited, { onEvent: (agent, event) => {
    if (event.type === 'assistant/chunk' && event.data.chunk.type === 'finish') agent.cancel({ kind: 'user' })
  } })
  expect(stopped.end.kind).toBe('aborted')
  expect(notices(stopped.events)).toHaveLength(0)
  expect(stopped.requests).toHaveLength(1)
})

function factoryPrompt(applied, mode='author') {
  return async (ctx, agent, prompt) => {
    let route, id, key
    const webServer = {register(spec) {
      if (spec.path.endsWith('/turn')) route = spec.handler
      return () => {}
    }}
    const off = registerAppFactory({on:ctx.on.bind(ctx),tools:ctx.tools,webServer}, {
      isTrustedRequest:()=>true, checkPrivate:()=>{}, readBody:req=>req.body,
    })
    ctx.on('dispose',off)
    const response = new EventEmitter()
    response.writeHead = (_status, headers) => { id = headers['x-app-turn'] }
    response.end = () => {}
    response.write = value => {
      const packet = JSON.parse(value)
      if (packet.ready) key = packet.key
      if (!packet.args) return
      applied.push(packet.args)
      const body = {op:'ack',id,key,requestId:packet.requestId,result:{saved:true}}
      void route({method:'POST',body},{writeHead(){},end(){}})
    }
    const context = {id:'project',title:'新应用',html:'',description:'',mode}
    await route({method:'POST',body:{op:'open',sessionId:agent.session.id,prompt,context}},response)
    return prompt+'\n<odyssey-app-turn id="'+id+'"/>'
  }
}

const factoryNotices = events => events.filter(event =>
  event.type === 'user/message' && event.data.source?.plugin === 'sherlock-app-factory-output-limit')
const cappedDraft = [{type:'tool-call-delta',index:0,id:'unfinished-save',name:'app_factory',
  argumentsDelta:'{"op":"save","html":"unsaved-fragment'}, {...finish('max-tokens'),replayState:{partial:'partial-draft'}}]

it('recovers an app draft in one human turn, omits exhausted reasoning, and continues from the saved HTML',async()=>{
  const applied=[], html='<!doctype html><button>开始游戏</button>'
  const thinking=[{type:'block-end',index:1,block:{type:'reasoning',text:'oversized-thought'.repeat(512)}},
    {type:'usage',usage:{outputTokens:16384}},...text('正在创建。','max-tokens')]
  const result=await run(n=>[thinking,call('saved','app_factory',{op:'save',html}),cappedDraft,
    call('edit','app_factory',{op:'patch',edits:[{find:'开始游戏',replace:'重新开始'}]}),text('草稿已保存。')][n-1],
    {prompt:'请创建一个打砖块游戏',mode:'conversation',preparePrompt:factoryPrompt(applied)})
  expect(result.end.kind).toBe('completed')
  expect(applied.map(action=>action.html)).toEqual([html,html.replace('开始游戏','重新开始')])
  expect(result.events.filter(e=>e.type==='turn/start')).toHaveLength(1)
  expect(result.events.filter(e=>e.type==='user/message'&&e.data.source?.kind==='user')).toHaveLength(1)
  expect(result.events.some(e=>e.type==='assistant/message'&&e.data.usage?.outputTokens===16384)).toBe(true)
  expect(factoryNotices(result.events)).toHaveLength(2)
  expect(JSON.stringify(result.requests.slice(1))).not.toMatch(/oversized-thought|unsaved-fragment|partial-draft/)
  expect(result.requests[3].messages.some(m=>m.source?.callId==='saved')).toBe(true)
  expect(JSON.stringify(result.requests[3].messages)).toContain(html)
  expect(result.requests.every(req=>req.maxTokens===16384 && req.model==='selected')).toBe(true)
})

it('stops after an unproductive app retry and never recovers cancelled or published-app turns',async()=>{
  const applied=[], options={prompt:'做一个小游戏',mode:'conversation',preparePrompt:factoryPrompt(applied)}
  const result=await run(()=>cappedDraft,options)
  expect(result.end.kind).toBe('max-tokens')
  expect(result.requests).toHaveLength(2)
  expect(factoryNotices(result.events)).toHaveLength(1)
  const cancelled=await run(()=>cappedDraft,{...options,onEvent:(agent,event)=>{
    if(event.type==='assistant/chunk' && event.data.chunk.type==='finish')agent.cancel({kind:'user'})
  }})
  expect(cancelled.end.kind).toBe('aborted')
  expect(factoryNotices(cancelled.events)).toHaveLength(0)
  const published=await run(()=>cappedDraft,{...options,preparePrompt:factoryPrompt(applied,'run')})
  expect(published.requests).toHaveLength(1)
  expect(factoryNotices(published.events)).toHaveLength(0)
  expect(applied).toEqual([])
})

it.each(['deepseek-v4.1-flash','kimi-k3.1-pro','glm-5.3'])('uses the hosted %s adapter budget for the first draft, recovery and final reply and honors explicit caps',async(model)=>{
  const options={prompt:'创建游戏',mode:'conversation',preparePrompt:factoryPrompt([]),adapterMaxTokens:null}
  const route={provider:'ework-ark',model}
  const generate=n=>[cappedDraft,call('save','app_factory',{op:'save',html:'<html>可玩草稿</html>'}),text('已保存')][n-1]
  const recovered=await run(generate,{...options,agentOptions:route})
  expect(recovered.end.kind).toBe('completed')
  expect(recovered.requests.map(r=>r.maxTokens)).toEqual([undefined,undefined,undefined])
  const headers=recovered.events.filter(e=>e.type==='request/header').map(e=>e.data.header)
  expect(headers.every(h=>h.config.maxTokens===undefined)).toBe(true)
  const explicit=await run(generate,{...options,agentOptions:{...route,maxTokens:2048}})
  expect(explicit.requests.map(r=>r.maxTokens)).toEqual([2048,2048,2048])
})
