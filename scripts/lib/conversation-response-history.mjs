import {conversationGoalProgress} from './conversation-goal-progress.mjs'
import {createHash} from 'node:crypto'
import {renderConversationTurnHistory,ConversationTurnDisclosure,ConversationDisclosureArrow,ConversationExecutionOutputs,
 conversationCommandLabel,ConversationActionIcon,conversationActionFailed,ConversationTurnActionDetails,conversationTurnDisclosureCss} from './conversation-turn-disclosure.mjs'

// Native compaction already gives every public assistant step its own message.
// Only the goal driver can produce consecutive turns with no public content.
export const conversationResponseHistory = conversationGoalProgress

// The native node store and key order can stay identical when a reasoning-only
// step receives its first public words. Reclassify only at that boundary.
function conversationPublicStep(timeline,turn) {
 const step=timeline?.turns?.get(turn)?.steps?.at(-1)
 const blocks=step?.data?.get('assistant-step')?.blocks
 return blocks?.some(block=>block.kind==='image'||block.kind==='text'&&block.text?.trim())?step.step:null
}

const conversationFactoryActions={
 read_source:['read-search','读取应用源码','read app source'],
 repository:['read-search','读取项目仓库','read the project repository'],
 list_libraries:['read-search','查看可用预览库','list preview libraries'],
 save:['run-change','保存应用草稿','save the app draft'],
 patch:['run-change','修改应用源码','edit app source'],
 edit_mark:['run-change','更新标记的界面元素','update a marked element'],
 import:['run-change','导入项目','import the project'],
 import_asset:['run-change','导入应用素材','import app assets'],
 import_model:['run-change','导入三维模型','import a 3D model'],
 deploy:['run-change','构建应用','build the app'],
 observe:['task-verify','检查应用预览','inspect the app preview'],
 click:['task-verify','操作预览控件','interact with preview controls'],
 input:['task-verify','在预览中输入内容','enter text in the preview'],
 select:['task-verify','在预览中选择选项','select an option in the preview']
}
function conversationActionDescriptor(node) {
 const root=node.data?.root,{name,args}=executionToolArgs(root)
 if(name==='app_factory' && Object.hasOwn(conversationFactoryActions,args?.op))return conversationFactoryActions[args.op]
 if(node.kind==='context'||/skill/.test(name))return ['tools-skills','加载技能','load skills']
 if(node.kind==='command'||/bash|shell|terminal|command|pwsh|^exec|^run_code$/.test(name))return ['command','运行命令','run commands']
 if(node.kind==='model-retry')return ['other','重试模型连接','retry the model connection']
 if(node.kind==='compaction'||node.kind==='manual-compaction')return ['other','整理对话上下文','compact conversation context']
 if(name==='athena_group_history')return ['search','查阅群历史','search group history']
 if(name==='athena_group_work')return ['run-change','转为工作任务','start a work task']
 if(name==='athena_group_public_file')return ['read-search','查找公开附件','find a public attachment']
 if(name==='web_fetch')return ['read-search','读取网页','read web pages']
 if(name==='web_search')return ['search','检索网页','search the web']
 if(name==='image_generate')return ['other','生成图片','generate images']
 if(/read|^view_file$/.test(name))return ['read-search','读取文件','read files']
 if(/grep|glob|search|find/.test(name))return ['search','检索资料','search for information']
 if(/write|edit|patch|replace|mutation/.test(name))return ['run-change','编辑内容','edit content']
 if(/playwright|browser|screenshot|simulator|test|verify/.test(name))return ['task-verify','验证结果','verify results']
 if(/todo|plan/.test(name))return ['task-verify','更新任务计划','update the task plan']
 return [executionDetailCategory(node),'调用工具','use tools']
}
function conversationActionSummary(activityNodes, detailGroups, running) {
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 const allowed=new Set(detailGroups.flatMap(group=>group.nodeKeys)),labels=new Map()
 let icon
 for(const node of activityNodes){
  if(!allowed.has(node.key))continue
  const root=node.data?.root
  const subCalls=executionToolArgs(root).name==='run_code'?root?.subCalls:undefined
  for(const record of subCalls?.length?subCalls.map(root=>({kind:'tool-call',data:{root}})):[node]){
   const [category,zh,en]=conversationActionDescriptor(record),call=record.data?.root
   icon??=category
   const unfinished=record.kind==='tool-call'&&call?.kind===undefined||record.kind==='compaction'&&record.data?.running
   const failed=conversationActionFailed(call)||unfinished&&!running
   const active=running&&unfinished
   const label=english?(failed?'Failed to ':active?'In progress: ':'Completed: ')+en:(failed?'未完成：':active?'正在':'已')+zh
   labels.set(label,(labels.get(label)??0)+1)
  }
 }
 return {icon,label:[...labels].map(([label,count])=>count>1?label+' ×'+count:label).join(' · ')}
}

