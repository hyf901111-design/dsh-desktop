import { useEffect, useState } from 'react'
let csrf=''
let sessionEpoch=0
export function invalidateAdminSession(){sessionEpoch++;csrf=''}
let readCount=0,readFailures=0
const emitReads=()=>window.dispatchEvent(new CustomEvent('odyssey-admin-reads',{detail:{count:readCount,failures:readFailures}}))
export function useReadActivity(){const [value,setValue]=useState({count:readCount,failures:readFailures});useEffect(()=>{const changed=e=>setValue(e.detail);window.addEventListener('odyssey-admin-reads',changed);setValue({count:readCount,failures:readFailures});return()=>window.removeEventListener('odyssey-admin-reads',changed)},[]);return value}
export async function api(path,data,signal){
  const epoch=sessionEpoch
  const tracked=!data&&!path.startsWith('/api/auth/')&&path!=='/api/context'
  if(tracked){readCount++;emitReads()}
  try{
  const form=data instanceof FormData
  const headers=data?{'x-admin-csrf':csrf,...(!form&&{'content-type':'application/json'})}:{}
  const response=await fetch(path,{method:data?'POST':'GET',credentials:'same-origin',headers,
    body:form?data:data?JSON.stringify(data):undefined,
    signal:AbortSignal.any([AbortSignal.timeout(form?120000:30000),...(signal?[signal]:[])])})
  let result;try{result=await response.json()}catch{throw Error('服务返回异常，请稍后重试')}
  if(epoch!==sessionEpoch){const error=Error('管理员会话已变化，请重新操作');error.code='SESSION_CHANGED';throw error}
  if(!response.ok){
    const error=Error(result.error||'请求失败，请稍后重试');error.code=result.code;error.status=response.status
    if(response.status===401&&path!=='/api/context'&&!signal?.aborted&&(result.code==='ADMIN_LOGIN_REQUIRED'||!['/api/bootstrap','/api/auth/login','/api/auth/mode'].includes(path)))window.dispatchEvent(new Event('odyssey-admin-session-expired'))
    throw error
  }
  if(result.csrf)csrf=result.csrf
  return result
  }catch(error){
    if(tracked&&!signal?.aborted)readFailures++
    if(error.name==='TimeoutError')throw Error('请求超时，请检查网络后重试')
    if(error instanceof TypeError)throw Error('网络连接失败，请检查网络后重试')
    throw error
  }finally{if(tracked){readCount=Math.max(0,readCount-1);emitReads()}}
}
export function useResource(path,revision=0){
  const [state,set]=useState({key:path,data:null,error:'',loading:true})
  useEffect(()=>{const abort=new AbortController();set(previous=>({key:path,data:previous.key===path?previous.data:null,error:'',loading:true}));api(path,undefined,abort.signal).then(data=>{if(!abort.signal.aborted)set({key:path,data,error:'',loading:false})}).catch(error=>{if(!abort.signal.aborted)set(previous=>({...previous,key:path,error:error.message,loading:false}))});return()=>abort.abort()},[path,revision])
  return state.key===path?state:{key:path,data:null,error:'',loading:true}
}
export const number=value=>new Intl.NumberFormat('zh-CN').format(value??0)
export function time(value,short=false){if(!value)return '未记录';const date=new Date(value<1e12?value*1000:value);return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',...(!short?{hour:'2-digit',minute:'2-digit'}:{})}).format(date).replaceAll('/','-')}
export function download(name,text,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function csv(rows){return '\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""').replace(/^[=+@-]/,"'$&")+'"').join(',')).join('\r\n')}
export const actions={'publish-town-notice':'发布小镇公告','edit-town-notice':'更新小镇公告','withdraw-town-notice':'撤下小镇公告','restore-town-notice':'恢复小镇公告','create-office':'新建办公区','activate-office':'切换当前办公区','update-office':'配置办公区','broadcast-notification':'群发通知','reset-password':'重置密码','revoke-sessions':'强制退出','disable-user':'停用账号','enable-user':'恢复账号','clear-login-limit':'解除登录限制','create-invites':'生成邀请码','disable-invite':'停用邀请码','enable-invite':'恢复邀请码','admin-login':'管理员登录','admin-logout':'管理员退出','admin-password':'管理员修改密码','update-ai-quota':'调整 AI 额度','update-ai-quota-pool':'调整全局额度','reset-ai-quota-pool':'重置所有用户额度','update-user-display-name':'更新客户端显示名称','create-organization':'创建组织','rename-organization':'编辑组织名称','delete-organization':'删除组织','add-organization-member':'添加组织成员','remove-organization-member':'移除组织成员'}
export const capability=name=>({'fund-research':'基金研究','tushare':'Tushare 行情','datayes-mcp':'通联数据'}[name]||name)
