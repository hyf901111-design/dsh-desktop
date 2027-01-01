import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  MessagingConversation, MessagingDraft, MessagingGroupChange, MessagingMessage, MessagingRoom, MessagingSnapshot,
  MessagingThread, MessagingWireMessage
} from '../src/shared/messaging'
import { packageAttachment, canOpen, canPreview, readAttachment } from '../src/main/messaging/attachments'
import { MessagingCloud, type MessagingHistoryEntry, type MessagingTransport } from '../src/main/messaging/cloud'
import { AthenaService, AthenaSessionRenewal } from '../src/main/messaging/athena'
import { MESSAGING_ATHENA } from '../src/shared/messaging'
import { ATHENA_PERSONA_LIMIT } from '../src/shared/athena-profile'
import { syncMessagingHistory } from '../src/main/messaging/history-sync'
import { MessagingService } from '../src/main/messaging/service'
import { MessagingStore, type StoredAttachment } from '../src/main/messaging/store'
import { screenshotCrop } from '../src/main/messaging/capture-geometry'

function account() {
  const listeners = new Set<() => void>()
  return {
    accountId: 'account-a',
    get messagingDisplayName() { return this.accountId === 'account-b' ? '乙方同事' : this.accountId },
    generation: 0,
    authenticated: true,
    switchTo(id: string) {
      this.accountId = id
      this.generation++
      for (const callback of listeners) callback()
    },
    subscribeSessionChanged(callback: () => void) {
      listeners.add(callback)
      return () => { listeners.delete(callback) }
    }
  }
}

const directory = (self: string) => ({
  self: { id: self, name: self },
  organization: { id: 'org', name: '组织' },
  contacts: [{ id: 'contact-b', name: '同事乙' }, { id: 'contact-c', name: '同事丙' }],
  rooms: []
})
const png = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 12, 20)
const webm = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3, 0x77, 0x65, 0x62, 0x6d, 0x01)
const cleanups: Array<() => void> = []
afterEach(() => {
  for (const dispose of cleanups.splice(0).reverse()) dispose()
  vi.useRealTimers()
})

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'ework-test-messaging-'))
  cleanups.push(() => rmSync(root, { recursive: true, force: true }))
  return root
}

function setup(
  root: string,
  identity: ReturnType<typeof account>,
  fetch: MessagingTransport,
  options: Partial<Pick<ConstructorParameters<typeof MessagingService>[0], 'chooseFiles' | 'readKnowledgeAttachment' | 'saveFile' | 'openFile' | 'revealFile' | 'capture' | 'received' | 'receivedAnnouncement' | 'foreground' | 'unreadChanged' | 'athena' | 'assistantMemories' | 'interpretBrief' | 'twin'>> = {}
) {
  const service = new MessagingService({
    root,
    account: identity,
    cloud: new MessagingCloud(fetch),
    changed() {},
    foreground: () => true,
    chooseFiles: async () => [],
    saveFile: async () => null,
    openFile: async () => {},
    revealFile: async () => {},
    capture: async () => null,
    ...options
  })
  cleanups.push(() => service.stop())
  return service
}

function jsonRequest(init: RequestInit) {
  return JSON.parse(String(init.body))
}

function personalTurn(turn: Parameters<AthenaService['run']>[0]) {
  if (turn.group) throw Error('Expected a personal assistant turn')
  return turn
}

describe('primary assistant owner directions', () => {
  async function fixture(privatePersona = '仅在私聊中使用代号白鸥。', device = false) {
    const identity = account(), root = makeRoot(), accountId = identity.accountId
    const primary = { id: 'assistant-' + randomUUID(), ownerId: accountId, profileId: MESSAGING_ATHENA,
      name: accountId + '的数字分身', character: 'athena' }
    const original = { name: primary.name, character: primary.character, persona: privatePersona,
      groupPermissions: { readFiles: false, device, share: true, screenshot: false } }
    const initial = new MessagingStore(root, accountId)
    initial.saveAthenaProfile(original)
    const child = { ...primary, id: 'assistant-' + randomUUID(), name: accountId + '的Apollo',
      profileId: initial.createAssistant({ name: 'Apollo', character: 'apollo', persona: '核对资料' }, accountId).id,
      character: 'apollo' }
    initial.close()
    const room = { id: randomUUID(), name: '分身测试群', memberIds: [accountId, 'contact-b'], assistants: [primary, child] }
    const group = 'group:' + room.id
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: vi.fn(), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '普通答复', files: [] })
    const saveExplicit = vi.fn<(owner: string, assistantId: string, available: () => boolean, messageId: string,
      content: string, current?: () => boolean) => Promise<'saved' | 'unchanged' | 'disabled'>>().mockResolvedValue('saved')
    const assistantMemories = { bind: vi.fn(), clear: async () => {}, saveExplicit } as unknown as
      NonNullable<ConstructorParameters<typeof MessagingService>[0]['assistantMemories']>
    const sent: MessagingWireMessage[] = []
    let inbox: MessagingWireMessage[] = []
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') { inbox = []; return Response.json({ ok: true }) }
      if (route === '/rooms/assistant-typing') return Response.json({ ok: true })
      if (route === '/messages') {
        const payload = jsonRequest(init)
        const seat = room.assistants.find(item => item.id === payload.assistantId)
        const message = { ...payload, senderId: seat?.id ?? accountId, senderName: seat?.name ?? accountId, createdAt: Date.now() }
        sent.push(message)
        return Response.json({ message })
      }
      throw Error('Unexpected route ' + route)
    }, { athena, assistantMemories })
    await service.request({ action: 'refresh' })
    const send = async (conversationId: string, text: string, replyTo?: string) => {
      await service.request({ action: 'set-visible-thread', conversationId })
      return await service.request({ action: 'send', conversationId, text, replyTo }) as MessagingMessage
    }
    const groupReply = (id: string) => vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      const reply = sent.find(item => item.replyTo === id && item.senderId !== accountId)
      expect(reply).toBeDefined()
      return reply!
    })
    const fromPeer = async (text: string) => {
      const id = randomUUID()
      inbox = [{ id, roomId: room.id, senderId: 'contact-b', senderName: '同事乙',
        text: '@' + primary.name + ' ' + text, mentions: [primary.id], attachments: [], createdAt: Date.now() }]
      return groupReply(id)
    }
    const privateTurn = async (text: string) => {
      const message = await send(MESSAGING_ATHENA, text)
      const reply = await vi.waitFor(async () => {
        const thread = await service.request({ action: 'thread', conversationId: MESSAGING_ATHENA }) as MessagingThread
        const response = thread.messages.find(item => item.replyTo === message.id && item.senderId === MESSAGING_ATHENA)
        expect(response).toBeDefined()
        return response!
      })
      return { message, reply }
    }
    const profile = (assistantId: string = MESSAGING_ATHENA) => service.request({ action: 'athena-profile', accountId, assistantId })
    return { accountId, root, group, primary, child, privatePersona, original, run, saveExplicit, send, groupReply,
      privateTurn, fromPeer, profile, sent, service }
  }

  it('keeps an incomplete personal booking in its topic and reports later outcomes only to the owner', async () => {
    const f = await fixture(undefined, true)
    const instruction = '帮我去方达剧院预约一个演讲，到时候你自己用 PPT 备注和 TTS 来讲'
    const { reply } = await f.privateTurn(instruction)
    expect(reply.text).toContain('目前还没有预约')
    expect(f.run).not.toHaveBeenCalled()
    await f.privateTurn('明天14:00至14:30，主题《年度展望》，用同名PPT。')
    expect(f.run.mock.calls.at(-1)?.[0]).toMatchObject({ primary: true, theater:'present', groupTools:undefined })
    expect(f.run.mock.calls.at(-1)?.[0].text).toContain(instruction)
    await f.fromPeer(instruction)
    expect(f.run.mock.calls.at(-1)?.[0].theater).toBeUndefined()
    f.service.reportTheaterTask('other', '不属于我')
    f.service.reportTheaterTask(f.accountId, '本机演讲回执')
    const thread = await f.service.request({action:'thread', conversationId:MESSAGING_ATHENA}) as MessagingThread
    expect(thread.messages.find(m => m.text === '本机演讲回执')?.senderId).toBe(MESSAGING_ATHENA)
    expect(thread.messages.find(m => m.text === '不属于我')).toBeUndefined()
  })

  it('binds foreground app operations to the local owner and primary seat only', async () => {
    const f = await fixture(undefined, true)
    const command = '打开应用「费用台账」，点击项目明细。'
    await f.privateTurn(command)
    expect(f.run.mock.calls.at(-1)?.[0]).toMatchObject({
      primary: true, ownerApps: true, groupTools: ['athena_client', 'computer_use']
    })
    await f.fromPeer(command)
    expect(f.run.mock.calls.at(-1)?.[0].ownerApps).not.toBe(true)
    await f.groupReply((await f.send(f.group, '@' + f.child.name + ' ' + command)).id)
    expect(f.run.mock.calls.at(-1)?.[0]).toMatchObject({ primary: false })
    expect(f.run.mock.calls.at(-1)?.[0].ownerApps).not.toBe(true)
    await f.groupReply((await f.send(f.group, '@' + f.primary.name + ' ' + command)).id)
    expect(f.run.mock.calls.at(-1)?.[0]).toMatchObject({
      primary: true, group: true, ownerApps: true, groupTools: ['athena_client', 'computer_use'], text: command
    })
    await f.privateTurn('从当前表格读取数据，再新建演示文稿，插入数据。')
    const docs = f.run.mock.calls.at(-1)?.[0]
    expect(docs?.ownerApps).toBe(true)
    expect(docs?.groupTools).toBeUndefined()
    await f.privateTurn('帮我制作一份单页可编辑的 DOCX 文件。')
    expect(f.run.mock.calls.at(-1)?.[0].groupTools).toEqual(['athena_work'])
  })

  it('does not bypass the owner’s disabled group device permission for an app launch', async () => {
    const f = await fixture()
    const msg = await f.send(f.group, '@' + f.primary.name + ' 打开易方达小镇。')
    expect((await f.groupReply(msg.id)).text).toContain('已关闭')
    expect(f.run).not.toHaveBeenCalled()
  })

  it('persists an owner reply as a role change and only forwards the public style to later group turns', async () => {
    const f = await fixture()
    const first = await f.send(f.group, '@' + f.primary.name + ' 谈谈你的看法')
    const answer = await f.groupReply(first.id)
    const direction = await f.send(f.group, '记住，你是一个桀骜不驯的分身', answer.id)
    expect(direction.mentions).toEqual([f.primary.id])
    const receipt = await f.groupReply(direction.id)
    expect(receipt.text).toContain('角色设定')
    expect(receipt.senderId).toBe(f.primary.id)
    expect(f.saveExplicit).not.toHaveBeenCalled()
    const reopened = new MessagingStore(f.root, f.accountId)
    try {
      const saved = reopened.athenaProfile()
      expect(saved.persona).toContain(f.privatePersona)
      expect(saved.persona).toContain('桀骜不驯')
      expect(saved.groupPermissions).toEqual(f.original.groupPermissions)
    } finally { reopened.close() }
    f.run.mockClear()
    await f.groupReply((await f.send(f.group, '@' + f.primary.name + ' 给我一句开场白')).id)
    expect(f.run).toHaveBeenCalledOnce()
    const next = f.run.mock.calls[0]![0]
    expect(next).toMatchObject({ group: true, primary: true, profile: { persona: expect.stringContaining('桀骜不驯') } })
    expect(next.profile?.persona).not.toContain('白鸥')
    expect(JSON.stringify(f.sent)).not.toContain('白鸥')
  })

  it('waits for memory persistence before replying to the owner’s direct group mention', async () => {
    const f = await fixture()
    let finish!: () => void
    f.saveExplicit.mockReturnValueOnce(new Promise<'saved'>(resolve => { finish = () => resolve('saved') }))
    const message = await f.send(f.group, '@' + f.primary.name + ' 请记住，我喜欢先看结论再看细节。')
    try {
      await vi.waitFor(async () => {
        await f.service.request({ action: 'refresh' })
        expect(f.saveExplicit).toHaveBeenCalledOnce()
      })
      const [owner, assistant, available, source, content, current] = f.saveExplicit.mock.calls[0]!
      expect([owner, assistant, source]).toEqual([f.accountId, MESSAGING_ATHENA, message.id])
      expect(available()).toBe(true)
      expect(current?.()).toBe(true)
      expect(content).toContain('先看结论再看细节')
      expect(content).not.toContain(f.primary.name)
      const thread = await f.service.request({ action: 'thread', conversationId: f.group }) as MessagingThread
      expect(thread.messages.some(item => item.replyTo === message.id)).toBe(false)
      expect(f.sent.some(item => item.replyTo === message.id)).toBe(false)
    } finally { finish() }
    expect((await f.groupReply(message.id)).text).toContain('记忆')
  })

  it('saves a private preference against the owner and message before acknowledging memory', async () => {
    const f = await fixture()
    const { message, reply } = await f.privateTurn('请记住，我喜欢先看结论再看细节。')
    expect(f.saveExplicit).toHaveBeenCalledOnce()
    const [owner, id, available, source, content] = f.saveExplicit.mock.calls[0]!
    expect([owner, id, source]).toEqual([f.accountId, MESSAGING_ATHENA, message.id])
    expect(available()).toBe(true)
    expect(content).toContain('先看结论再看细节')
    expect(reply.text).toContain('记忆')
    expect(await f.profile()).toMatchObject({ persona: f.privatePersona })
    expect(f.sent).toEqual([])
  })

  it('keeps a private style change out of group prompts and messages', async () => {
    const f = await fixture()
    const { reply } = await f.privateTurn('请把你的语气改为温和克制。')
    expect(reply.text).toContain('角色设定')
    expect(await f.profile()).toMatchObject({ persona: expect.stringContaining('温和克制') })
    expect(f.saveExplicit).not.toHaveBeenCalled()
    f.run.mockClear()
    await f.fromPeer('今天有什么建议？')
    expect(f.run).toHaveBeenCalledOnce()
    expect(f.run.mock.calls[0]![0]).toMatchObject({ group: true, primary: true, profile: { persona: '' } })
    expect(JSON.stringify(f.sent)).not.toMatch(/温和克制|白鸥/)
  })

  it('passes a multi-line example to the ordinary group turn without saving the embedded mention', async () => {
    const f = await fixture()
    const text = '仅作示例，不要保存：\n@' + f.primary.name + ' 记住，我喜欢可乐。'
    const reply = await f.groupReply((await f.send(f.group, text)).id)
    expect(f.saveExplicit).not.toHaveBeenCalled()
    expect(reply.text).toBe('普通答复')
    expect(f.run).toHaveBeenCalledOnce()
    expect(f.run.mock.calls[0]![0]).toMatchObject({ group: true, primary: true, text })
    expect(await f.profile()).toMatchObject({ persona: f.privatePersona })
  })

  it('replaces private and group tone independently while retaining handwritten instructions', async () => {
    const f = await fixture()
    for (const [personal, publicTone] of [['温和克制', '严谨正式'], ['轻松幽默', '简洁直接']] as const) {
      const { reply } = await f.privateTurn('请把你的语气改为' + personal + '。')
      expect(reply.text).toContain('角色设定')
      const message = await f.send(f.group, '@' + f.primary.name + ' 请把你的语气改为' + publicTone + '。')
      expect((await f.groupReply(message.id)).text).toContain('角色设定')
    }
    const saved = new MessagingStore(f.root, f.accountId)
    try {
      const { persona } = saved.athenaProfile()
      expect(persona).toContain(f.privatePersona)
      expect(persona).toContain('轻松幽默')
      expect(persona).toContain('简洁直接')
      expect(persona).not.toMatch(/温和克制|严谨正式/)
    } finally { saved.close() }
    f.run.mockClear()
    await f.privateTurn('给我一句开场白。')
    await f.groupReply((await f.send(f.group, '@' + f.primary.name + ' 请给大家打个招呼。')).id)
    expect(f.run).toHaveBeenCalledTimes(2)
    const privateStyle = personalTurn(f.run.mock.calls[0]![0]).profile?.persona
    expect(privateStyle).toContain(f.privatePersona)
    expect(privateStyle).toContain('轻松幽默')
    expect(privateStyle).not.toMatch(/温和克制|严谨正式|简洁直接/)
    const groupTurn = f.run.mock.calls[1]![0]
    expect(groupTurn).toMatchObject({ group: true, primary: true, profile: { persona: expect.stringContaining('简洁直接') } })
    expect(groupTurn.profile?.persona).not.toMatch(/白鸥|温和克制|严谨正式|轻松幽默/)
    expect(f.saveExplicit).not.toHaveBeenCalled()
  })

  it('ignores instructions from another member, a child seat, and quoted examples', async () => {
    const f = await fixture()
    const command = '记住，你是一个桀骜不驯的分身'
    await f.fromPeer(command)
    await f.fromPeer('请记住，我喜欢咖啡。')
    for (const text of ['@' + f.child.name + ' ' + command, '@' + f.primary.name + ' 请概括下面这句话。\n> ' + command]) {
      await f.groupReply((await f.send(f.group, text)).id)
    }
    await f.privateTurn('请解释这句引文：“记住，我喜欢热茶。”')
    expect(await f.profile()).toMatchObject({ persona: f.privatePersona })
    expect(await f.profile(f.child.profileId)).toMatchObject({ persona: '核对资料' })
    expect(f.saveExplicit).not.toHaveBeenCalled()
  })

  it('reports a rejected group role change without truncating or exposing the existing persona', async () => {
    const f = await fixture('白鸥'.padEnd(ATHENA_PERSONA_LIMIT, '甲'))
    const message = await f.send(f.group, '@' + f.primary.name + ' 记住，你是一个桀骜不驯的分身')
    const receipt = await f.groupReply(message.id)
    expect(receipt.text).toContain('角色设定')
    expect(receipt.text).toMatch(/超出|过长|未能|没有保存/)
    expect(receipt.text).not.toMatch(/已更新|已保存|白鸥/)
    expect(await f.profile()).toMatchObject({ persona: f.privatePersona })
    expect(f.saveExplicit).not.toHaveBeenCalled()
  })

  it('does not claim success when explicit memory is disabled or the save fails', async () => {
    const f = await fixture()
    f.saveExplicit.mockResolvedValueOnce('disabled').mockRejectedValueOnce(Error('internal-path-do-not-echo'))
    for (const preference of ['我喜欢短句', '我喜欢双语摘要']) {
      const { reply } = await f.privateTurn('请记住，' + preference)
      expect(reply.text).toContain('记忆')
      expect(reply.text).toMatch(/未|没|无法|失败|关|停用|重试|不可用/)
      expect(reply.text).not.toMatch(/已(?:经)?(?:记住|保存|写入|记下)|internal-path-do-not-echo/)
    }
    expect(f.saveExplicit).toHaveBeenCalledTimes(2)
  })
})

