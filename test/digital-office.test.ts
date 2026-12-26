import { expect, it, vi } from 'vitest'
import { memberName, type Identity } from '../packages/digital-efund/src/identity'
import { officeFixture } from './digital-office-fixture'
import { OfficeDrafts, OfficeSessions } from '../src/preload/app-factory/digital-office'

it('keeps the selected group with the draft and never expands it on remount or a delayed send', () => {
  const drafts = new OfficeDrafts()
  function read(version = 'v1') {
    const snapshot = { version, agents: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], unsent: undefined, unsentMembers: undefined }
    drafts.bind(snapshot, true)
    return snapshot
  }
  read()
  const members = ['a', 'c']
  drafts.write('*', '', members)
  expect(read().unsent).toEqual([])
  expect(read().unsentMembers).toEqual(['a','c'])
  drafts.write('*', '一起核对', members)
  members.push('b')
  drafts.write('*', '不应覆盖', ['a', 'outside'])
  drafts.write('*', '不应覆盖', ['a', 'a'])
  drafts.write('*', '不应覆盖', ['a', '*'])
  expect(read().unsentMembers).toEqual(['a','c'])
  const send = (ids: string[]) => drafts.sent({
    version: 'v1',
    jobs: [{ id: 'j', target: '*', text: '一起核对', subset: true, parts: ids.map(id => ({ agent: { id } })) }]
  }, 'j')
  send(['a','b'])
  expect(read().unsent).toEqual([['*','一起核对']])
  send(['a','c'])
  expect(read().unsent).toEqual([])
  expect(read().unsentMembers).toBeUndefined()
  drafts.write('*', '一起核对', ['b','c'])
  expect(read('v2').unsentMembers).toBeUndefined()
  expect(read('v2').unsent).toEqual([])
})

it('keeps unsent text inside its roster and only consumes the matching message or meeting round', () => {
  const drafts = new OfficeDrafts()
  const reopen = (version = 'first') => {
    const snapshot = { version, agents: [{ id: 'a' }], unsent: undefined }
    drafts.bind(snapshot, true)
    return snapshot.unsent
  }
  drafts.write('*', '尚未连接')
  expect(reopen()).toEqual([])
  drafts.write('*', '全体')
  drafts.write('a', '单聊')
  drafts.write('outside', '不在本组织')
  drafts.write('a', '原'.repeat(7601))
  const sent = { version: 'first', jobs: [{ id: 'j', target: 'a', text: '单聊' }] }
  drafts.sent({ ...sent, version: 'other' }, 'j')
  expect(reopen()).toEqual([
    ['*', '全体'],
    ['a', '单聊'],
  ])
  drafts.write('a', '新草稿')
  drafts.sent(sent, 'j')
  expect(reopen()).toContainEqual(['a', '新草稿'])
  drafts.write('a', ' 单聊 ')
  drafts.sent(sent, 'j')
  expect(reopen()).toEqual([['*', '全体']])
  const note = { id: 'meeting', revision: 0, text: '提议', edits: [{ agent: 'a', brief: '补充案例' }] }
  drafts.rememberNote(note)
  expect(drafts.noteFor({ id: 'other' })).toBeUndefined()
  expect(drafts.noteFor({ id: 'meeting' })).toEqual(note)
  expect(drafts.noteFor({ id: 'meeting', interventions: [{}] })).toBeUndefined()
  drafts.rememberNote(note)
  expect(reopen('second')).toEqual([])
  expect(drafts.noteFor({ id: 'meeting' })).toBeUndefined()
})

it('keeps the scene, plans and reopened client limited to the current E Fund roster', async () => {
  const f = officeFixture([{ name: '同名', owner: '小林' }, { name: '同名', owner: '小林' }, { name: '同名', owner: '小林' }])
  try {
    const first = (await f.request({ action: 'attach' })).body
    const ids = (data: Record<string, unknown>) => (data.agents as Identity[]).map(a => a.id)
    expect(ids(first)).toEqual(['reader', 'u0', 'u1'])
    const plan = { action: 'plan', mode: 'same', text: '协作测试', target: '*', version: first.version }
    expect((await f.request({ ...plan, target: 'u2' })).status).toBeGreaterThanOrEqual(400)
    expect((await f.request({ ...plan, members: ['u0', 'u2'] })).status).toBeGreaterThanOrEqual(400)
    const draft = (await f.request(plan)).body.plan as { id: string; parts: { agent: Identity }[] }
    expect(draft.parts.map(p => p.agent.id)).toEqual(['reader', 'u0', 'u1'])
    f.people[0]!.organizationIds = ['outside']
    f.people[1]!.organizationIds = ['same', 'outside']
    const reopened = (await f.request({ action: 'attach' })).body
    expect(ids(reopened)).toEqual(['reader', 'u1'])
    expect(reopened.version).not.toBe(first.version)
    expect((await f.request({ action: 'send', id: draft.id })).status).toBe(409)
    expect(f.routes).not.toContain('/contacts/assistant-chat')
    expect(f.delivered).toEqual([])
    expect(f.hosted).toEqual([])
  } finally {
    f.service.dispose()
  }
})

