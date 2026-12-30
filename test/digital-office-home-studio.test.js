import { randomUUID } from 'node:crypto'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { expect, it, vi } from 'vitest'
import { hash } from '../services/accounts/auth.js'
import { createDigitalOffice } from '../src/main/digital-office'
import { AthenaService } from '../src/main/messaging/athena'
import { MessagingCloud } from '../src/main/messaging/cloud'
import { MessagingService } from '../src/main/messaging/service'
import { officeFixture } from './digital-office-fixture'

const profile = { name: '图书管理员', character: 'hera', persona: 'private instructions', groupMentionEnabled: false }
const publicAgent = (id, { name, character }) => ({ id, name, character })
const visit = { action: 'home-studio', org: 'team', resident: 'owner' }

it('uses the current chat roster after each local edit, even before cloud sync', async () => {
  const root = await mkdtemp(join(tmpdir(), 'town-studio-'))
  const f = officeFixture()
  const chat = new MessagingService({
    root, account: f.account, athena: new AthenaService({ skills: () => [] }),
    cloud: new MessagingCloud(async () => { throw Error('offline') }),
    changed() {}, foreground: () => true, chooseFiles: async () => [], capture: async () => null,
  })
  const local = vi.fn(id => chat.townStudioAgents(id))
  const office = createDigitalOffice(f.account, () => 'test', undefined, undefined, undefined, local)
  const accountId = f.account.accountId
  const current = () => office.request('test', { action: 'home-studio', resident: accountId })
  const check = async (agents) => {
    expect((await chat.request({action:'snapshot'})).subAssistants).toEqual(agents)
    expect(await current()).toEqual({ status: 200, body: { agents } })
    expect(await office.request('test', { ...visit, resident: accountId })).toEqual({ status: 200, body: { agents } })
    expect(f.routes).toEqual([])
  }
  try {
    await check([])
    const { id } = await chat.request({ action: 'create-assistant', profile, accountId })
    const twin = await chat.request({ action: 'create-assistant', profile, accountId })
    await check([publicAgent(id, profile), publicAgent(twin.id, profile)])
    const edited = { ...profile, character: 'apollo', name: '市场研究' }
    await chat.request({ action: 'save-athena-profile', profile: edited, assistantId: id, accountId })
    await check([publicAgent(id, edited), publicAgent(twin.id, profile)])
    await chat.request({ action: 'remove-assistant', assistantId: twin.id, accountId })
    await check([publicAgent(id, edited)])
    expect(chat.townStudioAgents('owner')).toBeUndefined()
    f.account.authenticated = false
    expect((await current()).status).toBe(401)
  } finally {
    office.dispose()
    f.service.dispose()
    chat.stop()
    await rm(root, { recursive: true, force: true })
  }
})

it('validates the requested resident and rejects stale, malformed and private visitor data', async () => {
  const f = officeFixture()
  const local = vi.fn(() => [])
  const office = createDigitalOffice(f.account, () => 'test', undefined, undefined, undefined, local)
  const request = (overrides = {}) => office.request('test', { ...visit, ...overrides })
  const agent = publicAgent('athena:' + randomUUID(), profile)
  const reply = { resident: visit.resident, agents: [{ ...agent, persona: 'private' }], files: ['private'] }
  let body = reply
  const remote = f.account.messagingRequest = vi.fn(async () => Response.json(body))
  try {
    for (const patch of [{ org: undefined }, { org: 'a?b' }, { resident: 'a&b' }, { mine: true }, { resident: '' }])
      expect((await request(patch)).status).toBe(400)
    expect(remote).not.toHaveBeenCalled()
    expect(await request()).toEqual({ status: 200, body: { agents: [agent] } })
    expect(remote).toHaveBeenCalledWith('/digital-office/homes?org=team&resident=owner&studio=1',
      { method:'GET', cache:'no-store' }, expect.any(AbortSignal))
    for (const patch of [
      { resident: 'another' }, { agents: [agent, agent] }, { agents: undefined },
      { agents: [{...agent, id: 'athena:personal'}] }, { agents: [{...agent, character: 'bad'}] },
    ]) {
      body = { ...reply, ...patch }
      expect((await request()).status).toBe(502)
    }
    f.account.messagingRequest = async () => new Response(null, {status:403})
    expect((await request()).status).toBe(403)
    f.account.messagingRequest = async () => { f.account.generation++; return Response.json(reply) }
    expect((await request()).status).toBe(401)
    expect(local).not.toHaveBeenCalled()
  } finally {
    office.dispose()
    f.service.dispose()
  }
})

