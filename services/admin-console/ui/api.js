import { useEffect, useState } from 'react'
let csrf=''
export async function api(path,data,signal){
  const response=await fetch(path,{method:data?'POST':'GET',credentials:'same-origin',headers:{...(data?{'content-type':'application/json','x-admin-csrf':csrf}:{})},...(data?{body:JSON.stringify(data)}:{}),signal})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'请求失败，请稍后重试')
  if(result.csrf)csrf=result.csrf
  return result
}
export function useResource(path,revision=0){
  const [state,set]=useState({data:null,error:'',loading:true})
  useEffect(()=>{const abort=new AbortController();set({data:null,error:'',loading:true});api(path,undefined,abort.signal).then(data=>set({data,error:'',loading:false})).catch(error=>{if(!abort.signal.aborted)set({data:null,error:error.message,loading:false})});return()=>abort.abort()},[path,revision])
  return state
}
export const number=value=>new Intl.NumberFormat('zh-CN').format(value??0)
export function time(value,short=false){if(!value)return '未记录';const date=new Date(value<1e12?value*1000:value);return new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',...(!short?{hour:'2-digit',minute:'2-digit'}:{})}).format(date).replaceAll('/','-')}
export function download(name,text,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function csv(rows){return '\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""').replace(/^[=+@-]/,"'$&")+'"').join(',')).join('\r\n')}
export const actions={'reset-password':'重置密码','revoke-sessions':'强制退出','disable-user':'停用账号','enable-user':'恢复账号','clear-login-limit':'解除登录限制','create-invites':'生成邀请码','disable-invite':'停用邀请码','enable-invite':'恢复邀请码'}
export const capability=name=>({'fund-research':'基金研究','tushare':'Tushare 行情','datayes-mcp':'通联数据'}[name]||name)
