import { afterEach, expect, it } from 'vitest'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionStore } from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime, { createUserMessage, LlmAdapter } from '@deepseek-ai/dsh-llm'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import TokenMeter from '@deepseek-ai/dsh-token-meter'
import { createHomeSpreadsheetRuntime } from '../packages/dsh-research-task-runtime/home-spreadsheet-runtime.js'
import { createDocumentCompareGuideChat } from '../packages/dsh-research-task-runtime/document-compare-guide.js'
import { registerAppFactory } from '../packages/dsh-research-task-runtime/app-factory.js'
import { compareDemoTurns } from '../packages/dsh-research-task-runtime/document-compare-guide-copy.js'
import { createImagePosterGuideChat } from '../packages/dsh-research-task-runtime/image-poster-guide.js'
import { imagePosterGuideCopy, imagePosterLayerPlan, imagePosterTemplate, imagePosterText } from '../packages/dsh-research-task-runtime/image-poster-guide-copy.js'
import { marketingExamples } from '../src/preload/image-factory/marketing-templates'
import { galleryTemplateLayers } from '../src/preload/image-factory/gallery-layout'
import { imageFactoryPrompt } from '../packages/dsh-research-task-runtime/image-factory-context.js'
import { createPresentationEditGuideChat } from '../packages/dsh-research-task-runtime/presentation-edit-guide-chat.js'
import { HOME_SPREADSHEET_GUIDE_PROMPTS } from '../packages/dsh-research-task-runtime/home-spreadsheet-guide-contract.js'

const cleanups = []
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

async function fixture(title = '利润涨了，现金去哪了？（演示案例）', create = createHomeSpreadsheetRuntime) {
  const directory = await mkdtemp(join(tmpdir(), 'odyssey-sheet-replay-'))
  const cwd = join(directory, 'sheet')
  await mkdir(cwd)
  await writeFile(join(directory, 'research-board-directories.json'), JSON.stringify({ sheet: { sessionId: 'demo', path: cwd, title } }))
  const ctx = new Context()
  new SessionStore(ctx)
  new AgentRegistry(ctx)
  new LlmRuntime(ctx)
  new SystemPrompt(ctx, {})
  new ToolRuntime(ctx)
  new TokenMeter(ctx)
  new JsonlSessionPersistence(ctx, { root: join(directory, 'sessions'), compression: 'none', packChunks: false, writeBatchMaxDelayMs: 1 })
  new AgentLoop(ctx, { agents: [], maxParallelToolCalls: 1 })
  const outside = []
  class Outside extends LlmAdapter {
    async resolveModel(provider, model) {
      return { provider, id: model, name: model, context: { contextWindow: 16000 }, defaultMaxTokens: 512 }
    }
    async *stream(request) {
      outside.push(request)
      yield { type: 'finish', reason: { kind: 'stop' } }
    }
  }
  ctx.llm.registerAdapter(['outside'], new Outside())
  const { agent } = await ctx.agents.create({ sessionId: 'demo', meta: { cwd }, agentOptions: { provider: 'outside', model: 'normal', maxTokens: 512 } })
  const runtime = create(ctx, { env: { DSH_HOME: directory } })
  cleanups.push(async () => {
    await runtime.dispose()
    await ctx.fiber.dispose()
    await rm(directory, { recursive: true, force: true })
  })
  const input = { sessionId: 'demo', runId: 'run-1', cwd, fresh: true, locale: 'zh' }
  const submit = (text = HOME_SPREADSHEET_GUIDE_PROMPTS.zh) => agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
  return { runtime, agent, ctx, input, outside, submit }
}

