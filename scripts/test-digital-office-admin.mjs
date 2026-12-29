import {checkTownGuard, guardProbe} from './test-town-guard.mjs'
import {checkTownHomes} from './test-town-homes.mjs'
// Exercise both production handlers against one throwaway D1. Never use a
// real credential, send messages, call a model or contact the live service.
import assert from 'node:assert/strict'
import { checkTalks } from './test-theater-talks.mjs'
import {readFile, readdir} from 'node:fs/promises'
import {build} from 'esbuild'
import {Miniflare, convertV4MiniflareOptions} from 'miniflare'
import {hash, passwordHash} from '../services/accounts/auth.js'
import {EWork, scope} from '../packages/digital-efund/tools/ework.mjs'
import {Office} from '../packages/digital-efund/tools/tasks.mjs'
import {arrange, deskIds, legacyRoomLimit} from '../packages/digital-efund/tools/seating.mjs'
import {officeSpeaker} from '../services/messaging/digital-office.js'

const origin = 'https://admin.test'
const bundle = await build({stdin:{resolveDir:process.cwd(),contents:`
  import admin from './services/admin-console/worker.mjs'
  import messaging from './services/messaging/worker.js'
  export default {fetch(req,env,ctx) {
    if (new URL(req.url).origin === env.ADMIN_ORIGIN) return admin.fetch(req,env,ctx)
    return messaging.fetch(req,{...env,HOSTED_GROUP_AI:{answer:args=>(${guardProbe.toString()})(args,env.ACCOUNTS_DB)}},ctx)
  }}
`},bundle:true,write:false,format:'esm',platform:'neutral',external:['node:*']})
const mf = new Miniflare(convertV4MiniflareOptions({workers:[{
  modules:true, script:bundle.outputFiles[0].text, compatibilityDate:'2026-08-27',compatibilityFlags:['nodejs_compat'],
  bindings:{ADMIN_ORIGIN:origin,ADMIN_CSRF_SECRET:'a'.repeat(64)},
  d1Databases:{ACCOUNTS_DB:'office-test'},r2Buckets:['MESSAGING_ATTACHMENTS','TOWN_MEDIA'],
  outboundService(){throw Error('Unexpected external request')}
}]}))
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const dir = 'services/accounts/migrations/'
  const apply = async file => db.exec((await readFile(dir+file,'utf8')).replace(/^--.*$/gm,'').replaceAll('\n',' '))
  for (const file of (await readdir(dir)).sort()) {
    const n = parseInt(file,10)
    if (n <= 4 || file === '0006_knowledge_shares.sql' || (n >= 10 && n <= 37 && n !== 18)) await apply(file)
  }
  const run = (sql,...params) => db.prepare(sql).bind(...params).run()
  await run('INSERT INTO admin_accounts(id,username,password_hash,created_at) VALUES(?,?,?,unixepoch())',
    crypto.randomUUID(),'admin',passwordHash('synthetic-admin-password'))
  let csrf, cookie
  const call = async (path = '/api/digital-office',data,token = csrf) => {
    const response = await mf.dispatchFetch(origin+path,{method:data?'POST':'GET',headers:{
      'cf-connecting-ip':'192.0.2.15',...(data && {origin,'content-type':'application/json'}),
      ...(cookie && {cookie}),...(token && {'x-admin-csrf':token})},body:data && JSON.stringify(data)})
    if (response.headers.has('set-cookie')) cookie=response.headers.get('set-cookie').split(';')[0]
    return {status:response.status,data:await response.json()}
  }
  const expect = async (promise,status=200) => {
    const result = await promise
    assert.equal(result.status,status,JSON.stringify(result.data).slice(0,450))
    return result.data
  }
  await expect(call(),401)
  csrf = (await expect(call('/api/auth/login',{username:'admin',password:'synthetic-admin-password'}))).csrf
  await expect(call(undefined,{},'bad'),403)
  await expect(call(),503)
  await apply('0041_digital_office.sql')
  await expect(call(),503)
  await apply('0042_digital_office_presence.sql')
  await expect(call(),409)
  await run("INSERT INTO yigoutong_organizations VALUES('ef','易方达',1,1),('other','同业',1,1)")
  await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('fake',unixepoch()+3600,100)")
  const tokens = new Map()
  const newLook = {v:1,gender:1,hair:13,hairColor:3,skin:3,face:1,eyes:2,brows:0,smile:1,glasses:2,
    build:4,height:1,outfit:9,jacket:5,trousers:3,freckles:true,beard:false,earrings:true}
  for (let i=0;i<24;i++) {
    const id='u'+i, token=String(i+10).repeat(32)
    tokens.set(id,token)
    await run(`INSERT INTO users(id,username,display_name,password_hash,created_at,invite_hash,disabled)
      VALUES(?,?,?,'secret-password',unixepoch(),'fake',?)`,id,'account'+i,i<3?'同名':'用户'+i,Number(i===22))
    await run('INSERT INTO sessions VALUES(?,?,unixepoch()+3600)',hash(token),id)
    await run('INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES(?,?,1)',i===23?'other':'ef',id)
    if (i!==21) await run("INSERT INTO yigoutong_assistant_sync VALUES(?,'athena:personal','profile',1,?)",id,
      JSON.stringify({character:'athena',name:'原始名字',persona:'private-persona',groupMentionEnabled:i!==20,
        ...(i===1 && {appearance:newLook}),
        voice:i===1?'female-light':i===2?'bad-preset':'male-calm'}))
  }
  // Migrate a populated table, including the revision used to arbitrate
  // entry from two open clients. Do not change the ordinary default venue.
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES ('u0','office',3,110),('u1','theater',4,114),('u2','mcdonalds',5,120)")
  const locations = async () => (await db.prepare('SELECT user_id, venue, revision, updated_at FROM digital_office_presence ORDER BY user_id').all()).results
  const old = await locations()
  await assert.rejects(run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES ('u3','library',1,121)"))
  await apply('0043_digital_office_library.sql')
  await apply('0044_digital_office_notices.sql')
  await apply('0045_digital_office_talks.sql')
  await apply('0046_town_notice_media.sql')
  await apply('0047_town_homes.sql')
  await apply('0048_town_points.sql')
  await apply('0049_town_guide.sql')
  // Addresses from the old automatic allocator are not building choices.
  await run(`INSERT INTO digital_town_homes SELECT 'ef',3,json_array(json_array(membership_id,36,1)),unixepoch()
    FROM yigoutong_org_assignments WHERE user_id='u0'`)
  await apply('0050_town_construction.sql')
  await run("INSERT INTO digital_town_private_homes VALUES ('u0',1200012,1234)")
  await apply('0051_residential_areas.sql')
  await apply('0052_town_decor.sql')
  await apply('0053_town_interiors.sql')
  await apply('0054_town_honor_walls.sql')
  await apply('0055_theater_membership.sql')
  assert.deepEqual(await db.prepare("SELECT lot,built_at FROM digital_town_private_homes WHERE owner_id='u0'").first(), {lot:1200012,built_at:1234})
  await run("DELETE FROM digital_town_private_homes WHERE owner_id='u0'")
  assert.deepEqual(await locations(),old)
  await assert.rejects(run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES ('u3','invalid',1,121)"))
  await assert.rejects(run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES ('missing','library',1,121)"))
  await assert.rejects(run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES ('u3','library',0,121)"))
  await run("DELETE FROM digital_office_presence")
  const transport = id => (url,init) => {
    assert.ok(init.method==='GET'||(init.method==='POST'&&/\/(?:cloud-knowledge|digital-office\/(?:presence|credits|upgrade|guard|build|decor|floor))$/.test(url)))
    assert.ok(url.includes('/v1/messaging/'))
    const headers = new Headers(init.headers)
    headers.set('authorization','Bearer '+tokens.get(id))
    return mf.dispatchFetch(url,{...init,headers})
  }
  // No shared catch-all organization for a private account.
  tokens.set('solo','94'.repeat(32))
  await run("INSERT INTO users(id,username,display_name,password_hash,created_at,invite_hash,disabled) VALUES('solo','solo','solo','secret-password',unixepoch(),'fake',0)")
  await run("INSERT INTO sessions VALUES(?,'solo',unixepoch()+3600)",hash(tokens.get('solo')))
  await run("INSERT INTO yigoutong_assistant_sync VALUES('solo','athena:personal','profile',1,'{}')")
  await checkTownHomes({run,transport,expect,call,db, async signIn(id) {
    const token=crypto.randomUUID().replaceAll('-','').repeat(2)
    tokens.set(id,token)
    await run("INSERT INTO sessions VALUES(?,?,unixepoch()+3600)",hash(token),id)
  }})
  await checkTownGuard({run,transport,expect,call,db})
  await run("DELETE FROM sessions WHERE user_id='solo'")
  await run("DELETE FROM yigoutong_assistant_sync WHERE user_id='solo'")
  await run("UPDATE users SET disabled=1 WHERE id='solo'")
  tokens.delete('solo')
  const read = async (id,office=true,single=true) => {
    const r=await transport(id)('https://local.test/v1/messaging/directory',{method:'GET',headers:office?{'x-ework-digital-office':'1',...(single && {'x-ework-fukai-single-floor':'1'})}:{}})
    assert.equal(r.status,200)
    return r.json()
  }
  // Publishing never touches a room, roster, inbox or a second organization.
  const notices = '/api/digital-office/notices?organizationId=ef'
  const elsewhere = '/api/digital-office/notices?organizationId=other'
  const board = 'https://local.test/v1/messaging/digital-office/notices'
  const publish = (patch = {}) => ({ action: 'publish', title: '开放日', body: '第一行\n第二行',
    organizationId: 'ef', reason: '公告栏验证', operationId: crypto.randomUUID(), ...patch })
  const viewBoard = async (id = 'u0', query = '', status = 200) => {
    const response = await transport(id)(board + query, { method: 'GET' })
    assert.equal(response.status, status)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    return response.json()
  }
  assert.equal((await mf.dispatchFetch(board)).status, 401)
  assert.equal((await mf.dispatchFetch(board, { method: 'POST' })).status, 405)
  await expect(call(notices, publish(), 'wrong'), 403)
  await expect(call(notices, publish({ organizationId: 'other' })), 409)
  await expect(call(notices, publish({ body: '  ' })), 400)
  await expect(call(notices, publish({ title: 'a\nb' })), 400)
  await expect(call(notices, publish({ body: '易'.repeat(4001) })), 400)
  for (const query of ['?organizationId=other','?before=-1','?before=0','?before=1&before=2'])
    await viewBoard('u0',query,400)
  assert.deepEqual(await viewBoard(), {items:[], before:null})
  const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const film = Buffer.from('000000186674797069736f6d0000020069736f6d69736f32','hex')
  const media = {seconds:5, items:[{upload:0},{upload:1}]}
  const types = ['image/gif','video/mp4']
  const upload = async (post, files = [gif,film]) => {
    const form = new FormData()
    form.append('notice', JSON.stringify(post))
    files.forEach((file,i)=>form.append('file', new Blob([file],{type:types[i]}),'item'+i))
    const body = await new Response(form).blob()
    return mf.dispatchFetch(origin+notices, {method:'POST',headers:{origin,cookie,'x-admin-csrf':csrf,
      'content-type':body.type,'content-length':String(body.size)},body})
  }
  const objects = await mf.getR2Bucket('TOWN_MEDIA')
  const objectCount = async () => (await objects.list()).objects.length
  for (const value of ['https://localhost/test.gif',{seconds:60,items:[{keep:0}]},true,{...media,seconds:1}])
    await expect(call(notices,publish({media:value})),400)
  assert.equal((await upload(publish({media}),[film,gif])).status,400)
  await expect(call(notices,publish({media:'x'.repeat(25000)})),413)
  for (const query of ['?media=1-2-0&organizationId=other','?screen=1&screen=1','?media=1-0-0','?media=9007199254740992-1-0'])
    await viewBoard('u0',query,400)
  assert.equal((await mf.dispatchFetch(board+'?screen=1')).status,401)
  assert.deepEqual(await viewBoard('u0','?screen=1'),{id:null})
  const post = publish({media})
  const result = await upload(post)
  assert.equal(result.status,200,await result.text())
  assert.equal((await upload(post)).status,409)
  assert.equal(await objectCount(),2)
  const published = (await expect(call(notices))).items[0]
  assert.equal(published.body,post.body)
  assert.deepEqual(published.media,{seconds:5,types,revision:1})
  const key = '?media=' + published.id + '-'
  const getFile = async (ref, data, type) => {
    const response = await transport('u0')(board+key+ref,{method:'GET'})
    assert.equal(response.status,200)
    assert.equal(response.headers.get('cache-control'),'private, no-store')
    assert.equal(response.headers.get('content-type'),type)
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),data)
  }
  await expect(call(elsewhere + '&media=' + published.id + '-1-0'),404)
  assert.deepEqual(await viewBoard('u0','?screen=1'),{id:published.id,media:published.media})
  assert.deepEqual((await viewBoard()).items[0].media,published.media)
  await getFile('1-0',gif,types[0])
  await getFile('1-1',film,types[1])
  await viewBoard('u23',key+'1-0',404)
  await viewBoard('u0',key+'1-8',404)
  assert.deepEqual(await viewBoard('u23','?screen=1'),{id:null})
  assert.deepEqual((await viewBoard('u23')).items,[])
  const change = { action:'edit', id:published.id, revision:1, body:'更新后的公告' }
  await expect(call(elsewhere,publish({...change,organizationId:'other'})),409)
  const edits = await Promise.all([call(notices,publish(change)),call(notices,publish(change))])
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409])
  assert.equal((await viewBoard()).items[0].body, change.body)
  await viewBoard('u0',key+'1-0',404)
  await getFile('2-0',gif,types[0])
  await expect(call(notices,publish({...change,action:'withdraw',revision:2})))
  await viewBoard('u0',key+'3-0',404)
  assert.deepEqual(await viewBoard('u0','?screen=1'),{id:null})
  assert.equal((await viewBoard()).items.length,0)
  assert.ok((await expect(call(notices))).items[0].withdrawnAt)
  await expect(call(notices,publish({...change,action:'restore',revision:3})))
  assert.equal((await viewBoard()).items.length,1)
  assert.equal((await db.prepare("SELECT COUNT(*) AS count FROM admin_audit WHERE action LIKE '%-town-notice'").first()).count,4)
  await getFile('4-1',film,types[1])
  await expect(call(notices,publish({...change,revision:4,media:{seconds:9,items:[{keep:1},{keep:0}]}})))
  await getFile('5-0',film,types[1])
  assert.deepEqual((await viewBoard()).items[0].media,{revision:5,seconds:9,types:[types[1],types[0]]})
  await expect(call(notices, publish({...change,revision:5,media:null})))
  await viewBoard('u0',key+'6-0',404)
  assert.equal(await objectCount(),0)
  assert.deepEqual(await viewBoard('u0','?screen=1'),{id:null})
  console.log('电子屏验证通过，图文视频混排、组织隔离、旧版编辑、撤下恢复、过期版本和素材清理正常。')
  for(let n=0;n<10;n++) await expect(call(notices,publish({title:'第'+n+'期'})))
  const firstPage = await viewBoard()
  assert.equal(firstPage.items.length,8)
  assert.ok(firstPage.items.every(item=>item.organization==='易方达' && !('revision' in item)))
  await expect(call(notices,publish({title:'插入新一期',body:'文'.repeat(4000)})))
  const nextPage = await viewBoard('u0','?before='+firstPage.before)
  assert.equal(nextPage.before,null)
  assert.deepEqual(nextPage.items.map(n=>n.title),['第1期','第0期','开放日'])
  assert.equal((await expect(call(notices + '&page=2'))).items.length,2)
  assert.equal((await viewBoard('u23')).items.length,0)
  await expect(call(elsewhere,publish({organizationId:'other',title:'其他组织内容'})))
  assert.equal((await viewBoard('u23')).items.length,1)
  assert.equal((await viewBoard()).items[0].title,'插入新一期')
  assert.deepEqual(await locations(),[])
  console.log('小镇公告验证通过，登录及组织隔离、版本冲突、更新、撤下、恢复、分页和审计正常。')
  const initial = await expect(call())
  assert.equal(initial.revision,0)
  assert.equal(initial.organization.id,'ef')
  assert.deepEqual(initial.organizations.map(o=>o.id).sort(),['ef','other'])
  assert.ok(initial.members.every(m=>m.presenceVenue===null))
  const otherPath = '/api/digital-office?organizationId=other'
  await expect(call('/api/digital-office?organizationId=removed'),409)
  assert.deepEqual((await expect(call(otherPath))).members.map(m=>m.id),['u23'])
  assert.equal(initial.members.length,23)
  assert.equal(initial.members.filter(m=>m.available).length,20)
  assert.doesNotMatch(JSON.stringify(initial),/private-persona|secret-password|原始名字|account23/)
  const occupantIds = office => [...office.seats.map(s=>s.userId), ...(office.visitors??[])].sort()
  // Membership does not occupy an unbuilt office or create a physical reservation.
  const vacant = (await read('u0')).digitalOffice
  assert.deepEqual(vacant.seats,[])
  assert.deepEqual(vacant.visitors,['u0'])
  const firstLink=new EWork(transport('u0'))
  const entry=new Office(firstLink,await firstLink.attach('u0'))
  await entry.command({action:'enter-venue',venue:'office'})
  await entry.command({action:'enter-venue',venue:'office'})
  assert.equal(entry.snapshot().presence.revision,1)
  assert.equal(entry.snapshot().agents[0].visiting,true)
  assert.deepEqual(occupantIds((await read('u1')).digitalOffice),['u0','u1'])
  await entry.close()
  const visitTeam="INSERT OR IGNORE INTO digital_office_presence(user_id,venue,revision,updated_at) SELECT id,'office',1,unixepoch() FROM users WHERE disabled=0"
  await run(visitTeam)
  const wire = await read('u0')
  assert.equal(wire.assistantVoice,true)
  assert.equal(wire.contactAssistants.find(a=>a.ownerId==='u1').voice,'female-light')
  assert.deepEqual(wire.contactAssistants.find(a=>a.ownerId==='u1').appearance,{...newLook,outfit:0})
  assert.equal(wire.contactAssistants.find(a=>a.ownerId==='u2').voice,undefined)
  assert.ok(initial.members.every(m=>!('voice' in m)))
  assert.equal(wire.digitalOffice.visitors.length,20)
  assert.deepEqual(wire.digitalOffice.seats,[])
  const legacySeats = (await read('u0',true,false)).digitalOffice.seats
  assert.equal(legacySeats.filter(s=>s.floor===1).length,legacyRoomLimit)
  assert.equal(legacySeats.length,legacyRoomLimit)
  assert.deepEqual(legacySeats.map(s=>s.userId),wire.digitalOffice.visitors.slice(0,legacyRoomLimit))
  assert.equal(new Set(legacySeats.map(s=>s.deskId)).size,legacyRoomLimit)
  const lastGuest=wire.digitalOffice.visitors.at(-1)
  const lastView=(await read(lastGuest,true,false)).digitalOffice.seats
  assert.equal(lastView.length,legacyRoomLimit)
  assert.ok(lastView.every(s=>s.floor===1) && lastView.some(s=>s.userId===lastGuest))
  assert.deepEqual(wire.digitalOffice,(await read('u2')).digitalOffice)
  await run('DELETE FROM digital_office_presence')
  const presenceUrl = 'https://local.test/v1/messaging/digital-office/presence'
  const theaterHeaders = org => org ? {'x-ework-organization':org} : {}
  const auditorium = async (id,org,status=200) => {
    const response = await transport(id)('https://local.test/v1/messaging/directory',{
      method:'GET',headers:{'x-ework-digital-office':'1','x-ework-digital-venue':'theater',...theaterHeaders(org)}
    })
    assert.equal(response.status,status)
    return response.json()
  }
  const move = async (id,venue,revision=0,status=200,extra={},org) => {
    const reply = await transport(id)(presenceUrl,{method:'POST',headers:{'content-type':'application/json',...theaterHeaders(org)},
      body:JSON.stringify({venue,revision,...extra})})
    assert.equal(reply.status,status)
    return reply.json()
  }
  const outside = (await read('u23')).digitalOffice
  const legacyVenues = ['mcdonalds','office','theater']
  assert.deepEqual(occupantIds(outside),['u23'])
  assert.deepEqual(outside.presence.allowed.toSorted(),legacyVenues)
  await move('u23','office')
  assert.equal(wire.digitalOffice.presence.venue,'office')
  assert.equal(wire.digitalOffice.presence.revision,1)
  assert.deepEqual(wire.digitalOffice.presence.allowed.toSorted(),['mcdonalds','office','theater'])
  assert.equal((await mf.dispatchFetch(presenceUrl,{method:'POST',body:'{}'})).status,401)
  assert.equal((await mf.dispatchFetch(presenceUrl)).status,405)
  await move('u0','unknown',0,400)
  await move('u0','theater',0,400,{userId:'u1'})
  await move('u0','theater',-1,400)
  await move('u20','office')
  await move('u21','theater')
  assert.equal((await db.prepare('SELECT count(*) n FROM digital_office_presence').first()).n,3)
  await run('DELETE FROM digital_office_presence')
  // Membership is direct, even with multiple organizations on one account.
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',2)")
  await run(visitTeam)
  const both=await read('u0')
  const dualIds = [...occupantIds(wire.digitalOffice),'u23'].sort()
  assert.deepEqual(occupantIds(both.digitalOffice),dualIds)
  assert.ok(both.contactAssistants.some(a=>a.ownerId==='u23'))
  assert.ok(both.contacts.some(c=>c.id==='u23'))
  const roster=await new EWork(transport('u0')).attach('u0')
  assert.ok(roster.presence.allowed.includes('library'))
  assert.deepEqual(roster.organizationIds,['ef','other'])
  assert.deepEqual(roster.presence.theaters.map(t => t.org),['ef','other'])
  assert.deepEqual(roster.agents.map(a=>a.id).sort(),dualIds)
  assert.ok((await read('u0',false)).contactAssistants.some(a=>a.ownerId==='u23'))
  assert.deepEqual(occupantIds((await read('u23')).digitalOffice),['u0','u23'])
  assert.ok(!occupantIds((await read('u1')).digitalOffice).includes('u23'))
  // A pin in another organization is only visible to a direct member.
  const foreign = await expect(call(otherPath))
  const foreignSeats = foreign.members.map(m=>({memberId:m.membershipId,deskId:m.id==='u23'?'d1':'d7',floor:1}))
  assert.equal(foreignSeats.length,2)
  await run('INSERT INTO digital_office_settings VALUES(?,1,?,?,unixepoch())','other',foreign.currentId,
    JSON.stringify([{...foreign.areas[0],seats:foreignSeats}]))
  await run("UPDATE yigoutong_organizations SET name='易方达基金' WHERE id='other'")
  const pinned = await read('u0')
  assert.deepEqual(occupantIds(pinned.digitalOffice),dualIds)
  assert.equal(pinned.digitalOffice.seats.find(s=>s.userId==='u23').deskId,'d1')
  assert.equal(occupantIds((await read('u1')).digitalOffice).includes('u23'),false)
  assert.deepEqual(occupantIds((await read('u23')).digitalOffice),['u0','u23'])
  await run("UPDATE yigoutong_organizations SET name='同业' WHERE id='other'")
  await run("DELETE FROM digital_office_settings WHERE organization_id='other'")
  await run("DELETE FROM yigoutong_org_assignments WHERE organization_id='other' AND user_id='u0'")
  assert.deepEqual(occupantIds((await read('u23')).digitalOffice),['u23'])
  await run("INSERT INTO yigoutong_personal_contacts VALUES('u23','u1')")
  assert.ok((await read('u23',false)).contactAssistants.some(a=>a.ownerId==='u1'))
  const isolated=await read('u23')
  assert.deepEqual(isolated.contactAssistants,[])
  assert.deepEqual(isolated.contacts,[])
  assert.deepEqual(isolated.rooms,[])
  assert.equal(isolated.personalContacts,undefined)
  // Two isolated groups share one person. Sharing that peer does not
  // confer membership, even with an existing personal contact.
  await run("INSERT INTO yigoutong_organizations VALUES('private','独立小镇',1,1)")
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id='u23'")
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('private','u23',1),('private','u0',2)")
  const resident = new EWork(transport('u23'))
  const dual = new EWork(transport('u0'))
  const outsideTown = new EWork(transport('u1'))
  const ids = agents => agents.map(a=>a.id).sort()
  assert.equal((await resident.attach('u23')).orgId,'private')
  await dual.attach('u0')
  await outsideTown.attach('u1')
  assert.deepEqual(ids(await resident.community('private')),['u0'])
  assert.ok(ids(await dual.community('ef')).includes('u23'))
  assert.ok(!ids(await outsideTown.community('ef')).includes('u23'))
  await run('DELETE FROM digital_office_presence')
  let locationRevision = 0
  for (const venue of ['office','mcdonalds','theater','library']) {
    await move('u23',venue,locationRevision)
    if (locationRevision) assert.deepEqual(ids((await resident.roster(venue)).agents),['u23'])
    for (const id of ['u0','u1']) await move(id,venue,locationRevision)
    locationRevision++
    if (venue==='theater') {
      // The legacy multi-org client gives no selection. Do not infer the
      // user's room from the office anchor or merge their contacts.
      assert.deepEqual(ids((await resident.roster(venue)).agents),['u23'])
      assert.deepEqual(ids((await dual.roster(venue)).agents),['u0'])
      assert.deepEqual(ids((await outsideTown.roster(venue)).agents),['u1'])
      await auditorium('u1','private',403)
      await move('u1','theater',locationRevision,403,{},'private')
      for(const org of ['ef','private','ef']) {
        await move('u0',venue,locationRevision,200,{},org)
        const active=await auditorium('u0',org)
        const peer=org==='ef'?'u1':'u23'
        assert.equal(active.digitalOffice.theaterOrg,org)
        assert.equal(active.digitalOffice.presence.theaterOrg,org)
        assert.deepEqual(occupantIds(active.digitalOffice),['u0',peer])
        assert.deepEqual(active.contacts.map(c=>c.id),[peer])
        assert.deepEqual(active.contactAssistants.map(a=>a.ownerId),[peer])
        assert.deepEqual(occupantIds((await auditorium('u0')).digitalOffice),['u0'])
        assert.deepEqual(ids((await resident.roster(venue)).agents),org==='private'?['u0','u23']:['u23'])
        assert.deepEqual(ids((await outsideTown.roster(venue)).agents),org==='ef'?['u0','u1']:['u1'])
        // Keep matching optimistic revisions across the three independent accounts.
        for (const id of ['u1','u23']) await move(id,venue,locationRevision)
        locationRevision++
      }
      console.log('剧院双向隔离验证通过，多组织切换、旧版未选择、无工位入场及非成员拒绝。')
      continue
    }
    assert.deepEqual(ids((await resident.roster(venue)).agents),['u0','u23'])
    assert.ok(ids((await dual.roster(venue)).agents).includes('u23'))
    assert.ok(!ids((await outsideTown.roster(venue)).agents).includes('u23'))
  }
  // Drive the same native Office session through two different auditoriums
  // without an intervening venue. Both presence and refresh must carry the choice.
  const linkRooms = new EWork(transport('u0'))
  const switched = new Office(linkRooms, await linkRooms.attach('u0','library'))
  for (const id of ['u1','u23']) await move(id,'theater',locationRevision)
  locationRevision++
  for (const theaterOrg of ['ef','private','ef']) {
    await switched.command({action:'enter-venue',venue:'theater',theaterOrg})
    for (const refresh of [false,true]) {
      if (refresh) await switched.command({action:'refresh'})
      const view=switched.snapshot()
      assert.equal(view.presence.theaterOrg,theaterOrg)
      assert.deepEqual(ids(view.agents),['u0',theaterOrg==='ef'?'u1':'u23'])
    }
  }
  await switched.close()
  await move('u23','office',locationRevision)
  assert.deepEqual(ids((await resident.roster('office')).agents),['u23'])
  assert.ok(!ids((await dual.roster('library')).agents).includes('u23'))
  await run("DELETE FROM yigoutong_org_assignments WHERE organization_id='private'")
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u23',1)")
  await run("DELETE FROM yigoutong_organizations WHERE id='private'")
  await run("DELETE FROM digital_office_presence")
  assert.deepEqual(await resident.community('private'),[])
  const member = i=>initial.members.find(m=>m.id==='u'+i).membershipId
  const pin = (i,deskId,floor=1) => ({memberId:member(i),deskId,floor})
  const main = initial.areas[0]
  const moved=arrange({...main,seats:[pin(0,'director')]},initial.members.toReversed())
  assert.deepEqual(arrange(main,initial.members),[])
  assert.deepEqual(moved,[{memberId:member(0),userId:'u0',deskId:'director',floor:1,fixed:true}])
  const save = (area, revision=0, overrides={}) => call(undefined,{area,revision,reason:'验证办公区',organizationId:'ef',
    operationId:crypto.randomUUID(),activate:false,...overrides})
  for (const invalid of [
    {name:''},{layout:'v2'},{mode:'none'},{mode:'selected',members:[member(0),member(0)]},
    {mode:'selected',members:['other']},{mode:'selected',members:[member(20)]},{mode:'selected',members:[member(21)]},
    {seats:[null]},{seats:[pin(22,'d0')]},{seats:[pin(0,'d40')]},{seats:[pin(1,'d0',0)]},
    {seats:[pin(0,'d1'),pin(1,'d1')]},{seats:[pin(0,'d1'),pin(0,'d0',2)]},
    {mode:'selected',seats:[pin(21,'d0')]},{seats:[pin(2,'d32',2)]}
  ]) await expect(save({...main,...invalid}),400)
  await expect(save(main,0,{organizationId:'other'}),409)
  await expect(save(main,0,{reason:''}),400)
  const office = {...main,mode:'selected',members:[member(0),member(1),member(2)],
    seats:[pin(0,'director'),pin(1,'d32'),pin(2,'d31'), ...deskIds.slice(0,15).map((id,i)=>pin(i+3,id))]}
  const operationId=crypto.randomUUID()
  await expect(save(office,0,{operationId}))
  assert.deepEqual((await expect(call())).areas[0].seats,office.seats)
  assert.ok((await read('u0')).digitalOffice.seats.every(s=>s.floor===1))
  await expect(save(main,1,{operationId}),409)
  await expect(save(main,0),409)
  const flexible = await new EWork(transport('u4')).attach('u4')
  assert.equal(flexible.agents.length,18)
  assert.ok(flexible.agents.every(a=>a.floor===1 && a.deskId))
  const unpinnedGuest = new EWork(transport('u19'))
  const guest = await unpinnedGuest.attach('u19')
  assert.ok(guest.agents.some(a=>a.mine && a.visiting && !a.deskId))
  await unpinnedGuest.setPresence('office',0)
  const during = (await read('u0')).digitalOffice
  assert.equal(during.seats.length,18)
  assert.deepEqual(during.visitors,['u19'])
  assert.deepEqual((await expect(call())).areas[0].seats,office.seats)
  await run("DELETE FROM digital_office_presence WHERE user_id='u19'")
  assert.ok(flexible.agents.some(a=>a.mine))
  // Move the rest of the team to lunch for the three-person draft checks.
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) SELECT id,'mcdonalds',1,unixepoch() FROM users WHERE id NOT IN ('u0','u1','u2')")
  const link=new EWork(transport('u0'))
  const engine=new Office(link,await link.attach('u0'))
  const before=engine.snapshot()
  assert.deepEqual(before.agents.map(a=>a.voice),['male-calm','female-light',undefined])
  assert.deepEqual(before.agents.find(a=>a.id==='u1').appearance,newLook)
  assert.deepEqual(before.agents.map(a=>[a.id,a.deskId,a.floor]),[['u0','director',1],['u1','d32',1],['u2','d31',1]])
  const plan=engine.draft({target:'*',text:'仅供本地验证',mode:'same',version:before.version}).plan
  assert.deepEqual(plan.parts.map(p=>p.agent.id),['u0','u1','u2'])
  await run("UPDATE yigoutong_assistant_sync SET payload=json_set(payload,'$.voice','male-bright'),revision=revision+1 WHERE user_id='u1'")
  await engine.refresh()
  assert.equal(engine.snapshot().version,before.version)
  assert.equal(engine.present(engine.preview(plan.id)).parts[1].agent.voice,'male-bright')
  const excluded = await new EWork(transport('u4')).attach('u4')
  assert.equal(excluded.agents.some(a=>a.mine),false)
  const restricted=await read('u0')
  assert.equal(restricted.contactAssistants.length,2)

  assert.doesNotMatch(JSON.stringify(restricted.digitalOffice),/membership|account|private|members|character/)
  const ordinary=await read('u0',false)
  assert.ok(ordinary.contactAssistants.every(a=>!('voice' in a)))
  assert.equal(ordinary.digitalOffice,undefined)
  assert.ok(ordinary.contactAssistants.some(a=>a.ownerId==='u4'))
  const bad={...restricted,digitalOffice:{...restricted.digitalOffice,seats:[{},{}]}}
  assert.throws(()=>scope(bad,null,'u0'),/配置无效/)
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) SELECT id,'office',1,unixepoch() FROM users WHERE id IN ('u0','u1','u2')")
  await expect(save({...office,seats:[pin(1,'d3')]},1))
  await engine.refresh()
  assert.equal(engine.snapshot().version,before.version)
  assert.equal(engine.snapshot().agents.find(a=>a.id==='u1').deskId,'d3')
  const backup = {...main,id:null,name:'备用',mode:'selected',members:[]}
  const created=await expect(save(backup,2))
  assert.equal((await read('u0')).digitalOffice.id,'main')
  await expect(save({...backup,id:created.id},3,{activate:true}))
  await assert.rejects(engine.command({action:'send',id:plan.id}),err=>err.status===409)
  assert.deepEqual(ids(engine.snapshot().agents),['u0','u1','u2'])
  assert.notEqual(engine.snapshot().version,before.version)
  await engine.close()
  await run('DELETE FROM digital_office_presence')
  const stored=await expect(call())
  assert.equal(stored.areas.length,2)
  assert.equal(stored.currentId,created.id)
  await expect(save(office,4,{activate:true}))
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id='u1'")
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('ef','u1',3)")
  await run("UPDATE users SET disabled=1 WHERE id='u2'")
  const reassigned = (await read('u0')).digitalOffice.seats
  assert.equal(reassigned.length,16)
  assert.equal(reassigned.find(s=>s.userId==='u0').deskId,'director')
  assert.ok(!reassigned.some(s=>s.userId==='u1'))
  assert.ok(!reassigned.some(s=>s.userId==='u2'))
  await expect(save(office,5),400)
  assert.equal((await expect(call('/api/audit'))).records.filter(r=>r.action.endsWith('-office')).length,5)
  console.log('易方达小镇管理验证通过：鉴权、组织、富凯单层工位、旧版兼容、多区切换、协作重验、并发保护和审计。')
  // Only an explicit venue request changes the roster. A dormant area,
  // unrelated message directory, or legacy office editor stays independent.
  const sceneRead = async (venue, id = 'u0', status = 200) => {
    const response = await transport(id)('https://local.test/v1/messaging/directory', {
      method:'GET', headers:{'x-ework-digital-office':'1','x-ework-digital-venue':venue}
    })
    assert.equal(response.status,status)
    return (await response.json()).digitalOffice
  }
  for (const invalid of ['unknown','constructor','__proto__']) await sceneRead(invalid,'u0',400)
  assert.deepEqual(occupantIds(await sceneRead('theater','u23')),[])
  const theater = await sceneRead('theater')
  assert.equal(theater.layout,'theater-v1')
  assert.deepEqual(theater.seats,[])
  assert.equal(theater.presence.venue,'office')
  // Use separate actors for the theater and desk-plan tests. An owner
  // choosing the theater cannot occupy an office seat at the same time.
  const guests = [18,19]
  const viewers = guests.map(i=>'u'+i)
  await move(viewers[1],'theater')
  assert.deepEqual(occupantIds(await sceneRead('theater')),['u19'])
  const base = (await expect(call())).areas[0]
  const movie = {...base,layout:'theater-v1',mode:'selected',members:guests.map(member),seats:[pin(guests[0],'cinema-5-8')]}
  const meal = {...base,layout:'mcdonalds-v1',mode:'inherit',members:[],seats:[pin(0,'booth1a')]}
  const saveVenue = (venue,area,revision=5,extra={}) => save(area,revision,{venue,...extra})
  for(const override of [
    {layout:main.layout},{seats:[pin(guests[0],'cinema-2-4')]},{seats:[pin(guests[0],'cinema-entry')]},
    {seats:[pin(guests[0],'table1a')]},{seats:[pin(guests[0],'cinema-6-0')]},{seats:[pin(guests[0],'cinema-2-2'),pin(guests[1],'cinema-2-2')]},
    {id:null},{name:'其他办公区'},{mode:'inherit',members:[member(1)],seats:[]}
  ]) await expect(saveVenue('theater',{...movie,...override}),400)
  for (const [venue,room,id] of [['theater',movie,'cinema-0-0'],['mcdonalds',meal,'rail0']])
    await expect(saveVenue(venue,{...room,seats:[pin(0,id,2)]}),400)
  await expect(saveVenue('theater',movie,5,{activate:true}),400)
  await expect(saveVenue('invalid',movie),400)
  await expect(saveVenue('constructor',movie),400)
  await expect(saveVenue('mcdonalds',{...meal,seats:[pin(0,'order0')]}),400)
  await expect(saveVenue('theater',movie))
  await expect(saveVenue('mcdonalds',meal),409)
  await expect(saveVenue('mcdonalds',meal,6))
  const labels = (await expect(call('/api/audit'))).records.map(r => r.targetLabel)
  assert.ok(labels.some(label => label.includes(' · 餐厅 · 固定 1 席')))
  assert.ok(labels.some(label => label.includes(' · 方达剧院 · 固定 1 席')))
  assert.ok(labels.some(label => label.includes(' · 数字富凯 · 固定 18 席')))
  await move('u0','theater')
  assert.ok(occupantIds(await sceneRead('theater')).includes('u0'))
  await run("DELETE FROM digital_office_presence WHERE user_id='u0'")
  await move(viewers[0],'theater')
  await move(viewers[1],'theater',0,409)
  const unpinned = (await sceneRead('theater',viewers[1])).presence
  assert.deepEqual({...unpinned,allowed:unpinned.allowed.toSorted()},{venue:'theater',revision:1,allowed:legacyVenues,theaterOrg:'ef'})
  assert.deepEqual((await sceneRead('office',viewers[1])).presence.allowed.toSorted(),legacyVenues)
  const cinema = await sceneRead('theater')
  const theaterInbox = await checkTalks({mf,call,expect,tokens,area:cinema.id,db})
  assert.deepEqual(cinema.seats.map(s=>s.userId).sort(),viewers)
  assert.ok(cinema.seats.some(s=>s.userId===viewers[0] && s.deskId==='cinema-5-8'))
  assert.deepEqual((await sceneRead('mcdonalds')).seats,[])
  assert.equal((await read('u0')).digitalOffice.seats[0].deskId,'director')
  assert.equal((await read('u0',false)).digitalOffice,undefined)
  const visitorLink = new EWork(transport('u0'))
  const visitor = new Office(visitorLink, await visitorLink.attach('u0','theater'))
  await visitor.command({action:'set-presence',venue:'mcdonalds',revision:0})
  assert.equal(visitor.snapshot().area.venue,'theater')
  assert.equal(visitor.snapshot().presence.venue,'mcdonalds')
  const reserved=await expect(call())
  assert.equal(reserved.members.find(m=>m.id==='u0').presenceVenue,'mcdonalds')
  assert.deepEqual(reserved.areas[0].seats.find(s=>s.memberId===member(0)),pin(0,'director'))
  assert.ok(!(await sceneRead('office')).seats.some(s=>s.userId==='u0'))
  assert.deepEqual((await sceneRead('mcdonalds',viewers[0])).seats,[{userId:'u0',floor:1,deskId:'booth1a'}])
  assert.ok(!(await read(viewers[0])).digitalOffice.seats.some(s=>viewers.includes(s.userId)))
  await assert.rejects(visitor.command({action:'set-presence',venue:'office',revision:0}),e=>e.status===409)
  const audience = visitor.snapshot()
  assert.deepEqual(audience.agents.map(p=>p.id),viewers)
  assert.equal(audience.agents[0].deskId,'cinema-5-8')
  const approval = visitor.draft({target:'*',text:'不会发送',mode:'same',version:audience.version}).plan
  await visitor.command({action:'refresh',venue:'mcdonalds'})
  assert.deepEqual(visitor.snapshot().agents.map(p=>p.deskId),['booth1a'])
  await visitor.refresh()
  assert.equal(visitor.snapshot().agents[0].deskId,'booth1a')
  await assert.rejects(visitor.command({action:'send',id:approval.id}),e=>e.status===409)
  await assert.rejects(visitor.command({action:'refresh',venue:'constructor'}),e=>e.status===400)
  await Promise.all([visitor.refresh(),visitor.refresh('theater')])
  assert.equal(visitor.snapshot().agents.length,2)
  await visitor.command({action:'set-presence',venue:'office',revision:1})
  await visitor.refresh('office')
  assert.equal(visitor.snapshot().agents[0].deskId,'director')
  await visitor.close()
  await expect(save({...base,members:[],seats:[],scenes:{theater:{mode:'all'}}},7))
  assert.deepEqual((await sceneRead('mcdonalds')).seats,[])
  assert.deepEqual((await sceneRead('theater')).seats,cinema.seats)
  assert.deepEqual((await sceneRead('theater')).presence.allowed.toSorted(),legacyVenues)
  const latest=await expect(call())
  assert.deepEqual(latest.areas[0].scenes.mcdonalds.seats,meal.seats)
  assert.deepEqual(latest.areas[0].scenes.theater.members,movie.members)
  await expect(save({...backup,id:created.id},8,{activate:true}))
  assert.deepEqual(occupantIds(await sceneRead('theater')),viewers)
  assert.equal((await sceneRead('theater')).id,created.id)
  assert.deepEqual(await theaterInbox(viewers[0]),[])
  await expect(save({...latest.areas[0],name:'改名后'},9,{activate:true}))
  assert.deepEqual((await sceneRead('theater')).seats,cinema.seats)
  assert.equal((await sceneRead('theater')).name,'改名后')
  const extra = ['d33','d34','d35','d36','d37','d38','d39']
  const pins = extra.map((id,i) => pin(i+3,id))
  await expect(save({...latest.areas[0],mode:'selected',members:pins.map(p=>p.memberId),seats:pins},10))
  const restoredOffice = (await read('u0')).digitalOffice
  const restored = restoredOffice.seats
  assert.equal(restored.length,7)
  assert.deepEqual(restoredOffice.visitors,['u0'])
  for (const [i,id] of extra.entries()) assert.equal(restored.find(s=>s.userId==='u'+(i+3))?.deskId,id)
  assert.deepEqual((await sceneRead('theater')).seats,cinema.seats)
  console.log('富凯新增七个工位验证通过，固定后可以通过通讯录读回。')
  console.log('餐厅与方达剧院验证通过，无名单入场、座位校验、跨场景隔离、旧版保存和切换办公区正常。')
  // The identical area id in another organization must never address the first
  // organization's plan. A permission granted by one group stays inside it.
  const otherSave = (area,revision,organizationId='other') => call(otherPath,{area,revision,organizationId,
    reason:'另一组织',operationId:crypto.randomUUID(),activate:false})
  const beforeOther = await expect(call())
  const otherMain = (await expect(call(otherPath))).areas[0]
  await expect(otherSave(otherMain,0,'ef'),409)
  await expect(otherSave({...otherMain,seats:[pin(3,'d0')]},0),400)
  await expect(otherSave({...otherMain,name:'二号厅'},0))
  const afterOther = await expect(call())
  assert.equal(afterOther.revision,beforeOther.revision)
  assert.deepEqual(afterOther.areas,beforeOther.areas)
  assert.equal((await expect(call(otherPath))).revision,1)
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',4)")
  await move('u23','office')
  const combined=await sceneRead('office','u0')
  assert.deepEqual(combined.presence.allowed.toSorted(),legacyVenues)
  assert.deepEqual(occupantIds(combined),[...occupantIds(restoredOffice),'u23'].sort())
  assert.deepEqual(combined.presence.theaters.map(t=>t.org),['ef','other'])
  assert.deepEqual((await sceneRead('theater','u0')).presence.allowed.toSorted(),legacyVenues)
  // Other venues still use direct shared membership. Leaving the restaurant
  // invalidates a pending task even when both accounts belong to another group.
  await move('u0','mcdonalds',2)
  await run("DELETE FROM digital_office_presence WHERE user_id='u23'")
  await move('u23','mcdonalds')
  const shared = new EWork(transport('u23'))
  const watch = new Office(shared,await shared.attach('u23','mcdonalds'))
  const watching = watch.snapshot()
  assert.deepEqual(watching.agents.map(a=>a.id).sort(),['u0','u23'])
  const pending = watch.draft({target:'u0',text:'仅验证收件人',mode:'same',version:watching.version}).plan
  for(const [index,scene] of ['theater','mcdonalds'].entries()) {
    await move('u0',scene,3+index,200,{},scene==='theater'?'ef':undefined)
    if (!index) await assert.rejects(watch.command({action:'send',id:pending.id}),e=>e.status===409)
    const admin=await expect(call(otherPath))
    assert.equal(admin.members.find(m=>m.id==='u0').presenceVenue,scene==='theater'?null:scene)
    assert.equal(admin.revision,1)
    for(const viewed of ['office','mcdonalds','theater','library']) {
      const neighbors=occupantIds(await sceneRead(viewed,'u23'))
      assert.equal(neighbors.includes('u0'),scene===viewed && scene!=='theater')
      assert.ok(neighbors.every(id=>id==='u0'||id==='u23'))
      const efOnly=occupantIds(await sceneRead(viewed,viewers[0]))
      assert.equal(efOnly.includes('u0'),scene===viewed)
      assert.ok(!efOnly.includes('u23'))
    }
  }
  await watch.close()
  const write = venue=>transport('u23')(presenceUrl,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({venue,revision:1})})
  const outcomes = await Promise.all([write('theater'),write('mcdonalds')])
  assert.deepEqual(outcomes.map(r=>r.status).sort(),[200,409])
  const won = outcomes[0].status===200?'theater':'mcdonalds'
  assert.equal((await sceneRead('office','u23')).presence.venue,won)
  assert.deepEqual(occupantIds(await sceneRead('theater','u0')),[])
  assert.deepEqual(occupantIds((await auditorium('u0','ef')).digitalOffice),viewers)
  assert.deepEqual(occupantIds((await auditorium('u0','other')).digitalOffice),won==='theater'?['u23']:[])
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id='u23'")
  const alone=await new EWork(transport('u23')).attach('u23',won)
  assert.deepEqual(alone.organizationIds,[])
  assert.deepEqual(alone.agents.map(a=>a.id),['u23'])
  assert.ok(!occupantIds(await sceneRead(won,'u0')).includes('u23'))
  await move('u23','office',2)
  assert.deepEqual(occupantIds(await sceneRead('office','u23')),['u23'])
  assert.deepEqual((await sceneRead(won,'u23')).presence.allowed.toSorted(),legacyVenues)
  assert.deepEqual(occupantIds(await sceneRead(won,'u23')),[])
  const library = {...base,layout:'library-v1',mode:'selected',members:[member(3),member(4)],
    seats:[pin(3,'reading-a1'),pin(4,'reading-c6')]}
  const original = await expect(call())
  const revision = original.revision
  const saveLibrary = patch => saveVenue('library',{...library,...patch},revision)
  for (const seats of [[pin(3,'cinema-2-2')],[pin(3,'reading-c7')],[pin(3,'reading-a2'),pin(4,'reading-a2')]])
    await expect(saveLibrary({seats}),400)
  await expect(saveLibrary({layout:'theater-v1'}),400)
  await expect(saveLibrary({seats:[pin(3,'reading-a1',2)]}),400)
  await expect(saveLibrary({}))
  await expect(saveLibrary({}),409)
  assert.deepEqual((await expect(call())).areas[0].seats,original.areas[0].seats)
  assert.deepEqual((await auditorium('u0','ef')).digitalOffice.seats,cinema.seats)
  await move('u5','library')
  assert.deepEqual(occupantIds(await sceneRead('library','u3')),['u5'])
  await move('u5','office',1)
  await move('u3','library')
  await move('u4','library')
  await move('u4','office',0,409)
  const reading = await sceneRead('library','u3')
  assert.equal(reading.layout,'library-v1')
  assert.deepEqual(reading.seats,(await sceneRead('library','u4')).seats)
  assert.deepEqual(reading.seats.map(s=>s.userId+' '+s.deskId).sort(),['u3 reading-a1','u4 reading-c6'])
  assert.deepEqual(occupantIds(await sceneRead('library','u23')),[])
  assert.equal((await expect(call())).members.find(m=>m.id==='u4').presenceVenue,'library')
  const oldWire=await read('u3')
  assert.ok(!JSON.stringify(oldWire.digitalOffice).includes('library'))
  const legacy = scope(oldWire,null,'u3')
  assert.notEqual(legacy.presence.venue,'office')
  assert.ok(!legacy.agents.some(a=>['u3','u4'].includes(a.id)))
  assert.equal((await new EWork(transport('u3')).attach('u3')).presence.venue,'library')
  const joined = new EWork(transport('u3'))
  const readers = new Office(joined, await joined.attach('u3','library'))
  const group = readers.snapshot()
  assert.deepEqual(group.agents.map(a=>a.id).sort(),['u3','u4'])
  const ask = readers.draft({target:'u4',text:'共读目录',mode:'same',version:group.version}).plan
  await move('u4','office',1)
  await assert.rejects(readers.command({action:'send',id:ask.id}),e=>e.status===409)
  assert.deepEqual(occupantIds(await sceneRead('library','u3')),['u3'])
  await readers.close()
  // Batch seats supply an idle assistant's default without moving an actual
  // visitor, changing an existing seat or impersonating a theater attendee.
  const beforeBatch = await expect(call())
  const priorLocations = await locations()
  const withBatch = {...library,seats:[...library.seats,
    {...pin(6,'reading-b2'),join:true},{...pin(5,'reading-b3'),join:true}]}
  await expect(saveVenue('library',withBatch,beforeBatch.revision))
  await expect(saveVenue('library',withBatch,beforeBatch.revision),409)
  const afterBatch = await expect(call())
  const batchSeats = afterBatch.areas[0].scenes.library.seats
  assert.deepEqual(batchSeats.slice(0,2),library.seats)
  assert.equal(batchSeats[2].joined,afterBatch.revision)
  assert.deepEqual(await locations(),priorLocations)
  assert.equal((await sceneRead('library','u3')).seats.find(s=>s.userId==='u6').deskId,'reading-b2')
  assert.ok(await officeSpeaker(db,'u3','u6','library'))
  assert.equal(await officeSpeaker(db,'u3','u5','library'),undefined)
  assert.ok(!occupantIds(await sceneRead('office','u4')).includes('u6'))
  assert.ok(!occupantIds(await sceneRead('library','u23')).includes('u6'))
  const batchFilm = {...movie,seats:[...movie.seats,{...pin(6,'cinema-1-1'),join:true}]}
  await expect(saveVenue('theater',batchFilm,afterBatch.revision))
  assert.equal((await auditorium('u1','ef')).digitalOffice.seats.find(s=>s.userId==='u6').deskId,'cinema-1-1')
  assert.ok(!occupantIds((await auditorium('u0','other')).digitalOffice).includes('u6'))
  await auditorium('u23','other',403)
  assert.ok(await officeSpeaker(db,viewers[0],'u6','theater','ef'))
  assert.equal(await officeSpeaker(db,viewers[0],'u6','theater','other'),undefined)
  assert.ok(!occupantIds(await sceneRead('library','u3')).includes('u6'))
  assert.equal(await officeSpeaker(db,'u3','u6','library'),undefined)
  assert.deepEqual(await locations(),priorLocations)
  await move('u6','library')
  assert.ok(!occupantIds((await auditorium('u1','ef')).digitalOffice).includes('u6'))
  assert.equal((await sceneRead('library','u3')).seats.find(s=>s.userId==='u6').deskId,'reading-b2')
  console.log('批量排座验证通过，保留手动座位，未入场分身按组织加入，用户选择优先且不代替本人联机。')
  console.log('图书馆验证通过，迁移保留在场信息，双方座位一致，旧客户端兼容，离场后任务重验。')
  console.log('共同组织、个人联系人隔离、跨组织配置、单一场景、移出组织、过期收件人和双设备并发验证通过。')
} finally {await mf.dispose()}
