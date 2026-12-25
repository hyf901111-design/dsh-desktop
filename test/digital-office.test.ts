import { expect, it } from 'vitest'
import { officeFixture } from './digital-office-fixture'
import { OfficeDrafts } from '../src/preload/app-factory/digital-office'

it('keeps the selected group with the draft and never expands it on remount or a delayed send', () => {
  const drafts = new OfficeDrafts()
  function read(version = 'v1') {
    const snapshot = { version, agents: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], unsent: undefined, unsentMembers: undefined }
    drafts.bind(snapshot, true)
    return snapshot
  }
  read()
  const members = ['a', 'c']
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
