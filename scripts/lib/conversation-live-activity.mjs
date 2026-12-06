import {conversationToolOperation,conversationModelActivity,ConversationPreparingNotice} from './conversation-turn-receipt.mjs'
import {createHash} from 'node:crypto'
import {stripConversationResponseHistory} from './conversation-response-history.mjs'
import {activityTickerCss,ConversationActivityTicker,ConversationOwnerActivityText} from './conversation-activity-ticker.mjs'
import {conversationPublicReplies,ConversationActivityDetails,conversationActivityRecords,conversationToolFailureLabel,statusPresentationCss,transformStatusPresentation,transformWorkbenchConversationPresentation} from './conversation-status-presentation.mjs'
const START='/* ework:conversation-live-activity:v17 */',V16='/* ework:conversation-live-activity:v16 */',V15='/* ework:conversation-live-activity:v15 */',V14='/* ework:conversation-live-activity:v14 */',V13='/* ework:conversation-live-activity:v13 */',V12='/* ework:conversation-live-activity:v12 */',V11='/* ework:conversation-live-activity:v11 */',V10='/* ework:conversation-live-activity:v10 */',V9='/* ework:conversation-live-activity:v9 */',V8='/* ework:conversation-live-activity:v8 */',V7='/* ework:conversation-live-activity:v7 */',V6='/* ework:conversation-live-activity:v6 */',V5='/* ework:conversation-live-activity:v5 */',V4='/* ework:conversation-live-activity:v4 */',V3='/* ework:conversation-live-activity:v3 */',PREVIOUS='/* ework:conversation-live-activity:v2 */',LEGACY='/* ework:conversation-live-activity:v1 */',END='/* ework:conversation-live-activity:end */'

/** Read the current run only. Completed tools and private reasoning are never
 * republished as a new action, and a queued message does not start a new run. */