it('routes identical display names by account and hides legacy aliases from the scene', async () => {
  const f = officeFixture([{ name: '自定义甲', owner: '小林' }, { name: '自定义乙', owner: '小林' }])
  try {
    const { body } = await f.request({ action: 'attach' })
    const { version } = body
    expect(JSON.stringify(body)).not.toMatch(/自定义甲|自定义乙|星河/)
    const people = body.agents as Identity[]
    const peers = people.filter(p => !p.mine)
    expect(peers.map(p => p.name)).toEqual(['小林的数字分身', '小林的数字分身'])
    expect(peers.map(p => memberName(p, [...people].reverse()))).toEqual(['小林的数字分身（同名 1）', '小林的数字分身（同名 2）'])
    const text = '只向第二位同名成员提问'
    const target = peers[1]!.id
    const { plan } = (await f.request({ action: 'plan', mode: 'same', text, target, version })).body
    const request = { action: 'whisper', id: (plan as { id: string }).id, text, target, version }
    expect((await f.request({ ...request, target: peers[0]!.id })).status).toBe(409)
    expect((await f.request(request)).status).toBe(200)
    await expect.poll(async () => (await f.request({ action: 'status' })).body.jobs, { timeout: 10000 }).toMatchObject([
      { parts: [{ agent: { id: 'u1', name: '小林的数字分身' }, answer: '会议反馈 u1 · 第1条' }] }
    ])
    expect(f.delivered).toEqual([text])
    expect(f.hosted).toHaveLength(0)
  } finally {
    f.service.dispose()
  }
})

it('updates only the current account avatar with no new send and preserves roster and plans', async () => {
  const look = { v: 1, gender: 1, hair: 7, hairColor: 4, skin: 3, face: 1, eyes: 2, brows: 0,
    smile: 1, glasses: 2, build: 4, height: 1, outfit: 2, jacket: 5, trousers: 3,
    freckles: true, beard: false, earrings: true }
  let local: unknown
  const f = officeFixture([], id => id === 'reader' ? local : undefined)
  try {
    const { version, changed } = (await f.request({ action: 'attach' })).body
    const text = '在新形象下继续这次对话'
    const { plan } = (await f.request({ action: 'plan', mode: 'same', text, target: 'reader', version })).body
    local = look
    const state = (await f.request({ action: 'status', changed })).body
    expect(state.version).toBe(version)
    expect((state.agents as { appearance?: unknown }[]).map(p => p.appearance)).toEqual([look, undefined, undefined])
    expect(f.delivered).toHaveLength(0)
    const sent = await f.request({ action: 'whisper', id: (plan as { id: string }).id, text, target: 'reader', version })
    expect(sent.status).toBe(200)
    expect(sent.body.jobs).toMatchObject([{ parts: [{ agent: { appearance: look } }] }])
    local = { ...look, persona: 'must not cross' }
    const reset = await f.request({ action: 'attach' })
    expect(JSON.stringify(reset.body)).not.toContain('must not cross')
    expect(JSON.stringify(reset.body)).not.toContain('appearance')
  } finally {
    f.service.dispose()
  }
})

