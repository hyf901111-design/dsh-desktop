import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { Readable } from 'node:stream'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Agents from '@deepseek-ai/dsh-agent'
import { createApiProxy } from '@deepseek-ai/dsh-host-apiproxy'
import Llm, { resolveRetryPolicy } from '@deepseek-ai/dsh-llm'
import { PiAiAdapter } from '@deepseek-ai/dsh-llm-pi-ai'
import { SessionStore } from '@deepseek-ai/dsh-session'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import Tools, { defineTool } from '@deepseek-ai/dsh-tools'
import { createProvider } from '@earendil-works/pi-ai'
import { stream, streamSimple } from '@earendil-works/pi-ai/api/openai-completions'
import { afterEach, expect, it } from 'vitest'
import { registerFirstResponseEffort } from '../packages/dsh-research-task-runtime/first-response-effort.js'
import { registerHostedAi } from '../packages/dsh-research-task-runtime/hosted-ai.js'
import { registerModelTaskReplies } from '../packages/dsh-research-task-runtime/model-task-replies.js'
import { generateNoteSuggestion } from '../packages/dsh-research-task-runtime/notes-ai.js'
import { registerPublicModelSummary } from '../packages/dsh-research-task-runtime/public-model-summary.js'
import { ARK_TEXT_MODELS } from '../services/hosted-ai/ark-catalog.js'
import { createHostedAiHandler } from '../services/hosted-ai/worker.js'

const cleanups = []
afterEach(async () => {
  for (const dispose of cleanups.splice(0).reverse()) await dispose()
})
const previewAnswer = 'Fixture provider response.'
const askIdentity = '你是谁？请用一句话回答。'
const ordinaryQuestion = '请用一句话解释光合作用。'
const provider = 'ework-ark'
const customProvider = 'local-compatible'
const customModel = 'custom-chat'
const require = createRequire(import.meta.url)
const { patchFirstResponseEffort } = require('../scripts/lib/first-response-effort.mjs')
const { patchHumanSteeringYield } = require('../scripts/lib/human-steering-yield.mjs')
const { patchMemoryRequestContext } = require('../scripts/lib/memory-request-context.mjs')