function ConversationActionGroup({entry,activityNodes,detailGroups,seatProps,t,open,setExpanded,liveActivity}) {
 if (!detailGroups.length) return null
 const css=ChatView_module_css_default
 const active=entry.running&&liveActivity?.kind==='tool'&&activityNodes.findLast(node=>node.kind==='tool-call'&&node.data?.root&&!node.data.root.kind)
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 const {icon,label}=conversationActionSummary(activityNodes,detailGroups,entry.running)
 const {name,args}=executionToolArgs(active?active.data.root:null)
 const command=conversationCommandLabel(name,args)
 const activeLabel=name==='athena_group_history'?(english?'Searching group history':'正在查阅群历史'):
  command?(english?'Running ':'正在运行 ')+command:liveActivity?.label?.replace(/[…]+$/u,'')
 return react.createElement('section',{
  className:css.flowItem+' '+css.executionGroup,
  'data-chat-anchor-key':entry.key,'data-chat-flow-key':entry.key,'data-chat-flow-kind':'execution',
  'data-conversation-actions':'','data-goal-progress':entry.goalRound ? '' : undefined
 },
  active?react.createElement('div',{'data-conversation-live-operation':'',role:'status'},
   react.createElement(ConversationActionIcon,{id:conversationActionDescriptor(active)[0]}),
   react.createElement('span',null,activeLabel)):
  react.createElement('button',{
   type:'button',className:css.executionTrigger,'aria-expanded':open,title:label,
   onClick:()=>setExpanded(value=>!value)
  },
   react.createElement('span',{'data-conversation-action-icon':'','aria-hidden':true},react.createElement(ConversationActionIcon,{id:icon})),
   react.createElement('span',{'data-conversation-action-summary':''},label),
   react.createElement(ConversationDisclosureArrow,{open})
  ),
  open&&!active&&react.createElement(ConversationTurnActionDetails,{activityNodes,detailGroups,seatProps,t,running:entry.running}),
  !entry.outputsInReply&&react.createElement(ConversationExecutionOutputs,{nodes:activityNodes,seatProps,running:entry.running,mediaRequest:entry.mediaRequest})
 )
}

// A peer can have the shared task snapshots before it has any native session
// history. Their timeline contains public text and tool lifecycle events.
function SharedConversationProgress({events,replies,taskId,running,seatProps,t}) {
 if(!Array.isArray(events))return null
 const result=[],actions=[],labels=new Set()
 const lastText=events.findLast(event=>event?.type==='assistant-delta'&&typeof event.text==='string')
 const finalShown=!running&&lastText&&taskId&&replies.some(reply=>
  reply.role==='assistant'&&reply.taskId===taskId&&typeof reply.text==='string'&&reply.text.trim()===lastText.text.trim())
 function flushActions(){
  if(!actions.length)return
  result.push(react.createElement('details',{'data-shared-action-details':'',key:'actions:'+actions[0].key},
   react.createElement('summary',null,[...labels].join(' · ')||t('execution.details.group.other')),...actions))
  actions.length=0
  labels.clear()
 }
 for(const [index,event] of events.entries()){
  if(!event)continue
  const key=event.seq??index
  if(event.type==='assistant-delta'){
   const text=event.text
   // Older peers used these two fixed values for non-conversation output.
   if(typeof text!=='string'||!text.trim()||text==='正在整理已取得的信息'||text==='{"type":"component"}'||finalShown&&event===lastText)continue
   flushActions()
   result.push(react.createElement(AssistantMarkdown,{key:'message:'+key,blocks:[{kind:'text',text}],
    streaming:running&&event===events.at(-1),interrupted:false,openFile:seatProps.openFile,loadImage:seatProps.loadImage,t}))
  }else if(event.type==='tool-started'||event.type==='tool-finished'){
   if(event.type==='tool-started'){
    const action=safeExecutionTask(event.tool)
    if(action)labels.add(action)
   }
   const label=event.type==='tool-started'?[event.tool,event.detail].filter(Boolean).join(' · '):
    t(event.failed?'row.failed':'execution.status.completed')
   if(label)actions.push(react.createElement('div',{key},label))
  }
 }
 flushActions()
 return result.length?react.createElement('div',{'data-shared-progress':''},...result):null
}

