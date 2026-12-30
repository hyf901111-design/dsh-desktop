import {noteCapabilityReceiptMessage} from '../../../packages/dsh-research-task-runtime/client-capability-receipts.js'
import type {CapabilityStyleEffect,CapabilityCreateEffect,CapabilityDataEffect,CapabilityNativeBlocksEffect,CapabilityChallengeConfiguration,CapabilityChallengeEffect,ClientCapabilityArguments} from '../../../packages/dsh-research-task-runtime/client-capabilities.js'
import {noteUiText as t} from '../../../packages/dsh-research-task-runtime/notes-locale.js'
import type {NoteContent} from '../../shared/workspace-notes'
import type {NativeNotePreviewPlan} from './native-operations'
import {noteInlineBlockIdentities} from './inline-ai'
import {changeNoteAlignment,noteAlignmentBlocks} from './block-alignment'
import {createNoteComponentDataActions} from './component-data-actions'
import {updateNoteComponentLayout} from './component-size-state'
import {noteCapabilityFingerprint,type NoteDataRefreshGuard} from './data-refresh-guard'
export {noteCapabilityFingerprint} from './data-refresh-guard'
export function noteResearchBlocks(blocks:any[]):any[]{return blocks.flatMap(block=>[...(block.type==='research'?[block]:[]),...noteResearchBlocks(block.children??[])])}
export type NotePresentation={theme?:'light'|'dark'|'enterprise'|'openterminal'|'auto';titleBar?:boolean;frame?:boolean}
/** Both component controls and conversational operations update the same node property. */
export function updateNoteComponentPresentation(editor:any,ids:string[],style:NotePresentation){
 const updates=ids.map(id=>{const block=editor.getBlock(id);if(!block||block.type!=='research')throw Error(t('组件已移除，请重新发送请求。'));const node=JSON.parse(block.props.payload);return {id,node:{...node,notePresentation:{...node.notePresentation,...style}}}})
 const apply=()=>{for(const {id,node} of updates)editor.updateBlock(id,{props:{payload:JSON.stringify(node)}})}
 if(editor.transact)editor.transact(apply);else apply()
 return ids
}
const applyingPreviewOnly=(input:any)=>input.action==='notes.components.apply'&&input.previewOnly===true
export function createNoteCapabilityActions(options:{editor:any;snapshot():NoteContent;current(input:any):boolean;generationId():string;initialFingerprint?():string;anchoredCreate?(generationId:string):boolean;componentPreview?(generationId:string):{pending?:boolean;blocks:any[];stage(plan:NativeNotePreviewPlan):void}|undefined;refreshGuard?:NoteDataRefreshGuard;documentId:string;selectedBlockIds():string[];selectedParagraphIds?():string[];componentWidth?(blockId:string):number;nativeOperations?:{execute(input:any,current:()=>boolean,advance:()=>void):Promise<any>};dataCapability?:{cancel(id:string):void;execute(input:any,current:()=>boolean,advance:()=>void):Promise<any>};challenge?():{configure(settings:ClientCapabilityArguments['notes.challenge.configure']):void;getConfiguration():CapabilityChallengeConfiguration}|undefined;createComponent?(args:any,current:()=>boolean,requestId:string,report:(effect:CapabilityCreateEffect)=>Promise<void>):Promise<any>;cancelComponent?(requestId:string):void;reportEffect?(requestId:string,effect:CapabilityStyleEffect|CapabilityCreateEffect|CapabilityChallengeEffect|CapabilityDataEffect|CapabilityNativeBlocksEffect):Promise<unknown>;persist():Promise<void>;exportNote(args:any,current:()=>boolean):Promise<any>;settle():Promise<void>}){
 let generation='',fingerprint=''
 const cancelled=new Set<string>(),activeData=new Set<string>()
 const advanceFingerprint=(next:string)=>{options.refreshGuard?.advanceOwn(generation,fingerprint,next);fingerprint=next}
 const offRefresh=options.refreshGuard?.subscribe(delta=>{
  // Own guarded refreshes retain their prior ordinary-action behavior. Automatic
  // updates never advance the strict editing baseline, even after a data call.
  if(delta.generationId===generation&&delta.guardId&&activeData.has(delta.guardId)&&fingerprint===delta.beforeFingerprint)fingerprint=delta.afterFingerprint
 })
 const execute=async(input:any)=>{
  if(input?.cancel){cancelled.add(input.requestId);options.cancelComponent?.(input.requestId);options.dataCapability?.cancel(input.requestId);return}
  const current=()=>options.current(input)&&options.generationId()===input.generationId&&options.documentId===input.context?.documentId&&!cancelled.has(input.requestId)
  const assertCurrent=()=>{if(!current())throw Error(t('笔记会话已变化或操作已取消。'))}
  assertCurrent()
  if(generation!==input.generationId){generation=input.generationId;fingerprint=options.initialFingerprint?.()||noteCapabilityFingerprint(options.snapshot())}
  const dataCurrent=()=>noteCapabilityFingerprint(options.snapshot())===(options.refreshGuard?options.refreshGuard.expected(input.generationId):fingerprint)
  const anchored=(input.action==='context'||input.action==='notes.components.create')&&options.anchoredCreate?.(input.generationId)===true
  if(!anchored&&(input.action==='notes.components.data'?!dataCurrent():noteCapabilityFingerprint(options.snapshot())!==fingerprint))throw Error(t('笔记内容已变化，请重新发送请求，较新修改已保留。'))
  if(input.action==='context')return {status:'succeeded'}
  // These operations use the persisted editor, not the staged preview. Never
  // export the previous document or restyle unrelated cards in the same turn.
  if(['notes.export','notes.components.style','notes.components.layout','notes.blocks.align'].includes(input.action)&&options.componentPreview?.(input.generationId)?.pending){
   return{status:'pending',message:t('笔记建议尚未写入正文。请先点击“应用修改”，再继续排版或导出。')}
  }
  if(['notes.blocks.read','notes.blocks.apply','notes.blocks.undo'].includes(input.action)){
   if(!options.nativeOperations)throw Error('原生笔记操作暂不可用。')
   const{sourceInstruction,...args}=input.args??{}
   if(sourceInstruction!==undefined&&(input.action!=='notes.blocks.apply'||typeof sourceInstruction!=='string'||sourceInstruction.length>8000))throw Error('原生笔记请求上下文无效。')
   return options.nativeOperations.execute({...input,args,sourceInstruction},current,()=>advanceFingerprint(noteCapabilityFingerprint(options.snapshot())))
  }
  if(input.action==='notes.components.data'){
   if(!options.dataCapability)throw Error('组件数据刷新服务暂不可用。')
   activeData.add(input.requestId)
   try{return await options.dataCapability.execute(input,()=>current()&&dataCurrent(),()=>{if(!options.refreshGuard)advanceFingerprint(noteCapabilityFingerprint(options.snapshot()))})}
   finally{activeData.delete(input.requestId)}
  }
  if(input.action==='notes.challenge.configure'){
   const args=input.args,challenge=options.challenge?.()
   if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(key=>!['level','commentsExpanded'].includes(key))||args.level!==undefined&&(!Number.isInteger(args.level)||args.level<0||args.level>4)||args.commentsExpanded!==undefined&&typeof args.commentsExpanded!=='boolean'||args.level===undefined&&args.commentsExpanded===undefined)throw Error(t('AI挑战设置参数无效。'))
   if(!challenge)throw Error(t('当前笔记的AI挑战设置不可用。'))
   assertCurrent();challenge.configure(args)
   const configured=challenge.getConfiguration(),settings={level:configured.level,commentsExpanded:configured.commentsExpanded}
   if(Object.entries(args).some(([key,value])=>configured[key as keyof CapabilityChallengeConfiguration]!==value))throw Error(t('AI挑战设置未应用，请重试。'))
   let effect:CapabilityChallengeEffect={kind:'challenge',state:'applied',settings,phase:configured.phase}
   const publish=()=>options.reportEffect?.(input.requestId,effect).catch(()=>{})
   const receipt=(status:string,detail='')=>({status,effect,message:noteCapabilityReceiptMessage({status:'pending',effect,message:''})+detail})
   await publish()
   if(!current())return receipt('cancelled',t('后续操作已取消。'))
   try{
    await options.persist()
    const actual=challenge.getConfiguration()
    if(actual.level!==settings.level||actual.commentsExpanded!==settings.commentsExpanded)throw Error(t('AI挑战设置已变化，请重新发送请求。'))
    effect={...effect,state:'saved',phase:actual.phase};await publish()
    if(current())await options.settle()
    return receipt(current()?'succeeded':'cancelled',current()?'':t('后续操作已取消。'))
   }catch(error){return receipt(current()?'failed':'cancelled',(error as Error).message)}
  }
  const saveMutation=async(changedBlockIds:string[],kind:'alignment'|'content'|'layout',data?:any)=>{
   advanceFingerprint(noteCapabilityFingerprint(options.snapshot()))
   let effect:CapabilityStyleEffect={state:'applied',changedBlockIds,kind}
   const publish=()=>options.reportEffect?.(input.requestId,effect).catch(()=>{})
   const message=()=>{const key=kind==='alignment'?(effect.state==='saved'?'已保存 {count} 个块的对齐方式':'已应用但未确认保存 {count} 个块的对齐方式'):kind==='layout'?(effect.state==='saved'?'已保存 {count} 个组件的布局。':'已应用但未确认保存 {count} 个组件的布局。'):(effect.state==='saved'?'已保存 {count} 个组件的内容':'已应用但未确认保存 {count} 个组件的内容');return (kind==='layout'?key:t(key)).replace('{count}',String(changedBlockIds.length))}
   const receipt=(status:string,detail='')=>({status,changedBlockIds,effect,...data?{data}:{},message:message()+detail})
   await publish()
   if(!current())return receipt('cancelled',t('后续操作已取消。'))
   try{await options.persist();effect={...effect,state:'saved'};await publish();if(current())await options.settle();return receipt(current()?'succeeded':'cancelled',current()?'':t('后续操作已取消。'))}
   catch(error){return receipt(current()?'failed':'cancelled',(error as Error).message)}
  }
  if(input.action==='notes.components.layout'){
   const {scope,width,height,...extra}=input.args??{}
   if(!['note','selected'].includes(scope)||Object.keys(extra).length)throw Error(t('组件布局参数无效。'))
   const selected=options.selectedBlockIds()
   if(scope==='selected'&&JSON.stringify(selected)!==JSON.stringify(input.context.selectedBlockIds))throw Error(t('选中组件已变化，请重新发送请求。'))
   const all=noteResearchBlocks(options.editor.document),ids=(scope==='note'?all:all.filter(block=>selected.includes(block.id))).map(block=>block.id)
   if(!ids.length||scope==='selected'&&ids.length!==selected.length)throw Error(t('当前未选中对应类型的段落或研究组件。'))
   assertCurrent()
   const changed=updateNoteComponentLayout(options.editor,ids,{width,height},{availableWidth:options.componentWidth})
   const layouts=ids.map(blockId=>{const size=JSON.parse(options.editor.getBlock(blockId).props.payload).noteSize;return {blockId,width:typeof size?.width==='number'?size.width:'full',height:typeof size?.height==='number'?size.height:'auto'}})
   return saveMutation(changed,'layout',{layouts})
  }
  if(input.action==='notes.blocks.align'){
   const {scope,target,alignment}=input.args
   if(!['note','selected'].includes(scope)||!['paragraphs','researchComponents'].includes(target)||!['left','center','right'].includes(alignment))throw Error(t('笔记对齐参数无效。'))
   const all=noteAlignmentBlocks(options.editor.document,target),selected=target==='researchComponents'?options.selectedBlockIds():options.selectedParagraphIds?.()??[],bound=target==='researchComponents'?input.context.selectedBlockIds:input.context.selectedParagraphIds??[]
   if(scope==='selected'&&JSON.stringify(selected)!==JSON.stringify(bound))throw Error(t('对齐目标已变化，请重新选择后重试。'))
   const ids=(scope==='note'?all:all.filter(block=>selected.includes(block.id))).map(block=>block.id)
   if(!ids.length||scope==='selected'&&ids.length!==selected.length)throw Error(t('当前未选中对应类型的段落或研究组件。'))
   assertCurrent()
   return saveMutation(changeNoteAlignment(options.editor,ids,alignment),'alignment')
  }
  if(input.action==='notes.components.inspect'||input.action==='notes.components.apply'){
   const bound=input.context.selectedBlockIds,selectionCurrent=()=>Array.isArray(bound)&&bound.length===1&&JSON.stringify(options.selectedBlockIds())===JSON.stringify(bound)
   if(!selectionCurrent())throw Error(t('选中组件已变化，请重新发送请求。'))
   const preview=options.componentPreview?.(input.generationId),projected=preview?JSON.parse(JSON.stringify(preview.blocks)):undefined
   if(applyingPreviewOnly(input)&&!preview)throw Error(t('笔记预览请求已变化，本次未写入正文。'))
   const find=(blocks:any[],id:string):any=>{for(const block of blocks){if(block.id===id)return block;const child=find(block.children??[],id);if(child)return child}}
   const source=projected?{isEditable:options.editor.isEditable,document:projected,getBlock:(id:string)=>find(projected,id)}:options.editor
   const block=source.getBlock(bound[0])
   if(block?.type!=='research')throw Error(t('组件已移除，请重新发送请求。'))
   const node=JSON.parse(block.props.payload),applying=input.action==='notes.components.apply'
   if(applying&&input.args.blockId!==block.id)throw Error(t('组件不在当前引用范围内，请重新选择。'))
   let applied=false,patch:undefined|{id:string;node:any}
   const baseline=noteCapabilityFingerprint(options.snapshot()),identities=preview?new Map(noteInlineBlockIdentities(options.editor)):undefined
   const handle=createNoteComponentDataActions({sessionId:input.context.sessionId,editor:source,current:()=>current()&&selectionCurrent()&&noteCapabilityFingerprint(options.snapshot())===fingerprint,update:(id,next)=>{if(projected){const target=find(projected,id);if(!target)throw Error(t('组件已移除，请重新发送请求。'));target.props={...target.props,payload:JSON.stringify(next)};patch={id,node:next};return}options.editor.updateBlock(id,{props:{payload:JSON.stringify(next)}});applied=true;advanceFingerprint(noteCapabilityFingerprint(options.snapshot()))}})
   const reply=await handle({sessionId:input.context.sessionId,requestId:input.requestId,expiresAt:Date.now()+100000,selectedIds:[node.id],method:applying?'apply':'inspect',args:applying?{requestId:input.requestId,revision:input.args.revision,changes:[{op:'update',id:node.id,fields:{containerSpec:input.args.containerSpec}}]}:{ids:[node.id]}})
   // The existing sink rechecks visibility after its mutation. Keep an honest
   // applied effect if cancellation arrived at that boundary; never claim no edit.
   if(applied&&reply?.error)return saveMutation([block.id],'content')
   if(reply?.error)throw Error(t(reply.error))
   if(!reply?.result)throw Error(t('客户端操作未返回有效回执。'))
   const data={...reply.result,blockId:block.id}
   if(applying&&preview&&projected&&patch){
    const change=patch
    assertCurrent()
    preview.stage({generationId:input.generationId,blocks:projected,changedBlockIds:[block.id],movedIds:[],dependent:false,check:()=>{const actual=noteInlineBlockIdentities(options.editor);if(!options.current(input)||noteCapabilityFingerprint(options.snapshot())!==baseline||[...identities!].some(([id,identity])=>actual.get(id)!==identity))throw Error(t('笔记已有较新编辑，请重新生成建议。'))},apply:()=>options.editor.updateBlock(change.id,{props:{payload:JSON.stringify(change.node)}})})
    return{status:'succeeded',data:{pendingPreview:true,actionId:input.generationId,blockId:block.id,revision:reply.result.revision},message:t('组件内容建议已准备，等待用户确认；笔记正文尚未修改。')}
   }
   return applying?saveMutation([block.id],'content',data):{status:'succeeded',data}
  }
  if(input.action==='notes.components.create'){
   if(!options.createComponent||typeof input.args?.prompt!=='string'||!input.args.prompt.trim()||input.args.prompt.length>8000)throw Error(t('组件创建参数无效。'))
   let effect:CapabilityCreateEffect|undefined
   const publish=async(next:CapabilityCreateEffect)=>{
    if(effect?.state==='saved'&&next.state!=='saved')return
    effect=next;await options.reportEffect?.(input.requestId,effect).catch(()=>{})
   }
   const receipt=(result:any)=>({...result,...effect?{effect,blockId:effect.blockId}:{},...!current()?{status:'cancelled'}:{},message:[result.message,effect?t(effect.state==='saved'?'已生成并保存组件':effect.state==='applied'?'已生成组件，尚未确认保存':'已插入组件占位块，尚未生成完成'):'',!current()?t('后续操作已取消。'):''].filter(Boolean).join(t('。'))})
   const before=noteCapabilityFingerprint(options.snapshot())
   try{
    const result=await options.createComponent(input.args,current,input.requestId,publish)
    if(result?.data?.pendingPreview===true)return receipt(result)
    if(result.status==='succeeded'){
     await publish({state:'applied',blockId:result.blockId})
     const after=options.snapshot(),withoutCreated={...after,blocks:after.blocks.filter(block=>block.id!==result.blockId)}
     // Keep a stale guard if the human edited anything outside the new card.
     advanceFingerprint(noteCapabilityFingerprint(withoutCreated)===before?noteCapabilityFingerprint(after):'document-changed-during-generation')
     if(!current())return receipt(result)
     await options.persist();await publish({state:'saved',blockId:result.blockId})
     if(current())await options.settle()
    }
    return receipt(result)
   }catch(error){return receipt({status:'failed',message:(error as Error).message})}
  }
  if(input.action==='notes.components.style'){
   const {scope,theme,titleBar,frame}=input.args
   if(!['note','selected'].includes(scope)||theme!==undefined&&!['light','dark','enterprise','openterminal','auto'].includes(theme)||titleBar!==undefined&&typeof titleBar!=='boolean'||frame!==undefined&&typeof frame!=='boolean'||theme===undefined&&titleBar===undefined&&frame===undefined)throw Error(t('组件样式参数无效。'))
   const selected=options.selectedBlockIds()
   if(scope==='selected'&&JSON.stringify(selected)!==JSON.stringify(input.context.selectedBlockIds))throw Error(t('选中组件已变化，请重新发送请求。'))
   const ids=scope==='note'?noteResearchBlocks(options.editor.document).map(b=>b.id):selected
   if(!ids.length)throw Error(t(scope==='note'?'当前笔记没有可设置样式的研究组件。':'当前未选中研究组件。'))
   assertCurrent()
   const changedBlockIds=updateNoteComponentPresentation(options.editor,ids,{...theme!==undefined?{theme}:{},...titleBar!==undefined?{titleBar}:{},...frame!==undefined?{frame}:{}})
   advanceFingerprint(noteCapabilityFingerprint(options.snapshot()))
   let effect:CapabilityStyleEffect={state:'applied',changedBlockIds}
   const publish=()=>options.reportEffect?.(input.requestId,effect).catch(()=>{})
   const receipt=(status:string,detail='')=>({status,changedBlockIds,effect,message:t(effect.state==='saved'?'已保存 {count} 个组件的样式。':'已应用但未确认保存 {count} 个组件的样式。').replace('{count}',String(ids.length))+detail})
   await publish()
   if(!current())return receipt('cancelled',t('后续操作已取消。'))
   try{
    await options.persist()
    effect={state:'saved',changedBlockIds};await publish()
    if(current())await options.settle()
    return receipt(current()?'succeeded':'cancelled',current()?'':t('后续操作已取消。'))
   }catch(error){return receipt(current()?'failed':'cancelled',(error as Error).message)}
  }
  if(input.action==='notes.export'){
   await options.persist();assertCurrent()
   const result=await options.exportNote({...input.args,executionId:input.requestId},current)
   return result?.status==='saved'&&typeof result.path==='string'&&result.path?{status:'succeeded',path:result.path}:result?.status==='cancelled'?{status:'cancelled',message:t('保存对话框已取消。')}:{status:'failed',message:t('未收到导出成功回执。')}
  }
  throw Error(t('不支持的笔记客户端能力。'))
 }
 return Object.assign(execute,{dispose:()=>offRefresh?.()})
}
