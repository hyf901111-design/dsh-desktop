import {readFile,writeFile,mkdir,chmod} from 'node:fs/promises'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'
import {createCloudflareDatabase} from '../services/admin-console/cloudflare.mjs'
import {passwordHash} from '../services/accounts/auth.js'

const db=await createCloudflareDatabase()
const migration='0004_admin_auth.sql'
if(!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='admin_accounts'").first()){
  await db.batch([db.prepare(await readFile(new URL('../services/accounts/migrations/'+migration,import.meta.url),'utf8')),db.prepare('INSERT INTO d1_migrations(name) VALUES(?)').bind(migration)])
}
const directory=join(homedir(),'Library/Application Support/EWork Odyssey Admin/online')
await mkdir(directory,{recursive:true,mode:0o700});await chmod(directory,0o700)
const credentialsFile=join(directory,'管理员登录信息.txt'),secretFile=join(directory,'worker-secret.json')
const username='admin',existing=await db.prepare('SELECT id FROM admin_accounts WHERE username=?').bind(username).first()
if(!existing){
  let password
  try{password=(await readFile(credentialsFile,'utf8')).match(/^初始密码：(.+)$/m)?.[1]}catch{}
  if(!password){password=randomBytes(32).toString('base64url');await writeFile(credentialsFile,`EWork Odyssey 线上管理后台\n\n访问地址：https://admin.evanarts.com\n管理员用户名：${username}\n初始密码：${password}\n\n初始密码由本机随机生成，仅在本文件保存。建议登录后点击「修改密码」，设置你自己的管理员密码。改密后本文件中的初始密码失效。不要转发或提交此文件。\n`,{mode:0o600,flag:'wx'})}
  await chmod(credentialsFile,0o600)
  await db.prepare('INSERT INTO admin_accounts(id,username,password_hash,created_at) VALUES(?,?,?,unixepoch())').bind(randomUUID(),username,passwordHash(password)).run()
}
try{const stored=JSON.parse(await readFile(secretFile,'utf8'));if(!/^[a-f0-9]{64}$/.test(stored.ADMIN_CSRF_SECRET))throw Error('invalid')}catch(error){if(error.code!=='ENOENT')throw Error('本机Worker密钥文件格式异常，拒绝自动覆盖');await writeFile(secretFile,JSON.stringify({ADMIN_CSRF_SECRET:randomBytes(32).toString('hex')}),{mode:0o600,flag:'wx'})}
await chmod(secretFile,0o600)
console.log(`独立管理员${existing?'已存在，未重置':'已创建'}：${username}\n初始登录信息：${credentialsFile}\n部署密钥文件已准备，未打印秘密值。`)
