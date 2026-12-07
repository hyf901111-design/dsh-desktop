import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {setTimeout as delay} from 'node:timers/promises'
import {build} from 'esbuild'
import {Miniflare,convertV4MiniflareOptions} from 'miniflare'
import {passwordHash} from '../services/accounts/auth.js'
import {notificationsPage} from '../services/collaboration/repository.js'

const built=await build({entryPoints:['services/admin-console/worker.mjs'],bundle:true,write:false,format:'esm',platform:'neutral',external:['node:*']})
const origin='https://admin.test'
const deliveryFixture=`
export class TestNotifications {
  async fetch(request) {
    const {userId,notification}=await request.json()
    return new Response(null, {status:userId && notification.category==='adminBroadcast' && notification.message==='第一行\\n第二行 <文本>' ? 204 : 400})
  }
}`
const mf=new Miniflare(convertV4MiniflareOptions({workers:[{modules:true,script:built.outputFiles[0].text+deliveryFixture,compatibilityDate:'2026-08-27',compatibilityFlags:['nodejs_compat'],bindings:{ADMIN_ORIGIN:origin,ADMIN_CSRF_SECRET:'a'.repeat(64)},d1Databases:{ACCOUNTS_DB:'admin-online-test'},durableObjects:{RESEARCH_NOTIFICATIONS:'TestNotifications'}}]}))
try{
  const db=await mf.getD1Database('ACCOUNTS_DB')
  for(const name of ['0001_accounts.sql','0002_research_boards.sql','0003_admin_console.sql','0004_admin_auth.sql','0005_ai_quota.sql','0006_ai_quota_controls.sql','0009_account_client_versions.sql','0011_user_display_name.sql'])await db.exec(readFileSync(new URL('../services/accounts/migrations/'+name,import.meta.url),'utf8').replaceAll('\n',' '))
  await db.prepare('UPDATE ai_quota_pool SET first_start=unixepoch()-3600,first_end=unixepoch()+2592000 WHERE id=1').run()
  const accountId=crypto.randomUUID()
  await db.prepare('INSERT INTO admin_accounts(id,username,password_hash,created_at) VALUES(?,?,?,?)').bind(accountId,'admin',passwordHash('synthetic-admin-password'),Math.floor(Date.now()/1000)).run()
  async function call(path,{data,cookie,csrf,ip='192.0.2.1',requestOrigin=origin,...extra}={}){
    const r=await mf.dispatchFetch(origin+path,{method:data?'POST':'GET',headers:{'cf-connecting-ip':ip,...(data?{'content-type':'application/json',origin:requestOrigin}:{}),...(cookie?{cookie}:{}),...(csrf?{'x-admin-csrf':csrf}:{}),...extra},...(data?{body:JSON.stringify(data)}:{})})
    return {status:r.status,cookie:r.headers.get('set-cookie'),headers:r.headers,data:await r.json()}
  }
  assert.equal((await call('/api/users')).status,401)
  assert.equal((await call('/api/organizations')).status,401)
  assert.equal((await call('/api/users',{authorization:'Bearer '+'a'.repeat(64)})).status,401)
  assert.equal((await call('/api/ai-quota')).status,401)
  assert.equal((await call('/api/ai-quota/reset',{data:{}})).status,401)
  assert.equal((await call('/api/auth/login',{data:{username:'admin',password:'wrong-password'}})).status,401)
  assert.equal((await call('/api/auth/login',{data:{username:'admin',password:'synthetic-admin-password'},requestOrigin:'https://evil.test'})).status,403)
  const login=await call('/api/auth/login',{data:{username:'admin',password:'synthetic-admin-password'}})
  assert.equal(login.status,200,JSON.stringify(login.data));assert.match(login.cookie,/__Host-odyssey_admin=/);assert.match(login.cookie,/Secure/);assert.match(login.cookie,/HttpOnly/);assert.match(login.cookie,/SameSite=Strict/)
  const cookie=login.cookie.split(';')[0],context=await call('/api/context',{cookie}),csrf=context.data.csrf
  assert.equal(context.data.mode,'online');assert.equal(context.data.actor,'admin')
  assert.equal((await call('/api/organizations',{cookie})).data.code,'MIGRATION_REQUIRED')
  await db.exec(readFileSync(new URL('../services/accounts/migrations/0010_yigoutong.sql',import.meta.url),'utf8')
    .replace(/^--.*$/gm,'').replaceAll('\n',' '))
  await db.exec(readFileSync(new URL('../services/accounts/migrations/0016_yigoutong_multiple_organizations.sql',import.meta.url),'utf8').replaceAll('\n',' '))
  assert.equal((await call('/api/users',{cookie})).status,200)
  assert.equal((await call('/api/users',{cookie,'sec-fetch-site':'cross-site'})).status,403)
  assert.equal((await call('/api/invites',{cookie,data:{}})).status,403)
  assert.equal((await call('/api/invites',{cookie,csrf,requestOrigin:'https://evil.test',data:{}})).status,403)
  const created=await call('/api/invites',{cookie,csrf,data:{operationId:crypto.randomUUID(),reason:'线上认证聚焦测试',count:1,days:7,maxUses:3,label:'synthetic'}})
  assert.equal(created.status,200,JSON.stringify(created.data))
  const clientId=crypto.randomUUID()
  await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,?,?,unixepoch())')
    .bind(clientId,'quota_fixture','synthetic-hash',created.data.invites[0].id).run()
  const quota=await call('/api/ai-quota',{cookie})
  assert.equal(quota.status,200,JSON.stringify(quota.data))
  assert.equal(quota.data.eligibleUsers,1)
  assert.equal(quota.data.month.limit,900000)
  assert.equal((await call('/api/ai-quota/settings',{cookie,data:{}})).status,403)
  assert.equal((await call('/api/ai-quota/reset',{cookie,data:{}})).status,403)
  const quotaPath='/api/users/'+clientId+'/ai-quota'
  const quotaInput={operationId:crypto.randomUUID(),reason:'聚焦测试额度审计',fiveHourLimit:30,weekLimit:150,paused:false,version:0}
  assert.equal((await call(quotaPath,{cookie,data:quotaInput})).status,403)
  assert.equal((await call(quotaPath,{cookie,csrf,data:quotaInput})).status,200)
  const quotaDetail=await call('/api/users/'+clientId,{cookie})
  assert.equal(quotaDetail.data.aiQuota.fiveHourLimit,30)
  assert.equal(quotaDetail.data.aiQuota.weekLimit,150)
  assert.equal(quotaDetail.data.user.displayName,null)
  const namePath='/api/users/'+clientId+'/display-name'
  const nameInput=displayName=>({operationId:crypto.randomUUID(),reason:'聚焦验证显示名称',displayName})
  const chineseName=nameInput('  林小伟  ')
  assert.equal((await call(namePath,{data:chineseName})).status,401)
  assert.equal((await call(namePath,{cookie,data:chineseName})).status,403)
  assert.equal((await call(namePath,{cookie,csrf,data:chineseName})).data.displayName,'林小伟')
  assert.equal((await call(namePath,{cookie,csrf,data:chineseName})).status,409)
  const searchName=(await call('/api/users?q='+encodeURIComponent('林小'),{cookie})).data.users[0]
  assert.equal(searchName.username,'quota_fixture')
  assert.equal(searchName.displayName,'林小伟')
  const updateName=displayName=>call(namePath,{cookie,csrf,data:nameInput(displayName)})
  for(const value of [false,'evil\u202E123','evil\t','\uD800','名'.repeat(61)])assert.equal((await updateName(value)).status,400)
  const longValidName='🚀'.repeat(60)
  assert.equal((await updateName(longValidName)).data.displayName,longValidName)
  assert.equal((await updateName('　 ')).data.displayName,null)
  assert.equal((await updateName('重新设置')).status,200)
  assert.equal((await updateName(null)).data.displayName,null)
  const unchangedIdentity=(await call('/api/users/'+clientId,{cookie})).data.user
  assert.equal(unchangedIdentity.username,'quota_fixture')
  assert.equal(unchangedIdentity.displayName,null)
  const disabledId=crypto.randomUUID()
  await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at,disabled) VALUES(?,?,?,?,unixepoch(),1)')
    .bind(disabledId,'disabled_fixture','synthetic-hash',created.data.invites[0].id).run()
  const broadcastPath='/api/notifications/broadcast'
  const broadcast={operationId:crypto.randomUUID(),title:'验收通知',message:'第一行\n第二行 <文本>'}
  assert.equal((await call(broadcastPath,{data:broadcast})).status,401)
  assert.equal((await call(broadcastPath,{cookie,data:broadcast})).status,403)
  assert.equal((await call(broadcastPath,{cookie,csrf,requestOrigin:'https://evil.test',data:broadcast})).status,403)
  assert.equal((await call(broadcastPath,{cookie,csrf,data:{...broadcast,message:'   '}})).status,400)
  const sent=await Promise.all([call(broadcastPath,{cookie,csrf,data:broadcast}),call(broadcastPath,{cookie,csrf,data:broadcast})])
  assert.deepEqual(sent.map(item=>item.status).sort(),[200,409])
  assert.deepEqual(sent.find(item=>item.status===200).data,{ok:true,operationId:broadcast.operationId,recipientCount:2})
  const pages=await Promise.all([clientId,disabledId].map(id=>notificationsPage({ACCOUNTS_DB:db},id)))
  for(const page of pages){
    assert.equal(page.notifications.length,1)
    const n=page.notifications[0]
    assert.equal(n.category,'adminBroadcast')
    assert.equal(n.boardTitle,broadcast.title)
    assert.equal(n.message,broadcast.message)
    assert.equal(n.readAt,null)
  }
  assert.notEqual(pages[0].notifications[0].notificationId,pages[1].notifications[0].notificationId)
  assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM research_notification_outbox').first()).n,2)
  const delivered=()=>db.prepare('SELECT COUNT(*) AS n FROM research_notification_outbox WHERE delivered_at IS NOT NULL').first()
  for(let attempt=0;attempt<50&&(await delivered()).n<2;attempt++)await delay(40)
  assert.equal((await delivered()).n,2)
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM admin_audit WHERE action='broadcast-notification'").first()).n,1)
  async function organizationAction(path, data) {
    return call('/api/organizations'+path, {cookie,csrf,data:{operationId:crypto.randomUUID(),reason:'组织管理聚焦测试',...data}})
  }
  assert.equal((await call('/api/organizations',{cookie,data:{}})).status,403)
  assert.equal((await organizationAction('',{name:'\u0000Invalid'})).status,400)
  const createInput={name:'同事协作组',operationId:crypto.randomUUID()}
  const organization=await organizationAction('',createInput)
  assert.equal(organization.status,200,JSON.stringify(organization.data))
  assert.equal((await organizationAction('',createInput)).status,409)
  assert.equal((await organizationAction('',{name:'同事协作组'})).status,409)
  const second=(await organizationAction('',{name:'另一组织'})).data.id
  const orgPath='/'+organization.data.id
  const orgMembers=()=>call('/api/organizations'+orgPath+'/members',{cookie})
  const candidates=(id=organization.data.id)=>call('/api/organizations/available-users?q=fixture&organizationId='+id,{cookie})
  assert.deepEqual((await candidates()).data.users.map(user=>user.id),[clientId])
  assert.equal((await organizationAction(orgPath+'/add-member',{userId:disabledId})).status,409)
  const add=await organizationAction(orgPath+'/add-member',{userId:clientId})
  assert.equal(add.status,200,JSON.stringify(add.data))
  assert.deepEqual((await candidates(second)).data.users.map(user=>user.id),[clientId])
  assert.equal((await candidates()).data.total,0)
  const anotherId=crypto.randomUUID()
  await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at,disabled) VALUES(?,?,?,?,unixepoch(),0)')
    .bind(anotherId,'another_fixture','synthetic-hash',created.data.invites[0].id).run()
  assert.equal((await organizationAction('/'+second+'/add-member',{userIds:[clientId,disabledId,anotherId]})).status,409)
  const secondMembers=()=>call('/api/organizations/'+second+'/members',{cookie})
  assert.equal((await secondMembers()).data.total,0)
  const originalSeat=await db.prepare('SELECT membership_id FROM yigoutong_organization_members WHERE user_id=?').bind(clientId).first()
  const batch=await organizationAction('/'+second+'/add-member',{userIds:[clientId,anotherId,anotherId]})
  assert.equal(batch.status,200,JSON.stringify(batch.data))
  assert.deepEqual((await secondMembers()).data.members.map(user=>user.id),[anotherId,clientId])
  assert.equal((await candidates(second)).data.total,0)
  const detail=(await orgMembers()).data
  assert.equal(detail.members[0].username,'quota_fixture')
  assert.equal((await organizationAction(orgPath+'/rename',{name:'新名称',updatedAt:detail.organization.updatedAt})).status,200)
  assert.equal((await organizationAction(orgPath+'/delete',{updatedAt:detail.organization.updatedAt})).status,409)
  const listed=(await call('/api/organizations?q='+encodeURIComponent('新名称'),{cookie})).data
  assert.equal(listed.total,1)
  assert.equal(listed.organizations[0].memberCount,1)
  const removeInput={userId:clientId,membershipId:detail.members[0].membershipId}
  assert.equal((await organizationAction(orgPath+'/remove-member',removeInput)).status,200)
  assert.equal((await candidates()).data.total,2)
  assert.equal((await secondMembers()).data.total,2)
  const seat=await db.prepare('SELECT membership_id,organization_id FROM yigoutong_organization_members WHERE user_id=?').bind(clientId).first()
  assert.deepEqual(seat,{membership_id:originalSeat.membership_id,organization_id:second})
  const retryInput={userId:clientId,operationId:crypto.randomUUID()}
  const repeatedAdds=await Promise.all([
    organizationAction(orgPath+'/add-member',retryInput),
    organizationAction(orgPath+'/add-member',retryInput)
  ])
  assert.deepEqual(repeatedAdds.map(result=>result.status).sort(),[200,409])
  assert.equal((await organizationAction(orgPath+'/remove-member',removeInput)).status,409)
  assert.equal((await orgMembers()).data.members.length,1)
  assert.equal((await organizationAction(orgPath+'/delete',{updatedAt:listed.organizations[0].updatedAt})).status,200)
  assert.equal((await orgMembers()).status,404)
  assert.equal((await secondMembers()).data.total,2)
  const audit=await call('/api/audit',{cookie});assert.equal(audit.data.records[0].actor,'admin')
  const organizationAudit=audit.data.records.filter(record=>record.action.includes('organization'))
  assert.equal(organizationAudit.length,8)
  assert.ok(organizationAudit.every(record=>record.actor==='admin'&&record.reason==='组织管理聚焦测试'))
  const nameAudit=audit.data.records.filter(record=>record.action==='update-user-display-name')
  assert.equal(nameAudit.length,5)
  assert.ok(nameAudit.every(record=>record.actor==='admin'&&record.targetId===clientId))
  assert.equal((await call('/api/bootstrap',{data:{code:'a'.repeat(64)}})).status,401)
  const session2=await call('/api/auth/login',{data:{username:'admin',password:'synthetic-admin-password'}})
  const changed=await call('/api/auth/password',{cookie,csrf,data:{currentPassword:'synthetic-admin-password',password:'changed-synthetic-password'}})
  assert.equal(changed.status,200,JSON.stringify(changed.data))
  assert.equal((await call('/api/users',{cookie})).status,401)
  assert.equal((await call('/api/users',{cookie:session2.cookie.split(';')[0]})).status,401)
  assert.equal((await call('/api/auth/login',{data:{username:'admin',password:'synthetic-admin-password'}})).status,401)
  const newLogin=await call('/api/auth/login',{data:{username:'admin',password:'changed-synthetic-password'}})
  assert.equal(newLogin.status,200)
  const nextCookie=newLogin.cookie.split(';')[0],nextContext=await call('/api/context',{cookie:nextCookie})
  assert.equal((await call('/api/auth/logout',{cookie:nextCookie,csrf:nextContext.data.csrf,data:{}})).status,200)
  assert.equal((await call('/api/users',{cookie:nextCookie})).status,401)
  for(let i=0;i<10;i++)await call('/api/auth/login',{ip:'192.0.2.99',data:{username:'nonexistent',password:'bad-password'}})
  assert.equal((await call('/api/auth/login',{ip:'192.0.2.99',data:{username:'admin',password:'changed-synthetic-password'}})).status,429)
  console.log('PASS 线上管理员：独立登录、客户端令牌隔离、显示名称、AI 额度、组织及成员管理、Secure Cookie、Origin/CSRF、登录限流、审计身份、改密撤销全部设备和退出失效。')
}finally{await mf.dispose()}