it('dates office sessions by actual activity without bumping the time on a reattach', () => {
  const now = vi.spyOn(Date, 'now')
  try {
    const sessions = new OfficeSessions()
    const blank = { version: 'login', agents: [{id:'me'}, {id:'other'}], jobs: [] }
    const stamp = () => sessions.label('one')?.updatedAt
    now.mockReturnValue(100)
    sessions.project(blank, 'one', true)
    expect(stamp()).toBe(100)
    now.mockReturnValue(200)
    sessions.forSession('one').write('*', '整理周报')
    expect(stamp()).toBe(200)
    now.mockReturnValue(300)
    sessions.project(blank, 'two', true)
    sessions.project(blank, 'one', true)
    sessions.forSession('one').write('*', '整理周报')
    expect(stamp()).toBe(200)
    const reply = { officeSession: 'one', target: '*', text: '整理周报', created: 400,
      parts: [{ status:'done', agent:{id:'me'}, answeredAt:500 }] }
    sessions.project({ ...blank, jobs: [reply] }, 'two', false)
    expect(stamp()).toBe(500)
    expect(sessions.label('two')?.updatedAt).toBe(300)
    sessions.project({ ...blank, jobs: [{ ...reply, reportedAt:600 }] }, 'one', false)
    expect(stamp()).toBe(600)
    now.mockReturnValue(700)
    sessions.forSession('one').rememberNote({ id:'job', text:'补充交付日', revision:0, edits:[] })
    now.mockReturnValue(800)
    sessions.forSession('one').rememberNote({ id:'job', text:'补充交付日', revision:0, edits:[] })
    expect(stamp()).toBe(700)
    sessions.project({ ...blank, version:'another login' }, 'two', true)
    expect(sessions.label('one')).toBeUndefined()
    expect(sessions.label('two')?.updatedAt).toBe(800)
  } finally {
    now.mockRestore()
  }
})

it('separates native office sessions, drafts, private inference context and plan approvals', async () => {
  const f = officeFixture()
  const sessions = new OfficeSessions()
  try {
    const first = 'session-00000000-0000-4000-8000-000000000001'
    const second = 'session-00000000-0000-4000-8000-000000000002'
    const {body} = await f.request({action:'attach'})
    const version = body.version
    sessions.project(body, first, true)
    expect(sessions.label(second)).toBeUndefined()
    expect(sessions.label(first)?.title).toBe('数字易方达 1')
    sessions.forSession(first).write('reader', '第一条草稿')
    sessions.forSession(first).write('*', '小组计划', ['reader', 'u1'])
    expect(sessions.project(body, second, true).unsent).toEqual([])
    sessions.forSession(second).write('reader', '第二条草稿')
    expect(sessions.label(second)).toMatchObject({title:'数字易方达 2', status:'草稿'})
    expect(sessions.label(first)).toMatchObject({title:'数字易方达 1', status:'草稿'})
    expect(sessions.sidebarSnapshot).not.toMatch(/小组计划|第一条草稿|第二条草稿/)
    async function ask(officeSession: string, text: string, count: number) {
      const request = {target:'reader', text, version, officeSession}
      const plan = (await f.request({...request, action:'plan',mode:'same'})).body.plan as {id:string}
      const whisper = {...request, action:'whisper',id:plan.id}
      expect((await f.request({...whisper,officeSession:officeSession===first?second:first})).status).toBe(409)
      expect((await f.request(whisper)).status).toBe(200)
      await expect.poll(()=>f.hosted.length).toBe(count)
      await expect.poll(async()=>JSON.stringify((await f.request({action:'status'})).body.jobs).match(/已收到，请继续。/g)?.length).toBe(count)
    }
    await ask(first, '独立的一号问题',1)
    await ask(second, '独立的二号问题',2)
    await ask(first, '请接着一号回答',3)
    expect(JSON.stringify(f.inference[1])).not.toContain('独立的一号问题')
    expect(JSON.stringify(f.inference[2])).toContain('独立的一号问题')
    expect(JSON.stringify(f.inference[2])).not.toContain('独立的二号问题')
    const snapshot = (await f.request({action:'status'})).body
    const a = sessions.project(snapshot,first,true)
    const b = sessions.project(snapshot,second,true)
    expect(sessions.sidebarSnapshot).not.toMatch(/独立的一号问题|独立的二号问题|请接着一号回答/)
    expect(a.jobs).toHaveLength(2)
    expect(b.jobs).toHaveLength(1)
    expect(JSON.stringify(a)).not.toContain(second)
    expect(a.unsentMembers).toEqual(['reader','u1'])
    expect(b.unsent).toEqual([['reader','第二条草稿']])
    f.switch()
    const next = (await f.request({action:'attach'})).body
    expect(sessions.project(next,first,true).unsent).toEqual([])
    expect(sessions.label(second)).toBeUndefined()
    expect(sessions.project(next,second,true).unsent).toEqual([])
  } finally { f.service.dispose() }
})

