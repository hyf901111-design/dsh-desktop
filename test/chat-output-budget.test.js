import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { Context } from '@deepseek-ai/cordis'
import LlmRuntime from '@deepseek-ai/dsh-llm'
import { ARK_PLAN_BASE, ARK_TEXT_MODELS } from '../services/hosted-ai/ark-catalog.js'
import { registerHostedAi, HOSTED_ARK_PROVIDER } from '../packages/dsh-research-task-runtime/hosted-ai.js'
const { patchDeepSeekOutputBudget, patchPiOutputBudget } = createRequire(import.meta.url)('../scripts/lib/direct-output-budget.mjs')

const msg = (text, role = 'user') => ({role, source:{kind:role === 'assistant' ? 'model' : 'user'}, content:[{type:'text', text}]})
function mockUpstream() {
  const requests = []
  vi.stubGlobal('fetch', async (url, opts) => {
    const body = JSON.parse(opts.body)
    requests.push(body)
    if (String(url).endsWith('/responses')) {
      const item = {type:'message',role:'assistant',id:'msg',content:[]}
      const frames = [
        {type:'response.output_item.added',output_index:0,item},
        {type:'response.content_part.added',output_index:0,content_index:0,part:{type:'output_text',text:''}},
        {type:'response.output_text.delta',output_index:0,content_index:0,delta:'OK'},
        {type:'response.output_item.done',output_index:0,item:{...item,content:[{type:'output_text',text:'OK'}]}},
        {type:'response.completed',response:{id:'example',status:'completed',output:[]}}
      ]
      return new Response(frames.map(event => 'data: '+JSON.stringify(event)+'\n\n').join('')+'data: [DONE]\n\n',
        {headers:{'content-type':'text/event-stream'}})
    }
    if (body.messages?.[0]?.content === 'actual-context-rejection') {
      return Response.json({error:{code:'CONTEXT_WINDOW_EXCEEDED', message:'当前对话已达到模型的上下文上限。'}},{status:400})
    }
    const reason = body.messages?.[0]?.content === 'actual-output-limit' ? 'length' : 'stop'
    const frame = {id:'example',model:body.model,choices:[{index:0,delta:{content:'OK'},finish_reason:reason}]}
    return new Response('data: '+JSON.stringify(frame)+'\n\ndata: [DONE]\n\n', {headers:{'content-type':'text/event-stream'}})
  })
  return requests
}
async function dispatch(llm, route, messages = [msg('你好')]) {
  const prepared = await llm.prepareCall(route)
  const events = []
  for await (const chunk of prepared.stream({...prepared.config,messages})) events.push(chunk)
  expect(events.at(-1), JSON.stringify(events.at(-1))).toMatchObject({type:'finish',reason:{kind:'stop'}})
  return prepared.config
}
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })

it('sends the negotiated default through prepared hosted calls on all models, including old gateways and long conversations', async () => {
  const ctx = new Context(), requests = mockUpstream()
  new LlmRuntime(ctx)
  let models = ARK_TEXT_MODELS
  const service = registerHostedAi(ctx, {
    request:async () => Response.json({models,image:false,generation:1}),
    bridge:JSON.stringify({url:'http://127.0.0.1:6789/fund-research',token:'a'.repeat(64)})
  })
  try {
    await service.refresh()
    for (const model of models) {
      const route = {provider:HOSTED_ARK_PROVIDER,model:model.id}
      const normal = await dispatch(ctx.llm, route)
      expect(normal.maxTokens).toBeUndefined()
      const wire = requests.at(-1)
      expect(wire.max_completion_tokens).toBeUndefined()
      if (model.id === 'kimi-k3.1-pro') {
        const short = wire.max_tokens
        expect(short).toBeGreaterThan(1_010_000)
        expect(short).toBeLessThan(model.contextWindow)
        await dispatch(ctx.llm, route, [msg('前文'),msg('a'.repeat(120000),'assistant'),msg('继续')])
        expect(requests.at(-1).max_tokens).toBeLessThan(short - 28000)
        expect(requests.at(-1).max_tokens).toBeGreaterThan(900000)
      } else expect(wire.max_tokens).toBe(model.maxOutputTokens)
      await dispatch(ctx.llm, {...route, maxTokens:384})
      expect(requests.at(-1).max_tokens).toBe(384)
    }
    const route = {provider:HOSTED_ARK_PROVIDER,model:'glm-5.3'}
    await dispatch(ctx.llm, {...route, maxTokens:2_000_000})
    expect(requests.at(-1).max_tokens).toBe(128000)
    for (const [text, expected] of [
      ['actual-output-limit',{kind:'max-tokens'}], ['actual-context-rejection',{kind:'error',failure:{code:'CONTEXT_WINDOW_EXCEEDED'}}]
    ]) {
      const prepared = await ctx.llm.prepareCall(route)
      const events = []
      for await (const event of prepared.stream({...prepared.config,messages:[msg(text)]})) events.push(event)
      expect(events.at(-1).reason).toMatchObject(expected)
    }
    models = [{id:route.model,name:'GLM',contextWindow:1024000}]
    await service.refresh()
    await dispatch(ctx.llm, route)
    expect(requests.at(-1).max_tokens).toBe(32768)
  } finally { service.dispose(); await ctx.fiber.dispose() }
})

let folder, deepSeek, pi
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(),'direct-output-budget-'))
  await symlink(join(process.cwd(),'node_modules'), join(folder,'node_modules'), 'dir')
  async function adapter(pkg, patch) {
    const raw = await readFile('node_modules/@deepseek-ai/'+pkg+'/lib/index.js','utf8')
    const source = patch(raw)
    expect(patch(source)).toBe(source)
    const file = join(folder,pkg+'.mjs')
    await writeFile(file,source)
    return import(pathToFileURL(file).href)
  }
  deepSeek = await adapter('dsh-llm-deepseek', patchDeepSeekOutputBudget)
  pi = await adapter('dsh-llm-pi-ai', patchPiOutputBudget)
})
afterAll(async () => { if (folder) await rm(folder,{recursive:true,force:true}) })

it('negotiates official direct DeepSeek V4 on the outgoing request and respects explicit, custom and remaining-context limits',async () => {
  const ctx = new Context(), requests = mockUpstream()
  new LlmRuntime(ctx)
  let settings = {}
  const sdk = new deepSeek.DeepSeekAdapter({options:() => deepSeek.resolveAdapterOptions(deepSeek.Config(settings)),
    resolveApiKey:async ()=>'synthetic-key', resolveUserId:()=>undefined})
  ctx.llm.registerAdapter(['deepseek-official'],sdk)
  const route = {provider:'deepseek-official',model:'deepseek-v4-flash'}
  try {
    for (const model of ['deepseek-v4-flash','deepseek-v4-pro','deepseek-flash']) {
      await dispatch(ctx.llm,{...route,model})
      expect(requests.at(-1).max_tokens).toBe(384000)
    }
    await dispatch(ctx.llm,{...route,maxTokens:512})
    expect(requests.at(-1).max_tokens).toBe(512)
    await dispatch(ctx.llm,{...route,maxTokens:1_000_000})
    expect(requests.at(-1).max_tokens).toBe(384000)
    settings = {maxTokens:256000}
    await dispatch(ctx.llm,route)
    expect(requests.at(-1).max_tokens).toBe(256000)
    settings = {baseURL:'https://example.invalid/v1'}
    await dispatch(ctx.llm,route)
    expect(requests.at(-1).max_tokens).toBe(256000)
    settings = {models:[{id:route.model,contextWindow:10000,maxTokens:2500}]}
    await dispatch(ctx.llm,route,[msg('hello'),msg('a'.repeat(26000),'assistant'),msg('go')])
    expect(requests.at(-1).max_tokens).toBeGreaterThan(500)
    expect(requests.at(-1).max_tokens).toBeLessThan(1500)
  } finally { await ctx.fiber.dispose() }
})

