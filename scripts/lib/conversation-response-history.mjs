import {conversationGoalProgress} from './conversation-goal-progress.mjs'
import {createHash} from 'node:crypto'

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

function ConversationActionGroup({entry,activityNodes,detailGroups,seatProps,t,open,setExpanded}) {
 if (!detailGroups.length) return null
 const css=ChatView_module_css_default
 const failed=detailGroups.some(group=>group.errorCount>0)
 return react.createElement('section',{
  className:css.flowItem+' '+css.executionGroup,
  'data-chat-anchor-key':entry.key,'data-chat-flow-key':entry.key,'data-chat-flow-kind':'execution',
  'data-conversation-actions':'','data-goal-progress':entry.goalRound ? '' : undefined
 },
  react.createElement('button',{
   type:'button',className:css.executionTrigger,'aria-expanded':open,
   onClick:()=>setExpanded(value=>!value)
  },
   react.createElement(_deepseek_ai_dsh_client_ui_primitives.IconChevronRightOutline14,{
    className:css.executionChevron,'aria-hidden':true
   }),
   t('execution.details.title'),
   failed&&react.createElement('span',{'data-action-error':''},t('row.failed'))
  ),
  open&&react.createElement(ConversationActivityDetails,{activityNodes,detailGroups,seatProps,t,running:entry.running}),
  react.createElement(ImageGenerationOutputs,{nodes:activityNodes,running:entry.running,loadImage:seatProps.loadImage,t}),
  react.createElement(ToolImageOutputs,{nodes:activityNodes,openFile:seatProps.openFile,loadImage:seatProps.loadImage,t})
 )
}

// A peer can have the shared task snapshots before it has any native session
// history. Their timeline contains public text and tool lifecycle events.
function SharedConversationProgress({events,replies,taskId,running,seatProps,t}) {
 if(!Array.isArray(events))return null
 const result=[],actions=[]
 const lastText=events.findLast(event=>event?.type==='assistant-delta'&&typeof event.text==='string')
 const finalShown=!running&&lastText&&taskId&&replies.some(reply=>
  reply.role==='assistant'&&reply.taskId===taskId&&typeof reply.text==='string'&&reply.text.trim()===lastText.text.trim())
 function flushActions(){
  if(!actions.length)return
  result.push(react.createElement('details',{'data-shared-action-details':'',key:'actions:'+actions[0].key},
   react.createElement('summary',null,t('execution.details.title')),...actions))
  actions.length=0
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
   const label=event.type==='tool-started'?[event.tool,event.detail].filter(Boolean).join(' · '):
    t(event.failed?'row.failed':'execution.status.completed')
   if(label)actions.push(react.createElement('div',{key},label))
  }
 }
 flushActions()
 return result.length?react.createElement('div',{'data-shared-progress':''},...result):null
}

const CSS=`
[data-conversation-actions]>.Md3f7G_executionTrigger{display:inline-flex;align-items:center;gap:4px;min-height:22px;padding:0;color:var(--dsw-alias-label-tertiary,#80858e);font-size:13px;font-weight:400}
[data-conversation-actions] .Md3f7G_executionChevron{width:12px;height:12px;opacity:1}
[data-conversation-actions]>[aria-expanded=true] .Md3f7G_executionChevron{transform:rotate(90deg)}
[data-conversation-actions] [data-action-error]{color:var(--dsw-alias-label-danger,#bd4848);margin-inline-start:4px}
`
const START='/* ework:conversation-response-history:v5 */',V4='/* ework:conversation-response-history:v4 */',V3='/* ework:conversation-response-history:v3 */',V2='/* ework:conversation-response-history:v2 */',V1='/* ework:conversation-response-history:v1 */',END='/* ework:conversation-response-history:end */'
const definition=()=>START+'\n'+conversationGoalProgress.toString()+'\n'+conversationPublicStep.toString()+'\n'+ConversationActionGroup.toString()+'\n'+SharedConversationProgress.toString()+'\nif(typeof document!=="undefined"){let style=document.getElementById("ework-response-history-style");if(!style){style=document.createElement("style");style.id="ework-response-history-style";document.head.appendChild(style)}style.textContent='+JSON.stringify(CSS)+';}\n'+END+'\n'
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
 if(a<0||b<a)throw Error('Response history scope drifted')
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
function transform(source,inverse=false,marker=START){
 const current=marker===START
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
 if(current)source=scope(source,'const StatsLine =','\n\t\t//#endregion',[statsDisplayPair],inverse)
 return scope(source,'const ExecutionStatusGroup =','\n\t\t//#endregion',current?actionPresentation:marker===V1?pairs:marker===V4?[...pairs,elapsedPair,...goalPairs]:[...pairs,elapsedPair],inverse)
}
export function stripConversationResponseHistory(source){
 const markers=[V1,V2,V3,V4,START].filter(marker=>source.includes(marker)),marker=markers[0],a=marker?source.indexOf(marker):-1;if(a<0){if(source.includes('ework:conversation-response-history:')||source.includes('function conversationResponseHistory('))throw Error('Unknown response history layer');return source}
 const b=source.indexOf(END,a),block=source.slice(a,b+END.length+1)
 const hash=marker===V4?'3bd47bca216a13686e83ea0266dba346782f332f68b1acf877d1ce374b81eae1':marker===V3?'95c3769d6b74b34cff7416d59b8dcc454bdec2edf79ff1adb9a6d043df511434':marker===V1?'f2776ffff6caa19670085e265d2622bdc2f20dfaf592040379c90f475a28eebd':marker===V2?'043382be6a05ceb2d4b2deba02f90502fb7c56da09be15f52d4c2dedbc3b7cce':null
 if(markers.length!==1||source.split(marker).length!==2||source.split(END).length!==2||(hash?createHash('sha256').update(block).digest('hex')!==hash:block!==definition()))throw Error('Response history definition drifted')
 return transform(source.replace(block,''),true,marker)
}
export function patchConversationResponseHistory(source){
 source=transform(stripConversationResponseHistory(source))
 return source.replace('const ExecutionStatusGroup =',definition()+'const ExecutionStatusGroup =')
}
