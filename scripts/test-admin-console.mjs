import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { build } from 'esbuild'
import { Miniflare, convertV4MiniflareOptions } from 'miniflare'

const built = await build({
  stdin: { contents: `import { handleAccountRequest } from './services/accounts/auth.js'; import { AdminRepository } from './services/admin-console/repository.mjs'; import { handleAdminApi } from './services/admin-console/api.mjs'; export default { fetch(request,env) { return new URL(request.url).pathname.startsWith('/v1/account/') ? handleAccountRequest(request,env) : handleAdminApi(request,new AdminRepository(env.ACCOUNTS_DB,{actor:'test-admin'})); } }`, resolveDir: process.cwd() },
  bundle: true, write: false, format: 'esm', platform: 'neutral', external: ['node:*']
})
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ modules: true, script: built.outputFiles[0].text, compatibilityDate: '2026-08-27', compatibilityFlags: ['nodejs_compat'], d1Databases: { ACCOUNTS_DB: 'test-admin' } }] }))
try {
  const db = await mf.getD1Database('ACCOUNTS_DB')
  for (const name of ['0001_accounts.sql','0002_research_boards.sql','0003_admin_console.sql']) await db.exec(readFileSync(new URL(`../services/accounts/migrations/${name}`,import.meta.url),'utf8').replaceAll('\n',' '))
  const call = async (path, data, token) => {
    const r = await mf.dispatchFetch(`http://admin.test${path}`, { method: data ? 'POST' : 'GET', headers: { 'content-type':'application/json','cf-connecting-ip':'192.0.2.10',...(token ? {authorization:`Bearer ${token}`} : {}) }, ...(data ? {body:JSON.stringify(data)} : {}) })
    return { status:r.status, data:await r.json() }
  }
  const action = (data={}) => ({ operationId:crypto.randomUUID(), reason:'聚焦验证操作', ...data })
  const inviteInput = action({count:2,maxUses:1,days:7,label:'聚焦验证'})
  let r=await call('/api/invites',inviteInput)
  assert.equal(r.status,200,JSON.stringify(r.data));assert.equal(r.data.invites.length,2)
  const code=r.data.invites[0].code, inviteId=r.data.invites[0].id, unusedId=r.data.invites[1].id
  assert.equal((await call('/api/invites',inviteInput)).status,409)
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM invites').first()).n,2)
  r=await call('/v1/account/register',{username:'admin_test',password:'initial-password-123',invite:code})
  assert.equal(r.status,200,JSON.stringify(r.data))
  const {user,token}=r.data
  await db.exec(readFileSync(new URL('../services/accounts/migrations/0011_user_display_name.sql',import.meta.url),'utf8'))
  const detail=await call(`/api/users/${user.id}`)
  assert.equal(detail.data.user.displayName,null)
  assert.ok(detail.data.user.lastLoginAt);assert.equal(detail.data.user.sessionCount,1)
  assert.equal(JSON.stringify(detail.data).includes(token),false)
  assert.equal(JSON.stringify(detail.data).includes('password_hash'),false)
  assert.equal((await call('/v1/account/register',{username:'admin_test2',password:'initial-password-123',invite:code})).status,400)
  await db.prepare('INSERT INTO usage_events(id,user_id,capability,started_at,status) VALUES(?,?,?,?,200)').bind(crypto.randomUUID(),user.id,'fund-research',Math.floor(Date.now()/1000)).run()
  assert.ok((await call(`/api/users/${user.id}`)).data.user.lastSeenAt)
  r=await call(`/api/users/${user.id}/reset-password`,action())
  assert.equal(r.status,200,JSON.stringify(r.data));assert.ok(r.data.password.length>=20)
  assert.equal((await call('/v1/account/me',null,token)).status,401)
  assert.equal((await call('/v1/account/login',{username:'admin_test',password:'initial-password-123'})).status,401)
  const login=await call('/v1/account/login',{username:'admin_test',password:r.data.password});assert.equal(login.status,200)
  r=await call(`/api/users/${user.id}/status`,action({disabled:true}));assert.equal(r.status,200)
  assert.equal((await call('/v1/account/me',null,login.data.token)).status,401)
  assert.equal((await call(`/api/users/${user.id}/status`,action({disabled:false}))).status,200)
  assert.equal((await call('/v1/account/me',null,login.data.token)).status,401)
  assert.equal((await call(`/api/users/${user.id}/revoke-sessions`,action())).status,200)
  assert.equal((await call(`/api/invites/${inviteId}/status`,action({disabled:true}))).status,200)
  assert.equal((await call(`/api/invites/${inviteId}/status`,action({disabled:false}))).status,200)
  assert.equal((await call('/api/invites')).data.invites.find(i=>i.id===inviteId).status,'exhausted')
  await db.exec(readFileSync(new URL('../services/accounts/migrations/0009_account_client_versions.sql',import.meta.url),'utf8').replaceAll('\n',' '))
  const listUser = async () => (await call('/api/users?q=admin_test')).data.users[0]
  assert.equal((await listUser()).clientVersion, null)
  await db.prepare('INSERT INTO account_client_versions(user_id,version,reported_at) VALUES(?,?,?)')
    .bind(user.id,'1.9.0-rc.1',Date.now()).run()
  assert.equal((await listUser()).clientVersion, '1.9.0-rc.1')
  assert.equal((await call('/api/users?q=admin_test')).data.total,1)
  assert.equal((await call('/api/users?q=%27%20OR%201%3D1--')).data.total,0)
  assert.equal((await call('/api/usage?days=30')).data.totals.requests,1)
  assert.equal((await call('/api/overview')).data.totalUsers,1)
  assert.equal((await call('/api/collaboration')).status,200)
  const audit=await call('/api/audit');assert.ok(audit.data.total>=6)
  assert.equal(JSON.stringify(audit.data).includes(code),false)
  assert.equal(JSON.stringify(audit.data).includes('scrypt-v1'),false)
  assert.equal((await call(`/api/users/${user.id}/reset-password`,{operationId:crypto.randomUUID(),reason:''})).status,400)
  assert.equal((await call('/api/invites',action({count:21,maxUses:1,days:7}))).status,400)
  assert.equal((await call('/api/usage?days=10000')).status,400)
  // The already redeemed invitation must not switch to expired at the deadline.
  await db.prepare('UPDATE invites SET expires_at=unixepoch() WHERE hash=?').bind(inviteId).run()
  const fixtures=[
    ['available',1,3600,0],['expired',1,0,0],['expired',0,-3600,0],
    ['exhausted',2,3600,0],['exhausted',2,-3600,0],['disabled',2,-3600,1],['disabled',0,3600,1]
  ]
  const expected=new Map([[inviteId,'exhausted'],[unusedId,'available']])
  for(const [status,uses,offset,disabled] of fixtures){
    const id=crypto.randomUUID().replaceAll('-','').repeat(2)
    await db.prepare('INSERT INTO invites(hash,max_uses,uses,expires_at,disabled) VALUES(?,2,?,unixepoch()+?,?)').bind(id,uses,offset,disabled).run()
    expected.set(id,status)
  }
  const listInvites=async status=>(await call('/api/invites?status='+status)).data
  for(const status of ['all','available','exhausted','expired','disabled']){
    const result=await listInvites(status)
    const matching=[...expected].filter(([,s])=>status==='all'||s===status)
    assert.equal(result.total,matching.length)
    assert.deepEqual(new Map(result.invites.map(i=>[i.id,i.status])),new Map(matching))
    assert.ok(result.nextExpiry>result.asOf)
  }
  assert.equal((await call('/api/overview')).data.availableInvites,(await listInvites('available')).total)
  assert.equal((await call('/api/invites?status=exhausted&q=聚焦验证')).data.total,1)
  assert.equal((await call('/api/invites?status=expired&q=聚焦验证')).data.total,0)
  for(const disabled of [true,false]){
    assert.equal((await call(`/api/invites/${inviteId}/status`,action({disabled}))).status,200)
    assert.equal((await listInvites('all')).invites.find(i=>i.id===inviteId).status,disabled?'disabled':'exhausted')
  }
  console.log('PASS 管理接口：登录时间、活动、真实账号改密与会话撤销、停用恢复、邀请码核销与失效状态筛选、幂等重试、参数化检索、用量及无敏感值审计。')
  await checkClientVersionOrder(db,call)
} finally { await mf.dispose() }

