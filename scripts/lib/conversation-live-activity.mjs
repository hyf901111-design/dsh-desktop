import {conversationToolOperation,conversationModelActivity,conversationReceiptTiming,ConversationPreparingNotice,ConversationReceiptTime} from './conversation-turn-receipt.mjs'
import {createHash} from 'node:crypto'
import {stripConversationResponseHistory} from './conversation-response-history.mjs'
import {planningResponseMetadata} from './research-planning-feedback.mjs'
import {conversationPublicReplies,ConversationActivityDetails,conversationActivityRecords,conversationToolFailureLabel,statusPresentationCss,transformStatusPresentation,transformWorkbenchConversationPresentation} from './conversation-status-presentation.mjs'
const START='/* ework:conversation-live-activity:v12 */',V11='/* ework:conversation-live-activity:v11 */',V10='/* ework:conversation-live-activity:v10 */',V9='/* ework:conversation-live-activity:v9 */',V8='/* ework:conversation-live-activity:v8 */',V7='/* ework:conversation-live-activity:v7 */',V6='/* ework:conversation-live-activity:v6 */',V5='/* ework:conversation-live-activity:v5 */',V4='/* ework:conversation-live-activity:v4 */',V3='/* ework:conversation-live-activity:v3 */',PREVIOUS='/* ework:conversation-live-activity:v2 */',LEGACY='/* ework:conversation-live-activity:v1 */',END='/* ework:conversation-live-activity:end */'

const workbenchSourceObservationCache = new WeakMap()

// Consume only result shapes owned by the named tool. Transport completion,
// search snippets and catalogue responses do not prove source content arrived.
function workbenchSourceObservation(root, name) {
 if (workbenchSourceObservationCache.has(root)) return workbenchSourceObservationCache.get(root)
 const blocks = Array.isArray(root.content) ? root.content : []
 const first = blocks.find(block => block?.type === 'text' && typeof block.text === 'string')?.text
 let status = null
 if (name === 'web_fetch') {
  const header = /^Fetched [^\r\n]{1,8192} \(HTTP (\d{3})\)\r?\n\r?\n/u.exec(first ?? '')
  const code = root.meta?.statusCode ?? Number(header?.[1])
  if (root.isError === true || root.error != null || Number.isFinite(code) && (code < 200 || code >= 300)) status = 'missing'
  else if (root.meta?.truncated === true || first?.endsWith('(Content truncated. Fetch a more specific URL or section for the full text.)')) status = 'partial'
  else if (header && first.slice(header[0].length).trim()) status = 'observed'
 } else {
  let args, value
  try { if (root.call?.argsRaw?.length <= 32000) args = JSON.parse(root.call.argsRaw) } catch {}
  const queries = ['quote','history','nav','profile','research','analysis']
  if (name === 'public_data_query' && args?.operation === 'query' || name === 'financial_query' && queries.includes(args?.intent)) {
   if (root.isError === true || root.error != null) status = 'missing'
   else if (first?.length <= 262144) {
    try { value = JSON.parse(first) } catch {}
    if (value?.status === 'partial' || value?.truncated === true) status = 'partial'
    else if (['empty','no_data','no_results','failed','error','unavailable'].includes(value?.status) || value?.ok === false || Array.isArray(value?.records) && !value.records.length) status = 'missing'
    else if (value?.records?.length > 0 && Array.isArray(value.records)) status = 'observed'
   }
  }
 }
 workbenchSourceObservationCache.set(root, status)
 return status
}