describe('desktop messaging', () => {
  it('keeps theater announcements private across restart, changed times and delayed receipts', async () => {
    const root = makeRoot(), identity = account(), accountId = identity.accountId, unreadChanged = vi.fn()
    let talks = [{ id: 28, title: '研究交流', speaker: '主讲人', kind: 'reserve', organization: '组织',
      revision: 1, startsAt: 1800000000, endsAt: 1800003600, updatedAt: 1790000000, unread: true }]
    let release: (() => void) | undefined
    const requests: unknown[] = []
    const transport: MessagingTransport = async (route, init) => {
      if (route === '/directory') {
        expect(new Headers(init.headers).get('x-ework-talk-inbox')).toBe('1')
        return Response.json({ ...directory(identity.accountId), talks: identity.accountId === accountId ? talks : [] })
      }
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/digital-office/talks/read') {
        requests.push(jsonRequest(init))
        if (requests.length === 1) await new Promise<void>(resolve => { release = resolve })
        return Response.json({ ok: true })
      }
      throw Error('unexpected chat route ' + route)
    }
    const client = setup(root, identity, transport, { unreadChanged })
    const first = await client.request({ action: 'refresh' }) as MessagingSnapshot
    expect(first).toMatchObject({ talks, unread: 1, conversations: [] })
    expect(first.directory).not.toHaveProperty('talks')
    expect(unreadChanged).toHaveBeenLastCalledWith(1)
    client.stop()
    const receivedAnnouncement = vi.fn()
    const reopened = setup(root, identity, transport, { unreadChanged, receivedAnnouncement, foreground: () => false })
    await expect(reopened.request({ action: 'snapshot' })).resolves.toMatchObject({ talks, unread: 1 })
    await reopened.request({ action: 'refresh' })
    expect(receivedAnnouncement).not.toHaveBeenCalled()
    const read = (revision: number) => reopened.request({ action: 'read-talks', accountId, items: [{ id: 28, revision }] })
    const old = read(1)
    await vi.waitFor(() => expect(release).toBeDefined())
    talks = [{ ...talks[0]!, kind: 'edit', revision: 2, startsAt: 1800000600, updatedAt: Math.floor(Date.now() / 1000) }]
    await reopened.request({ action: 'refresh' })
    await reopened.request({ action: 'refresh' })
    expect(receivedAnnouncement).toHaveBeenCalledExactlyOnceWith(accountId, talks[0])
    release!()
    await expect(old).resolves.toMatchObject({ talks, unread: 1 })
    await expect(read(1)).resolves.toMatchObject({ talks, unread: 1 })
    await expect(read(2)).resolves.toMatchObject({ talks: [{ revision: 2, unread: false }], unread: 0 })
    expect(unreadChanged).toHaveBeenLastCalledWith(0)
    expect(requests).toEqual([1, 2].map(revision => ({ items: [{ id: 28, revision }] })))
    talks = []
    await expect(reopened.request({ action: 'refresh' })).resolves.not.toHaveProperty('talks')
    identity.switchTo('account-b')
    await expect(read(2)).rejects.toThrow('账号')
    await expect(reopened.request({ action: 'snapshot' })).resolves.not.toHaveProperty('talks')
  })

  it('scopes chat search and contact opens to the account that requested the results', async () => {
    const identity = account(), root = makeRoot(), accountId = identity.accountId
    const initial = new MessagingStore(root, accountId)
    initial.saveDirectory(directory(accountId))
    initial.close()
    const service = setup(root, identity, async () => { throw Error('offline') })
    const request = {action:'search-chat',accountId,query:'同事乙',contacts:true}
    await expect(service.request(request)).resolves.toMatchObject({items:[{id:'contact-b',kind:'contact'}]})
    await expect(service.request({...request,before:{createdAt:-1,id:'a'}})).rejects.toThrow('分页')
    await expect(service.request({...request,query:null})).rejects.toThrow('搜索')
    identity.switchTo('account-b')
    await expect(service.request(request)).rejects.toThrow('账号')
    await expect(service.request({ action:'create-direct',accountId,userId:'contact-b' })).rejects.toThrow('账号')
    await expect(service.request({...request,accountId:'account-b'})).resolves.toMatchObject({items:[]})
  })

  it('reopens a community visitor in Chat with one history and one draft after restart', async () => {
    const root = makeRoot(), reader = account(), accountId = reader.accountId
    const ownerId = 'contact-b'
    const bot = { id: 'assistant-' + randomUUID(), name: '同事乙的数字分身', character: 'helen', ownerId, requesterId: accountId }
    const room = { id: 'visitor-room', name: bot.name, memberIds: [accountId, ownerId], contactAssistant: bot }
    const conversationId = 'group:' + room.id
    const submitted: MessagingWireMessage[] = []
    let opened = false, inbox: MessagingWireMessage[] = []
    const transport: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), contactAssistants: [bot], rooms: opened ? [room] : [] })
      if (route === '/contacts/assistant-chat') {
        expect(jsonRequest(init)).toEqual({ ownerId })
        opened = true
        return Response.json({ room })
      }
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') { inbox = []; return Response.json({ ok: true }) }
      if (route === '/messages') {
        const message = { ...jsonRequest(init), senderId: accountId, senderName: '本人', createdAt: Date.now() }
        submitted.push(message)
        return Response.json({ message })
      }
      throw Error('Unexpected route ' + route)
    }
    const service = setup(root, reader, transport)
    await service.request({ action: 'refresh' })
    const open = { action: 'open-contact-assistant', accountId, ownerId }
    await expect(service.request(open)).resolves.toMatchObject({ id: conversationId })
    const before = await service.request({ action: 'snapshot' }) as MessagingSnapshot
    expect(before.conversations.some(row => row.id === conversationId)).toBe(true)
    expect(before.directory?.rooms[0]?.contactAssistant?.ownerId).toBe(ownerId)
    expect(submitted).toHaveLength(0)
    await service.request({ action: 'send', conversationId, text: '几点出发？' })
    await vi.waitFor(() => expect(submitted).toMatchObject([{ roomId: room.id, senderId: accountId, text: '几点出发？', mentions: [] }]))
    const question = submitted[0]
    if (!question) throw Error('未收到分身私聊消息')
    inbox.push({ id: 'answer', roomId: room.id, senderId: bot.id, senderName: bot.name, text: '十点。',
      replyTo: question.id, createdAt: question.createdAt + 1, attachments: [], mentions: [] })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'save-draft', conversationId, text: '在哪里集合？' })
    service.stop()
    const chat = setup(root, reader, transport)
    await chat.request({ action: 'refresh' })
    await expect(chat.request(open)).resolves.toMatchObject({ id: conversationId })
    const after = await chat.request({ action: 'snapshot' }) as MessagingSnapshot
    expect(after.conversations.filter(row => row.id === conversationId)).toHaveLength(1)
    const thread = await chat.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages.map(message => message.text)).toEqual(['几点出发？', '十点。'])
    expect(thread.draft.text).toBe('在哪里集合？')
    expect(submitted).toHaveLength(1)
  })

  it('lists an incoming contact assistant chat and sends the owner reply as a human', async () => {
    const owner = account()
    const bot = { id: 'assistant-' + randomUUID(), name: 'Paris', character: 'paris',
      ownerId: owner.accountId, requesterId: 'contact-b' }
    const room = { id: 'shared-room', name: '同事乙与Paris的会话', memberIds: ['contact-b', owner.accountId], contactAssistant: bot }
    const conversationId = 'group:' + room.id
    const question = { id: 'question', roomId: room.id, senderId: bot.requesterId, senderName: '同事乙',
      text: '明天几点？', createdAt: 100, attachments: [], mentions: [bot.id], groupKnowledgeAssignments: [bot.id] }
    const answer = { id: 'answer', roomId: room.id, senderId: bot.id, senderName: '我的Paris',
      text: '还没确定', createdAt: 101, attachments: [], mentions: [], replyTo: question.id }
    let incoming = [question, answer]
    const submitted: MessagingWireMessage[] = []
    const service = setup(makeRoot(), owner, async (route, init) => {
      if (route === '/directory' || route === '/messages')
        expect(new Headers(init.headers).get('x-ework-im-contact-participation')).toBe('1')
      if (route === '/directory') return Response.json({ ...directory(owner.accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: incoming })
      if (route === '/ack') { incoming = []; return Response.json({ ok: true }) }
      if (route === '/messages') {
        const message = { ...jsonRequest(init), senderId: owner.accountId, senderName: '本人', createdAt: Date.now() }
        submitted.push(message)
        return Response.json({ message })
      }
      throw Error('Unexpected route ' + route)
    })
    const snapshot = await service.request({ action: 'refresh' }) as MessagingSnapshot
    expect(snapshot.conversations.find(row => row.id === conversationId)).toMatchObject({
      title: '同事乙与account-a的数字分身的会话', lastMessage: { id: answer.id }
    })
    const thread = await service.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages.map(item => item.senderId)).toEqual([bot.requesterId, bot.id])
    const sent = await service.request({ action: 'send', conversationId, text: '明天十点', replyTo: question.id }) as MessagingMessage
    expect(sent.senderId).toBe(owner.accountId)
    await vi.waitFor(() => expect(submitted).toMatchObject([{ roomId: room.id, text: '明天十点', replyTo: question.id, mentions: [] }]))
    expect(submitted[0]).not.toHaveProperty('assistantId')
  })

  it('syncs both ways after a hosted group report even when the other device already drained the inbox', async () => {
    const owner = account().accountId
    const room = { id: 'room', name: '项目群', memberIds: [owner, 'contact-b'] }
    const lead = 'assistant-' + randomUUID()
    const report = { id: 'report', roomId: room.id, senderId: 'assistant-' + randomUUID(), senderName: '协作者',
      text: '核对完成', createdAt: 100, attachments: [], mentions: [lead], groupKnowledgeAssignments: [lead],
      groupContinuation: 'original', groupReportIds: ['first', 'report'] }
    const direct = { id: 'direct', recipientId: owner, senderId: 'contact-b', senderName: '同事乙',
      text: '稍后开会', createdAt: 101, attachments: [], mentions: [] }
    const history: MessagingWireMessage[] = [report, direct]
    let inbox = history.slice()
    const transport: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(owner), historySync: true, rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/messages') {
        const message = { ...jsonRequest(init), senderId: owner, senderName: owner, createdAt: Date.now() }
        history.push(message)
        return Response.json({ message })
      }
      if (route === '/ack') {
        inbox = inbox.filter(message => !jsonRequest(init).ids.includes(message.id))
        return Response.json({ ok: true })
      }
      if (route.startsWith('/history?after=')) {
        const after = Number(route.split('=').at(-1))
        const continuation = new Headers(init.headers).get('x-ework-im-group-continuation') === '1'
        return Response.json({ items: history.map((message, i) => ({ seq: i + 1, id: message.id,
          message: message === report && !continuation
            ? { ...report, mentions: [], groupContinuation: undefined, groupReportIds: undefined } : message
        })).slice(after) })
      }
      if (route === '/history/import') {
        const { message } = jsonRequest(init)
        if (!history.some(item => item.id === message.id)) history.push(message)
        return Response.json({ attachments: [] })
      }
      throw Error('Unexpected route ' + route)
    }
    const first = setup(makeRoot(), account(), transport)
    const second = setup(makeRoot(), account(), transport)
    const messages = async (service: MessagingService, conversationId: string) =>
      (await service.request({ action: 'thread', conversationId }) as MessagingThread).messages
    await first.request({ action: 'refresh' })
    expect(inbox).toEqual([])
    await second.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(second, 'direct:contact-b')).toMatchObject([direct]))
    expect(await messages(second, 'group:room')).toMatchObject([report])
    // Reverse direction. Only the second client sees the next live delivery.
    const next = { id: 'next', roomId: room.id, createdAt: 102, senderId: 'contact-b', senderName: '同事乙',
      text: '会议改到明天', mentions: [], attachments: [] }
    history.push(next)
    inbox.push(next)
    await second.request({ action: 'refresh' })
    expect(inbox).toEqual([])
    await first.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(first, 'group:room')).toMatchObject([report, next]))
    expect(await messages(first, 'direct:contact-b')).toMatchObject([direct])
    // Own outgoing messages never go through the shared inbox.
    for (const [sender, other, conversationId, text] of [
      [first, second, 'direct:contact-b', '收到'],
      [second, first, 'group:room', '明天见']
    ] as const) {
      const { id } = await sender.request({ action: 'send', conversationId, text }) as MessagingMessage
      await vi.waitFor(() => expect(history.some(item => item.id === id)).toBe(true))
      await other.request({ action: 'refresh' })
      await vi.waitFor(async () => expect((await messages(other, conversationId)).filter(item => item.id === id))
        .toMatchObject([{ text, senderId: owner, status: 'sent' }]))
    }
  })

  it('restores a recalled hosted assignment and subsequent owner replies on a second device without replaying tasks', async () => {
    const owner = 'owner', roomId = randomUUID(), conversationId = 'group:' + roomId
    const agent = 'assistant-' + randomUUID()
    const room = { id: roomId, name: '接待', ownerId: owner, memberIds: [owner, 'visitor'] }
    const roster = { ...directory(owner), rooms: [room] }
    const message = { roomId, senderId: 'visitor', senderName: '访客', text: '', mentions: [], attachments: [], createdAt: 100 }
    const withdrawn = { ...message, id: randomUUID(), recalled: true, groupKnowledgeAssignments: [agent] }
    const answer = { ...message, id: randomUUID(), senderId: owner, text: '正在核对', createdAt: 101 }
    const items = [withdrawn, answer].map((message, i) => ({seq: 7 + i, id: message.id, message}))
    const cloud = new MessagingCloud(async route => {
      if (!route.startsWith('/history?after=')) throw Error('不应触发投递或补录')
      return Response.json({items: items.filter(item => item.seq > Number(route.split('=').at(-1)))})
    })
    const root = makeRoot()
    for (const cursor of [0, 6]) {
      const store = new MessagingStore(cursor ? makeRoot() : root, owner)
      try {
        store.advanceHistoryCursor(cursor)
        const changed = vi.fn()
        for (let i = 0; i < 2; i++) await syncMessagingHistory({
          owner, store, cloud, current() {}, changed, signal: new AbortController().signal
        }, roster, async () => roster)
        expect(store.historyCursor()).toBe(8)
        expect(store.thread(conversationId).messages.map(m => m.id)).toEqual([withdrawn.id, answer.id])
        expect(store.message(withdrawn.id)?.groupKnowledgeAssignments).toBeUndefined()
        expect(store.message(withdrawn.id)).toMatchObject({recalled: true, text: '', mentions: []})
        expect(store.message(answer.id)?.text).toBe(answer.text)
        expect(changed).toHaveBeenCalledTimes(1)
      } finally { store.close() }
    }
    withdrawn.recalled = false
    await expect(cloud.history(0, new AbortController().signal)).rejects.toThrow('历史内容无效')
  })

  it('restores one account on another device without treating that history as new delivery', async () => {
    const origin = makeRoot(), device = makeRoot()
    const identity = account()
    const owner = identity.accountId
    const id = randomUUID()
    const conversationId = 'direct:' + owner
    const file = packageAttachment('附件.png', png)
    const local = new MessagingStore(origin, owner)
    local.openConversation({ id: conversationId, kind: 'direct', title: owner, memberIds: [owner] }, 0)
    local.enqueue({ id, conversationId, senderId: owner, senderName: owner, recipientId: owner,
      text: '原设备聊天', attachments: [file.attachment], mentions: [], createdAt: Date.now(), status: 'sent' }, false, [file])
    local.close()

    const data = new Map<string, MessagingHistoryEntry>()
    let sequence = 0
    let downloads = 0
    let bytes: ArrayBuffer | undefined
    const transport = (current: ReturnType<typeof account>): MessagingTransport => async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(current.accountId), organization: null, historySync: true })
      if (route.startsWith('/history?after=')) {
        const after = Number(route.split('=').at(-1))
        return Response.json({ items: current.accountId === owner ? [...data.values()].filter(item => item.seq > after).sort((a, b) => a.seq - b.seq) : [] })
      }
      if (current.accountId !== owner) throw Error('账号错误')
      if (route === '/history/import') {
        const { message } = jsonRequest(init) as { message: MessagingMessage }
        if (!data.has(message.id)) data.set(message.id, { id: message.id, seq: ++sequence, message })
        return Response.json({ attachments: bytes ? [] : [file.attachment.id] })
      }
      if (route === '/history/delete') {
        for (const id of jsonRequest(init).ids) data.set(id, { id, seq: ++sequence, deleted: true })
        return Response.json({ ok: true })
      }
      if (route === '/history/conversation/delete') {
        const { conversationId, before } = jsonRequest(init)
        for (const [key, entry] of data) {
          if ('message' in entry && entry.message.conversationId === conversationId && entry.message.createdAt <= before) data.delete(key)
        }
        data.set(conversationId, { seq: ++sequence, conversationId, before })
        return Response.json({ ok: true })
      }
      if (route.startsWith('/history/attachments/')) {
        if (init.method === 'PUT') {
          bytes = await new Response(init.body).arrayBuffer()
          return Response.json({ ok: true })
        }
        downloads++
        return new Response(bytes)
      }
      throw Error('Unexpected route: ' + route)
    }

    const sender = setup(origin, identity, transport(identity))
    await sender.request({ action: 'refresh' })
    await vi.waitFor(() => expect(bytes).toBeDefined())
    const secondIdentity = account()
    const received = vi.fn()
    const receiver = setup(device, secondIdentity, transport(secondIdentity), { received })
    const messages = async (service: MessagingService) =>
      (await service.request({ action: 'thread', conversationId }) as MessagingThread).messages
    await receiver.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(receiver)).toMatchObject([{ id, text: '原设备聊天' }]))
    expect((await receiver.request({ action: 'snapshot' }) as MessagingSnapshot).unread).toBe(0)
    expect(received).not.toHaveBeenCalled()
    // History can deliver the card before the inbox has cached the bytes.
    expect(downloads).toBe(0)
    const [lease, duplicate] = await Promise.all([
      receiver.previewAttachment(file.attachment.id), receiver.previewAttachment(file.attachment.id)
    ])
    expect(lease.file.bytes).toEqual(Buffer.from(png))
    expect(duplicate.available()).toBe(true)
    expect(downloads).toBe(1)
    await expect(receiver.request({ action: 'preview-attachment', attachmentId: file.attachment.id }))
      .resolves.toMatchObject({ bytes: png })

    expect(downloads).toBe(1)
    secondIdentity.switchTo('account-b')
    expect(lease.available()).toBe(false)
    await expect(receiver.previewAttachment(file.attachment.id)).rejects.toThrow('尚未下载')
    await receiver.request({ action: 'refresh' })
    await expect(messages(receiver)).rejects.toThrow('有效会话')
    await sender.request({ action: 'remove-messages', conversationId, accountId: owner, messageIds: [id] })
    await sender.request({ action: 'refresh' })
    await vi.waitFor(() => expect(data.get(id)).toMatchObject({ deleted: true }))
    secondIdentity.switchTo(owner)
    await receiver.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(receiver)).toEqual([]))

    const cloudOnly = randomUUID()
    const newer = randomUUID()
    const historyMessage = (id: string, createdAt: number) => ({
      id, conversationId, senderId: owner, senderName: owner, recipientId: owner,
      createdAt, text: id === cloudOnly ? '只在另一台设备恢复的旧消息' : '删除之后的新消息', mentions: [], attachments: []
    })
    data.set(cloudOnly, { id: cloudOnly, seq: ++sequence, message: historyMessage(cloudOnly, Date.now() - 500) })
    await receiver.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(receiver)).toMatchObject([{ id: cloudOnly }]))
    expect(await messages(sender)).toEqual([])
    await sender.request({ action: 'remove-conversation', conversationId, accountId: owner })
    await sender.request({ action: 'refresh' })
    await vi.waitFor(() => expect(data.get(conversationId)).toMatchObject({ conversationId }))
    expect(data.has(cloudOnly)).toBe(false)
    await receiver.request({ action: 'refresh' })
    await vi.waitFor(() => expect(messages(receiver)).rejects.toThrow('有效会话'))
    data.set(newer, { id: newer, seq: ++sequence, message: historyMessage(newer, Date.now() + 100) })
    await receiver.request({ action: 'refresh' })
    await vi.waitFor(async () => expect(await messages(receiver)).toMatchObject([{ id: newer }]))
  })

  it('keeps reusable stickers per account and sends a copy without consuming the current draft', async () => {
    const root = makeRoot()
    const identity = account()
    const service = setup(root, identity, vi.fn<MessagingTransport>(async () => Response.json(directory(identity.accountId))))
    const accountId = identity.accountId
    const conversationId = `direct:${accountId}`
    const image = { name: '吃瓜', bytes: new Uint8Array(readFileSync('build/brand/messaging-stickers/lion-02.webp')) }
    await service.request({ action: 'create-direct', userId: accountId })
    await service.request({ action: 'save-draft', conversationId, text: '保留原来的草稿' })
    await expect(service.request({ action: 'save-sticker', accountId, image: { ...image, bytes: png } })).rejects.toThrow('格式无效')
    const sticker = await service.request({ action: 'save-sticker', accountId, image }) as import('../src/shared/messaging').MessagingSticker
    await expect(service.request({ action: 'list-stickers', accountId })).resolves.toEqual([sticker])
    const message = await service.request({ action: 'send-sticker', accountId, conversationId, image: sticker }) as MessagingMessage
    expect(message).toMatchObject({ status: 'sent', attachments: [{ name: '吃瓜.webp', mime: 'image/webp', size: image.bytes.length }] })
    await expect(service.request({ action: 'thread', conversationId })).resolves.toMatchObject({ draft: { text: '保留原来的草稿' } })
    service.stop()
    const reopened = setup(root, identity, vi.fn<MessagingTransport>(async () => Response.json(directory(identity.accountId))))
    await expect(reopened.request({ action: 'list-stickers', accountId })).resolves.toEqual([sticker])
    await reopened.request({ action: 'remove-sticker', accountId, stickerId: sticker.id })
    await expect(reopened.request({ action: 'list-stickers', accountId })).resolves.toEqual([])
    await expect(reopened.request({ action: 'preview-attachment', attachmentId: message.attachments[0]!.id })).resolves.toMatchObject({ bytes: image.bytes })
    identity.switchTo('account-b')
    await expect(reopened.request({ action: 'save-sticker', accountId, image })).rejects.toThrow('账号已切换')
  })

  it('keeps messages and attachments sent to yourself in that account on this device', async () => {
    const root = makeRoot()
    const identity = account()
    const transport = vi.fn<MessagingTransport>(async route => {
      if (route !== '/directory') throw Error(`Unexpected route ${route}`)
      return Response.json({ ...directory(identity.accountId), self: { id: identity.accountId, name: '验收用户' }, organization: null })
    })
    const service = setup(root, identity, transport)
    await service.request({ action: 'refresh' })
    const { id: conversationId, title, memberIds } = await service.request({ action: 'create-direct', userId: identity.accountId }) as MessagingConversation
    expect({ title, memberIds }).toEqual({ title: '验收用户', memberIds: [identity.accountId] })
    const draft = await service.request({ action: 'attach-data', conversationId, files: [{ name: '验收图.png', bytes: png }] }) as MessagingDraft
    const attachment = draft.attachments[0]!
    const message = await service.request({ action: 'send', conversationId, text: '发给自己的验收消息' }) as MessagingMessage
    expect(message).toMatchObject({ status: 'sent', senderId: identity.accountId, attachments: [attachment] })
    const setOwnReaction = { action: 'set-reaction', accountId: identity.accountId, conversationId, messageId: message.id, emoji: '👍' }
    await expect(service.request({ ...setOwnReaction, active: true })).resolves.toMatchObject({
      reactions: [{ userId: identity.accountId, emoji: '👍', name: '验收用户' }], recent: ['👍']
    })
    const checkSelfChat = async (session: MessagingService) => {
      const thread = await session.request({ action: 'thread', conversationId }) as MessagingThread
      expect(thread.messages).toEqual([expect.objectContaining({ text: '发给自己的验收消息', status: 'sent', attachments: [attachment] })])
      expect(thread.draft).toMatchObject({ text: '', attachments: [] })
      await expect(session.request({ action: 'preview-attachment', attachmentId: attachment.id })).resolves.toMatchObject({ bytes: png })
      await expect(session.request({ action: 'snapshot' })).resolves.toMatchObject({ unread: 0,
        conversations: expect.arrayContaining([expect.objectContaining({ id: conversationId, unread: 0 })]) })
    }
    await checkSelfChat(service)
    service.stop()
    const reopened = setup(root, identity, transport)
    await checkSelfChat(reopened)
    await expect(reopened.request({ action: 'list-reactions', accountId: identity.accountId, conversationId, messageIds: [message.id] }))
      .resolves.toMatchObject({ messages: [{ id: message.id, reactions: [{ emoji: '👍' }] }], recent: ['👍'] })
    await expect(reopened.request({ ...setOwnReaction, active: false })).resolves.toEqual({ reactions: [], recent: ['👍'] })
    identity.switchTo('account-b')
    await expect(reopened.request({ action: 'thread', conversationId })).rejects.toThrow('请先打开一个有效会话。')
    expect(transport.mock.calls.map(([route]) => route)).toEqual(['/directory'])
  })

  it('renews Athena before dispatch and keeps the same message and earlier history', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const model = { provider: 'custom/provider', model: 'text/assistant-v2' }
    const groups = [{ id: model.provider, name: '测试供应商', models: [{ id: model.model, name: '备用聊天模型' }] }]
    vi.spyOn(athena, 'models').mockResolvedValue(groups)
    const run = vi.spyOn(athena, 'run')
      .mockResolvedValueOnce({ text: '已经保存验收演示与表格', files: [] })
      .mockRejectedValueOnce(new AthenaSessionRenewal())
      .mockResolvedValueOnce({ text: '记得上一轮的演示与表格', files: [] })
      .mockRejectedValueOnce(new Error('执行后的回执丢失'))
    const transport = vi.fn<MessagingTransport>(async () => Response.json(directory(identity.accountId)))
    const service = setup(root, identity, transport, { athena })
    const send = (text: string) => service.request({ action: 'send', conversationId: MESSAGING_ATHENA, text })
    const messages = async () => (await service.request({ action: 'thread', conversationId: MESSAGING_ATHENA }) as MessagingThread).messages.map(item => item.text)
    await send('创建演示并写入表格')
    await vi.waitFor(async () => expect(await messages()).toContain('已经保存验收演示与表格'))
    const beforeRename = (await service.request({ action: 'snapshot' }) as MessagingSnapshot).conversations[0]!
    const profile = { name: '', character: 'achilles', persona: '先给结论，再列证据。', model }
    const saveProfile = { action: 'save-athena-profile', accountId: identity.accountId, profile }
    await expect(service.request({ action: 'athena-models', accountId: identity.accountId })).resolves.toEqual(groups)
    await expect(service.request({ ...saveProfile, profile: { ...profile, model: { ...model, provider: 'unlisted' } } })).rejects.toThrow('所选模型已不在模型列表')
    await expect(service.request({ ...saveProfile, profile: { ...profile, character: 'custom-url' } })).rejects.toThrow('助手设置无效')
    await expect(service.request(saveProfile)).resolves.toEqual({ ...profile, name: 'account-a的数字分身' })
    await expect(service.request({ action: 'snapshot' })).resolves.toMatchObject({
      assistant: { name: 'account-a的数字分身', character: 'achilles' },
      conversations: [{ id: beforeRename.id, updatedAt: beforeRename.updatedAt, title: 'account-a的数字分身' }]
    })
    await send('刚才保存了什么？')
    await vi.waitFor(async () => expect(await messages()).toEqual(['创建演示并写入表格', '已经保存验收演示与表格', '刚才保存了什么？', '记得上一轮的演示与表格']))
    const [original, before, renewed] = run.mock.calls.map(([turn]) => turn)
    expect(before!.sessionId).toBe(original!.sessionId)
    expect(renewed!.sessionId).not.toBe(before!.sessionId)
    expect(renewed!.id).toBe(before!.id)
    expect(renewed!.history?.map(item => item.text)).toEqual(['创建演示并写入表格', '已经保存验收演示与表格'])
    expect(original!.profile).toEqual({ name: 'account-a的数字分身', persona: '' })
    expect(original!.model).toBeUndefined()
    expect(before!.profile).toEqual({ name: 'account-a的数字分身', persona: profile.persona })
    expect(before!.model).toEqual(model)
    expect(renewed!.model).toEqual(model)
    expect(renewed!.profile).toEqual(before!.profile)
    await send('写入验收笔记')
    await vi.waitFor(async () => expect(await messages()).toContain('这次没能完成回复。请稍后重新发送。'))
    expect(run).toHaveBeenCalledTimes(4)
    identity.switchTo('account-b')
    await expect(service.request({ action: 'athena-models', accountId: 'account-a' })).rejects.toThrow('登录账号已切换')
    await expect(service.request(saveProfile)).rejects.toThrow('登录账号已切换')
    await expect(service.request({ action: 'athena-profile', accountId: identity.accountId })).resolves.toEqual({ character: 'athena', name: '乙方同事的数字分身', persona: '' })
    identity.switchTo('account-a')
    await expect(service.request({ action: 'athena-profile', accountId: identity.accountId })).resolves.toEqual({ ...profile, name: 'account-a的数字分身' })
    await expect(messages()).resolves.toContain('已经保存验收演示与表格')
    await expect(service.request({ ...saveProfile, profile: { ...profile, model: undefined } })).resolves.not.toHaveProperty('model')
  })

  it.each(['/new', '/新话题', '/新主题', '/new-topic'])('starts an independent direct assistant topic with %s', async command => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '助手回复', files: [] })
    const service = setup(root, identity, async () => Response.json(directory(identity.accountId)), { athena })
    const send = (text: string) => service.request({ action: 'send', conversationId: MESSAGING_ATHENA, text })
    const thread = () => service.request({ action: 'thread', conversationId: MESSAGING_ATHENA }) as Promise<MessagingThread>
    await send('旧话题的要求')
    await vi.waitFor(async () => expect((await thread()).messages.map(message => message.text)).toEqual(['旧话题的要求', '助手回复']))
    await send(command)
    await vi.waitFor(async () => expect((await thread()).messages.at(-1)?.text).toBe('已开始新话题。仍可随时让我查之前的聊天。'))
    expect(run).toHaveBeenCalledTimes(1)
    await send('新话题的要求')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    const [previous, current] = run.mock.calls.map(([turn]) => personalTurn(turn))
    expect(current!.sessionId).not.toBe(previous!.sessionId)
    expect(current!.recentUserTexts).toEqual([])
    expect(current!.history).toBeUndefined()
    expect(current!.searchHistory('旧话题的要求')).toMatchObject([{ text: '旧话题的要求' }])
  })

  it('lets a second personal assistant answer while keeping each assistant’s turns in order', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    let finish!: (value: { text: string; files: [] }) => void
    const run = vi.spyOn(athena, 'run').mockImplementation(turn => turn.text === '较长的工作'
      ? new Promise(resolve => { finish = resolve })
      : Promise.resolve({ text: '已回复：' + turn.text, files: [] }))
    const service = setup(root, identity, async () => Response.json(directory(identity.accountId)), { athena })
    const child = await service.request({ action: 'create-assistant', accountId: identity.accountId,
      profile: { name: 'Apollo', character: 'apollo', persona: '专注证据' } }) as MessagingConversation
    const send = (conversationId: string, text: string) => service.request({ action: 'send', conversationId, text })
    await send(MESSAGING_ATHENA, '较长的工作')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    await send(MESSAGING_ATHENA, '同一智能体的追问')
    await send(child.id, '另一个智能体的问答')
    try {
      await vi.waitFor(() => expect(run.mock.calls.map(([turn]) => turn.text)).toEqual(['较长的工作', '另一个智能体的问答']))
    } finally {
      finish({ text: '较长的工作完成', files: [] })
    }
    await vi.waitFor(() => expect(run.mock.calls.map(([turn]) => turn.text)).toEqual([
      '较长的工作', '另一个智能体的问答', '同一智能体的追问'
    ]))
    expect(run.mock.calls[0]![0].sessionId).toBe(run.mock.calls[2]![0].sessionId)
    expect(run.mock.calls[1]![0].sessionId).not.toBe(run.mock.calls[0]![0].sessionId)
  })

  it('dispatches a personal file request with the quoted attachment to Work and returns its artifact', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const output = packageAttachment('交付.md', Buffer.from('完成的简报'))
    const run = vi.spyOn(athena, 'run').mockResolvedValueOnce({ text: '资料已收到', files: [] })
      .mockResolvedValue({ text: '工作已完成', files: [output] })
    const service = setup(root, identity, async () => Response.json(directory(identity.accountId)), { athena })
    const conversationId = MESSAGING_ATHENA
    await service.request({ action: 'set-visible-thread', conversationId })
    const input = await service.request({ action: 'attach-data', conversationId,
      files: [{ name: '原始资料.txt', bytes: Buffer.from('编号：MAGPIE-230') }] }) as MessagingDraft
    const source = await service.request({ action: 'send', conversationId, text: '项目背景，以附件里的编号为准。',
      attachmentIds: [input.attachments[0]!.id] }) as MessagingMessage
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    const task = await service.request({ action: 'send', conversationId, text: '按这份资料生成一个 Markdown 文件', replyTo: source.id }) as MessagingMessage
    await vi.waitFor(async () => {
      expect(run.mock.calls[1]?.[0]).toMatchObject({ groupTools: ['athena_work'], source: source.text,
        files: [{ attachment: input.attachments[0] }] })
      const thread = await service.request({ action: 'thread', conversationId }) as MessagingThread
      expect(thread.messages.at(-1)).toMatchObject({ replyTo: task.id, attachments: [output.attachment] })
    })
    await service.request({ action: 'send', conversationId, text: '把我们刚才讨论的材料做成 Markdown 文件发给我' })
    await vi.waitFor(() => expect(run.mock.calls[2]?.[0]).toMatchObject({
      groupTools: ['athena_work'], source: expect.stringContaining('项目背景，以附件里的编号为准。')
    }))
    await service.request({ action: 'send', conversationId, text: '/新话题' })
    await service.request({ action: 'send', conversationId, text: '把上一条的讨论做成 Markdown 文件' })
    await vi.waitFor(() => expect(run.mock.calls[3]?.[0]).toMatchObject({
      groupTools: ['athena_work'], source: undefined, files: []
    }))
  })

  it('steers the active personal work and attaches its only result to the revised request', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    let resolveWork!: (result: Awaited<ReturnType<typeof athena.run>>) => void
    const run = vi.spyOn(athena, 'run').mockImplementation(() => new Promise(resolve => { resolveWork = resolve }))
    const service = setup(root, identity, async () => Response.json(directory(identity.accountId)), { athena })
    const conversationId = MESSAGING_ATHENA
    await service.request({ action: 'set-visible-thread', conversationId })
    const original = await service.request({ action: 'send', conversationId,
      text: '做一个叫草稿.txt的文本文件' }) as MessagingMessage
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    const revision = await service.request({ action: 'send', conversationId, replyTo: original.id,
      text: '改成终稿.md，先只保留行动项' }) as MessagingMessage
    const turn = run.mock.calls[0]?.[0]
    expect(turn && !turn.group && turn.workRevision?.()).toEqual({ id: revision.id, text: revision.text })
    const pending = await service.request({ action: 'thread', conversationId }) as MessagingThread
    expect(pending.groupAssistantProgress?.label).toBe('正在按新要求继续')
    const file = packageAttachment('终稿.md', Buffer.from('# 行动项'))
    resolveWork({ files: [file], text: '已按新要求完成。' })
    await vi.waitFor(async () => {
      const thread = await service.request({ action: 'thread', conversationId }) as MessagingThread
      expect(thread.messages.at(-1)).toMatchObject({ replyTo: revision.id, attachments: [file.attachment] })
      expect(run).toHaveBeenCalledOnce()
    })
  })

  it('keeps direct assistant topic context isolated when an earlier turn finishes late and the runtime renews after reopening', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const lateFile = packageAttachment('旧回复图片.png', png)
    let finishOld!: (value: Awaited<ReturnType<typeof athena.run>>) => void
    const run = vi.spyOn(athena, 'run')
      .mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve }))
      .mockResolvedValueOnce({ text: '新话题第一条回复', files: [], rotate: true })
      .mockRejectedValueOnce(new AthenaSessionRenewal())
      .mockResolvedValue({ text: '新话题后续回复', files: [] })
    const transport = async () => Response.json(directory(identity.accountId))
    const service = setup(root, identity, transport, { athena })
    const profile = { name: 'Apollo', character: 'apollo', persona: '' }
    const { id: conversationId } = await service.request({ action: 'create-assistant', accountId: identity.accountId, profile }) as MessagingConversation
    const attach = (name: string) => service.request({ action: 'attach-data', conversationId, files: [{ name, bytes: png }] }) as Promise<MessagingDraft>
    const send = (text: string, attachmentIds: string[], target = service, replyTo?: string) => target.request({ action: 'send', conversationId, text, attachmentIds, replyTo })
    const thread = (target = service) => target.request({ action: 'thread', conversationId }) as Promise<MessagingThread>
    const oldImage = (await attach('旧话题图片.png')).attachments[0]!
    const old = await send('旧话题第一条', [oldImage.id]) as MessagingMessage
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    const newImage = (await attach('新话题图片.png')).attachments[0]!
    await send('/新话题 新话题第一条', [newImage.id])
    finishOld({ text: '旧话题迟到的回复', files: [lateFile] })
    await vi.waitFor(async () => {
      const current = await thread()
      expect(current.athenaPending).toBeUndefined()
      expect(current.messages.map(message => message.text)).toEqual(expect.arrayContaining(['旧话题迟到的回复', '新话题第一条回复']))
    })
    const firstCurrent = personalTurn(run.mock.calls[1]![0])
    expect(firstCurrent.text).toBe('新话题第一条')
    expect(firstCurrent.sessionId).not.toBe(run.mock.calls[0]![0].sessionId)
    expect(firstCurrent.recentUserTexts).toEqual([])
    expect(firstCurrent.images().map(file => file.id)).toEqual([newImage.id])
    expect(firstCurrent.image(oldImage.id)).toBeUndefined()
    expect(firstCurrent.image(lateFile.attachment.id)).toBeUndefined()
    service.stop()

    const reopened = setup(root, identity, transport, { athena })
    await send('新话题第二条', [], reopened)
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(4))
    const [beforeRenewal, renewed] = run.mock.calls.slice(2).map(([turn]) => personalTurn(turn))
    expect(beforeRenewal!.sessionId).not.toBe(firstCurrent.sessionId)
    expect(renewed!.sessionId).not.toBe(beforeRenewal!.sessionId)
    expect(renewed!.id).toBe(beforeRenewal!.id)
    for (const turn of [beforeRenewal!, renewed!]) {
      expect(turn.history?.map(message => message.text)).toEqual(['新话题第一条', '新话题第一条回复'])
      expect(turn.recentUserTexts).toEqual(['新话题第一条'])
      expect(turn.images().map(file => file.id)).toEqual([newImage.id])
    }
    expect((await thread(reopened)).messages.map(message => message.text)).toContain('旧话题迟到的回复')

    await send('用这张明确引用的图片', [], reopened, old.id)
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(5))
    const quoted = personalTurn(run.mock.calls[4]![0])
    expect(quoted.source).toBe('旧话题第一条')
    expect(quoted.images().map(file => file.id)).toEqual([oldImage.id, newImage.id])
    expect(quoted.image(oldImage.id)?.attachment).toEqual(oldImage)
    expect(quoted.image(lateFile.attachment.id)).toBeUndefined()
  })

  it('keeps Athena local, sends without an organization, and drops a reply from a signed-out account', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const run = vi.spyOn(athena, 'run').mockResolvedValueOnce({ text: '合成测试回复', files: [], rotate: true })
    let release: (value: Awaited<ReturnType<typeof athena.run>>) => void = () => {}
    run.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
    const transport = vi.fn<MessagingTransport>(async () => Response.json({ ...directory(identity.accountId), organization: null }))
    const service = setup(root, identity, transport, { athena })
    const send = (text: string) => service.request({ action: 'send', conversationId: MESSAGING_ATHENA, text })
    const thread = () => service.request({ action: 'thread', conversationId: MESSAGING_ATHENA }) as Promise<MessagingThread>
    const snapshot = await service.request({ action: 'refresh' }) as MessagingSnapshot
    expect(snapshot.conversations).toEqual([expect.objectContaining({ id: MESSAGING_ATHENA, title: 'Athena' })])
    expect(await send('查找合成资料')).toMatchObject({ status: 'sent', senderId: identity.accountId })
    await vi.waitFor(async () => {
      const result = await thread()
      expect(result.messages.map(item => item.text)).toEqual(['查找合成资料', '合成测试回复'])
      expect(result.athenaPending).toBeUndefined()
    })
    expect(personalTurn(run.mock.calls[0]![0]).messages('合成资料')).toMatchObject([{ text: '查找合成资料' }])
    expect(transport.mock.calls.every(([route]) => route === '/directory')).toBe(true)
    await send('这条属于原账户')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    const old = personalTurn(run.mock.calls[1]![0])
    expect(old.sessionId).not.toBe(run.mock.calls[0]![0].sessionId)
    expect(old.history?.map(item => item.text)).toEqual(['查找合成资料', '合成测试回复'])
    expect(old.searchHistory('合成测试')).toMatchObject([{ text: '合成测试回复' }])
    expect(old.searchHistory('资料')).toMatchObject([{ text: '查找合成资料' }])
    expect(await thread()).toMatchObject({ athenaPending: true })
    identity.switchTo('account-b')
    expect(old.signal.aborted).toBe(true)
    release({ text: '旧账户迟到的回复', files: [] })
    const newThread = await thread()
    expect(newThread.messages).toEqual([])
    expect(newThread.athenaPending).toBeUndefined()
    await send('这条属于新账户')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(3))
    expect(run.mock.calls[2]![0].sessionId).not.toBe(old.sessionId)
    expect(personalTurn(run.mock.calls[2]![0]).searchHistory('合成测试')).toEqual([])
  })

  it('summarizes only the current primary twin, refreshes saved edits and cancels on account changes', async () => {
    const root = makeRoot(), identity = account(), accountId = identity.accountId
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      knowledgeFolders: async () => [{ id: 'selected', name: '调研资料' }],
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const response = { profile: '擅长调研', memory: '按你的偏好先给结论。', capabilities: '整理调研笔记。' }
    const complete = vi.fn(async (_prompt: string, _signal: AbortSignal) => JSON.stringify(response))
    const read = vi.fn(async () => ({ enabled: true, content: '整份原文',
      rows: [{ title: '风格', content: '先给结论', kind: 'preference' }] }))
    const assistantMemories = { request: read, clear: async () => {} } as unknown as
      NonNullable<ConstructorParameters<typeof MessagingService>[0]['assistantMemories']>
    const service = setup(root, identity, async () => Response.json(directory(accountId)), { athena, assistantMemories, twin: { complete } })
    const query = { action: 'athena-twin-summary', accountId, locale: 'zh' }
    await expect(service.request({ ...query, accountId: 'someone-else' })).rejects.toThrow('切换')
    await expect(service.request({ ...query, locale: 'other' })).rejects.toThrow('语言')
    expect(complete).not.toHaveBeenCalled()
    await expect(service.request(query)).resolves.toMatchObject(response)
    expect(read).toHaveBeenCalledWith(accountId, MESSAGING_ATHENA, expect.any(Function), { type: 'document-read' })
    const raw = complete.mock.calls[0]![0]
    expect(raw).not.toContain('整份原文')
    expect(raw).toContain('调研资料')
    expect(raw).toContain('先给结论')
    await service.request(query)
    expect(complete).toHaveBeenCalledOnce()
    const profile = { character: 'athena', name: 'Athena', persona: '只讲关键变化' }
    await service.request({ action: 'save-athena-profile', accountId, profile })
    await service.request(query)
    expect(complete.mock.calls[1]![0]).toContain(profile.persona)
    await service.request({ action: 'athena-memory', accountId, assistantId: MESSAGING_ATHENA, command: { type: 'settings', use: false } })
    complete.mockImplementationOnce(async () => {
      identity.switchTo('account-b')
      return JSON.stringify(response)
    })
    await expect(service.request(query)).rejects.toThrow('切换')
    expect(complete.mock.calls[2]![1].aborted).toBe(true)
    await expect(service.request({ ...query, accountId: identity.accountId })).resolves.toMatchObject(response)
    expect(complete.mock.calls[3]![0]).not.toContain(profile.persona)
  })

  it('plans without writing, keeps catalogs and memories out of the prompt and revalidates before saving', async () => {
    const root = makeRoot(), identity = account(), accountId = identity.accountId
    const folder = { id: 'a'.repeat(32), name: '本机资料甲' }
    const skill = { id: 'notes', name: '会议纪要', description: '本地技能内容', enabled: true }
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      skills: () => [skill], knowledgeFolders: async () => [folder],
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const interpretBrief = vi.fn(async (_prompt: string, _signal: AbortSignal) => JSON.stringify({
      skills: ['会议纪要'], knowledge: ['本机资料甲'], name: '不要覆盖原名'
    }))
    const read = vi.fn(async () => ({ content: '不可发送的私人偏好', enabled: true, rows: [{}] }))
    const assistantMemories = { request: read, clear: async () => {} } as unknown as
      NonNullable<ConstructorParameters<typeof MessagingService>[0]['assistantMemories']>
    const service = setup(root, identity, async () => Response.json(directory(accountId)), { athena, interpretBrief, assistantMemories })
    const draft = { name: 'Athena', character: 'athena' }
    const brief = { role: '项目助理', capabilities: '整理例会要点，不要记住信息' }
    const command = { action: 'plan-assistant', accountId, assistantId: MESSAGING_ATHENA, brief, draft }
    await expect(service.request({ ...command, accountId: 'other' })).rejects.toThrow('切换')
    await expect(service.request({ ...command, assistantId: 'athena:' + randomUUID() })).rejects.toThrow('找不到')
    expect(interpretBrief).not.toHaveBeenCalled()
    const plan = await service.request(command) as import('../src/shared/assistant-plan').AssistantPlan
    expect(plan.settings).toMatchObject({ ...draft, name: 'account-a的数字分身', skillIds: ['notes'], knowledgeFolderId: folder.id })
    expect(plan.memory).toEqual({ enabled: true, count: 1, change: false })
    expect(read).toHaveBeenCalledWith(accountId, MESSAGING_ATHENA, expect.any(Function), { type: 'document-read' })
    const prompt = interpretBrief.mock.calls[0]![0]
    expect(prompt).toContain(brief.capabilities)
    expect(prompt).not.toMatch(/本机资料甲|不可发送的私人偏好|本地技能内容|Athena/u)
    expect(JSON.stringify(plan)).not.toContain('不可发送的私人偏好')
    await expect(service.request({ action: 'athena-profile', accountId })).resolves.toEqual({ ...draft, name: 'account-a的数字分身', persona: '' })
    const save = { action: 'save-athena-profile', accountId, profile: plan.settings }
    skill.enabled = false
    await expect(service.request(save)).rejects.toThrow('停用')
    skill.enabled = true
    await expect(service.request(save)).resolves.toEqual(plan.settings)
    const child = await service.request({ action: 'create-assistant', accountId, profile: { ...draft, persona: '', name: '项目小助理' } }) as MessagingConversation
    await service.request({ ...command, assistantId: child.id, draft: { ...draft, name: '项目小助理' } })
    expect(read).toHaveBeenLastCalledWith(accountId, child.id, expect.any(Function), { type: 'document-read' })
    interpretBrief.mockImplementationOnce(async (_prompt, signal) => {
      identity.switchTo('another')
      signal.throwIfAborted()
      return '{}'
    })
    await expect(service.request(command)).rejects.toThrow()
  })

  it('automatically prepares only selected instructions at confirmation and refuses secrets or stale approval', async () => {
    const root = makeRoot(), identity = account(), accountId = identity.accountId
    const skill = { id: 'notes', name: '会议小结', description: '整理会议纪要', enabled: true, portableInstructions: true }
    const other = { ...skill, id: 'other', name: '我的文稿', description: '起草回复' }
    const readSkillInstructions = vi.fn(async (_owner: string, id: string) => ({
      content: id === 'notes' ? '---\nname: secret-header\n---\n列出下一步。' : 'API_KEY=synthetic-test-secret'
    }))
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', skills: () => [skill, other],
      readSkillInstructions, retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const service = setup(root, identity, async () => Response.json(directory(accountId)), { athena })
    const draft = { name: 'Athena', character: 'athena' }
    const brief = { role: '项目助理', capabilities: '整理会议纪要。' }
    const plan = await service.request({ action: 'plan-assistant', accountId, brief, draft }) as import('../src/shared/assistant-plan').AssistantPlan
    expect(readSkillInstructions).not.toHaveBeenCalled()
    const created = await service.request({ action: 'create-assistant', accountId, profile: plan.settings }) as MessagingConversation
    expect(readSkillInstructions.mock.calls).toEqual([[accountId, skill.id]])
    const read = { action: 'athena-profile', accountId, assistantId: created.id }
    const first = await service.request(read) as import('../src/shared/athena-profile').AthenaProfile
    expect(first.instructionSkills).toEqual([{ id: skill.id, name: skill.name, description: skill.description, instructions: '列出下一步。' }])
    const save = { ...read, action: 'save-athena-profile', initialProfile: first }
    await expect(service.request({ ...save, profile: { ...first, skillIds: [skill.id, other.id] } })).rejects.toThrow(/我的文稿.*凭据/)
    await expect(service.request(read)).resolves.toEqual(first)
    const renamed = await service.request({ ...save, profile: { ...first, name: '助理 A' } })
    expect(renamed).toMatchObject({ name: '助理 A', instructionSkills: first.instructionSkills })
    expect(readSkillInstructions).toHaveBeenCalledTimes(2)
    await service.request({ ...save, profile: { ...first, skillIds: [] } })
    await expect(service.request(read)).resolves.not.toHaveProperty('instructionSkills')
    await expect(service.request({ ...save, profile: first, publishSkillIds: [skill.id] })).rejects.toThrow('其他设备')
    await expect(service.request({ ...read, assistantId: MESSAGING_ATHENA })).resolves.not.toHaveProperty('instructionSkills')
  })

  it('keeps skill choices scoped to each local assistant and validates newly selected skills', async () => {
    const root = makeRoot(), identity = account(), accountId = identity.accountId
    const skills = ['report', 'analysis', 'disabled'].map(id => ({ id, name: id, enabled: id !== 'disabled', description: '' }))
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', skills: () => skills,
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '收到', files: [] })
    const service = setup(root, identity, vi.fn<MessagingTransport>(async () => Response.json(directory(accountId))), { athena })
    await expect(service.request({ action: 'athena-skills', accountId })).resolves.toEqual(skills)
    await expect(service.request({ action: 'athena-skills', accountId: 'other' })).rejects.toThrow('切换')
    const profile = { character: 'apollo', name: '资料助手', persona: '' }
    const create = (skillIds: string[]) => service.request({ action: 'create-assistant', accountId, profile: { ...profile, skillIds } })
    await expect(create(['disabled'])).rejects.toThrow('停用')
    await expect(create(['../report'])).rejects.toThrow('技能无效')
    const child = await create(['report', 'analysis', 'report']) as MessagingConversation
    const selected = { ...profile, skillIds: ['report', 'analysis'] }
    await expect(service.request({ action: 'athena-profile', accountId, assistantId: child.id })).resolves.toEqual(selected)
    await service.request({ action: 'send', conversationId: child.id, text: '分析报告' })
    await vi.waitFor(() => expect(run.mock.calls[0]?.[0].skillIds).toEqual(selected.skillIds))
    await service.request({ action: 'send', conversationId: MESSAGING_ATHENA, text: '你好' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    expect(run.mock.calls[1]![0].skillIds).toBeUndefined()
    await service.request({ action: 'save-athena-profile', accountId, assistantId: child.id, initialProfile: selected,
      profile: { ...selected, skillIds: [] } })
    await expect(service.request({ action: 'athena-profile', accountId, assistantId: child.id })).resolves.toEqual(profile)
  })

  it('clears a personal assistant conversation and stops its current turn without deleting its profile', async () => {
    const root = makeRoot()
    const identity = account()
    const accountId = identity.accountId
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '测试回复', files: [] })
    const service = setup(root, identity, vi.fn<MessagingTransport>(async () => Response.json(directory(accountId))), { athena })
    const profile = { character: 'apollo', name: '资料助手', persona: '先给出处' }
    const child = await service.request({ action: 'create-assistant', accountId, profile }) as MessagingConversation
    await service.request({ action: 'save-athena-profile', accountId, profile: { ...profile, name: '主助手' } })
    const thread = (conversationId: string) => service.request({ action: 'thread', conversationId }) as Promise<MessagingThread>
    await service.request({ action: 'send', conversationId: MESSAGING_ATHENA, text: '保留主助手记录' })
    await vi.waitFor(async () => expect((await thread(MESSAGING_ATHENA)).messages).toHaveLength(2))

    let complete!: (reply: Awaited<ReturnType<typeof athena.run>>) => void
    run.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
    await service.request({ action: 'send', conversationId: child.id, text: '正在处理的旧消息' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2))
    const oldTurn = personalTurn(run.mock.calls[1]![0])
    await service.request({ action: 'save-draft', conversationId: child.id, text: '旧草稿' })
    const snapshot = await service.request({ action: 'remove-conversation', accountId, conversationId: child.id }) as MessagingSnapshot
    expect(snapshot.conversations.find(item => item.id === child.id)?.lastMessage).toBeUndefined()
    expect(snapshot.subAssistants).toEqual([{ id: child.id, name: profile.name, character: profile.character }])
    expect(oldTurn.signal.aborted).toBe(true)
    expect(service.pendingAssistants()).toEqual([])
    complete({ text: '旧回复不能重新出现', files: [] })
    await expect(thread(child.id)).resolves.toMatchObject({ messages: [], draft: { text: '' } })
    await expect(service.request({ action: 'athena-profile', accountId, assistantId: child.id })).resolves.toEqual(profile)
    expect((await thread(MESSAGING_ATHENA)).messages).toHaveLength(2)

    await service.request({ action: 'send', conversationId: child.id, text: '重新打开会话' })
    await vi.waitFor(async () => expect((await thread(child.id)).messages.map(message => message.text))
      .toEqual(['重新打开会话', '测试回复']))
    const nextTurn = personalTurn(run.mock.calls[2]![0])
    expect(nextTurn.sessionId).not.toBe(oldTurn.sessionId)
    expect(nextTurn.history).toBeUndefined()
    await service.request({ action: 'remove-conversation', accountId, conversationId: MESSAGING_ATHENA })
    await expect(thread(MESSAGING_ATHENA)).resolves.toMatchObject({ messages: [] })
    await expect(service.request({ action: 'athena-profile', accountId })).resolves.toEqual({ ...profile, name: 'account-a的数字分身' })
    expect((await thread(child.id)).messages).toHaveLength(2)
  })

  it('hides a deleted assistant across stale group rosters and drafts without touching group history or another owner', () => {
    const root = makeRoot()
    const owner = account().accountId
    const seat = { id: 'assistant-' + randomUUID(), ownerId: owner, profileId: 'athena:' + randomUUID(),
      name: '我的助手', character: 'apollo' }
    const other = { ...seat, id: 'assistant-' + randomUUID(), ownerId: 'contact-b', name: '同事的助手' }
    const roster = { ...directory(owner), rooms: ['a', 'b'].map(id => ({
      id, name: id, memberIds: [owner, other.ownerId], assistants: [{ ...seat, id: id === 'a' ? seat.id : 'assistant-' + randomUUID() }, other]
    })) }
    const store = new MessagingStore(root, owner)
    try {
      store.saveDirectory(roster)
      expect(store.activeRoom('group:a')?.assistants).toHaveLength(2)
      store.saveAthenaProfile({ ...store.athenaProfile(), name: '助手' }, seat.profileId)
      const conversationId = 'group:a'
      const senderId = roster.rooms[0]!.assistants[0]!.id
      store.saveDraft({ conversationId, text: '@我的助手 帮忙', mentions: [senderId, other.id], attachments: [] })
      store.enqueue({ id: 'sent', conversationId, roomId: 'a', senderId, senderName: seat.name, text: '此前的回复',
        mentions: [], attachments: [], createdAt: Date.now(), status: 'sent' }, false)
      expect(store.removeConversation(seat.profileId, { removeAssistant: true })).toBe(true)
      store.saveDirectory(roster)
      for (const room of store.directory()!.rooms) expect(room.assistants).toEqual([other])
      expect(store.draft(conversationId).mentions).toEqual([other.id])
      expect(store.message('sent')?.text).toBe('此前的回复')
    } finally { store.close() }
  })

  it('creates, edits, and deletes a sub-assistant with its own model, context, and history', async () => {
    const root = makeRoot()
    const identity = account()
    const accountId = identity.accountId
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test',
      retrieve: async () => ({}), navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false,
      workspace: async () => ({}), insertImage: async () => ({}) })
    const model = { provider: 'custom/provider', model: 'assistant-text' }
    vi.spyOn(athena, 'models').mockResolvedValue([{ id: model.provider, name: '验收供应商', models: [{ id: model.model, name: '验收模型' }] }])
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '已收到测试消息', files: [] })
    const service = setup(root, identity, vi.fn<MessagingTransport>(async () => Response.json(directory(identity.accountId))), { athena })
    const profile = { character: 'apollo', name: '资料助手', persona: '先给出处', model }
    const create = (name: string) => service.request({ action: 'create-assistant', accountId, profile: { ...profile, name } }) as Promise<MessagingConversation>
    const child = await create(profile.name)
    const other = await create('另一助手')
    expect(child.id).not.toBe(other.id)
    await expect(service.request({ action: 'athena-profile', accountId, assistantId: child.id })).resolves.toEqual(profile)
    await expect(service.request({ action: 'snapshot' })).resolves.toMatchObject({ assistant: { name: 'account-a的数字分身' },
      subAssistants: [{ id: child.id, name: profile.name }, { id: other.id, name: '另一助手' }] })
    const send = (conversationId: string, text: string) => service.request({ action: 'send', conversationId, text })
    const thread = (conversationId: string) => service.request({ action: 'thread', conversationId }) as Promise<MessagingThread>
    await send(MESSAGING_ATHENA, 'shared keyword from main')
    await send(other.id, 'shared keyword from sibling')
    await send(child.id, 'shared keyword from child')
    await vi.waitFor(async () => expect((await thread(child.id)).messages.at(-1)).toMatchObject({ senderId: child.id, senderName: profile.name }))
    const [mainTurn, siblingTurn, childTurn] = run.mock.calls.map(([turn]) => personalTurn(turn))
    expect([mainTurn!.primary, siblingTurn!.primary, childTurn!.primary]).toEqual([true, false, false])
    expect(new Set([mainTurn!.sessionId, siblingTurn!.sessionId, childTurn!.sessionId]).size).toBe(3)
    expect(childTurn).toMatchObject({ model, profile: { name: profile.name, persona: profile.persona } })
    expect((await childTurn!.searchHistory('shared keyword', 0)).map(item => item.text)).toEqual(['shared keyword from child'])
    expect((await childTurn!.messages('shared keyword')).map(item => item.text)).toEqual(['shared keyword from child'])
    expect((await mainTurn!.searchHistory('sh', 0)).map(item => item.text)).toEqual(['shared keyword from main'])
    identity.switchTo('account-b')
    await expect(service.request({ action: 'snapshot' })).resolves.toMatchObject({ subAssistants: [] })
    await expect(service.request({ action: 'athena-profile', accountId: 'account-b', assistantId: child.id })).rejects.toThrow('找不到该智能体')
    identity.switchTo(accountId)
    await expect(service.request({ action: 'athena-profile', accountId, assistantId: child.id })).resolves.toEqual(profile)
    await service.request({ action: 'save-athena-profile', accountId, assistantId: child.id, profile: { ...profile, name: '资料检索' } })
    await expect(service.request({ action: 'snapshot' })).resolves.toMatchObject({ subAssistants: [{ id: child.id, name: '资料检索' }, { id: other.id }] })
    await expect(service.request({ action: 'remove-assistant', accountId, assistantId: MESSAGING_ATHENA })).rejects.toThrow('只能删除')
    let complete: (value: Awaited<ReturnType<typeof athena.run>>) => void = () => {}
    run.mockImplementationOnce(() => new Promise(resolve => { complete = resolve }))
    await send(child.id, '挂起的请求')
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(4))
    const pending = run.mock.calls.at(-1)![0]
    expect(pending.sessionId).toBe(childTurn!.sessionId)
    expect(service.pendingAssistants()).toEqual([{ id: child.id, title: '资料检索' }])
    await expect(thread(other.id)).resolves.not.toHaveProperty('athenaPending')
    await service.request({ action: 'remove-assistant', accountId, assistantId: child.id })
    expect(pending.signal.aborted).toBe(true)
    expect(pending.isCurrent()).toBe(false)
    complete({ text: '已删除后的回复不应写回', files: [] })
    await expect(thread(child.id)).rejects.toThrow('请先打开一个有效会话')
    await expect(service.request({ action: 'snapshot' })).resolves.toMatchObject({ subAssistants: [{ id: other.id }] })
    const store = new MessagingStore(root, accountId)
    try {
      expect(store.athenaHistory('shared keyword', 0, child.id)).toEqual([])
      expect(store.thread(child.id).messages).toEqual([])
      expect(store.athenaHistory('shared keyword', 0, other.id)).toHaveLength(1)
    } finally { store.close() }
  })

  it('cancels a group turn on profile deletion and never sends a late result', async () => {
    const identity = account()
    const root = makeRoot()
    const seat = { id: 'assistant-' + randomUUID(), ownerId: identity.accountId, name: '群主的助手',
      profileId: 'athena:' + randomUUID(), character: 'apollo' }
    const room = { id: randomUUID(), name: '群协作', memberIds: [identity.accountId, 'contact-b'], assistants: [seat] }
    const store = new MessagingStore(root, identity.accountId)
    store.saveAthenaProfile({ ...store.athenaProfile(), name: '助手' }, seat.profileId)
    store.close()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: vi.fn(), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    let finish!: () => void
    const run = vi.spyOn(athena, 'run').mockImplementation(() => new Promise(resolve => {
      finish = () => resolve({ text: '迟到的答复', files: [] })
    }))
    const input = { id: randomUUID(), roomId: room.id, senderId: 'contact-b', senderName: '同事',
      text: '@群主的助手 请核对这段话', mentions: [seat.id], attachments: [], createdAt: Date.now() }
    const sent = vi.fn()
    let acked = false
    const service = setup(root, identity, async route => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: acked ? [] : [input] })
      if (route === '/ack') acked = true
      if (route === '/messages') sent()
      return Response.json({ ok: true })
    }, { athena })
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledOnce())
    await service.request({ action: 'remove-assistant', accountId: identity.accountId, assistantId: seat.profileId })
    expect(run.mock.calls[0]![0].signal.aborted).toBe(true)
    finish()
    await service.request({ action: 'refresh' })
    const thread = await service.request({ action: 'thread', conversationId: 'group:' + room.id }) as MessagingThread
    expect(thread.messages).toMatchObject([input])
    expect(sent).not.toHaveBeenCalled()
  })

  it('waits for every accepted report when the continuation arrives before an earlier report', async () => {
    const identity = account()
    const root = makeRoot()
    const lead = { id: 'assistant-' + randomUUID(), ownerId: identity.accountId, name: '群主的Athena',
      profileId: MESSAGING_ATHENA, character: 'athena' }
    const room = { id: randomUUID(), name: '群协作', memberIds: [identity.accountId, 'contact-b'], assistants: [lead] }
    const conversationId = 'group:' + room.id
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: vi.fn(), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const file = packageAttachment('行动项.md', Buffer.from('ALPHA BETA'))
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ files: [file], text: '已生成以下文件。', groupWorkResult: { completed: true } })
    let inbox: MessagingWireMessage[] = [{ id: 'welcome', roomId: room.id, senderId: 'contact-b', senderName: '同事',
      mentions: [], attachments: [], text: '开始验收', createdAt: 1 }]
    const sent = vi.fn()
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') { inbox = []; return Response.json({ ok: true }) }
      if (route === '/rooms/assistant-typing') return Response.json({ ok: true })
      if (route.startsWith('/attachments/')) return Response.json({ attachment: file.attachment })
      if (route === '/messages') {
        const payload = jsonRequest(init)
        sent(payload)
        return Response.json({ message: { ...payload, senderId: payload.assistantId ?? identity.accountId,
          senderName: payload.assistantId ? lead.name : '群主', createdAt: Date.now(),
          ...(!payload.assistantId && { groupKnowledgeAssignments: [lead.id] }) } })
      }
      throw Error('Unexpected route ' + route)
    }, { athena })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'set-visible-thread', conversationId })
    const original = await service.request({ action: 'send', conversationId,
      text: '@account-a的数字分身 和其他智能体一起汇总，生成一个 Markdown 文件', mentions: [lead.id] }) as MessagingMessage
    const helperIds = ['assistant-' + randomUUID(), 'assistant-' + randomUUID()] as const
    const [alphaId, betaId] = helperIds
    const base = { senderName: '同伴', roomId: room.id, mentions: [], attachments: [], createdAt: original.createdAt + 10 }
    const dispatch = { ...base, id: 'dispatch', senderId: lead.id, replyTo: original.id, text: '请分别核对。',
      mentions: [alphaId, betaId], groupAssignments: [
        { assistantId: alphaId, task: '核对第一项' }, { assistantId: betaId, task: '核对第二项' }
      ], groupKnowledgeAssignments: [alphaId, betaId] }
    const alpha = { ...base, id: 'report-alpha', replyTo: dispatch.id, senderId: alphaId, text: '第一项 ALPHA' }
    const beta = { ...base, id: 'report-beta', replyTo: dispatch.id, senderId: betaId, text: '第二项 BETA',
      groupContinuation: original.id, groupReportIds: [alpha.id, 'report-beta'], mentions: [lead.id], createdAt: base.createdAt + 1 }
    inbox = [dispatch, beta]
    await service.request({ action: 'refresh' })
    expect(run).not.toHaveBeenCalled()
    inbox = [alpha]
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => {
      expect(run).toHaveBeenCalledOnce()
      expect(sent).toHaveBeenCalledWith(expect.objectContaining({ replyTo: beta.id, attachments: [file.attachment] }))
    })
    const turn = run.mock.calls[0]![0]
    expect(turn.groupTools).toEqual(['athena_work'])
    const reports = JSON.parse(turn.source!).progress.reports
    expect(reports.map((report: { messageId: string }) => report.messageId).sort()).toEqual([alpha.id, beta.id])
    inbox = [alpha, beta]
    await service.request({ action: 'refresh' })
    expect(sent.mock.calls.filter(([message]) => message.replyTo === beta.id)).toHaveLength(1)
  })

  it.each([true, false])('replies to group mentions using only group context (Worker assignment metadata: %s)', async workerAssignments => {
    const root = makeRoot()
    const identity = account()
    const knowledgeFolderId = '33333333-3333-4333-8333-333333333333'
    const folders = [{ id: knowledgeFolderId, name: '群用资料' }]
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      knowledgeFolders: async () => folders, navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const run = vi.spyOn(athena, 'run').mockResolvedValue({ text: '收到群内提问', files: [] })
    const accountId = identity.accountId
    let room: MessagingRoom | undefined
    let inbox: MessagingWireMessage[] = []
    const sent: Record<string, unknown>[] = []
    const typing: Record<string, unknown>[] = []
    let hostedContributors = false
    const generated = { attachment: { id: 'b17b274d-ff96-4610-948c-c4f1d5e0f7a8', name: '验收交付.pptx',
      mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', size: 3 }, bytes: Buffer.from([1, 2, 3]) }
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), self: { id: accountId, name: '群主' }, rooms: room ? [room] : [] })
      if (route === '/rooms/with-assistants') {
        const { id, name, memberIds, assistants } = jsonRequest(init)
        room = { id, name, memberIds: [accountId, ...memberIds], ownerId: accountId,
          assistants: assistants.map((assistant: NonNullable<MessagingRoom['assistants']>[number]) => ({ ...assistant, ownerId: accountId, name: assistant.profileId === MESSAGING_ATHENA ? '群主的数字分身' : '群主的' + assistant.name })) }
        return Response.json({ room })
      }
      if (route === '/rooms/invite-with-assistants') {
        const { assistants } = jsonRequest(init)
        const added = assistants.map((assistant: NonNullable<MessagingRoom['assistants']>[number]) => ({
          ...assistant, ownerId: accountId, name: assistant.profileId === MESSAGING_ATHENA ? '群主的数字分身' : '群主的' + assistant.name
        }))
        room = { ...room!, assistants: [...room!.assistants!, ...added], joinNotices: [{
          id: 'assistant-invitation', createdAt: 4, people: added.map(({ id, name, character }: typeof added[number]) => ({
            id, name, assistantCharacter: character
          }))
        }] }
        return Response.json({ room })
      }
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') { inbox = []; return Response.json({ ok: true }) }
      if (route === '/rooms/assistant-typing') {
        typing.push(jsonRequest(init))
        return Response.json({ ok: true })
      }
      if (route.startsWith('/attachments/')) {
        if (route === '/attachments/' + generated.attachment.id && init.method === undefined) {
          return new Response(new Uint8Array(generated.bytes))
        }
        expect(init.method).toBe('PUT')
        expect(Buffer.from(init.body as Uint8Array)).toEqual(generated.bytes)
        return Response.json({ attachment: generated.attachment })
      }
      if (route === '/messages') {
        const payload = jsonRequest(init)
        sent.push(payload)
        const seat = room?.assistants?.find(item => item.id === payload.assistantId)
        const { groupAssignments, ...wire } = payload
        return Response.json({ message: { ...wire, ...(workerAssignments && { groupAssignments }),
          ...(hostedContributors && groupAssignments && { groupKnowledgeAssignments: wire.mentions }),
          senderId: payload.assistantId ?? accountId, senderName: seat?.name ?? '群主', createdAt: Date.now() } })
      }
      throw Error('Unexpected route ' + route)
    })
    const bindMemory = vi.fn()
    const assistantMemories = { bind: bindMemory, clear: async () => {}, forget: vi.fn() } as unknown as
      NonNullable<ConstructorParameters<typeof MessagingService>[0]['assistantMemories']>
    const service = setup(root, identity, transport, { athena, assistantMemories })
    await service.request({ action: 'refresh' })
    await expect(service.request({ action: 'athena-knowledge-folders', accountId })).resolves.toEqual(folders)
    await expect(service.request({ action: 'create-assistant', accountId,
      profile: { name: 'Apollo', character: 'apollo', persona: '', knowledgeFolderId: '44444444-4444-4444-8444-444444444444' }
    })).rejects.toThrow('所选知识库文件夹已不可用')
    const child = await service.request({ action: 'create-assistant', accountId,
      profile: { name: 'Apollo', character: 'apollo', persona: '仅限私聊的提示词', knowledgeFolderId } }) as MessagingConversation
    const specialist = await service.request({ action: 'create-assistant', accountId,
      profile: { name: 'Artemis', character: 'artemis', persona: '' } }) as MessagingConversation
    const fourth = await service.request({ action: 'create-assistant', accountId,
      profile: { name: 'Persephone', character: 'persephone', persona: '' } }) as MessagingConversation
    await service.request({ action: 'send', conversationId: child.id, text: '仅限私聊的记录' })
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1))
    await expect(service.request({ action: 'create-group', title: '错误验证', userIds: ['contact-b'],
      assistantIds: ['athena:11111111-1111-4111-8111-111111111111'] })).rejects.toThrow('只能添加自己账号中的智能体')
    const group = await service.request({ action: 'create-group', title: '本地验收群', userIds: ['contact-b'],
      assistantIds: [MESSAGING_ATHENA, specialist.id, fourth.id] }) as MessagingConversation
    const earlier = { id: 'history-before-invite', roomId: room!.id, senderId: 'contact-b', senderName: '同事乙',
      text: '入群前确定的汇报主题是青松项目', mentions: [], attachments: [], createdAt: 1 }
    const historyBeforeInvite = [earlier, ...Array.from({ length: 105 }, (_, i) => ({
      ...earlier, id: 'older-' + i, text: '历史讨论第 ' + i + ' 条', createdAt: 2
    })), { ...earlier, id: 'another-chat-secret', roomId: undefined, recipientId: accountId, text: '其他会话不得引用' }]
    inbox = historyBeforeInvite.slice(0, 60)
    await service.request({ action: 'refresh' })
    inbox = historyBeforeInvite.slice(60)
    await service.request({ action: 'refresh' })
    await service.request({ action: 'manage-group', conversationId: group.id,
      change: { operation: 'invite', memberIds: [], assistantIds: [child.id] } })
    const agent = room!.assistants!.find(item => item.profileId === child.id)!
    const peer = room!.assistants!.find(item => item.profileId === MESSAGING_ATHENA)!
    const third = room!.assistants!.find(item => item.profileId === specialist.id)!
    const other = room!.assistants!.find(item => item.profileId === fourth.id)!
    const thread = async () => await service.request({ action: 'thread', conversationId: group.id }) as MessagingThread
    expect(agent).toMatchObject({ name: '群主的Apollo', profileId: child.id, character: 'apollo' })
    expect((await thread()).joinNotices?.flatMap(notice => notice.people))
      .toContainEqual({ id: agent.id, name: agent.name, assistantCharacter: 'apollo' })
    const groupLine = { id: 'group-context', roomId: room!.id, senderId: 'contact-b', senderName: '同事乙', text: '群里可见的上下文',
      mentions: [], attachments: [], createdAt: 5 }
    const attachmentOnly = { ...groupLine, id: 'group-file-only', text: '', attachments: [generated.attachment] }
    const mention = { ...groupLine, id: 'group-question', text: '@群主的Apollo 总结下这个群的消息', mentions: [agent.id], createdAt: 6 }
    let finish!: (reply: Awaited<ReturnType<typeof athena.run>>) => void
    run.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    inbox = [groupLine, attachmentOnly, mention]
    await service.request({ action: 'refresh' })
    await vi.waitFor(async () => expect((await thread()).groupAssistantTyping).toEqual([agent.id]))
    expect(typing).toContainEqual({ roomId: room!.id, assistantId: agent.id, messageId: mention.id, active: true })
    finish({ text: '收到群内提问', files: [] })
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.filter(item => item.assistantId === agent.id)).toHaveLength(1)
    })
    expect((await thread()).groupAssistantTyping).toBeUndefined()
    await vi.waitFor(() => expect(typing).toContainEqual({ roomId: room!.id, assistantId: agent.id, messageId: mention.id, active: false }))
    const groupTurn = run.mock.calls.at(-1)![0]
    expect(groupTurn).toMatchObject({ group: true, groupContext: 'summary', profile: { name: 'Apollo', persona: '' }, text: mention.text, files: [],
      knowledgeFolderId: undefined, knowledgeQuery: undefined })
    expect(groupTurn.sessionId).not.toBe(run.mock.calls[0]![0].sessionId)
    expect(groupTurn).not.toHaveProperty('groupMemory', true)
    expect(bindMemory).toHaveBeenCalledTimes(1)
    expect(groupTurn.source).toContain(groupLine.text)
    expect(groupTurn.source).toContain(generated.attachment.name)
    expect(groupTurn.source).not.toContain(earlier.text)
    expect(JSON.parse(groupTurn.source!)).toMatchObject({ olderMessagesOmitted: true, historySyncIncomplete: false })
    if (!groupTurn.group) throw Error('Expected a group turn')
    expect((await groupTurn.readGroupHistory?.({ query: '青松项目' }, new AbortController().signal))?.items)
      .toEqual([expect.objectContaining({ messageId: earlier.id, text: earlier.text })])
    expect(groupTurn.source).not.toContain('其他会话不得引用')
    expect(groupTurn.source).not.toContain('仅限私聊')
    expect(groupTurn).not.toHaveProperty('messages')
    inbox = [mention]
    await service.request({ action: 'refresh' })
    await service.request({ action: 'send', conversationId: group.id, text: '没有提及的群聊消息' })
    await service.request({ action: 'refresh' })
    expect(run).toHaveBeenCalledTimes(2)
    await service.request({ action: 'send', conversationId: group.id, text: '@群主的Apollo 群主的消息', mentions: [agent.id] })
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.filter(item => item.assistantId === agent.id)).toHaveLength(2)
    })
    expect(run).toHaveBeenCalledTimes(3)
    const ownedTurn = run.mock.calls[2]![0]
    expect(ownedTurn).toMatchObject({ group: true, groupMemory: true })
    expect(ownedTurn.source).toContain('没有提及的群聊消息')
    expect(JSON.parse(ownedTurn.source!).recent.length).toBeLessThanOrEqual(4)
    if (!ownedTurn.group) throw Error('Expected a group turn')
    const located = await ownedTurn.readGroupHistory?.({ query: '青松项目' }, new AbortController().signal)
    expect(located?.items).toEqual([expect.objectContaining({ messageId: earlier.id, text: earlier.text })])
    const outside = await ownedTurn.readGroupHistory?.({ query: '其他会话不得引用' }, new AbortController().signal)
    expect(outside?.items).toEqual([])
    const readHistory = ownedTurn.readGroupHistory!
    const readSignal = new AbortController().signal
    const recent = await readHistory({}, readSignal)
    expect(recent.nextBefore).toBeTruthy()
    const next = await readHistory({ before: recent.nextBefore! }, readSignal)
    expect(next.items).toHaveLength(12)
    expect(next.items.every(item => !recent.items.some(first => item.messageId === first.messageId))).toBe(true)
    const olderMessage = await readHistory({ messageId: earlier.id }, readSignal)
    expect(olderMessage.items[0]?.text).toBe(earlier.text)
    const privateMessage = await readHistory({ messageId: 'another-chat-secret' }, readSignal)
    expect(privateMessage.items).toEqual([])
    expect(ownedTurn.sessionId).not.toBe(groupTurn.sessionId)
    expect(ownedTurn.sessionId).not.toBe(run.mock.calls[0]![0].sessionId)
    expect(bindMemory).toHaveBeenLastCalledWith(accountId, child.id, ownedTurn.sessionId, expect.any(Function), true)
    const originalReply = (await thread()).messages.find(message => message.senderId === agent.id && message.replyTo === mention.id)!
    const followUp = await service.request({ action: 'send', conversationId: group.id, replyTo: originalReply.id,
      text: '为什么没有展开' }) as MessagingMessage
    expect(followUp.mentions).toEqual([agent.id])
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.filter(item => item.assistantId === agent.id && item.replyTo === followUp.id)).toHaveLength(1)
    })
    expect(run).toHaveBeenCalledTimes(4)
    expect(run.mock.calls[3]![0]).toMatchObject({ sessionId: groupTurn.sessionId })
    expect(run.mock.calls[3]![0]).not.toHaveProperty('groupMemory', true)
    expect(bindMemory).toHaveBeenCalledTimes(2)
    const followEvidence = JSON.parse(run.mock.calls[3]![0].source!)
    expect(followEvidence.quotedMessage).toMatchObject({
      messageId: originalReply.id, sender: '群主的Apollo', text: '收到群内提问', attachments: []
    })
    expect(followEvidence.replyChain).toContainEqual(expect.objectContaining({ messageId: mention.id, text: mention.text }))
    run.mockImplementationOnce(async turn => {
      const roster = JSON.parse(turn.source!).candidates as Array<{ key: string; name: string }>
      return { text: JSON.stringify({ status: 'handoff', reply: '第一项已完成。第二项还要核对。',
        handoffs: [{ to: roster.find(seat => seat.name === peer.name)?.key, task: '请检查第二项。' },
          { id: agent.id, task: '重复检查第一项。' }] }), files: [] }
    })
    run.mockResolvedValueOnce({ text: JSON.stringify({ status: 'handoff', reply: '第二项还缺数据口径确认。',
      handoffs: [{ id: agent.id, task: '交回已答复的智能体' }, { id: third.id, task: '请确认数据口径。' }] }), files: [] })
    run.mockResolvedValueOnce({ text: JSON.stringify({ status: 'resolved', reply: '数据口径已经确认，可以使用这两项结论。', handoffs: [] }), files: [] })
    const collaboration = await service.request({ action: 'send', conversationId: group.id,
      text: `@${agent.name} 请安排分工`, mentions: [agent.id] }) as MessagingMessage
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      const request = sent.find(item => item.assistantId === agent.id && item.replyTo === collaboration.id)
      expect(request?.mentions).toEqual([peer.id])
      const continuation = sent.find(item => item.assistantId === peer.id && item.replyTo === request?.id)
      expect(continuation?.mentions).toEqual([third.id])
      expect(sent.find(item => item.assistantId === third.id && item.replyTo === continuation?.id)).toMatchObject({
        text: '数据口径已经确认，可以使用这两项结论。', mentions: []
      })
    })
    expect(run).toHaveBeenCalledTimes(7)
    expect(run.mock.calls[5]![0].text).toBe('请检查第二项。')
    expect(run.mock.calls[5]![0].source).toContain('请安排分工')
    expect(run.mock.calls[6]![0].source).toContain('请安排分工')

    for (const [status, text] of [
      ['resolved', `已完成核对。感谢 @${peer.name}。`],
      ['needs_input', '还缺正式预算，请补充预算明细。']
    ]) {
      run.mockResolvedValueOnce({ text: JSON.stringify({ status, reply: text, handoffs: [{ id: peer.id, task: '不应继续交办' }] }), files: [] })
      const request = await service.request({ action: 'send', conversationId: group.id,
        text: `@${agent.name} 请核对预算`, mentions: [agent.id] }) as MessagingMessage
      await vi.waitFor(async () => {
        await service.request({ action: 'refresh' })
        expect(sent.find(item => item.assistantId === agent.id && item.replyTo === request.id)).toMatchObject({ text, mentions: [] })
      })
    }
    expect(run).toHaveBeenCalledTimes(9)

    // Force the designated summarizer to sort before the contributing agents.
    const [summarizer, firstContributor, secondContributor] = [peer, third, other]
      .sort((left, right) => left.id.localeCompare(right.id)) as [typeof peer, typeof peer, typeof peer]
    const shortName = (seat: typeof peer) => seat.name.slice('群主的'.length)
    run.mockResolvedValueOnce({ text: JSON.stringify({ status: 'needs_input', handoffs: [],
      reply: `1. 附件：请 ${shortName(firstContributor)} 和 ${shortName(secondContributor)} 补附件清单，写出文件名和口径。\n2. ${shortName(summarizer)} 负责汇总排版和一致性检查。\n\n还缺汇报的时间范围。` }), files: [] })
    const roleResult = ({ profile }: Parameters<typeof athena.run>[0]) => Promise.resolve({ text: `已完成${profile!.name}的子任务。`, files: [] })
    run.mockImplementationOnce(roleResult).mockImplementationOnce(roleResult).mockImplementationOnce(async () => ({
      text: JSON.stringify({ status: 'resolved', reply: '汇总结论：附件和排版任务已完成，需用户补充时间范围。', handoffs: [] }), files: []
    }))
    const screenshotRequest = await service.request({ action: 'send', conversationId: group.id,
      text: `@${agent.name} 你让大家分工讨论下`, mentions: [agent.id] }) as MessagingMessage
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      const assignment = sent.find(item => item.assistantId === agent.id && item.replyTo === screenshotRequest.id)
      expect(new Set(assignment?.mentions as string[] | undefined)).toEqual(new Set([peer.id, third.id, other.id]))
      expect(assignment?.text).toContain(`@${firstContributor.name} 补附件清单，写出文件名和口径`)
      expect(assignment?.text).toContain(`@${secondContributor.name} 补附件清单，写出文件名和口径`)
      expect(assignment?.text).toContain(`@${summarizer.name} 负责汇总排版和一致性检查`)
      expect(assignment?.groupAssignments).toEqual(expect.arrayContaining([
        { assistantId: firstContributor.id, task: '补附件清单，写出文件名和口径' },
        { assistantId: secondContributor.id, task: '补附件清单，写出文件名和口径' },
        { assistantId: summarizer.id, task: '负责汇总排版和一致性检查' }
      ]))
      expect(sent.filter(item => item.assistantId && item.replyTo === assignment?.id)).toHaveLength(3)
      expect((await thread()).messages.find(message => message.id === assignment?.id)?.groupAssignments).toEqual(assignment?.groupAssignments)
      expect(sent.at(-1)?.text).toContain('汇总结论')
      expect(sent.at(-1)?.assistantId).toBe(summarizer.id)
    })
    expect(run.mock.calls[9]![0]).toMatchObject({ collaborationRequested: true })
    const delegated = run.mock.calls.slice(10).map(([turn]) => turn)
    expect(delegated.map(turn => turn.text).sort()).toEqual(['补附件清单，写出文件名和口径', '补附件清单，写出文件名和口径', '负责汇总排版和一致性检查'].sort())
    expect(delegated.every(turn => turn.source?.includes('你让大家分工讨论下'))).toBe(true)
    expect(delegated.map(turn => turn.group && turn.roundPhase)).toEqual(['working', 'working', 'closing'])
    expect(delegated.at(-1)?.source).toContain(`已完成${delegated[0]!.profile!.name}的子任务。`)
    expect(delegated.at(-1)?.source).toContain(`已完成${delegated[1]!.profile!.name}的子任务。`)

    run.mockResolvedValueOnce({ text: '收到指定的第二轮核对任务。', files: [] })
    const secondRound = await service.request({ action: 'send', conversationId: group.id, text: '请 @Artemis 补查第二轮口径' }) as MessagingMessage
    expect(secondRound).toMatchObject({ mentions: [third.id], text: `请 @${third.name} 补查第二轮口径` })
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.find(item => item.assistantId === third.id && item.replyTo === secondRound.id)?.text).toBe('收到指定的第二轮核对任务。')
    })
    const lastTurn = run.mock.calls.at(-1)![0]
    expect(lastTurn.group && lastTurn.roundPhase).toBeUndefined()
    expect(JSON.parse(lastTurn.source!)).not.toHaveProperty('progress')

    await service.request({ action: 'set-visible-thread', conversationId: group.id })
    const checkTurn = async (text: string, replyTo?: string) => {
      const sentMessage = await service.request({ action: 'send', conversationId: group.id, text, replyTo }) as MessagingMessage
      await vi.waitFor(async () => {
        await service.request({ action: 'refresh' })
        expect(sent.some(item => item.assistantId === agent.id && item.replyTo === sentMessage.id)).toBe(true)
      })
      return { turn: run.mock.lastCall![0], sentMessage }
    }
    for (const [task, tool] of [
      ['每天九点提醒我喝水', 'athena_group_schedule'],
      ['每天在群里晚上8点提醒大家看新闻', 'athena_group_schedule'],
      ['帮我在浏览器打开 https://example.com', 'browser_use'],
      ['请在我的电脑上打开访达', 'computer_use']
    ]) {
      const { turn, sentMessage } = await checkTurn(`@${agent.name} ${task}`)
      expect(turn).toMatchObject({
        group: true, groupTools: [tool], groupRequestId: sentMessage.id, text: task,
        groupRoom: { roomId: room!.id, assistantId: agent.id },
        source: undefined, knowledgeFolderId: undefined
      })
      expect(turn.isCurrent()).toBe(true)
    }
    let finishFileTask!: (reply: Awaited<ReturnType<typeof athena.run>>) => void
    run.mockImplementationOnce(turn => new Promise(resolve => {
      turn.progress?.('正在读取本机文件')
      finishFileTask = resolve
    }))
    const fileTask = await service.request({ action: 'send', conversationId: group.id, text: `@${agent.name} 我电脑上有什么文件？` }) as MessagingMessage
    await vi.waitFor(async () => expect((await thread()).groupAssistantProgress).toEqual({ assistantId: agent.id, label: '正在读取本机文件' }))
    finishFileTask({ text: '{"status":"resolved","reply":"验收私有文件.txt","handoffs":[]}', files: [] })
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.some(item => item.replyTo === fileTask.id && item.text === '本轮操作结果已放到请求者与我的私聊。')).toBe(true)
    })
    expect((await thread()).groupAssistantProgress).toBeUndefined()
    expect(sent.some(item => String(item.text).includes('验收私有文件'))).toBe(false)
    const privateThread = await service.request({ action: 'thread', conversationId: child.id }) as MessagingThread
    expect(privateThread.messages.at(-1)?.text).toBe('验收私有文件.txt')

    run.mockResolvedValueOnce({ text: '已生成附件', files: [generated], groupWorkResult: { completed: true } })
    const presentation = await checkTurn(`@${agent.name} 请用群里给的数据做一份 PPT`)
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === presentation.sentMessage.id))
      .toMatchObject({ attachments: [generated.attachment], text: '已生成附件' })
    expect(presentation.turn.groupTools).toEqual(['athena_work'])
    expect((await thread()).messages.find(item => item.replyTo === presentation.sentMessage.id))
      .toMatchObject({ attachments: [generated.attachment], senderId: agent.id, status: 'sent' })
    expect(((await service.request({ action: 'thread', conversationId: child.id })) as MessagingThread)
      .messages.flatMap(item => item.attachments)).not.toContainEqual(generated.attachment)

    run.mockResolvedValueOnce({ text: '已生成附件', files: [generated], groupWorkResult: { completed: true } })
    const quotedPresentation = await checkTurn('那你做个ppt给我', originalReply.id)
    expect(quotedPresentation.turn.groupTools).toEqual(['athena_work'])
    expect(quotedPresentation.turn.source).toContain('收到群内提问')
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === quotedPresentation.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [generated.attachment], text: '已生成附件' })

    run.mockResolvedValueOnce({ text: '已找到指定文件', files: [generated] })
    const original = await checkTurn('把「~/Desktop/验收交付.pptx」发到本群', originalReply.id)
    expect(original.turn.groupTools).toEqual(['athena_share_local_file'])
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === original.sentMessage.id))
      .toMatchObject({ attachments: [generated.attachment], text: '已找到指定的本机文件。' })

    run.mockResolvedValueOnce({ text: '已生成工作交付物', files: [generated], groupWorkResult: { completed: true } })
    const work = await checkTurn('用工作模式生成青松项目报告', originalReply.id)
    expect(work.turn.groupTools).toEqual(['athena_work'])
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === work.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [generated.attachment], text: '已生成工作交付物' })

    run.mockResolvedValueOnce({ text: '已生成以下文件。', files: [generated], groupWorkResult: { completed: true } })
    const document = await checkTurn('@' + agent.name + ' 用易方达ppt规范做一个介绍奥德赛电影的ppt')
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === document.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [generated.attachment], text: '已生成以下文件。' })

    run.mockResolvedValueOnce({ text: '已生成内部交付物', files: [generated], groupWorkResult: { completed: true } })
    const fromLibrary = await checkTurn('@' + agent.name + ' 用知识库里的资料做一个项目复盘PPT')
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === fromLibrary.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [], text: '本轮操作结果已放到请求者与我的私聊。' })

    run.mockResolvedValueOnce({ text: '已生成私有工作交付物', files: [generated], groupWorkResult: { completed: true } })
    const preview = await checkTurn('用工作模式生成青松项目报告，先给我预览', originalReply.id)
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === preview.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [], text: '本轮操作结果已放到请求者与我的私聊。' })
    expect(((await service.request({ action: 'thread', conversationId: child.id })) as MessagingThread)
      .messages.at(-1)).toMatchObject({ text: '已生成私有工作交付物', attachments: [generated.attachment] })

    run.mockResolvedValueOnce({ text: '工作未完成，未生成可交付的 PPTX 文件。', files: [], groupWorkResult: { completed: false } })
    const incomplete = await checkTurn('用工作模式生成青松项目的演示文稿', originalReply.id)
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === incomplete.sentMessage.id))
      .toMatchObject({ roomId: room!.id, attachments: [], text: '工作未完成，未生成可交付的 PPTX 文件。' })

    hostedContributors = true
    const review = '@' + agent.name + ' 请安排分工核查本周报告'
    run.mockResolvedValueOnce({ text: JSON.stringify({ status: 'handoff', reply: '先核查数据。',
      handoffs: [{ id: peer.id, task: '核对数据' }, { id: third.id, task: '核对出处' }] }), files: [] })
    const start = await service.request({ action: 'send', conversationId: group.id, text: review, mentions: [agent.id] }) as MessagingMessage
    const nextDispatch = async (requestId: string) => {
      await vi.waitFor(async () => {
        await service.request({ action: 'refresh' })
        expect(sent.some(item => item.assistantId === agent.id && item.replyTo === requestId)).toBe(true)
      })
      return sent.find(item => item.assistantId === agent.id && item.replyTo === requestId)!
    }
    const first = await nextDispatch(start.id)
    const report = { id: randomUUID(), roomId: room!.id, senderId: third.id, senderName: third.name,
      replyTo: String(first.id), groupContinuation: start.id, text: '仍缺材料。', mentions: [agent.id], attachments: [], createdAt: Date.now() + 10 }
    const retryText = '@' + peer.name + ' @' + third.name + ' 请各自补充。\n@' + peer.name + ' 请补充数量。\n@' + third.name + ' 请核对出处。'
    const retry = { text: JSON.stringify({ status: 'resolved', reply: retryText, handoffs: [] }), files: [] }
    run.mockResolvedValueOnce(retry)
    inbox = [report]
    const correction = await nextDispatch(report.id)
    expect(correction.groupAssignments).toEqual(expect.arrayContaining([
      { assistantId: peer.id, task: '请补充数量。' }, { assistantId: third.id, task: '请核对出处。' }
    ]))
    const finalReport = { ...report, id: randomUUID(), replyTo: String(correction.id), createdAt: Date.now() + 20 }
    run.mockResolvedValueOnce(retry)
    inbox = [finalReport]
    expect(await nextDispatch(finalReport.id)).toMatchObject({ mentions: [], text: expect.stringContaining('未派单') })
    const collaborativeFile = '和其他 agent 一起做个青松项目 PPT，汇总本群讨论'
    run.mockResolvedValueOnce({ text: JSON.stringify({ status: 'handoff', reply: '先核对结论。', handoffs: [
      { id: peer.id, task: '核对青松项目的决定。' }
    ] }), files: [] })
    const collaborativeRequest = await service.request({ action: 'send', conversationId: group.id,
      text: `@${agent.name} ${collaborativeFile}`, mentions: [agent.id] }) as MessagingMessage
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.find(item => item.assistantId === agent.id && item.replyTo === collaborativeRequest.id)?.attachments).toEqual([])
    })
    const delegation = sent.find(item => item.assistantId === agent.id && item.replyTo === collaborativeRequest.id)!
    expect(run.mock.calls.find(([turn]) => turn.text.includes(collaborativeFile))?.[0]).toMatchObject({
      collaborationRequested: true, groupWork: undefined, groupTools: undefined
    })
    expect(delegation.groupAssignments).toEqual(expect.arrayContaining([{ assistantId: peer.id, task: '核对青松项目的决定。' }]))
    hostedContributors = false
    const roundResult: MessagingWireMessage = {
      id: 'cloud-round-contribution', roomId: room!.id, senderId: peer.id, senderName: peer.name,
      replyTo: String(delegation.id), groupContinuation: collaborativeRequest.id,
      text: '青松项目两项结论已核对，可纳入汇报。', mentions: [agent.id], attachments: [], createdAt: Date.now() + 10
    }
    run.mockResolvedValueOnce({ text: '已汇总结果并生成附件', files: [generated], groupWorkResult: { completed: true } })
    inbox = [roundResult]
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.find(item => item.assistantId === agent.id && item.replyTo === roundResult.id)).toMatchObject({
        attachments: [generated.attachment], text: '已汇总结果并生成附件', mentions: []
      })
    })
    expect(run.mock.lastCall?.[0]).toMatchObject({ groupWork: collaborativeFile, roundPhase: 'closing',
      source: expect.stringContaining('青松项目两项结论已核对，可纳入汇报。') })

    await service.request({ action: 'set-visible-thread', conversationId: null })
    run.mockResolvedValueOnce({ text: '来源：https://example.test/poster', files: [generated] })
    const publicPoster = await checkTurn(`@${agent.name} 帮我找一张奥德赛的电影海报发群里`)
    expect(publicPoster.turn.groupTools).toEqual(['athena_group_public_file', 'web_search', 'web_fetch'])
    expect(publicPoster.turn.source).toBeUndefined()
    expect(sent.find(item => item.assistantId === agent.id && item.replyTo === publicPoster.sentMessage.id))
      .toMatchObject({ attachments: [generated.attachment], text: expect.stringContaining('来源') })

    run.mockResolvedValueOnce({ text: '假称已发海报。', files: [] })
    const missingPoster = await checkTurn(`@${agent.name} 帮我找一张奥德赛的电影海报发群里`)
    expect(sent.find(item => item.replyTo === missingPoster.sentMessage.id))
      .toMatchObject({ text: expect.stringContaining('没有取得'), attachments: [] })

    const otherMember = { ...mention, id: 'member-asks-for-poster', text: publicPoster.sentMessage.text, createdAt: Date.now() }
    const turnsBeforeMember = run.mock.calls.length
    inbox = [otherMember]
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.find(item => item.replyTo === otherMember.id)).toMatchObject({ text: expect.stringContaining('主人'), attachments: [] })
    })
    expect(run).toHaveBeenCalledTimes(turnsBeforeMember)
    await service.request({ action: 'set-visible-thread', conversationId: group.id })

    const quoteOnly = await checkTurn('在我的浏览器打开 https://example.com', originalReply.id)
    expect(quoteOnly.turn.group && quoteOnly.turn.groupTools).toEqual(['browser_use'])
    for (const senderId of ['contact-b', accountId, peer.id]) {
      const priorRuns = run.mock.calls.length
      const mirrored = { ...mention, id: `from-${senderId}`, senderId, createdAt: Date.now(),
        text: '请在我的电脑上打开访达', replyTo: originalReply.id }
      inbox = [mirrored]
      await service.request({ action: 'refresh' })
      await vi.waitFor(async () => {
        await service.request({ action: 'refresh' })
        expect(sent.some(item => item.assistantId === agent.id && item.replyTo === mirrored.id)).toBe(true)
      })
      expect(run.mock.calls.length).toBe(priorRuns)
      expect(sent.find(item => item.replyTo === mirrored.id)?.text).toContain('本机操作需由此智能体的所有者')
    }

    const pending = new Map<string, () => void>()
    const combinedTask = '请把上面的内容做成带索引的 Markdown 和 CSV'
    const input = '会议决定使用季度销售额做对照'
    const context = await service.request({ action: 'send', conversationId: group.id, text: input }) as MessagingMessage
    await vi.waitFor(async () => expect((await thread()).messages.find(item => item.id === context.id)?.status).toBe('sent'))
    run.mockImplementation(async turn => {
      if (!turn.group || !turn.profile) throw Error('Expected a group turn')
      const name = turn.profile.name
      turn.progress?.('正在处理 ' + name)
      await new Promise<void>(resolve => pending.set(name, resolve))
      return { text: '结果 ' + name, files: [] }
    })
    const parallel = await service.request({ action: 'send', conversationId: group.id,
      text: `@${agent.name} @${peer.name} ${combinedTask}` }) as MessagingMessage
    await vi.waitFor(async () => {
      const state = await thread()
      expect(state.groupAssistantTyping?.sort()).toEqual([agent.id, peer.id].sort())
      expect(state.groupAssistantProgressById).toEqual({ [agent.id]: '正在处理 Apollo', [peer.id]: '正在处理 ' + peer.name })
      expect(pending.size).toBe(2)
    })
    const turns = run.mock.calls.slice(-2).map(([turn]) => turn)
    for (const turn of turns) {
      expect(turn).toMatchObject({ group: true, groupTools: ['athena_work'], text: combinedTask })
      expect(turn.source?.includes(input)).toBe(true)
    }
    pending.get('Apollo')?.()
    await vi.waitFor(async () => expect((await thread()).groupAssistantTyping).toEqual([peer.id]))
    for (const finish of pending.values()) finish()
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.filter(item => item.assistantId && item.replyTo === parallel.id)).toHaveLength(2)
    })

    run.mockResolvedValue({ text: '已核对引用消息。', files: [] })
    const redirected = await service.request({ action: 'send', conversationId: group.id, replyTo: originalReply.id,
      text: `@${third.name} 请复核上面这条回答` }) as MessagingMessage
    expect(redirected.mentions).toEqual([third.id])
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.filter(item => item.assistantId && item.replyTo === redirected.id))
        .toMatchObject([{ assistantId: third.id }])
    })
    expect(JSON.parse(run.mock.calls.at(-1)![0].source!).quotedMessage).toMatchObject({ messageId: originalReply.id })

    await service.request({ action: 'save-athena-profile', accountId, assistantId: specialist.id,
      profile: { name: 'Artemis', character: 'artemis', persona: '', groupMentionEnabled: false } })
    const mutedRedirect = await service.request({ action: 'send', conversationId: group.id, replyTo: originalReply.id,
      text: `@${third.name} 请再看一次` }) as MessagingMessage
    expect(mutedRedirect.mentions).toEqual([])
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sent.find(item => item.id === mutedRedirect.id)).toMatchObject({ replyTo: originalReply.id, mentions: [] })
    })
    expect(sent.some(item => item.assistantId && item.replyTo === mutedRedirect.id)).toBe(false)

    // Leave the mock Worker on its original roster throughout, as on a second device before refresh.
    run.mockResolvedValue({ text: '收到改名后的群内提问', files: [] })
    const groupSessions = new Set<string>()
    for (const [name, character, stale] of [['Paris', 'paris', peer.name], ['Achilles', 'achilles', '群主的Paris'],
      ['Paris', 'paris', '群主的Achilles'], ['Achilles', 'achilles', '群主的Paris']] as const) {
      // The draft uses the locked label, while a peer running an older
      // version can still address the same seat with its previous alias.
      await service.request({ action: 'save-draft', conversationId: group.id, mentions: [peer.id], text: '@' + peer.name + ' 继续' })
      await service.request({ action: 'save-athena-profile', accountId, assistantId: MESSAGING_ATHENA,
        profile: { name, character, persona: '' } })
      const current = await service.request({ action: 'refresh' }) as MessagingSnapshot
      const label = '群主的数字分身'
      expect(current.directory?.rooms.find(row => row.id === room!.id)?.assistants?.filter(item => item.id === peer.id))
        .toMatchObject([{ name: label, character, profileId: MESSAGING_ATHENA }])
      expect((await thread()).draft).toMatchObject({ text: '@' + label + ' 继续', mentions: [peer.id] })
      const turnIndex = run.mock.calls.length
      const query = await service.request({ action: 'send', conversationId: group.id,
        text: '@' + label + ' 你咋不理我', mentions: [] }) as MessagingMessage
      expect(query.mentions).toEqual([peer.id])
      const remote = { ...groupLine, id: randomUUID(), text: '@' + stale + ' ？', mentions: [peer.id], createdAt: Date.now() }
      inbox = [remote]
      await vi.waitFor(async () => {
        await service.request({ action: 'refresh' })
        for (const id of [query.id, remote.id])
          expect(sent.filter(item => item.assistantId === peer.id && item.replyTo === id)).toMatchObject([{ text: '收到改名后的群内提问' }])
      })
      const turns = run.mock.calls.slice(turnIndex).map(([turn]) => turn)
      expect(turns).toHaveLength(2)
      for (const turn of turns) {
        expect(turn.profile?.name).toBe(label)
        expect(groupSessions.has(turn.sessionId)).toBe(false)
        groupSessions.add(turn.sessionId)
      }
    }
  })

  it('previews a directory on the owner device and shares once, only after the owner confirms', async () => {
    const root = makeRoot()
    const localDirectory = mkdtempSync(join(homedir(), 'ework-group-directory-test-'))
    cleanups.push(() => rmSync(localDirectory, { recursive: true, force: true }))
    mkdirSync(join(localDirectory, '测试文件夹'))
    mkdirSync(join(localDirectory, '测试.app'))
    writeFileSync(join(localDirectory, '验收清单.txt'), '合成测试')
    const identity = account()
    const accountId = identity.accountId
    const seat = { id: 'assistant-11111111-1111-4111-8111-111111111111', name: directory(accountId).self.name + '的数字分身',
      profileId: MESSAGING_ATHENA, character: 'athena', ownerId: accountId }
    const room = { id: '22222222-2222-4222-8222-222222222222', name: '验收预览群', memberIds: [accountId, 'contact-b'], assistants: [seat] }
    const group = 'group:' + room.id
    const sends: Record<string, unknown>[] = []
    const capture = vi.fn(async () => packageAttachment('验收截图.png', png))
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const run = vi.spyOn(athena, 'run')
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/rooms/assistant-typing') return Response.json({ ok: true })
      if (route.startsWith('/attachments/') && init.method === 'PUT') {
        const id = route.slice('/attachments/'.length).split('?')[0]
        const name = new URL(route, 'https://test.invalid').searchParams.get('name')
        expect(Buffer.from(init.body as Uint8Array)).toEqual(Buffer.from(png))
        return Response.json({ attachment: { id, name, mime: 'image/png', size: png.length } })
      }
      if (route === '/messages') {
        const body = jsonRequest(init)
        sends.push(body)
        return Response.json({ message: { ...body, senderId: body.assistantId ?? accountId,
          senderName: body.assistantId ? seat.name : accountId, createdAt: Date.now() } })
      }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(root, identity, transport, { athena, capture })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'set-visible-thread', conversationId: group })
    await service.request({ action: 'send', conversationId: group,
      text: `@${seat.name} 列出「${localDirectory}」的文件列表并发到群里` })
    const privateThread = async () => await service.request({ action: 'thread', conversationId: MESSAGING_ATHENA }) as MessagingThread
    await vi.waitFor(async () => expect((await privateThread()).messages.at(-1)?.groupPrivateResult).toMatchObject({
      kind: 'directory', roomName: room.name, directory: { total: 3, counts: { directories: 1, files: 1, applications: 1 } }
    }))
    expect(run).not.toHaveBeenCalled()
    const item = (await privateThread()).messages.at(-1)!
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      const reply = sends.find(post => post.assistantId === seat.id && post.replyTo === item.groupPrivateResult?.requestId)
      expect(reply).toBeDefined()
      await expect(service.request({ action: 'view-group-result', accountId, messageId: reply!.id }))
        .resolves.toMatchObject({ id: item.id, groupPrivateResult: { shareAllowed: true } })
    })
    expect(sends.some(post => String(post.text).includes('验收清单.txt'))).toBe(false)
    await expect(service.request({ action: 'share-group-result', accountId, messageId: item.id })).rejects.toThrow('私聊')
    await service.request({ action: 'set-visible-thread', conversationId: MESSAGING_ATHENA })
    await expect(service.request({ action: 'forward', conversationId: group, messageId: item.id })).rejects.toThrow('分享按钮')
    const confirmation = { action: 'share-group-result', accountId, messageId: item.id }
    const sent = await service.request(confirmation) as MessagingMessage
    expect(sent.text).toContain('验收清单.txt')
    expect(sent.text).not.toContain(localDirectory)
    await expect(service.request(confirmation)).resolves.toMatchObject({ id: sent.id })
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sends.filter(post => post.id === sent.id)).toHaveLength(1)
    })
    await service.request({ action: 'set-visible-thread', conversationId: group })
    const privateOnly = await service.request({ action: 'send', conversationId: group,
      text: '@' + seat.name + ' 请列出「' + localDirectory + '」里的文件和子目录，只给我私聊预览，不要发到本群。' }) as MessagingMessage
    await vi.waitFor(async () => {
      const result = (await privateThread()).messages.at(-1)!
      expect(result.groupPrivateResult).toMatchObject({ requestId: privateOnly.id, shareAllowed: false })
      await service.request({ action: 'set-visible-thread', conversationId: MESSAGING_ATHENA })
      await expect(service.request({ action: 'share-group-result', accountId, messageId: result.id })).rejects.toThrow('仅本人')
    })
    await service.request({ action: 'set-visible-thread', conversationId: group })
    const profile = await service.request({ action: 'athena-profile', accountId, assistantId: MESSAGING_ATHENA })
    await service.request({ action: 'save-athena-profile', accountId, assistantId: MESSAGING_ATHENA,
      profile: { ...profile, groupPermissions: { readFiles: true, device: true, share: true, screenshot: false } } })
    const ask = await service.request({ action: 'send', conversationId: group,
      text: `@${seat.name} 给我的桌面截张图发群里` }) as MessagingMessage
    expect(ask.mentions).toEqual([seat.id])
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sends.find(post => post.replyTo === ask.id)?.text).toContain('截图已关闭')
    })
    expect(capture).not.toHaveBeenCalled()
    await service.request({ action: 'save-athena-profile', accountId, assistantId: MESSAGING_ATHENA,
      profile: { ...profile, groupPermissions: { readFiles: true, device: true, share: true, screenshot: true } } })
    const screenshot = await service.request({ action: 'send', conversationId: group, text: `@${seat.name} 帮我把桌面截图发群里` }) as MessagingMessage
    await vi.waitFor(async () => expect((await privateThread()).messages.at(-1)).toMatchObject({
      groupPrivateResult: { kind: 'screenshot' }, attachments: [{ name: '验收截图.png' }]
    }))
    expect(capture).toHaveBeenCalledOnce()
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sends.find(post => post.replyTo === screenshot.id)?.text).toMatch(/截图.*私聊.*确认/)
    })
    expect(sends.every(post => !(post.attachments as MessagingMessage['attachments']).some(item => item.name === '验收截图.png'))).toBe(true)
    const preview = (await privateThread()).messages.at(-1)!
    await service.request({ action: 'set-visible-thread', conversationId: MESSAGING_ATHENA })
    const shared = await service.request({ action: 'share-group-result', accountId, messageId: preview.id }) as MessagingMessage
    await vi.waitFor(async () => {
      await service.request({ action: 'refresh' })
      expect(sends.find(post => post.id === shared.id)).toMatchObject({
        roomId: room.id, replyTo: screenshot.id, attachments: [{ name: '验收截图.png' }]
      })
    })
  })

  it('relays bounded excerpts for an authorised group member and leaves the mention visible', async () => {
    const identity = account()
    const accountId = identity.accountId
    const folderId = '33333333-3333-4333-8333-333333333333'
    const assistant = { id: 'assistant-22222222-2222-4222-8222-222222222222', name: '群主的Athena',
      profileId: MESSAGING_ATHENA, character: 'athena', ownerId: accountId }
    const room = { id: '12345678-1234-4321-8321-123456789012', name: '智能体群聊', memberIds: [accountId, 'contact-b'],
      assistants: [assistant] }
    const query = '请查知识库中的验收流程'
    const request = { id: randomUUID(), requesterId: 'contact-b', roomId: room.id,
      assistantId: assistant.id, profileId: assistant.profileId, folderId, query }
    let requests: typeof request[] = [], messages: MessagingWireMessage[] = []
    let folders = [{ id: folderId, name: '验收资料' }]
    const answer = vi.fn()
    const search = vi.fn(async () => ({
      scope: 'content' as const, provider: 'local' as const, count: 6, nextOffset: null,
      coverage: { total: 6, indexed: 6, pending: 0, unreadable: 0, unsupported: 0, partial: 0 },
      documents: Array.from({ length: 6 }, () => ({
        id: 'private-id', sourceId: 'private-id', name: '验'.repeat(190), excerpt: '片'.repeat(600),
        page: undefined, canReuse: false, citation: 'private-metadata'
      }))
    }))
    const athena = new AthenaService({ root: makeRoot(), runtime: () => undefined, token: 'test',
      retrieve: vi.fn(), searchKnowledgeFolder: search, knowledgeFolders: async () => folders,
      navigate: vi.fn(), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const run = vi.spyOn(athena, 'run')
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), rooms: [room], cloudKnowledge: true })
      if (route === '/inbox') {
        const result = { messages, knowledgeRequests: requests }
        requests = []
        return Response.json(result)
      }
      if (route === '/ack') { messages = []; return Response.json({ ok: true }) }
      if (route.startsWith('/group-knowledge/')) { answer(route, jsonRequest(init)); return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(makeRoot(), identity, transport, { athena })
    await service.request({ action: 'refresh' })
    const profile = { character: 'athena', name: 'Athena', persona: '', knowledgeFolderId: folderId }
    await service.request({ action: 'save-athena-profile', accountId, profile })
    requests = [request]
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => expect(answer).toHaveBeenCalledWith('/group-knowledge/' + request.id, { available: false, items: [] }))
    expect(search).not.toHaveBeenCalled()

    await service.request({ action: 'save-athena-profile', accountId, profile: { ...profile, shareGroupKnowledge: true } })
    const wrongDevice = { ...request, id: randomUUID() }
    const directOwner = { ...request, id: randomUUID(), requesterId: accountId }
    folders = []
    requests = [wrongDevice, directOwner]
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => {
      expect(answer).toHaveBeenCalledWith('/group-knowledge/' + wrongDevice.id, { available: false, items: [] })
      expect(answer).toHaveBeenCalledWith('/group-knowledge/' + directOwner.id, { available: false, items: [] })
    })
    expect(search).not.toHaveBeenCalled()
    folders = [{ id: folderId, name: '验收资料' }]
    const allowed = { ...request, id: randomUUID() }
    const outsider = { ...request, id: randomUUID(), requesterId: 'contact-c' }
    requests = [allowed, outsider]
    const message = { id: randomUUID(), roomId: room.id, senderId: 'contact-b', senderName: '同事乙',
      text: '@群主的Athena ' + query, mentions: [assistant.id], groupKnowledgeAssignments: [assistant.id],
      attachments: [], createdAt: Date.now() }
    messages = [message]
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => {
      expect(answer).toHaveBeenCalledWith('/group-knowledge/' + allowed.id, { available: true,
        items: Array.from({ length: 5 }, () => ({ title: '验'.repeat(180), text: '片'.repeat(480) })) })
      expect(answer).toHaveBeenCalledWith('/group-knowledge/' + outsider.id, { available: false, items: [] })
    })
    expect(search).toHaveBeenCalledExactlyOnceWith(folderId, query, 0, accountId, expect.any(AbortSignal))
    expect(run).not.toHaveBeenCalled()
    const thread = await service.request({ action: 'thread', conversationId: 'group:' + room.id }) as MessagingThread
    expect(thread.messages.find(item => item.id === message.id)?.mentions).toEqual([assistant.id])

    const lookup = search.getMockImplementation()!
    let completeLookup!: () => void
    search.mockImplementationOnce(async () => {
      await new Promise<void>(resolve => { completeLookup = resolve })
      return lookup()
    })
    const pending = { ...request, id: randomUUID() }
    requests = [pending]
    await service.request({ action: 'refresh' })
    await vi.waitFor(() => expect(completeLookup).toBeTypeOf('function'))
    await service.request({ action: 'save-athena-profile', accountId, profile: { ...profile, shareGroupKnowledge: false } })
    completeLookup()
    await vi.waitFor(() => expect(answer).toHaveBeenCalledWith('/group-knowledge/' + pending.id, { available: false, items: [] }))
  })

  it('reads group assistant typing for the visible room and clears it when the remote turn ends', async () => {
    const identity = account()
    const assistant = { id: 'assistant-22222222-2222-4222-8222-222222222222', name: '同事乙的Apollo',
      profileId: MESSAGING_ATHENA, character: 'apollo', ownerId: 'contact-b' }
    const room = { id: '12345678-1234-4321-8321-123456789012', name: '智能体群聊', memberIds: [identity.accountId, 'contact-b'],
      assistants: [assistant] }
    const conversationId = 'group:' + room.id
    let typing = [assistant.id]
    const watchedRooms: Array<string | null> = []
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms: [room] })
      if (route === '/inbox') {
        const watched = new Headers(init.headers).get('x-ework-im-visible-room')
        watchedRooms.push(watched)
        return Response.json({ messages: [], ...(watched === room.id && { assistantTyping: typing }) })
      }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(makeRoot(), identity, transport)
    await service.request({ action: 'refresh' })
    expect(watchedRooms.at(-1)).toBeNull()
    await service.request({ action: 'set-visible-thread', conversationId })
    await service.request({ action: 'refresh' })
    expect(watchedRooms.at(-1)).toBe(room.id)
    await expect(service.request({ action: 'thread', conversationId })).resolves.toMatchObject({ groupAssistantTyping: [assistant.id] })
    typing = []
    await service.request({ action: 'refresh' })
    await expect(service.request({ action: 'thread', conversationId })).resolves.not.toHaveProperty('groupAssistantTyping')
  })

  it.each([true, false])('receives without reloading the directory on each poll (foreground: %s)', async foreground => {
    vi.useFakeTimers()
    const identity = account()
    const received = vi.fn()
    let messages: MessagingWireMessage[] = []
    const transport = vi.fn<MessagingTransport>(async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages })
      if (route === '/ack') { messages = []; return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(makeRoot(), identity, transport, { foreground: () => foreground, received })
    await service.request({ action: 'refresh' })
    const deliver = (id: string) => {
      messages.push({ id, senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
        text: id, createdAt: Date.now(), mentions: [], attachments: [] })
    }
    const directoryReads = () => transport.mock.calls.filter(([route]) => route === '/directory').length

    deliver('timed-message')
    await vi.advanceTimersByTimeAsync(foreground ? 1500 : 5000)
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ unread: 1 })
    expect(directoryReads()).toBe(1)

    deliver('focus-message')
    service.checkNow()
    await vi.advanceTimersByTimeAsync(0)
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ unread: 2 })
    expect(received.mock.calls.map(([notice]) => notice.message.id)).toEqual(['timed-message', 'focus-message'])
    expect(directoryReads()).toBe(1)

    await vi.advanceTimersByTimeAsync(30_000)
    expect(directoryReads()).toBe(2)
    await service.request({ action: 'refresh' })
    expect(directoryReads()).toBe(3)
  })

  it('publishes the durable unread total through receipt, read, history removal, recall and sign-out', async () => {
    const identity = account()
    const unreadChanged = vi.fn()
    const second = { id: 'new-direct-c', senderId: 'contact-c', senderName: '同事丙', recipientId: 'account-a',
      text: '消息丙', createdAt: 2, mentions: [], attachments: [] }
    let messages: MessagingWireMessage[] = [
      { ...second, id: 'new-direct-b', senderId: 'contact-b', senderName: '同事乙', createdAt: 1 }, second
    ]
    let recalls: string[] = []
    const transport: MessagingTransport = async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages, recalls })
      if (route === '/ack') { messages = []; recalls = []; return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    }
    const root = makeRoot()
    const service = setup(root, identity, transport, { unreadChanged })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'mark-read', conversationId: 'direct:contact-b' })
    await service.request({ action: 'remove-conversation', accountId: 'account-a', conversationId: 'direct:contact-c' })
    messages = [{ ...second, id: 'reopened-message', createdAt: Date.now() + 1 }]
    await service.request({ action: 'refresh' })
    recalls = ['reopened-message']
    await service.request({ action: 'refresh' })
    messages = [{ ...second, id: 'persisted-message', createdAt: Date.now() + 1 }]
    await service.request({ action: 'refresh' })
    expect(unreadChanged.mock.calls.flat()).toEqual([0, 2, 1, 0, 1, 0, 1])

    service.stop()
    expect(unreadChanged).toHaveBeenLastCalledWith(0)
    const persistedUnread = vi.fn()
    const reopened = setup(root, identity, transport, { unreadChanged: persistedUnread })
    await reopened.request({ action: 'snapshot' })
    expect(persistedUnread.mock.calls.flat()).toEqual([0, 1])
    identity.authenticated = false
    identity.switchTo('')
    expect(persistedUnread.mock.calls.flat()).toEqual([0, 1, 0])
  })

  it('only suppresses a native alert for the same visible thread while the main window is focused', async () => {
    const identity = account()
    const received = vi.fn()
    let focused = true
    const base = { senderId: 'contact-b', senderName: '同事乙', recipientId: 'account-a',
      text: '新的消息', createdAt: 1, mentions: [], attachments: [] }
    let messages: MessagingWireMessage[] = []
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages })
      if (route === '/ack') { messages = []; return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    }, { foreground: () => focused, received })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    await service.request({ action: 'set-visible-thread', conversationId: 'direct:contact-b' })
    messages = [
      { ...base, id: 'while-reading' },
      { ...base, id: 'other-thread', senderId: 'contact-c', senderName: '同事丙' },
      { ...base, id: 'own-message', senderId: 'account-a', recipientId: 'contact-c' }
    ]
    await expect(service.request({ action: 'refresh' })).resolves.toMatchObject({ unread: 2 })
    expect(received.mock.calls.map(([notice]) => notice.message.id)).toEqual(['other-thread'])
    focused = false
    messages = [{ ...base, id: 'after-blur' }]
    await service.request({ action: 'refresh' })
    focused = true
    await service.request({ action: 'set-visible-thread', conversationId: null })
    messages = [{ ...base, id: 'after-leaving' }]
    await service.request({ action: 'refresh' })
    expect(received.mock.calls.map(([notice]) => notice.message.id)).toEqual(['other-thread', 'after-blur', 'after-leaving'])
  })

  it('loads a newly joined group on its first delivery before the routine directory refresh', async () => {
    vi.useFakeTimers()
    const identity = account()
    const received = vi.fn()
    const room = { id: 'new-team', name: '新项目群', memberIds: [identity.accountId, 'contact-b'], ownerId: 'contact-b' }
    let rooms: MessagingRoom[] = []
    let messages: MessagingWireMessage[] = []
    const transport = vi.fn<MessagingTransport>(async route => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms })
      if (route === '/inbox') return Response.json({ messages })
      if (route === '/ack') { messages = []; return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(makeRoot(), identity, transport, { received })
    await service.request({ action: 'refresh' })
    rooms = [room]
    messages = [{ id: 'first-in-group', roomId: room.id, senderId: 'contact-b', senderName: '同事乙',
      text: '第一条群消息', createdAt: Date.now(), mentions: [], attachments: [] }]

    await vi.advanceTimersByTimeAsync(1500)

    expect(await service.request({ action: 'snapshot' })).toMatchObject({
      conversations: [{ id: 'group:new-team', title: room.name, unread: 1 }],
    })
    expect(received).toHaveBeenCalledWith(expect.objectContaining({ title: room.name }))
    expect(transport.mock.calls.map(([route]) => route)).toEqual(['/directory', '/inbox', '/inbox', '/directory', '/ack'])
  })

  it('deletes selected messages locally and keeps a removed group hidden until a new delivery', async () => {
    const root = makeRoot()
    const identity = account()
    const room = { id: 'review', name: '设计走查', ownerId: 'contact-b', memberIds: [identity.accountId, 'contact-b'] }
    const now = Date.now()
    const messages: MessagingWireMessage[] = Array.from({ length: 103 }, (_, index) => ({
      id: `review-${index}`, roomId: room.id, senderId: 'contact-b', senderName: '同事乙', text: `消息 ${index}`,
      createdAt: now + index, mentions: [], attachments: []
    }))
    const direct = { ...messages[0]!, id: 'direct-message', roomId: undefined, recipientId: identity.accountId }
    let inbox = [...messages, direct]
    let roomName = room.name
    const transport: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms: [{ ...room, name: roomName }] })
      if (route === '/inbox') return Response.json({ messages: inbox.slice(0, 100) })
      if (route === '/ack') {
        const acknowledged = new Set(jsonRequest(init).ids)
        inbox = inbox.filter(message => !acknowledged.has(message.id))
        return Response.json({ ok: true })
      }
      throw Error('Unexpected route ' + route)
    }
    const conversationId = 'group:review'
    const service = setup(root, identity, transport)
    await service.request({ action: 'refresh' })
    await service.request({ action: 'save-draft', conversationId, text: '保留草稿', replyTo: 'review-0' })
    const peerDevice = setup(makeRoot(), identity, transport)
    inbox = [...messages, direct]
    await peerDevice.request({ action: 'refresh' })
    await expect(service.request({ action: 'remove-conversation', accountId: 'different-account', conversationId }))
      .rejects.toThrow('登录账号已切换')
    const remaining = await service.request({ action: 'remove-messages', accountId: identity.accountId, conversationId,
      messageIds: ['review-0', 'review-102', 'review-102', direct.id] }) as MessagingSnapshot
    expect(remaining.unread).toBe(102)
    expect(remaining.conversations.find(item => item.id === conversationId)?.lastMessage?.id).toBe('review-101')
    const selected = await service.request({ action: 'thread', conversationId, reconcileIds: ['review-0', 'review-102', direct.id] }) as MessagingThread
    expect(selected.removedIds).toEqual(['review-0', 'review-102'])
    expect(selected.draft.text).toBe('保留草稿')
    expect(selected.draft.replyTo).toBeUndefined()
    await expect(service.request({ action: 'thread', conversationId: 'direct:contact-b' })).resolves.toMatchObject({ messages: [{ id: direct.id }] })

    await service.request({ action: 'remove-conversation', accountId: identity.accountId, conversationId })
    service.stop()
    roomName = '设计走查 · 更新群名'
    inbox = [...messages, direct]
    const restarted = setup(root, identity, transport)
    const afterReplay = await restarted.request({ action: 'refresh' }) as MessagingSnapshot
    expect(afterReplay.directory?.rooms[0]?.name).toBe(roomName)
    expect(afterReplay.conversations.map(item => item.id)).toEqual(['direct:contact-b'])
    await expect(restarted.request({ action: 'thread', conversationId })).rejects.toThrow('有效会话')
    const peerSnapshot = await peerDevice.request({ action: 'snapshot' }) as MessagingSnapshot
    expect(peerSnapshot.conversations.find(item => item.id === conversationId)?.lastMessage?.id).toBe('review-102')

    inbox = [messages[0]!, { ...messages[0]!, id: 'review-new', createdAt: Math.max(now + 200, Date.now() + 1) }]
    const reopened = await restarted.request({ action: 'refresh' }) as MessagingSnapshot
    expect(reopened.conversations[0]).toMatchObject({ id: conversationId, title: roomName, ownerId: room.ownerId, unread: 1 })
    await expect(restarted.request({ action: 'thread', conversationId })).resolves.toMatchObject({
      draft: { text: '', attachments: [] }, messages: [{ id: 'review-new' }]
    })
  })

  it('notifies once for newly stored messages in a conversation, even when acknowledgement is retried', async () => {
    const identity = account()
    const first: MessagingWireMessage = { id: 'first', senderId: 'contact-b', senderName: '同事乙',
      recipientId: identity.accountId, createdAt: Date.now(), text: '第一条消息', mentions: [], attachments: [] }
    const latest = { ...first, id: 'latest', text: '最新消息', createdAt: first.createdAt + 1 }
    const self = { ...first, id: 'self-echo', senderId: identity.accountId, recipientId: first.senderId }
    const received = vi.fn()
    let ackFails = true
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [first, latest, self], recalls: [] })
      if (route === '/ack') return Response.json({ ok: !ackFails }, { status: ackFails ? 503 : 200 })
      throw Error('Unexpected route ' + route)
    }, { received })
    const result = await service.request({ action: 'refresh' }) as MessagingSnapshot
    expect(result.unread).toBe(2)
    expect(received).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      accountId: identity.accountId, title: '同事乙', count: 2, message: expect.objectContaining({ id: latest.id })
    }))
    ackFails = false
    await service.request({ action: 'refresh' })
    expect(received).toHaveBeenCalledTimes(1)
  })

  it('applies and acknowledges remote recalls, including recalls received before the original', async () => {
    const identity = account()
    const now = Date.now()
    const first = { id: 'first', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      createdAt: now, text: '已收到的消息', mentions: [], attachments: [] }
    const late = { ...first, id: 'late', text: '迟到的消息' }
    let inbox: { messages: MessagingWireMessage[]; recalls: string[] } = { messages: [first], recalls: [] }
    const acknowledgements: unknown[] = []
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json(inbox)
      if (route === '/ack') { acknowledgements.push(jsonRequest(init)); return Response.json({ ok: true }) }
      throw Error('Unexpected route ' + route)
    })
    const conversationId = 'direct:contact-b'
    await service.request({ action: 'refresh' })
    await expect(service.request({ action: 'recall-message', messageId: first.id })).rejects.toThrow('无法撤回')
    await service.request({ action: 'save-draft', conversationId, text: '保留的草稿', replyTo: first.id })
    inbox = { messages: [late], recalls: [first.id, late.id] }
    await service.request({ action: 'refresh' })
    const thread = await service.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages).toHaveLength(1)
    expect(thread.messages[0]).toMatchObject({ id: first.id, text: '', recalled: true, attachments: [] })
    expect(thread.draft).toMatchObject({ text: '保留的草稿' })
    expect(thread.draft.replyTo).toBeUndefined()
    expect(acknowledgements).toEqual([{ ids: [first.id] }, { ids: [late.id], recalls: [first.id, late.id] }])
    await service.request({ action: 'remove-message', messageId: first.id })
    await expect(service.request({ action: 'thread', conversationId })).resolves.toMatchObject({ messages: [] })
  })

  it('keeps outgoing content when recall fails and clears it after successful confirmation', async () => {
    const identity = account()
    const root = makeRoot()
    let online = false
    const attempts: string[] = []
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/messages') return Response.json({ message: { ...jsonRequest(init), senderId: identity.accountId,
        senderName: '我', createdAt: Date.now(), recallUntil: Date.now() + 60000 } })
      if (route === '/messages/recall') {
        attempts.push(jsonRequest(init).id)
        return online ? Response.json({ ok: true }) : Response.json({}, { status: 503 })
      }
      throw Error('Unexpected route ' + route)
    })
    await service.request({ action: 'refresh' })
    const conversationId = 'direct:contact-b'
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    const sent = await service.request({ action: 'send', conversationId, text: '发送后可撤回' }) as MessagingMessage
    await service.request({ action: 'refresh' })
    const recall = { action: 'recall-message', messageId: sent.id }
    await expect(service.request(recall)).rejects.toThrow()
    await expect(service.request({ action: 'thread', conversationId })).resolves.toMatchObject({
      messages: [{ text: '发送后可撤回', status: 'sent' }]
    })
    online = true
    await service.request(recall)
    expect(attempts).toEqual([sent.id, sent.id])
    await expect(service.request({ action: 'thread', conversationId })).resolves.toMatchObject({
      messages: [{ text: '', recalled: true }]
    })
  })

  it('adds a current organization contact by public ID and persists it once for the current account', async () => {
    const root = makeRoot()
    const identity = account()
    let memberPresent = true
    const requests: string[] = []
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') {
        const value = directory(identity.accountId)
        return Response.json({ ...value, contacts: memberPresent ? value.contacts : [] })
      }
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/contacts/lookup' || route === '/contacts/add') {
        requests.push(jsonRequest(init).publicId)
        if (!memberPresent) return Response.json({ error: { code: 'MESSAGING_CONTACT_UNAVAILABLE' } }, { status: 404 })
        if (route === '/contacts/add' && jsonRequest(init).contactId !== 'contact-b')
          return Response.json({ error: { code: 'MESSAGING_CONTACT_UNAVAILABLE' } }, { status: 404 })
        return Response.json({ contact: { id: 'contact-b', name: '同事乙' }, organizationId: 'org', external: false, added: false })
      }
      throw Error('Unexpected route ' + route)
    })
    const publicId = '0123456789'
    await service.request({ action: 'refresh' })
    await expect(service.request({ action: 'lookup-contact', publicId })).resolves.toEqual({ contact: { id: 'contact-b', name: '同事乙' }, external: false, added: false })
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ addedContactIds: [] })
    await expect(service.request({ action: 'add-contact', publicId: '123', contactId: 'contact-b' })).rejects.toThrow('10 位')
    expect(requests).toEqual([publicId])
    await expect(service.request({ action: 'add-contact', publicId, contactId: 'contact-c' })).rejects.toThrow('找不到')
    const addContact = () => service.request({ action: 'add-contact', publicId, contactId: 'contact-b' })
    await expect(Promise.all([addContact(), addContact()])).resolves.toMatchObject([{ added: true }, { added: true }])
    const persisted = new MessagingStore(root, identity.accountId)
    try { expect(persisted.addedContactIds(persisted.directory())).toEqual(['contact-b']) } finally { persisted.close() }
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ addedContactIds: ['contact-b'] })
    memberPresent = false
    await service.request({ action: 'refresh' })
    await expect(addContact()).rejects.toThrow('找不到')
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ addedContactIds: [] })
    memberPresent = true
    identity.switchTo('account-d')
    expect(await service.request({ action: 'refresh' })).toMatchObject({ accountId: 'account-d', addedContactIds: [] })
  })

  it('uses an added external contact for private communication and group creation', async () => {
    const identity = account()
    const contact = { id: 'external', name: '周宁' }
    const ids = { publicId: '0123456789', contactId: contact.id }
    let added = false
    let allowed = true
    let deliveries = 0
    const passive = { id: 'passive-external', name: '对方添加的联系人', added: false }
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json({
        ...directory(identity.accountId), externalContacts: allowed && added ? [passive, { ...contact, added: true }] : [passive]
      })
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/contacts/lookup' || route === '/contacts/add') {
        expect(jsonRequest(init)).toEqual(route === '/contacts/add' ? ids : { publicId: ids.publicId })
        if (route === '/contacts/add') added = true
        return Response.json({ contact, organizationId: 'org', external: true, added })
      }
      if (route === '/rooms') {
        const { id, name, memberIds } = jsonRequest(init)
        expect(memberIds).toEqual([contact.id])
        return Response.json({ room: { id, name, ownerId: identity.accountId,
          memberIds: [identity.accountId, contact.id], externalMembers: [contact] } })
      }
      if (route === '/messages') {
        deliveries++
        expect(jsonRequest(init)).toMatchObject({ recipientId: contact.id, text: '跨组织沟通' })
        return Response.json({ message: { ...jsonRequest(init), senderId: identity.accountId, senderName: '我', createdAt: Date.now() } })
      }
      throw Error('Unexpected route ' + route)
    })
    const open = () => service.request({ action: 'create-direct', userId: contact.id })
    await service.request({ action: 'refresh' })
    await expect(service.request({ action: 'lookup-contact', publicId: ids.publicId })).resolves.toEqual({ contact, external: true, added: false })
    await expect(open()).rejects.toThrow()
    await expect(service.request({ action: 'create-group', title: '群聊', userIds: [passive.id] })).rejects.toThrow('选择联系人')
    await expect(service.request({ action: 'add-contact', ...ids })).resolves.toEqual({ contact, external: true, added: true })
    await expect(service.request({ action: 'directory', query: '周' })).resolves.toMatchObject({
      contacts: [], externalContacts: [{ ...contact, added: true }]
    })
    await expect(open()).resolves.toMatchObject({ id: 'direct:external', title: contact.name })
    await expect(service.request({ action: 'create-group', title: '群聊', userIds: [contact.id] }))
      .resolves.toMatchObject({ kind: 'group', title: '群聊', memberIds: [identity.accountId, contact.id] })
    await service.request({ action: 'send', conversationId: 'direct:external', text: '跨组织沟通' })
    await service.request({ action: 'refresh' })
    expect(deliveries).toBe(1)
    allowed = false
    await service.request({ action: 'refresh' })
    await expect(open()).rejects.toThrow()
  })

  it('persists received files and message before ACK and avoids downloading them again if ACK failed', async () => {
    const root = makeRoot()
    const file = packageAttachment('图.png', png)
    const identity = account()
    const payload = {
      id: 'mail-a', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      text: '附件', mentions: [], attachments: [file.attachment], createdAt: 123
    }
    let ackCount = 0
    let downloadCount = 0
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: ackCount < 2 ? [payload] : [] })
      if (route === '/ack') {
        const persisted = new MessagingStore(root, identity.accountId)
        try {
          expect(jsonRequest(init)).toEqual({ ids: [payload.id] })
          expect(persisted.message(payload.id)?.status).toBe('sent')
          expect(persisted.attachment(file.attachment.id)?.bytes).toEqual(png)
        } finally {
          persisted.close()
        }
        if (++ackCount === 1) throw Error('ACK connection interruption')
        return Response.json({ ok: true })
      }
      if (route === '/attachments/' + file.attachment.id) {
        downloadCount++
        return new Response(png)
      }
      throw Error('Unexpected route ' + route)
    })

    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'offline', unread: 1 })
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'online', unread: 1 })
    expect(ackCount).toBe(2)
    expect(downloadCount).toBe(1)
    expect(await service.request({ action: 'mark-read', conversationId: 'direct:contact-b' })).toMatchObject({ unread: 0 })
    expect(await service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).toEqual({
      attachment: file.attachment, bytes: png
    })
    await service.request({ action: 'remove-message', messageId: payload.id })
    const thread = await service.request({ action: 'thread', conversationId: 'direct:contact-b' }) as MessagingThread
    expect(thread.messages).toEqual([])
    await expect(service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).rejects.toThrow()
  })

  it('stages a knowledge file in its conversation and uploads it only when sent', async () => {
    const identity = account()
    const root = makeRoot()
    const fileId = 'a'.repeat(32)
    const source = join(root, 'storage-name.bin')
    const bytes = Buffer.from([0x50, 0x4b, 3, 4, 0])
    writeFileSync(source, bytes)
    const readKnowledgeAttachment = vi.fn((id: string) => {
      if (id !== fileId) throw Error('知识库文件不可用。')
      return readAttachment(source, '项目计划.pptx')
    })
    const uploaded = vi.fn()
    const service = setup(root, identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/messages') return Response.json({ message: {
        ...jsonRequest(init), senderId: identity.accountId, senderName: '本人', createdAt: 123
      } })
      if (route.startsWith('/attachments/')) {
        const url = new URL('https://example.test' + route)
        const body = init.body as Uint8Array
        const attachment = { id: url.pathname.split('/').at(-1), name: url.searchParams.get('name'),
          mime: new Headers(init.headers).get('content-type'), size: body.byteLength }
        uploaded(Buffer.from(body), attachment.name)
        return Response.json({ attachment })
      }
      throw Error('Unexpected route ' + route)
    }, { readKnowledgeAttachment })
    await service.request({ action: 'refresh' })
    for (const userId of ['contact-b', 'contact-c']) await service.request({ action: 'create-direct', userId })
    const conversationId = 'direct:contact-b'
    await service.request({ action: 'save-draft', conversationId, text: '请查收' })
    await expect(service.request({ action: 'attach-knowledge-file', conversationId, fileId: source })).rejects.toThrow('知识库文件')
    const draft = await service.request({ action: 'attach-knowledge-file', conversationId, fileId }) as MessagingDraft
    expect(readKnowledgeAttachment).toHaveBeenCalledTimes(1)
    expect(draft).toMatchObject({ conversationId, text: '请查收', attachments: [
      { name: '项目计划.pptx', size: 5, mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }
    ] })
    expect(await service.request({ action: 'thread', conversationId: 'direct:contact-c' })).toMatchObject({
      draft: { attachments: [] }
    })
    expect(uploaded).not.toHaveBeenCalled()
    await service.request({ action: 'send', conversationId, text: draft.text })
    await service.request({ action: 'refresh' })
    expect(uploaded).toHaveBeenCalledExactlyOnceWith(bytes, '项目计划.pptx')
    expect(await service.request({ action: 'thread', conversationId })).toMatchObject({
      messages: [{ status: 'sent', attachments: [{ name: '项目计划.pptx' }] }], draft: { attachments: [] }
    })
  })

  it('durably restores the outbox, reuses the send ID and skips confirmed uploads after a lost response', async () => {
    const identity = account()
    const root = makeRoot()
    const submitted: unknown[] = []
    const uploads = vi.fn()
    const fetch: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/messages') {
        const body = jsonRequest(init)
        submitted.push(body)
        if (submitted.length === 1) throw Error('Response lost after server commit')
        return Response.json({ message: { ...body, senderId: identity.accountId, senderName: '本人', createdAt: 123 } })
      }
      if (route.startsWith('/attachments/')) {
        const url = new URL('https://example.test' + route)
        const attachment = {
          id: url.pathname.split('/').at(-1), name: url.searchParams.get('name'),
          mime: new Headers(init.headers).get('content-type'), size: (init.body as Uint8Array).byteLength
        }
        uploads()
        return Response.json({ attachment })
      }
      throw Error('Unexpected route ' + route)
    }
    const service = setup(root, identity, fetch)
    await service.request({ action: 'refresh' })
    const conversationId = 'direct:contact-b'
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    await service.request({ action: 'save-draft', conversationId, text: '你好' })
    await service.request({ action: 'attach-data', conversationId, files: [{ name: '图.png', bytes: png }] })
    const queued = await service.request({ action: 'send', conversationId, text: '你好' }) as MessagingMessage
    expect(queued.status).toBe('queued')
    await service.request({ action: 'refresh' })
    service.stop()

    const restarted = setup(root, identity, fetch)
    const thread = await restarted.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages).toMatchObject([{ id: queued.id, status: 'queued' }])
    expect(thread.draft).toMatchObject({ text: '', attachments: [] })
    await restarted.request({ action: 'retry', messageId: queued.id })
    await restarted.request({ action: 'refresh' })
    const sent = await restarted.request({ action: 'thread', conversationId }) as MessagingThread
    expect(sent.messages).toMatchObject([{ id: queued.id, status: 'sent', createdAt: 123 }])
    expect(uploads).toHaveBeenCalledTimes(1)
    expect(submitted).toHaveLength(2)
    expect(submitted[1]).toEqual(submitted[0])
  })

  it('attaches screenshot results to the original draft and never crosses an account boundary', async () => {
    const identity = account()
    const root = makeRoot()
    let complete!: (file: StoredAttachment) => void
    const service = setup(root, identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      throw Error('Unexpected route ' + route)
    }, { capture: () => new Promise<StoredAttachment>(resolve => { complete = resolve }) })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    await service.request({ action: 'create-direct', userId: 'contact-c' })
    const first = 'direct:contact-b'
    const second = 'direct:contact-c'
    const capturing = service.request({ action: 'capture-screenshot', conversationId: first })
    await service.request({ action: 'save-draft', conversationId: second, text: '另一封草稿' })
    const file = packageAttachment('截图.png', png)
    complete(file)
    expect(await capturing).toMatchObject({ conversationId: first, attachments: [file.attachment] })
    expect((await service.request({ action: 'thread', conversationId: second }) as MessagingThread).draft)
      .toMatchObject({ conversationId: second, text: '另一封草稿', attachments: [] })

    const pending = service.request({ action: 'capture-screenshot', conversationId: first })
    identity.switchTo('account-d')
    complete(packageAttachment('晚返回.png', png))
    await expect(pending).rejects.toThrow('账号已切换')
    const snapshot = await service.request({ action: 'snapshot' }) as MessagingSnapshot
    expect(snapshot).toMatchObject({ accountId: 'account-d', conversations: [], directory: null })
    await expect(service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).rejects.toThrow()
    identity.switchTo('account-a')
    expect((await service.request({ action: 'thread', conversationId: first }) as { draft: MessagingDraft }).draft.attachments)
      .toEqual([file.attachment])
  })

  it('preserves the draft image when a replacement cannot be written and replaces it atomically when valid', async () => {
    const identity = account()
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      throw Error('Unexpected route ' + route)
    })
    const draft = await service.request({ action: 'attach-data', files: [{ name: '截图.png', bytes: png }] }) as MessagingDraft
    const original = draft.attachments[0]!
    const action = { action: 'replace-draft-attachment', attachmentId: original.id, name: '已标注.png' }
    await expect(service.request({ ...action, bytes: new Uint8Array() })).rejects.toThrow()
    expect((await service.request({ action: 'thread' }) as MessagingThread).draft.attachments).toEqual([original])
    const edited = await service.request({ ...action, bytes: png }) as MessagingDraft
    expect(edited.attachments).toMatchObject([{ name: '已标注.png' }])
    expect(edited.attachments[0]?.id).not.toBe(original.id)
    await expect(service.request({ action: 'preview-attachment', attachmentId: original.id })).rejects.toThrow()
  })

  it('searches contacts, creates a group, replies in context and forwards independent image/video copies', async () => {
    const identity = account()
    const files = [packageAttachment('现场图.png', png), packageAttachment('录屏.webm', webm)]
    const incoming: MessagingWireMessage = {
      id: 'original', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      createdAt: 100, text: '请查看现场图和录屏。', mentions: [], attachments: files.map(file => file.attachment)
    }
    let inbox = [incoming]
    let room: MessagingRoom | undefined
    const sends: Omit<MessagingWireMessage, 'senderId' | 'senderName' | 'createdAt'>[] = []
    const uploads = new Map<string, Uint8Array>()
    const acks: string[][] = []
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      switch (route) {
        case '/directory': return Response.json({ ...directory(identity.accountId), rooms: room ? [room] : [] })
        case '/inbox': return Response.json({ messages: inbox })
        case '/ack': {
          const { ids } = jsonRequest(init) as { ids: string[] }
          acks.push(ids)
          inbox = inbox.filter(message => !ids.includes(message.id))
          return Response.json({ ok: true })
        }
        case '/rooms': {
          const input = jsonRequest(init) as MessagingRoom
          room = { ...input, memberIds: [identity.accountId, ...input.memberIds] }
          return Response.json({ room }, { status: 201 })
        }
        case '/messages': {
          const message = jsonRequest(init)
          sends.push(message)
          return Response.json({ message: { ...message, createdAt: 200 + sends.length, senderId: identity.accountId, senderName: '自己' } })
        }
        default: {
          const url = new URL('https://example.test' + route)
          const id = url.pathname.split('/').at(-1)!
          if (init.method === 'PUT') {
            const bytes = init.body as Uint8Array
            uploads.set(id, bytes)
            return Response.json({ attachment: {
              id, name: url.searchParams.get('name'), mime: new Headers(init.headers).get('content-type'), size: bytes.byteLength
            } })
          }
          const existing = files.find(file => file.attachment.id === id)
          if (!existing) throw Error('Unexpected attachment ' + id)
          return new Response(Uint8Array.from(existing.bytes))
        }
      }
    })
    const service = setup(makeRoot(), identity, transport)
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'online', unread: 1 })
    for (const file of files) {
      expect(await service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).toEqual(file)
    }
    expect(await service.request({ action: 'directory', query: '  同事丙  ' })).toMatchObject({
      contacts: [{ id: 'contact-c', name: '同事丙' }]
    })
    await expect(service.request({ action: 'create-direct', userId: 'unknown' })).rejects.toThrow('添加联系人')
    await expect(service.request({ action: 'create-group', title: '工作小组', userIds: ['unknown'] })).rejects.toThrow('选择联系人')
    const group = await service.request({ action: 'create-group', title: ' 工作小组 ', userIds: ['contact-b', 'contact-c', 'contact-b'] }) as MessagingConversation
    expect(group).toMatchObject({ kind: 'group', title: '工作小组', memberIds: [identity.accountId, 'contact-b', 'contact-c'] })
    const joinNotice = [directory(identity.accountId).self, { id: 'contact-b', name: '同事乙' }, { id: 'contact-c', name: '同事丙' }]
    await expect(service.request({ action: 'thread', conversationId: group.id })).resolves.toMatchObject({ joinNotice })
    expect(await service.request({ action: 'directory', query: '小组' })).toMatchObject({ rooms: [room], contacts: [] })
    const direct = 'direct:contact-b'
    await expect(service.request({ action: 'has-message', conversationId: direct, messageId: incoming.id })).resolves.toEqual({ exists: true })
    await expect(service.request({ action: 'has-message', conversationId: group.id, messageId: incoming.id })).resolves.toEqual({ exists: false })
    await service.request({ action: 'save-draft', conversationId: direct, text: '收到。', replyTo: incoming.id, mentions: ['contact-b'] })
    await expect(service.request({ action: 'send', conversationId: group.id, text: '跨群回复', replyTo: incoming.id })).rejects.toThrow('当前会话')
    const reply = await service.request({ action: 'send', conversationId: direct, text: '收到。' }) as MessagingMessage
    await service.request({ action: 'refresh' })
    expect(sends[0]).toMatchObject({ id: reply.id, recipientId: 'contact-b', replyTo: incoming.id, mentions: ['contact-b'] })
    expect(await service.request({ action: 'thread', conversationId: direct })).toMatchObject({ draft: { text: '', mentions: [] } })

    await service.request({ action: 'save-draft', conversationId: group.id, text: '已有的群聊草稿。' })
    const forwarded = await service.request({ action: 'forward', conversationId: group.id, messageId: incoming.id }) as MessagingMessage
    await service.request({ action: 'refresh' })
    expect(sends[1]).toMatchObject({ roomId: room?.id, text: incoming.text, mentions: [], attachments: forwarded.attachments })
    expect(sends[1]).not.toHaveProperty('replyTo')
    const groupThread = await service.request({ action: 'thread', conversationId: group.id }) as MessagingThread
    expect(groupThread.messages).toMatchObject([{ id: forwarded.id, status: 'sent' }])
    expect(groupThread.joinNotice).toEqual(joinNotice)
    expect(groupThread.draft.text).toBe('已有的群聊草稿。')
    const beforeLocalDelete = transport.mock.calls.length
    await service.request({ action: 'remove-message', messageId: incoming.id })
    await expect(service.request({ action: 'has-message', conversationId: direct, messageId: incoming.id })).resolves.toEqual({ exists: false })
    expect(transport.mock.calls).toHaveLength(beforeLocalDelete)
    inbox = [incoming]
    await service.request({ action: 'refresh' })
    expect(acks).toEqual([[incoming.id], [incoming.id]])
    const directThread = await service.request({ action: 'thread', conversationId: direct }) as MessagingThread
    expect(directThread.messages.map(message => message.id)).toEqual([reply.id])
    for (const [index, original] of files.entries()) {
      const copied = forwarded.attachments[index]!
      expect(copied).toEqual({ ...original.attachment, id: expect.any(String) })
      expect(copied.id).not.toBe(original.attachment.id)
      expect(uploads.get(copied.id)).toEqual(original.bytes)
      await expect(service.request({ action: 'preview-attachment', attachmentId: original.attachment.id })).rejects.toThrow()
      expect(await service.request({ action: 'preview-attachment', attachmentId: copied.id })).toEqual({
        attachment: copied, bytes: original.bytes
      })
    }
  })

  it('preserves the original cards inside a merged forward and retries with the same attachments and send ID', async () => {
    const identity = account()
    const root = makeRoot()
    const originalFile = packageAttachment('原始附件.png', png)
    const nested: MessagingWireMessage = {
      id: 'nested-card', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      text: '聊天记录 · 2 条消息', createdAt: 300, mentions: [], attachments: [originalFile.attachment],
      forwarded: { title: '旧会话', messages: [
        { senderName: '最早的发送者', text: '原始附件', createdAt: 100, attachmentIds: [originalFile.attachment.id] },
        { senderName: '第三位发送者', text: '第三条', createdAt: 250, attachmentIds: [] }
      ] }
    }
    const plain: MessagingWireMessage = {
      id: 'between', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      text: '中间一条', createdAt: 200, mentions: [], attachments: []
    }
    let inbox = [nested, plain]
    let recalls: string[] = []
    const uploaded: [string, Uint8Array][] = []
    const sentBodies: Array<Omit<MessagingWireMessage, 'senderId' | 'senderName' | 'createdAt'>> = []
    const transport: MessagingTransport = async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: inbox, recalls })
      if (route === '/ack') { inbox = []; recalls = []; return Response.json({ ok: true }) }
      if (route === '/messages/merged/nested') {
        const body = jsonRequest(init)
        sentBodies.push(body)
        if (sentBodies.length === 1) throw Error('Lost the receipt after the Worker committed')
        return Response.json({ message: { ...body, senderId: identity.accountId, senderName: '自己', createdAt: 400 } })
      }
      if (route.startsWith('/attachments/')) {
        const url = new URL('https://example.test' + route)
        const id = url.pathname.split('/').at(-1)!
        if (init.method !== 'PUT' && id === originalFile.attachment.id) return new Response(Uint8Array.from(png))
        const bytes = init.body as Uint8Array
        uploaded.push([id, bytes])
        return Response.json({ attachment: { id, name: url.searchParams.get('name'), mime: new Headers(init.headers).get('content-type'), size: bytes.byteLength } })
      }
      throw Error('Unexpected route ' + route)
    }
    const service = setup(root, identity, transport)
    await service.request({ action: 'refresh' })
    await service.request({ action: 'create-direct', userId: 'contact-c' })
    const conversationId = 'direct:contact-c'
    await service.request({ action: 'save-draft', conversationId, text: '现有草稿' })
    const pending = await service.request({
      action: 'forward-many', accountId: identity.accountId, sourceConversationId: 'direct:contact-b',
      conversationId, messageIds: [nested.id, plain.id]
    }) as MessagingMessage
    const copied = pending.attachments[0]!
    expect(copied.id).not.toBe(originalFile.attachment.id)
    expect(pending).toMatchObject({ status: 'queued', text: '聊天记录 · 2 条消息', forwarded: {
      title: '同事乙', messages: [
        { senderName: '同事乙', text: '中间一条', createdAt: 200, attachmentIds: [] },
        { senderName: '同事乙', text: '[聊天记录] 旧会话', createdAt: 300, attachmentIds: [copied.id] }
      ]
    }, forwardedChildren: [{ index: 1, forwarded: {
      title: '旧会话', messages: [
        { senderName: '最早的发送者', text: '原始附件', createdAt: 100, attachmentIds: [copied.id] },
        { senderName: '第三位发送者', text: '第三条', createdAt: 250, attachmentIds: [] }
      ]
    } }] })
    await service.request({ action: 'refresh' })
    service.stop()

    const restarted = setup(root, identity, transport)
    expect(await restarted.request({ action: 'thread', conversationId })).toMatchObject({
      messages: [{ id: pending.id, forwarded: pending.forwarded, status: 'queued' }], draft: { text: '现有草稿' }
    })
    await restarted.request({ action: 'retry', messageId: pending.id })
    await restarted.request({ action: 'refresh' })
    expect(sentBodies).toHaveLength(2)
    expect(sentBodies[1]).toEqual(sentBodies[0])
    expect(sentBodies[0]!.forwardedChildren).toEqual(pending.forwardedChildren)
    expect(uploaded).toEqual([[copied.id, png]])
    expect(await restarted.request({ action: 'thread', conversationId })).toMatchObject({
      messages: [{ id: pending.id, forwarded: pending.forwarded, status: 'sent' }]
    })

    const singleCopy = await restarted.request({ action: 'forward', messageId: pending.id, conversationId: 'direct:contact-b' }) as MessagingMessage
    const newId = singleCopy.attachments[0]!.id
    expect(newId).not.toBe(copied.id)
    expect(singleCopy.forwarded).toMatchObject({ title: '同事乙', messages: [{ text: '中间一条' }, { attachmentIds: [newId] }] })
    expect(singleCopy.forwardedChildren).toMatchObject([{ index: 1, forwarded: {
      title: '旧会话', messages: [{ attachmentIds: [newId] }, { text: '第三条' }]
    } }])
    await restarted.request({ action: 'refresh' })
    recalls = [nested.id]
    await restarted.request({ action: 'refresh' })
    const source = await restarted.request({ action: 'thread', conversationId: 'direct:contact-b' }) as MessagingThread
    const recalled = source.messages.find(message => message.id === nested.id)
    expect(recalled).toMatchObject({ recalled: true, attachments: [], text: '' })
    expect(recalled?.forwarded).toBeUndefined()
    expect(source.messages.find(message => message.id === singleCopy.id)?.forwarded).toEqual(singleCopy.forwarded)
  })

  it('forwards a text and an existing nested card individually in order through a retry', async () => {
    vi.useFakeTimers()
    const identity = account()
    const entry = { senderName: '同事甲', text: '旧记录', createdAt: 20, attachmentIds: [] }
    const inside = { title: '里面的会话', messages: [entry, { ...entry, text: '旧记录二' }] }
    const card = { title: '转发人的会话', messages: [entry, { ...entry, text: '[聊天记录] 里面的会话' }] }
    const children = [{ index: 1, forwarded: inside }]
    const originals: MessagingWireMessage[] = [
      { id: 'source-first', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
        text: '第一条', createdAt: 100, mentions: [], attachments: [] },
      { id: 'source-later', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
        text: '聊天记录 · 2 条消息', createdAt: 200, mentions: [], attachments: [], forwarded: card, forwardedChildren: children }
    ]
    let inbox = originals
    const requests: Array<{ id: string; text: string }> = []
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') { inbox = []; return Response.json({ ok: true }) }
      if (route !== '/messages' && route !== '/messages/merged/nested') throw Error('Unexpected route ' + route)
      const outgoing = jsonRequest(init)
      expect(route).toBe(outgoing.forwardedChildren ? '/messages/merged/nested' : '/messages')
      requests.push(outgoing)
      if (requests.length === 1) throw Error('Temporary connection failure')
      return Response.json({ message: { ...outgoing, senderId: identity.accountId, senderName: '自己', createdAt: 1000 + requests.length } })
    })
    await service.request({ action: 'refresh' })
    const target = 'direct:contact-c'
    await service.request({ action: 'create-direct', userId: 'contact-c' })
    await service.request({ action: 'save-draft', conversationId: target, text: '保留草稿' })
    const queued = await service.request({ action: 'forward-each',
      accountId: identity.accountId, sourceConversationId: 'direct:contact-b', conversationId: target,
      messageIds: ['source-later', 'source-first']
    }) as MessagingMessage[]
    expect(queued.map(message => message.text)).toEqual(['第一条', '聊天记录 · 2 条消息'])
    expect(queued[0]!.forwarded).toBeUndefined()
    expect(queued[1]).toMatchObject({ forwarded: card, forwardedChildren: children })
    await service.request({ action: 'refresh' })
    await vi.advanceTimersByTimeAsync(1000)
    await service.request({ action: 'refresh' })
    expect(requests.map(message => message.text)).toEqual(['第一条'])
    await vi.advanceTimersByTimeAsync(2000)
    await service.request({ action: 'refresh' })
    expect(requests.map(message => message.text)).toEqual(['第一条', '第一条', '聊天记录 · 2 条消息'])
    expect(requests.map(message => message.id)).toEqual([queued[0]!.id, queued[0]!.id, queued[1]!.id])
    expect(await service.request({ action: 'thread', conversationId: target })).toMatchObject({
      messages: [{ text: '第一条', status: 'sent' }, { forwarded: card, forwardedChildren: children, status: 'sent' }], draft: { text: '保留草稿' }
    })
  })

  it('rejects cross-conversation, oversized, and recalled selections before queuing a merged forward', async () => {
    const identity = account()
    const base: MessagingWireMessage = {
      id: 'a-large', senderId: 'contact-b', senderName: '同事乙', recipientId: identity.accountId,
      text: '大'.repeat(8000), createdAt: 100, mentions: [], attachments: []
    }
    const messages = [base, { ...base, id: 'b-large' }, { ...base, id: 'c-large' }, { ...base, id: 'other', senderId: 'contact-c' }]
    const storeRoot = makeRoot()
    let mail = messages
    let recalls: string[] = []
    const outbound = vi.fn()
    const service = setup(storeRoot, identity, async route => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: mail, recalls })
      if (route === '/ack') { mail = []; recalls = []; return Response.json({ ok: true }) }
      outbound(route)
      throw Error('Unexpected route ' + route)
    })
    await service.request({ action: 'refresh' })
    const request = { action: 'forward-many', accountId: identity.accountId,
      sourceConversationId: 'direct:contact-b', conversationId: 'direct:contact-c' }
    await expect(service.request({ ...request, accountId: 'previous-account', messageIds: ['a-large', 'b-large'] })).rejects.toThrow('账号已切换')
    await expect(service.request({ ...request, messageIds: ['a-large', 'other'] })).rejects.toThrow('源会话')
    await expect(service.request({ ...request, messageIds: ['a-large', 'b-large', 'c-large'] })).rejects.toThrow('64 KiB')
    recalls = ['b-large']
    await service.request({ action: 'refresh' })
    await expect(service.request({ ...request, messageIds: ['a-large', 'b-large'] })).rejects.toThrow('已发送且未撤回')
    expect(outbound).not.toHaveBeenCalled()
  })

  it('rejects mismatched merged attachment IDs in inbox and never downgrades a merged send to the ordinary route', async () => {
    const file = packageAttachment('文件.png', png)
    const wire: MessagingWireMessage = {
      id: 'forwarded-message', senderId: 'contact-b', senderName: '同事乙', recipientId: 'account-a',
      text: '聊天记录 · 2 条消息', createdAt: 200, mentions: [], attachments: [file.attachment],
      forwarded: { title: '测试', messages: [
        { senderName: '同事乙', text: '第一条', createdAt: 100, attachmentIds: [file.attachment.id] },
        { senderName: '同事乙', text: '第二条', createdAt: 101, attachmentIds: [] }
      ] }
    }
    const broken = { ...wire, forwarded: { ...wire.forwarded!, messages: [
      { ...wire.forwarded!.messages[0], attachmentIds: ['different-file'] }, wire.forwarded!.messages[1]
    ] } }
    const fetch = vi.fn<MessagingTransport>(async route => {
      if (route === '/inbox') return Response.json({ messages: [broken] })
      return Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })
    })
    const cloud = new MessagingCloud(fetch)
    const signal = new AbortController().signal
    await expect(cloud.inbox(signal)).rejects.toThrow('收件箱返回了无效数据')
    await expect(cloud.send(wire, signal)).rejects.toThrow('尚不支持合并转发')
    const { forwarded: _forwarded, ...plainReceipt } = wire
    fetch.mockResolvedValueOnce(Response.json({ message: plainReceipt }))
    await expect(cloud.send(wire, signal)).rejects.toThrow('消息发送返回了无效数据')
    expect(fetch.mock.calls.map(([route]) => route)).toEqual(['/inbox', '/messages/merged', '/messages/merged'])
  })

  it('applies group management immediately and keeps a departed room and its queued history read-only', async () => {
    const identity = account()
    const initial: MessagingRoom = { id: 'team-room', name: '项目群', ownerId: identity.accountId, memberIds: [identity.accountId, 'contact-b'] }
    let room: MessagingRoom | null = initial
    const conversationId = 'group:team-room'
    let holdDirectory = false
    let releaseDirectory: (() => void) | undefined
    let inbox: MessagingWireMessage[] = [{
      id: 'room-received', roomId: initial.id, senderId: 'contact-b', senderName: '同事乙', text: '已接收的群聊消息',
      createdAt: 1, mentions: [], attachments: []
    }]
    const possibleSend = vi.fn()
    const mutations: MessagingGroupChange[] = []
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') {
        const response = Response.json({ ...directory(identity.accountId), rooms: room ? [room] : [],
          externalContacts: [{ id: 'external', name: '外部联系人', added: true }] })
        if (holdDirectory) {
          holdDirectory = false
          await new Promise<void>(resolve => { releaseDirectory = resolve })
        }
        return response
      }
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') {
        inbox = []
        return Response.json({ ok: true })
      }
      if (route === '/messages') {
        possibleSend()
        throw Error('Left room should not contact the message endpoint')
      }
      if (route !== '/rooms/manage' || !room) throw Error('Unexpected route ' + route)
      const { id, ...change } = jsonRequest(init) as { id: string } & MessagingGroupChange
      expect(id).toBe(initial.id)
      mutations.push(change)
      if (change.operation === 'rename') room = { ...room, name: change.name }
      if (change.operation === 'invite') room = { ...room, memberIds: [...room.memberIds, ...change.memberIds] }
      if (change.operation === 'remove') room = { ...room, memberIds: room.memberIds.filter(id => id !== change.memberId) }
      if (change.operation === 'leave') room = null
      return Response.json({ room })
    })
    const manage = (change: MessagingGroupChange) => service.request({ action: 'manage-group', conversationId, change })
    await service.request({ action: 'refresh' })
    expect(await manage({ operation: 'rename', name: '  已改名称  ' })).toMatchObject({ name: '已改名称' })
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ conversations: [{ title: '已改名称', ownerId: identity.accountId }] })
    await expect(manage({ operation: 'invite', memberIds: ['unlisted'] })).rejects.toThrow('群聊成员已不可用')
    expect(await manage({ operation: 'invite', memberIds: ['contact-c', 'external', 'contact-c'] }))
      .toMatchObject({ memberIds: [identity.accountId, 'contact-b', 'contact-c', 'external'] })
    await expect(manage({ operation: 'remove', memberId: identity.accountId })).rejects.toThrow('退出群聊')
    expect(await manage({ operation: 'remove', memberId: 'contact-b' })).toMatchObject({ memberIds: [identity.accountId, 'contact-c', 'external'] })
    await service.request({ action: 'refresh' })

    holdDirectory = true
    const queued = await service.request({ action: 'send', conversationId, text: '等待期间的发送' }) as MessagingMessage
    expect(queued.status).toBe('queued')
    expect(releaseDirectory).toBeDefined()
    await service.request({ action: 'save-draft', conversationId, text: '保留这一份草稿' })
    expect(await manage({ operation: 'leave' })).toBeNull()
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ directory: { rooms: [] }, conversations: [{ id: conversationId, readOnly: true }] })
    expect(await manage({ operation: 'leave' })).toBeNull()
    releaseDirectory?.()
    expect(await service.request({ action: 'refresh' })).toMatchObject({ directory: { rooms: [] }, conversations: [{ id: conversationId, readOnly: true }] })
    const thread = await service.request({ action: 'thread', conversationId }) as MessagingThread
    expect(thread.messages).toMatchObject([{ id: 'room-received', status: 'sent' }, { id: queued.id, status: 'failed' }])
    expect(thread.draft.text).toBe('保留这一份草稿')
    await expect(service.request({ action: 'send', conversationId, text: '无法发送的新消息' })).rejects.toThrow('只能查看本机历史')
    await expect(service.request({ action: 'retry', messageId: queued.id })).rejects.toThrow('只能查看本机历史')
    await expect(service.request({ action: 'forward', conversationId, messageId: 'room-received' })).rejects.toThrow('只能查看本机历史')
    expect(possibleSend).not.toHaveBeenCalled()
    expect(mutations).toEqual([
      { operation: 'rename', name: '已改名称' }, { operation: 'invite', memberIds: ['contact-c', 'external'] },
      { operation: 'remove', memberId: 'contact-b' }, { operation: 'leave' }
    ])
  })

  it('restores the viewer in cached group rosters without duplicating a later invitation', () => {
    const store = new MessagingStore(makeRoot(), 'self')
    const self = { id: 'self', name: '李明' }
    const room = { id: 'old', name: '旧群', memberIds: ['contact-b'], ownerId: 'contact-b' }
    const active = { ...room, memberIds: ['contact-b', self.id] }
    const contact = directory(self.id).contacts[0]!
    const save = (rooms: MessagingRoom[]) => store.saveDirectory({ ...directory(self.id), self, rooms })
    try {
      save([room]) // Simulate a snapshot cached without the viewer.
      save([active, { ...active, id: 'new' }, { ...active, id: 'invited',
        joinNotices: [{ id: 'invite', createdAt: 12, people: [self] }] }])
      expect(store.thread('group:old').joinNotice).toEqual([self, contact])
      expect(store.thread('group:new').joinNotice).toEqual([contact, self])
      expect(store.thread('group:invited')).toMatchObject({ joinNotice: [contact], joinNotices: [{ people: [self] }] })
    } finally { store.close() }
  })

  it('invites a contact and the signed-in member’s own assistant and keeps synced join notices in local history', async () => {
    const root = makeRoot()
    const identity = account()
    const athena = new AthenaService({ root, runtime: () => undefined, token: 'test', retrieve: vi.fn(),
      navigate: async ({ app }) => ({ app }), isWorkspaceCurrent: () => false, workspace: vi.fn(), insertImage: vi.fn() })
    const accountId = identity.accountId
    let room: MessagingRoom = { id: 'existing', name: '已有群', memberIds: [accountId, 'contact-b'], ownerId: 'contact-b' }
    const conversationId = 'group:existing'
    const transport = vi.fn<MessagingTransport>(async (route, init) => {
      if (route === '/directory') return Response.json({ ...directory(accountId), rooms: [room] })
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/rooms/manage') {
        expect(jsonRequest(init)).toEqual({ id: room.id, operation: 'remove', memberId: room.assistants![0]!.id })
        room = { ...room, assistants: [], assistantDepartures: [{ id: 'departure', createdAt: 13, reason: 'removed',
          people: [room.joinNotices![0]!.people[1]!] }] }
        return Response.json({ room })
      }
      if (route === '/rooms/invite-with-assistants') {
        const { assistants, memberIds } = jsonRequest(init)
        expect(memberIds).toEqual(['contact-c'])
        const [input] = assistants
        expect(input).toMatchObject({ profileId: MESSAGING_ATHENA })
        const seat = { ...input, name: '我的' + input.name, ownerId: accountId }
        room = { ...room, memberIds: [...room.memberIds, ...memberIds], assistants: [seat], joinNotices: [{ id: 'later-invite', createdAt: 12,
          people: [{ id: 'contact-c', name: '同事丙' }, { id: seat.id, name: seat.name, assistantCharacter: seat.character }] }] }
        return Response.json({ room })
      }
      throw Error('Unexpected route ' + route)
    })
    const service = setup(root, identity, transport, { athena })
    await service.request({ action: 'refresh' })
    const manage = (change: MessagingGroupChange) => service.request({ action: 'manage-group', conversationId, change })
    await expect(manage({ operation: 'invite', memberIds: [], assistantIds: ['athena:11111111-1111-4111-8111-111111111111'] }))
      .rejects.toThrow('只能添加自己账号中的智能体')
    await expect(manage({ operation: 'invite', memberIds: ['contact-c'], assistantIds: [MESSAGING_ATHENA] }))
      .resolves.toMatchObject({ memberIds: [accountId, 'contact-b', 'contact-c'], assistants: [{ profileId: MESSAGING_ATHENA, ownerId: accountId }] })
    await service.request({ action: 'refresh' })
    expect(await service.request({ action: 'thread', conversationId })).toMatchObject({
      joinNotice: [directory(accountId).self, { id: 'contact-b', name: '同事乙' }], joinNotices: room.joinNotices
    })
    await manage({ operation: 'invite', memberIds: [], assistantIds: [MESSAGING_ATHENA] })
    expect(transport.mock.calls.filter(([route]) => route === '/rooms/invite-with-assistants')).toHaveLength(1)
    const notices = room.joinNotices
    const seat = room.assistants![0]!
    await expect(manage({ operation: 'remove', memberId: 'contact-c' })).rejects.toThrow('只有群主')
    await expect(manage({ operation: 'remove', memberId: 'assistant-' + randomUUID() })).rejects.toThrow('只有群主')
    await expect(manage({ operation: 'remove', memberId: seat.id })).resolves.toMatchObject({ assistants: [] })
    await expect(service.request({ action: 'send', conversationId, text: '@旧席位 你好', mentions: [seat.id] }))
      .rejects.toThrow('只能提及当前会话中的成员')
    await expect(service.request({ action: 'athena-profile', accountId })).resolves.toMatchObject({ name: 'account-a的数字分身' })
    const events = [...notices!, ...room.assistantDepartures!]
    expect((await service.request({ action: 'thread', conversationId }) as MessagingThread).joinNotices).toEqual(events)
    await service.request({ action: 'refresh' })
    room = { ...room, joinNotices: undefined, assistantDepartures: undefined, assistants: [] }
    await service.request({ action: 'refresh' })
    expect((await service.request({ action: 'thread', conversationId }) as MessagingThread).joinNotices).toEqual(events)
  })

  it('accepts older room metadata and picks up removal or ownership changes from the next directory refresh', async () => {
    const identity = account()
    const legacy: MessagingRoom = { id: 'legacy-group', name: '群聊', memberIds: [identity.accountId, 'contact-b'] }
    let rooms = [legacy]
    let mutations = 0
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms })
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/rooms/manage') {
        mutations++
        return Response.json({ error: { code: 'NOT_FOUND' } }, { status: 404 })
      }
      throw Error('Unexpected route ' + route)
    })
    const conversationId = 'group:legacy-group'
    const rename = { action: 'manage-group', conversationId, change: { operation: 'rename', name: '新名称' } }
    const snapshot = await service.request({ action: 'refresh' }) as MessagingSnapshot
    expect(snapshot.conversations[0]).toMatchObject({ id: conversationId, title: legacy.name })
    expect(snapshot.conversations[0]?.ownerId).toBeUndefined()
    expect(snapshot.conversations[0]?.readOnly).toBeUndefined()
    await expect(service.request(rename)).rejects.toThrow('当前服务暂未开通群聊管理')
    await service.request({ action: 'save-draft', conversationId, text: '老版本草稿' })

    rooms = []
    expect(await service.request({ action: 'refresh' })).toMatchObject({ conversations: [{ id: conversationId, readOnly: true }] })
    await expect(service.request(rename)).rejects.toThrow('只能查看本机历史')
    rooms = [{ ...legacy, ownerId: 'contact-b', name: '重新加入的群' }]
    const rejoined = await service.request({ action: 'refresh' }) as MessagingSnapshot
    expect(rejoined.conversations[0]).toMatchObject({ id: conversationId, ownerId: 'contact-b', title: '重新加入的群' })
    expect(rejoined.conversations[0]?.readOnly).toBeUndefined()
    await expect(service.request(rename)).rejects.toThrow('只有群主可以管理群聊')
    expect(await service.request({ action: 'thread', conversationId })).toMatchObject({ draft: { text: '老版本草稿' } })
    expect(mutations).toBe(1)
  })

  it('discards group mutation replies after the account has changed', async () => {
    const identity = account()
    const original: MessagingRoom = { id: 'signed-in-room', name: '原群名', ownerId: identity.accountId, memberIds: [identity.accountId, 'contact-b'] }
    let release!: (response: Response) => void
    let start!: () => void
    const requested = new Promise<void>(resolve => { start = resolve })
    const service = setup(makeRoot(), identity, async route => {
      if (route === '/directory') return Response.json({ ...directory(identity.accountId), rooms: [original] })
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/rooms/manage') {
        start()
        return new Promise<Response>(resolve => { release = resolve })
      }
      throw Error('Unexpected route ' + route)
    })
    await service.request({ action: 'refresh' })
    const change = service.request({ action: 'manage-group', conversationId: 'group:signed-in-room', change: { operation: 'rename', name: '来自旧操作' } })
    await requested
    identity.switchTo('other-account')
    release(Response.json({ room: { ...original, name: '来自旧操作' } }))
    await expect(change).rejects.toThrow('账号已切换')
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ accountId: 'other-account', conversations: [] })
    identity.switchTo('account-a')
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ accountId: 'account-a', conversations: [{ title: '原群名' }] })
  })

  it('acknowledges multiple incoming pages and paginates tied timestamps without gaps', async () => {
    const identity = account()
    const messages = Array.from({ length: 105 }, (_, index): MessagingWireMessage => ({
      id: 'message-' + String(index).padStart(3, '0'), text: '消息 ' + index, senderId: 'contact-b', senderName: '乙',
      recipientId: identity.accountId, createdAt: 1000 + Math.floor(index / 50), mentions: [], attachments: []
    }))
    let inbox = messages
    const pageSizes: number[] = []
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: inbox.slice(0, 100) })
      if (route === '/ack') {
        const { ids } = jsonRequest(init) as { ids: string[] }
        pageSizes.push(ids.length)
        inbox = inbox.filter(message => !ids.includes(message.id))
        return Response.json({ ok: true })
      }
      throw Error('Unexpected route ' + route)
    })
    expect(await service.request({ action: 'refresh' })).toMatchObject({ unread: 105 })
    expect(pageSizes).toEqual([100, 5])
    const request = { action: 'thread', conversationId: 'direct:contact-b' }
    const latest = await service.request(request) as MessagingThread
    const { createdAt, id } = latest.messages[0]!
    expect(latest.messages).toHaveLength(100)
    const earlier = await service.request({ ...request, before: { createdAt, id } }) as MessagingThread
    expect(earlier.messages).toHaveLength(5)
    expect([...earlier.messages, ...latest.messages].map(message => message.id)).toEqual(messages.map(message => message.id))
    expect(await service.request({ ...request, before: { createdAt: 1000, id: 'message-000' } })).toMatchObject({ messages: [] })
    await expect(service.request({ ...request, before: { createdAt: -1, id } })).rejects.toThrow('分页位置无效')
    expect(await service.request({ action: 'mark-read', conversationId: request.conversationId })).toMatchObject({ unread: 0 })
  })

  it('does not acknowledge a truncated attachment and still acknowledges other complete deliveries', async () => {
    const identity = account()
    const file = packageAttachment('未下载完整的录屏.webm', webm)
    const base = { senderId: 'contact-b', senderName: '乙', recipientId: identity.accountId, createdAt: 1000, mentions: [] }
    let inbox: MessagingWireMessage[] = [
      { ...base, id: 'message-asset', text: '请查看录屏', attachments: [file.attachment] },
      { ...base, id: 'message-text', text: '正文先到', attachments: [] }
    ]
    const checks: string[][] = []
    let downloads = 0
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: inbox })
      if (route === '/ack') {
        const { ids } = jsonRequest(init) as { ids: string[] }
        checks.push(ids)
        inbox = inbox.filter(message => !ids.includes(message.id))
        return Response.json({ ok: true })
      }
      if (route === '/attachments/' + file.attachment.id) return new Response(++downloads === 1 ? webm.slice(0, 2) : webm)
      throw Error('Unexpected route ' + route)
    })
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'offline', unread: 1 })
    expect(checks).toEqual([['message-text']])
    const thread = { action: 'thread', conversationId: 'direct:contact-b' }
    expect(await service.request(thread)).toMatchObject({ messages: [{ id: 'message-text' }] })
    await expect(service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).rejects.toThrow()
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'online', unread: 2 })
    expect(checks).toEqual([['message-text'], ['message-asset']])
    expect(await service.request({ action: 'preview-attachment', attachmentId: file.attachment.id })).toEqual(file)
  })

  it('distinguishes a signed-out user from a valid account without an organization', async () => {
    const identity = account()
    const contact = { id: 'contact-b', name: '联系人乙' }
    let added = false
    const transport = vi.fn<MessagingTransport>(async route => {
      if (route === '/directory') return Response.json({ self: { id: identity.accountId, name: '个人账号' },
        organization: null, contacts: [], ...(added && { personalContacts: [contact] }), rooms: [] })
      if (route === '/contacts/add') added = true
      if (route === '/contacts/lookup' || route === '/contacts/add')
        return Response.json({ contact, organizationId: null, external: false, added })
      throw Error('Unexpected route ' + route)
    })
    const service = setup(makeRoot(), identity, transport)
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'organization-required', directory: { organization: null }, unread: 0 })
    expect(transport.mock.calls.map(([route]) => route)).toEqual(['/directory'])
    await expect(service.request({ action: 'create-direct', userId: 'contact-b' })).rejects.toThrow('添加联系人')
    const publicId = '0000000002'
    await expect(service.request({ action: 'lookup-contact', publicId })).resolves.toEqual({ contact, external: false, added: false })
    await expect(service.request({ action: 'add-contact', publicId, contactId: contact.id })).resolves.toEqual({ contact, external: false, added: true })
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ directory: { personalContacts: [contact] } })
    expect(await service.request({ action: 'refresh' })).toMatchObject({ status: 'organization-required', directory: { personalContacts: [contact] } })
    identity.authenticated = false
    identity.switchTo('')
    expect(await service.request({ action: 'snapshot' })).toMatchObject({ status: 'signed-out', accountId: null, directory: null, conversations: [] })
    expect(await service.request({ action: 'directory' })).toBeNull()
    await expect(service.request({ action: 'thread' })).rejects.toThrow('先登录')
  })

  it('handles native chooser cancellation, reads dropped files and routes safe open and save actions', async () => {
    const identity = account()
    const root = makeRoot()
    const picture = join(root, '原图.png')
    const document = join(root, '详情.txt')
    const executable = join(root, 'example.command')
    const text = new TextEncoder().encode('验收附件')
    const opaque = new TextEncoder().encode('本地文件测试')
    writeFileSync(picture, png)
    writeFileSync(document, text)
    writeFileSync(executable, opaque)
    const chooseFiles = vi.fn<() => Promise<string[]>>().mockResolvedValueOnce([]).mockResolvedValueOnce([picture, document])
    const saveFile = vi.fn<(name: string, bytes: Uint8Array, assertCurrent: () => void) => Promise<string | null>>()
      .mockImplementationOnce(async (_name, _data, assertCurrent) => { assertCurrent(); return null })
      .mockImplementationOnce(async (_name, _data, assertCurrent) => { assertCurrent(); return join(root, 'saved.command') })
    const openFile = vi.fn(async (_name: string, _data: Uint8Array, assertCurrent: () => void) => { assertCurrent() })
    const transport = vi.fn<MessagingTransport>(async route => { throw Error('Unexpected route ' + route) })
    const revealFile = vi.fn(async (_file: StoredAttachment, _path: string | undefined, assertCurrent: () => void) => { assertCurrent() })
    const service = setup(root, identity, transport, { chooseFiles, saveFile, openFile, revealFile })
    await service.request({ action: 'save-draft', text: '原草稿' })
    expect(await service.request({ action: 'choose-files' })).toMatchObject({ text: '原草稿', attachments: [] })
    const picked = await service.request({ action: 'choose-files' }) as MessagingDraft
    const [image, plain] = picked.attachments
    expect(picked.attachments).toMatchObject([{ name: '原图.png', mime: 'image/png' }, { name: '详情.txt', mime: 'text/plain' }])
    const dropped = await service.request({ action: 'attach-files', paths: [executable] }) as MessagingDraft
    const unsafe = dropped.attachments.at(-1)!
    await expect(service.request({ action: 'attach-files', paths: [picture, document] })).rejects.toThrow('最多添加 4 个')
    await expect(service.request({ action: 'attach-files', paths: [root] })).rejects.toThrow('普通文件')
    expect(await service.request({ action: 'preview-attachment', attachmentId: image!.id })).toEqual({ attachment: image, bytes: png })
    expect(await service.request({ action: 'preview-attachment', attachmentId: plain!.id })).toEqual({ attachment: plain, bytes: null })
    expect(await service.request({ action: 'open-attachment', attachmentId: plain!.id })).toEqual({ ok: true })
    expect(openFile).toHaveBeenCalledExactlyOnceWith('详情.txt', text, expect.any(Function))
    await expect(service.request({ action: 'open-attachment', attachmentId: unsafe.id })).rejects.toThrow('请先保存')
    expect(await service.request({ action: 'save-attachment', attachmentId: unsafe.id })).toEqual({ ok: false })
    expect(await service.request({ action: 'save-attachment', attachmentId: unsafe.id })).toEqual({ ok: true })
    expect(saveFile).toHaveBeenLastCalledWith('example.command', opaque, expect.any(Function))
    await expect(service.request({ action: 'reveal-attachment', attachmentId: unsafe.id })).resolves.toEqual({ ok: true })
    expect(revealFile).toHaveBeenLastCalledWith({ attachment: unsafe, bytes: opaque }, join(root, 'saved.command'), expect.any(Function))
    await service.request({ action: 'reveal-attachment', attachmentId: plain!.id })
    expect(revealFile).toHaveBeenLastCalledWith({ attachment: plain, bytes: text }, document, expect.any(Function))
    const pasted = await service.request({ action: 'attach-data', files: [{ name: '粘贴.png', bytes: png }] }) as MessagingDraft
    await service.request({ action: 'reveal-attachment', attachmentId: pasted.attachments.at(-1)!.id })
    expect(revealFile).toHaveBeenLastCalledWith({ attachment: pasted.attachments.at(-1), bytes: png }, undefined, expect.any(Function))
    await service.request({ action: 'remove-attachment', attachmentId: pasted.attachments.at(-1)!.id })
    expect(await service.request({ action: 'remove-attachment', attachmentId: unsafe.id })).toMatchObject({
      attachments: [image, plain], text: '原草稿'
    })
    await expect(service.request({ action: 'preview-attachment', attachmentId: unsafe.id })).rejects.toThrow('尚未下载')
  })

  it('keeps the draft unchanged on capture cancellation and accepts a recorded WebM', async () => {
    const identity = account()
    const capture = vi.fn<() => Promise<StoredAttachment | null>>()
      .mockResolvedValueOnce(null).mockResolvedValueOnce(null).mockResolvedValueOnce(packageAttachment('录屏.webm', webm))
    const service = setup(makeRoot(), identity, async route => { throw Error('Unexpected route ' + route) }, { capture })
    await service.request({ action: 'save-draft', text: '录制说明。' })
    expect(await service.request({ action: 'capture-screenshot' })).toMatchObject({ text: '录制说明。', attachments: [] })
    expect(await service.request({ action: 'capture-recording' })).toMatchObject({ text: '录制说明。', attachments: [] })
    const recording = await service.request({ action: 'capture-recording' }) as MessagingDraft
    expect(recording.attachments[0]).toMatchObject({ name: '录屏.webm', mime: 'video/webm', size: webm.byteLength })
    expect(capture.mock.calls).toEqual([
      ['screenshot', expect.any(AbortSignal)], ['recording', expect.any(AbortSignal)], ['recording', expect.any(AbortSignal)]
    ])
    expect(await service.request({ action: 'preview-attachment', attachmentId: recording.attachments[0]!.id })).toMatchObject({ bytes: webm })
  })

  it('exposes a failed send, retries its stable ID and preserves attachments not selected for this message', async () => {
    const identity = account()
    let postCount = 0
    const uploaded: string[] = []
    const service = setup(makeRoot(), identity, async (route, init) => {
      if (route === '/directory') return Response.json(directory(identity.accountId))
      if (route === '/inbox') return Response.json({ messages: [] })
      if (route === '/messages') {
        if (++postCount === 1) return Response.json({ error: { code: 'MESSAGE_TARGET_UNAVAILABLE' } }, { status: 403 })
        return Response.json({ message: { ...jsonRequest(init), senderId: identity.accountId, senderName: '自己', createdAt: 1 } })
      }
      if (route.startsWith('/attachments/')) {
        const url = new URL('https://example.test' + route)
        const id = url.pathname.split('/').at(-1)!
        uploaded.push(id)
        return Response.json({ attachment: {
          id, name: url.searchParams.get('name'), mime: new Headers(init.headers).get('content-type'), size: (init.body as Uint8Array).byteLength
        } })
      }
      throw Error('Unexpected route ' + route)
    })
    await service.request({ action: 'refresh' })
    await service.request({ action: 'create-direct', userId: 'contact-b' })
    const conversationId = 'direct:contact-b'
    const draft = await service.request({ action: 'attach-data', conversationId,
      files: [{ name: '一.png', bytes: png }, { name: '二.webm', bytes: webm }] }) as MessagingDraft
    const [sent, unsent] = draft.attachments
    const queued = await service.request({ action: 'send', conversationId, text: '', attachmentIds: [sent!.id] }) as MessagingMessage
    await service.request({ action: 'refresh' })
    expect(await service.request({ action: 'thread', conversationId })).toMatchObject({
      messages: [{ id: queued.id, status: 'failed', error: expect.stringContaining('不可用') }], draft: { attachments: [unsent] }
    })
    expect(await service.request({ action: 'retry', messageId: queued.id })).toMatchObject({ id: queued.id, status: 'queued' })
    await service.request({ action: 'refresh' })
    expect(await service.request({ action: 'thread', conversationId })).toMatchObject({
      messages: [{ id: queued.id, status: 'sent', attachments: [sent] }], draft: { attachments: [unsent] }
    })
    expect(uploaded).toEqual([sent!.id])
    expect(postCount).toBe(2)
    await expect(service.request({ action: 'retry', messageId: queued.id })).rejects.toThrow('找不到待发送的消息')
  })
})

