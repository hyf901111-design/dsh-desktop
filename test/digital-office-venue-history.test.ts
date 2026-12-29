import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it } from 'vitest'
import { venuePlans, type VenueId } from '../packages/digital-efund/tools/seating.mjs'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { OfficeSessions } from '../src/preload/app-factory/digital-office'
import { projectDigitalOfficeSessions } from '../scripts/lib/digital-office-sidebar.mjs'
import { digitalEfundAppId } from '../src/shared/builtin-workspace-apps'
import { officeFixture } from './digital-office-fixture'

const venues: VenueId[] = ['office','mcdonalds','theater','library']
const newSession = () => 'session-' + randomUUID()
const names = {office:'富凯白板', mcdonalds:'餐厅菜单', theater:'剧院排片', library:'馆藏索引'}

function setup(follow = false, members = ['reader','u0','u1'], allowed = venues, theaters?: {org:string; area:string}[]) {
  const presence = {venue:'office' as VenueId, revision:0, allowed, theaters, theaterOrg:undefined as string | undefined}
  const root = mkdtempSync(join(tmpdir(), 'venue-history-'))
  const officeSession = newSession()
  let db = new FactoryProjectStore(root)
  const bind = (id:string) => db.request('bindConversation','fixture',digitalEfundAppId,{sessionId:id,scope:'published'})
  bind(officeSession)
  const posts: { text:string; officeThread?:string }[] = []
  const create = () => {
    const f = officeFixture([],undefined,()=>db.office)
    const native = f.account.messagingRequest.bind(f.account)
    f.account.messagingRequest = async (path,init) => {
      if (follow && path === '/digital-office/presence') {
        const data = JSON.parse(String(init.body))
        expect(data.revision).toBe(presence.revision)
        presence.theaterOrg = new Headers(init.headers).get('x-ework-organization') ?? undefined
        presence.venue = data.venue
        presence.revision++
        return Response.json(presence)
      }
      const result = await native(path,init)
      if (path==='/digital-office/messages') posts.push(JSON.parse(String(init.body)))
      if (path!=='/directory') return result
      const venue = (new Headers(init.headers).get('x-ework-digital-venue') ?? 'office') as VenueId
      const {layout,automaticDesks:seats} = venuePlans[venue]
      // Deliberately reuse the same account, organization, area and contacts.
      const directory = await result.json()
      // A directory with two memberships always offers a choice in production.
      if (!theaters) directory.organizations = directory.organizations.slice(0,1)
      else directory.contacts.find((p:{id:string}) => p.id === 'u1').organizationIds = ['second']
      return Response.json({...directory,digitalOffice:{
        id:'main',name:'主办公区',organizationId:'same',layout,
        theaterOrg:new Headers(init.headers).get('x-ework-organization') ?? undefined,
        ...(follow && {presence}),
        seats:members.map((userId,i)=>({userId,floor:1,deskId:seats[i]}))
          .filter(s=>!follow || s.userId!=='reader' || presence.venue===venue),
      }})
    }
    return f
  }
  let f = create()
  const call = (data:object) => f.request({officeSession,...data})
  const ok = async (data:object) => {
    const {status,body} = await call(data)
    expect(status, String(body.error ?? '')).toBe(200)
    return body
  }
  const attach = (venue:VenueId,id=officeSession) => ok({action:'attach',venue,officeSession:id})
  const visit = (venue:VenueId) => ok({action:'refresh',venue})
  const plan = async (version:unknown,text:string,other:object={}) =>
    (await ok({action:'plan',source:'team',target:'*',mode:'auto',version,text,...other})).plan as {id:string}
  const say = async (version:unknown,text:string,other:object={}) =>
    ok({action:'send',id:(await plan(version,text,other)).id})
  return {
    call,ok,plan,say,attach,visit,posts,officeSession,root,bind,
    get f(){return f}, get store(){return db.office},
    restart(){
      const history=f.history
      f.service.dispose()
      db.close()
      db=new FactoryProjectStore(root)
      f=create()
      f.history.push(...history)
    },
    close(){ f.service.dispose(); db.close(); rmSync(root,{recursive:true,force:true}) },
  }
}

