import { createServer } from 'node:http'
import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { boundedAthenaHistory, registerAthenaRuntime } from '../packages/dsh-research-task-runtime/athena.js'
import { clientModeTurn, disallowedModeTool, routeModeTools } from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import { readJsonBody, isTrustedRequest } from '../packages/dsh-research-task-runtime/index.js'
import { AthenaService, AthenaModelUnavailable, AthenaSessionRenewal } from '../src/main/messaging/athena.ts'
import { defaultAthenaModel } from '../packages/dsh-research-task-runtime/athena-model.js'
import { allowsAthenaApp } from '../packages/dsh-research-task-runtime/athena-intent.js'
import { groupTranscriptEntry, groupTranscriptState, visibleGroupReply } from '../packages/dsh-research-task-runtime/group-work-display.js'

it('presents group assistant replies and history receipts without their protocol wrappers', () => {
  const entry = (type, data) => ({ event: { type, data }, view: null })
  const envelope = JSON.stringify({ status: 'resolved', reply: '查到原始日期。\n\n已在群里回复。', handoffs: [] })
  const reply = entry('assistant/message', { message: {
    content: [{ type: 'reasoning', text: '过程' }, { type: 'text', text: envelope }]
  } })
  const user = mode => entry('user/message', { source: { kind: 'user', clientMode: mode } })
  const state = groupTranscriptState([user('athena-group')])
  const grouped = groupTranscriptEntry(reply, state)
  expect(grouped.event.data.message.content).toEqual([
    { type: 'reasoning', text: '过程' }, { type: 'text', text: '查到原始日期。\n\n已在群里回复。' }
  ])
  expect(reply.event.data.message.content[1].text).toBe(envelope)
  expect(groupTranscriptEntry(reply, groupTranscriptState([user('athena')]))).toEqual(grouped)
  expect(groupTranscriptEntry(reply, groupTranscriptState([user('conversation')]))).toBe(reply)
  expect(visibleGroupReply('{"status":"resolved","reply":"用户需要这个文件","items":[1]}')).toBeUndefined()
  expect(visibleGroupReply(JSON.stringify({ status: 'resolved', reply: '{"result":42}', handoffs: [] }))).toBe('{"result":42}')
  const stream = entry('text-chunks', { texts: ['{"status":'] })
  expect(groupTranscriptEntry(stream, state).event.data.texts).toEqual([])
  expect(groupTranscriptEntry(stream, groupTranscriptState([user('conversation')]))).toBe(stream)

  const contents = { items: [{ sender: '成员甲', text: '样稿周三截止', messageId: 'internal-id' }], nextBefore: null, syncIncomplete: false }
  const result = entry('tool/result', { message: { source: { callId: 'history-call' },
    content: [{ type: 'tool-result', content: [{ type: 'text', text: JSON.stringify(contents) }] }] } })
  expect(groupTranscriptEntry(result, state)).toBe(result)
  groupTranscriptEntry(entry('tool/call', { name: 'athena_group_history', callId: 'history-call' }), state)
  const summary = groupTranscriptEntry(result, state).event.data.message.content[0].content[0].text
  expect(summary).toBe('查到 1 条群消息\n\n成员甲 · 样稿周三截止')
  expect(result.event.data.message.content[0].content[0].text).toContain('internal-id')
})

it('keeps group work evidence out of history and authorizes retrieval only for the matching session and turn', async () => {
  const tools = new Map(), hooks = new Map()
  const ctx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) }, guard: () => () => {} },
    on(name, hook) { hooks.set(name, hook); return () => hooks.delete(name) },
    webServer: { register: () => () => {} }
  }
  const signal = new AbortController().signal
  const service = new AthenaService({ runtime: () => undefined })
  const age = '由更早的群消息提供'
  const earlier = { id: 'old', role: 'user', content: [{ type: 'text', text: '另一项工作' }] }
  const requestId = '12345678-1234-1234-1234-123456789abc'
  const message = { id: 'work-user-message', role: 'user', source: { kind: 'user', clientMode: 'group-work', rpcId: requestId },
    content: [{ type: 'text', text: '把较早的方案整理成文件' }] }
  const agent = { id: 'workspace-session', session: { header: {}, events: [{ type: 'user/message', data: message }] } }
  const outputFolder = '交付-22345678-1234-1234-1234-123456789abc'
  const history = { items: [{ messageId: 'past', text: age }], nextBefore: null, syncIncomplete: false }
  const readHistory = vi.fn(async () => history)
  let current = true
  const release = service.bindGroupWorkContext(requestId, { sessionId: agent.id, outputFolder, reference: '少量相关摘录', signal,
    isCurrent: () => current, readHistory })
  const dispose = registerAthenaRuntime(ctx, { env: { SHERLOCK_RESEARCH_CONTEXT_TOKEN: 'test',
    SHERLOCK_RESEARCH_CONTEXT_URL: 'http://127.0.0.1:1234' },
    request: async (_url, init) => Response.json(await service.action(JSON.parse(init.body), init.signal)) })
  try {
    const name = 'athena_group_history'
    const context = () => hooks.get('agent/request-context')({ agent }, async () => ({
      system: 'base', messages: [earlier, message], tools: [{ name }, { name: 'bash' }, { name: 'athena_context' }]
    }))
    const projected = await context()
    expect(projected.system).toContain(outputFolder)
    expect(projected.system).toContain('文字答复时此目录留空')
    expect(projected.system).toContain('简单问题一两句答完')
    expect(projected.tools.map(tool => tool.name)).toEqual([name, 'bash'])
    expect(projected.messages).toHaveLength(1)
    expect(projected.messages[0].content[1].text).toContain('少量相关摘录')
    expect(message.content).toEqual([{ type: 'text', text: '把较早的方案整理成文件' }])
    await expect(tools.get(name).execute({ query: '方案' }, { agent, signal })).resolves.toEqual(history)
    expect(readHistory).toHaveBeenCalledWith({ query: '方案', before: undefined, messageId: undefined }, expect.any(AbortSignal))
    await expect(service.action({ turnId: requestId, sessionId: 'another-session', operation: 'group-work-context' }, signal))
      .rejects.toThrow('授权已结束')
    await expect(tools.get(name).execute({ roomId: 'other' }, { agent, signal })).rejects.toThrow('检索参数无效')
    current = false
    await expect(tools.get(name).execute({}, { agent, signal })).rejects.toThrow('授权已结束')
    current = true
    release()
    await expect(context()).rejects.toThrow('授权已结束')
  } finally { dispose(); release() }
})