it('allows one scene message to its named agent only and rejects group plans without the conversation pane', async () => {
  const f = officeFixture()
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const text = '今天先做什么？'
    const plan = async (target: string, mode = 'same') =>
      ((await f.request({ action: 'plan', target, text, mode, version })).body.plan as { id: string }).id
    const request = { action: 'whisper', target: 'reader', id: await plan('reader'), text, version }
    for (const override of [
      { id: await plan('*') }, { target: '*', id: await plan('*', 'meeting') },
      { target: 'u0' }, { text: '另一段消息' }, { version: 'old' },
      { approveMeeting: true }, { members: ['reader', 'u0'] },
    ]) expect((await f.request({ ...request, ...override })).status).toBe(409)
    expect(f.delivered).toEqual([])
    expect(f.hosted).toEqual([])
    const sent = await Promise.all([f.request(request), f.request(request)])
    expect(sent.map((s) => s.status)).toEqual([200, 200])
    await expect.poll(() => f.hosted).toEqual([text])
    expect(f.delivered).toEqual([])
    expect((await f.request({ action: 'status' })).body.jobs).toHaveLength(1)
    expect((await f.request({ ...request, target: 'u0' })).status).toBe(409)
  } finally {
    f.service.dispose()
  }
})

it('uses only the current profile, coalesces directory loads and erases task state on account change', async () => {
  const f = officeFixture()
  try {
    expect((await f.service.request('other', { action: 'attach' })).status).toBe(401)
    for (const action of ['login', 'logout', 'fetch', 'contacts', 'messages'])
      expect((await f.request({ action })).status).toBe(400)
    expect(f.routes).toHaveLength(0)
    const [a, b] = await Promise.all([f.request({ action: 'attach' }), f.request({ action: 'attach' })])
    expect(a.status).toBe(200)
    expect(a.body.session).toBe('client')
    expect(a.body.agents).toHaveLength(3)
    expect(b.body.version).toBe(a.body.version)
    expect(JSON.stringify(a)).not.toMatch(/private context|其他助手|authorization|token/i)
    expect(f.routes).toEqual(['/directory', '/assistant-sync/profile/athena%3Apersonal'])
    const question = {
      action: 'plan',
      mode: 'meeting',
      text: '做一个计划',
      target: '*',
      auto: true,
      version: a.body.version,
    }
    const plan = (await f.request(question)).body.plan as { id: string }
    expect(f.delivered).toEqual([])
    expect((await f.request({ action: 'send', id: plan.id })).status).toBe(400)
    expect(f.delivered).toEqual([])
    const pending = f.request({ action: 'send', id: plan.id, approveMeeting: true })
    f.switch()
    expect((await pending).status).toBe(401)
    expect(f.delivered).toEqual([])
    const fresh = await f.request({ action: 'attach' })
    expect(fresh.body.version).not.toBe(a.body.version)
    expect(fresh.body.jobs).toEqual([])
    expect((await f.request({ action: 'send', id: plan.id, approveMeeting: true })).status).toBe(409)
    expect((await f.request(question)).status).toBe(409)
    f.account.authenticated = false
    f.switch()
    expect((await f.request({ action: 'status' })).status).toBe(401)
    expect(f.hosted).toHaveLength(0)
  } finally {
    f.service.dispose()
  }
})