it('opens a shared theater only for the active profile and mounted theater session', async () => {
  const l = setup(true)
  const scope = () => l.f.service.theaterScope('fixture', l.officeSession)
  try {
    await l.attach('office')
    expect(scope()).toBeUndefined()
    await l.ok({action:'enter-venue', venue:'theater'})
    expect(scope()).toMatchObject({org:'same', area:'main'})
    expect(l.f.service.theaterScope('other', l.officeSession)).toBeUndefined()
    expect(l.f.service.theaterScope('fixture', newSession())).toBeUndefined()
    await l.ok({action:'enter-venue', venue:'library'})
    expect(scope()).toBeUndefined()
    await l.ok({action:'enter-venue', venue:'theater'})
    expect(scope()).toMatchObject({org:'same', area:'main'})
    l.restart()
    expect(scope()).toBeUndefined()
  } finally { l.close() }
})

it('isolates both theater casts, drafts, titles and messages under one native session, including after restart',async()=>{
  const l=setup(true, ['reader','u0','u1'],venues,[{org:'same',area:'main'},{org:'second',area:'main'}])
  const enter=(theaterOrg:string)=>l.ok({action:'enter-venue',venue:'theater',theaterOrg,nativeSidebar:true})
  try {
    await l.attach('office')
    const first=await enter('same')
    expect(first.agents).toMatchObject([{id:'reader'},{id:'u0'}])
    await l.ok({action:'post',version:first.version,text:'第一场内容'})
    await l.ok({action:'save-draft',version:first.version,draft:{texts:[['@broadcast','第一场草稿']]}})
    const other=await enter('second')
    expect(other.version).not.toBe(first.version)
    expect(other.agents).toMatchObject([{id:'reader'},{id:'u1'}])
    expect(other.jobs).toEqual([])
    expect(other.savedDraft).toMatchObject({texts:[]})
    expect(JSON.stringify(other.rows)).not.toContain('第一场')
    expect((await l.call({action:'save-draft',version:first.version,draft:{texts:[['*','迟到的输入']]}})).status).toBe(409)
    await l.ok({action:'save-draft',version:other.version,draft:{texts:[['@broadcast','第二场草稿']]}})
    for(const restarting of [false,true]){
      if(restarting){l.restart();await l.attach('office')}
      const again=await enter('same')
      expect(again.savedDraft).toMatchObject({texts:[['@broadcast','第一场草稿']]})
      expect(again.jobs).toMatchObject([{text:'第一场内容'}])
      const second=await enter('second')
      expect(second.savedDraft).toMatchObject({texts:[['@broadcast','第二场草稿']]})
      expect(JSON.stringify(second)).not.toContain('第一场')
      expect(l.f.service.theaterScope('fixture',l.officeSession)).toMatchObject({org:'second'})
    }
  } finally { l.close() }
})

it('binds the stage to one chosen membership, even without a visible twin or assigned seat', async () => {
  const rooms = [{org:'same',area:'main'}, {org:'second',area:'annex'}]
  const l = setup(true, [], venues, rooms)
  try {
    const attached = await l.attach('office')
    expect(attached.presence).toMatchObject({theaters:[{name:'易方达'}, {name:'第二组织'}]})
    for (const theaterOrg of [undefined, 'unrelated', 'second/annex']) {
      expect((await l.call({action:'enter-venue', venue:'theater', theaterOrg})).status).toBe(403)
    }
    for (const {org,area} of rooms) {
      await l.ok({action:'enter-venue', venue:'theater', theaterOrg:org})
      expect(l.f.service.theaterScope('fixture', l.officeSession)).toMatchObject({org,area})
    }
    rooms[1] = {org:'foreign',area:'annex'}
    expect((await l.call({action:'refresh', venue:'theater'})).status).toBe(401)
    expect(l.f.service.theaterScope('fixture', l.officeSession)).toBeUndefined()
  } finally { l.close() }
})

it.each([false,true])('keeps the local player without shared admission (presence supported: %s)', async (managed) => {
  const l = setup(managed, ['reader'], ['office'])
  try {
    await l.attach('office')
    await l.ok({action:'enter-venue', venue:'theater'})
    expect(l.f.service.theaterScope('fixture', l.officeSession)).toMatchObject({org:'private:reader', area:'private'})
    expect(l.posts).toEqual([])
  } finally { l.close() }
})