const CSS=`
[data-conversation-actions]>.Md3f7G_executionTrigger{display:inline-flex;align-items:center;max-width:100%;gap:5px;min-height:22px;padding:0;color:var(--dsw-alias-label-tertiary,#80858e);font-size:13px;font-weight:400;text-align:start}
[data-conversation-action-icon]{flex:none;display:inline-flex}
[data-conversation-action-icon]>svg{width:14px;height:14px}
[data-conversation-action-summary]{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
`+conversationTurnDisclosureCss
const START='/* ework:conversation-response-history:v14 */',V13='/* ework:conversation-response-history:v13 */',V12='/* ework:conversation-response-history:v12 */',V11='/* ework:conversation-response-history:v11 */',V10='/* ework:conversation-response-history:v10 */',V9='/* ework:conversation-response-history:v9 */',V8='/* ework:conversation-response-history:v8 */',V7='/* ework:conversation-response-history:v7 */',V6='/* ework:conversation-response-history:v6 */',V5='/* ework:conversation-response-history:v5 */',V4='/* ework:conversation-response-history:v4 */',V3='/* ework:conversation-response-history:v3 */',V2='/* ework:conversation-response-history:v2 */',V1='/* ework:conversation-response-history:v1 */',END='/* ework:conversation-response-history:end */'
const definition=()=>START+'\nconst conversationFactoryActions='+JSON.stringify(conversationFactoryActions)+';\n'+[
 conversationGoalProgress,conversationPublicStep,conversationActionDescriptor,conversationActionSummary,ConversationActionGroup,SharedConversationProgress,
 renderConversationTurnHistory,ConversationTurnDisclosure,ConversationDisclosureArrow,ConversationExecutionOutputs,
 conversationCommandLabel,ConversationActionIcon,conversationActionFailed,ConversationTurnActionDetails
].map(fn=>fn.toString()).join('\n')+'\nif(typeof document!=="undefined"){let style=document.getElementById("ework-response-history-style");if(!style){style=document.createElement("style");style.id="ework-response-history-style";document.head.appendChild(style)}style.textContent='+JSON.stringify(CSS)+';}\n'+END+'\n'
// Exact inverses for older installed clients.
const pairs=[
 ['!!entry.canvasTask || detailGroups.length > 0;', '!!entry.canvasTask || detailGroups.length > 0 || entry.responseHistory && activityNodes.some(node=>assistantStepText(node));'],
 ['"data-expanded": open,','"data-expanded": open,\n"data-response-history": entry.responseHistory ? "" : void 0,'],
 ['const toggleLabel = open ?', 'const responseHeaderTitle=responseTiming?.visible&&!entry.running&&showElapsed ? t("execution.status.elapsed",{duration:formatRunDuration(elapsedMs,t)}).replace(/^[\\s·•]+/u,"") : null;\nconst toggleLabel = open ?'],
 ['children: planningMeta && entry.running ?', 'children: responseHeaderTitle ?? (planningMeta && entry.running ?'],
 ['.title : status\n', '.title : status)\n'],
 ['}), showElapsed && (0, react_jsx_runtime.jsx)("span", {','}), showElapsed && !responseHeaderTitle && (0, react_jsx_runtime.jsx)("span", {'],
 ['open && react.createElement(ConversationActivityDetails,{activityNodes,detailGroups:progressSurface.detailGroups,seatProps,t,running:entry.running})','open && (entry.responseHistory ? react.createElement(ConversationResponseHistoryDetails,{activityNodes,detailGroups:progressSurface.detailGroups,seatProps,t}) : react.createElement(ConversationActivityDetails,{activityNodes,detailGroups:progressSurface.detailGroups,seatProps,t,running:entry.running}))'],
 ['progressSurface.showProgress && activityNodes.some', '!entry.responseHistory && progressSurface.showProgress && activityNodes.some']
]
const goalPairs=[
 ['const status = entry.running && liveActivity ? liveActivity.label :','const status = entry.running && liveActivity ? (entry.goalRound ? (document.documentElement.dataset.odysseyLocale==="en"?"Goal round "+entry.goalRound:"目标第 "+entry.goalRound+" 轮")+" · " : "")+liveActivity.label :'],
 ['!!entry.canvasTask || detailGroups.length > 0 || entry.responseHistory','!!entry.canvasTask || !!entry.goalRound || detailGroups.length > 0 || entry.responseHistory'],
 ['"data-response-history": entry.responseHistory ? "" : void 0,','"data-response-history": entry.responseHistory ? "" : void 0,\n"data-goal-progress":entry.goalRound,'],
 ['const responseHeaderTitle=responseTiming?', 'const responseHeaderTitle=!entry.running && entry.goalRound && entry.firstGoalRound!==entry.goalRound ? (document.documentElement.dataset.odysseyLocale==="en"?"Goal rounds "+entry.firstGoalRound+"–"+entry.goalRound:"目标第 "+entry.firstGoalRound+" 至 "+entry.goalRound+" 轮") : responseTiming?'],
 ['ConversationResponseHistoryDetails,{activityNodes,detailGroups:','ConversationResponseHistoryDetails,{running:entry.running,goalRound:entry.goalRound,goalGroups:entry.goalGroups,activityNodes,detailGroups:']
]
const elapsedPair=['children: t("execution.status.elapsed", { duration: formatRunDuration(elapsedMs, t) })','children: t("execution.status.elapsed", { duration: formatRunDuration(elapsedMs, t) }).replace(/^[\\s·•]+/u, "")']
function scope(source,start,end,pairs,inverse){
 const a=source.indexOf(start),b=source.indexOf(end,a+start.length)
 if(a<0||b<a)throw Error('Response history scope drifted: '+start)
 let part=source.slice(a,b)
 for(const [before,after]of inverse?[...pairs].reverse():pairs){const from=inverse?after:before,to=inverse?before:after;if(part.split(from).length!==2)throw Error('Response history anchor drifted: '+from.slice(0,80));part=part.replace(from,to)}
 return source.slice(0,a)+part+source.slice(b)
}
const actionPresentation=[
 ['const responseClockRunning=responseTiming ? responseTiming.running && (responseTiming.visible || entry.running) : entry.running;',
  'const responseClockRunning=(entry.noteTask || entry.canvasTask) && (responseTiming ? responseTiming.running && (responseTiming.visible || entry.running) : entry.running);'],
 ['const toggleLabel = open ?',
  'if (!entry.noteTask && !entry.canvasTask) return react.createElement(ConversationActionGroup,{entry,activityNodes,detailGroups,seatProps,t,open,setExpanded});\nconst toggleLabel = open ?']
]
// Keep billing information in the composer. Turn counts, token rate and model
// timings are diagnostics, not content for the default reading view.
const statsDisplayPair=[
 `const settledNodes = useSession((s) => s.chat.legacy.nodes);
			const usage = useProjection("tokenUsage");
			const projected = useProjection("sessionStats");
			const stats = (0, react.useMemo)(() => projected ?? deriveStats(settledNodes), [projected, settledNodes]);
			const groups = [];
			if (stats.steps > 0) {
				groups.push(t("stats.counts", {
					turns: stats.turns,
					steps: stats.steps
				}));
				const durations = [];
				if (stats.llmMs > 0) durations.push(t("stats.llm", { duration: formatDuration(stats.llmMs) }));
				if (stats.toolMs > 0) durations.push(t("stats.toolCall", { duration: formatDuration(stats.toolMs) }));
				if (durations.length > 0) groups.push(durations.join(" · "));
				const speeds = [];
				if (stats.ttftSteps > 0) speeds.push(t("stats.ttftAverage", { duration: formatDuration(stats.ttftMs / stats.ttftSteps) }));
				if (stats.decodeMs > 0) speeds.push(t("stats.tokensPerSecond", { throughput: formatTokensPerSecond(stats.decodeTokens / (stats.decodeMs / 1e3)) }));
				if (speeds.length > 0) groups.push(speeds.join(" · "));
			}`,
 'const usage = useProjection("tokenUsage");\nconst groups = [];'
]
const sharedProgressPair=[
 `running && !flow.length && react.createElement('div', {'data-shared-progress':true,role:'status'},
      react.createElement('small',null,'正在执行'),
      ...(task.progress?.events??[]).map((event,index)=>event.type==='assistant-delta'
        ? react.createElement(AssistantMarkdown,{key:index,blocks:[{kind:'text',text:event.text??''}],streaming:false,interrupted:false,openFile:nativeProps.openFile,loadImage:nativeProps.loadImage,t})
        : react.createElement('div',{key:index},event.type==='tool-started'?(event.tool||'处理资料')+(event.detail?' · '+event.detail:''):event.failed?'工具执行未成功，正在处理':'工具执行完成')),
      !task.progress?.events?.length&&react.createElement('span',null,'等待执行者同步进度…'))`,
 '!flow.length && react.createElement(SharedConversationProgress,{events:task?.progress?.events??[],replies,taskId:task?.taskId,running,seatProps,t})'
]
const chatTimesDeclaration='const responseTimes=completedResponseTimes(nativeSubmittedFlow,nodeStore,timeline);\n'
const chatTimePairs=[
 ['const seatProps = (0, react.useMemo)(() => ({',chatTimesDeclaration+'const seatProps = (0, react.useMemo)(() => ({'],
 [`if (entry.kind === "node") return (0, react_jsx_runtime.jsx)(ChatNodeSeat, {
									nodeKey: entry.key, conversationComponentPublic:entry.conversationComponentPublic===true,
									...seatProps
								}, entry.key);`,
  `if (entry.kind === "node") return responseWithTime((0, react_jsx_runtime.jsx)(ChatNodeSeat, {
									nodeKey: entry.key, conversationComponentPublic:entry.conversationComponentPublic===true,
									...seatProps
								}, entry.key),entry.key,responseTimes,t);`]
]
const sharedTimePairs=[
 ['const ongoing=continuations.some','const responseTimes=completedResponseTimes([...body,...tails],nodeStore,timeline)\n  const ongoing=continuations.some'],
 ["return react.createElement(ChatNodeSeat, { ...seatProps, nodeKey: entry.key, key: entry.key })",
  "return responseWithTime(react.createElement(ChatNodeSeat, { ...seatProps, nodeKey: entry.key, key: entry.key }),entry.key,responseTimes,t)"],
 ['...tails.map(entry=>react.createElement(ChatNodeSeat,{...seatProps,nodeKey:entry.key,key:entry.key}))',
  '...tails.map(entry=>responseWithTime(react.createElement(ChatNodeSeat,{...seatProps,nodeKey:entry.key,key:entry.key}),entry.key,responseTimes,t))']
]
const turnHistoryPairs=[
 ['nativeSubmittedFlow.flatMap((entry) => {',
  'renderConversationTurnHistory(nativeSubmittedFlow,nodeStore,timeline,seatProps,entry=>workbenchReceiptAnchors.has(entry.key)||typeof knowledgeReceipts!=="undefined"&&knowledgeReceipts.has(entry.key),(entry) => {']
]
// Unwind the interim registration when upgrading a previously patched bundle.
const chatDetailSlotPair=[
 'inject: CHAT_NODE_INJECT\n\t\t\t\t} },',
 'inject: CHAT_NODE_INJECT\n\t\t\t\t}, "conversation.details.tool": { kind: "single", scope: "session" } },'
]
const chatDetailNodePairs=[
 ['function ChatNodeSeat({ nodeKey,','function ChatNodeSeat({ nodeKey, inlineToolDetails,'],
 ['node: routedNode','node: inlineToolDetails && routedNode.kind === "tool-call" ? {...routedNode,inlineToolDetails:true} : routedNode']
]
export function patchInlineConversationToolDetails(source){
 const anchor='function ToolCallTree({ renderSlot, node, selectedCallId, cwd, openFile, inspectCall, t }) {\n\t\t\tconst block = node.data.root;'
 const inline='\n\t\t\tif (node.inlineToolDetails && !block.subCalls?.length && (!("kind" in block) || Array.isArray(block.content))) return (0, react_jsx_runtime.jsx)(ToolDetails, { block, cwd, t });'
 if(source.includes(anchor+inline))return source
 if(source.split(anchor).length!==2)throw Error('Inline tool details anchor drifted')
 return source.replace(anchor,anchor+inline)
}
const sharedTurnHistoryPairs=[
 ["const ongoing=continuations.some", "const groupTails=!reports.length && replies.every(message=>nativeFinal && message.taskId===task?.taskId)\n  const ongoing=continuations.some"],
 ["...body.map(entry => {","...renderConversationTurnHistory(groupTails?[...body,...tails]:body,nodeStore,timeline,seatProps,undefined,entry => {"],
 ['...tails.map(entry=>react.createElement(ChatNodeSeat,{...seatProps,nodeKey:entry.key,key:entry.key}))',
  '...(!groupTails?tails.map(entry=>react.createElement(ChatNodeSeat,{...seatProps,nodeKey:entry.key,key:entry.key})):[])']
]
const liveHistoryPairs=[
 ["if(state.kind==='waiting')return", `if(state.kind==='tool'&&props.flow?.some(entry=>entry.kind==='execution'&&entry.running&&entry.nodeKeys.some(key=>{
  const node=props.nodeStore.get(key)
  return node?.kind==='tool-call'&&node.data?.root&&!node.data.root.kind
 })))return null
 if(state.kind==='waiting')return`],
 ["prefix:english?'Working…':'处理中…',...ticker",
  "prefix:['model-wait','thinking','tool-result','pending'].includes(state.kind)?(english?'Thinking':'正在思考'):state.label.replace(/[…]+$/u,''),...ticker"]
]
function transform(source,inverse=false,marker=START){
 const nodeDetails=marker===START||marker===V13||marker===V12||marker===V11
 const disclosure=nodeDetails||marker===V10||marker===V9
 const hasTimes=marker===V8||marker===V7
 const current=disclosure||hasTimes||marker===V6||marker===V5
 source=scope(source,'function compactConversationFlow(', '\n\t\t/** Merge transient steering', [['return entries;',current?'return conversationGoalProgress(entries,nodeStore,runningTurn);':'return conversationResponseHistory(entries,nodeStore,runningTurn);']],inverse)
 if(current){
  source=scope(source,'function ChatView(', '\n\t\t//#endregion',[[
   'const compactFlow = (0, react.useMemo)(() => compactConversationFlow(order, nodeStore, runningTurnNumber), [order, nodeStore, runningTurnNumber]);',
   'const publicStep = useSession(snapshot=>conversationPublicStep(snapshot.chat.timeline,runningTurnNumber));\nconst compactFlow = (0, react.useMemo)(() => compactConversationFlow(order, nodeStore, runningTurnNumber), [order, nodeStore, runningTurnNumber, publicStep]);'
  ]],inverse)
  if(source.includes('function SharedResearchRequest('))source=scope(source,'function SharedResearchRequest(','function SharedResearchChatView(', [sharedProgressPair,[
   'const flow = react.useMemo(() => compactConversationFlow(slice.keys, nodeStore, runningTurn), [slice, nodeStore, runningTurn])',
   'const publicStep = nativeProps.useSession(snapshot=>conversationPublicStep(snapshot.chat.timeline,runningTurn));\n  const flow = react.useMemo(() => compactConversationFlow(slice.keys, nodeStore, runningTurn), [slice, nodeStore, runningTurn, publicStep])'
  ]],inverse)
 }
 if(hasTimes){
  if(inverse){
   if(source.split(chatTimesDeclaration).length!==2)throw Error('Response time declaration drifted')
   source=source.replace(chatTimesDeclaration,'')
  }
  source=scope(source,'function ChatView(', '\n\t\t//#endregion',inverse?chatTimePairs.slice(1):chatTimePairs,inverse)
  if(source.includes('function SharedResearchRequest('))source=scope(source,'function SharedResearchRequest(','function SharedResearchChatView(',sharedTimePairs,inverse)
 }
 if(disclosure){
  source=scope(source,'function ChatView(', '\n\t\t//#endregion',turnHistoryPairs,inverse)
  if(source.includes('function SharedResearchRequest('))source=scope(source,'function SharedResearchRequest(','function SharedResearchChatView(',sharedTurnHistoryPairs,inverse)
  if(source.includes('function ConversationLiveActivity('))source=scope(source,'function ConversationLiveActivity(','\nfunction conversationPublicReplies(',liveHistoryPairs,inverse)
 }
 if(marker===V10)source=scope(source,'id: "chat",','registerResearchCanvasView(slots, t, researchWorkspaces, researchOfficePreview);',[chatDetailSlotPair],inverse)
 if(nodeDetails)source=scope(source,'function ChatNodeSeat(','function ExecutionDetailGroupIcon(',chatDetailNodePairs,inverse)
 if(current)source=scope(source,'const StatsLine =','\n\t\t//#endregion',[statsDisplayPair],inverse)
 const presentation=disclosure?actionPresentation.map(([before,after])=>[before,after.replace('t,open,setExpanded}', 't,open,setExpanded,liveActivity}')]):actionPresentation
 return scope(source,'const ExecutionStatusGroup =','\n\t\t//#endregion',current?presentation:marker===V1?pairs:marker===V4?[...pairs,elapsedPair,...goalPairs]:[...pairs,elapsedPair],inverse)
}
export function stripConversationResponseHistory(source){
 const markers=[V1,V2,V3,V4,V5,V6,V7,V8,V9,V10,V11,V12,V13,START].filter(marker=>source.includes(marker)),marker=markers[0],a=marker?source.indexOf(marker):-1;if(a<0){if(source.includes('ework:conversation-response-history:')||source.includes('function conversationResponseHistory('))throw Error('Unknown response history layer');return source}
 const b=source.indexOf(END,a),block=source.slice(a,b+END.length+1)
 const hash=marker===V9?'45212869c3323e12c2b5d006bf533459e88390d469fddba624990b86ee513b91':marker===V8?'f049dfc3b23d3f195d7eacfb113e2a40e2e4670bdfefe54d284f50c148cab327':marker===V7?'43b5f542aa512446496943ae7f761c30659fbb6880d33361cd54fc3b19f3bd7b':marker===V6?'a1c41d7bb614625283b8b1a3a5c8092aea7b9fe1b19064f984b6e7050afbe10f':marker===V5?'12672a2fd2f3905631b3f7484efe91ebb972a3f6cfdf54cba52ef53e51ebed94':marker===V4?'3bd47bca216a13686e83ea0266dba346782f332f68b1acf877d1ce374b81eae1':marker===V3?'95c3769d6b74b34cff7416d59b8dcc454bdec2edf79ff1adb9a6d043df511434':marker===V1?'f2776ffff6caa19670085e265d2622bdc2f20dfaf592040379c90f475a28eebd':marker===V2?'043382be6a05ceb2d4b2deba02f90502fb7c56da09be15f52d4c2dedbc3b7cce':null
 const expectedHash=marker===V13?'3b1ff51fae5f9cc4b086c1d911c5040336808309b3c19d0ec821444fa3a4aa2d':marker===V12?'1eed7f35e0ba08af1042dee351fb8353b7ea09ba40c1d8ed48b0e9f64164a60d':marker===V11?'904d2073adb962852511674c2d2bee374ab8aadd921ea5062daaacf8e6433874':marker===V10?'f07be02f5bfb9ddf4e45006fb4237f438e0ea8118eb24fb264c54db6a1691502':hash
 if(markers.length!==1||source.split(marker).length!==2||source.split(END).length!==2||(expectedHash?createHash('sha256').update(block).digest('hex')!==expectedHash:block!==definition()))throw Error('Response history definition drifted')
 return transform(source.replace(block,''),true,marker)
}
export function patchConversationResponseHistory(source){
 source=transform(stripConversationResponseHistory(source))
 return source.replace('const ExecutionStatusGroup =',definition()+'const ExecutionStatusGroup =')
}
