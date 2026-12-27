import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { digitalEfundAppId, troyAppId } from '../src/shared/builtin-workspace-apps'
import { OfficeSessions } from '../src/preload/app-factory/digital-office'
import { savedReadAloud, saveReadAloud, savedVoice, saveVoice, setTwinVoiceStorage } from '../src/preload/twin-voice'
import { officeFixture } from './digital-office-fixture'

type Task = {
  id:string; text:string; parts:{id:string;answer?:string;status:string}[]; round?:string
  paused?:boolean; minutes?:string; summary?:string; interventions?:unknown[]; past?:{summary?:string}[]
}
const id = () => 'session-' + randomUUID()
function laboratory() {
  const root = mkdtempSync(join(tmpdir(), 'office-restart-'))
  const open = () => new FactoryProjectStore(root)
  let db = open()
  const link = () => officeFixture([], undefined, () => db.office)
  let client = link()
  const bind = (sessionId: string, owner = 'fixture', app = digitalEfundAppId) =>
    db.request('bindConversation',owner,app,{sessionId,scope:'published'})
  return {
    bind,
    get client() { return client },
    async start(officeSession: string) {
      const reply = await client.request({ action: 'attach', officeSession })
      expect(reply.status).toBe(200)
      return reply.body
    },
    async rows() {
      const reply = await client.request({ action:'sidebar' })
      expect(reply.status).toBe(200)
      return reply.body.rows as {id:string; title:string; status?:string}[]
    },
    restart() {
      const history = client.history
      client.service.dispose()
      db.close()
      db = open()
      client = link()
      client.history.push(...history)
    },
    close() {
      client.service.dispose()
      db.close()
      rmSync(root, { recursive:true,force:true })
    }
  }
}

it('protects unsaved town drafts even when the editor is parked in a different venue', () => {
  const sessions=new OfficeSessions()
  const first=id(), second=id()
  const show=(venue:string) => sessions.project({version:venue,venue,agents:[],jobs:[],selfId:'me'},first,true)
  show('office')
  expect(sessions.hasLocalContent(first)).toBe(false)
  sessions.forSession(first).write('@broadcast','尚未保存')
  expect(sessions.hasLocalContent(first)).toBe(true)
  show('theater')
  expect(sessions.hasLocalContent(first)).toBe(true)
  expect(sessions.hasLocalContent(second)).toBe(false)
  show('office')
  sessions.forSession(first).write('@broadcast','')
  expect(sessions.hasLocalContent(first)).toBe(false)
})

it('only marks a verified unused town session empty, even before its first visit or after restarting', async () => {
  const lab = laboratory(), blank=id(), foreign=id(), otherApp=id()
  const empty = async (officeSession:string) => (await lab.client.request({action:'session-empty',officeSession})).body.empty
  try {
    lab.bind(blank)
    lab.bind(foreign,'other')
    lab.bind(otherApp,'fixture',troyAppId)
    expect(await empty(blank)).toBe(true)
    for (const scope of [id(), 'invalid', foreign, otherApp]) expect(await empty(scope)).toBe(false)
    expect(await lab.rows()).toHaveLength(0)
    const {version}=await lab.start(blank)
    expect(await empty(blank)).toBe(true)
    const write=async (version:unknown,texts:string[][]) => {
      const reply=await lab.client.request({action:'save-draft',officeSession:blank,version,draft:{texts,updatedAt:Date.now()}})
      expect(reply.status).toBe(200)
    }
    await write(version,[['@broadcast','先写一半']])
    lab.restart()
    expect(await empty(blank)).toBe(false)
    await write((await lab.start(blank)).version,[])
    expect(await empty(blank)).toBe(true)
  } finally { lab.close() }
})