export function conversationLiveActivity({running,runningTurn,timeline,order=[],nodeStore,flow=[],noteRows=[],canvasTasks=[],openState='open',labelForNode,statusForNodes,t,english=false}) {
 const copy=(zh,en)=>english?en:zh
 if(openState==='loading'||openState==='error')return null
 const pending=flow.find(entry=>entry.kind==='native-submitted-user'&&entry.submission?.initialImmediate&&entry.submission.mode!=='steer'&&!entry.submission.admitted)?.submission
 if(pending&&(!running||flow.some(entry=>entry.pendingSubmission))){
  const received=pending.accepted,at=pending.acceptedAt??pending.observedAt
  return {kind:received?'pending':'sending',label:received?copy('消息已收到，等待模型响应…','Message received. Waiting for the model…'):copy('正在发送消息…','Sending your message…'),
   ...Number.isFinite(at)?{lastEventAt:at}:{}}
 }
 const scoped=order.map(key=>nodeStore?.get(key)).filter(node=>{
  const turn=node?.location?.turn?.turn??node?.data?.turn
  return node&&Number.isFinite(runningTurn)&&turn===runningTurn
 })
 if(running){
  const turn=timeline?.turns?.get(runningTurn),step=turn?.steps?.at(-1)
  if(turn?.end||turn?.status==='closed')return null
  const started=step?.start?.time??turn?.start?.time
  const currentStep=node=>!step||!Number.isSafeInteger(node?.location?.step?.step??node?.data?.step??node?.data?.root?.step??node?.data?.current?.step)||
    (node.location?.step?.step??node.data?.step??node.data?.root?.step??node.data?.current?.step)===step.step
  const active=scoped.filter(node=>node.kind==='tool-call'&&node.data?.root&&typeof node.data.root==='object'&&!('kind' in node.data.root))
  if(active.length){
   const node=active.at(-1),root=node.data.root,name=String(root.name??'').toLowerCase()
   if(/request_user_input|ask_user|ask_question/.test(name))return{kind:'waiting',label:copy('等待你的回答','Waiting for your answer')}
   if(/request.*permission|request.*approval/.test(name))return{kind:'waiting',label:copy('等待你的授权','Waiting for your approval')}
   const plans=scoped.filter(item=>item.kind==='tool-call'&&/todo|plan/.test(String(item.data?.root?.call?.name??item.data?.root?.name??'')))
   const label=conversationToolOperation(name,root.argsRaw,english)||(statusForNodes?.([...plans,node],t)??labelForNode?.(node,t))||copy('正在执行任务…','Working…')
   return{kind:'tool',label,parallelCount:active.length,...Number.isFinite(root.time)?{lastEventAt:root.time}:{}}
  }
  const node=scoped.findLast(currentStep)
  const projected=step?.data?.get('assistant-step')
  const model=conversationModelActivity(projected??(node?.kind==='assistant-step'?node.data:null),english)
  if(model&&Number.isFinite(started))model.startedAt=started
  if(node?.kind==='compaction'&&node.data?.running===true||node?.kind==='manual-compaction'&&node.data?.command?.outcome===null)return{kind:'compaction',label:copy('正在压缩上下文…','Compacting context…')}
  if(node?.kind==='model-retry'&&node.data?.current?.retryState!=='cancelled'&&(!model||!(model.lastEventAt>node.data?.current?.time))){
   const retry=node.data?.current,attempt=retry?.retry
   const label=retry?.retryState==='scheduled'?copy('等待重试模型连接','Waiting to retry the model connection'):copy('正在重试模型连接','Retrying the model connection')
   return {kind:'retry',label:label+(Number.isSafeInteger(attempt)&&attempt>0?copy('（第 '+attempt+' 次）',' (attempt '+attempt+')'):'')+'…',
    ...Number.isFinite(retry?.time)?{lastEventAt:retry.time}:{}}
  }
  const lastTool=scoped.findLast(item=>item.kind==='tool-call'&&item.data?.root?.kind==='tool-result')?.data.root
  if(model&&(!lastTool||!Number.isFinite(lastTool.time)||!Number.isFinite(model.lastEventAt)||model.lastEventAt>lastTool.time))return model
  if(lastTool){
   const failed=lastTool.isError===true||lastTool.error!=null
   const web=lastTool.call?.name
   const label=failed ? copy('正在继续处理…','Continuing the task…') :
    web==='web_fetch' ? copy('已收到网页读取结果','Source page result received') :
    web==='web_search' ? copy('已收到网页检索结果','Web search results received') :
    copy('已收到工具结果，等待模型继续…','Tool result received. Waiting for the model…')
   return {kind:'tool-result',label,...Number.isFinite(lastTool.time)?{lastEventAt:lastTool.time}:{}}
  }
  return {kind:'model-wait',label:copy('请求已收到，等待模型输出…','Request received. Waiting for model output…'),...Number.isFinite(started)?{lastEventAt:started}:{}}

 }
 const note=noteRows.filter(row=>['preparing','generating'].includes(row.phase)).at(-1)
 if(note)return{kind:'note',label:note.stage==='validating'?copy('正在检查笔记内容…','Checking note content…'):note.stage==='writing'?copy('正在写入笔记…','Writing note content…'):copy('正在生成笔记内容…','Generating note content…')}
 const canvas=canvasTasks.filter(task=>['running','waiting'].includes(task.state)).at(-1)
 if(canvas)return{kind:'canvas',label:canvas.state==='waiting'?copy('正在等待画布内容更新…','Waiting for canvas updates…'):copy('正在处理画布任务…','Working on the canvas…')}
 // Native component/task projections can be active without a parent model turn.
 const entry=flow.filter(item=>item.kind==='execution'&&item.running).at(-1)
 if(entry?.noteTask)return{kind:'note',label:copy('正在生成笔记内容…','Generating note content…')}
 if(entry?.canvasTask)return{kind:'canvas',label:copy('正在处理画布任务…','Working on the canvas…')}
 return null
}

function appendConversationSummary(state,event) {
 const {part,delta}=event.data
 if(typeof delta!=='string' || !delta || typeof part!=='string' || !/^\d{1,8}:\d{1,8}$/u.test(part))return state
 const previous=state.publicModelSummary
 return {...state,publicModelSummary:{part,text:((previous?.part===part?previous.text:'')+delta).slice(-1600)}}
}

