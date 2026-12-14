import { mkdtemp, mkdir, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { isAssistantWorkRevision, readAssistantDeliverables, runAssistantWork, settleGroupWork } from '../src/main/messaging/assistant-work'
import { readGroupTaskFiles, shareGroupTaskFile } from '../src/main/messaging/group-task-files'
import { packageAttachment } from '../src/main/messaging/attachments'
import type { Rpc } from '../src/main/scheduled/task-runner'
import { groupReferenceQueries, selectGroupReference } from '../src/main/messaging/group-context'
import type { MessagingMessage } from '../src/shared/messaging'
import { visibleGroupWorkMessage } from '../packages/dsh-research-task-runtime/group-work-display.js'

it('recognizes corrections to a running report without capturing a new request', () => {
  expect(isAssistantWorkRevision('请修改研报内容，只保留可验证的数据')).toBe(true)
  expect(isAssistantWorkRevision('请写一份新研报')).toBe(false)
})

it.each([undefined, 'athena-work-' + 'e'.repeat(64)])('runs the original owner task and reports real tool progress with session %s', async requestedSessionId => {
  const workSessionId = requestedSessionId ?? 'work-session'
  const progress = vi.fn()
  let requestId: string | undefined
  let polls = 0
  const rpc = vi.fn(async (method, _args, id) => {
    if (method === 'session.create') return { sessionId: workSessionId }
    if (method === 'session.models') return { current: 'selected' }
    if (method === 'session.prompt') { requestId = id; return {} }
    if (method === 'session.history') return { events: [
      { event: { type: 'user/message', data: { message: { source: { rpcId: requestId } } } } },
      { event: { type: 'tool/call', data: { name: 'web_search' } } },
      ...(polls++ === 0 ? [] : [
        { event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '执行结果' }] } } } },
        { event: { type: 'turn/end', data: { reason: { kind: 'completed' } } } }
      ])
    ] }
    return {}
  })
  const signal = new AbortController().signal
  const model = requestedSessionId ? { provider: 'ework-ark', model: 'deepseek-v4.1-flash' } : undefined
  const result = await runAssistantWork(rpc as Rpc, 'workspace', '整理任务资料', () => {}, signal, progress, { sessionId: requestedSessionId, model })
  expect(rpc.mock.calls[0]?.[1]).toEqual({ workspaceId: 'workspace', ...(requestedSessionId && { sessionId: requestedSessionId }) })
  expect(rpc.mock.calls.find(([method]) => method === 'session.prompt')?.[1])
    .toEqual({ sessionId: workSessionId, mode: 'queue', clientMode: 'conversation', content: [{ type: 'text', text: '整理任务资料' }] })
  expect(progress.mock.calls).toEqual([['正在启动工作'], ['正在查找公开资料']])
  expect(result).toMatchObject({ completed: true, text: expect.stringContaining('执行结果') })
  if (model) expect(rpc.mock.calls.find(([method]) => method === 'session.selectModel')?.[1])
    .toEqual({ sessionId: workSessionId, ...model, rememberDefault: false })
  expect(rpc.mock.calls.some(([method]) => method === 'session.cancel')).toBe(false)
})

it('stores only the user task while binding group evidence to its admitted work request', async () => {
  const released = vi.fn()
  const bindGroupContext = vi.fn(() => released)
  let requestId: string | undefined
  const rpc = vi.fn(async (method, _args, id) => {
    if (method === 'session.create') return { sessionId: 'work-session' }
    if (method === 'session.models') return { current: 'selected' }
    if (method === 'session.prompt') {
      requestId = id
      expect(bindGroupContext).toHaveBeenCalledWith('work-session', id)
    }
    if (method === 'session.history') return { events: [
      { event: { type: 'user/message', data: { source: { rpcId: requestId } } } },
      { event: { type: 'turn/end', data: { reason: { kind: 'completed' } } } }
    ] }
    return {}
  })
  const result = await runAssistantWork(rpc as Rpc, 'workspace', '根据上一条做附件', () => {}, new AbortController().signal,
    undefined, { bindGroupContext, outputFolder: '交付-测试' })
  expect(result.completed).toBe(true)
  expect(rpc.mock.calls.find(([method]) => method === 'session.prompt')?.[1]).toEqual({
    sessionId: 'work-session', mode: 'queue', clientMode: 'group-work', content: [{ type: 'text', text: '根据上一条做附件' }]
  })
  expect(released).toHaveBeenCalledOnce()
})