it('uses configured direct Pi profiles with each protocol’s native limit field and keeps the unknown-model fallback', async () => {
  const ctx = new Context(), requests = mockUpstream()
  new LlmRuntime(ctx)
  vi.stubEnv('SHERLOCK_TEST_TOKEN_BUDGET','synthetic-key')
  const connection = {baseURL:'https://example.invalid/v1',apiKeyEnv:'SHERLOCK_TEST_TOKEN_BUDGET',defaultContextWindow:200000}
  pi.apply(ctx,{providers:{
    answers:{...connection,api:'openai-responses',models:[{id:'specific',maxTokens:60000}]},
    chat:{...connection,api:'openai-completions',models:[{id:'custom',maxTokens:48000},{id:'unknown'}],
      compat:{maxTokensField:'max_completion_tokens'}}
  }})
  try {
    const answers = {provider:'answers',model:'specific'}
    await dispatch(ctx.llm,answers)
    expect(requests.at(-1).max_output_tokens).toBe(60000)
    expect(requests.at(-1).max_tokens).toBeUndefined()
    await dispatch(ctx.llm,{...answers,maxTokens:512})
    expect(requests.at(-1).max_output_tokens).toBe(512)
    await dispatch(ctx.llm,{provider:'chat',model:'custom',maxTokens:2000000})
    expect(requests.at(-1).max_completion_tokens).toBe(48000)
    expect(requests.at(-1).max_tokens).toBeUndefined()
    await dispatch(ctx.llm,{provider:'chat',model:'unknown'})
    expect(requests.at(-1).max_completion_tokens).toBe(32768)
  } finally { await ctx.fiber.dispose() }
})

it('recognizes the official Agent Plan and DeepSeek endpoints in manually configured direct routes',async () => {
  const ctx = new Context(), requests = mockUpstream()
  new LlmRuntime(ctx)
  vi.stubEnv('SHERLOCK_TEST_TOKEN_BUDGET','synthetic-key')
  const manual = {api:'openai-completions', apiKeyEnv:'SHERLOCK_TEST_TOKEN_BUDGET'}
  const models = ARK_TEXT_MODELS.map(({id})=>({id}))
  pi.apply(ctx,pi.Config({providers:{
    ark:{...manual,baseURL:ARK_PLAN_BASE+'/',models},
    personal:{...manual,baseURL:ARK_PLAN_BASE,defaultContextWindow:120000,defaultMaxTokens:15555,models:[{id:'kimi-k3.1-pro'}]},
    thirdParty:{...manual,baseURL:'https://proxy.example/api/plan/v3',models:[{id:'kimi-k3.1-pro'}]},
    deepseekCustom:{...manual,baseURL:'https://api.deepseek.com/v1',models:[{id:'deepseek-flash'}]}
  }}))
  try {
    for (const {id,maxOutputTokens} of ARK_TEXT_MODELS) {
      await dispatch(ctx.llm,{provider:'ark',model:id})
      const body = requests.at(-1)
      if (id === 'kimi-k3.1-pro') expect(body.max_tokens).toBeGreaterThan(1_010_000)
      else expect(body.max_tokens).toBe(maxOutputTokens)
      expect(body.max_completion_tokens).toBeUndefined()
    }
    await dispatch(ctx.llm,{provider:'personal',model:'kimi-k3.1-pro'})
    expect(requests.at(-1).max_tokens).toBe(15555)
    await dispatch(ctx.llm,{provider:'thirdParty',model:'kimi-k3.1-pro'})
    expect(requests.at(-1).max_completion_tokens).toBe(32768)
    await dispatch(ctx.llm,{provider:'deepseekCustom',model:'deepseek-flash'})
    expect(requests.at(-1).max_tokens).toBe(384000)
  } finally { await ctx.fiber.dispose() }
})
