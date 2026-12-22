import { describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isTrustedRequest } from '../packages/dsh-research-task-runtime/index.js'
import { requestedVideo, videoOptions } from '../packages/dsh-research-task-runtime/seedance-profile.js'
import { seedanceProvider } from '../packages/dsh-research-task-runtime/seedance-provider.js'
import { registerHostedAi } from '../packages/dsh-research-task-runtime/hosted-ai.js'
import { registerVideoGenerationTool } from '../packages/dsh-research-task-runtime/video-generation-tool.js'
import { clientModeTurn, disallowedModeTool, routeModeTools } from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import { AiQuotaError } from '../services/accounts/ai-quota.js'
import { createHostedAiHandler } from '../services/hosted-ai/worker.js'

const videoBrief = '生成一段 12 秒的竖屏视频，720p，静音'
const humanMessage = (id, text, clientMode = 'conversation') => ({
  id, role: 'user', source: { kind: 'user', clientMode }, content: [{ type: 'text', text }]
})
const userEvent = message => ({ type: 'user/message', data: message })

describe('Seedance intent and settings', () => {
  it.each([
    '生成一段 8 秒的竖屏视频，720p，静音',
    '把这张图片做成一个宣传短片',
    '请制作一条产品介绍视频',
    '做一个视频介绍我的应用',
    'Create a video showing how the app works',
    '生成一个 10 秒的多视角滑雪视频，无字幕',
    'Create a 5-second video of a cat in the rain'
  ])('admits generation from %s', prompt => expect(requestedVideo(prompt)).toBe(true))

  it.each([
    '写一个生成视频的提示词',
    '怎么用 Seedance 生成视频？',
    '制作视频剪辑应用',
    '从指定的 YouTube 视频制作一段双语字幕精华短片',
    '制作20分钟双语字幕精华视频',
    '请生成一张视频封面',
    '帮我接入 Seedance 视频生成模型',
    '先不生成视频，只讨论方案',
    '想生成视频，但现在不要生成视频',
    'Write a script for a video'
  ])('keeps discussion, apps and images out of video generation for %s', prompt =>
    expect(requestedVideo(prompt)).toBe(false))

  it('honors authored parameters and validates supported values', () => {
    expect(videoOptions({}, '生成一段8秒竖屏视频，480p，静音')).toEqual({
      duration: 8, ratio: '9:16', resolution: '480p', generate_audio: false
    })
    expect(videoOptions({ duration: 12, ratio: '1:1', generate_audio: true })).toMatchObject({
      duration: 12, ratio: '1:1', generate_audio: true
    })
    expect(() => videoOptions({}, '生成一段60秒的视频')).toThrow()
    expect(() => videoOptions({ ratio: '5:7' })).toThrow()
  })

  it('advertises and admits the video tool only for the current authored turn', () => {
    const tools = ['image_generate', 'video_generate'].map(name => ({ name }))
    const turn = (text, mode = 'conversation') => clientModeTurn({ events: [{
      type: 'user/message', data: { id: 'user', source: { kind: 'user', clientMode: mode }, content: [{ type: 'text', text }] }
    }] })
    const generate = turn('把这张图片制作成一段 8 秒的短视频', 'image')
    expect(routeModeTools({ tools }, generate).tools).toEqual([{ name: 'video_generate' }])
    expect(disallowedModeTool(generate, 'video_generate')).toBeUndefined()
    const advice = turn('请写一个生成视频的提示词')
    expect(routeModeTools({ tools }, advice).tools).toEqual([])
    expect(disallowedModeTool(advice, 'video_generate')).toBeTruthy()
  })

  it('keeps direct video generation in EWork and blocks fallback tools at execution', () => {
    const turn = clientModeTurn({ events: [{ type: 'user/message', data: {
      id: 'snowboarding', source: { kind: 'user', clientMode: 'conversation' },
      content: [{ type: 'text', text: '帮我生成一个10秒的视频，主题是大雪山，一个牛仔在滑雪，视频比例16:9' }]
    } }] })
    const alternatives = ['skill', 'bash', 'run_code', 'browser_use', 'spawn_agent']
    const tools = ['video_generate', ...alternatives].map(name => ({ name }))
    expect(routeModeTools({ tools }, turn).tools).toEqual([{ name: 'video_generate' }])
    for (const name of alternatives) expect(disallowedModeTool(turn, name)).toContain('EWork')
    expect(disallowedModeTool(turn, 'video_generate')).toBeUndefined()
  })

  it.each([
    ['there is no prior video', [], '缩短成5s吧'],
    ['the topic has changed', [videoBrief, '帮我缩短这段口播文案'], '缩短成5s吧'],
    ['the prior brief prohibited tools', [videoBrief + '。不要使用工具'], '缩短成5s吧'],
    ['the prior brief required offline work', [videoBrief + '。不要联网'], '缩短成5s吧'],
    ['the adjustment is a question', [videoBrief], '缩短成5s可以吗？'],
    ['the adjustment is quoted', [videoBrief], '「缩短成5s吧」']
  ])('does not expose the paid video tool when %s', (_case, previous, followup) => {
    const events = [...previous, followup].map((text, index) => userEvent(humanMessage(String(index), text)))
    const turn = clientModeTurn({ events })
    expect(routeModeTools({ tools: [{ name: 'video_generate' }] }, turn).tools).toEqual([])
    expect(disallowedModeTool(turn, 'video_generate')).toBeTruthy()
  })
})