it('binds the personal role and quote only to the dispatched Work turn', async () => {
  const tools = new Map(), hooks = new Map()
  const ctx = {
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) }, guard: () => () => {} },
    on(name, hook) { hooks.set(name, hook); return () => hooks.delete(name) },
    webServer: { register: () => () => {} }
  }
  const signal = new AbortController().signal
  const readSkill = vi.fn(async () => ({ content: '使用模板', directory: '/work/template' }))
  const service = new AthenaService({ runtime: () => undefined, readSkill,
    skills: () => [{ id: 'builtin:ppt', name: '制作演示', description: 'PPT', enabled: true }] })
  const requestId = '32345678-1234-1234-1234-123456789abc'
  const message = { id: 'private-work-user', role: 'user', source: { kind: 'user', clientMode: 'group-work', rpcId: requestId },
    content: [{ type: 'text', text: '按上一条做文件' }] }
  const agent = { id: 'private-work-session', session: { header: {}, events: [{ type: 'user/message', data: message }] } }
  const release = service.bindGroupWorkContext(requestId, { sessionId: agent.id, outputFolder: '交付-42345678-1234-1234-1234-123456789abc',
    owner: 'test', skillIds: ['builtin:ppt'], workspaceId: 'work',
    reference: '本轮引用：MAPLE-42', privateProfile: { name: 'Apollo', persona: '按证据分组' },
    signal, isCurrent: () => true })
  const dispose = registerAthenaRuntime(ctx, { env: { SHERLOCK_RESEARCH_CONTEXT_TOKEN: 'test',
    SHERLOCK_RESEARCH_CONTEXT_URL: 'http://127.0.0.1:1234' },
    request: async (_url, init) => Response.json(await service.action(JSON.parse(init.body), init.signal)) })
  try {
    const context = await hooks.get('agent/request-context')({ agent }, async () => ({
      system: 'base', messages: [message], tools: [{ name: 'athena_skill' }, { name: 'athena_group_history' }, { name: 'athena_messaging' }, { name: 'bash' }]
    }))
    expect(context.system).toContain('Apollo')
    expect(context.system).toContain('按证据分组')
    expect(context.tools.map(tool => tool.name)).toEqual(['athena_skill', 'bash'])
    expect(context.system).toContain('制作演示')
    await expect(tools.get('athena_skill').execute({ key: 'S1' }, { agent, signal })).resolves.toMatchObject({ content: '使用模板' })
    expect(readSkill).toHaveBeenCalledWith('test', 'builtin:ppt', { workspaceId: 'work', sessionId: agent.id })
    expect(context.messages[0].content[1].text).toContain('本轮引用：MAPLE-42')
    expect(message.content).toEqual([{ type: 'text', text: '按上一条做文件' }])
    await expect(service.action({ turnId: requestId, sessionId: agent.id, operation: 'group-work-history' }, signal))
      .rejects.toThrow('只能检索本轮所在的群聊')
  } finally { dispose(); release() }
})

it('keeps a named source read-only when the request names a different delivery application', () => {
  const text = '请用知识库资料整理成一份演示文稿。'
  expect(allowsAthenaApp(text, 'knowledge', 'read')).toBe(true)
  expect(allowsAthenaApp(text, 'knowledge', 'write')).toBe(false)
  expect(allowsAthenaApp(text, 'presentation', 'write')).toBe(true)
  expect(allowsAthenaApp('帮我把这张图放到演示应用首页。', 'presentation', 'write')).toBe(true)
  expect(allowsAthenaApp('不要修改演示内容，帮我查看演示。', 'presentation', 'write')).toBe(false)
})

it('bounds old context at a complete turn and keeps all active tool pairs', () => {
  const human = id => ({ id, source: { kind: 'user' }, content: [{ type: 'text', text: '发起任务' }] })
  const reply = (id, length) => ({ id, source: { kind: 'assistant' }, content: [{ type: 'text', text: '一'.repeat(length) }] })
  const messages = [human('old'), reply('large', 99_000), human('recent'), reply('useful', 400), human('now'), reply('working', 100)]
  expect(boundedAthenaHistory(messages, 'now').map(item => item.id)).toEqual(['recent', 'useful', 'now', 'working'])
})

