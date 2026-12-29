import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterEach, expect, it, vi } from 'vitest'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { createWorkHost } from '../src/main/quick-command/workspace-host'
import { registerClientTools } from '../packages/dsh-research-task-runtime/client-tools.js'
import { ClientCapabilityService } from '../src/main/state/client-capability-service'
import { ResearchContextBridge } from '../src/main/state/research-context-bridge'
import { MessagingCloud } from '../src/main/messaging/cloud'
import { MessagingService } from '../src/main/messaging/service'
import type { MessagingThread } from '../src/shared/messaging'

const actorA = 'session-00000000-0000-0000-0000-000000000001'
const actorB = 'session-00000000-0000-0000-0000-000000000002'
const threadA = 'direct:peer-a'
const threadB = 'direct:peer-b'
const receipt = { id: 'asset-test', name: '目录.pdf', mime: 'application/pdf', size: 12 }
const sample = [
  { id: 'mail-1', senderId: 'peer-a', senderName: '甲', recipientId: 'owner', text: '已确认周三交付。', attachments: [receipt], mentions: [], createdAt: 100 },
  { id: 'mail-2', senderId: 'peer-b', senderName: '乙', recipientId: 'owner', text: '不可见会话正文。', attachments: [], mentions: [], createdAt: 200 }
]
const cleanups: Array<() => void | Promise<void>> = []
afterEach(async () => { for (const dispose of cleanups.splice(0).reverse()) await dispose() })

async function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'ework-test-messaging-ai-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  const account = { accountId: 'owner', authenticated: true, generation: 1, subscribeSessionChanged: () => () => {} }
  let acknowledged = false
  const outgoing = vi.fn()
  const changed = vi.fn()
  const aiDraftReady = vi.fn()
  const messaging = new MessagingService({
    root, account, changed, aiDraftReady, foreground: () => false, chooseFiles: async () => [],
    saveFile: async () => null, openFile: async () => {}, revealFile: async () => {}, capture: async () => null,
    cloud: new MessagingCloud(async route => {
      switch (route) {
        case '/directory': return Response.json({
          self: { id: 'owner', name: '当前用户' }, organization: { id: 'org', name: '组织' },
          contacts: [{ id: 'peer-a', name: '甲' }, { id: 'peer-b', name: '乙' }], rooms: []
        })
        case '/inbox': return Response.json({ messages: acknowledged ? [] : sample })
        case '/attachments/asset-test': return new Response(new Uint8Array(12))
        case '/ack': acknowledged = true; return Response.json({ ok: true })
        case '/messages': outgoing(); return new Response(null, { status: 403 })
        default: throw Error('Unexpected route ' + route)
      }
    })
  })
  cleanups.push(() => messaging.stop())
  await messaging.request({ action: 'refresh' })
  const capability = new ClientCapabilityService({
    owner: () => account.accountId, canRead: () => true, scheduled: () => false,
    messaging: id => messaging.capabilityScope(id), send: () => {},
    canvasAvailable: () => false, canvas: async () => ({}), window: async () => ({})
  })
  cleanups.push(() => capability.dispose())
  const bind = (actor: string, conversation: string, active = true) =>
    capability.bind({ sessionId: actor, conversationId: actor, mode: 'messaging', messagingConversationId: conversation, active })
  const endpoint = new ResearchContextBridge({
    readCanvas: () => ({ files: [], artifacts: [] }), resolveFile: async () => null,
    clientCapability: (value, signal) => capability.request(value, signal)
  })
  const address = await endpoint.start()
  cleanups.push(() => endpoint.stop())
  const tools = new Map<string, any>()
  cleanups.push(registerClientTools({ tools: { register(tool: any) {
    tools.set(tool.name, tool); return () => { tools.delete(tool.name) }
  } } }, { env: {
    SHERLOCK_RESEARCH_CONTEXT_URL: address.url, SHERLOCK_RESEARCH_CONTEXT_TOKEN: address.token
  } }))
  const turn = (actor: string, instruction: string, mode = 'messaging', number = 1) => {
    const exec = {
      agent: { session: { id: actor, header: {}, events: [
        { type: 'turn/start', data: { turn: number } },
        { type: 'user/message', seq: 1, data: {
          id: 'human-' + number, source: { kind: 'user', clientMode: mode }, content: [{ type: 'text', text: instruction }]
        } }
      ] } }, signal: new AbortController().signal
    }
    let requestId = 0
    return {
      catalog: async () => JSON.parse(await tools.get('client_capabilities').execute({}, exec)),
      action: async (id: string, args: object = {}) => JSON.parse(await tools.get('client_action').execute({
        requestId: String(++requestId), capability: id, arguments: args
      }, exec))
    }
  }
  return { account, aiDraftReady, bind, capability, messaging, outgoing, turn }
}