it('routes a claimed 5-second follow-up back to Seedance after a quota rejection and saves the returned video', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'video-duration-followup-'))
  const mp4 = Buffer.from('000000186674797069736f6d00000000', 'hex')
  const imageData = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jtdsAAAAASUVORK5CYII='
  const ref = { attachmentId: 'cover', bytes: Buffer.from(imageData, 'base64').length, mediaType: 'image/png' }
  const initial = humanMessage('initial', videoBrief)
  initial.content.push({ type: 'image', attachment: ref })
  const followup = humanMessage('shorter', '缩短成5s吧')
  const session = { id: 'duration-followup', header: { cwd: directory },
    events: [{ type: 'turn/start', data: { turn: 1 } }, userEvent(initial)] }
  const agent = { id: session.id, session }
  const providerUrl = 'https://ark-acg-cn-beijing.tos-cn-beijing.volces.com/test.mp4'
  const taskId = 'cgt-duration-followup'
  const submitted = []
  const send = vi.fn(async (url, options) => {
    if (url === providerUrl) return new Response(mp4, { headers: { 'content-length': String(mp4.length) } })
    if (options.method === 'POST') {
      submitted.push(JSON.parse(options.body))
      return Response.json({ id: taskId })
    }
    return Response.json({ id: taskId, status: 'succeeded', usage: { completion_tokens: 50_000 },
      content: { video_url: providerUrl } })
  })
  const settle = vi.fn(async () => {})
  const ledger = {
    eligible: async () => true,
    async reserve({ amountUnits }) {
      if (amountUnits > 5_000_000_000) throw new AiQuotaError('AI_QUOTA_FIVE_HOUR', '本 5 小时可用额度不足', 429)
      return { duplicate: false }
    },
    settle
  }
  const worker = createHostedAiHandler({ send, ledgerFor: () => ledger })
  const env = {
    ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'test-key', ARK_ENABLE_SEEDANCE: 'true',
    ARK_LIMITER: { limit: async () => ({ success: true }) },
    ACCOUNTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id: 'account' }) }) }) }
  }
  const lifetime = new AbortController()
  const provider = seedanceProvider({
    base: 'https://local.invalid/v1/hosted-ai',
    request: (url, options) => worker(new Request(url, options), env),
    current: () => ({ key: '1'.repeat(64), video: true }), lifetime: lifetime.signal, delay: async () => {}
  })
  let tool, prepare
  const dispose = registerVideoGenerationTool({
    tools: { register(value) { tool = value; return () => {} } },
    on(_name, run) { prepare = run; return () => {} },
    systemPrompt: { context: () => () => {} },
    agents: new Map([[agent.id, agent]]),
    sessions: new Map([[session.id, session]]),
    get: name => ({
      sandboxPolicy: { resolve: () => ({ mode: 'workspace-write', workspaceRoot: directory, sessionId: session.id }) },
      attachments: { readImage: async image => ({ ref: image, data: Buffer.from(imageData, 'base64') }) }
    })[name]
  }, provider)
  const toolArgs = { prompt: 'A ball rolling along a quiet street', duration: 12, ratio: '16:9', resolution: '480p', generate_audio: true }
  try {
    await expect(tool.execute(toolArgs, { agent, callId: 'initial-call' })).rejects.toMatchObject({ code: 'AI_QUOTA_FIVE_HOUR' })
    expect(send).not.toHaveBeenCalled()

    const splice = (removedCount, inserted) => ({ type: 'agent/inbox/spliced', data: { target: 'next-turn', start: 0, removedCount, inserted } })
    session.events.push({ type: 'turn/end', data: { turn: 1 } }, splice(0, [followup]),
      { type: 'turn/start', data: { turn: 2 } }, splice(1, []))
    const tools = [{ name: 'video_generate' }, { name: 'financial_query' }]
    const turn = clientModeTurn(session)
    expect((await prepare({ agent }, async () => routeModeTools({ tools }, turn))).tools).toEqual([tools[0]])
    expect(disallowedModeTool(turn, 'financial_query')).toBeTruthy()
    expect(disallowedModeTool(turn, 'video_generate')).toBeUndefined()

    session.events.push(userEvent({ ...followup }))
    const video = await tool.execute(toolArgs, { agent, callId: 'followup-call' })
    expect(submitted).toEqual([expect.objectContaining({
      duration: 5, ratio: '9:16', resolution: '720p', generate_audio: false,
      content: [{ type: 'text', text: toolArgs.prompt }, { type: 'image_url', role: 'reference_image',
        image_url: { url: 'data:image/png;base64,' + imageData } }]
    })])
    expect(video).toMatchObject({ ok: true, video: { duration: 5, ratio: '9:16', resolution: '720p', generate_audio: false } })
    expect(await readFile(join(directory, video.video.path))).toEqual(mp4)
    expect(settle).toHaveBeenCalledTimes(1)
    expect((await prepare({ agent }, async () => routeModeTools({ tools }, clientModeTurn(session)))).tools).toEqual([])
  } finally {
    dispose()
    lifetime.abort()
    await rm(directory, { recursive: true, force: true })
  }
})