it('keeps a solo greeting in the library session after restart without ever dispatching it to a peer',async()=>{
  const members = ['reader']
  const l = setup(false,members)
  try {
    const state = await l.attach('library')
    const text = '大家好'
    const result = await l.ok({action:'post',version:state.version,fromVenue:'library',text})
    expect(result.posted).toMatchObject({text})
    expect(result.jobs).toMatchObject([{text,intent:'broadcast',parts:[],auto:false}])
    expect(l.f.hosted).toEqual([])
    expect(l.posts).toEqual([])
    members.push('u0')
    l.restart()
    const again = await l.attach('library')
    expect(again.jobs).toMatchObject([{text,intent:'broadcast',parts:[]}])
    expect(again.rows).toMatchObject([{title:text}])
    expect((await l.visit('office')).jobs).toEqual([])
    expect(l.posts).toEqual([])
    expect(l.f.hosted).toEqual([])
  } finally { l.close() }
})

it('persists a random answer and a directed answer together, with only the explicit turn sent to chat',async()=>{
  const l=setup(false,['reader','u0'])
  try {
    const {version} = await l.attach('office')
    const post = (text:string) => l.ok({action:'post',version,text})
    const jobs = async () => (await l.ok({action:'status'})).jobs
    await post('有谁在这里？')
    await expect.poll(jobs).toMatchObject([{intent:'broadcast',parts:[{answer:'会议反馈 u0 · 第1条'}]}])
    expect(l.f.routes.some(path=>/history|assistant-chat|messages/.test(path))).toBe(false)
    await post('继续说说')
    await expect.poll(jobs).toMatchObject([{},{parts:[{status:'answered'}]}])
    expect(l.f.sceneTurns.at(-1)?.text).toContain('会议反馈 u0 · 第1条')
    await post('@小岚 继续说说')
    await expect.poll(jobs,{timeout:6000}).toMatchObject([{},{},{intent:'mention',parts:[{status:'answered'}]}])
    expect(l.posts.map(p=>p.text)).toEqual(['继续说说'])
    expect(l.f.history).toHaveLength(1)
    l.restart()
    const reader = await l.attach('office')
    expect(reader.jobs).toMatchObject([
      {text:'有谁在这里？',parts:[{answer:'会议反馈 u0 · 第1条'}]},
      {text:'继续说说',parts:[{answer:'会议反馈 u0 · 第2条'}]},
      {text:'@小岚 继续说说',parts:[{answer:'会议反馈 u0 · 第3条'}]},
    ])
    expect(l.f.sceneTurns).toEqual([])
    expect(l.posts).toHaveLength(1)
  } finally { l.close() }
},9000)

it('keeps an interrupted scene turn on disk without sending it to chat, consuming history or replaying it',async()=>{
  const l=setup(false,['reader','u1'])
  try {
    const {version} = await l.attach('library')
    l.f.holdReplies()
    await l.ok({action:'post',version,text:'午安'})
    await expect.poll(()=>l.f.sceneTurns.length).toBe(1)
    const original=l.f
    l.restart()
    original.releaseReplies()
    const restored=await l.attach('library')
    expect(restored.jobs).toMatchObject([{text:'午安',parts:[{status:'failed',error:expect.stringContaining('未自动重发')}]}])
    expect(l.f.routes.some(path=>/history|assistant-chat|messages|reply/.test(path))).toBe(false)
    expect(l.posts).toEqual([])
  } finally { l.close() }
})

it('keeps regular speech local on legacy gateways and never falls back to chat after an inference error',async()=>{
  const l=setup()
  try {
    const native=l.f.account.messagingRequest.bind(l.f.account)
    let legacy=true
    l.f.account.messagingRequest=async(path,init)=>{
      if(path==='/digital-office/reply') return Response.json({error:{code:'OFFICE_SPEAKER_UNAVAILABLE'}},{status:403})
      const response=await native(path,init)
      if (path!=='/directory'||!legacy) return response
      const {officeReplies:_,...old}=await response.json()
      return Response.json(old)
    }
    const {version}=await l.attach('office')
    const sent=await l.ok({action:'post',text:'大家好',version})
    expect(sent.jobs).toMatchObject([{text:'大家好',parts:[]}])
    legacy=false
    const next=await l.visit('office')
    await l.ok({action:'post',text:'下午好',version:next.version})
    await expect.poll(async()=>(await l.ok({action:'status'})).jobs)
      .toMatchObject([{},{text:'下午好',parts:[{status:'failed'}]}])
    expect(l.f.routes.some(path=>/history|assistant-chat|messages/.test(path))).toBe(false)
    expect(l.posts).toEqual([])
  } finally { l.close() }
})