// Only the current model step can own ticker text. Native text blocks are
// public replies. A generic reasoning block also represents private thinking
// and redacted replay, so it cannot itself grant display permission.
export function conversationModelTicker({running,runningTurn,timeline,order=[],nodeStore,flow=[],owner}) {
 if(owner?.canvasTask?.id)return typeof canvasTaskModelTicker==='function'?canvasTaskModelTicker(owner.canvasTask):undefined
 if(!running || !Number.isSafeInteger(runningTurn))return
 const turn=timeline?.turns?.get(runningTurn),step=turn?.steps?.at(-1)
 if(!turn || turn.end || turn.status==='closed' || !Number.isSafeInteger(step?.step) || step.end || step.status==='closed')return
 if(owner && !owner.nodeKeys?.some(key=>{
  const node=nodeStore?.get(key)
  return (node?.location?.turn?.turn??node?.data?.turn)===runningTurn && (node?.location?.step?.step??node?.data?.step)===step.step
 }))return
 const owns=node=>node?.kind==='assistant-step' && (node.location?.turn?.turn??node.data?.turn)===runningTurn && (node.location?.step?.step??node.data?.step)===step.step
 const data=step.data?.get('assistant-step')??order.map(key=>nodeStore?.get(key)).findLast(owns)?.data
 const visible=value=>value && !value.hidden && !value.redacted && !value.internal && (value.visibility==null||value.visibility==='public')
 if(!visible(data) || data.finalNode || !['running','streaming','open'].includes(data.status) ||
    data.turn!==undefined&&data.turn!==runningTurn || data.step!==undefined&&data.step!==step.step)return
 const blocks=data.blocks??[],index=blocks.findLastIndex(block=>block && (block.kind==='tool-call' || typeof block.text==='string' && block.text.trim()))
 const block=blocks[index]
 const summary=data.publicModelSummary
 const hasSummary=visible(summary) && typeof summary.text==='string' && typeof summary.part==='string' && /^\d{1,8}:\d{1,8}$/u.test(summary.part)
 const prose=hasSummary ? summary.text : block?.kind==='text' && visible(block) ? block.text : ''
 const raw=prose.trim()
 if(!raw || /^(?:[<{[␞]|```)|<(?:think|reasoning|browser-source|knowledge-reference|odyssey-[\w-]+)\b/iu.test(raw))return
 const publicText=raw.replace(/\s+/gu,' ')
 const onScreen=flow.some(entry=>{
  const node=entry.kind==='node' && nodeStore?.get(entry.key)
  if(!owns(node))return false
  const body=(node.data?.blocks??[]).filter(part=>part.kind==='text' && typeof part.text==='string').map(part=>part.text).join('').replace(/\s+/gu,' ')
  return body.includes(publicText)
 })
 if(onScreen)return
 return {detail:publicText.slice(-1200),streamKey:runningTurn+':'+step.step+':'+(hasSummary?'summary:'+summary.part:'text:'+index)}
}

export function factoryConversationActivity(doc, sessionId) {
 if(!sessionId || doc.body?.dataset.workspaceSurface!=='app-factory' || doc.body.dataset.appFactoryChatSession!==sessionId)return ''
 const surface=doc.querySelector('body > [data-workspace-surface="app-factory"]:not([hidden])')
 return surface?.dataset.factoryActivitySession===sessionId ? surface.dataset.factoryActivity || '' : ''
}

function subscribeFactoryConversationActivity(notify) {
 const observer=new MutationObserver(notify)
 observer.observe(document.body,{subtree:true,attributes:true,attributeFilter:[
  'data-workspace-surface','data-app-factory-chat-session','data-factory-activity','data-factory-activity-session','hidden'
 ]})
 return ()=>observer.disconnect()
}

function ConversationLiveActivity(props) {
 const factoryStage=react.useSyncExternalStore(subscribeFactoryConversationActivity,()=>factoryConversationActivity(document,props.sessionId))
 if(props.running && factoryStage && props.openState==='open') {
  return react.createElement(ConversationActivityTicker,{kind:'app-factory',prefix:factoryStage})
 }
 if(props.flow?.some(entry=>entry.kind==='execution'&&entry.running&&(entry.noteTask||entry.canvasTask) ||
  entry.kind==='note-conversation'&&['preparing','generating'].includes(entry.row?.phase) ||
  entry.kind==='canvas-task'&&entry.showExecution!==false&&['running','waiting'].includes(entry.task?.state)))return null
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 const state=conversationLiveActivity({...props,english,labelForNode:executionActivityLabel,statusForNodes:executionStatusForNodes})
 if(!state)return null
 const ticker=['model-wait','thinking','reply'].includes(state.kind)?conversationModelTicker(props):undefined
 if(state.kind==='reply'&&!ticker&&props.flow?.some(entry=>{
  const node=entry.kind==='node'&&props.nodeStore.get(entry.key)
  return node?.kind==='assistant-step'&&conversationNodeTurn(node)===props.runningTurn&&
   ['running','streaming','open'].includes(node.data?.status)&&assistantStepText(node)
 }))return null
 if(state.kind==='waiting')return react.createElement('div',{'data-conversation-live-activity':'waiting',role:'status'},state.label)
 return react.createElement(ConversationActivityTicker,{kind:state.kind,prefix:english?'Working…':'处理中…',...ticker})
}
const CSS=statusPresentationCss+activityTickerCss+'[data-chat-preparing-send]{font-size:13px;color:var(--dsw-alias-label-secondary,#626870);line-height:20px;padding-inline:4px}'
const definition=()=>START+'\n'+[conversationToolOperation,conversationModelActivity,ConversationPreparingNotice,appendConversationSummary,conversationModelTicker,ConversationActivityTicker,ConversationOwnerActivityText,conversationLiveActivity,factoryConversationActivity,subscribeFactoryConversationActivity,ConversationLiveActivity,conversationPublicReplies,ConversationActivityDetails,conversationActivityRecords,conversationToolFailureLabel].map(fn=>fn.toString()).join('\n')+'\nif(typeof document!=="undefined"){let style=document.getElementById("ework-live-activity-style");if(!style){style=document.createElement("style");style.id="ework-live-activity-style";document.head.appendChild(style)}style.textContent='+JSON.stringify(CSS)+';}\n'+END+'\n'
const CHAT_END='\n\t\t\t\t\t\t]\n\t\t\t\t\t}), (0, react_jsx_runtime.jsx)(OdysseyReadingStatus,'
const CHAT_NEXT=',react.createElement(ConversationLiveActivity,{running,runningTurn:runningTurnNumber,order,nodeStore,flow:nativeSubmittedFlow,noteRows,canvasTasks,openState,t})'+CHAT_END
const CHAT_WITH_SESSION=CHAT_NEXT.replace('ConversationLiveActivity,{running,','ConversationLiveActivity,{sessionId,running,')
const SHARED_END="!ongoing&&continuations.length>0&&!tails.length&&react.createElement(MessageIconActions,{text:continuations.at(-1).reason??'',t}))"
const SHARED_LEGACY=SHARED_END.slice(0,-1)+",react.createElement(ConversationLiveActivity,{running,runningTurn,order:slice.keys,nodeStore,canvasTasks:continuations,t}))"
const SHARED_NEXT=SHARED_LEGACY.replace('nodeStore,canvasTasks','nodeStore,flow:body,canvasTasks')
function scope(source,anchor,from,to){const a=source.indexOf(anchor),b=source.indexOf('\n\t\t//#endregion',a);if(a<0||b<a)throw Error('Live activity scope missing: '+anchor);const part=source.slice(a,b);if(part.split(from).length!==2)throw Error('Live activity anchor drifted: '+anchor);return source.slice(0,a)+part.replace(from,to)+source.slice(b)}
// The same stage is rendered either inside the existing execution row or in the
// compact footer while no execution row exists. Its clock never creates a message.
function ownerActivityBinding(source,inverse,legacy=false){
 const target='(0, react_jsx_runtime.jsx)("span", {\n\t\t\t\t\t\tclassName: ChatView_module_css_default.executionText,'
 const owner=target.replace('"span"','entry.running && (entry.noteTask || entry.canvasTask) ? ConversationOwnerActivityText : "span"') +
  (legacy?'':'\n                        ...(entry.running && (entry.noteTask || entry.canvasTask) ? ticker : undefined),')
 return scope(source,'function ExecutionStatusGroup(',inverse?owner:target,inverse?target:owner)
}
function receiptBindings(source,inverse,legacyTiming=false){
 const textAnchor='(0, react_jsx_runtime.jsx)("span", {\n\t\t\t\t\t\tclassName: ChatView_module_css_default.executionText,'
 const noticeAnchor='notice !== null && (0, react_jsx_runtime.jsx)("div", {\n\t\t\t\t\t\tclassName: clsx(InputBar_module_css_default.notice,'
 const vacantAnchor='\n const conversationVacant=(openState==='
 const pairs=[
  [vacantAnchor,'\n const primarySubmitted=react.useSyncExternalStore(NativeConversationSubmissions.subscribe,()=>!!NativeConversationSubmissions.read(sessionId));\n const conversationVacant=!primarySubmitted&&(openState==='],
  [noticeAnchor,"machineBusy && !running && !input?.claim && !draft.trimStart().startsWith('/') && react.createElement(ConversationPreparingNotice,{key:sessionId,sessionId,english:document.documentElement.dataset.odysseyLocale==='en'}), "+noticeAnchor],
  ['runningTurn:runningTurnNumber,order,nodeStore,t,labelForNode','runningTurn:runningTurnNumber,timeline,flow:nativeSubmittedFlow,order,nodeStore,t,labelForNode'],
  ['runningTurn,order:slice.keys,nodeStore,t,labelForNode','runningTurn,timeline,order:slice.keys,nodeStore,t,labelForNode'],
  ['runningTurn:runningTurnNumber,order,nodeStore,flow:nativeSubmittedFlow','runningTurn:runningTurnNumber,timeline,order,nodeStore,flow:nativeSubmittedFlow'],
  ['runningTurn,order:slice.keys,nodeStore,flow:body','runningTurn,timeline,order:slice.keys,nodeStore,flow:body'],
  ['const planningMeta=planningRequest && entry.running ? planningResponseMetadata(activityNodes) : null;',
   'const planningProof=planningRequest && entry.running ? planningResponseMetadata(activityNodes) : null; const planningMeta=(!liveActivity||planningProof?.accepted||planningProof?.prepared)?planningProof:null;'],
  [textAnchor,'entry.running && liveActivity && react.createElement("span",{"data-chat-progress-evidence":"","aria-live":"off"},conversationReceiptTiming(liveActivity,now,document.documentElement.dataset.odysseyLocale==="en")), '+textAnchor]
 ]
 if(!legacyTiming)pairs.pop()
 for(const pair of inverse?[...pairs].reverse():pairs){
  const [from,to]=inverse?[pair[1],pair[0]]:pair
  if(source.split(from).length!==2)throw Error('Conversation receipt anchor drifted: '+from.slice(0,80))
  source=source.replace(from,to)
 }
 return source
}
export function tickerBindings(source,inverse){
 const pairs=[
  ['function ExecutionStatusGroup({ entry, activityNodes, startTime, endTime, seatProps, t, planningRequest, sessionId, responseTiming, liveActivity })',
   'function ExecutionStatusGroup({ entry, activityNodes, startTime, endTime, seatProps, t, planningRequest, sessionId, responseTiming, liveActivity, ticker })'],
  ['liveActivity:entry.running&&!entry.noteTask&&!entry.canvasTask?', 'ticker:entry.running&&(entry.noteTask||entry.canvasTask)?conversationModelTicker({running,runningTurn:runningTurnNumber,timeline,order,nodeStore,flow:nativeSubmittedFlow,owner:entry}):undefined,liveActivity:entry.running&&!entry.noteTask&&!entry.canvasTask?'],
  ['liveActivity:entry.running&&!entry.canvasTask?', 'ticker:entry.running&&entry.canvasTask?conversationModelTicker({running,runningTurn,timeline,order:slice.keys,nodeStore,flow:body,owner:entry}):undefined,liveActivity:entry.running&&!entry.canvasTask?']
 ]
 const inside=[
  ['const assistantDefinition = {','if (event.type === "assistant/chunk" || event.type === "assistant/message"', 'if (event.type === "ework/model-summary" || event.type === "assistant/chunk" || event.type === "assistant/message"'],
  ['const assistantDefinition = {','if (match.event.type === "assistant/chunk") return updateChunk(context.state, match);', 'if (match.event.type === "ework/model-summary") return appendConversationSummary(context.state, match.event);\n\t\t\t\tif (match.event.type === "assistant/chunk") return updateChunk(context.state, match);'],
  ['const assistantDefinition = {','if (match.event.type === "step/start") return "none";','if (match.event.type === "step/start") return "none";\n\t\t\t\tif (match.event.type === "ework/model-summary") return "animation-frame";'],
  ['function fallbackState$4(context)', 'if (match.event.type === "assistant/chunk") {','if (match.event.type === "ework/model-summary") {state ??= initialState(match.event.data.turn,match.event.data.step);state=appendConversationSummary(state,match.event);continue;}\n\t\t\t\tif (match.event.type === "assistant/chunk") {'],
  ['function updateChunk(state, match)', 'const chunk = match.event.data.chunk;', 'const chunk = match.event.data.chunk;\n\t\t\tif (state.publicModelSummary && (chunk.type === "tool-call-delta" || chunk.type === "text-delta" || chunk.type === "block-start" && chunk.blockType !== "reasoning")) state = {...state,publicModelSummary:undefined};'],
  ['function projectAssistant(context)', 'step: state.step,\n\t\t\t\t\tblocks,','step: state.step,\n\t\t\t\t\tblocks,\n\t\t\t\t\t...!settled && state.publicModelSummary ? {publicModelSummary:state.publicModelSummary} : {},']
 ]
 for(const [anchor,before,after] of inside)source=scope(source,anchor,inverse?after:before,inverse?before:after)
 for(const [before,after] of pairs){const [from,to]=inverse?[after,before]:[before,after]
  if(source.split(from).length!==2)throw Error('Conversation ticker ownership anchor drifted')
  source=source.replace(from,to)
 }
 return source
}
export function stripConversationLiveActivity(source){
 source=stripConversationResponseHistory(source)
 const legacy=source.includes(LEGACY),previous=source.includes(PREVIOUS),v3=source.includes(V3),v4=source.includes(V4),v5=source.includes(V5),v6=source.includes(V6),v7=source.includes(V7),v8=source.includes(V8),v9=source.includes(V9),v10=source.includes(V10),v11=source.includes(V11),v12=source.includes(V12),v13=source.includes(V13),v14=source.includes(V14),marker=legacy?LEGACY:previous?PREVIOUS:v3?V3:v4?V4:v5?V5:v6?V6:v7?V7:v8?V8:v9?V9:v10?V10:v11?V11:v12?V12:v13?V13:v14?V14:source.includes(V15)?V15:source.includes(V16)?V16:START,a=source.indexOf(marker)
 if(a<0){if(source.includes('function ConversationLiveActivity('))throw Error('Orphan live activity layer');return source}
 const end=source.indexOf(END,a),block=source.slice(a,end+END.length+1)
 const historicalHash=legacy?'6e06340806b231098fcb8bcb5757357f79e9c630457e56e07e67b8175c0b09cf':previous?'e7f1ff04a7719a5abde00da1bd1fe91f49b155f61e1b013f5f3a0d319084b7a3':v3?'d169fef72132cd6ce5cd77d8aa6145cdba0dc3dd7bbfdc86c63032189f6963ef':v4?'578940255480b5473821c0a226b95a1d7624ce5cd75b8f1197b9f8a7327f1f2c':null
 const digest=createHash('sha256').update(block).digest('hex')
 const previousV5=['51cc8be2cdf432f3a44bfbcac133c6c91a061030b0465832287b1f0c83faf605','555288281e837cee8d0067a9389a7993b4e4a37e08138bad65fe9dd39f8cf813']
 const priorDefinition = marker===V16 ? '767dd68149e9eab346938c63f7cd3533a8e8428015688589327079ae6f4412b1' : v14 ? 'f872312de7cdd229c82bd0a4d9d804d84eaae948769e5d956b5b5222448f4abc' : v13 ? '97aad1f5d3f724ef65a31315ed423f324942010456c2c62c501b00d4b383ba34' : v12 ? '175a95ab26b5ce8e4d126502aaaf16488d6bdd3b3e9f3d10ee00dee939976ebe' : v11 ? 'cbb68048d4e408e1062f3cbd783165031c43792ac70101358f2cd2ad1665bb86' : v8 ? '12d9afa15d1f08695143aadb6495f4ea412bf6a196f0e621bbd9ec19f28826e3' : v7 ? 'af63ec1fd79c2cb7c12b9ca5eb74e57d15ea632dce92c7f7b29afda3565e5d9f' :
  v6 ? 'b6d3b84c7dac71733130add9aacac7cca15dd104037f40afc8b4d76747e50e8f' : historicalHash
 // v9 was installed with both shipped revisions of the shared workbench classifier.
 const previousV9=['c87623c1985c9006059264fcb21393529ff8b2082b412f4935f228a827153b3e','050873044e0ba02164c7d72b1342f8c3582a577b639271e23c6a215c8a3af89c']
 const installedV15=marker===V15 && [
  '584aedbbc0c8ab87c43b94d8b947f54586713cc2a38dd0a6ca484252b5618d94',
  '943dc1764cd0e1164d3e56ecca112e5493c2e7beb9cdf4e6817350e1f0358ad3'
 ].includes(digest)
 const exactDefinition=v9 ? previousV9.includes(digest) : v5 ? previousV5.includes(digest) : priorDefinition ? digest===priorDefinition : installedV15 || block===definition()
 // v9/v10 inlined the shared classifier. Accept only the exact installed
 // definitions, including the last integration build before v11 removed it.
 const installedClassifier = (v10 || v9) && [
  'c87623c1985c9006059264fcb21393529ff8b2082b412f4935f228a827153b3e',
  '050873044e0ba02164c7d72b1342f8c3582a577b639271e23c6a215c8a3af89c',
  '55474292313d356cad43df26274c7c48c0bb6338e71c201aa7c192f6f7828c0e',
  '466f797dde689f581b7b466aff92a721c3e4b64e1904ac66d3aec9817f3e4308',
  '5583ca7bce8a9bcb4e9230e430ac53f360a268a99ab47d0b6e65ca8af421922a',
 ].includes(digest)
 // The hash covers the version marker as well as the classifier bytes. Both
 // the research v9 and the installed integrated v10 shipped this policy.
 const beforePlacement = ['78fac5ce01e669f0d69ceef6f20390193d03947c4acbfa13931e3ab87ff09f77',
  '3ec1800527f2b71ef4d37aea9980c1309abc44e9fca98d223764c3ba121b15d5'].includes(digest)
 if(source.split(marker).length!==2||source.split(END).length!==2||end<a||(!exactDefinition&&!installedClassifier&&!beforePlacement))throw Error('Live activity definition drifted')
 const tickerInstalled=marker===START||marker===V16||marker===V15
 if(tickerInstalled)source=tickerBindings(source,true)
 if(tickerInstalled||v14)source=ownerActivityBinding(source,true,v14)
 if(source.includes('react.createElement(ConversationPreparingNotice,{key:sessionId'))source=receiptBindings(source,true,!tickerInstalled&&!v14&&!v13)
 if(v4||!historicalHash)source=transformWorkbenchConversationPresentation(source,true,!tickerInstalled&&!v14&&!v13)
 if(!legacy)source=transformStatusPresentation(source,true)
 source=scope(source,'function ChatView(',marker===START?CHAT_WITH_SESSION:CHAT_NEXT,CHAT_END)
 source=scope(source,'function SharedResearchRequest(',legacy?SHARED_LEGACY:SHARED_NEXT,SHARED_END)
 return source.replace(block,'')
}

export function patchConversationLiveActivity(source){
 source=transformWorkbenchConversationPresentation(transformStatusPresentation(stripConversationLiveActivity(source)),false,false)
 source=scope(source,'function ChatView(',CHAT_END,CHAT_WITH_SESSION)
 source=scope(source,'function SharedResearchRequest(',SHARED_END,SHARED_NEXT)
 source=tickerBindings(ownerActivityBinding(receiptBindings(source,false),false),false)
 const anchor='function SharedResearchRequest(';return source.replace(anchor,definition()+anchor)
}