it('withholds the video tool and gives the service status when an older catalog has no video capability', async () => {
  const events = [{ type: 'user/message', data: { id: 'video-request', source: { kind: 'user', clientMode: 'conversation' },
    content: [{ type: 'text', text: '帮我生成一段10秒 16:9 的视频' }] } }]
  const agent = { id: 'agent', session: { id: 'session', events } }
  let context, prepare, tool
  const ctx = {
    tools: { register(value) { tool = value; return () => {} } },
    systemPrompt: { context(value) { context = value.text; return () => {} } },
    on(_name, run) { prepare = run; return () => {} },
    agents: { get: () => agent }
  }
  const reason = '当前 EWork 服务未向该账号开放 Seedance 视频生成。'
  const ready = vi.fn()
  const available = vi.fn(() => false)
  const dispose = registerVideoGenerationTool(ctx, { available, ready, unavailableReason: () => reason })
  try {
    const request = { tools: [{ name: 'video_generate' }, { name: 'other' }] }
    expect(await prepare({ agent }, async () => request)).toEqual({ tools: [{ name: 'other' }] })
    expect(context({ agent })).toContain(reason)
    await expect(tool.execute({ prompt: 'cowboy on a dairy cow' }, { agent })).rejects.toThrow(reason)
    available.mockReturnValue(true)
    expect(await prepare({ agent }, async () => request)).toBe(request)
  } finally { dispose() }
})

