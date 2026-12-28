import { isDeepStrictEqual } from 'node:util'
import type { KnowledgeViewResult } from '../knowledge/view-bridge'
import { plainListTerm } from './interface-batch'
import type { ViewPort } from './interface-native'
import { sameBinding } from './workspace-intent'

// Reuse the file view's checked update and readback. A cloud phrase can
// change only the query in the files section already on screen. Neither
// the generic work lease nor its catalogue is exposed to the planner.
export function onlineFilePort(port:ViewPort,current:()=>boolean):ViewPort {
  const reject=():never=>{throw Error('在线单句仅可在当前文件资料列表里搜索')}
  return {
    current:()=>port.current(),
    async acquire(binding,text,id,signal){
      const match=/^在文件资料里搜索([\p{Script=Han}A-Za-z0-9_-]{2,26})$/u.exec(text)
      const query=text==='清空文件资料搜索框'?'':match?.[1]
      if(binding.mode!=='knowledge'||query===undefined||query&&!plainListTerm(query))return reject()
      const check=()=>{
        signal.throwIfAborted()
        if(!current()||!sameBinding(port.current(),binding))reject()
      }
      check()
      const lease=await port.acquire(binding,text,id,signal)
      let before:Pick<KnowledgeViewResult,'revision'|'filter'>|undefined,used=false,closed=false
      return {
        capabilities:new Map(),
        close(){closed=true;lease.close()},
        async invoke(name,args){
          check()
          if(closed)return reject()
          if(name==='knowledge.inspect'&&!Object.keys(args).length){
            const state=await lease.invoke('knowledge.inspect',{}) as KnowledgeViewResult
            check()
            if(!state.revision||state.section!=='files'||!state.filter||closed)return reject()
            if(!before)before={revision:state.revision,filter:structuredClone(state.filter)}
            return state
          }
          if(!before||used||name!=='knowledge.filter')return reject()
          const filter={...before.filter}
          if(query)filter.query=query
          else delete filter.query
          const change={revision:before.revision,filter}
          if(!isDeepStrictEqual(args,change))return reject()
          used=true
          const receipt=await lease.invoke('knowledge.filter',change)
          check()
          return receipt
        }
      }
    }
  }
}
