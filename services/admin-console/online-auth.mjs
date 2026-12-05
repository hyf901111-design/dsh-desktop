import {createHmac,randomBytes,randomUUID,timingSafeEqual} from 'node:crypto'
import {hash,passwordHash} from '../accounts/auth.js'
import {AdminError} from './repository.mjs'
import {readAdminBody,apiJson} from './api.mjs'

const now=()=>Math.floor(Date.now()/1000)
const COOKIE='__Host-odyssey_admin'
const cookie=(token,maxAge=28800)=>`${COOKIE}=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`
const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
function verify(password,stored=''){
  const valid=/^scrypt-v1:[a-f0-9]{32}:[a-f0-9]{64}$/.test(stored)
  const candidate=passwordHash(password,valid?stored.split(':')[1]:'0'.repeat(32))
  return valid&&same(candidate,stored)
}
export function configured(env){return !!env.ACCOUNTS_DB&&/^[a-f0-9]{64}$/.test(env.ADMIN_CSRF_SECRET||'')}
function csrfFor(token,env){return createHmac('sha256',Buffer.from(env.ADMIN_CSRF_SECRET,'hex')).update(token).digest('hex')}
export async function authenticateAdmin(request,env){
  const token=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)
  if(!/^[a-f0-9]{64}$/.test(token||''))return null
  const admin=await env.ACCOUNTS_DB.prepare('SELECT a.id,a.username,s.hash AS sessionHash,s.expires_at AS expiresAt FROM admin_sessions s JOIN admin_accounts a ON a.id=s.admin_id WHERE s.hash=? AND s.expires_at>? AND a.disabled=0').bind(hash(token),now()).first()
  return admin?{...admin,csrf:csrfFor(token,env)}:null
}
export function requireCsrf(request,admin){if(!same(request.headers.get('x-admin-csrf'),admin.csrf))throw new AdminError('操作校验失败，请刷新后重试',403)}
async function limit(db,key,max){
  const t=now(),row=await db.prepare('INSERT INTO admin_login_limits(key,count,expires_at) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN expires_at<=? THEN 1 ELSE count+1 END,expires_at=CASE WHEN expires_at<=? THEN ? ELSE expires_at END RETURNING count').bind(key,t+900,t,t,t+900).first()
  if(row.count>max)throw new AdminError('登录尝试过多，请15分钟后重试',429)
}
export async function loginAdmin(request,env){
  const ip=request.headers.get('cf-connecting-ip');if(!ip)throw new AdminError('登录服务暂不可用',503)
  await limit(env.ACCOUNTS_DB,'ip:'+hash(ip),10)
  const input=await readAdminBody(request)
  if(typeof input.username!=='string'||!/^[A-Za-z0-9_-]{3,32}$/.test(input.username)||typeof input.password!=='string'||input.password.length<1||input.password.length>128)throw new AdminError('用户名或密码错误',401)
  await limit(env.ACCOUNTS_DB,'user:'+hash(input.username.toLowerCase()),30)
  const admin=await env.ACCOUNTS_DB.prepare('SELECT id,username,password_hash,disabled FROM admin_accounts WHERE username=? COLLATE NOCASE').bind(input.username).first()
  const valid=verify(input.password,admin?.password_hash)
  if(!valid||!admin||admin.disabled)throw new AdminError('用户名或密码错误',401)
  const token=randomBytes(32).toString('hex'),sessionHash=hash(token),expiresAt=now()+28800
  const result=await env.ACCOUNTS_DB.batch([
    env.ACCOUNTS_DB.prepare('INSERT INTO admin_sessions(hash,admin_id,expires_at,created_at) SELECT ?,id,?,? FROM admin_accounts WHERE id=? AND password_hash=? AND disabled=0').bind(sessionHash,expiresAt,now(),admin.id,admin.password_hash),
    env.ACCOUNTS_DB.prepare("INSERT INTO admin_audit(id,actor,action,target_id,target_label,reason,created_at) SELECT ?,?,'admin-login',?,?, '管理员登录',? WHERE EXISTS(SELECT 1 FROM admin_sessions WHERE hash=?)").bind(randomUUID(),admin.username,admin.id,admin.username,now(),sessionHash)
  ])
  if(result[0].meta.changes!==1)throw new AdminError('账号状态已变化，请重新登录',401)
  return new Response(JSON.stringify({ok:true,csrf:csrfFor(token,env)}),{headers:{'content-type':'application/json','set-cookie':cookie(token),'cache-control':'no-store'}})
}
export async function logoutAdmin(admin,env){
  await env.ACCOUNTS_DB.batch([
    env.ACCOUNTS_DB.prepare('DELETE FROM admin_sessions WHERE hash=?').bind(admin.sessionHash),
    env.ACCOUNTS_DB.prepare("INSERT INTO admin_audit(id,actor,action,target_id,target_label,reason,created_at) VALUES(?,?,'admin-logout',?,?, '管理员退出登录',?)").bind(randomUUID(),admin.username,admin.id,admin.username,now())
  ])
  return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','set-cookie':cookie('',0),'cache-control':'no-store'}})
}
export async function changeAdminPassword(request,admin,env){
  await limit(env.ACCOUNTS_DB,'password:'+admin.id,10)
  const input=await readAdminBody(request)
  if(typeof input.currentPassword!=='string'||input.currentPassword.length>128||typeof input.password!=='string'||input.password.length<12||input.password.length>128)throw new AdminError('新密码须为12–128个字符')
  if(input.currentPassword===input.password)throw new AdminError('新密码不能与当前密码相同')
  const current=await env.ACCOUNTS_DB.prepare('SELECT password_hash FROM admin_accounts WHERE id=? AND disabled=0').bind(admin.id).first()
  if(!verify(input.currentPassword,current?.password_hash))throw new AdminError('当前密码错误')
  const nextHash=passwordHash(input.password)
  const results=await env.ACCOUNTS_DB.batch([
    env.ACCOUNTS_DB.prepare('UPDATE admin_accounts SET password_hash=?,password_changed_at=? WHERE id=? AND password_hash=? AND disabled=0 AND EXISTS(SELECT 1 FROM admin_sessions WHERE hash=? AND expires_at>?)').bind(nextHash,now(),admin.id,current.password_hash,admin.sessionHash,now()),
    env.ACCOUNTS_DB.prepare('DELETE FROM admin_sessions WHERE admin_id=? AND EXISTS(SELECT 1 FROM admin_accounts WHERE id=? AND password_hash=?)').bind(admin.id,admin.id,nextHash),
    env.ACCOUNTS_DB.prepare("INSERT INTO admin_audit(id,actor,action,target_id,target_label,reason,created_at) SELECT ?,?,'admin-password',?,?, '管理员修改密码并撤销全部会话',? WHERE EXISTS(SELECT 1 FROM admin_accounts WHERE id=? AND password_hash=?)").bind(randomUUID(),admin.username,admin.id,admin.username,now(),admin.id,nextHash)
  ])
  if(results[0].meta.changes!==1)throw new AdminError('管理会话已变化，请重新登录后修改密码',401)
  return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','set-cookie':cookie('',0),'cache-control':'no-store'}})
}