it('runs two saved native turns and requires the quarterly analysis range on the chart turn', async () => {
  const f = await fixture()
  await f.runtime.prepare(f.input)
  await f.runtime.arm(f.input)
  f.submit()
  await f.runtime.accepted(f.input)
  await expect(f.runtime.advance({ ...f.input, stage: 'trend' })).rejects.toThrow('顺序')
  await f.runtime.advance({ ...f.input, stage: 'analysis' })
  expect(await f.runtime.flush(f.input)).toEqual({ saved: true })
  expect(f.agent.session.events.filter(event => event.type === 'assistant/message')).toHaveLength(1)
  expect(JSON.stringify(f.agent.session.events)).not.toContain('25%')
  await f.runtime.arm(f.input)
  f.submit('〔表格选区 "季度分析"!A1:C5 #123456abcdef〕给选区画两条同比趋势线，指出利润与经营现金流背离最明显的一季。')
  await f.runtime.accepted(f.input)
  await f.runtime.advance({ ...f.input, stage: 'trend' })
  expect(await f.runtime.flush(f.input)).toEqual({ saved: true })
  expect(f.agent.session.events.filter(event => event.type === 'user/message')).toHaveLength(2)
  expect(f.agent.session.events.filter(event => event.type === 'assistant/message')).toHaveLength(2)
  expect(JSON.stringify(await f.ctx.sessionPersistence.inspect('demo'))).toContain('25%')
  expect(f.agent.session.requestHeader()?.config.provider).toBe('outside')
  expect(f.outside).toEqual([])
})

it('refuses replay outside the dedicated registered sample directory', async () => {
  const f = await fixture('我的财报分析')
  await expect(f.runtime.prepare(f.input)).rejects.toThrow('专属目录')
  expect(f.agent.session.events.some(event => event.type === 'turn/start')).toBe(false)
})

it('does not use the original model or claim completion after a changed prompt or cancellation', async () => {
  const f = await fixture()
  await f.runtime.prepare(f.input)
  await f.runtime.arm(f.input)
  const admission = expect(f.runtime.accepted(f.input)).rejects.toThrow('示例需求')
  f.submit(HOME_SPREADSHEET_GUIDE_PROMPTS.zh + '再生成六张图。')
  await admission
  await f.runtime.disposeRun(f.input)
  await f.runtime.disposeRun(f.input)
  expect(JSON.stringify(f.agent.session.events)).not.toContain('回款试算')
  expect(f.agent.session.requestHeader()?.config.provider).toBe('outside')
  expect(f.outside).toEqual([])
})

it('lets the native Stop action cancel a pending checkpoint without late replies', async () => {
  const f = await fixture()
  await f.runtime.prepare(f.input)
  await f.runtime.arm(f.input)
  f.submit()
  await f.runtime.accepted(f.input)
  await f.agent.cancel({ kind: 'user' })
  await f.agent.whenIdle()
  await expect(f.runtime.advance({ ...f.input, stage: 'trend' })).rejects.toThrow()
  await f.runtime.disposeRun(f.input)
  expect(JSON.stringify(f.agent.session.events)).not.toContain('回款试算')
  expect(f.outside).toEqual([])
})

it('blocks an in-flight native demo send after disposal and releases ordinary follow-ups', async () => {
  const f = await fixture()
  await f.runtime.prepare(f.input)
  await f.runtime.arm(f.input)
  await f.runtime.disposeRun(f.input)
  f.submit()
  await f.agent.whenIdle()
  expect(f.outside).toEqual([])
  expect(f.agent.session.events.some(event => event.type === 'user/message')).toBe(true)
  f.submit('打开我的另一个工作簿。')
  await f.agent.whenIdle()
  expect(f.outside).toHaveLength(1)
})