describe('messaging media', () => {
  it('maps CSS selection bounds to native screenshot pixels and guards out-of-display input', () => {
    expect(screenshotCrop({ x: 15, y: 20, width: 40, height: 80, viewportWidth: 1440, viewportHeight: 900 },
      { width: 2880, height: 1800 })).toEqual({ x: 30, y: 40, width: 80, height: 160 })
    expect(screenshotCrop({ x: 995.7, y: 495.1, width: 4.3, height: 4.9, viewportWidth: 1000, viewportHeight: 500 },
      { width: 1500, height: 750 })).toEqual({ x: 1493, y: 742, width: 7, height: 8 })
    expect(() => screenshotCrop({ x: 100, y: 5, width: 20, height: 20, viewportWidth: 100, viewportHeight: 100 },
      { width: 200, height: 200 })).toThrow()
  })

  it('previews only recognized media bytes and never opens an executable filename', () => {
    const safe = packageAttachment('图片.png', png)
    expect(canPreview(safe)).toBe(true)
    expect(canOpen(safe)).toBe(true)
    expect(canOpen({ ...safe, attachment: { ...safe.attachment, name: '恶意图.command' } })).toBe(false)
    const script = new TextEncoder().encode('<svg onload="alert(1)"></svg>')
    expect(canPreview({ ...safe, bytes: script })).toBe(false)
    expect(canPreview(packageAttachment('图片.svg', script))).toBe(false)
  })
})
