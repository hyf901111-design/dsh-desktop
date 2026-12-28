import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'

export async function checkTownHomes({run,transport,expect,call,db}) {
  const url = 'https://local.test/v1/messaging/digital-office/homes'
  const admin = '/api/digital-office/homes?organizationId=ef'
  const read = async (id='u0',query='?org=ef',status=200) => {
    const response=await transport(id)(url+query,{method:'GET'})
    const value=await response.json()
    assert.equal(response.status,status,JSON.stringify(value).slice(0,160))
    return value
  }
  await read('u23','?org=ef',403)
  await read('u23','?org=ef&resident=u0',403)
  await read('u0','?org=ef&resident=u23',403)
  await read('u0','?org=ef&resident=u21',403)
  await read('u0','?org=ef&org=other',400)
  await read('u0','?resident=u1',400)
  const [one,two] = await Promise.all([read('u0',''),read()])
  assert.deepEqual(one,two)
  assert.equal(one.homes.length,20)
  assert.equal(one.homes.find(r=>r.mine).id,'u0')
  assert.equal(one.homes.find(r=>r.id==='u1').appearance.outfit,9)
  assert.doesNotMatch(JSON.stringify(one),/private-persona|voice|membership|account23|secret-password/)
  assert.deepEqual((await read('u23','')).homes.map(r=>r.id),['u23'])
  const list=await expect(call(admin))
  const job=(lot,opts={})=>({organizationId:'ef',operationId:randomUUID(),reason:'本地验证换房',
    lot,key:list.homes[0].key,revision:list.revision,...opts})
  await expect(call(admin,job(50),'stale'),403)
  await expect(call(admin,job(50,{organizationId:'other'})),400)
  await expect(call(admin,job(50,{key:'removed'})),409)
  for(const n of [0,1,121,1.5,'10']) await expect(call(admin,job(n)),400)
  const attempts=await Promise.all([call(admin,job(120)),call(admin,job(119))])
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
  const home=async()=> (await read()).homes
  const current=await home()
  const fixed=current.find(r=>r.mine).lot
  assert.ok(fixed===120||fixed===119)
  await expect(call(admin,job(2,{revision:list.revision+1})))
  assert.equal((await home()).find(r=>r.id===one.homes[1].id).lot,fixed)
  assert.equal((await home()).find(r=>r.mine).lot,2)
  assert.equal((await db.prepare("SELECT count(*) AS n FROM admin_audit WHERE action='move-town-home'").first()).n,2)
  // Same display names, but different owners, and a direct dual member.
  await run("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('other','u0',3)")
  const dual=await read('u0','?org=other')
  assert.equal(dual.organizations.length,2)
  assert.deepEqual(dual.homes.map(h=>h.id),['u23','u0'])
  assert.equal((await home()).length,20)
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
  const full=await home()
  assert.equal(full.length,121)
  assert.equal(new Set(full.map(h=>h.lot)).size,121)
  assert.equal(full.find(h=>h.mine).lot,2)
  assert.equal(full.find(h=>h.id===one.homes[1].id).lot,fixed)
  await run("DELETE FROM yigoutong_org_assignments WHERE user_id LIKE 'villa-%'")
  await run("UPDATE users SET disabled=1 WHERE id LIKE 'villa-%'")
  assert.equal((await home()).length,20)
  console.log('社区住宅验证通过：121 位住户、自动补位、换房、并发与审计、同名分身、跨组织、撤权及共享撤回。')
}
