import { mountKnowledgeWorkspace } from '../../src/preload/knowledge/workspace'
import type { WorkspaceSurfaceHost } from '../../src/preload/workspace-surface-host'
import type { KnowledgeViewMessage } from '../../src/main/knowledge/view-bridge'

export function sampleLibrary(host:WorkspaceSurfaceHost){
  const files=Array.from({length:72},(_,index)=>{
    const k=index+1
    const name=(index%3===2?'清单':'远航')+k+'.'+['pdf','pptx','xlsx'][index%3]
    // A metadata-only match outside the first page of the sorted results.
    return {name,id:'doc-'+k,...(k===3?{sessionTitle:'质检追踪 航1'}:{}),source:index%2===0?'generated':'upload',size:k*1359,
      updatedAt:Date.UTC(2025,5,k),createdAt:Date.UTC(2025,5,k),saved:k%4===0,starred:false}
  })
  const clients=new Map<string,(result:unknown)=>void>()
  let receive:((value:KnowledgeViewMessage)=>void)|undefined
  mountKnowledgeWorkspace(document,host,{
    subscribe:()=>()=>{},
    subscribeAction(fn:any){receive=fn;return()=>{receive=undefined}},
    reply(reply:any){clients.get(reply.id)?.(reply);clients.delete(reply.id)},
    request:async(method:string)=>{
      if(method==='snapshot')return {folders:[],documents:files,shares:[]}
      if(['recent-searches','received','session-evidence'].includes(method))return []
      throw Error('No file mutations allowed: '+method)
    },
    path:()=>''
  } as any)
  Object.assign(window,{async knowledgeAction(action:KnowledgeViewMessage){
    if(!receive)throw Error('Knowledge not mounted')
    if(action.action==='cancel'){receive(action);return}
    return new Promise(resolve=>{clients.set(action.id,resolve);receive!(action)})
  }})
  return ()=>window.dispatchEvent(new Event('sherlock:knowledge-open'))
}
