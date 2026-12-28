import {AdminError,AdminRepository} from './repository.mjs'
import {apiJson,handleAdminApi} from './api.mjs'
import {configured,authenticateAdmin,requireCsrf,loginAdmin,logoutAdmin,changeAdminPassword} from './online-auth.mjs'
import {flushOutbox} from '../collaboration/repository.js'

const headers={
  'x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY',
  'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'strict-transport-security':'max-age=31536000','cross-origin-resource-policy':'same-origin','permissions-policy':'camera=(), microphone=(), geolocation=()'
}
const secure=response=>{const h=new Headers(response.headers);for(const [key,value]of Object.entries(headers))h.set(key,value);return new Response(response.body,{status:response.status,headers:h})}
export async function handleOnlineRequest(request,env,ctx){
  const url=new URL(request.url),path=url.pathname
  try{
    if(url.origin!==env.ADMIN_ORIGIN)return secure(apiJson({error:'管理入口无效'},421))
    if(path==='/api/auth/mode'&&request.method==='GET')return secure(apiJson({mode:'online'}))
    if(path.startsWith('/api/')){
      if(!configured(env))return secure(apiJson({error:'管理服务暂未配置完成'},503))
      if(!['GET','POST'].includes(request.method))return secure(apiJson({error:'请求方法无效'},405))
      if(request.headers.get('sec-fetch-site')==='cross-site'||request.method==='POST'&&request.headers.get('origin')!==env.ADMIN_ORIGIN)return secure(apiJson({error:'禁止跨站访问管理接口'},403))
      if(path==='/api/auth/login'&&request.method==='POST')return secure(await loginAdmin(request,env))
      const admin=await authenticateAdmin(request,env)
      if(!admin)return secure(apiJson({error:'请登录独立管理员账号',code:'ADMIN_LOGIN_REQUIRED'},401))
      if(request.method==='POST')requireCsrf(request,admin)
      if(path==='/api/auth/logout'&&request.method==='POST')return secure(await logoutAdmin(admin,env))
      if(path==='/api/auth/password'&&request.method==='POST')return secure(await changeAdminPassword(request,admin,env))
      const repo=new AdminRepository(env.ACCOUNTS_DB,{actor:admin.username})
      if(path==='/api/context'&&request.method==='GET')return secure(apiJson({mode:'online',actor:admin.username,environment:'production',label:'生产数据库',database:'sherlock-accounts',csrf:admin.csrf,ready:await repo.ready(),expiresAt:admin.expiresAt}))
      const response=await handleAdminApi(request,repo,env.TOWN_MEDIA)
      if (path === '/api/notifications/broadcast' && request.method === 'POST' && response.ok && env.RESEARCH_NOTIFICATIONS && ctx) {
        const {operationId}=await response.clone().json()
        ctx.waitUntil(flushOutbox(env, `admin-broadcast:${operationId}:`).catch(() => {}))
      }
      return secure(response)
    }
    if(!['GET','HEAD'].includes(request.method))return secure(apiJson({error:'请求方法无效'},405))
    return secure(await env.ASSETS.fetch(request))
  }catch(error){return secure(apiJson({error:error instanceof AdminError?error.message:'管理服务暂时不可用，请稍后重试'},error instanceof AdminError?error.status:503))}
}
export default {
  fetch:handleOnlineRequest,
  async scheduled(_event,env){await env.ACCOUNTS_DB.batch([env.ACCOUNTS_DB.prepare('DELETE FROM admin_sessions WHERE expires_at<=unixepoch()'),env.ACCOUNTS_DB.prepare('DELETE FROM admin_login_limits WHERE expires_at<=unixepoch()')])}
}