it('keeps one native title through empty venues, delayed sidebar loads and restarts, without sharing messages', async () => {
  const l=setup()
  const first=l.officeSession, second=newSession(), blank=newSession()
  const snapshots:string[][]=[]
  const sessions=new OfficeSessions(()=>snapshots.push(JSON.parse(sessions.sidebarSnapshot).map((r:{title:string})=>r.title)))
  try {
    l.bind(second)
    l.bind(blank)
    const initial=await l.attach('office')
    await l.say(initial.version,'仅通知，第一次讨论')
    const next=await l.attach('office',second)
    await l.ok({action:'post',version:next.version,text:'仅通知，第二次讨论',officeSession:second})
    await l.attach('office',blank)
    await l.attach('theater',first)
    for (const officeSession of [first,second,blank])
      expect((await l.ok({action:'session-empty',officeSession})).empty).toBe(officeSession===blank)
    const attach=(venue:VenueId,officeSession=first)=>l.ok({action:'attach',venue,officeSession,nativeSidebar:true})
    const expected={ [first]:'仅通知，第一次讨论',[second]:'仅通知，第二次讨论',[blank]:'新会话' }
    const check=()=>{
      const rows=JSON.parse(sessions.sidebarSnapshot)
      expect(Object.fromEntries(rows.map((r:{id:string;title:string})=>[r.id,r.title]))).toEqual(expected)
      const native={byId:{[first]:{id:first,blank:true,title:'自定义标题'},[second]:{id:second,blank:true,title:'新会话'}}}
      expect(projectDigitalOfficeSessions(native,rows).byId[second]?.title).toBe(expected[second])
      expect(projectDigitalOfficeSessions(native,rows).byId[first]?.title).toBe('自定义标题')
    }
    for(const venue of ['theater','library','mcdonalds','office'] as const){
      const rows=(await l.ok({action:'sidebar',venue,nativeSidebar:true})).rows
      sessions.list(rows as Parameters<OfficeSessions['list']>[0],venue)
      check()
      const state=sessions.project(await attach(venue),first,true)
      expect(state).not.toHaveProperty('rows')
      if(venue!=='office')expect(JSON.stringify(state)).not.toMatch(/第一次讨论|第二次讨论/)
      sessions.list([],venue)
      check()
    }
    expect(snapshots.every(rows=>rows.length===3 && rows.filter(t=>t==='新会话').length===1)).toBe(true)
    l.restart()
    const restored=new OfficeSessions()
    restored.project(await attach('theater',second),second,true)
    expect(restored.label(second)?.title).toBe(expected[second])
    expect(restored.label(first)?.title).toBe(expected[first])
  } finally {l.close()}
})

it('keeps group messages, titles, unsent drafts and confirmed recipients in their venue across switches and restarts',async()=>{
  const l=setup()
  try {
    let state=await l.attach('office')
    const stale=await l.plan(state.version,'@小岚 尚未发出的计划')
    const versions = new Set()
    for(const venue of venues){
      if(venue!=='office') state=await l.visit(venue)
      versions.add(state.version)
      expect(state.jobs).toEqual([])
      expect(state.savedDraft).toMatchObject({texts:[]})
      expect(JSON.stringify(state.rows)).not.toMatch(/富凯白板|餐厅菜单|剧院排片|馆藏索引/)
      await l.say(state.version,'仅通知，'+names[venue])
      await l.ok({action:'save-draft',version:state.version,draft:{texts:[['*',names[venue]+'草稿'],['@broadcast',names[venue]+'广播草稿']]}})
    }
    expect(versions.size).toBe(venues.length)
    expect((await l.call({action:'send',id:stale.id})).status).toBe(409)
    for(const restart of [false,true]){
      if(restart)l.restart()
      for(const venue of venues){
        const again=await l.attach(venue)
        expect(again.jobs).toMatchObject([{text:'仅通知，'+names[venue]}])
        expect(again.savedDraft).toMatchObject({texts:[['*',names[venue]+'草稿'],['@broadcast',names[venue]+'广播草稿']]})
        expect(again.rows).toMatchObject([{title:'仅通知，'+names[venue],status:'草稿'}])
        for(const other of venues.filter(v=>v!==venue))expect(JSON.stringify(again)).not.toContain(names[other])
        expect((await l.ok({action:'sidebar',venue})).rows).toEqual(again.rows)
      }
    }
    expect(l.posts).toEqual([])
  } finally { l.close() }
})