it('saves all four presentation turns in the native session with their original references and model', async () => {
  const f = await fixture('把研究简报讲给投资委员会（演示案例）', createPresentationEditGuideChat)
  await f.runtime.prepare(f.input)
  const rows = [
    ['notes', '请准备演讲稿。', undefined, '逐页备注已保存。'],
    ['chart', '按批注重排图表。', '第 10 页 · 批注', '两根数据柱已突出。'],
    ['title', '修改所选标题。', '第 13 页 · 标题', '标题已更新。'],
    ['notes-selection', '优化选中的逐字稿。', '第 13 页 · 备注选段', '所选逐字稿已优化。']
  ]
  for (const [stage, prompt, referenceLabel, reply] of rows) {
    await f.runtime.arm({ ...f.input, prompt, referenceLabel })
    f.submit(referenceLabel ? '〔演示引用 ' + JSON.stringify(referenceLabel) + ' #123456abcdef〕' + prompt : prompt)
    await f.runtime.accepted(f.input)
    expect(JSON.stringify(f.agent.session.events)).not.toContain(reply)
    await f.runtime.advance({ ...f.input, stage, reply })
    await f.runtime.flush(f.input)
  }
  const history = JSON.stringify(await f.ctx.sessionPersistence.inspect('demo'))
  for (const [,prompt,label,reply] of rows) {
    expect(history).toContain(prompt)
    if (label) expect(history).toContain(label)
    expect(history).toContain(reply)
  }
  expect(f.agent.session.events.filter(event => event.type === 'user/message')).toHaveLength(4)
  expect(f.agent.session.events.filter(event => event.type === 'assistant/message')).toHaveLength(4)
  expect(f.outside).toEqual([])
  expect(f.agent.session.requestHeader().config.provider).toBe('outside')
  await f.runtime.disposeRun(f.input)
  f.submit('继续编辑这份简报。')
  await f.agent.whenIdle()
  expect(f.outside).toHaveLength(1)
})

it('refuses a different chart selection and never sends a cancelled presentation demo to the original model', async () => {
  const f = await fixture('把研究简报讲给投资委员会（演示案例）', createPresentationEditGuideChat)
  await f.runtime.prepare(f.input)
  await f.runtime.arm({ ...f.input, prompt: '准备备注' })
  f.submit('准备备注')
  await f.runtime.accepted(f.input)
  await f.runtime.advance({ ...f.input, stage: 'notes', reply: '备注已保存。' })
  await f.runtime.flush(f.input)
  await expect(f.runtime.arm({ ...f.input, prompt: '改图' })).rejects.toThrow('选区')
  await f.runtime.arm({ ...f.input, prompt: '改图', referenceLabel: '第 10 页 · 批注' })
  const failed = expect(f.runtime.accepted(f.input)).rejects.toThrow('示例需求')
  f.submit('〔演示引用 "第 12 页 · 批注" #123456abcdef〕改图')
  await failed
  await f.runtime.disposeRun(f.input)
  expect(f.outside).toHaveLength(0)
})

it.each([['zh', false], ['en', false], ['zh', true], ['en', true]])('waits for the %s poster edit acknowledgement with composition preview %s', async (locale, preview) => {
  const example = imagePosterGuideCopy[locale]
  const template = marketingExamples.find(example => example.id === imagePosterTemplate)
  const size = { width:1008, height:1792 }
  expect(template.material[0]).toBe('新品首发海报')
  const layout = language => [
    { key:1, kind:'image', label:'主图', description:'{}' },
    ...galleryTemplateLayers(template, size, (...copy) => copy[language], () => 'layer').map((layer, i) => ({
      key:i+2, kind:layer.kind, label:layer.kind, description:JSON.stringify({content:layer.text})
    }))
  ]
  const language = locale === 'en' ? 1 : 0
  const layers = layout(language)
  const plan = imagePosterLayerPlan(layers, locale)
  expect(plan.edits.map(edit => edit.patch.text)).toEqual(imagePosterText.map(([, copy]) => copy[language]))
  expect(layers.filter(layer => plan.edits.some(edit => edit.key === layer.key)).every(layer => layer.kind === 'text')).toBe(true)
  expect(plan.edits.map(edit => edit.patch.text)).toContain('510310')
  expect(plan.imageKey).toBe(1)
  expect(imagePosterLayerPlan(layers.slice(0,-1), locale)).toBeUndefined()
  const f = await fixture('把模板改成基金产品海报（演示案例）', createImagePosterGuideChat)
  const input = { ...f.input, locale }
  await f.runtime.prepare(input)
  await f.runtime.arm({ ...input, prompt:example.prompt })
  const text = imageFactoryPrompt(example.prompt, { id:'12345678-1234-1234-1234-123456789012',
    operation:'layer', title:example.template, size:'1024x1536', ...size,
    internalReference:true, wholeCanvas:true, targetLayers:layers, ...(preview && {canvasPreview:true}) })
  f.agent.followup(createUserMessage({ source:{kind:'user'}, content:[
    {type:'text',text}, ...(preview ? [{type:'image',attachment:{attachmentId:'composition',mediaType:'image/jpeg'}}] : []),
    {type:'image',attachment:{attachmentId:'test-image',mediaType:'image/png'}}
  ] }))
  await f.runtime.accepted(input)
  await f.runtime.advance({ ...input, stage:'poster-edit' })
  expect(await f.runtime.flush(input)).toEqual({saved:true})
  expect(JSON.stringify(f.agent.session.events)).toContain(example.reply)
  expect(f.agent.session.requestHeader()?.config.provider).toBe('outside')
  expect(f.outside).toEqual([])
})

