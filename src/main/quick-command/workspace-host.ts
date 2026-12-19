import { randomUUID } from 'node:crypto'
import type { ClientCapabilityService } from '../state/client-capability-service'
import { sameBinding, workMode } from './workspace-intent'
import type { WorkPort } from './workspace'
import { operationGuide } from './workspace-document'

export type WorkHost = Pick<WorkPort,'model'|'current'|'acquire'>
type Dependencies={
  capabilities:Pick<ClientCapabilityService,'currentVisibleContext'|'request'|'finishSirenTurn'>
  model:WorkPort['model']
  undoPresentation:(id:string,generation:string,owner:string,revision:number)=>{revision:number;saved:boolean}
}

export function createWorkHost({capabilities:client,model,undoPresentation}:Dependencies):WorkHost {
  const current=()=>client.currentVisibleContext('document')
  return {model,current,async acquire(binding,text,id,signal){
    const conversation=client.currentVisibleContext()
    const {mode,ownerAccountId:owner,sessionId,generation}=binding
    const view=mode==='research'?['canvas.inspect','canvas.apply','canvas.undo']:
      mode==='messaging'?['messaging.draft.inspect','messaging.draft.write']:
      mode==='knowledge'?['knowledge.inspect','knowledge.filter','knowledge.filter.undo']:undefined
    const check=()=>{
      signal.throwIfAborted()
      if(!conversation||!view&&!workMode(mode)||!sameBinding(binding,current())||
        !sameBinding(conversation,client.currentVisibleContext()))throw Error('当前工作区已切换')
    }
    check()
    const source={sessionId:conversation!.sessionId,turnId:'siren:'+id,expectedMode:mode,
      authorityId:id,authoritySeq:0,sourceInstruction:text}
    const close=()=>client.finishSirenTurn(id,owner)
    const request=(input:Record<string,unknown>)=>mode==='research'?client.request(input,signal,'siren'):client.request(input,signal)
    try{
      const result=await request({...source,method:'catalog'})
      check()
      const ns=mode==='notes'?'notes.blocks':mode
      const allowed=new Set(view??[ns+(mode==='notes'?'.read':'.inspect'),ns+'.apply',ns+'.undo'])
      const capabilities=new Map<string,string>()
      for(const entry of result.capabilities)if(entry.available&&allowed.has(entry.id)){
        const guide=entry.id===ns+'.apply'&&workMode(mode)?operationGuide(mode,entry.parameters):''
        capabilities.set(entry.id,guide||entry.description)
      }
      // This entry point shares the actual document's visibility, locks,
      // revision checks, native handlers and receipts with the work pane.
      return {capabilities,close,async invoke(capability,args){
        check()
        if(mode==='presentation'&&capability==='presentation.undo'&&capabilities.has('presentation.apply')&&Number.isSafeInteger(args.revision))
          return undoPresentation(sessionId,generation,owner,Number(args.revision))
        if(!capabilities.has(capability))throw Error('文档已锁定或操作不可用')
        const receipt=await request({...source,method:'execute',call:{capability,arguments:args,requestId:randomUUID()}})
        check()
        if(receipt.status!=='succeeded')throw Error(receipt.message||'编辑器未确认操作')
        if(receipt.effect?.kind==='native-blocks')return {...receipt.data,revision:receipt.effect.revision,
          actionId:receipt.effect.actionId,saved:receipt.effect.state==='saved'}
        return receipt.data??{}
      }}
    }catch(error){close();throw error}
  }}
}