it('limits automatic follow-ups and model history to the previous public post in this session and venue',async()=>{
  const l=setup()
  try {
    const {version}=await l.attach('office')
    await l.say(version,'仅通知，富凯白板')
    for(const [index,venue] of [...venues.slice(1),'office' as const].entries()) {
      const next=await l.visit(venue)
      await l.say(next.version,'@小岚 刚才的通知是什么？')
      await expect.poll(()=>l.posts.length).toBe(index+1)
      const sent=l.posts.at(-1)!
      expect(sent.text.includes('富凯白板')).toBe(venue==='office')
      expect(sent.officeThread).toBeTruthy()
      expect(sent.officeThread).not.toContain(l.officeSession)
    }
    expect(new Set(l.posts.map(p=>p.officeThread)).size).toBe(venues.length)
    l.restart()
    const restored=await l.attach('theater')
    expect(JSON.stringify(restored)).not.toContain('富凯白板')
    expect((await l.call({action:'refresh',venue:'office',fromVenue:'mcdonalds'})).status).toBe(409)
  } finally { l.close() }
})

it('keeps unlabelled pre-upgrade history and drafts read-only, separate from every live scene and projection',async()=>{
  const l=setup()
  try {
    await l.attach('office')
    const old=new DatabaseSync(join(l.root,'projects.sqlite'))
    const job={id:randomUUID(),officeSession:l.officeSession,target:'*',created:100,text:'旧版原文',
      body:'旧版原文',audience:['reader','u0'],source:'team',intent:'broadcast',mode:'same',
      parts:[{id:randomUUID(),agent:{id:'u0',name:'小岚'},status:'answered',answer:'旧版回复'}]}
    old.prepare('UPDATE digital_office_sessions SET team=1,title=?,draft=? WHERE sessionId=?')
      .run('旧版标题',JSON.stringify({texts:[['*','旧版草稿']]}),l.officeSession)
    old.prepare('INSERT INTO digital_office_jobs VALUES(?,?,?,NULL,1)').run(l.officeSession,job.id,JSON.stringify(job))
    old.close()
    l.restart()
    for (const venue of venues) {
      const state=await l.attach(venue)
      expect(JSON.stringify(state)).not.toContain('旧版')
      expect(state.jobs).toEqual([])
      expect(state.hasLegacy).toBe(true)
      expect((await l.call({action:'resume',version:state.version,id:job.id})).status).toBe(409)
      expect(l.store.history('fixture','same',l.officeSession,venue)).toEqual([])
    }
    const oldView=await l.ok({action:'archive'})
    expect(JSON.stringify(oldView)).toContain('旧版原文')
    expect(JSON.stringify(oldView)).toContain('旧版回复')
    expect(JSON.stringify(oldView)).toContain('旧版草稿')
    expect(JSON.stringify(oldView)).not.toContain('audience')
    const {version}=await l.attach('theater')
    await l.say(version,'@小岚 刚才的通知是什么？')
    await expect.poll(()=>l.posts.length).toBe(1)
    expect(l.posts[0]!.text).not.toContain('旧版')
    expect(JSON.stringify(await l.ok({action:'archive'}))).not.toContain('刚才的通知')
    l.f.switch()
    expect((await l.call({action:'archive'})).status).toBe(401)
  } finally { l.close() }
})