it('only projects live child identities to eligible visitors through the real messaging handler', async () => {
  const bundle = await build({ entryPoints: ['services/messaging/worker.js'], bundle:true, write:false,
    format:'esm', platform:'neutral', external:['node:*'] })
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
    modules:true, script:bundle.outputFiles[0].text, compatibilityDate:'2026-08-27', compatibilityFlags:['nodejs_compat'],
    d1Databases:{ACCOUNTS_DB:'home-studio'}, r2Buckets:['MESSAGING_ATTACHMENTS'],
    outboundService(){ throw Error('unexpected external request') },
  }] }))
  try {
    const db = await mf.getD1Database('ACCOUNTS_DB')
    for (const file of ['0001_accounts', '0006_knowledge_shares', '0010_yigoutong', '0011_user_display_name',
      '0016_yigoutong_multiple_organizations', '0026_yigoutong_assistant_sync', '0047_town_homes', '0050_town_construction']) {
      const sql = await readFile('services/accounts/migrations/' + file + '.sql', 'utf8')
      await db.exec(sql.replace(/^--.*$/gm,'').replaceAll('\n',' '))
    }
    const run = (sql,...params) => db.prepare(sql).bind(...params).run()
    const tokens = { owner: 'a'.repeat(64), guest: 'b'.repeat(64), other: 'c'.repeat(64) }
    await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('test',unixepoch()+3600,3)")
    await run("INSERT INTO yigoutong_organizations VALUES('team','一组',1,1),('other','二组',1,1)")
    for (const [id, token] of Object.entries(tokens)) {
      await run("INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,'x','test',1)", id, id)
      await run('INSERT INTO sessions VALUES(?,?,unixepoch()+3600)',hash(token),id)
      await run('INSERT INTO yigoutong_org_assignments VALUES(?,?,1,?)', id === 'other' ? 'other' : 'team', id, id+'-member')
    }
    const send = (path, who, init={}) => mf.dispatchFetch('https://studio.test/v1/messaging'+path,
      { ...init, headers:{authorization:'Bearer '+tokens[who],'content-type':'application/json'} })
    const sync = async (id, revision, value, who='owner') => {
      const response = await send('/assistant-sync/profile/'+encodeURIComponent(id),who,
        { method:'PUT',body:JSON.stringify({revision,value}) })
      expect(response.status).toBe(200)
      await response.json()
    }
    const route = '/digital-office/homes?org=team&resident=owner'
    const read = async (who='guest', status=200, path=route+'&studio=1') => {
      const result = await send(path, who)
      expect(result.status).toBe(status)
      expect(result.headers.get('cache-control')).toBe('no-store')
      return result.json()
    }
    const primary = { ...profile, groupMentionEnabled:true }
    await sync('athena:personal',0,primary)
    await read('guest',403)
    await run("INSERT INTO digital_town_homes VALUES('team',1,'[]',1,?)",JSON.stringify([['owner-member',1,1]]))
    await read('guest',400,route+'&studio=1&studio=1')
    await read('other',403)
    expect(await read('guest',200,route)).toEqual({mine:false,shares:[]})
    const check = async agents => expect(await read()).toEqual({resident:'owner',agents})
    await check([])
    const id = 'athena:'+randomUUID()
    await sync(id,0,profile)
    await sync(id,0,{...profile,name:'访客同编号的助手'},'guest')
    await run("INSERT INTO yigoutong_assistant_sync VALUES('owner',?,'memory',1,?)",id,JSON.stringify({name:'secret'}))
    await check([publicAgent(id,profile)])
    const edited = {...profile, name:'气象员',character:'zeus'}
    await sync(id,1,edited)
    await check([publicAgent(id,edited)])
    await sync(id,2,null)
    await check([])
    await sync('athena:personal',1,profile)
    await read('guest',403)
    await sync('athena:personal',2,primary)
    await check([])
    await run("DELETE FROM yigoutong_org_assignments WHERE user_id='owner'")
    await run("INSERT INTO yigoutong_org_assignments VALUES('team','owner',2,'new-membership')")
    await read('guest',403)
  } finally { await mf.dispose() }
}, 30_000)