it.each(['folder', 'cloud'])('enforces a configured %s for private knowledge search and document reads', async scope => {
  const root = await mkdtemp(join(tmpdir(), 'ework-athena-folder-'))
  const id = '12345678-1234-1234-1234-123456789abc'
  const signal = new AbortController().signal
  const searchKnowledgeFolder = vi.fn(async () => ({ documents: [{ name: '已授权文件' }] }))
  const readKnowledgeFolder = vi.fn(async (_folder, file) => {
    if (file !== 'approved') throw Error('文件不在当前智能体所选的知识库中。')
    return { text: '已授权文件正文' }
  })
  const retrieve = vi.fn()
  const retrieveCloudKnowledge = vi.fn(async (source, query) => {
    if (source === 'knowledge') return { documents: [{ name: '已授权文件' }] }
    if (query !== 'approved') throw Error('文件不在当前智能体所选的知识库中。')
    return { text: '已授权文件正文' }
  })
  let service, failure
  const server = createServer(async (req, res) => {
    try {
      expect((await readJsonBody(req)).knowledgeScoped).toBe(true)
      const search = (source, query, offset) => service.action({ turnId: id, operation: 'search', source, query, offset }, signal)
      await expect(search('knowledge', '流程')).resolves.toEqual({ documents: [{ name: '已授权文件' }] })
      await expect(search('document', 'approved')).resolves.toEqual({ text: '已授权文件正文' })
      await expect(search('document', 'outside')).rejects.toThrow('文件不在')
      await expect(search('shared', '流程')).rejects.toThrow('只能读取')
      await expect(service.action({ turnId: id, operation: 'open', app: 'knowledge' }, signal)).rejects.toThrow('所选')
      if (scope === 'cloud') await expect(search('document', 'approved', 24000)).resolves.toEqual({ text: '已授权文件正文' })
      res.end(JSON.stringify({ text: '仅引用已授权文件' }))
    } catch (error) { failure = error; res.writeHead(500).end() }
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    service = new AthenaService({ root, token: 'test', runtime: () => 'http://127.0.0.1:' + server.address().port,
      retrieve, retrieveCloudKnowledge, searchKnowledgeFolder, readKnowledgeFolder, navigate: vi.fn(), isWorkspaceCurrent: () => true,
      insertImage: vi.fn(), workspace: vi.fn() })
    await service.run({ id, sessionId: 'athena-' + 'a'.repeat(64), owner: 'alice',
      ...(scope === 'cloud' ? { cloudKnowledge: true } : { knowledgeFolderId: 'allowed-folder' }),
      text: '查知识库流程', files: [], messages: () => [], searchHistory: () => [], images: () => [], image: () => undefined,
      isCurrent: () => true, isVisible: () => true, signal }).catch(error => { throw failure ?? error })
    if (scope === 'cloud') {
      expect(retrieveCloudKnowledge).toHaveBeenCalledWith('knowledge', '流程', 0, 'alice', expect.any(AbortSignal))
      expect(retrieveCloudKnowledge).toHaveBeenCalledWith('document', 'approved', 24000, 'alice', expect.any(AbortSignal))
      expect(searchKnowledgeFolder).not.toHaveBeenCalled()
      expect(readKnowledgeFolder).not.toHaveBeenCalled()
    } else {
      expect(searchKnowledgeFolder).toHaveBeenCalledWith('allowed-folder', '流程', 0, 'alice', expect.any(AbortSignal))
      expect(readKnowledgeFolder).toHaveBeenCalledWith('allowed-folder', 'outside', 0, 'alice', expect.any(AbortSignal))
      expect(retrieveCloudKnowledge).not.toHaveBeenCalled()
    }
    expect(retrieve).not.toHaveBeenCalled()
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})

it('passes distinct group knowledge states across the runtime boundary and discards a stale lookup', async () => {
  const root = await mkdtemp(join(tmpdir(), 'athena-group-knowledge-'))
  const signal = new AbortController().signal
  const calls = []
  let current = true
  const server = createServer(async (req, res) => {
    calls.push(await readJsonBody(req))
    res.end(JSON.stringify({ text: '收到。' }))
  })
  const searchKnowledgeFolder = vi.fn(async (_folder, query) => {
    if (query === 'offline') throw Error('private fallback route')
    if (query === 'stale') current = false
    if (query === 'no hit') return { documents: [], coverage: { indexed: 1 } }
    if (query === 'pending') return { documents: [], coverage: { pending: 1 } }
    return { documents: [{ id: 'private-id', name: '验收流程.md', excerpt: '编号 G17。', page: 2 }] }
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const service = new AthenaService({ root, token: 'test', runtime: () => 'http://127.0.0.1:' + server.address().port,
      retrieve: vi.fn(), searchKnowledgeFolder, knowledgeFolders: async () => [{ id: 'owner-folder' }],
      navigate: vi.fn(), isWorkspaceCurrent: () => true,
      insertImage: vi.fn(), workspace: vi.fn() })
    const turn = { group: true, groupContext: 'current', id: '12345678-1234-1234-1234-123456789abc',
      sessionId: 'athena-' + 'a'.repeat(64), owner: 'alice', text: '查找验收流程', files: [],
      signal, isCurrent: () => current, isVisible: () => false }
    await service.run(turn)
    const scoped = { ...turn, knowledgeFolderId: 'owner-folder' }
    await service.run(scoped)
    for (const query of ['found', 'no hit', 'pending', 'offline']) await service.run({ ...scoped, knowledgeQuery: query })
    await expect(service.run({ ...scoped, knowledgeQuery: 'stale' })).rejects.toThrow('知识库配置已变化')
    expect(calls.every(call => call.groupContext === 'current')).toBe(true)
    expect(calls.map(call => call.knowledge)).toEqual([
      { status: 'unconfigured' },
      { status: 'ready' },
      { status: 'ready', citations: [{ name: '验收流程.md', excerpt: '编号 G17。', page: 2 }] },
      { status: 'no_hit' },
      { status: 'unavailable' },
      { status: 'unavailable' }
    ])
    expect(searchKnowledgeFolder.mock.calls.map(([folder, query, offset, owner]) => [folder, query, offset, owner]))
      .toEqual(['found', 'no hit', 'pending', 'offline', 'stale'].map(query => ['owner-folder', query, 0, 'alice']))
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})

it('reports the host share failure even if the model invents a successful delivery', async () => {
  const root = await mkdtemp(join(tmpdir(), 'athena-group-share-'))
  const signal = new AbortController().signal
  const id = '12345678-1234-1234-1234-123456789abc'
  let service, refusal
  const server = createServer(async (req, res) => {
    await readJsonBody(req)
    try {
      await service.action({ turnId: id, operation: 'group-share-file', arguments: {} }, signal)
    } catch (error) { refusal = error.message }
    res.end(JSON.stringify({ text: '已经发送文件。' }))
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    service = new AthenaService({ root, token: 'test', runtime: () => 'http://127.0.0.1:' + server.address().port,
      retrieve: vi.fn(), navigate: vi.fn(), isWorkspaceCurrent: () => true, insertImage: vi.fn(), workspace: vi.fn() })
    const result = await service.run({ group: true, id, sessionId: 'athena-' + 'a'.repeat(64), owner: 'alice',
      text: '请把本机原文件「验收甲.txt」或「验收乙.txt」发到本群', files: [], signal, isCurrent: () => true, isVisible: () => true,
      groupTools: ['athena_share_local_file'], groupRoom: { roomId: 'room', assistantId: 'assistant' }, groupRequestId: id })
    expect(refusal).toContain('文件名')
    expect(result).toMatchObject({ text: '', files: [], actionError: refusal })
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})

it('looks up a literal path for an authorized share without requiring a model', async () => {
  const root = await mkdtemp(join(tmpdir(), 'athena-literal-share-'))
  const signal = new AbortController().signal
  const id = '12345678-1234-1234-1234-123456789abc'
  const runtime = vi.fn(() => undefined)
  try {
    const service = new AthenaService({ root, token: 'test', runtime, retrieve: vi.fn(), navigate: vi.fn(),
      isWorkspaceCurrent: () => true, insertImage: vi.fn(), workspace: vi.fn() })
    const response = await service.run({ group: true, id, sessionId: 'athena-' + 'a'.repeat(64), owner: 'alice',
      text: `请把本机原文件「~/sherlock-missing-${basename(root)}.txt」发到本群`, files: [], signal,
      isCurrent: () => true, isVisible: () => true, groupTools: ['athena_share_local_file'],
      groupRoom: { roomId: 'room', assistantId: 'assistant' }, groupRequestId: id })
    expect(response).toEqual({ text: '', files: [], actionError: '找不到指定文件，或该路径指向链接。' })
    expect(runtime).not.toHaveBeenCalled()
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('keeps one task authorized from a chat image to a saved presentation, then a spreadsheet', async () => {
  const root = await mkdtemp(join(tmpdir(), 'athena-workspace-test-'))
  const signal = new AbortController().signal
  const image = { attachment: { id: 'asset', name: '聊天图片.png', mime: 'image/png' }, bytes: Uint8Array.of(137, 80, 78, 71) }
  const navigate = vi.fn(async command => ({ app: command.app, sessionId: `${command.app}-session`, generation: command.app }))
  const workspace = vi.fn(async (_view, action) => ({ status: 'succeeded', ...action }))
  const insertImage = vi.fn(async (_, file) => ({ status: 'succeeded', title: file.attachment.name, page: 1 }))
  const id = '12345678-1234-1234-1234-123456789abc'
  let service, visible = true, current = true
  const server = createServer(async (req, res) => {
    await readJsonBody(req)
    const call = value => service.action({ turnId: id, ...value }, signal)
    try {
      const { items } = await call({ operation: 'images' })
      expect(items).toEqual([{ id: 'asset', name: '聊天图片.png' }])
      await expect(call({ operation: 'create', app: 'presentation', title: '无关演示' })).rejects.toThrow('完整项目标题')
      expect(await call({ operation: 'create', app: 'presentation', title: '验收演示' })).toMatchObject({ project: true, title: '验收演示' })
      visible = false
      await expect(call({ operation: 'insert_image', assetId: 'unknown', page: 1 })).rejects.toThrow()
      expect(await call({ operation: 'insert_image', assetId: 'asset', page: 1 })).toMatchObject({ status: 'succeeded', page: 1 })
      await expect(call({ operation: 'create', app: 'spreadsheet', title: '无关表格' })).rejects.toThrow('完整项目标题')
      expect(await call({ operation: 'create', app: 'spreadsheet', title: '验收清单' })).toMatchObject({ project: true, title: '验收清单' })
      await call({ operation: 'catalog' })
      await call({ operation: 'execute', capability: 'spreadsheet.apply', arguments: { revision: 0, operations: [] }, requestId: 'write' })
      current = false
      await expect(call({ operation: 'execute', capability: 'spreadsheet.apply', arguments: {}, requestId: 'late' })).rejects.toThrow()
      res.end(JSON.stringify({ text: '已完成' }))
    } catch (error) { res.statusCode = 500; res.end(); failure = error }
  })
  let failure
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    service = new AthenaService({ root, token: 'test', runtime: () => 'http://127.0.0.1:' + server.address().port,
      retrieve: vi.fn(), navigate, workspace, insertImage, isWorkspaceCurrent: () => current })
    await service.run({ sessionId: 'athena-' + 'a'.repeat(64), id, owner: 'test', text: '新建「验收演示」，把这张图片放到演示首页，再创建表格「验收清单」并写入数据。',
      files: [], images: () => [{ id: 'asset', name: '聊天图片.png' }], image: key => key === 'asset' ? image : undefined,
      messages: () => [], isVisible: () => visible, isCurrent: () => true, signal }).catch(error => { throw failure ?? error })
    expect(insertImage).toHaveBeenCalledTimes(1)
    expect(insertImage.mock.calls[0][1]).toEqual(image)
    expect(workspace).toHaveBeenCalledTimes(2)
    expect(navigate.mock.calls[0][0]).toMatchObject({ operation: 'create', app: 'presentation', title: '验收演示' })
    expect(navigate.mock.calls[1][0]).toMatchObject({ operation: 'create', app: 'spreadsheet', title: '验收清单' })
    expect(navigate.mock.calls[1][0].from).toMatchObject({ app: 'presentation', sessionId: 'presentation-session' })
  } finally {
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})

it.each([
  { title: 'primary twin private chat', primary: true, inputModalities: ['text', 'image'] },
  { title: 'primary twin in a group', primary: true, group: true, inputModalities: ['text'] },
  { title: 'primary twin with mixed private and group styles', primary: true, group: true, inputModalities: ['text'],
    mixedPersona: '私聊代号白鸥\n群聊分身角色风格：桀骜不驯\n分身表达方式：温和克制' },
  { title: 'configured personal skills', configuredSkills: true, inputModalities: ['text', 'image'] },
  { title: 'default vision model', selected: undefined, inputModalities: ['text', 'image'] },
  { title: 'configured text-only model', selected: { provider: 'custom/provider', model: 'text/assistant-v2' }, inputModalities: ['text'] },
  { title: 'new delegation draft scoped to the current request', draftMode: 'fresh', inputModalities: ['text'] },
  { title: 'delegation draft that revises the quoted task', draftMode: 'continuation', inputModalities: ['text'] },
  { title: 'group model with the current room context', selected: undefined, inputModalities: ['text'], group: true },
  { title: 'group model with owner-authorized memory', group: true, groupMemory: true, inputModalities: ['text'] },
  { title: 'owner task delegated to Work with verified group evidence', group: true, groupWork: true, inputModalities: ['text'] },
  { title: 'authorized public poster downloadable as a group attachment', group: true, groupTool: 'athena_group_public_file', inputModalities: ['text'] },
  { title: 'public image search with a fallible ranked download', group: true, groupTool: 'athena_group_public_file', imageCatalog: true, inputModalities: ['text'] },
  { title: 'authorized presentation with a progress event and artifact', group: true, groupTool: 'athena_group_presentation', inputModalities: ['text'] },
  { title: 'authorized daily reminder sent to the original group', group: true, groupMemory: true, groupTool: 'athena_group_schedule',
    groupReminder: true, inputModalities: ['text', 'image'] },
  { title: 'group browser claim without a tool receipt', group: true, groupTool: 'browser_use', skipDeviceOperation: true, inputModalities: ['text', 'image'] },
  ...['athena_group_schedule', 'browser_use', 'computer_use'].map(groupTool =>
    ({ title: 'authorized group ' + groupTool, group: true, groupTool, inputModalities: ['text', 'image'] }))
])('routes Athena through the $title', async ({ primary, mixedPersona, configuredSkills, selected, inputModalities, group, groupTool, groupReminder, groupMemory, groupWork, skipDeviceOperation, imageCatalog, draftMode }) => {
  const root = await mkdtemp(join(tmpdir(), 'athena-runtime-test-'))
  const hooks = new Map()
  const tools = new Map()
  const token = 's'.repeat(64)
  let handler, agent, captured, guard
  let current = true
  const work = vi.fn(async () => ({ text: '已创建交付物', files: [] }))
  const groupSchedule = vi.fn(async (value, assertCurrent) => {
    assertCurrent()
    expect(value).toMatchObject({ owner: 'test', text: groupReminder ? '每天在群里晚上8点提醒大家看新闻' : '每天九点提醒我喝水',
      schedule: { frequency: 'daily', time: groupReminder ? '20:00' : '09:00' } })
    expect(value.groupReminder).toEqual(groupReminder ? { roomId: 'source-room', assistantId: 'own-agent', body: '记得看新闻。' } : undefined)
    return { taskId: 'saved-task', nextRun: Date.parse('2029-01-02T09:00:00Z'), timezone: 'UTC', groupReminder }
  })
  const browserAgent = vi.fn(async request => ({ observation: { url: request.url } }))
  const browser = { bindGroupBrowser: vi.fn(async assertCurrent => (request, signal) => {
    assertCurrent()
    return browserAgent(request, signal)
  }) }
  const sessionId = 'athena-' + 'a'.repeat(64)
  const image = { attachmentId: 'rendered', mediaType: 'image/png', name: '生成图片.png' }
  const inputImage = { attachmentId: 'from-message', mediaType: 'image/png', name: '对话附件.png' }
  const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 12, 20)
  const posterPage = 'https://films.example.test/odyssey?tracking=example'
  const posterImage = 'https://films.example.test/images/official-poster'
  const imageSource = 'https://commons.wikimedia.org/wiki/File:Summit_at_sunrise.png'
  const publicGroupDownload = vi.fn(async url => {
    if (url.hostname === 'commons.wikimedia.org' && url.pathname === '/w/api.php') {
      expect(url.searchParams.get('gsrsearch')).toBe('mountain summit at sunrise')
      return Response.json({ query: { pages: [
        { pageid: 11, index: 1, title: 'File:Sunrise.png', imageinfo: [{ mime: 'image/png', size: 10,
          url: 'https://upload.wikimedia.org/first.png', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Sunrise.png' }] },
        { pageid: 12, index: 2, title: 'File:Summit at sunrise.png', imageinfo: [{ mime: 'image/png', size: 10,
          url: 'https://upload.wikimedia.org/second.png', descriptionurl: imageSource,
          extmetadata: { Artist: { value: '<a>Example author</a>' }, LicenseShortName: { value: 'CC BY 4.0' } } }] },
        { pageid: 13, index: 3, title: 'File:Invalid.png', imageinfo: [{ mime: 'image/png', size: 10,
          url: 'https://unrelated.example/image.png', descriptionurl: imageSource }] }
      ] } })
    }
    if (url.href === 'https://upload.wikimedia.org/second.png') return new Response(png)
    if (url.href === posterPage) return new Response(
      '<meta property="og:image" content="/site-banner.png"><img src="/images/official-poster" alt="Official poster">',
      { headers: { 'content-type': 'text/html' } })
    if (url.href === posterImage) return new Response(png, { headers: { 'content-type': 'application/octet-stream' } })
    return new Response(null, { status: 404 })
  })
  const publicPosterTurn = groupTool === 'athena_group_public_file'
  const selectedGroupTools = publicPosterTurn ? [groupTool, 'web_search', 'web_fetch'] : [groupTool]
  const resolveModelInfo = vi.fn(async (_provider, model) => {
    if (model === 'unavailable') throw Error('Missing model')
    return { inputModalities }
  })
  const retrieve = vi.fn(async () => ({ items: [{ text: '合成知识库命中' }] }))
  const searchKnowledgeFolder = vi.fn(async () => ({ documents: [{ id: 'internal-id', name: '验收流程.md', excerpt: '航标编号为 G17。' }] }))
  const progress = vi.fn()
  const groupPresentation = vi.fn(async (input, check) => {
    check()
    expect(input).toEqual({ title: '项目报告', slides: [{ heading: '结果', text: '合成正文。' }] })
    return { attachment: { name: '项目报告.pptx' }, bytes: Buffer.from('test export receipt') }
  })
  const insertImage = vi.fn(async () => ({ status: 'succeeded' }))
  const ctx = {
    webServer: { register(route) { handler = route.handler; return () => {} } },
    on(event, listener) { hooks.set(event, listener); return () => {} },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} }, guard(handler) { guard = handler; return () => {} } },
    agents: { get: () => agent },
    llm: { resolveModelInfo },
    attachments: { readImage: async () => ({ ref: image, data: png }), saveImage: async () => inputImage },
    apiProxy: { sessions: { create: async ({ payload }) => {
      agent = {
        id: payload.sessionId, status: 'idle', cancel: vi.fn(),
        ctx: { on(event, handler) { hooks.set(event, handler); return () => {} } },
        session: { id: payload.sessionId, header: { cwd: payload.cwd }, events: [] },
        send(message) {
          this.session.events.push({ type: 'turn/start', data: {} }, { type: 'user/message', data: message })
        },
        async whenIdle() {
          const turn = clientModeTurn(this.session)
          const specs = [{ name: 'athena_skill' }, { name: 'athena_context' }, { name: 'athena_client' }, { name: 'image_generate' }, { name: 'bash' }, ...['athena_group_schedule', 'computer_use', 'browser_use', 'athena_group_presentation', 'athena_group_public_file', ...(publicPosterTurn ? ['web_search', 'web_fetch'] : []), 'athena_group_history', 'athena_group_work'].map(name => ({ name }))]
          const { data: message } = this.session.events.at(-1)
          const prior = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '上轮的资料 TKT-201' }, { type: 'image', attachment: image }] }
          const memory = { role: 'user', source: { kind: 'plugin', plugin: 'dsh-memory-runtime' },
            content: [{ type: 'text', text: '本人授权使用的相关记忆' }] }
          captured = await hooks.get('agent/request-context')({ agent: this },
            async () => routeModeTools({ system: '上轮私有系统上下文', messages: [prior, message, ...(group || draftMode ? [memory] : [])], tools: specs }, turn))
          if (draftMode) {
            const json = JSON.stringify(captured.messages)
            expect(captured.tools).toEqual([])
            expect(guard({ agent: this, name: 'athena_messaging', arguments: { operation: 'send' } })).toContain('只撰写')
            if (draftMode === 'fresh') {
              expect(captured.messages).toHaveLength(1)
              expect(json).not.toMatch(/TKT-201|旧编号 TKT-202|本人授权使用的相关记忆/)
              expect(json).toContain('TKT-203')
            } else {
              expect(json).toContain('已引用的派单 TKT-204')
              expect(captured.system).toContain('明确引用')
            }
            this.session.events.push(
              { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '派单草稿' }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } })
            return
          }
          const implicitWrite = { agent: this, name: 'athena_client', arguments: { operation: 'create', app: 'spreadsheet' } }
          if (group) {
            expect(guard(implicitWrite)).toContain('只使用本群')
            expect(guard({ agent: this, name: 'bash' })).toContain('只使用本群')
            await expect(tools.get('athena_context').execute({ source: 'knowledge', query: '群成员请求私有数据' }, { agent: this })).rejects.toThrow()
            if (groupTool) {
              expect(captured.tools.map(tool => tool.name)).toEqual(selectedGroupTools)
              expect(disallowedModeTool(turn, groupTool, {})).toBeUndefined()
              expect(disallowedModeTool(turn, 'bash', {})).toBeTruthy()
              expect(guard({ agent: this, name: groupTool })).toBeUndefined()
              if (groupTool === 'athena_group_schedule') {
                const args = groupReminder ? { title: '看新闻', frequency: 'daily', time: '20:00', groupMessage: '记得看新闻。' }
                  : { title: '喝水提醒', frequency: 'daily', time: '09:00' }
                await expect(tools.get(groupTool).execute(args, { agent: this })).resolves.toMatchObject({ taskId: 'saved-task' })
                await expect(tools.get(groupTool).execute(args, { agent: this })).resolves.toMatchObject({ taskId: 'saved-task' })
                expect(groupSchedule).toHaveBeenCalledTimes(1)
              } else if (publicPosterTurn) {
                const exec = { agent: this, name: groupTool }
                const execute = args => tools.get(groupTool).execute(args, exec)
                if (imageCatalog) {
                  await expect(execute({ imageIds: ['12'] })).rejects.toThrow('本轮搜索')
                  const candidates = await execute({ query: 'mountain summit at sunrise' })
                  expect(candidates.images.map(({ id }) => id)).toEqual(['11', '12'])
                  await expect(execute({ imageIds: ['13'] })).rejects.toThrow('本轮搜索')
                  await expect(execute({ imageIds: ['11', '12'] })).resolves.toMatchObject({
                    status: 'ready', source: imageSource, name: 'Summit at sunrise.png', credit: 'Example author · CC BY 4.0'
                  })
                  expect(publicGroupDownload.mock.calls.slice(-2).map(([url]) => url.pathname)).toEqual(['/first.png', '/second.png'])
                } else {
                await expect(execute({ url: posterPage, roomId: 'another-group' })).rejects.toThrow('HTTPS')
                await expect(execute({ url: 'http://localhost/poster.png' })).rejects.toThrow('HTTPS')
                await expect(hooks.get('tools/execute')({ ...exec, arguments: { url: posterPage } }, () => execute({ url: posterPage })))
                  .resolves.toMatchObject({ status: 'ready', name: 'official-poster.png', mime: 'image/png',
                    source: 'https://films.example.test/odyssey' })
                expect(progress).toHaveBeenCalledWith('正在取得公开群附件')
                await expect(execute({ url: posterPage })).resolves.toMatchObject({ status: 'ready' })
                expect(publicGroupDownload.mock.calls.map(([url]) => url.href)).toEqual([posterPage, posterImage])
                }
              } else if (groupTool === 'athena_group_presentation') {
                const args = { title: '项目报告', slides: [{ heading: '结果', text: '合成正文。' }] }
                const execute = () => tools.get(groupTool).execute(args, { agent: this })
                await expect(hooks.get('tools/execute')({ agent: this, name: groupTool, arguments: args }, execute))
                  .resolves.toEqual({ status: 'succeeded', file: '项目报告.pptx' })
                await expect(execute()).resolves.toMatchObject({ status: 'succeeded' })
                expect(groupPresentation).toHaveBeenCalledTimes(1)
                expect(progress).toHaveBeenCalledWith('正在制作演示文稿')
              } else if (!skipDeviceOperation) {
                const args = { op: groupTool === 'computer_use' ? 'call' : 'open' }
                const requestSignal = new AbortController().signal
                const runTool = async () => {
                  if (groupTool === 'browser_use') {
                    await service.groupBrowser({ ...args, sessionId, url: 'https://example.test' }, requestSignal, browser)
                    expect(browserAgent).toHaveBeenCalledWith({ ...args, sessionId, url: 'https://example.test' }, expect.any(AbortSignal))
                  } else {
                    expect(service.groupComputerSignal({ ...args, agentSessionId: sessionId }, requestSignal)).toBeInstanceOf(AbortSignal)
                  }
                  return { isError: false, value: { secret: '本机私有内容' } }
                }
                await hooks.get('tools/execute')({ agent: this, name: groupTool, arguments: args }, runTool)
                current = false
                if (groupTool === 'browser_use') await expect(runTool()).rejects.toThrow('未授权')
                else expect(() => service.groupComputerSignal({ ...args, agentSessionId: sessionId }, requestSignal)).toThrow('未授权')
                current = true
                const observation = { id: 'tool-1', role: 'tool', source: { kind: 'tool' }, content: [{ type: 'text', text: '观察结果' }] }
                const projected = await hooks.get('agent/request-context')({ agent: this }, async () =>
                  routeModeTools({ messages: [prior, message, observation], tools: specs }, turn))
                expect(projected.messages.map(item => item.id)).toEqual([message.id, 'tool-1'])
              }
            }
            if (!groupTool) {
              const tool = 'athena_group_history'
              const execution = { agent: this, name: tool }
              expect(guard(execution)).toBeUndefined()
              const history = tools.get(tool)
              await expect(history.execute({ roomId: 'other-room' }, execution)).rejects.toThrow('检索参数无效')
              const result = await history.execute({ query: '青松项目' }, execution)
              expect(result.items).toEqual([{ messageId: 'past', text: '入群前确定为青松项目。' }])
              const observation = { id: 'read-history', role: 'user', source: { kind: 'tool' }, content: [{ type: 'text', text: JSON.stringify(result) }] }
              const projected = await hooks.get('agent/request-context')({ agent: this }, async () =>
                routeModeTools({ messages: [prior, message, observation], tools: specs }, turn))
              expect(projected.messages.map(item => item.id)).toEqual([message.id, 'read-history'])
            }
            const workExecution = { agent: this, name: 'athena_group_work' }
            if (groupWork) {
              expect(captured.tools.map(tool => tool.name)).toContain(workExecution.name)
              expect(guard(workExecution)).toBeUndefined()
              await expect(tools.get(workExecution.name).execute({}, workExecution)).resolves.toEqual({ status: 'accepted' })
            } else {
              expect(captured.tools.map(tool => tool.name)).not.toContain(workExecution.name)
              await expect(tools.get(workExecution.name).execute({}, workExecution)).rejects.toThrow('未授权')
            }
            if (!groupTool) this.session.events.push(
              { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '{"status":"resolved","reply":"","handoffs":[]}' }] } } })
            this.session.events.push(
              { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: groupTool
                ? '{"status":"resolved","reply":"本机私有内容","handoffs":[]}' : '{"status":"resolved","reply":"群内回复","handoffs":[]}' }] } } },
              { type: 'turn/end', data: { reason: { kind: 'completed' } } })
            return
          }
          if (configuredSkills) {
            expect(captured.system).toContain('报告制作')
            expect(captured.system).not.toContain('已停用技能')
            const load = key => tools.get('athena_skill').execute({ key }, { agent: this })
            await expect(load('S1')).resolves.toEqual({ content: '报告正文规范' })
            await expect(load('S2')).rejects.toThrow('未配置')
            await expect(load('S3')).rejects.toThrow('未配置')
          }
          expect(guard(implicitWrite)).toContain('当前用户没有明确要求')
          const result = await tools.get('athena_context').execute({ source: 'knowledge', query: '合成关键词' }, { agent: this })
          this.session.events.push(
            { type: 'tool/call', data: { name: 'image_generate', callId: 'image-call' } },
            { type: 'tool/result', data: { message: {
              source: { kind: 'tool', callId: 'image-call' }, content: [{
                type: 'tool-result', toolCallId: 'image-call', isError: false, content: [
                  { type: 'text', text: JSON.stringify({ kind: 'odyssey-image-generation', ok: true, image }) },
                  { type: 'image', attachment: image }
                ]
              }]
            } } },
          )
          const callClient = args => tools.get('athena_client').execute(args, { agent: this })
          expect(await callClient({ operation: 'images' })).toMatchObject({ items: [{ id: 'generated-0', name: '生成图片.png' }] })
          await callClient({ operation: 'create', app: 'presentation' })
          expect(await callClient({ operation: 'insert_image', assetId: 'generated-0', page: 1 })).toMatchObject({ status: 'succeeded' })
          this.session.events.push(
            { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: result.items[0].text }] } } },
            { type: 'turn/end', data: { reason: { kind: 'completed' } } })
          for (let i = 0; i < 3500; i++) this.session.events.push({ type: 'assistant/chunk', data: {} })
        }
      }
      return { result: { ok: true } }
    } } }
  }
  const server = createServer((req, res) => handler(req, res))
  let service
  const off = registerAthenaRuntime(ctx, {
    isTrustedRequest, readJsonBody, loadFileText: async () => '',
    env: { SHERLOCK_RESEARCH_CONTEXT_TOKEN: token, SHERLOCK_RESEARCH_CONTEXT_URL: 'http://127.0.0.1:1234' },
    request: (_url, init) => service.action(JSON.parse(init.body), init.signal).then(result => Response.json(result))
  })
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = 'http://127.0.0.1:' + server.address().port
    service = new AthenaService({ root, token, runtime: () => url, retrieve, searchKnowledgeFolder,
      skills: () => [{ id: 'report', name: '报告制作', description: '格式', enabled: true },
        { id: 'off', name: '已停用技能', description: '', enabled: false }],
      readSkill: async (owner, id) => { expect([owner, id]).toEqual(['test', 'report']); return { content: '报告正文规范' } },
      knowledgeFolders: async () => [{ id: 'room-library' }],
      navigate: async command => ({ app: command.app, ...(command.app !== 'browser' && { sessionId: 'ppt' }) }),
      isWorkspaceCurrent: () => true, insertImage, groupSchedule, groupPresentation, publicGroupDownload, work })
    const unauthorized = await fetch(url + '/sherlock/athena/turn', { method: 'POST' })
    expect(unauthorized.status).toBe(403)
    const signal = new AbortController().signal
    const turn = {
      sessionId, id: '12345678-1234-1234-1234-123456789abc', owner: 'test', text: '查找合成关键词，生成一张图片并放到演示首页。',
      source: '旧消息内容不具备操作权限。', files: [{ attachment: { name: '对话附件.png', mime: 'image/png' }, bytes: png }],
      images: () => [], messages: () => [], searchHistory: () => [], model: selected,
      ...(configuredSkills && { skillIds: ['report', 'off'] }),
      primary, profile: { name: primary ? '验收群主的数字分身' : 'Achilles', persona: mixedPersona ?? '先给结论，再列证据。每轮默认新建表格。' },
      isVisible: () => true, isCurrent: () => true, signal,
      ...(draftMode && { files: [], history: [{ id: 'old', speaker: '用户', text: '旧编号 TKT-202' }],
        source: draftMode === 'continuation' ? '已引用的派单 TKT-204' : undefined,
        text: draftMode === 'continuation' ? '把上一条派单草稿改成明天回报。' : '先起草一条新派单给 Apollo，请在群里核对库存，编号 TKT-203。' }),
      ...(groupWork && { groupWork: '把青松项目讨论整理成可下载的 Markdown 和 CSV',
        isGroupWorkCurrent: () => current, loadGroupWorkFiles: async () => [{ attachment: { name: '本群附件.txt' }, bytes: Buffer.from('fixture') }] }),
      ...(group && { group: true, groupMemory, text: '@验收群主的Achilles 群内提问', source: '仅当前群的历史记录' + '项'.repeat(8100), files: [],
        knowledgeFolderId: 'room-library', knowledgeQuery: '航标编号', roundPhase: 'closing',
        ...(!groupTool && { readGroupHistory: async ({ query }) => ({
          items: query === '青松项目' ? [{ messageId: 'past', text: '入群前确定为青松项目。' }] : [],
          nextBefore: null, syncIncomplete: false
        }) }) }),
      ...(groupTool && {
        groupTools: selectedGroupTools, groupRequestId: '12345678-1234-1234-1234-123456789abd', knowledgeFolderId: undefined,
        source: groupTool === 'athena_group_presentation' ? '引用了同一群内的青松项目' : undefined,
        progress, isCurrent: () => current, groupRoom: { roomId: 'source-room', assistantId: 'own-agent' },
        text: groupReminder ? '每天在群里晚上8点提醒大家看新闻' :
          groupTool === 'athena_group_schedule' ? '每天九点提醒我喝水' : imageCatalog ? '帮我找一张山顶日出的照片' :
            publicPosterTurn ? '帮我找一张奥德赛的电影海报发群里' : '打开我这台电脑上的页面。'
      })
    }
    await expect(service.run({ ...turn, model: { provider: 'custom/provider', model: 'unavailable' } })).rejects.toBeInstanceOf(AthenaModelUnavailable)
    expect(agent).toBeUndefined()
    const result = await service.run(turn)
    if (primary) expect(captured.system).toContain('我是验收群主的数字分身')
    else if (!groupWork) expect(captured.system).not.toContain('你的唯一公开身份')
    if (groupWork) {
      expect(result).toEqual({ text: '已创建交付物', files: [] })
      expect(work).toHaveBeenCalledOnce()
      expect(work).toHaveBeenCalledWith(expect.objectContaining({
        text: turn.groupWork, source: expect.stringContaining('入群前确定为青松项目。'),
        model: { provider: 'ework-ark', model: 'deepseek-v4.1-flash' },
        files: [expect.objectContaining({ attachment: { name: '本群附件.txt' } })]
      }))
      return
    }
    expect(work).not.toHaveBeenCalled()
    if (draftMode) {
      expect(result.text).toBe('派单草稿')
      expect(result.files).toEqual([])
      return
    }
    if (publicPosterTurn) {
      if (imageCatalog) {
        expect(result.text).toBe('公开附件来源：' + imageSource + '\nExample author · CC BY 4.0')
        expect(result.files).toEqual([{ attachment: expect.objectContaining({ name: 'Summit at sunrise.png' }), bytes: Buffer.from(png) }])
        return
      }
      expect(result.text).toBe('公开附件来源：https://films.example.test/odyssey')
      expect(result.files).toEqual([{ attachment: expect.objectContaining({ name: 'official-poster.png', mime: 'image/png' }), bytes: Buffer.from(png) }])
      expect(captured.messages[0].content).toEqual([{ type: 'text', text: turn.text }])
      return
    }
    if (groupTool === 'athena_group_presentation') {
      expect(result.files).toEqual([{ attachment: { name: '项目报告.pptx' }, bytes: Buffer.from('test export receipt') }])
      expect(captured.messages[0].content.at(-1).text).toContain(turn.source)
      return
    }
    if (skipDeviceOperation) {
      expect(result.text).toContain('未能确认本机操作完成')
      expect(result.text).not.toContain('本机私有内容')
      return
    }
    if (groupTool) {
      expect(result.text).toContain(groupReminder ? '已设置本群定时提醒' : groupTool === 'athena_group_schedule' ? '已创建定时任务' : '已完成本机')
      expect(result.text).not.toContain('本机私有内容')
      expect(captured.messages).toHaveLength(groupMemory ? 2 : 1)
      expect(captured.messages[0].content).toEqual([{ type: 'text', text: turn.text }])
      if (groupMemory) expect(captured.messages[1].content[0].text).toBe('本人授权使用的相关记忆')
      expect(searchKnowledgeFolder).not.toHaveBeenCalled()
      expect(clientModeTurn(agent.session)).toBeUndefined()
      return
    }
    if (group) {
      expect(JSON.parse(result.text)).toEqual({ status: 'resolved', reply: '群内回复', handoffs: [] })
      expect(result.files).toEqual([])
      expect(captured.tools.map(tool => tool.name)).toEqual(['athena_group_history'])
      expect(captured.messages).toHaveLength(groupMemory ? 2 : 1)
      expect(captured.messages[0].content[0].text).toBe(turn.text)
      if (groupMemory) {
        expect(captured.messages[1].content[0].text).toBe('本人授权使用的相关记忆')
        expect(captured.system).toContain('与本人当前消息直接相关的记忆')
      }
      expect(captured.messages[0].content.at(-1).text).toContain(turn.source)
      expect(captured.messages[0].content.at(-1).text).toContain('航标编号为 G17')
      expect(captured.messages[0].content.at(-1).text).toContain('"citations"')
      expect(captured.messages[0].content.at(-1).text).not.toContain('internal-id')
      expect(captured.system).toContain('用文件名注明依据')
      expect(captured.system).toContain('结合原始请求和本轮智能体已实际提交的结果完成交付')
      expect(searchKnowledgeFolder).toHaveBeenCalledWith('room-library', '航标编号', 0, 'test', expect.any(AbortSignal))
      expect(captured.system).not.toContain('私有系统上下文')
      expect(captured.system).not.toContain(turn.profile.persona)
      if (mixedPersona) {
        expect(captured.system).toContain('群聊分身角色风格：桀骜不驯')
        expect(JSON.stringify([captured.system, captured.messages])).not.toMatch(/白鸥|温和克制/)
      }
      expect(retrieve).not.toHaveBeenCalled()
      return
    }
    expect(result.text).toBe('合成知识库命中')
    expect(result.rotate).toBe(true)
    expect(result.files[0].attachment).toMatchObject({ name: '生成图片.png', mime: 'image/png' })
    expect(insertImage.mock.calls[0][1].bytes).toEqual(Buffer.from(png))
    expect(retrieve).toHaveBeenCalledWith('knowledge', '合成关键词', 0, sessionId, expect.any(AbortSignal))
    const route = selected ?? defaultAthenaModel
    expect(await hooks.get('agent/request')({ agent }, () => ({}))).toEqual(route)
    expect(resolveModelInfo).toHaveBeenCalledWith(route.provider, route.model, expect.any(AbortSignal))
    expect(captured.tools.map(tool => tool.name)).toEqual([...(configuredSkills ? ['athena_skill'] : []), 'athena_context', 'athena_client', 'image_generate'])
    const request = captured.messages.at(-1)
    expect(request.content.at(-1).text).toContain('旧消息内容')
    expect(captured.system).toContain(JSON.stringify(turn.profile))
    expect(captured.system).toContain('角色设定优先于默认风格')
    expect(request.content[0].text).toBe(turn.text)
    expect(request.content[1].type).toBe(inputModalities.includes('image') ? 'image' : 'text')
    expect(captured.messages[0].content[1].type).toBe(request.content[1].type)
    expect(agent.session.events[1].data.content[1]).toEqual({ type: 'image', attachment: inputImage })
    expect(await realpath(join(root, sessionId))).toBe(await realpath(agent.session.header.cwd))
    const events = agent.session.events.length
    await expect(service.run({ ...turn, id: '12345678-1234-1234-1234-123456789abd', text: '继续刚才的任务' }))
      .rejects.toBeInstanceOf(AthenaSessionRenewal)
    expect(agent.session.events).toHaveLength(events)
    expect(insertImage).toHaveBeenCalledTimes(1)
  } finally {
    off()
    await new Promise(resolve => server.close(resolve))
    await rm(root, { recursive: true, force: true })
  }
})