it('files a late answer in its original venue and rejects approvals or edits left over from that venue', async()=>{
  const l=setup()
  try {
    l.f.holdReplies()
    const {version}=await l.attach('office')
    const abandoned=await l.plan(version,'@小岚 尚未确认')
    const sent=await l.say(version,'@翎风 富凯延迟回复')
    const id=(sent.jobs as {id:string}[])[0]!.id
    await expect.poll(()=>l.posts.length).toBe(1)
    const other=await l.visit('theater')
    expect(other.jobs).toEqual([])
    for (const command of [
      {action:'send',id:abandoned.id}, {action:'stop',id},
      {action:'save-draft',version,draft:{texts:[['*','旧场景草稿']]}},
    ]) expect((await l.call(command)).status).toBe(409)
    l.f.releaseReplies()
    await expect.poll(()=>JSON.stringify(l.store.history('fixture','same',l.officeSession,'office')),
      {timeout:6000}).toContain('会议反馈 u1')
    expect((await l.ok({action:'status'})).jobs).toEqual([])
    expect(l.store.history('fixture','same',l.officeSession,'theater')).toEqual([])
    await l.say(other.version,'仅通知，剧院独立记录')
    const back=await l.visit('office')
    expect(back.jobs).toMatchObject([{id,parts:[{status:'answered'}]}])
    expect((await l.call({action:'send',id:abandoned.id})).status).toBe(409)
    expect(l.posts).toHaveLength(1)
    expect(l.store.list('fixture','same','theater',true)).toMatchObject([{title:'仅通知，剧院独立记录'}])
    expect(l.store.list('fixture','same','mcdonalds',true)).toEqual([])
  } finally { l.close() }
},10000)

it('keeps scoped context for the same scene on reopen, and separates it from other conversations and personal turns',async()=>{
  const l=setup()
  try {
    const first=await l.attach('office')
    await l.say(first.version,'@小岚 同一场景的原始问题')
    await expect.poll(()=>l.posts.length).toBe(1)
    const thread=l.posts[0]!.officeThread
    l.restart()
    const reopened=await l.attach('office')
    await expect.poll(async()=>JSON.stringify((await l.ok({action:'status'})).jobs),{timeout:5000}).toContain('会议反馈 u0')
    await l.say(reopened.version,'@小岚 继续原来的问题')
    await expect.poll(()=>l.posts.length).toBe(2)
    expect(l.posts[1]!.officeThread).toBe(thread)
    await l.say(reopened.version,'自己记录的富凯内容',{target:'reader',source:undefined})
    await expect.poll(()=>l.f.inference.length).toBe(1)
    const t=await l.visit('theater')
    await l.say(t.version,'继续上次的话题',{target:'reader',source:undefined})
    await expect.poll(()=>l.f.inference.length).toBe(2)
    expect(JSON.stringify(l.f.inference.at(-1))).not.toContain('自己记录的富凯内容')
    const other=newSession()
    l.bind(other)
    l.restart()
    const otherScope=await l.attach('office',other)
    const plan=await l.plan(otherScope.version,'@小岚 第二个原生会话',{officeSession:other})
    await l.ok({action:'send',id:plan.id,officeSession:other})
    await expect.poll(()=>l.posts.length).toBe(3)
    expect(l.posts[2]!.officeThread).not.toBe(thread)
  } finally { l.close() }
},12000)

it('never falls back to unscoped IM when a legacy service is present or returns while confirming', async () => {
  const l = setup()
  try {
    const native = l.f.account.messagingRequest.bind(l.f.account)
    let legacy = true
    l.f.account.messagingRequest = async (path, init) => {
      const result = await native(path, init)
      if (!legacy || path !== '/directory') return result
      const { officeThreads: _, ...old } = await result.json()
      return Response.json(old)
    }
    const state = await l.attach('office')
    const request = { action:'plan', source:'team', target:'*', mode:'auto', text:'@小岚 刚才说了什么？' }
    expect(await l.call({ ...request, version:state.version })).toMatchObject({
      status:409, body:{ error:expect.stringContaining('场景隔离') },
    })
    await l.say(state.version, '仅通知，富凯内容')
    legacy = false
    const next = await l.visit('theater')
    const preview = await l.plan(next.version, request.text)
    legacy = true
    expect((await l.call({ action:'send', id:preview.id })).status).toBe(409)
    expect(l.f.routes.filter(path=>path.includes('/messages') || path === '/contacts/assistant-chat')).toEqual([])
    expect(l.posts).toEqual([])
  } finally { l.close() }
})