export function workbenchConversationUpdate({ running, runningTurn, settledTurn, openState, order, nodeStore, english = false, readPlans = planningResponseMetadata }) {
 if (openState !== 'open') return null
 const say = (zh, en) => english ? en : zh
 const turnOf = node => node?.location?.turn?.turn ?? node?.data?.turn
 const scopeTurn = running ? runningTurn : settledTurn
 const current = Number.isSafeInteger(scopeTurn) ? order.map(key => nodeStore.get(key)).filter(node => turnOf(node) === scopeTurn) : []
 const promptIndex = current.findLastIndex(node => ['user','steering'].includes(node.kind))
 const prompt = current[promptIndex]
 if (prompt?.kind !== 'user' || prompt.data?.source?.kind !== 'user') return null
 const ownerKey=prompt.key
 const milestone = (kind, zh, en) => ({ ownerKey, kind, text: say(zh, en) })
 const calls = current.slice(promptIndex + 1).filter(node => node.kind === 'tool-call' && node.data?.root)
 if (!calls.length || prompt.data.source.clientMode !== 'research' && !calls.some(node => (node.data.root.call?.name ?? node.data.root.name) === 'research_workbench_create')) return null
 const plans = readPlans(calls).plans
 if (!running) {
  // A durable latest-turn plan can stand in for an absent closing reply.
  // There is no settled receipt for a failed or merely inferred request.
  const closing = current.findLast(node => node.kind === 'turn-tail')?.data?.closing
  if (!plans.length || closing?.blocks?.some(block => block?.kind === 'text' && block.text?.trim() || block?.kind === 'image')) return null
 }
 if (plans.length > 0) {
  const count = plans.reduce((total, plan) => total + Math.max(0, plan.count), 0)
  const detail = say('生成结果见各组件状态。', 'See each component’s status for its result.')
  return count ? milestone('submitted', '组件计划已受理，共 '+count+' 个组件。'+detail, 'The plan was accepted for '+count+' '+(count === 1 ? 'component' : 'components')+'. '+detail)
   : milestone('submitted', '组件计划已受理。'+detail, 'The component plan was accepted. '+detail)
 }
 let checking = false, checked = false, plan = null
 const observed = new Map()
 for (const node of calls) {
  const root = node.data.root, name = root.call?.name ?? root.name
  if (name === 'research_workbench_create') plan = root
  if (['web_search','web_fetch','public_data_query','financial_query','read','read_file','read_prototype','workbench_source_read'].includes(name)) {
   if (root.kind) checked = true
   else checking = true
  }
  if (root.kind !== 'tool-result' || !['web_fetch','public_data_query','financial_query'].includes(name)) continue
  const state = workbenchSourceObservation(root, name)
  if (state) observed.set(name+'\0'+(root.call?.argsRaw || node.key), state)
 }
 if (plan && !plan.kind) return milestone('submitting', '正在提交工作台的组件计划。', 'Submitting the workbench component plan.')
 if (plan?.isError === true || plan?.error != null) return milestone('plan-failed', '这次组件计划提交未成功。', 'The component plan could not be submitted on this attempt.')
 const outcomes = new Set(observed.values())
 const found = outcomes.has('observed') || outcomes.has('partial'), gaps = outcomes.has('missing') || outcomes.has('partial')
 if (found && gaps) return milestone('sources', '已读取部分来源资料，还有来源未能读取或返回不完整。', 'Some source material was retrieved. Other sources could not be read or returned incomplete results.')
 if (found) return milestone('sources', '已读取部分来源资料。', 'Some source material was retrieved.')
 if (gaps) return milestone('sources', '有来源未能读取，可在执行详情中查看。', 'Some sources could not be read. See the activity details for more information.')
 if (checking) return milestone('checking', '正在查找和核对来源资料。', 'Finding and checking source material.')
 if (checked) return milestone('checked', '来源查询已结束，详情见执行记录。', 'The source check finished. See activity details.')
 return null
}

function workbenchConversationFlow(flow, options) {
 if (!options.enabled) return flow
 const english = document.documentElement.dataset.odysseyLocale === 'en' || document.documentElement.lang?.startsWith('en')
 let latest = null
 if (!options.running) for (const turn of options.timeline.turns.values()) {
  if (Number.isSafeInteger(turn.turn) && (latest === null || turn.turn > latest.turn)) latest = turn
 }
 const settledTurn = latest?.status === 'closed' ? latest.turn : null
 const update = workbenchConversationUpdate({ ...options, settledTurn, english })
 if (!update) return flow
 const owner = flow.findIndex(entry => entry.key === update.ownerKey)
 if (owner < 0) return flow
 let insert = owner + 1
 while (insert < flow.length) {
  const entry = flow[insert]
  if (entry.kind === 'execution' && (entry.running || !options.running && entry.turn === settledTurn) || entry.kind === 'pending-steering' || entry.kind === 'native-submitted-user' || ['user','steering'].includes(options.nodeStore.get(entry.key)?.kind)) break
  insert++
 }
 return [...flow.slice(0,insert), { kind:'workbench-conversation-progress', key:'workbench-update:'+update.ownerKey, update }, ...flow.slice(insert)]
}