it('checks the amended budget on each turn and repairs a stale total without resending work', async () => {
  const f = officeFixture()
  const first = '最少9箱，总费用405元，预算缺口5元。'
  const fresh = '最少11箱，剩余容量7件，总费用495元，预算缺口95元。'
  const old = '最少箱数11，总费用405元，预算余额5元。'
  const host = f.account.officeHostedRequest
  const inputs: string[] = []
  let second = false
  f.account.officeHostedRequest = async (path, signal, body, id) => {
    if (path === 'catalog') return host(path, signal, body, id)
    const input: string = JSON.parse(body!).messages.at(-1).content
    inputs.push(input)
    const payload = input.startsWith('{"task"') ? JSON.parse(input) : undefined
    const content = !second ? first : payload?.issues ? fresh : payload?.proposals ? fresh + '符合硬约束。' : old
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Part = { answer?: string; calculationNote?: string }
  type Turn = { parts: Part[]; discussion?: Part[]; minutes?: string; minutesError?: string; summary?: string; reviewId?: string; warnings?: string[]; past?: Turn[] }
  const status = async () => ((await f.request({ action: 'status' })).body.jobs as Turn[])[0]!
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const { plan } = (await f.request({ action: 'plan', target: '*', auto: true, mode: 'meeting', version,
      text: '共计65件展品，每箱最多装8件，每箱成本45元，预算为400元。请核算最少箱数、剩余容量、总费用与预算缺口。' })).body
    const { id } = plan as { id: string }
    expect((await f.request({ action: 'send', id, approveMeeting: true })).status).toBe(200)
    await expect.poll(async () => (await status()).summary, { timeout: 12000 }).toBe(first)
    second = true
    const amended = await f.request({ action: 'feedback', id, approveMeeting: true, version, revision: 0,
      request: crypto.randomUUID(), text: '只把展品数量改为81件，预算仍为400元。其他条件和输出要求沿用上一轮。' })
    expect(amended.status).toBe(200)
    await expect.poll(async () => (await status()).summary, { timeout: 12000 }).toBe(old)
    const before = await status()
    expect(before.past?.[0]?.summary).toBe(first)
    expect(before.past?.[0]?.parts.every(p => !p.calculationNote)).toBe(true)
    expect(before.minutes).toBeFalsy()
    expect(before.minutesError).toMatch(/未共享/)
    expect(before.discussion?.find(p => p.answer === old)?.calculationNote).toMatch(/495元.*95元/)
    expect(before.warnings?.join()).toMatch(/495元.*95元/)
    expect(before.reviewId).toBeTruthy()
    expect(f.delivered).toHaveLength(8)
    expect(f.delivered.slice(4).every(t => t.includes('495元') && !t.includes('符合硬约束'))).toBe(true)
    const summary = JSON.parse(inputs.at(-1)!)
    expect(summary.calculated).toContain('95元')
    expect(JSON.stringify(summary.contributions)).not.toContain('405元')
    await f.request({ action: 'summarize', id, revision: 1, reviewId: before.reviewId })
    await expect.poll(async () => (await status()).summary).toBe(fresh)
    expect((await status()).warnings).toEqual([])
    expect(f.delivered).toHaveLength(8)
  } finally {
    f.service.dispose()
  }
}, 30000)

it('keeps contradicted seat counts and clock ranges visible but out of direct-split summaries', async () => {
  const f = officeFixture()
  const host = f.account.officeHostedRequest
  const inputs: string[] = []
  let answer = ''
  f.account.officeHostedRequest = async (path, signal, body, id) => {
    if (path === 'catalog') return host(path, signal, body, id)
    const input: string = JSON.parse(body!).messages.at(-1).content
    inputs.push(input)
    const content = input.startsWith('{"task"') ? '已核对' : answer
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Job = { id: string; summary?: string; parts: { answer?: string; calculationNote?: string }[] }
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const run = async (text: string, wrong: string, expected: string) => {
      answer = wrong
      const { plan } = (await f.request({
        action: 'plan', text, version, mode: 'split', auto: true, members: ['reader', 'u0'], target: '*',
      })).body
      const { id } = plan as Job
      expect((await f.request({ action: 'send', id })).status).toBe(200)
      const current = async () => ((await f.request({ action: 'status' })).body.jobs as Job[]).find(j => j.id === id)
      await expect.poll(async () => (await current())?.summary, { timeout: 10000 }).toBe('已核对')
      const parts = (await current())!.parts
      expect(parts[0]!.answer).toBe(wrong)
      expect(parts[0]!.calculationNote).toContain(expected)
      expect(parts[1]!.calculationNote).toBeUndefined()
      const summary = JSON.parse(inputs.at(-1)!)
      expect(summary.contributions[0].answer).not.toContain(wrong)
      expect(summary.contributions[1].answer).toBe(parts[1]!.answer)
    }
    await run('共有83人，每辆最多载22人，每辆租金650元，预算上限2800元。', '4辆，余6座，2600元。', '剩余容量5人')
    await run('培训13:40开始，总时长35分钟，最后8分钟答疑。请列培训时间段和答疑时间段。', '答疑时间段：14:15-14:23', '14:07–14:15')
    expect(f.delivered).toHaveLength(2)
    expect(f.delivered[1]).toContain('培训时间段：13:40–14:15')
    expect(f.delivered[1]).toContain('答疑时间段：14:07–14:15')
    await run('整理周一例会的议程与负责人。', '进展0-5分钟，风险5-12分钟，决策12-20分钟。每段时长6.67分钟。', '每段 6.67 分钟')
    expect(f.delivered[2]).toContain('负责人')
    expect(f.delivered[2]).not.toContain('只复算用户指定的总时长')
  } finally {
    f.service.dispose()
  }
}, 25000)