it('keeps quote and relevant older messages under the initial byte budget', () => {
  const entry = (id: string, text: string): MessagingMessage => ({
    id, text, conversationId: 'room', senderName: '测试成员', senderId: 'member',
    createdAt: 1, attachments: [], mentions: [], status: 'sent'
  })
  const recent = Array.from({ length: 160 }, (_, index) => entry('recent-' + index, '长消息🤔'.repeat(250)))
  const quote = entry('quote', '按这条走')
  const related = entry('older', '青梧项目的交接编号是 QA-3821')
  const evidence = selectGroupReference({ mode: 'reference', syncIncomplete: false, request: entry('request', '整理 QA-3821'),
    quote, replyChain: [entry('parent', '原始要求')], recent, related: [related, quote], candidates: [] })
  expect(groupReferenceQueries('根据「青梧项目」QA-3821 的记录导出 .csv')).toEqual(expect.arrayContaining(['青梧项目', 'QA-3821']))
  expect(evidence.quotedMessage?.messageId).toBe('quote')
  expect(evidence.replyChain.map(item => item.messageId)).toEqual(['parent'])
  expect(evidence.related.map(item => item.messageId)).toEqual(['older'])
  expect(evidence.recent.length).toBeLessThanOrEqual(6)
  expect(evidence.olderMessagesOmitted).toBe(true)
  expect(Buffer.byteLength(JSON.stringify(evidence))).toBeLessThanOrEqual(6 * 1024)
})

it('hides the internal block from legacy work messages without altering their source', () => {
  const history = { source: { kind: 'user', clientMode: 'group-work' }, content: [
    { type: 'text', text: '把今天的工作整理成文件' },
    { type: 'text', text: '<group-work-context>\n原始内部参考资料\n</group-work-context>' }
  ] }
  expect(visibleGroupWorkMessage(history).content).toEqual([history.content[0]])
  expect(history.content).toHaveLength(2)
  const plain = { ...history, source: { kind: 'user', clientMode: 'conversation' } }
  expect(visibleGroupWorkMessage(plain)).toBe(plain)
})

it('lists a requested local folder and reads only explicitly named regular files', async () => {
  const home = await mkdtemp(join(tmpdir(), 'athena-owner-files-'))
  const signal = new AbortController().signal
  try {
    await mkdir(join(home, 'Desktop'))
    await writeFile(join(home, 'Desktop', 'summary.txt'), '验收文件内容')
    await symlink(join(home, 'Desktop', 'summary.txt'), join(home, 'Desktop', 'link.txt'))
    const list = await readGroupTaskFiles('桌面上有哪些文件？', { kind: 'list', path: '~/Desktop' }, signal, home)
    expect(list).toEqual({
      items: [{ name: 'summary.txt', type: 'file' }], truncated: false, total: 1, offset: 0,
      counts: { files: 1, directories: 0, applications: 0 }
    })
    await expect(readGroupTaskFiles('读取 ~/Desktop/summary.txt', { kind: 'read', path: '~/Desktop/summary.txt' }, signal, home))
      .resolves.toEqual({ name: 'summary.txt', text: '验收文件内容', truncated: false })
    await expect(readGroupTaskFiles('读取桌面文件', { kind: 'read', path: '~/Desktop/summary.txt' }, signal, home)).rejects.toThrow('完整路径')
    await expect(readGroupTaskFiles('读取 ~/Desktop/link.txt', { kind: 'read', path: '~/Desktop/link.txt' }, signal, home)).rejects.toThrow('链接')
  } finally { await rm(home, { recursive: true, force: true }) }
})

it('collects only generated files in the designated delivery directory', async () => {
  const home = await mkdtemp(join(tmpdir(), 'athena-work-deliverables-'))
  try {
    const canonical = await realpath(home)
    const delivery = join(canonical, 'delivery')
    await mkdir(delivery)
    await writeFile(join(canonical, 'private.txt'), '原始文件')
    await writeFile(join(delivery, '报告.txt'), '生成结果')
    await symlink(join(canonical, 'private.txt'), join(delivery, 'linked.txt'))
    const result = await readAssistantDeliverables(delivery, () => {})
    expect(result.files.map(file => [file.attachment.name, Buffer.from(file.bytes).toString()])).toEqual([['报告.txt', '生成结果']])
  } finally { await rm(home, { recursive: true, force: true }) }
})

it('shares exact original bytes only for an unambiguous requested file', async () => {
  const home = await mkdtemp(join(tmpdir(), 'athena-owner-share-'))
  const signal = new AbortController().signal
  const bytes = Buffer.from([0, 47, 81, 255, 42])
  try {
    await mkdir(join(home, 'Desktop', 'project'), { recursive: true })
    await writeFile(join(home, 'Desktop', 'project', '验收文件.dat'), bytes)
    await writeFile(join(home, 'Desktop', '其他文件.dat'), '其他内容')
    const exact = await shareGroupTaskFile('请发送「~/Desktop/project/验收文件.dat」到本群', { path: '~/Desktop/project/验收文件.dat' }, signal, home)
    expect(Buffer.from(exact.bytes)).toEqual(bytes)
    const found = await shareGroupTaskFile('找到桌面的「验收文件.dat」并发到本群', { filename: '验收文件.dat' }, signal, home)
    expect(Buffer.from(found.bytes)).toEqual(bytes)
    await expect(shareGroupTaskFile('找到桌面的「验收文件.dat」并发到本群', { filename: '其他文件.dat' }, signal, home)).rejects.toThrow('明确给出')
    await writeFile(join(home, 'Desktop', '验收文件.dat'), '同名文件')
    await expect(shareGroupTaskFile('找到桌面的「验收文件.dat」并发到本群', { filename: '验收文件.dat' }, signal, home)).rejects.toThrow('找到同名')
    await symlink(join(home, 'Desktop', '其他文件.dat'), join(home, 'Desktop', '链接.dat'))
    await expect(shareGroupTaskFile('发送「~/Desktop/链接.dat」到本群', { path: '~/Desktop/链接.dat' }, signal, home)).rejects.toThrow('链接')
  } finally { await rm(home, { recursive: true, force: true }) }
})