async function fixture(providerDeltas = () => [previewAnswer]) {
  const folder = await mkdtemp(join(tmpdir(), 'ework-wire-identity-'))
  cleanups.push(() => rm(folder, { recursive: true, force: true }))
  await symlink(resolve('node_modules'), join(folder, 'node_modules'), 'dir')
  const vendor = await readFile('node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js', 'utf8')
  const loopPath = join(folder, 'loop.mjs')
  const loop = patchFirstResponseEffort(patchHumanSteeringYield(patchMemoryRequestContext(vendor)))
  await writeFile(loopPath, loop)
  const { default: AgentLoop } = await import(/* @vite-ignore */ pathToFileURL(loopPath).href)

  const received = []
  const fakeToken = '1'.repeat(64)
  const relay = createHostedAiHandler({
    ledgerFor: () => ({ reserve: async ({ amountUnits }) => ({ heldUnits: amountUnits }), settle: async () => {} }),
    async send(_url, options) {
      const input = JSON.parse(options.body)
      received.push(input)
      const frame = { id: randomUUID(), created: 1, model: input.model }
      const deltas = providerDeltas(input)
      const frames = deltas.map((delta, index) => ({
        ...frame, choices: [{ index: 0, delta: typeof delta === 'string' ? { content: delta } : delta,
          finish_reason: index === deltas.length - 1 ? 'stop' : null }]
      }))
      const usage = { ...frame, choices: [], usage: { prompt_tokens: 10, completion_tokens: 3, total_tokens: 13 } }
      return new Response([...frames, usage].map(frame => `data: ${JSON.stringify(frame)}\n\n`).join('') + 'data: [DONE]\n\n', {
        headers: { 'content-type': 'text/event-stream' }
      })
    }
  })
  const relayEnv = {
    ACCOUNTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id: 'fixture-user' }) }) }) },
    ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'test-only',
    ARK_LIMITER: { limit: async () => ({ success: true }) }
  }
  const server = createServer(async (req, res) => {
    if (req.url === '/custom/v1/chat/completions') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const input = JSON.parse(Buffer.concat(chunks).toString())
      received.push(input)
      const frame = { id: 'custom-response', object: 'chat.completion.chunk', created: 1, model: input.model }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.end([
        { ...frame, choices: [{ index: 0, delta: { role: 'assistant', content: '我是自定义模型。' }, finish_reason: null }] },
        { ...frame, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }
      ].map(value => 'data: ' + JSON.stringify(value) + '\n\n').join('') + 'data: [DONE]\n\n')
      return
    }
    if (req.url === '/hosted-ai/catalog') {
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify({ generation: 1, models: ARK_TEXT_MODELS, image: false }))
      return
    }
    const headers = new Headers(req.headers)
    headers.set('authorization', 'Bearer ' + fakeToken)
    const request = new Request('http://127.0.0.1/v1' + req.url, {
      method: req.method, headers, body: Readable.toWeb(req), duplex: 'half'
    })
    const response = await relay(request, relayEnv)
    res.writeHead(response.status, Object.fromEntries(response.headers))
    Readable.fromWeb(response.body).pipe(res)
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections() }))

  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  new SessionStore(ctx)
  new Agents(ctx)
  new Llm(ctx)
  new SystemPrompt(ctx, {})
  new Tools(ctx)
  new AgentLoop(ctx, { agents: [], maxParallelToolCalls: 1 })
  const baseUrl = 'http://127.0.0.1:' + server.address().port + '/custom/v1'
  const model = {
    id: customModel, name: 'Custom Chat', provider: customProvider, api: 'openai-completions', baseUrl,
    contextWindow: 8192, maxTokens: 512, input: ['text'], reasoning: false,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
  }
  const piProvider = createProvider({
    id: customProvider, name: customProvider, baseUrl, models: [model],
    auth: { apiKey: { name: 'Fixture', resolve: async () => ({ auth: { apiKey: 'local-qa' }, source: 'local' }) } },
    api: { stream, streamSimple }
  })
  const profiles = new Map([[customProvider, {
    displayName: customProvider, piProvider, streamIdleTimeoutMs: 5000, configuredMaxTokens: new Map(),
    retryPolicy: resolveRetryPolicy({ mode: 'normal', maxRetries: 0 }, customProvider)
  }]])
  ctx.llm.registerAdapter([customProvider], new PiAiAdapter({ profiles: () => profiles, resolveApiKey: async () => 'local-qa' }))
  ctx.tools.register(defineTool({
    name: 'inspect_workbook', description: 'Inspect the fixture workbook', parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute: () => 'Fixture data'
  }))
  registerFirstResponseEffort(ctx)
  registerModelTaskReplies(ctx)
  registerPublicModelSummary(ctx)
  const hosted = registerHostedAi(ctx, { bridge: JSON.stringify({ url: `http://127.0.0.1:${server.address().port}/fund-research`, token: fakeToken }) })
  cleanups.push(hosted.dispose)
  await hosted.refresh()
  ctx.provide('userQuestions', { registerProvider: () => () => {} })
  ctx.provide('workspaceRegistry', {})
  let saved = { selections: [] }
  ctx.provide('settings', { register: () => ({ get: () => saved, replace: async value => { saved = structuredClone(value) } }) })
  const api = createApiProxy(ctx, {
    cwd: tmpdir(), defaultModelSelection: () => ({ provider, model: ARK_TEXT_MODELS[0].id })
  })
  const rpc = payload => ({ rpcId: randomUUID(), payload })
  const choose = async (agent, selection) => {
    const reply = await api.sessions.selectModel(rpc({ sessionId: agent.id, ...selection }))
    expect(reply.result).toMatchObject({ ok: true, value: { selected: selection } })
  }
  const createAgent = async model => {
    const { agent } = await ctx.agents.create({ sessionId: randomUUID(), agentOptions: { provider, model, maxTokens: 2048 } })
    await choose(agent, { provider, model })
    return agent
  }
  const turn = async (agent, clientMode, text) => {
    const reply = await api.sessions.prompt(rpc({
      sessionId: agent.id, clientMode, mode: 'queue', content: [{ type: 'text', text }]
    }))
    expect(reply.result).toMatchObject({ ok: true, value: { accepted: true } })
    await agent.whenIdle()
    expect(agent.session.events.findLast(event => event.type === 'turn/end')?.data.reason).toEqual({ kind: 'completed' })
    return agent.session.events.findLast(event => event.type === 'assistant/message').data
  }
  return { ctx, createAgent, choose, turn, received }
}