it.each([
  ['guest', { models: [], image: false }, 200, '请先登录 EWork'],
  ['inactive plan', { models: [], image: false, generation: 1 }, 200, '未获得 Seedance'],
  ['legacy service', { models: [{ id: 'model', name: 'Model', contextWindow: 8192 }], image: true, generation: 1 }, 200, '未向该账号开放'],
  ['service outage', { status: 'unavailable' }, 503, '暂时无法确认']
])('distinguishes the unavailable video capability for %s', async (_case, catalog, status, message) => {
  const hosted = registerHostedAi({ llm: { registerAdapter: () => () => {} } }, {
    bridge: JSON.stringify({ url: 'http://127.0.0.1:1234/fund-research', token: 'f'.repeat(64) }),
    request: async () => Response.json(catalog, { status })
  })
  try {
    await hosted.refresh()
    expect(hosted.video.available()).toBe(false)
    expect(hosted.video.unavailableReason()).toContain(message)
  } finally { hosted.dispose() }
})

it('carries a verified upstream reason through to the native tool error without resubmitting', async () => {
  const signal = new AbortController().signal
  const request = vi.fn().mockResolvedValueOnce(Response.json({ receipt: 'test-receipt' }, { status: 202 }))
    .mockResolvedValueOnce(Response.json({ error: { code: 'HOSTED_AI_VIDEO_FAILED', message: 'raw upstream diagnostic',
      videoFailure: { reason: 'invalidParameters', providerStatus: 'failed', providerCode: 'InvalidParameter.TaskTypeConstraint' } } }, { status: 422 }))
  const provider = seedanceProvider({ base: 'http://127.0.0.1', request, delay: async () => {},
    current: () => ({ key: 'fixture', video: true }), lifetime: signal })
  await expect(provider.capture()({ prompt: 'A ball rolling', references: [] }, { signal, assertCurrent: () => {} }))
    .rejects.toMatchObject({ code: 'HOSTED_AI_VIDEO_FAILED', message: '视频参数与方舟模型要求不匹配。（方舟错误码：InvalidParameter.TaskTypeConstraint）' })
  expect(request.mock.calls.map(([url]) => url)).toEqual(['http://127.0.0.1/videos', 'http://127.0.0.1/videos/status'])
})

it.each([
  [true, '生成一段 4 秒的视频', false, 1],
  [true, '你再试试生成视频', false, 1],
  [true, '生成一段 4 秒的视频，然后写发布文案', false, 0],
  [true, '生成一段 4 秒的视频', true, 0],
  [false, '生成一段 4 秒的视频', false, 0]
])('serves scoped progress and concludes only a successful standalone delivery (%s, %s, continue=%s)', async (succeeds, text, more, conclusions) => {
  const directory = await mkdtemp(join(tmpdir(), 'video-progress-'))
  const session = { id: 'session-one', header: { cwd: directory }, events: [{
    type: 'user/message', data: { id: 'message', source: { kind: 'user', clientMode: 'conversation' },
      content: [{ type: 'text', text }] }
  }] }
  const agent = { id: session.id, session }
  const entered = Promise.withResolvers()
  const finish = Promise.withResolvers()
  const mp4 = Buffer.from('000000186674797069736f6d00000000', 'hex')
  let tool, route, prepare, prompt
  const dispose = registerVideoGenerationTool({
    tools: { register(value) { tool = value; return () => {} } },
    webServer: { register(value) { route = value; return () => { route = undefined } } },
    on(_name, run) { prepare = run; return () => {} },
    systemPrompt: { context(value) { prompt = value.text; return () => {} } },
    agents: new Map([[agent.id, agent]]), sessions: new Map([[session.id, session]]),
    get: name => name === 'sandboxPolicy' ? { resolve: () => ({ mode: 'workspace-write', workspaceRoot: directory, sessionId: session.id }) } : undefined
  }, {
    available: () => true,
    capture: () => async (_input, { onProgress }) => {
      onProgress('queued')
      entered.resolve(onProgress)
      return finish.promise
    }
  }, { isTrustedRequest })
  const lookup = (sessionId = session.id, callId = 'call:sub', site = 'same-origin') => {
    const res = { writeHead(status) { this.status = status; return this }, end(body) { this.body = body ? JSON.parse(body) : null } }
    route.handler({ method: 'GET', url: route.path + '?' + new URLSearchParams({ sessionId, callId }),
      socket: { remoteAddress: '127.0.0.1' }, headers: { 'sec-fetch-site': site } }, res)
    return res
  }
  const concludeTurn = vi.fn()
  const run = tool.execute({ prompt: 'A ball rolling', continue_after_delivery: more }, { agent, callId: 'call:sub', concludeTurn })
  try {
    expect(lookup().body.progress.phase).toBe('preparing')
    const update = await Promise.race([entered.promise, run])
    const queued = lookup().body.progress
    expect(queued).toMatchObject({ phase: 'queued', startedAt: expect.any(Number) })
    expect(lookup('other-session').body.progress).toBeNull()
    expect(lookup(session.id, 'another-call').body.progress).toBeNull()
    expect(lookup(session.id, 'call:sub', 'cross-site').status).toBe(403)
    update('running')
    expect(lookup().body.progress).toEqual({ ...queued, phase: 'running' })
    if (succeeds) {
      finish.resolve(mp4)
      expect(await run).toMatchObject({ ok: true, video: { elapsedMs: expect.any(Number) } })
    } else {
      finish.reject(Error('方舟未能完成视频生成。'))
      await expect(run).rejects.toThrow('方舟未能完成视频生成。')
    }
    expect(concludeTurn).toHaveBeenCalledTimes(conclusions)
    expect(lookup().body.progress).toBeNull()
    const request = { tools: [{ name: 'video_generate' }] }
    expect((await prepare({ agent }, async () => request)).tools).toEqual([])
    expect(prompt({ agent })).toContain('已有工具结果')
    session.events.push({ type: 'turn/end' }, { type: 'turn/start', data: { turn: 2 } },
      { type: 'user/message', data: { ...session.events[0].data, id: 'retry' } })
    expect((await prepare({ agent }, async () => request)).tools).toEqual(request.tools)
  } finally {
    finish.resolve(mp4)
    await run.catch(() => {})
    dispose()
    await rm(directory, { recursive: true, force: true })
  }
})