it('restores native office rows before opening the office, then the right drafts, jobs and personal context', async () => {
  const lab = laboratory()
  const one = id(), two = id(), blank = id()
  try {
    lab.bind(one)
    lab.bind(two)
    lab.bind(blank)
    const {version} = await lab.start(one)
    const original = '核对项目进度'
    const ask = async (officeSession: string, version: unknown, text: string) => {
      const request = { officeSession, version, target:'reader', text }
      const plan = (await lab.client.request({...request, action:'plan', mode:'same'})).body.plan as {id:string}
      expect((await lab.client.request({...request,action:'whisper',id:plan.id})).status).toBe(200)
    }
    await ask(one,version,original)
    await expect.poll(async () => (await lab.client.request({action:'status',officeSession:one})).body.jobs).toMatchObject([
      {text:original,parts:[{answer:'已收到，请继续。'}]}
    ])
    const drafts = (texts: string[][]) => ({texts, updatedAt:Date.now()})
    const write = (officeSession:string, texts: string[][]) =>
      lab.client.request({action:'save-draft',officeSession,version,draft:drafts(texts)})
    const unsent = [['*','讨论明天的会议'],['reader','个人问题'],['@broadcast','仅供知悉']]
    expect((await write(one,unsent)).status).toBe(200)
    await lab.start(two)
    expect((await write(two,[['*','第二个会话']])).status).toBe(200)
    await lab.start(blank)
    const pending = (await lab.client.request({action:'plan',officeSession:two,version,target:'*',text:'未确认'})).body.plan as {id:string}
    lab.restart()
    const rows = await lab.rows()
    expect(lab.client.routes).toEqual([])
    expect(rows).toHaveLength(3)
    expect(rows).toContainEqual(expect.objectContaining({id:one,title:'与演练用户的数字分身的对话',status:'草稿'}))
    expect(rows).toContainEqual(expect.objectContaining({id:two,title:'新会话',status:'草稿'}))
    expect(rows).toContainEqual(expect.objectContaining({id:blank,title:'新会话'}))
    expect(JSON.stringify(rows)).not.toMatch(/核对项目|个人问题|第二个会话|仅供知悉|未确认/)
    const resumed = await lab.start(one)
    expect(resumed.version).not.toBe(version)
    const sessions = new OfficeSessions()
    const restored = sessions.project(resumed, one, true)
    expect(restored.unsent).toEqual(unsent)
    expect(JSON.stringify(restored)).not.toContain('第二个会话')
    expect(restored.jobs).toMatchObject([{text:original,parts:[{answer:'已收到，请继续。'}]}])
    expect((await write(one,[])).status).toBe(409)
    const next = await lab.start(two)
    expect(sessions.project(next,two,true).unsent).toEqual([['*','第二个会话']])
    expect(sessions.project(next,two,true).jobs).toHaveLength(0)
    expect((await lab.client.request({officeSession:two,action:'send',id:pending.id})).status).toBe(409)
    expect(lab.client.hosted).toEqual([])
    expect(lab.client.delivered).toEqual([])
    await ask(one,resumed.version,'继续核对')
    await expect.poll(()=>JSON.stringify(lab.client.inference)).toContain(original)
    await ask(two,resumed.version,'另外一个问题')
    await expect.poll(()=>lab.client.inference.length).toBe(2)
    expect(JSON.stringify(lab.client.inference[1])).not.toContain(original)
  } finally { lab.close() }
})

it('resumes a meeting after restart from the saved inbox cursor without replaying accepted questions',async()=>{
  const lab = laboratory(), officeSession = id()
  try {
    lab.bind(officeSession)
    const {version} = await lab.start(officeSession)
    const request = (data:object) => lab.client.request({officeSession,...data})
    const current = async () => ((await request({action:'status'})).body.jobs as Task[])[0]!
    const {plan} = (await request({action:'plan',version,target:'*',text:'讨论排期',mode:'meeting',auto:true})).body
    const jobId = (plan as Task).id
    expect((await request({action:'send',id:jobId,approveMeeting:true})).status).toBe(200)
    await expect.poll(async () => (await current()).parts.map(p=>p.status)).toEqual(['answered','waiting','waiting'])
    expect(lab.client.delivered).toHaveLength(2)
    const note = {id:jobId,revision:0,text:'先核实开始时间',edits:[{agent:'u0',brief:'只核对开始时间'}]}
    await request({action:'save-draft',version,draft:{texts:[],note}})
    lab.restart()
    const resumed = await lab.start(officeSession)
    const sessions = new OfficeSessions()
    sessions.project(resumed,officeSession,true)
    expect(sessions.forSession(officeSession).noteFor(await current())).toEqual(note)
    expect((await current()).paused).toBe(true)
    await expect.poll(async () => (await current()).parts.filter(p=>p.answer).length,{timeout:7000}).toBe(3)
    expect(lab.client.delivered).toEqual([])
    expect(lab.client.hosted).toEqual([])
    const resume = { id:jobId,action:'resume',round:'discussion',revision:0,version:resumed.version,
      received:(await current()).parts.map(p=>p.id) }
    expect((await request(resume)).status).toBe(200)
    expect((await request(resume)).status).toBe(409)
    await expect.poll(async () => (await current()).summary,{timeout:9000}).toBeTruthy()
    expect(lab.client.delivered).toHaveLength(2)
    expect(lab.client.delivered.every(body=>body.startsWith('【会后分工】'))).toBe(true)
    const complete = await current()
    lab.restart()
    const saved = await lab.start(officeSession)
    expect((saved.jobs as Task[])[0]).toMatchObject({summary:complete.summary,minutes:complete.minutes,round:'work'})
    expect(lab.client.hosted).toEqual([])
    expect(lab.client.delivered).toEqual([])
    expect((await request({action:'feedback',version:saved.version,id:jobId,request:randomUUID(),
      revision:0,text:'将时间改到下午',edits:[],approveMeeting:true})).status).toBe(200)
    expect((await current()).interventions).toHaveLength(1)
    expect((await current()).past?.[0]?.summary).toEqual(complete.summary)
  } finally { lab.close() }
},25000)