it('binds a committed lobby entry to the requested room even on a directory with no seating layout',async()=>{
  const f = officeFixture()
  const officeSession = newSession()
  const invoke = async (data:object) => {
    const reply = await f.request({officeSession,...data})
    expect(reply.status,String(reply.body.error ?? '')).toBe(200)
    return reply.body
  }
  try {
    const {version} = await invoke({action:'attach',venue:'office'})
    const plan = (await invoke({action:'plan',version,target:'*',source:'broadcast',text:'仅通知，富凯活动'})).plan as {id:string}
    await invoke({action:'send',id:plan.id})
    for(const venue of ['theater','mcdonalds','office'] as const) {
      const result = await invoke({action:'enter-venue',venue})
      expect(result.venue).toBe(venue)
      expect(JSON.stringify(result.jobs).includes('富凯活动')).toBe(venue === 'office')
      expect(result.area).toBeUndefined()
    }
    expect(f.delivered).toEqual([])
  } finally { f.service.dispose() }
})

it('allows feedback on the original meeting only after the twin has followed the viewer back to its room',async()=>{
  const l = setup(true)
  try {
    const first = await l.attach('office')
    const {id} = await l.plan(first.version,'开会讨论富凯议程，分工并汇总。',{mode:'meeting',source:undefined,auto:true})
    await l.ok({action:'send',id,approveMeeting:true})
    await expect.poll(async()=>JSON.stringify((await l.ok({action:'status'})).jobs),{timeout:13000}).toContain('本轮协作成果')
    const feedback = {action:'feedback',id,request:randomUUID(),revision:0,text:'加一项茶歇',edits:[],approveMeeting:true}
    const other = await l.ok({action:'enter-venue',venue:'theater'})
    expect(other.jobs).toEqual([])
    expect((await l.call({...feedback,version:other.version})).status).toBe(409)
    await l.say(other.version,'仅通知，剧院安排')
    const back = await l.ok({action:'enter-venue',venue:'office'})
    expect(back.jobs).toHaveLength(1)
    expect((await l.call({...feedback,version:first.version})).status).toBe(409)
    const accepted = await l.ok({...feedback,version:back.version})
    expect(JSON.stringify(accepted.jobs)).toContain('加一项茶歇')
    expect(JSON.stringify(accepted.jobs)).not.toContain('剧院安排')
  } finally { l.close() }
},20000)

it('preserves a paused meeting while the lobby preloads its history before the viewer returns',async()=>{
  const l = setup(true)
  try {
    const {version} = await l.attach('office')
    const {id} = await l.plan(version,'开会讨论富凯流程',{mode:'meeting',source:undefined,auto:true})
    await l.ok({action:'send',id,approveMeeting:true})
    const status = async () => (await l.ok({action:'status'})).jobs as {parts:{id:string;status:string}[]}[]
    await expect.poll(async () => (await status())[0]?.parts.map(p=>p.status)).toEqual(['answered','waiting','waiting'])
    await l.ok({action:'enter-venue',venue:'theater'})
    l.restart()
    const preloaded = await l.attach('office')
    expect(preloaded.jobs).toMatchObject([{id,paused:true}])
    const back = await l.ok({action:'enter-venue',venue:'office'})
    expect(back.jobs).toMatchObject([{id,paused:true}])
    await expect.poll(async()=>(await status())[0]?.parts.map(p=>p.status),{timeout:6000})
      .toEqual(['answered','answered','answered'])
    expect(l.f.delivered).toEqual([])
    expect(l.f.hosted).toEqual([])
    await l.ok({action:'resume',id,version:back.version,round:'discussion',revision:0,
      received:(await status())[0]!.parts.map(p=>p.id)})
    await expect.poll(()=>l.f.delivered.length).toBe(2)
    expect(l.f.delivered.every(text=>text.startsWith('【会后分工】'))).toBe(true)
  } finally { l.close() }
},15000)