it('matches exact single-purpose roles without moving recipients or replacing manual assignments', async () => {
  const f = officeFixture([
    { name: '松涛', owner: '日程协调席' },
    { name: '松涛', owner: '成本核算席' },
  ])
  type Plan = { id: string; parts: { id: string; agent: { id: string }; brief: string }[] }
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const preview = async (text: string, mode: string) => {
      const { plan } = (await f.request({ action: 'plan', target: '*', text, version, mode })).body
      return plan as Plan
    }
    const agenda = await preview('请列出20分钟的分享会议程，最后留5分钟答疑。', 'meeting')
    expect(agenda.parts[1]!.brief).toContain('给出可用的时间表')
    const text = '共计57件展品，每箱最多装8件，每箱成本45元，预算为360元。列最少箱数、余量、总费用和余额。'
    const { id, parts } = await preview(text, 'split')
    const members = ['reader', 'u0', 'u1']
    expect(parts.map(p => p.agent.id)).toEqual(members)
    expect(parts[1]!.brief).toContain('算出余量')
    expect(parts[2]!.brief).toContain('独立复算最低成本')
    expect((await preview(text, 'same')).parts.every(p => !p.brief)).toBe(true)
    expect(f.delivered).toEqual([])
    const briefs = parts.map((part, i) => ({ id: part.id, text: ['先算箱数', '改为算预算', '改为算余量'][i]! }))
    const reply = await f.request({ action: 'send', id, briefs, members })
    expect(reply.status).toBe(200)
    const [job] = reply.body.jobs as Plan[]
    expect(job!.parts.map(p => p.agent.id)).toEqual(members)
    expect(job!.parts.map(p => p.brief)).toEqual(briefs.map(b => b.text))
  } finally {
    f.service.dispose()
  }
})

it('keeps decision items in an agenda, shares its overall time and points competing meetings to the sidebar', async () => {
  const f = officeFixture([{ name: '晨光', owner: '日程协调席' }])
  const first = 'session-00000000-0000-4000-8000-000000000001'
  const second = 'session-00000000-0000-4000-8000-000000000002'
  const text = '请一起安排周五上午九点开始的产品例会。总长 30 分钟，进展 10 分钟、风险 8 分钟、决策 12 分钟。请核对每段起止时间并列出议程。'
  const digest = '会议要点：周五上午9:00-9:30，总时长30分钟。进展段9:00-9:10（10分钟），风险段9:10-9:18（8分钟），决策段9:18-9:30（12分钟）。各段时长精确匹配，起止连续，无重叠。'
  const host = f.account.officeHostedRequest
  f.account.officeHostedRequest = async (path, signal, body, id) => {
    if (path === 'catalog') return host(path, signal, body, id)
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content: digest } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Plan = { id: string; parts: { brief: string }[] }
  type Job = { summary?: string; minutes?: string; minutesError?: string; warnings?: string[] }
  try {
    f.holdReplies()
    const { version } = (await f.request({ action: 'attach' })).body
    const next = async (officeSession: string) => {
      const { plan } = (await f.request({
        action: 'plan', target: '*', members: ['u0', 'u1'], mode: 'meeting', auto: true, text, version, officeSession,
      })).body
      return plan as Plan
    }
    const a = await next(first)
    const b = await next(second)
    expect(a.parts[0]!.brief).toContain('给出可用的时间表')
    expect(a.parts[1]!.brief).toContain('复算')
    expect(f.delivered).toEqual([])
    const run = (plan: Plan, officeSession: string) =>
      f.request({ action: 'send', id: plan.id, officeSession, approveMeeting: true })
    expect((await run(a, first)).status).toBe(200)
    const blocked = await run(b, second)
    expect(blocked.status).toBe(409)
    expect(JSON.stringify(blocked.body)).toContain('左侧栏')
    f.releaseReplies()
    const status = async () => ((await f.request({ action: 'status' })).body.jobs as Job[])[0]!
    await expect.poll(async () => (await status()).summary, { timeout: 12000 }).toBe(digest)
    const job = await status()
    expect(job.minutesError).toBeFalsy()
    expect(job.minutes).toBe(digest)
    expect(job.warnings).toEqual([])
    expect(f.delivered.filter(message => message.includes(digest))).toHaveLength(2)
    expect(f.delivered).toHaveLength(4)
    expect(f.delivered.every(message => message.includes('按原始条件核算') && message.includes('09:10–09:18'))).toBe(true)
    expect(f.delivered.every(message => message.includes('不引用其他私聊或会议内容'))).toBe(true)
  } finally {
    f.service.dispose()
  }
}, 20000)

