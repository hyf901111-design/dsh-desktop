import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startAdminServer } from '../services/admin-console/server.mjs'
import { request as httpRequest } from 'node:http'
const dir=await mkdtemp(join(tmpdir(),'odyssey-admin-test-'))
await writeFile(join(dir,'index.html'),'<h1>Admin</h1>')
const db={prepare:()=>({bind(){return this},first:async()=>({name:'admin_audit'})}),environment:'local',label:'本地验证数据'}
const app=await startAdminServer({db,actor:'security-test',port:0,assets:dir})
try {
  const request=(path,init={})=>fetch(app.origin+path,{redirect:'manual',...init})
  assert.equal((await request('/api/context')).status,401)
  const badHost=await new Promise((resolve,reject)=>{const r=httpRequest(app.origin,{headers:{host:'evil.example'}},response=>{response.resume();resolve(response.statusCode)});r.on('error',reject);r.end()})
  assert.equal(badHost,403)
  assert.equal((await request('/api/bootstrap',{method:'POST',headers:{origin:'https://evil.example','content-type':'application/json'},body:JSON.stringify({code:app.bootstrap})})).status,403)
  assert.equal((await request('/api/bootstrap',{method:'POST',headers:{origin:app.origin,'content-type':'application/json'},body:'{"code":"wrong"}'})).status,401)
  const response=await request('/api/bootstrap',{method:'POST',headers:{origin:app.origin,'content-type':'application/json'},body:JSON.stringify({code:app.bootstrap})})
  assert.equal(response.status,200)
  const cookie=response.headers.get('set-cookie'),{csrf}=await response.json()
  assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/)
  const headers={cookie:cookie.split(';')[0]}
  assert.equal((await request('/api/context',{headers})).status,200)
  assert.equal((await request('/api/context',{headers:{...headers,'sec-fetch-site':'cross-site'}})).status,403)
  assert.equal((await request('/api/users/nope/status',{method:'POST',headers:{...headers,origin:app.origin,'content-type':'application/json'},body:'{}'})).status,403)
  assert.equal((await request('/api/users/nope/status',{method:'POST',headers:{...headers,origin:'https://evil.example','content-type':'application/json','x-admin-csrf':csrf},body:'{}'})).status,403)
  assert.equal((await request('/api/bootstrap',{method:'POST',headers:{origin:app.origin,'content-type':'application/json'},body:JSON.stringify({code:app.bootstrap})})).status,200)
  const another=await startAdminServer({db,actor:'parallel',port:0,assets:dir})
  try {
    const res=await fetch(another.origin+'/api/bootstrap',{method:'POST',headers:{origin:another.origin,'content-type':'application/json'},body:JSON.stringify({code:another.bootstrap})})
    assert.equal(res.status,200)
    const second=res.headers.get('set-cookie').split(';')[0]
    assert.notEqual(second.split('=')[0],headers.cookie.split('=')[0])
    const together={cookie:headers.cookie+'; '+second}
    assert.equal((await request('/api/context',{headers:together})).status,200)
    assert.equal((await fetch(another.origin+'/api/context',{headers:together})).status,200)
    assert.equal((await request('/api/context',{headers:{cookie:second}})).status,401)
    assert.equal((await fetch(another.origin+'/api/context',{headers})).status,401)
  } finally {await another.close()}
  const page=await request('/');assert.equal(page.status,200);assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/)
  assert.equal((await request('/%2e%2e%2fsecret')).status,404)
  console.log('PASS 本机入口：错误Host、跨站、未登录、无CSRF、错误启动凭据、路径穿越均阻断；HttpOnly会话、CSP与本机再次打开生效。')
} finally { await app.close();await rm(dir,{recursive:true,force:true}) }