async function checkClientVersionOrder(db,call) {
  const older=Array.from({length:21},(_,i)=>'1.0.'+(i+1))
  const stable=['v2.10.0+build.9','2.10.0','2.10.0+build.42']
  const pre=['2.10.0-beta','2.10.0-rc.2','V2.10.0-rc.10']
  // The newest version belongs to a user outside the default first page.
  const versions=[null,'2.9.11',...pre,stable[2],...stable.slice(0,2),...older,'10.0.0',null]
  const prefix='version-test-',invite=crypto.randomUUID()
  await db.prepare('INSERT INTO invites(hash,max_uses,expires_at) VALUES(?,?,unixepoch()+600)').bind(invite,versions.length).run()
  const statements=[]
  for (const [index,version] of versions.entries()) {
    const id=prefix+index
    // Equal versions use registration time, then ID, regardless of sort direction.
    const createdAt=stable.includes(version)?(version===stable[2]?1:900):1000-index
    statements.push(db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at,disabled) VALUES(?,?,?,?,?,?)')
      .bind(id,id,'fixture',invite,createdAt,Number(index===0||version==='2.9.11')))
    if (version) statements.push(db.prepare('INSERT INTO account_client_versions(user_id,version,reported_at) VALUES(?,?,?)')
      .bind(id,version,Date.now()))
  }
  await db.batch(statements)
  const list=async (direction,page=1,status='all')=>{
    const response=await call('/api/users?'+new URLSearchParams({q:prefix,sort:'clientVersion',direction,page,status}))
    assert.equal(response.status,200)
    return response.data
  }
  for (const [direction,expected] of [
    ['asc',[...older,'2.9.11',...pre,...stable,'10.0.0']],
    ['desc',['10.0.0',...stable,...pre.slice().reverse(),'2.9.11',...older.slice().reverse()]]
  ]) {
    const first=await list(direction),second=await list(direction,2)
    assert.equal(first.total,versions.length)
    assert.equal(first.users.length,25)
    const users=[...first.users,...second.users]
    assert.deepEqual(users.map(u=>u.clientVersion),[...expected,null,null])
    assert.deepEqual(users.slice(-2).map(u=>u.id),[prefix+'0',prefix+(versions.length-1)])
  }
  assert.deepEqual((await list('desc',1,'disabled')).users.map(u=>u.clientVersion),['2.9.11',null])
  assert.equal((await call('/api/users?sort=clientVersion&direction=invalid')).status,400)
  console.log('PASS 用户客户端版本排序、筛选和跨页顺序')
}