it('submits one authenticated task, polls an account-bound receipt, meters it, and downloads MP4', async () => {
  const mp4 = Buffer.from('000000186674797069736f6d00000000', 'hex')
  const providerUrl = 'https://ark-acg-cn-beijing.tos-cn-beijing.volces.com/file.mp4?signature=fake'
  const task = 'cgt-test-1'
  const account = request => request.headers.get('authorization')?.endsWith('2') ? 'second' : 'first'
  const ids = new Set()
  const ledger = {
    eligible: vi.fn(async () => true),
    reserve: vi.fn(async ({ requestId }) => {
      const duplicate = ids.has(requestId)
      ids.add(requestId)
      return { duplicate }
    }),
    settle: vi.fn(async () => {})
  }
  let lookups = 0
  let terminal
  const send = vi.fn(async (url, options) => {
    if (url === providerUrl) {
      expect(options.headers).toBeUndefined()
      return new Response(mp4, { headers: { 'content-length': String(mp4.length) } })
    }
    expect(url).toMatch(/^https:\/\/ark\.cn-beijing\.volces\.com\/api\/plan\/v3\/contents\/generations\/tasks/)
    if (options.method === 'POST') {
      expect(JSON.parse(options.body)).toMatchObject({
        model: 'doubao-seedance-2.5', duration: 8, ratio: '9:16', resolution: '480p', generate_audio: false,
        content: [{ type: 'text', text: 'A ball rolls down a quiet street' }]
      })
      return Response.json({ id: task })
    }
    if (terminal) return Response.json({ id: task, ...terminal })
    if (++lookups === 1) return new Response(null, { status: 503 })
    return Response.json(lookups === 2 ? { id: task, status: 'queued' } : lookups === 3 ? { id: task, status: 'running' } :
      { id: task, status: 'succeeded', usage: { completion_tokens: 50_000 }, content: { video_url: providerUrl } })
  })
  const handler = createHostedAiHandler({ send, ledgerFor: () => ledger })
  const env = {
    ARK_HOSTED_MODE: 'authorized-agent-plan', ARK_AGENT_PLAN_KEY: 'test-key', ARK_ENABLE_SEEDANCE: 'true',
    ARK_LIMITER: { limit: async () => ({ success: true }) }
  }
  const fetchWorker = (request, enabled = true) => handler(request, {
    ...env, ARK_ENABLE_SEEDANCE: String(enabled),
    ACCOUNTS_DB: { prepare: () => ({ bind: () => ({ first: async () => ({ id: account(request) }) }) }) }
  })
  const post = (path, body, key = '1'.repeat(64), id = 'a'.repeat(64)) => new Request('https://local.invalid/v1/hosted-ai/' + path, {
    method: 'POST', body: JSON.stringify(body), headers: {
      'content-type': 'application/json', ...(key && { authorization: 'Bearer ' + key }), 'x-ework-request-id': id
    }
  })
  expect((await fetchWorker(post('videos', {}, ''))).status).toBe(401)
  expect((await fetchWorker(post('videos', {}), false)).status).toBe(403)
  expect((await fetchWorker(post('videos', { prompt: 'video', duration: 31 }))).status).toBe(400)
  expect(send).not.toHaveBeenCalled()

  const runtimeFetch = vi.fn(async (url, options) => {
    if (url.endsWith('/videos')) return fetchWorker(post('videos', JSON.parse(options.body)))
    const response = await fetchWorker(post('videos/status', JSON.parse(options.body)))
    const receipt = JSON.parse(options.body).receipt
    const crossAccount = await fetchWorker(post('videos/status', { receipt }, '2'.repeat(64)))
    expect(crossAccount.status).toBe(403)
    return response
  })
  const signal = new AbortController().signal
  const provider = seedanceProvider({ base: 'http://127.0.0.1/hosted-ai', request: runtimeFetch, delay: async () => {},
    current: () => ({ key: 'runtime-key.1', video: true }), lifetime: signal })
  const input = { prompt: 'A ball rolls down a quiet street', ...videoOptions({}, '做一段 8 秒竖屏 480p 静音短片'), references: [] }
  const onProgress = vi.fn()
  const result = await provider.capture()(input, { signal, requestId: 'a'.repeat(64), assertCurrent: () => {}, onProgress })
  expect(result).toEqual(mp4)
  expect(onProgress.mock.calls.flat()).toEqual(['submitted', 'queued', 'running', 'downloading'])
  expect(runtimeFetch).toHaveBeenCalledTimes(5)
  expect(ledger.settle).toHaveBeenCalledExactlyOnceWith({ userId: 'first', requestId: 'a'.repeat(64), actualUnits: 1_165_000_000 })
  expect((await fetchWorker(post('videos', input))).status).toBe(409)
  expect(send.mock.calls.filter(([, options]) => options.method === 'POST')).toHaveLength(1)

  terminal = { status: 'failed', error: { code: 'InvalidParameter.TaskTypeConstraint', message: 'upstream-private-body' } }
  const failedId = 'b'.repeat(64)
  const failedTask = await fetchWorker(post('videos', input, '1'.repeat(64), failedId))
  const { receipt } = await failedTask.json()
  const failed = await fetchWorker(post('videos/status', { receipt }))
  expect(failed.status).toBe(422)
  const failure = await failed.json()
  expect(failure.error).toMatchObject({ code: 'HOSTED_AI_VIDEO_FAILED',
    videoFailure: { reason: 'invalidParameters', providerStatus: 'failed', providerCode: 'InvalidParameter.TaskTypeConstraint' } })
  expect(JSON.stringify(failure)).not.toContain('upstream-private-body')
  expect(ledger.settle).toHaveBeenLastCalledWith({ userId: 'first', requestId: failedId, actualUnits: 0 })

  terminal = { status: 'expired' }
  const expired = await fetchWorker(post('videos/status', { receipt }))
  expect((await expired.json()).error.videoFailure).toEqual({ reason: 'expired', providerStatus: 'expired' })

  terminal = { status: 'unrecognized-phase' }
  expect((await fetchWorker(post('videos/status', { receipt }))).status).toBe(502)
})