it('replays two stamped application prompts in a freshly created native project and restores the previous model', async () => {
  const f = await fixture('无关目录标题', createDocumentCompareGuideChat)
  const { cwd: _unused, ...input } = f.input
  await expect(f.runtime.prepare(input)).rejects.toThrow('从首页的加号')
  f.agent.session.append('session/title', { title: '新应用', messageSeqs: [], source: { kind: 'fallback' } })
  const routes = new Map()
  const remove = registerAppFactory({ on: f.ctx.on.bind(f.ctx), tools: f.ctx.tools,
    webServer: { register({ path, handler }) { routes.set(path, handler); return () => routes.delete(path) } },
  }, { isTrustedRequest: () => true, checkPrivate: () => {}, readBody: request => request.body })
  cleanups.push(remove)
  await f.runtime.prepare(input)
  expect(compareDemoTurns.map(turn => turn.id)).toEqual(['prototype', 'build'])
  expect(compareDemoTurns[1].prompt).toContain('AI 分析')
  for (const [index, turn] of compareDemoTurns.entries()) {
    let id
    const response = new EventEmitter()
    response.writeHead = (status, headers) => { expect(status).toBe(200); id = headers['x-app-turn'] }
    response.write = () => {}
    response.end = () => {}
    await routes.get('/sherlock/app-factory/turn')({ method: 'POST', body: {
      op: 'open', sessionId: input.sessionId, prompt: turn.prompt,
      context: { id: 'demo-app', title: '文档比对', description: '', html: '', mode: 'author',
        ...(turn.id === 'prototype' && { surface: 'prototype' }) },
    } }, response)
    expect(id).toBeTruthy()
    await f.runtime.arm(input)
    const sentAt = performance.now()
    f.submit(turn.prompt + '\n<odyssey-app-turn id="' + id + '"/>')
    await f.runtime.accepted(input)
    expect(performance.now() - sentAt).toBeGreaterThanOrEqual(turn.initialReplyDelay - 150)
    const answer = () => f.agent.session.events
      .filter(event => event.type === 'assistant/chunk' && event.data.chunk.type === 'text-delta')
      .map(event => event.data.chunk.text).join('')
    await expect.poll(answer, { timeout: 2000 }).toContain(turn.intro)
    expect(performance.now() - sentAt).toBeLessThan(4200)
    expect(answer()).not.toContain(turn.progress)
    await f.runtime.report({ ...input, stage: turn.id })
    await expect.poll(answer, { timeout: 2000 }).toContain(turn.intro + '\n\n' + turn.progress)
    expect(answer()).not.toContain(turn.reply)
    expect(f.agent.session.events.filter(event => event.type === 'assistant/message')).toHaveLength(index)
    await f.runtime.advance({ ...input, stage: turn.id })
    expect(await f.runtime.flush(input)).toEqual({ saved: true })
    expect(answer()).toContain(turn.progress + '\n\n' + turn.reply)
  }
  const deltas = f.agent.session.events
    .filter(event => event.type === 'assistant/chunk' && event.data.chunk.type === 'reasoning-delta')
    .map(event => event.data.chunk.text)
  expect(deltas.length).toBeGreaterThan(compareDemoTurns.length)
  expect(deltas.join('')).toBe(compareDemoTurns.map(turn => turn.thinking).join(''))
  expect(f.agent.session.events.filter(event => event.type === 'assistant/message')).toHaveLength(2)
  expect(f.agent.session.requestHeader().config).toMatchObject({ provider: 'outside', model: 'normal' })
  expect(f.outside).toEqual([])
}, 35_000)