it('denies foreign, unbound and non-office sessions, including drafts written after a sign-in change', async () => {
  const lab = laboratory()
  try {
    const own = id(), foreign = id(), other = id()
    lab.bind(own)
    lab.bind(foreign,'elsewhere')
    lab.bind(other,'fixture',troyAppId)
    const {version} = await lab.start(own)
    for (const officeSession of [foreign,other,'',id()]) {
      expect((await lab.client.request({action:'attach',officeSession})).status).toBeGreaterThanOrEqual(400)
    }
    expect((await lab.rows()).map(row=>row.id)).toEqual([own])
    lab.client.switch()
    expect((await lab.client.request({action:'save-draft',officeSession:own,version,draft:{texts:[['reader','跨账户']]}})).status).toBe(401)
    lab.client.account.authenticated=false
    expect((await lab.client.request({action:'sidebar'})).status).toBe(401)
  } finally { lab.close() }
})

it('keeps long histories and removes the submitted draft even if the renderer has already closed', async () => {
  const lab = laboratory(), officeSession = id()
  try {
    lab.bind(officeSession)
    const {version} = await lab.start(officeSession)
    const request = (data:object) => lab.client.request({officeSession,version,...data})
    const draft = {texts:[['reader','第 0 条'],['*','不要自动发送']]}
    await request({action:'save-draft',draft})
    for (let i = 0; i < 65; i++) {
      const turn = {text:'第 '+i+' 条',target:'reader'}
      const plan = (await request({...turn,action:'plan'})).body.plan as Task
      expect((await request({...turn,action:'whisper',id:plan.id})).status).toBe(200)
      await expect.poll(async () => ((await request({action:'status'})).body.jobs as Task[]).at(-1)?.parts[0]?.answer,
        {interval:2}).toBeTruthy()
    }
    lab.restart()
    const snapshot = await lab.start(officeSession)
    expect(snapshot.jobs).toHaveLength(65)
    expect((snapshot.jobs as Task[])[0]!.text).toBe('第 0 条')
    expect((snapshot.jobs as Task[])[64]!.text).toBe('第 64 条')
    expect(snapshot.savedDraft).toMatchObject({texts:[['*','不要自动发送']]})
    expect(JSON.stringify(snapshot.savedDraft)).not.toMatch(/authorization|persona|token|第 0 条/i)
    expect(lab.client.hosted).toHaveLength(0)
  } finally { lab.close() }
},20000)

it('keeps a local voice and mute setting across renderer ports, restarts, and unrelated saves', () => {
  const root = mkdtempSync(join(tmpdir(), 'twin-audio-restart-'))
  let db = new FactoryProjectStore(root)
  const first = new EventTarget() as Window
  const next = new EventTarget() as Window
  try {
    setTwinVoiceStorage((id, change) => db.office.audio(id, change))
    expect(savedVoice('self', first)).toBe('auto')
    expect(savedReadAloud('self', first)).toBe(true)
    expect(saveReadAloud('self', false, first)).toBe(true)
    saveVoice('self', 'female-light', first)
    saveVoice('other', 'male-clear', first)
    db.close()
    db = new FactoryProjectStore(root)
    expect(savedVoice('self', next)).toBe('female-light')
    expect(savedReadAloud('self', next)).toBe(false)
    expect(savedVoice('other', next)).toBe('male-clear')
    expect(savedReadAloud('other', next)).toBe(true)
    expect(db.office.audio('self', {voice:'constructor'})).toBeNull()
    expect(db.office.audio('self', {voice:'auto',readAloud:true})).toBeNull()
    expect(db.office.audio('self', {readAloud:1})).toBeNull()
    expect(db.office.audio('self')).toEqual({voice:'female-light',readAloud:false})
    expect(db.office.audio('')).toBeNull()
    expect(saveReadAloud('self', true, next)).toBe(true)
    expect(savedVoice('self', next)).toBe('female-light')
    setTwinVoiceStorage(()=>null)
    expect(savedReadAloud('self', next)).toBe(false)
    expect(()=>saveVoice('self', 'auto', next)).toThrow('无法保存音色')
  } finally {
    setTwinVoiceStorage()
    db.close()
    rmSync(root,{recursive:true,force:true})
  }
})
