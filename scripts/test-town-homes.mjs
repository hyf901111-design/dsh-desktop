import {checkTownFloor} from './test-town-floor.mjs'
import {checkTownDecor} from './test-town-decor.mjs'
import { outerLots, outerAddresses, districtOf, address } from '../packages/digital-efund/tools/home-lots.mjs'
import { checkTownPoints } from './test-town-points.mjs'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function checkTownHomes({run,transport,expect,call,db,signIn}) {
  const url = 'https://local.test/v1/messaging/digital-office/homes'
  const admin = '/api/digital-office/homes?organizationId=ef'
  const read = async (id='u0',query='?org=ef',status=200) => {
    const response=await transport(id)(url+query,{method:'GET'})
    const value=await response.json()
    assert.equal(response.status,status,JSON.stringify(value).slice(0,160))
    return value
  }
  const place=(id,lot,org='ef',extra={})=>transport(id)(url.replace('/homes','/build'),{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...(org&&{org}),lot,...extra}),
  })
  async function build(id,lot,org='ef',status=200,extra={}) {
    const reply=await place(id,lot,org,extra)
    const result=await reply.json()
    assert.equal(reply.status,status,JSON.stringify({id,lot,result}).slice(0,200))
    if(status===200)assert.deepEqual(result,{lot})
  }
  const sites = outerAddresses
  assert.equal(sites.length,288)
  assert.equal(new Set(sites.map(address)).size,288)
  for(const [i,site] of outerLots.entries()){
    assert.equal(districtOf(1200001+i),-1-i)
    assert.equal(site.lots.length,24)
    assert.deepEqual(site.lots,sites.filter(lot=>districtOf(lot)===site.page))
  }
  const empty=await read()
  assert.deepEqual(empty.homes,[])
  assert.deepEqual(empty.vacantLots,Array.from({length:120},(_,i)=>i+1).concat(sites))
  assert.deepEqual((await expect(call(admin))).homes,[])
  assert.equal((await db.prepare("SELECT revision FROM digital_town_homes WHERE organization_id='ef'").first()).revision,3)
  assert.deepEqual((await read('solo','')).homes,[])
  assert.equal((await read('solo','')).vacantLots.length,120+sites.length)
  await read('solo','?mine=1',403)
  await read('u0','?org=ef&resident=u1',403)
  await build('solo',87,'ef',403)
  await build('solo',sites.at(-1)+1,'',400)
  await build('solo',sites.at(-1),'',200,{style:'riviera'})
  await build('solo',sites.at(-1),'')
  await build('solo',4,'',409)
  const personal=await read('solo','')
  assert.deepEqual(personal.organizations,[])
  assert.deepEqual(personal.homes.map(h=>[h.id,h.lot,h.mine]),[['solo',sites.at(-1),true]])
  assert.deepEqual(await read('solo','?mine=1'),{mine:true,shares:[]})
  await read('solo','?org=ef',403)
  await read('u0','?mine=1',403)
  await read('u0','?mine=1&resident=solo',400)
  await read('u0','?org=ef&resident=solo',403)
  await read('u0','?org=ef&resident=u20',403)
  await read('u23','?org=ef',403)
  await read('u23','?org=ef&resident=u0',403)
  await read('u0','?org=ef&resident=u23',403)
  await read('u0','?org=ef&resident=u21',403)
  await read('u0','?org=ef&org=other',400)
  await read('u0','?resident=u1',400)
  for(const lot of [0,1.5,-2,121,sites.at(-1)+1,'13',null]) await build('u0',lot,'ef',400)
  await build('u0',1,'ef',400,{owner:'u2'})
  await build('u0',1,'ef',400,{level:3})
  await build('u0',1,'other',403)
  await build('u0',1,'',403)
  await build('u21',1,'ef',403)
  await build('u23',1,'ef',403)
  assert.deepEqual((await read('u21')).vacantLots,[])
  assert.deepEqual((await read()).homes,[])
  const points=(path,data)=>transport('u4')(url.replace('/homes','/'+path),{
    method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)})
  assert.equal((await points('credits',{receipts:['1','2','3'].map(n=>n.repeat(64))})).status,200)
  assert.equal((await points('upgrade',{level:2})).status,409)
  assert.equal((await read('u4')).wallet.balance,30)
  const sameLot=await Promise.all([place('u2',3),place('u3',3)])
  assert.deepEqual(sameLot.map(r=>r.status).sort(),[200,409])
  const winner=sameLot[0].ok?'u2':'u3'
  const second=winner==='u2'?'u3':'u2'
  await build(winner,3)
  await build(winner,4,'ef',409)
  assert.equal((await read(winner)).vacantLots.length,0)
  assert.equal((await read(second)).vacantLots.length,119+sites.length)
  const double=await Promise.all([place(second,4),place(second,5)])
  assert.deepEqual(double.map(r=>r.status).sort(),[200,409])
  await build('u4',double[0].ok?5:4)
  await build('u1',2,'ef',400,{style:'alien'})
  await Promise.all([build('u0',1,'ef',200,{style:'timber'}),build('u1',2,'ef',200,{style:'bauhaus'})])
  await build('u1',2,'ef',200,{style:'nordic'})
  for(let i=5;i<=20;i++)await build('u'+i,i+1)
  const [one,two] = await Promise.all([read('u0',''),read()])
  assert.deepEqual(one,two)
  assert.equal(one.homes.length,20)
  assert.ok(!one.homes.some(h=>h.id==='u20'))
  assert.equal((await read('u20')).homes.find(h=>h.mine).id,'u20')
  assert.deepEqual(await read('u20','?org=ef&resident=u20'),{mine:true,shares:[]})
  assert.equal(new Set(one.homes.map(h=>h.blueprint)).size,20)
  assert.equal(one.homes.find(r=>r.mine).id,'u0')
  assert.equal(one.homes.find(r=>r.id==='u1').appearance.outfit,9)
  assert.doesNotMatch(JSON.stringify(one),/private-persona|voice|membership|account23|secret-password/)
  assert.deepEqual((await read('u23','')).homes,[])
  await build('u23',sites[0],'other')
  assert.deepEqual((await read('u23','')).homes.map(r=>r.id),['u23'])
  await checkTownPoints({transport, read, run})
  const list=await expect(call(admin))
  assert.equal(list.homes.filter(h=>h.private).length,1)
  const job=(lot,opts={})=>({organizationId:'ef',operationId:randomUUID(),reason:'本地验证换房',
    lot,key:list.homes[0].key,revision:list.revision,...opts})
  await expect(call(admin,job(50),'stale'),403)
  await expect(call(admin,job(50,{organizationId:'other'})),400)
  await expect(call(admin,job(50,{key:'removed'})),409)
  for(const n of [0,1,121,sites.at(-1)+1,1.5,'10']) await expect(call(admin,job(n)),400)
  const attempts=await Promise.all([call(admin,job(120)),call(admin,job(119))])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
  const home=async()=> (await read()).homes
  const current=await home()
  const fixed=current.find(r=>r.mine).lot
  assert.ok(fixed===120||fixed===119)
  assert.equal(current.find(r=>r.mine).blueprint,one.homes.find(r=>r.mine).blueprint)
  await expect(call(admin,job(2,{revision:list.revision+1})))
  assert.equal((await home()).find(r=>r.id===one.homes[1].id).lot,fixed)
  assert.equal((await home()).find(r=>r.mine).lot,2)
  assert.equal((await home()).find(r=>r.mine).level,3)
  assert.equal((await db.prepare("SELECT count(*) AS n FROM admin_audit WHERE action='move-town-home'").first()).n,2)
  // Same display names, but different owners, and a direct dual member.
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',3)")
  assert.equal((await read('u0','?org=other')).homes.some(h=>h.mine),false)
  await build('u0',sites[0],'other',409)
  await build('u0',sites[1],'other',200,{style:'nordic'})
  await build('u0',2,'other',409)
  await build('u0',sites[1],'other')
  const revision = list.revision+2
  await expect(call(admin,job(sites[0],{revision})))
  const outside = (await home()).find(h=>h.mine)
  assert.deepEqual([outside.lot,outside.level,outside.blueprint],[sites[0],3,one.homes.find(h=>h.mine).blueprint])
  assert.equal((await read('u23','')).homes[0].id,'u23')
  await expect(call(admin,job(2,{revision:revision+1})))
  const dual=await read('u0','?org=other')
  assert.equal(dual.organizations.length,2)
  assert.equal(dual.wallet.balance,10)
  assert.equal(dual.homes.find(r=>r.mine).level,3)
  assert.deepEqual(dual.homes.map(h=>h.id),['u23','u0'])
  assert.equal((await home()).length,20)
  await checkTownDecor({transport,read,run,db})
  await checkTownFloor({transport,read,run,db,expect,call})
  const a='a'.repeat(32), b='b'.repeat(32)
  await run(`INSERT INTO knowledge_shares VALUES
    (?,'u1','one.pdf','科学','upload',2,'secret',1,NULL),(?,'u0','two.md','研究','upload',3,'private',1,NULL)`,a,b)
  const files=()=>read('u0','?org=ef&resident=u1')
  assert.deepEqual(await files(),{mine:false,shares:[a]})
  assert.deepEqual(await read('u0','?org=ef&resident=u0'),{mine:true,shares:[b]})
  await read('u0','?org=other&resident=u1',403)
  await run('UPDATE knowledge_shares SET revoked_at=2 WHERE id=?',a)
  assert.deepEqual(await files(),{mine:false,shares:[]})
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id='u0' AND organization_id='other'")
  await read('u0','?org=other',403)
  await read('u0','?org=other&resident=u23',403)
  // A new roster from another department must never consume an existing lot.
  await run("INSERT INTO invites(hash,expires_at,max_uses) VALUES('homes',unixepoch()+3600,200)")
  await run(`WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<101)
    INSERT INTO users(id,username,display_name,password_hash,created_at,invite_hash,disabled)
    SELECT 'villa-'||i,'villa'||i,'模拟住户'||i,'x',unixepoch(),'homes',0 FROM seq`)
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) SELECT 'ef',id,5 FROM users WHERE id LIKE 'villa-%'")
  await run(`INSERT INTO yigoutong_assistant_sync SELECT id,'athena:personal','profile',1,'{"character":"athena"}' FROM users WHERE id LIKE 'villa-%'`)
  // Syncing 101 profiles must not put any homes onto the map.
  assert.equal((await home()).length,20)
  for(let i=1;i<=101;i++){
    const id='villa-'+i
    await signIn(id)
    const vacant=(await read(id)).vacantLots
    assert.ok(!vacant.includes(21)) // hidden twin's home cannot be overwritten
    if(i===1){
      assert.equal(vacant.length,99+sites.length)
      await build(id,21,'ef',409)
      await build(id,121,'ef',400)
    }
    if(i===100)assert.equal(vacant[0],121)
    await build(id,vacant[0])
  }
  const full=await home()
  assert.equal(full.length,121)
  assert.equal(new Set(full.map(h=>h.blueprint)).size,121)
  for(const old of one.homes) assert.equal(old.blueprint,full.find(h=>h.id===old.id).blueprint)
  assert.equal(new Set(full.map(h=>h.lot)).size,121)
  assert.equal(full.find(h=>h.mine).lot,2)
  assert.equal(full.find(h=>h.id===one.homes[1].id).lot,fixed)
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id LIKE 'villa-%'")
  await run("DELETE FROM sessions WHERE user_id LIKE 'villa-%'")
  await run("UPDATE users SET disabled=1 WHERE id LIKE 'villa-%'")
  assert.equal((await home()).length,20)
  console.log('社区住宅验证通过：121 位住户、外圈和社区互迁、确认选地、并发抢地、跨页建房、换房、并发与审计、同名分身、跨组织、撤权及共享撤回。')
}
