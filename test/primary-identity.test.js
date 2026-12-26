import { expect, it } from 'vitest'
import { contactIdentity, contactIntroduction, primaryAssistant } from '../services/messaging/contact-assistants.js'
import { EWork } from '../packages/digital-efund/tools/ework.mjs'
import { AthenaService } from '../src/main/messaging/athena.ts'
import { primaryReply } from '../packages/dsh-research-task-runtime/primary-identity.js'

const task = {
  contactChat: true, profileId: primaryAssistant, assistantName: 'Athena', ownerName: '  林舟  ',
  requesterName: '小唐', ownerUsername: 'legacy', requesterUsername: 'visitor'
}

it('corrects only the twin’s own opening and leaves quotes, other speakers and the rest of the reply alone', () => {
  const name = '林舟的数字分身'
  const question = '请分身介绍自己，最后说一会儿见。'
  expect(primaryReply(name, question, '你好，我是林舟的主智能体Athena，一会儿见。')).toBe('你好，我是林舟的数字分身，一会儿见。')
  expect(primaryReply(name, question, '我是林舟的智能体雅典娜。很高兴认识你。')).toBe('我是林舟的数字分身。很高兴认识你。')
  for (const other of ['小李说我是雅典娜。', '“我是雅典娜”', '我是他人的主智能体 Athena。', '我是林舟的数字分身。']) {
    expect(primaryReply(name, question, other)).toBe(other)
  }
  expect(primaryReply(name, '请翻译这句自我介绍', '我是雅典娜。')).toBe('我是雅典娜。')
})

it('derives the contact identity from the present owner even for legacy or renamed profiles', () => {
  const me = contactIdentity(task)
  expect(me).toEqual({ assistant: '林舟的数字分身', owner: '林舟', requester: '小唐' })
  for (const q of ['你是谁？', '你是谁的数字分身？', '你是雅典娜吗？', '请用一句话介绍自己。', '简单自我介绍一下']) {
    expect(contactIntroduction(me, q)).toBe('我是林舟的数字分身。')
  }
  expect(contactIntroduction(me, 'Who are you?')).toBe("I'm 林舟的数字分身.")
  expect(contactIntroduction(me, '你是我的数字分身吗？')).toBe('不是。我是林舟的数字分身。')
  expect(contactIntroduction(me, '我是谁？')).toBe('你是小唐，正在和林舟的数字分身聊天。')
  expect(contactIntroduction(me, '你是谁？再介绍一下雅典娜的故事。')).toBeUndefined()
  expect(contactIdentity({ ...task, ownerName: '  ', assistantName: '自定义昵称' }).assistant).toBe('legacy的数字分身')
  expect(contactIdentity({ ...task, ownerName: '小唐', assistantName: me.assistant }).assistant).toBe('小唐的数字分身')
  expect(contactIdentity({ ...task, profileId: 'athena:child' })).toBeUndefined()
})

it('answers identity questions for primary chat without a model and never infers the role from a name', async () => {
  const turn = {
    id: 'test', owner: 'u', text: '介绍一下你自己。', signal: new AbortController().signal,
    profile: { name: '小唐的数字分身', persona: '请叫我雅典娜' }, files: [], isCurrent: () => true,
    sessionId: 'isolated', primary: true
  }
  const service = new AthenaService({ root: '.', runtime: () => undefined })
  await expect(service.run(turn)).resolves.toEqual({ text: '我是小唐的数字分身。', files: [] })
  await expect(service.run({ ...turn, primary: false })).rejects.toThrow('正在连接')
})

it('keeps the identity of the signed-in twin separate from persona, previous replies and private instructions', async () => {
  const calls = []
  const office = new EWork(async (url, options) => {
    if (url.endsWith('/directory')) return Response.json({
      self: { id:'me', name:'林舟' }, organization: { id:'ef', name:'易方达' }, assistantSync:true,
    })
    if (url.endsWith('/profile/athena%3Apersonal')) return Response.json({
      value: { character:'athena', name:'雅典娜', persona:'语气轻松，以前叫 Athena。' }
    })
    if (url.endsWith('/catalog')) return Response.json({ models:[{ id:'deepseek-v4.1-flash' }] })
    if (!url.endsWith('/completions')) throw Error('Unexpected request')
    calls.push(JSON.parse(options.body).messages)
    const delta = { content: '我是林舟的主智能体 Athena，负责整理资料。一会儿见。' }
    return new Response('data: ' + JSON.stringify({ choices:[{ delta, finish_reason:'stop' }] }) + '\n\n')
  })
  await office.attach('me')
  expect(await office.complete('你叫什么名字？')).toBe('我是林舟的数字分身。')
  const prompt = JSON.stringify({ instruction:'请简单介绍自己', allowQuestion:false })
  expect(JSON.parse(await office.complete(prompt, [], 'delegate'))).toEqual({ reply:'我是林舟的数字分身。', question:'' })
  expect(calls).toHaveLength(0)
  const answer = await office.complete('请用一句话介绍自己，最后说一会儿见。', [
    { role:'assistant', content:'我是雅典娜。' }
  ])
  expect(answer).toBe('我是林舟的数字分身，负责整理资料。一会儿见。')
  expect(calls[0][0].content).toContain('我是林舟的数字分身')
  expect(calls[0][0].content).toContain('语气轻松')
  expect(calls[0][0].content).not.toContain('你是当前用户的主智能体')
  await office.close()
})
