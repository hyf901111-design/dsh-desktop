import {randomUUID} from 'node:crypto'
import {createAssistantMessage,createToolResultMessage} from '@deepseek-ai/dsh-llm'
import {allowsWorkspaceAttachment,permittedWebReferences,permitsWebCall,publicWebTools,restrictsWebLookup,scopedWebTool,workspaceAttachmentTool} from './client-web-scope.js'
import {withWorkspaceAttachmentScope,workspaceAttachmentWritable} from './workspace-web-attachment.js'
import {isNoteConversationRunning,noteConversationRows,noteWebEvidence,recordNoteConversation,retainNoteWebEvidence} from './notes-session.js'

export async function noteConversationTools(ctx,session,input,signal,onAttachments) {
 const sidebar=(input.entryPoint===undefined||input.entryPoint==='composer') && (input.mode===undefined||input.mode==='write')
 if(!sidebar || !session || !ctx.tools?.schemas || !ctx.tools.execute || !input.requestId || input.completionMode)return
 let agent=ctx.agents?.get(session.id)
 if(!agent){
  try{agent=await ctx.typert?.lookups?.get('agent')?.resolve(session.id)}catch{return}
 }
 if(!agent || agent.session!==session || session.header?.origin==='subagent' || session.header?.delegationDepth>0)return
 const scope={offline:restrictsWebLookup(input.prompt),webReferences:permittedWebReferences(input.prompt)}
 const downloadEligible=input.workspaceAttachmentWritable!==false && input.clientContext?.editable!==false && allowsWorkspaceAttachment(input.prompt)
 const schemas=async()=>{
  const available=ctx.tools.schemas(agent)
  const writable=downloadEligible && available.some(tool=>tool.name===workspaceAttachmentTool) && await workspaceAttachmentWritable(ctx,session)
  return available.flatMap(tool=>{
   if(tool.name===workspaceAttachmentTool)return writable?[tool]:[]
   return publicWebTools.includes(tool.name)?scopedWebTool(tool,scope)??[]:[]
  })
 }
 const account=()=>ctx.get?.('eworkIntegrations')?.snapshot
 const {ownerAccountId,runtimeEpoch}=account()??{}
 const assertCurrent=()=>{
  signal.throwIfAborted()
  const now=account()
  if(ctx.agents.get(session.id)!==agent || ctx.sessions.get(session.id)!==session || !isNoteConversationRunning(session,input.requestId) ||
    now?.ownerAccountId!==ownerAccountId || now?.runtimeEpoch!==runtimeEpoch)throw Error('本次笔记请求已结束或会话已变化。')
 }
 const previous=noteConversationRows(session).find(row=>row.requestId===input.requestId)
 const attachments=new Map((previous?.workspaceAttachments??[]).map(file=>[file.path,file]))
 const retained=input.clientReceipts?.length?noteWebEvidence(session,input.requestId,input.prompt):[]
 const sourceMaterial=[...retained],callsSeen=new Set()
 let attemptedDownload=false
 const evidence=input.clientReceipts?.length&&(retained.length||attachments.size)?{publicToolResults:retained,workspaceAttachments:[...attachments.values()]}:undefined
 const directScope={session,signal,prompt:input.prompt,assertCurrent,onSaved(receipt){
  attachments.set(receipt.path,receipt)
  const files=[...attachments.values()]
  recordNoteConversation(session,{requestId:input.requestId,phase:'preparing',workspaceAttachments:files})
  onAttachments(files)
 }}
 const execute=async call=>{
  assertCurrent()
  if(callsSeen.has(call.id))throw Error('此工具调用标识已经处理。')
  if(typeof call.id!=='string' || !call.id)throw Error('工具调用缺少有效标识。')
  callsSeen.add(call.id)
  if(!(await schemas()).some(tool=>tool.name===call.name))throw Error('此工具不在本次笔记会话的授权范围内。')
  const args=JSON.parse(call.arguments)
  if(!args || typeof args!=='object' || Array.isArray(args) || !permitsWebCall(scope,call.name,args))throw Error('本次请求未授权访问此来源。')
  let name=call.name,parameters=args
  // Where the SDK transport is installed, keep its nested guard chain. The host owns the
  // expression and tool name. Model-supplied arguments are data only.
  if(ctx.tools.get?.('run_code',agent)){
   const literal=JSON.stringify(JSON.stringify(args))
   const python=ctx.get('codeRuntime')?.language==='python'
   const code=python?'import json\nreturn await tools.'+name+'(json.loads('+literal+'))':'return await tools.'+name+'(JSON.parse('+literal+'))'
   const descriptions={web_search:'搜索公开资料',web_fetch:'读取公开原文',web_download:'保存会话附件'}
   parameters={description:descriptions[name],code}
   name='run_code'
  }
  return withWorkspaceAttachmentScope(ctx,agent,directScope,()=>ctx.agents.withInitiator(agent,()=>ctx.tools.execute({agent,name,arguments:parameters,callId:randomUUID(),signal})))
 }
 return {schemas,attachments,evidence,sourceMaterial,get attemptedDownload(){return attemptedDownload},retain(){
  if(sourceMaterial.length)retainNoteWebEvidence(session,input.requestId,input.prompt,sourceMaterial)
 },async continue(options,assembler){
  const message=createAssistantMessage({content:assembler.blocks(),source:{provider:options.provider,model:options.model,...assembler.replayState===undefined?{}:{replayState:assembler.replayState}}})
  const messages=[...options.messages,message]
  for(const call of message.content.filter(block=>block.type==='tool-call')){
   if(call.name===workspaceAttachmentTool)attemptedDownload=true
   let result
   try{result=await execute(call)}catch(error){
    assertCurrent()
    result={isError:true,content:[{type:'text',text:String(error?.message||'操作未成功').slice(0,1000)}]}
   }
   assertCurrent()
   if(!result.isError && publicWebTools.includes(call.name))sourceMaterial.push(...result.content.filter(block=>block.type==='text').map(block=>block.text))
   messages.push(createToolResultMessage({callId:call.id,content:result.content,isError:result.isError}))
  }
  return messages
 }}
}