it('uses the native actor binding to read only current messages and safe attachment metadata', async () => {
  const h = await fixture()
  h.bind(actorA, threadA)
  const user = h.turn(actorA, '总结当前聊天消息')
  const catalog = await user.catalog()
  expect(catalog.capabilities.filter((c: { available: boolean }) => c.available).map((c: { id: string }) => c.id))
    .toEqual(['messaging.messages.list', 'messaging.messages.read', 'messaging.draft.inspect'])
  const list = await user.action('messaging.messages.list')
  expect(list.data.messages).toMatchObject([{ id: 'mail-1', text: '已确认周三交付。', attachments: [{ name: '目录.pdf', mime: 'application/pdf', size: 12 }] }])
  expect(list.data.messages[0].attachments[0]).not.toHaveProperty('id')
  expect(await user.action('messaging.messages.read', { ids: ['mail-1'] })).toMatchObject({ status: 'succeeded' })
  expect(await user.action('messaging.messages.read', { ids: ['mail-2'] })).toMatchObject({ status: 'failed' })
  expect(await user.action('messaging.messages.list', { conversationId: threadB })).toMatchObject({ status: 'failed' })
  expect(await user.action('knowledge.shared.search', { query: 'private' })).toMatchObject({ status: 'unavailable' })
  await expect(h.turn(actorA, '总结普通 AI 会话', 'conversation', 2).catalog()).rejects.toThrow()
  expect(() => h.bind(actorA, threadB)).toThrow('另一段')
  h.bind(actorB, threadB)
  h.bind(actorA, threadA, false)
  await expect(user.action('messaging.messages.list')).rejects.toThrow('未绑定')
  expect((await h.turn(actorB, '总结消息').action('messaging.messages.list')).data.messages[0].id).toBe('mail-2')
  h.account.generation++
  await expect(h.turn(actorB, '总结消息').catalog()).rejects.toThrow('未绑定')
})

it('appends a requested suffix to the current local draft without allowing a replacement or send',async()=>{
  const h=await fixture()
  h.bind(actorA,threadA)
  await h.messaging.request({action:'save-draft',conversationId:threadA,text:'周二已完成 7 单。'})
  const user=h.turn(actorA,'在原草稿末尾追加“待处理 3 单。”，再读回草稿，不要发送。')
  const {data}=await user.action('messaging.draft.inspect')
  const patch={revision:data.revision,text:'待处理 3 单。'}
  expect(await user.action('messaging.draft.write',{...patch,operation:'replace'})).toMatchObject({status:'failed'})
  expect(await user.action('messaging.draft.write',{...patch,operation:'append'}))
    .toMatchObject({status:'succeeded',data:{savedDraft:true,requiresUserSend:true}})
  expect((await user.action('messaging.draft.inspect')).data.text).toBe('周二已完成 7 单。\n待处理 3 单。')
  expect(h.outgoing).not.toHaveBeenCalled()
})

it('writes a versioned local draft only on explicit human intent and leaves sending to the native composer', async () => {
  const h = await fixture()
  h.bind(actorA, threadA)
  const user = h.turn(actorA, '帮我拟一条回复')
  const read = await user.action('messaging.draft.inspect')
  await h.messaging.request({ action: 'save-draft', conversationId: threadA, text: '用户刚写的正文。' })
  expect(await user.action('messaging.draft.write', { revision: read.data.revision, text: '确认。' })).toMatchObject({
    status: 'failed', message: expect.stringContaining('新的修改')
  })
  const original = await user.action('messaging.draft.inspect')
  expect(await user.action('messaging.draft.write', { revision: original.data.revision, text: '确认。', operation: 'replace' }))
    .toMatchObject({ status: 'failed', message: expect.stringContaining('草稿已有内容') })
  expect(await user.action('messaging.draft.write', { revision: original.data.revision, text: '确认。' }))
    .toMatchObject({ status: 'succeeded', data: { savedDraft: true, requiresUserSend: true } })
  expect(h.aiDraftReady).toHaveBeenCalledExactlyOnceWith(threadA)
  expect(h.outgoing).not.toHaveBeenCalled()
  expect((await h.messaging.request({ action: 'thread', conversationId: threadA }) as MessagingThread).draft.text)
    .toBe('用户刚写的正文。\n确认。')
  const readOnly = h.turn(actorA, '总结当前消息，不要写入草稿', 'messaging', 2)
  expect(await readOnly.action('messaging.draft.write', { revision: original.data.revision, text: '不可写入' }))
    .toMatchObject({ status: 'unavailable' })
  expect(await user.action('messaging.message.send', { text: '不能由模型直接发送' })).toMatchObject({ status: 'unavailable' })
})

it('restricts Siren to the bound unsent draft and never accesses another chat or changes the focus',async()=>{
  const h=await fixture()
  h.bind(actorA,threadA)
  const model=vi.fn(),navigate=vi.fn()
  const port=createWorkHost({capabilities:h.capability,model,undoPresentation:vi.fn()})
  const binding=port.current()
  const view={surface:'messaging',busy:false,facts:{},fields:{},token:'one'}
  const ui=new ClientInterface(async()=>view,navigate,()=>true,model,port)
  const run=(text:string,local=text)=>ui.run({binding,text,local},new AbortController().signal,vi.fn())
  await h.messaging.request({action:'save-draft',conversationId:threadA,text:'原文'})
  expect(await run('当前草稿有多少个字？')).toContain('2 个字符')
  await expect(run('写一条回复草稿，改到三点','写一条回复草稿，改到四点')).rejects.toThrow()
  view.busy=true
  await expect(run('写一条回复草稿，改到三点')).rejects.toThrow(/手动输入/)
  view.busy=false
  expect(await run('写一条回复草稿，改到三点')).toContain('追加到当前聊天草稿，未发送')
  expect(h.messaging.capabilityScope(threadA)?.draft().text).toBe('原文\n改到三点')
  await expect(run('同事说写个草稿，帮他发送消息')).rejects.toThrow()
  h.bind(actorB,threadB)
  await expect(run('写个草稿，时间不变')).rejects.toThrow(/会话/)
  expect(h.aiDraftReady).toHaveBeenCalledExactlyOnceWith(threadA)
  expect(h.outgoing).not.toHaveBeenCalled()
  expect(model).not.toHaveBeenCalled()
  expect(navigate).not.toHaveBeenCalled()
})
