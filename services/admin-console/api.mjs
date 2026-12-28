import { readAwards, assignAward } from './town-awards.mjs'
import { getTownGuide, saveTownGuide } from './town-guide.mjs'
import { readHomes, moveHome } from './town-homes.mjs'
import { readOffice, saveOffice } from './digital-office.mjs'
import { listTownNotices, saveTownNotice } from './town-notices.mjs'
import { adminPoster, readNoticeForm } from './notice-files.mjs'
import { listTalks, saveTalk } from './theater-talks.mjs'
import { AdminError } from './repository.mjs'
import { AiQuotaError } from '../accounts/ai-quota.js'
export const apiJson=(value,status=200)=>Response.json(value,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}})
export const adminBodyLimit = path => path === '/api/digital-office' ? 256 * 1024 :
  path === '/api/digital-office/guide' ? 96 * 1024 :
  path === '/api/digital-office/notices' ? 24 * 1024 : 8192
export async function readAdminBody(request) {
  const limit = adminBodyLimit(new URL(request.url).pathname)
  if(!request.headers.get('content-type')?.startsWith('application/json'))throw new AdminError('需要 JSON 请求')
  const reader=request.body?.getReader();if(!reader)throw new AdminError('请求正文为空')
  let size=0;const chunks=[]
  try {for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw new AdminError('请求内容过大',413);chunks.push(value)}}finally{void reader.cancel().catch(()=>{})}
  try {const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!input||typeof input!=='object'||Array.isArray(input))throw Error();return input}catch{throw new AdminError('JSON 格式无效')}
}
export async function handleAdminApi(request,repo,bucket) {
  const {pathname:path,searchParams:params}=new URL(request.url)
  try {
    if(!await repo.ready())return apiJson({error:'管理数据表尚未初始化，请运行管理迁移命令',code:'MIGRATION_REQUIRED'},503)
    if ((path === '/api/organizations' || path.startsWith('/api/organizations/')) && !await repo.organizationsReady()) {
      return apiJson({error:'聊天组织数据表尚未初始化，请先应用账号数据库迁移',code:'MIGRATION_REQUIRED'},503)
    }
    if(request.method==='GET'){
      if(path==='/api/digital-office/awards')return apiJson(await readAwards(repo,params.get('organizationId')))
      if(path==='/api/digital-office/guide')return apiJson(await getTownGuide(repo,params.get('organizationId')))
      if(path==='/api/digital-office/homes')return apiJson(await readHomes(repo,params.get('organizationId')))
      if(path==='/api/digital-office')return apiJson(await readOffice(repo,params.get('organizationId')))
      if(path==='/api/digital-office/notices' && params.has('media'))return await adminPoster(repo,bucket,params)
      if(path==='/api/digital-office/notices')return apiJson(await listTownNotices(repo,params))
      if(path==='/api/digital-office/talks')return apiJson(await listTalks(repo,params))
      if(path==='/api/overview')return apiJson(await repo.overview())
      if(path==='/api/users')return apiJson(await repo.users(params))
      if (path === '/api/organizations') return apiJson(await repo.organizations(params))
      if (path === '/api/organizations/available-users') return apiJson(await repo.availableOrganizationUsers(params))
      if(path==='/api/invites')return apiJson(await repo.invites(params))
      if(path==='/api/usage')return apiJson(await repo.usage(params))
      if(path==='/api/ai-quota')return apiJson(await repo.aiQuota())
      if(path==='/api/collaboration')return apiJson(await repo.collaboration(params))
      if(path==='/api/feedback')return apiJson(await repo.feedback(params))
      if(path==='/api/audit')return apiJson(await repo.audit(params))
      let match=path.match(/^\/api\/users\/([-a-zA-Z0-9]+)$/);if(match)return apiJson(await repo.user(match[1],{includeQuota:true}))
      match = path.match(/^\/api\/organizations\/([-a-zA-Z0-9]+)\/members$/)
      if (match) return apiJson(await repo.organizationMembers(match[1], params))
      match=path.match(/^\/api\/invites\/([a-f0-9]{64})$/);if(match)return apiJson(await repo.invite(match[1]))
      match=path.match(/^\/api\/feedback\/([a-f0-9]{64})(?:\/(log|images\/(\d)))?$/u)
      if(match){
        if(match[2]==='log'){
          const {log}=await repo.feedbackLog(match[1])
          if(params.get('download')!=='1')return apiJson({log})
          return new Response(log,{headers:{
            'content-type':'text/plain; charset=utf-8',
            'content-disposition':`attachment; filename="ework-session-diagnostics-${match[1].slice(0,8)}.txt"`,
            'cache-control':'no-store',
            'x-content-type-options':'nosniff'
          }})
        }
        if(match[3]!==undefined)return apiJson(await repo.feedbackImage(match[1],Number(match[3])))
        return apiJson(await repo.feedbackDetail(match[1]))
      }
    }
    if(request.method==='POST'){
      if(path==='/api/digital-office/notices' && request.headers.get('content-type')?.startsWith('multipart/form-data;')){
        const {input,files}=await readNoticeForm(request)
        return apiJson(await saveTownNotice(repo,input,params.get('organizationId'),bucket,files))
      }
      const input=await readAdminBody(request)
      if(path==='/api/digital-office/awards')return apiJson(await assignAward(repo,params.get('organizationId'),input))
      if(path==='/api/digital-office/guide')return apiJson(await saveTownGuide(repo,params.get('organizationId'),input))
      if(path==='/api/digital-office/homes')return apiJson(await moveHome(repo,params.get('organizationId'),input))
      if(path==='/api/digital-office')return apiJson(await saveOffice(repo,input,params.get('organizationId')))
      if(path==='/api/digital-office/notices')return apiJson(await saveTownNotice(repo,input,params.get('organizationId'),bucket))
      if(path==='/api/digital-office/talks')return apiJson(await saveTalk(repo,input,params))
      if(path==='/api/invites')return apiJson(await repo.createInvites(input))
      if(path==='/api/notifications/broadcast')return apiJson(await repo.broadcastNotification(input))
      if (path === '/api/organizations') return apiJson(await repo.createOrganization(input))
      const organization = path.match(/^\/api\/organizations\/([-a-zA-Z0-9]+)\/(rename|delete|add-member|remove-member)$/)
      if (organization) return apiJson(await repo.organizationAction(organization[1], organization[2], input))
      if(path==='/api/ai-quota/settings')return apiJson(await repo.updateQuotaPool(input))
      if(path==='/api/ai-quota/reset')return apiJson(await repo.resetQuotaPool(input))
      let match=path.match(/^\/api\/users\/([-a-zA-Z0-9]+)\/ai-quota$/)
      if(match)return apiJson(await repo.updateAiQuota(match[1],input))
      match = path.match(/^\/api\/users\/([-a-zA-Z0-9]+)\/display-name$/)
      if (match) return apiJson(await repo.updateUserDisplayName(match[1], input))
      match=path.match(/^\/api\/users\/([-a-zA-Z0-9]+)\/(reset-password|revoke-sessions|status|clear-login-limit)$/)
      if(match)return apiJson(await repo.userAction(match[1],match[2],input))
      match=path.match(/^\/api\/invites\/([a-f0-9]{64})\/status$/);if(match)return apiJson(await repo.inviteStatus(match[1],input))
    }
    return apiJson({error:'接口不存在'},404)
  }catch(error){
    if(error instanceof AiQuotaError)return apiJson({error:error.message,code:error.code},error.status)
    return apiJson({error:error instanceof AdminError?error.message:'数据库操作未能确认完成，请刷新列表及操作记录核对后再重试'},error instanceof AdminError?error.status:503)
  }
}