it('separates scheduling and cost work and keeps an incorrect full-event range out of shared minutes', async () => {
  const f = officeFixture()
  const text = '内部分享会16:00开始，时长20分钟，最后5分钟答疑。4组，每组6人，每人1瓶水，每瓶3元，预算80元。请只列活动时间段、答疑时间段、瓶数、总费用和预算余额。'
  const old = '活动时间段：16:00–16:15，答疑时间段：16:15–16:20。24瓶，费用72元，预算余额8元。'
  const correct = old.replace('16:00–16:15', '16:00–16:20')
  const host = f.account.officeHostedRequest
  const inputs: string[] = []
  f.account.officeHostedRequest = async (path, signal, body, id) => {
    if (path === 'catalog') return host(path, signal, body, id)
    const input: string = JSON.parse(body!).messages.at(-1).content
    inputs.push(input)
    const payload = JSON.parse(input)
    const content = payload.issues ? correct : old
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Job = { summary?: string; minutes?: string; minutesError?: string; warnings?: string[]; reviewId?: string }
  const status = async () => ((await f.request({ action: 'status' })).body.jobs as Job[])[0]!
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const members = ['u0', 'u1']
    const { plan } = (await f.request({
      action: 'plan', mode: 'meeting', target: '*', members, auto: true, text, version,
    })).body
    const { id, parts } = plan as { id: string; parts: { brief: string }[] }
    expect(parts).toHaveLength(2)
    expect(parts[0]!.brief).toContain('整场')
    expect(parts[1]!.brief).toContain('总费用')
    expect(f.delivered).toEqual([])
    expect((await f.request({ action: 'send', id, approveMeeting: true })).status).toBe(200)
    await expect.poll(async () => (await status()).summary, { timeout: 12000 }).toBe(old)
    const draft = await status()
    expect(draft.minutes).toBeFalsy()
    expect(draft.minutesError).toContain('时间有冲突')
    expect(draft.warnings?.join()).toContain('16:00–16:20')
    expect(f.delivered).toHaveLength(4)
    expect(f.delivered.every(message => !message.includes('16:00–16:15'))).toBe(true)
    expect(JSON.parse(inputs[0]!).calculated).toContain('16:15–16:20')
    await f.request({ action: 'summarize', id, revision: 0, reviewId: draft.reviewId })
    await expect.poll(async () => (await status()).summary).toBe(correct)
    expect((await status()).warnings).toEqual([])
    expect(f.delivered).toHaveLength(4)
  } finally {
    f.service.dispose()
  }
}, 30000)

it('rechecks E Fund membership before sharing minutes even if a contact is still available elsewhere', async () => {
  const f = officeFixture()
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    f.holdReplies()
    const { plan } = (await f.request({
      action: 'plan', mode: 'meeting', version, target: '*', text: '整理培训议程',
    })).body
    const { id } = plan as { id: string }
    await f.request({ action: 'send', id, approveMeeting: true })
    await expect.poll(() => f.delivered.length).toBe(2)
    f.people[0]!.organizationIds = ['outside']
    f.releaseReplies()
    await expect.poll(() => f.delivered.length, { timeout: 10000 }).toBe(3)
    const result = (await f.request({ action: 'status' })).body
    expect(result.version).not.toBe(version)
    expect((result.agents as Identity[]).map(a => a.id)).toEqual(['reader', 'u1'])
    expect(result.jobs).toMatchObject([{
      round: 'work',
      parts: [{}, { agent: { id: 'u0' }, status: 'failed' }, { agent: { id: 'u1' } }],
    }])
    expect(f.delivered.filter(t => t.includes('【会后分工】'))).toEqual([expect.stringContaining('分工 3/3')])
    expect(f.delivered.at(-1)).toContain('确认讨论要点')
    expect((await f.request({ action: 'plan', version: result.version, target: 'u0', text: '联系' })).status)
      .toBeGreaterThanOrEqual(400)
  } finally {
    f.service.dispose()
  }
}, 16000)

