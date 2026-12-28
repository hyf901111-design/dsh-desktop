import { maxNoticeForm } from './notice-files.mjs'
import { createServer } from 'node:http'
import { readFile, stat, writeFile, mkdir } from 'node:fs/promises'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { extname, resolve, sep } from 'node:path'
import { AdminRepository } from './repository.mjs'
import { adminBodyLimit, handleAdminApi, apiJson } from './api.mjs'

const same=(a,b)=>typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
const securityHeaders={
  'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-frame-options':'DENY','cross-origin-resource-policy':'same-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'
}
export async function startAdminServer({db,actor,port=4318,assets=new URL('./dist/',import.meta.url).pathname,runtimeDirectory,openOffice=false}) {
  const repo=new AdminRepository(db,{actor}),bootstrap=randomBytes(32).toString('hex'),session=randomBytes(32).toString('hex'),csrf=randomBytes(24).toString('hex')
  const expires=Date.now()+8*3600000;let bootstrapped=false,origin,cookiePrefix
  const server=createServer(async(req,res)=>{
    const send=async response=>{res.writeHead(response.status,{...securityHeaders,...Object.fromEntries(response.headers)});res.end(Buffer.from(await response.arrayBuffer()))}
    try {
      if(req.headers.host!==origin.slice(7)||(req.url?.startsWith('/api/')&&req.headers['sec-fetch-site']==='cross-site'))return send(apiJson({error:'禁止跨站访问管理后台'},403))
      const url=new URL(req.url,origin)
      if(!['GET','POST'].includes(req.method))return send(apiJson({error:'请求方法无效'},405))
      if(req.method==='POST'&&req.headers.origin!==origin)return send(apiJson({error:'来源校验失败'},403))
      if(url.pathname==='/api/auth/mode'&&req.method==='GET')return send(apiJson({mode:'local'}))
      let body
      if(req.method==='POST'){
        const form=url.pathname==='/api/digital-office/notices'&&req.headers['content-type']?.startsWith('multipart/form-data;')
        if(!form&&!req.headers['content-type']?.startsWith('application/json'))return send(apiJson({error:'请求格式无效'},400))
        const chunks=[];let size=0
        for await(const chunk of req){size+=chunk.length;if(size>(form?maxNoticeForm:adminBodyLimit(url.pathname)))return send(apiJson({error:'请求过大'},413));chunks.push(chunk)}
        body=Buffer.concat(chunks)
      }
      if(url.pathname==='/api/bootstrap'&&req.method==='POST'){
        let input;try{input=JSON.parse(body.toString())}catch{return send(apiJson({error:'无效管理凭据'},401))}
        if(Date.now()>expires||!same(input.code,bootstrap))return send(apiJson({error:'管理码已失效，请重新启动后台'},401))
        bootstrapped=true
        return send(new Response(JSON.stringify({ok:true,csrf}),{headers:{'content-type':'application/json','set-cookie':`${cookiePrefix}${session}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800`}}))
      }
      if(url.pathname.startsWith('/api/')){
        const supplied=req.headers.cookie?.split(';').map(s=>s.trim()).find(s=>s.startsWith(cookiePrefix))?.slice(cookiePrefix.length)
        if(!bootstrapped||Date.now()>expires||!same(supplied,session))return send(apiJson({error:'管理会话已失效，请使用本机启动入口重新打开',code:'ADMIN_LOGIN_REQUIRED'},401))
        if(req.method==='POST'&&!same(req.headers['x-admin-csrf'],csrf))return send(apiJson({error:'操作校验失败，请刷新后重试'},403))
        if(url.pathname==='/api/context'&&req.method==='GET')return send(apiJson({actor,environment:db.environment||'local',label:db.label||'本地验证数据',database:'sherlock-accounts',csrf,ready:await repo.ready(),expiresAt:Math.floor(expires/1000)}))
        const response=await handleAdminApi(new Request(url,{method:req.method,headers:req.headers,...(body?{body}:{} )}),repo,db.townMedia)
        return send(response)
      }
      const pathname=decodeURIComponent(url.pathname)
      const relative=pathname==='/'?'index.html':pathname.replace(/^\//,'')
      const file=resolve(assets,relative)
      if(!file.startsWith(resolve(assets)+sep)||relative.includes('\0'))return send(apiJson({error:'无效路径'},404))
      let data;try{if(!(await stat(file)).isFile())throw Error();data=await readFile(file)}catch{return send(apiJson({error:'页面不存在'},404))}
      const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'}[extname(file)]||'application/octet-stream'
      return send(new Response(data,{headers:{'content-type':type}}))
    }catch{return send(apiJson({error:'管理服务暂时不可用，请检查本机 Cloudflare 登录状态'},503))}
  })
  server.requestTimeout=12000;server.headersTimeout=10000
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve)})
  origin=`http://127.0.0.1:${server.address().port}`
  // Browsers share loopback cookies across ports. Keep parallel operator
  // windows independent so opening another never invalidates an active draft.
  cookiePrefix = `odyssey_admin_${server.address().port}=`
  let launcher
  if(runtimeDirectory){
    await mkdir(runtimeDirectory,{recursive:true,mode:0o700})
    launcher=resolve(runtimeDirectory,'open-admin.html')
    const entry = origin + (openOffice ? '/?tab=office' : '/')
    await writeFile(launcher,`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>打开 EWork 管理台</title><meta http-equiv="refresh" content="0;url=${entry}#${bootstrap}"><a href="${entry}#${bootstrap}">打开管理后台</a></html>`,{mode:0o600})
  }
  return {server,origin,launcher,bootstrap,close:()=>new Promise(resolve=>{server.close(resolve);server.closeAllConnections()})}
}