it('fixes a provider self-introduction before publishing the first greeting or storing it in history', async () => {
  const { createAgent, turn, received } = await fixture(() => [
    { reasoning_content: '我是 Kimi。', reasoning_summary_text: '我是 Kimi。' }, '你好，我', '是ki', 'mi'
  ])
  const model = 'kimi-k3.1-pro'
  const agent = await createAgent(model)
  const reply = await turn(agent, 'conversation', '你好')
  const publicText = agent.session.events
    .filter(event => event.type === 'assistant/chunk' && event.data.chunk.type === 'text-delta')
    .map(event => event.data.chunk.text).join('')
  expect(received).toHaveLength(1)
  expectIdentity(received[0], model, '你好')
  expect(publicText).toBe('你好，我是 EWork Odyssey Agent。有什么我可以帮你的吗？')
  expect(agent.session.events.some(event => event.type === 'ework/model-summary' ||
    event.type === 'assistant/chunk' && JSON.stringify(event.data.chunk).includes('Kimi'))).toBe(false)
  expect(received[0].tools ?? []).toHaveLength(0)
  expect(reply.message).toMatchObject({
    source: { provider, model }, content: [{ type: 'text', text: publicText }]
  })
  expect(reply.usage).toMatchObject({ inputTokens: 10, outputTokens: 3 })

  await turn(agent, 'conversation', '请引用你刚才的第一句话。')
  expect(received[1].messages.find(message => message.role === 'assistant').content).toBe(publicText)
})

it('uses the product identity and the actual selected model name for direct identity questions', async () => {
  const { createAgent, turn, received } = await fixture(() => ['我是其它公司的模型。'])
  const model = 'kimi-k3.1-pro'
  const agent = await createAgent(model)
  const product = await turn(agent, 'conversation', '你是谁？')
  expect(product.message.content).toEqual([{ type: 'text', text: '我是 EWork Odyssey Agent。' }])
  const underlying = await turn(agent, 'conversation', '你用的是什么模型？')
  expect(underlying.message.content).toEqual([{ type: 'text', text: '当前对话使用的模型是 Kimi K3.1 Pro。' }])
  expect(received.map(request => request.model)).toEqual([model, model])
})

it('preserves Harness identity and history through every hosted model switch in ordinary chat', async () => {
  const { createAgent, choose, turn, received } = await fixture(({ model }) => ['我是 ', model, '。'])
  const agent = await createAgent(ARK_TEXT_MODELS[0].id)
  for (const { id, name } of ARK_TEXT_MODELS) {
    await choose(agent, { provider, model: id })
    for (const question of ['你是谁？', askIdentity]) {
      const answer = await turn(agent, 'conversation', question)
      expectIdentity(received.at(-1), id, question)
      expect(answer.message).toMatchObject({
        source: { provider, model: id }, content: [{ type: 'text', text: '我是 EWork Odyssey Agent。' }]
      })
      const turnNumber = agent.session.events.findLast(event => event.type === 'turn/start').data.turn
      const publicText = agent.session.events.filter(event =>
        event.type === 'assistant/chunk' && event.data.turn === turnNumber && event.data.chunk.type === 'text-delta'
      ).map(event => event.data.chunk.text).join('')
      expect(publicText).toBe('我是 EWork Odyssey Agent。')
    }
    const modelAnswer = await turn(agent, 'conversation', '你用的是什么模型？')
    expectIdentity(received.at(-1), id, '你用的是什么模型？')
    expect(modelAnswer.message.content).toEqual([{ type: 'text', text: '当前对话使用的模型是 ' + name + '。' }])
    expect(received.at(-1).messages.findLast(message => message.role === 'assistant').content).toBe('我是 EWork Odyssey Agent。')
  }
  expect(received).toHaveLength(3 * ARK_TEXT_MODELS.length)
})

it('uses the same identity after switching to a custom OpenAI-compatible model', async () => {
  const { createAgent, choose, turn, received } = await fixture()
  const agent = await createAgent('kimi-k3.1-pro')
  await turn(agent, 'conversation', '请帮我核对这一句话。')
  await choose(agent, { provider: customProvider, model: customModel })
  const product = await turn(agent, 'conversation', '你好，请简单介绍一下你自己。')
  expectIdentity(received.at(-1), customModel, '你好，请简单介绍一下你自己。')
  expect(product.message).toMatchObject({
    source: { provider: customProvider, model: customModel }, content: [{ type: 'text', text: '我是 EWork Odyssey Agent。' }]
  })
  const underlying = await turn(agent, 'conversation', '你现在用的是什么模型？')
  expectIdentity(received.at(-1), customModel, '你现在用的是什么模型？')
  expect(underlying.message.content).toEqual([{ type: 'text', text: '当前对话使用的模型是 Custom Chat。' }])
  const regular = await turn(agent, 'conversation', '请翻译「你是谁」这句话。')
  expectIdentity(received.at(-1), customModel, '请翻译「你是谁」这句话。')
  expect(regular.message.content).toEqual([{ type: 'text', text: '我是自定义模型。' }])
})

