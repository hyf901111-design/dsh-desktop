// Run the real office dispatcher and messaging Worker with two disposable
// accounts. Inference stays in this process. Never contact a live account.
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'
import { hash } from '../services/accounts/auth.js'
import { EWork } from '../packages/digital-efund/tools/ework.mjs'
import { Office } from '../packages/digital-efund/tools/tasks.mjs'

const bundle = await build({ stdin: { resolveDir: process.cwd(), contents: `
  import messaging from './services/messaging/worker.js'
  export default {async fetch(req, env, ctx) {
    const bound = {...env, HOSTED_GROUP_AI:{async answer(args) {
      const response = await env.GENERATE.fetch("https://model.test/",{method:"POST",body:JSON.stringify(args)})
      if (!response.ok) throw Error("simulated inference failure")
      return response.text()
    }}}
    if (new URL(req.url).pathname === "/drain") {
      await messaging.queue({},bound)
      return new Response("done")
    }
    return messaging.fetch(req,bound,ctx)
  }}
` }, bundle:true, write:false, format:'esm', platform:'neutral', external:['node:*'] })
const calls = []
let pending
const mf = new Miniflare(convertV4MiniflareOptions({workers:[{
  modules:true, script:bundle.outputFiles[0].text, compatibilityDate:'2026-08-27', compatibilityFlags:['nodejs_compat'],
  d1Databases:{ACCOUNTS_DB:'office-replies'},
  r2Buckets:['MESSAGING_ATTACHMENTS'],
  serviceBindings:{async GENERATE(request) {
    const input = await request.json()
    calls.push(input)
    if (pending) await pending()
    return new Response(input.requestId.startsWith('office-') ? '早上好，今天一起加油。' : '这是点名回应。')
  }},
  outboundService(){throw Error('Unexpected external request')}
}]}))
let office
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  const dir = 'services/accounts/migrations/'
  for (const file of (await readdir(dir)).sort()) {
    const n = parseInt(file,10)
    if (n<=4 || (n>=10 && n<=37 && n!==18) || (n>=41 && n<=43) || n===55)
      await db.exec((await readFile(dir+file,'utf8')).replace(/^--.*$/gm,'').replaceAll('\n',' '))
  }
  const run = (sql,...args) => db.prepare(sql).bind(...args).run()
  await run("INSERT INTO yigoutong_organizations VALUES('ef','易方达',1,1),('other','外部',1,1)")
  await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('local',unixepoch()+3600,100)")
  const tokens = new Map()
  for (const [id,name] of [['u0','安安'],['u1','小岚'],['u2','外部用户'],['u3','已关闭'],['u4','其他场景']]) {
    const token = hash(crypto.randomUUID())
    tokens.set(id,token)
    await run("INSERT INTO users(id,username,display_name,password_hash,created_at,invite_hash,disabled) VALUES(?,?,?,'fake',unixepoch(),'local',0)",id,id,name)
    await run('INSERT INTO sessions VALUES(?,?,unixepoch()+3600)',hash(token),id)
    await run('INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES(?,?,1)',id==='u2'?'other':'ef',id)
    await run("INSERT INTO yigoutong_assistant_sync VALUES(?,'athena:personal','profile',1,?)",id,JSON.stringify({
      character:'athena',name:'旧名称',persona:'温和简洁-'+id,groupMentionEnabled:id!=='u3',
      groupSharedMemory:'private-group-detail',knowledgeFolderId:'private-folder',model:{provider:'ework-ark',model:'doubao-seed-2.1-lite'},
      instructionSkills:[{name:'文字校对',description:'修正错句',instructions:'按需纠正错字'}],
    }))
  }
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES('u4','theater',1,unixepoch())")
  const routes=[]
  const base = 'https://local.test/v1/messaging'
  const transport = id => (url,init={}) => {
    const {pathname} = new URL(url)
    assert.ok(pathname.startsWith('/v1/messaging/'))
    routes.push(pathname.slice('/v1/messaging'.length))
    const headers = new Headers(init.headers)
    headers.set('authorization','Bearer '+tokens.get(id))
    headers.set('x-ework-im-contact-participation','1')
    return mf.dispatchFetch(base+url.split('/v1/messaging')[1],{...init,headers})
  }
  const read = async (id,path) => {
    const response = await transport(id)(base+path)
    assert.equal(response.status,200)
    return response.json()
  }
  const conversations = async () => {
    const state=[]
    for (const id of ['u0','u1']) state.push([(await read(id,'/directory')).rooms,(await read(id,'/history?after=0')).items])
    const tables = ['yigoutong_rooms','yigoutong_room_members','yigoutong_contact_assistant_rooms',
      'yigoutong_send_receipts','yigoutong_deliveries','yigoutong_mail','yigoutong_account_history','yigoutong_history_messages',
      'ework_group_knowledge_tasks']
    for (const table of tables) state.push((await db.prepare('SELECT * FROM '+table+' ORDER BY 1').all()).results)
    return state
  }
  const reply = base+'/digital-office/reply'
  const request = (patch={},id='u0') => transport(id)(reply,{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({id:crypto.randomUUID(),ownerId:'u1',text:'大家好',mode:'same',venue:'office',...patch})})
  const before = await conversations()
  assert.equal((await mf.dispatchFetch(reply,{method:'POST',body:'{}'})).status,401)
  assert.equal((await mf.dispatchFetch(reply)).status,405)
  for (const patch of [{ownerId:'u0'},{venue:'bad'},{mode:'delegate'},{text:' '},{text:'x'.repeat(8001)},
    {id:'bad'},{persona:'pretend'},{roomId:crypto.randomUUID()},{userId:'u1'},{assistantId:'child'}])
    assert.equal((await request(patch)).status,400,JSON.stringify(patch).slice(0,30))
  for (const ownerId of ['u2','u3','u4','missing']) assert.equal((await request({ownerId})).status,403)
  assert.equal((await request({venue:'library'})).status,403)
  assert.equal((await request({},'u3')).status,403)
  const membership=await db.prepare("SELECT membership_id FROM yigoutong_org_assignments WHERE user_id='u0'").first()
  await run("INSERT INTO digital_office_settings VALUES('ef',1,'test',?,unixepoch())",
    JSON.stringify([{id:'test',name:'指定席',mode:'selected',members:[membership.membership_id],seats:[]}]))
  assert.equal(calls.length,0)
  assert.equal((await request()).status,403)
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES('u1','office',1,unixepoch()),('u0','office',1,unixepoch())")
  assert.equal((await request()).status,200)
  assert.equal((await request({ownerId:'u0'},'u1')).status,200)
  assert.equal(calls.length,2)
  calls.length=0
  await run("DELETE FROM digital_office_settings WHERE organization_id='ef'")
  const link = new EWork(transport('u0'))
  const directory = await link.attach('u0')
  assert.equal(directory.officeReplies,true)
  assert.deepEqual(directory.agents.map(a=>a.id).sort(),['u0','u1'])
  office = new Office(link,directory)
  const saved = new Map()
  office.checkpoint = ({job})=>saved.set(job.id,structuredClone(job))
  const officeSession = 'session-'+crypto.randomUUID()
  const post = async text => {
    const result = await office.command({action:'post',version:office.version,text,officeSession})
    assert.equal(result.posted.text,text)
    return result.posted.id
  }
  const completed = async id => {
    for (let i=0;i<200;i++) {
      const part = saved.get(id)?.parts[0]
      if (part?.status==='failed') assert.fail(part.error)
      if (part?.status==='answered') return part
      await delay(50)
    }
    assert.fail('Timed out waiting for local scene reply')
  }
  routes.length=0
  const casual = await completed(await post('大家早上好'))
  assert.equal(casual.answer,'早上好，今天一起加油。')
  assert.equal(casual.to,undefined)
  assert.equal(casual.agent.id,'u1')
  assert.deepEqual(routes.filter(path=>path!=='/directory' && !path.startsWith('/assistant-sync/')),['/digital-office/reply'])
  assert.equal(calls.length,1)
  const turn=calls[0]
  assert.equal(turn.userId,'u0')
  assert.equal(turn.model,'doubao-seed-2.1-lite')
  assert.match(turn.requestId,/^office-/)
  assert.match(turn.messages[0].content,/温和简洁-u1/)
  assert.match(turn.messages[0].content,/小岚的数字分身/)
  assert.doesNotMatch(JSON.stringify(turn),/private-|旧名称|温和简洁-u0|按需纠正错字/)
  const skill = await request({text:'请用文字校对修正错字'})
  assert.equal(skill.status,200)
  assert.deepEqual(Object.keys(await skill.json()).sort(),['id','text'])
  assert.match(JSON.stringify(calls.at(-1).messages),/按需纠正错字/)
  assert.deepEqual(await conversations(),before)
  console.log('ordinary speech: scene answer saved; zero room, reception, mailbox, task or history changes on either account')
  pending=()=>run("UPDATE yigoutong_assistant_sync SET revision=revision+1 WHERE user_id='u1'")
  assert.equal((await request()).status,403)
  pending=()=>run("UPDATE digital_office_presence SET venue='library',revision=2 WHERE user_id='u1'")
  assert.equal((await request()).status,403)
  pending=undefined
  assert.equal((await request()).status,403)
  await run("UPDATE digital_office_presence SET venue='office',revision=3 WHERE user_id='u1'")
  assert.deepEqual(await conversations(),before)
  console.log('authorization: wrong scene, disabled profile, foreign organization and in-flight changes blocked')
  const addressed=await post('@小岚 只回复我一句话')
  for (let i=0;i<100 && saved.get(addressed)?.parts[0].status==='sending';i++) await delay(25)
  await mf.dispatchFetch('https://local.test/drain')
  const direct=await completed(addressed)
  assert.equal(direct.answer,'这是点名回应。')
  const after=await conversations()
  for (const [rooms,history] of after.slice(0,2)) {
    assert.equal(rooms.length,1)
    assert.ok(history.length>=2)
    assert.match(JSON.stringify(history),/这是点名回应/)
    assert.doesNotMatch(JSON.stringify(history),/大家早上好|一起加油/)
  }
  const again=await completed(await post('现在大家有什么想法？'))
  assert.equal(again.answer,casual.answer)
  assert.doesNotMatch(JSON.stringify(calls.at(-1).messages),/只回复我一句话|这是点名回应/)
  assert.deepEqual(await conversations(),after)
  assert.equal(office.snapshot().jobs.length,3)
  console.log('explicit mention: both parties see the direct turn; following public turn stays in the scene; 3 scene records retained')
  // Two real orgs, one viewer. A delayed or guessed request must not make
  // a member of the previous auditorium speak in the new one.
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',1)")
  await run("INSERT INTO digital_office_presence(user_id,venue,revision,updated_at) VALUES('u2','theater',1,unixepoch())")
  const send = (route,org,body) => transport('u0')(base+'/digital-office/'+route,{
    method:'POST',headers:{'content-type':'application/json',...(org && {'x-ework-organization':org})},
    body:JSON.stringify(body),
  })
  const choose = async (org,revision) => {
    const response = await send('presence',org,{venue:'theater',revision})
    assert.equal(response.status,200)
  }
  const speak = (org,ownerId) => send('reply',org,{
    venue:'theater',ownerId,id:crypto.randomUUID(),mode:'same',text:'同场交流',
  })
  await choose('ef',1)
  const beforeTheater=calls.length
  for (const [org,ownerId] of [['ef','u2'],['other','u2'],[undefined,'u4']])
    assert.equal((await speak(org,ownerId)).status,403)
  assert.equal(calls.length,beforeTheater)
  assert.equal((await speak('ef','u4')).status,200)
  pending=()=>choose('other',2)
  assert.equal((await speak('ef','u4')).status,403)
  pending=undefined
  assert.equal((await speak('other','u2')).status,200)
  assert.equal((await speak('ef','u4')).status,403)
  await run("DELETE FROM yigoutong_org_assignments WHERE organization_id='other' AND user_id='u0'")
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',2)")
  assert.equal((await speak('other','u2')).status,403)
  console.log('theater reply: selected room required on both sides, switching during inference and rejoining denied')
} finally {
  await office?.close()
  await mf.dispose()
}