it('answers recommendations inline even if work left incidental files, and honors explicit downloads', () => {
  const body = '首选当地糕点，方便携带。'
  const model = { completed: true, text: body, body }
  const html = packageAttachment('速查卡.html', Buffer.from('<h1>速查卡</h1>'))
  const list = packageAttachment('清单.md', Buffer.from(body))
  for (const question of ['帮我研究一下，在长春旅游有什么值得带回北京的东西，最好是在高新洲际酒店可以通过叫外卖买到的',
    '不要文件，直接告诉我什么最推荐', '只要文字回复，这份研报讲了什么？', 'Which one would you recommend?']) {
    expect(settleGroupWork(question, model, [html, list], true)).toMatchObject({ text: body, files: [], groupWorkResult: { completed: true } })
  }
  expect(settleGroupWork('把推荐清单做成 HTML 文件', model, [html], false).files).toEqual([html])
})

it('requires the requested document and refuses a draft or invalid PowerPoint as completion', async () => {
  const request = '用易方达ppt规范做一个介绍奥德赛电影的ppt'
  const model = { completed: true, text: '这里是逐页文稿', body: '这里是逐页文稿' }
  const outline = packageAttachment('提纲.md', Buffer.from('第一章'))
  expect(settleGroupWork(request, model, [outline], false)).toMatchObject({
    groupWorkResult: { completed: false }, files: [], text: expect.stringContaining('PPTX')
  })
  expect(settleGroupWork(request, model, [packageAttachment('错误.pptx', Buffer.from('文稿'))], false))
    .toMatchObject({ groupWorkResult: { completed: false }, files: [] })
  const deck = packageAttachment('交付.pptx', await readFile(
    new URL('../skills/efund-ppt-maker/assets/efund-ework-onepage.pptx', import.meta.url)))
  expect(settleGroupWork(request, model, [deck], false)).toMatchObject({
    groupWorkResult: { completed: true }, files: [deck]
  })
  const mixed = '请生成一份 PPTX 和一个 5 秒 MP4 视频并发到群里'
  const video = packageAttachment('演示.mp4', Buffer.from('0000ftypisom0000'))
  const invalidVideo = packageAttachment('坏视频.mp4', Buffer.from('这里是脚本'))
  expect(settleGroupWork(mixed, model, [deck, video], false)).toMatchObject({
    groupWorkResult: { completed: true }, files: [deck, video]
  })
  expect(settleGroupWork(mixed, model, [deck, invalidVideo], false)).toMatchObject({
    groupWorkResult: { completed: false }, files: [], text: expect.stringContaining('视频')
  })
})

it('applies a revision in the same work session and ignores the superseded output', async () => {
  const original = { id: 'original', text: '生成草稿.txt' }
  const revised = { id: 'revised', text: '改成终稿.md，只写新要求' }
  let revision = original
  let requestId: string | undefined
  const progress = vi.fn()
  const rpc = vi.fn(async (method, _args, id) => {
    if (method === 'session.create') return { sessionId: 'same-session' }
    if (method === 'session.models') return { current: 'selected' }
    if (method === 'session.prompt') requestId = id
    if (method === 'session.history') {
      const text = revision === original ? '旧输出' : '新输出'
      revision = revised
      return { events: [
        { event: { type: 'user/message', data: { message: { source: { rpcId: requestId } } } } },
        { event: { type: 'assistant/message', data: { message: { content: [{ type: 'text', text }] } } } },
        { event: { type: 'turn/end', data: { reason: { kind: 'completed' } } } }
      ] }
    }
    return {}
  })
  const result = await runAssistantWork(rpc as Rpc, 'workspace', original.text, () => {}, new AbortController().signal, progress, {
    revision: () => revision,
    prepareRevision: async (current: typeof original) => current.id + '-output'
  })
  expect(result).toMatchObject({ completed: true, body: '新输出', revision: revised, outputFolder: 'revised-output' })
  expect(rpc.mock.calls.filter(([method]) => method === 'session.create')).toHaveLength(1)
  expect(rpc.mock.calls.filter(([method]) => method === 'session.prompt').map(([, args]) => args)).toEqual([
    expect.objectContaining({ sessionId: 'same-session', content: [{ type: 'text', text: expect.stringContaining(original.text) }] }),
    expect.objectContaining({ sessionId: 'same-session', content: [{ type: 'text', text: expect.stringContaining(revised.text) }] })
  ])
})
