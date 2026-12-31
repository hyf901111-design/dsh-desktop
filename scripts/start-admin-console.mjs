import { readFile } from 'node:fs/promises'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { createCloudflareDatabase } from '../services/admin-console/cloudflare.mjs'
import { startAdminServer } from '../services/admin-console/server.mjs'
const args=process.argv.slice(2),local=args.includes('--local'),migrate=args.includes('--migrate')
const portArg=args.find(a=>a.startsWith('--port=')),port=portArg?Number(portArg.split('=')[1]):local?4319:4318
let db,mf
if(local){
  const {Miniflare,convertV4MiniflareOptions}=await import('miniflare')
  mf=new Miniflare(convertV4MiniflareOptions({workers:[{modules:true,script:'export default {fetch(){return new Response("local")}}',compatibilityDate:'2026-08-27',d1Databases:{ACCOUNTS_DB:'admin-local'},r2Buckets:['TOWN_MEDIA']}]}))
  const localDb=await mf.getD1Database('ACCOUNTS_DB')
  db={townMedia:await mf.getR2Bucket('TOWN_MEDIA'),prepare:sql=>localDb.prepare(sql),batch:statements=>localDb.batch(statements),exec:sql=>localDb.exec(sql),environment:'local',label:'本地验证数据'}
  const migrations=['0001_accounts.sql','0002_research_boards.sql','0003_admin_console.sql','0005_ai_quota.sql','0006_ai_quota_controls.sql','0007_feedback_images.sql','0008_feedback_session_logs.sql','0009_account_client_versions.sql','0010_yigoutong.sql','0011_user_display_name.sql','0016_yigoutong_multiple_organizations.sql','0018_invite_display_names.sql','0026_yigoutong_assistant_sync.sql','0041_digital_office.sql','0042_digital_office_presence.sql','0043_digital_office_library.sql',
    '0044_digital_office_notices.sql', '0045_digital_office_talks.sql', '0046_town_notice_media.sql',
    '0047_town_homes.sql','0048_town_points.sql','0049_town_guide.sql','0050_town_construction.sql',
    '0051_residential_areas.sql','0052_town_decor.sql','0053_town_interiors.sql','0054_town_honor_walls.sql',
    '0055_theater_membership.sql','0056_invite_organization.sql']
  for(const name of migrations){
    const sql=await readFile(new URL(`../services/accounts/migrations/${name}`,import.meta.url),'utf8')
    await db.exec(sql.replace(/^--.*$/gm,'').replaceAll('\n',' '))
  }
  const {passwordHash,hash}=await import('../services/accounts/auth.js')
  await db.prepare('INSERT INTO invites(hash,expires_at,max_uses) VALUES(?,?,100)').bind(hash('synthetic-admin-local-invite'),Math.floor(Date.now()/1000)+86400*7).run()
  const pw=passwordHash('local-fixture-password')
  await db.prepare("INSERT INTO yigoutong_organizations VALUES('office-test','易方达',unixepoch(),unixepoch())").run()
  const names=['沈知夏','陈宇','林玮','王欣','周岚','张云','测试账号','郑青','许远','黄沐','赵桐','吴言','何悦','叶帆','辛羽','谢南','乐清','曾临','程雨','陈宇','韩欣','顾遥']
  for(let i=0;i<names.length;i++){
    const id=crypto.randomUUID()
    await db.prepare('INSERT INTO users(id,username,password_hash,invite_hash,created_at) VALUES(?,?,?,?,?)').bind(id,['researcher01','chen_yu','lin_wei','wang_xin','analyst02','zhang_yun','test_user','odyssey_team'][i] ?? 'demo_'+i,pw,hash('synthetic-admin-local-invite'),Math.floor(Date.now()/1000)-i*86400).run()
    await db.prepare('UPDATE users SET display_name=? WHERE id=?').bind(names[i],id).run()
    await db.prepare("INSERT INTO yigoutong_org_assignments(organization_id,user_id,created_at) VALUES('office-test',?,unixepoch())").bind(id).run()
    if(i!==7)await db.prepare("INSERT INTO yigoutong_assistant_sync VALUES(?,'athena:personal','profile',1,?)")
      .bind(id,JSON.stringify({character:['athena','apollo','helen'][i%3], name:names[i], groupMentionEnabled:i!==8})).run()
    const version=['2.1.10','2.1.9','2.0.12','2.1.10-beta.1',null,'1.9.8'][i%6]
    if(version)await db.prepare('INSERT INTO account_client_versions(user_id,version,reported_at) VALUES(?,?,?)').bind(id,version,Date.now()).run()
    if(i<4)await db.prepare('INSERT INTO sessions(hash,user_id,expires_at) VALUES(?,?,?)').bind(hash('synthetic-session-'+i),id,Math.floor(Date.now()/1000)+2592000-i*3600).run()
    if(i===6)await db.prepare('UPDATE users SET disabled=1 WHERE id=?').bind(id).run()
    for(let j=0;j<4+i;j++)await db.prepare('INSERT INTO usage_events(id,user_id,capability,started_at,status) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),id,['fund-research','tushare','datayes-mcp'][j%3],Math.floor(Date.now()/1000)-j*86400,j%5===0?503:200).run()
  }
}else db=await createCloudflareDatabase()
if(migrate){
  if(!local){
    const exists=await db.prepare("SELECT name FROM sqlite_master WHERE name='admin_audit'").first()
    if(!exists)await db.batch([db.prepare(await readFile(new URL('../services/accounts/migrations/0003_admin_console.sql',import.meta.url),'utf8')),db.prepare("INSERT INTO d1_migrations(name) VALUES('0003_admin_console.sql')")])
  }
  console.log('管理数据表已核验。')
}
if(args.includes('--migrate-only')){await mf?.dispose();process.exit(0)}
const instance=(local?'local':'production')+(port===(local?4319:4318)?'':'-'+port)
const runtimeDirectory=join(homedir(),'Library/Application Support/EWork Odyssey Admin',instance)
const app=await startAdminServer({db,actor:userInfo().username,port,runtimeDirectory,openOffice:args.includes('--office')})
console.log(`EWork Odyssey 管理后台 · ${db.label}\n地址：${app.origin}\n本机启动入口：${app.launcher}\n仅监听本机；管理凭据不会打印到终端。`)
if(args.includes('--open'))execFile(process.platform==='darwin'?'open':'xdg-open',[app.launcher],error=>{if(error)console.error('浏览器未能自动打开，请手动打开上方本机启动入口。')})
for(const signal of ['SIGINT','SIGTERM'])process.once(signal,async()=>{await app.close();await mf?.dispose();process.exit(0)})