function WorkbenchConversationUpdate({ update }) {
 return react.createElement('div', { role:'status', 'data-workbench-conversation-progress':update.kind, 'aria-live':'polite', 'aria-atomic':true }, update.text)
}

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
   return {kind:failed?'tool-error':'tool-result',label:failed?copy('工具返回错误，等待模型处理…','Tool reported an error. Waiting for the model…'):
    copy('已收到工具结果，等待模型继续…','Tool result received. Waiting for the model…'),...Number.isFinite(lastTool.time)?{lastEventAt:lastTool.time}:{}}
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

function ConversationLiveActivity(props) {
 if(props.flow?.some(entry=>entry.kind==='execution'&&entry.running))return null
 const english=document.documentElement.dataset.odysseyLocale==='en'||document.documentElement.lang?.startsWith('en')
 const state=conversationLiveActivity({...props,english,labelForNode:executionActivityLabel,statusForNodes:executionStatusForNodes})
 if(!state)return null
 const parallel=state.parallelCount>1?(english?' · '+state.parallelCount+' actions running':' · '+state.parallelCount+' 项进行中'):''
 return react.createElement('div',{'data-conversation-live-activity':state.kind,role:'status','aria-live':'polite','aria-atomic':true},
  react.createElement('span',null,state.label+parallel),react.createElement(ConversationReceiptTime,{activity:state,english}))
}
const CSS=statusPresentationCss+'[data-chat-preparing-send]{font-size:13px;color:var(--dsw-alias-label-secondary,#626870);line-height:20px;padding-inline:4px}[data-chat-progress-evidence]{order:3;font-size:12px;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-tertiary,#80858e);margin-inline-start:6px}[data-chat-progress-evidence]:empty{display:none}'
const definition=()=>START+'\nconst workbenchSourceObservationCache = new WeakMap();\n'+[conversationToolOperation,conversationModelActivity,conversationReceiptTiming,ConversationPreparingNotice,ConversationReceiptTime,conversationLiveActivity,ConversationLiveActivity,conversationPublicReplies,ConversationActivityDetails,conversationActivityRecords,conversationToolFailureLabel,workbenchSourceObservation,workbenchConversationUpdate,workbenchConversationFlow,WorkbenchConversationUpdate].map(fn=>fn.toString()).join('\n')+'\nif(typeof document!=="undefined"){let style=document.getElementById("ework-live-activity-style");if(!style){style=document.createElement("style");style.id="ework-live-activity-style";document.head.appendChild(style)}style.textContent='+JSON.stringify(CSS)+';}\n'+END+'\n'
const CHAT_END='\n\t\t\t\t\t\t]\n\t\t\t\t\t}), (0, react_jsx_runtime.jsx)(OdysseyReadingStatus,'
const CHAT_NEXT=',react.createElement(ConversationLiveActivity,{running,runningTurn:runningTurnNumber,order,nodeStore,flow:nativeSubmittedFlow,noteRows,canvasTasks,openState,t})'+CHAT_END
const SHARED_END="!ongoing&&continuations.length>0&&!tails.length&&react.createElement(MessageIconActions,{text:continuations.at(-1).reason??'',t}))"
const SHARED_LEGACY=SHARED_END.slice(0,-1)+",react.createElement(ConversationLiveActivity,{running,runningTurn,order:slice.keys,nodeStore,canvasTasks:continuations,t}))"
const SHARED_NEXT=SHARED_LEGACY.replace('nodeStore,canvasTasks','nodeStore,flow:body,canvasTasks')
function scope(source,anchor,from,to){const a=source.indexOf(anchor),b=source.indexOf('\n\t\t//#endregion',a);if(a<0||b<a)throw Error('Live activity scope missing: '+anchor);const part=source.slice(a,b);if(part.split(from).length!==2)throw Error('Live activity anchor drifted: '+anchor);return source.slice(0,a)+part.replace(from,to)+source.slice(b)}
// The same stage is rendered either inside the existing execution row or in the
// compact footer while no execution row exists. Its clock never creates a message.
function receiptBindings(source,inverse){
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
 for(const pair of inverse?[...pairs].reverse():pairs){
  const [from,to]=inverse?[pair[1],pair[0]]:pair
  if(source.split(from).length!==2)throw Error('Conversation receipt anchor drifted: '+from.slice(0,80))
  source=source.replace(from,to)
 }
 return source
}
export function stripConversationLiveActivity(source){
 source=stripConversationResponseHistory(source)
 const legacy=source.includes(LEGACY),previous=source.includes(PREVIOUS),v3=source.includes(V3),v4=source.includes(V4),v5=source.includes(V5),v6=source.includes(V6),v7=source.includes(V7),v8=source.includes(V8),v9=source.includes(V9),v10=source.includes(V10),v11=source.includes(V11),marker=legacy?LEGACY:previous?PREVIOUS:v3?V3:v4?V4:v5?V5:v6?V6:v7?V7:v8?V8:v9?V9:v10?V10:v11?V11:START,a=source.indexOf(marker)
 if(a<0){if(source.includes('function ConversationLiveActivity('))throw Error('Orphan live activity layer');return source}
 const end=source.indexOf(END,a),block=source.slice(a,end+END.length+1)
 const historicalHash=legacy?'6e06340806b231098fcb8bcb5757357f79e9c630457e56e07e67b8175c0b09cf':previous?'e7f1ff04a7719a5abde00da1bd1fe91f49b155f61e1b013f5f3a0d319084b7a3':v3?'d169fef72132cd6ce5cd77d8aa6145cdba0dc3dd7bbfdc86c63032189f6963ef':v4?'578940255480b5473821c0a226b95a1d7624ce5cd75b8f1197b9f8a7327f1f2c':null
 const digest=createHash('sha256').update(block).digest('hex')
 const previousV5=['51cc8be2cdf432f3a44bfbcac133c6c91a061030b0465832287b1f0c83faf605','555288281e837cee8d0067a9389a7993b4e4a37e08138bad65fe9dd39f8cf813']
 const priorDefinition = v11 ? 'cbb68048d4e408e1062f3cbd783165031c43792ac70101358f2cd2ad1665bb86' : v8 ? '12d9afa15d1f08695143aadb6495f4ea412bf6a196f0e621bbd9ec19f28826e3' : v7 ? 'af63ec1fd79c2cb7c12b9ca5eb74e57d15ea632dce92c7f7b29afda3565e5d9f' :
  v6 ? 'b6d3b84c7dac71733130add9aacac7cca15dd104037f40afc8b4d76747e50e8f' : historicalHash
 // v9 was installed with both shipped revisions of the shared workbench classifier.
 const previousV9=['c87623c1985c9006059264fcb21393529ff8b2082b412f4935f228a827153b3e','050873044e0ba02164c7d72b1342f8c3582a577b639271e23c6a215c8a3af89c']
 const exactDefinition=v9 ? previousV9.includes(digest) : v5 ? previousV5.includes(digest) : priorDefinition ? digest===priorDefinition : block===definition()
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
 if(source.includes('entry.running && liveActivity && react.createElement("span",{"data-chat-progress-evidence"'))source=receiptBindings(source,true)
 if(v4||!historicalHash)source=transformWorkbenchConversationPresentation(source,true)
 if(!legacy)source=transformStatusPresentation(source,true)
 source=scope(source,'function ChatView(',CHAT_NEXT,CHAT_END)
 source=scope(source,'function SharedResearchRequest(',legacy?SHARED_LEGACY:SHARED_NEXT,SHARED_END)
 return source.replace(block,'')
}

export function patchConversationLiveActivity(source){
 source=transformWorkbenchConversationPresentation(transformStatusPresentation(stripConversationLiveActivity(source)))
 source=scope(source,'function ChatView(',CHAT_END,CHAT_NEXT)
 source=scope(source,'function SharedResearchRequest(',SHARED_END,SHARED_NEXT)
 source=receiptBindings(source,false)
 const anchor='function SharedResearchRequest(';return source.replace(anchor,definition()+anchor)
}