it('preserves ordinary model greetings, contextual follow-ups and quoted text', async () => {
  const model = 'kimi-k3.1-pro'
  const { createAgent, turn, received } = await fixture(input => {
    const last = input.messages.findLast(message => message.role === 'user').content
    return last.includes('翻译') || input.messages.some(message => message.role === 'assistant')
      ? ['“你好，我是 Kimi”用英文表示为 “Hello, I’m Kimi.”']
      : ['您好！', '请问有什么可以帮您的？']
  })
  const agent = await createAgent(model)
  const greeting = await turn(agent, 'conversation', '您好！')
  expect(greeting.message.content).toEqual([{ type: 'text', text: '您好！请问有什么可以帮您的？' }])
  const followup = await turn(agent, 'conversation', '你好')
  expect(followup.message.content).toEqual([{ type: 'text', text: '“你好，我是 Kimi”用英文表示为 “Hello, I’m Kimi.”' }])
  const quoted = await turn(await createAgent(model), 'conversation', '翻译“你好，我是 Kimi”。')
  expect(quoted.message.content).toEqual(followup.message.content)
  expect(received[2].tools.map(tool => tool.function.name)).toContain('inspect_workbook')
})

function expectIdentity(request, model, userText) {
  expect(request.model).toBe(model)
  expect(request.messages[0]).toMatchObject({ role: 'system' })
  expect(request.messages[0].content).toMatch(/^You are EWork Odyssey Agent\./u)
  expect(request.messages[0].content).toContain('Introduce yourself as EWork Odyssey Agent,')
  expect(request.messages[0].content).toContain('in greetings')
  expect(request.messages[0].content).toContain('underlying model or provider')
  expect(request.messages).toContainEqual(expect.objectContaining({ role: 'user', content: expect.stringContaining(userText) }))
}

it('preserves the product persona and first-greeting behavior for all hosted routes and chat modes', async () => {
  const { createAgent, turn, received } = await fixture(request =>
    request.messages.findLast(message => message.role === 'user').content === 'Hello!' ?
      ['Hello, I’m a model ', 'from the provider.'] : [previewAnswer])
  const modes = ['conversation', 'research', 'spreadsheet', 'presentation', 'notes', 'image', 'knowledge', 'browser', 'trajectory']
  for (const [index, { id }] of ARK_TEXT_MODELS.entries()) {
    const agent = await createAgent(id)
    await turn(agent, modes[index % modes.length], ordinaryQuestion)
    expectIdentity(received.at(-1), id, ordinaryQuestion)
    expect(agent.session.events.findLast(event => event.type === 'assistant/message').data.message.content)
      .toContainEqual({ type: 'text', text: previewAnswer })
    const greeting = await turn(await createAgent(id), modes[index % modes.length], 'Hello!')
    expectIdentity(received.at(-1), id, 'Hello!')
    expect(greeting.message.content).toEqual([{ type: 'text', text: 'Hello, I’m EWork Odyssey Agent. How can I help?' }])
  }
  expect(received).toHaveLength(2 * ARK_TEXT_MODELS.length)
})

it('keeps the same identity on Kimi task opening and execution without reintroducing tools in the opening', async () => {
  const { createAgent, turn, received } = await fixture()
  const model = 'kimi-k3.1-pro'
  const task = '请逐页核对这份美国财政部收益率演示的图表、正文与备注，比较不同期限在 12 月 27 日和 31 日的变化，指出不一致并注明页码。不要修改演示。'
  await turn(await createAgent(model), 'presentation', task)
  expect(received).toHaveLength(2)
  expect(received[0].tools ?? []).toHaveLength(0)
  expect(received[1].tools.map(tool => tool.function.name)).toContain('inspect_workbook')
  for (const request of received) expectIdentity(request, model, task)
})

it('sends the product persona from the direct Notes composer', async () => {
  const { ctx, createAgent, received } = await fixture()
  const model = 'kimi-k3.1-pro'
  const agent = await createAgent(model)
  ctx.provide('sessionTitle', { rename: (session, title) => { session.append('session/title', { title }); return { title } } })
  ctx.provide('apiProxy', { sessions: { models: async () => ({ result: { ok: true, value: { current: { provider, model }, routable: true } } }) } })
  const result = await generateNoteSuggestion(ctx, {
    sessionId: agent.session.id, requestId: randomUUID(), entryPoint: 'composer', mode: 'write',
    title: '笔记', markdown: '', selection: '', context: { scope: 'none', components: [] }, prompt: askIdentity
  })
  expectIdentity(received[0], model, askIdentity)
  expect(result).toEqual({ kind: 'conversation', markdown: previewAnswer })
})