it('keeps the new time and place in shared minutes when the host also withdraws the old plan', async () => {
  const f = officeFixture()
  const previous = '周四上午10点在三楼阅览室参加读书会。'
  const updated = '请大家周五下午3点在二楼会议室参加读书会。'
  const host = f.account.officeHostedRequest
  let content = previous
  f.account.officeHostedRequest = async (path, signal, body, key) => {
    if (path === 'catalog') return host(path, signal, body, key)
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Job = { minutes?: string; summary?: string; warnings?: string[]; past?: Job[] }
  const current = async () => ((await f.request({ action: 'status' })).body.jobs as Job[])[0]!
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const { plan } = (await f.request({ action: 'plan', target: '*', auto: true, mode: 'meeting', version,
      text: '请为周四读书会拟一条提醒。时间为上午10点，地点为三楼阅览室。只给通知正文。' })).body
    const { id } = plan as { id: string }
    expect((await f.request({ action: 'send', id, approveMeeting: true })).status).toBe(200)
    await expect.poll(async () => (await current()).summary, { timeout: 13000 }).toBe(previous)
    content = updated
    const amended = await f.request({ action: 'feedback', id, approveMeeting: true, version,
      revision: 0, request: crypto.randomUUID(), text: '改为周五下午3点在二楼会议室。保留读书会，删除原来时间和地点。' })
    expect(amended.status).toBe(200)
    await expect.poll(async () => (await current()).summary, { timeout: 13000 }).toBe(updated)
    const revised = await current()
    expect(revised.warnings).toEqual([])
    expect(revised.minutes).toBe(updated)
    expect(revised.past?.[0]?.summary).toBe(previous)
    expect(f.delivered.slice(-2).every(text => text.includes(updated))).toBe(true)
  } finally {
    f.service.dispose()
  }
}, 32000)

it('keeps unconfirmed meeting details out of the shared brief and gives notice writing its own seat', async () => {
  const f = officeFixture()
  const text = '18人参加分享会，每人一份23.5元茶点，总预算400元。请核算总价和差额，拟一句通知。'
  const invalid = '请大家明天14:00到三楼参加分享会。总预算423元。'
  const valid = '茶点合计423元，预算缺口23元。\n请大家参加分享会。'
  const host = f.account.officeHostedRequest
  const inputs: string[] = []
  f.account.officeHostedRequest = async (path, signal, body, key) => {
    if (path === 'catalog') return host(path, signal, body, key)
    const input: string = JSON.parse(body!).messages.at(-1).content
    inputs.push(input)
    const content = JSON.parse(input).issues ? valid : invalid
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n')
  }
  type Job = { summary?: string; minutes?: string; minutesError?: string; warnings?: string[]; reviewId?: string }
  const status = async () => ((await f.request({ action: 'status' })).body.jobs as Job[])[0]!
  try {
    const { version } = (await f.request({ action: 'attach' })).body
    const { plan } = (await f.request({
      action: 'plan', mode: 'meeting', members: ['u0','u1'], version, target: '*', text, auto: true,
    })).body
    const { id, parts } = plan as { id: string; parts: { brief: string }[] }
    expect(parts[0]!.brief).toContain('通知')
    expect(parts[1]!.brief).toContain('核算')
    await f.request({ action: 'send', id, approveMeeting: true })
    await expect.poll(async () => (await status()).summary, { timeout: 12000 }).toBe(invalid)
    const draft = await status()
    expect(draft.minutes).toBeFalsy()
    expect(draft.minutesError).toContain('未确认')
    expect(draft.warnings?.join()).toContain('时间和地点')
    expect(JSON.parse(inputs[0]!).calculated).toContain('缺口23元')
    expect(f.delivered).toHaveLength(4)
    expect(f.delivered.join('')).not.toMatch(/14:00|三楼/)
    await f.request({ action: 'summarize', id, revision: 0, reviewId: draft.reviewId })
    await expect.poll(async () => (await status()).summary).toBe(valid)
    expect(JSON.parse(inputs.at(-1)!).draft).not.toMatch(/14:00|三楼/)
    expect((await status()).warnings).toEqual([])
    expect(f.delivered).toHaveLength(4)
  } finally {
    f.service.dispose()
  }
}, 30000)
