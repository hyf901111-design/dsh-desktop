import {goalReplay} from './conversation-goal-replay'
import * as React from 'react'
import * as jsx from 'react/jsx-runtime'
import * as dom from 'react-dom'
import {createRoot} from 'react-dom/client'
import * as primitives from '@deepseek-ai/dsh-client-ui-primitives'

const w=window as any
let fallback:any;fallback=new Proxy(function(){},{get:()=>fallback,apply:()=>fallback,construct:()=>({})})
const moduleFor=(id:string)=>id==='react'?React:id==='react/jsx-runtime'?jsx:id==='react-dom'?dom:id==='@deepseek-ai/dsh-client-ui-primitives'?primitives:id==='@deepseek-ai/dsh-client-ui-attachment'?{ImageGallery:({images}:any)=>images?.length?h('div',{'data-fixture-images':images.length}):null}:id==='@deepseek-ai/cordis'?{Service:class{constructor(public ctx:any){}}}:fallback
const native=w.responseDescriptor.factory(moduleFor)
const nativeTool=w.historyToolDescriptor?.factory(moduleFor)
native.__responseBind()
const h=React.createElement,root=createRoot(document.getElementById('app')!)
const state=(initial:any)=>{let value=initial;const listeners=new Set<()=>void>();return{subscribe:(fn:()=>void)=>{listeners.add(fn);return()=>listeners.delete(fn)},getSnapshot:()=>value,set:(next:any)=>{value=next;for(const fn of listeners)fn()}}}
const start=Date.now()-20_000;let firstTurnStart=start
let turn=1,ended=false,step=1
const location=(id=turn)=>({kind:'step',turn:{turn:id,status:id===turn&&!ended?'open':'closed'}})
const text='这是来自真实原生消息投影的阶段正文，保留文字、段落以及所有已完成的研究过程。'.repeat(6)
const groupNode=(id:number,key:string)=>({key,kind:'tool-call',anchorSeq:id*10,location:location(id),data:{root:{kind:'tool-call',call:{name:'web_search',argsRaw:JSON.stringify({query:'阶段资料核验'})},status:'completed'},status:'completed'}})
const first=groupNode(1,'tool:1:a'),prose={key:'assistant:1',kind:'assistant-step',anchorSeq:12,location:location(1),data:{status:'settled',blocks:[{kind:'text',text}],finalNode:{seq:12}}},second=groupNode(1,'tool:1:b')
const rows:any[]=[first,prose,second]
const projection=state({chat:{order:rows.map(n=>n.key),nodes:new Map(rows.map(n=>[n.key,n])),timeline:{turns:new Map([[1,{turn:1,status:'open',start:{time:start},end:null}]])}},queue:[],running:true,openState:'open',hasMore:false,loadingOlder:false,subagent:null})
const view=state({view:'chat',selection:null}),sessions=state({byId:{demo:{cwd:'/tmp/response-progress'}}})
const use=(store:any)=>(select:any)=>select(React.useSyncExternalStore(store.subscribe,store.getSnapshot,store.getSnapshot))
const useSession=use(projection),useStore=use(view),useSessions=use(sessions)
const en=w.responseLocale==='en'
const t=(key:string,values:any={})=>{
 const labels=native.__responseDictionaries[en?'en':'zh']
 return String(labels[key]??key).replace(/\{(\w+)\}/g,(_all,name)=>String(values[name]??''))
}
const renderSlot=(name:string,props:any,options?:any)=>{
 if(w.responseDeclaredChatSlots&&!w.responseDeclaredChatSlots.includes(name))throw Error(`slot '${name}' is not declared by this entry's children`)
 if(name!=='conversation.chat.node')return null
 const node=props.node
 const block=node.data?.root
 if(nativeTool&&node.inlineToolDetails&&(block?.resultView?.card==='terminal'||block?.call?.name==='image_generate'))
  return h(nativeTool.__responseToolCallTree,{...props,t})
 if(node.kind==='note-conversation'&&native.__responseNote)return h(native.__responseNote,{...props,row:node.data,t,UserBubble:()=>null})
 if(node.kind==='user')return h('div',null,...(node.data?.content??[]).map((block:any)=>block.text??''))
 if(node.kind==='assistant-step')return h(native.__responseAssistant,{...props,t,useTurnData:()=>undefined,fileMentions:()=>[]})
 if(node.kind==='compaction'&&native.__responseCompaction)return h(native.__responseCompaction,{...props,t})
 if(node.kind==='turn-error'&&native.__responseTurnError)return h(native.__responseTurnError,{...props,t,useSession:props.eworkRevealOwner??activeOwner})
 if(node.kind==='turn-tail'&&native.__responseTail&&node.data?.closing?.finalNode)return h(native.__responseTail,{
  ...props,t,renderSlot:()=>null,renderSlotChain:()=>null,useSession:()=>false,forkAt:()=>{}
 })
 return h('pre',{'data-response-original-detail':node.key},node.data?.root?.call?.argsRaw??node.kind)
}
let activeSessionId='demo',activeOwner=useSession
function App(){return h(native.__responseChat,{sessionId:activeSessionId,useSession:activeOwner,useSessions,useStore,renderSlot,openFile:(path:string)=>{w.openedNoteAttachment=path},loadOlder:()=>replay?.older(),loadImage:()=>Promise.resolve(''),inspectCall:()=>{},chatScroll:{read:()=>null,save(){}},forkAt:()=>{},fileMentions:()=>[],t})}
let peerOnly=false
function SharedApp(){
 const current=useSession((value:any)=>value),chat=current.chat,nodes=new Map(chat.nodes)
 nodes.set('shared-user',{key:'shared-user',id:'shared-board-task:shared',kind:'user',data:{content:[{type:'text',text:'共享任务原始输入'}]}})
 const order=peerOnly?[]:['shared-user',...chat.order.filter((key:string)=>nodes.get(key)?.kind!=='user')]
 const request={id:'request',role:'user',createdAt:start,text:'共享任务原始输入',author:{username:'成员',userId:'self'}}
 const final={id:'peer-final',role:'assistant',taskId:'shared',text:'两份数字已经核对。'}
 const events=[
  {seq:1,type:'assistant-delta',text:'正在整理已取得的信息'},{seq:2,type:'assistant-delta',text:'{"type":"component"}'},
  {seq:3,type:'assistant-delta',text:'我先核对第二张表。'},{seq:4,type:'tool-started',tool:'读取表格'},
  {seq:5,type:'tool-finished',failed:false},{seq:6,type:'assistant-delta',text:final.text}
 ]
 return h(native.__responseShared,{group:{rows:peerOnly&&!current.running?[request,final]:[request]},
  tasks:[{taskId:'shared',conversation:true,status:current.running?'running':'completed',createdAt:start,...peerOnly&&{progress:{events}}}],
  nativeProps:{sessionId:'demo',currentUserId:'self',sharedSnapshot:{order,nodeStore:nodes,timeline:chat.timeline},useSession,renderSlot,t,openFile:()=>{},loadImage:()=>Promise.resolve(''),fileMentions:()=>[]}})
}
function Standalone(){return h(React.Fragment,null,h(native.__responseExecution,{entry:{key:'note:1',running:true,noteTask:{status:'正在整理笔记',reasoning:'笔记任务原始详情'}},activityNodes:[],startTime:start,endTime:null,seatProps:{},t}),h(native.__responseExecution,{entry:{key:'canvas:1',running:true,canvasTask:{createdAt:start,state:'waiting',reason:'正在观察画布',history:[{reason:'画布任务原始详情'}]}},activityNodes:[],startTime:start,endTime:null,seatProps:{},t}))}
let pendingObservedAt=0,admittedPending=false
function PendingAfterHistory(){
 const snapshot=React.useSyncExternalStore(projection.subscribe,projection.getSnapshot),now=Date.now(),old={kind:'execution',key:'old',turn:1,running:false,nodeKeys:[]},pending=admittedPending?{kind:'execution',key:'new',turn:2,running:true,nodeKeys:[]}:{kind:'execution',key:'pending',turn:null,running:true,nodeKeys:[],pendingSubmission:true,observedAt:pendingObservedAt}
 const timeline={turns:new Map([[1,{start:{time:start},end:{time:start+10000}}],...admittedPending?[[2,{start:{time:now},end:null}]]:[]])},flow=[old,pending],timings=native.__responseUseProgress(flow,admittedPending?2:1,timeline,true,'pending-after-history',useSession)
 return h(React.Fragment,null,...flow.map(entry=>h(native.__responseExecution,{key:entry.key,entry,activityNodes:[],startTime:timeline.turns.get(entry.turn)?.start?.time??null,endTime:timeline.turns.get(entry.turn)?.end?.time??null,seatProps:{},t,responseTiming:timings.get(entry.key)})))
}
const publish=()=>{const previous=projection.getSnapshot(),turns=new Map(previous.chat.timeline.turns);turns.set(turn,{turn,status:ended?'closed':'open',start:{time:turn===1?firstTurnStart:Date.now()-5_000},end:ended?{time:Date.now()}:null});projection.set({...previous,running:!ended,chat:{order:rows.map(n=>n.key),nodes:new Map(rows.map(n=>[n.key,n])),timeline:{turns}}})}
const completedHistories=new Map<string,{end:number,duration:number}>()
function historySession(id:string,duration:number,loaded=false){
 let history=completedHistories.get(id)
 if(!history){history={end:Date.now()-3600000,duration};completedHistories.set(id,history)}
 activeSessionId=id;ended=true
 const node=groupNode(1,'tool:'+id),previous=projection.getSnapshot()
 projection.set({...previous,running:false,hasMore:!loaded,loadingOlder:false,chat:{order:[node.key],nodes:new Map([[node.key,node]]),timeline:{turns:new Map([[1,{turn:1,status:'closed',...(loaded?{start:{time:history.end-history.duration}}:{}),end:{time:history.end}}]])}}})
 root.render(h(App))
}
let submittedWorkbench:(frames:any[])=>void=()=>{}
let replay:any
const submittedWorkbenchText='请创建一个行情工作台，展示行情与公告'
w.responseFixture={
 async goalRoundHistory(action='initial'){
  if(action==='initial'){
   const ctx={Service:class{constructor(public ctx:any){}},Context:{filter:Symbol()}}
   const runtime=w.goalRuntimeDescriptor.factory((name:string)=>name==='@deepseek-ai/cordis'?ctx:moduleFor(name))
   const ui=w.responseDescriptor.factory((name:string)=>name==='@deepseek-ai/dsh-client-runtime/client'?runtime:moduleFor(name))
   replay=await goalReplay(runtime,ui.__registerActualNodes,(state:any)=>projection.set({...projection.getSnapshot(),...state}))
  }else if(['first','tool','next','finish'].includes(action))replay.progress(action)
  else await replay[action]()
  return {turns:replay.snapshot().chat.timeline.turns.size,histories:replay.histories}
 },
 workbenchSubmit(phase:string){
  if(phase!=='accepted'){
   const shell={},list=state({current:'demo'})
   native.__watchSubmissions({api:{subscribeEnvelopes(listener:(frames:any[])=>void){submittedWorkbench=listener;return()=>{}}},sessions:{list,binding:()=>({session:projection})},inputHub:{shells:new Map([['demo',shell]])}})
   const current=projection.getSnapshot(),running=phase==='queued'
   projection.set({...current,running,chat:{order:[],nodes:new Map(),timeline:{turns:new Map()}},queue:[]})
   submittedWorkbench([{type:'client-request',method:'session.prompt',rpcId:running?'workbench-queued':'workbench-request',payload:{sessionId:'demo',mode:'queue',content:[{type:'text',text:submittedWorkbenchText}]}}])
  }
  if(phase!=='request')submittedWorkbench([{type:'server-response',rpcId:phase==='queued'?'workbench-queued':'workbench-request',result:{ok:true,value:{accepted:true}}}])
 },
 workbenchPhase(phase:string){
  const current=projection.getSnapshot(),time=Date.now(),open=!['done','final'].includes(phase),position={kind:'step',turn:{turn:8,status:open?'open':'closed'}}
  const user={key:'workbench-user',kind:'user',location:position,data:{source:{kind:'user',clientMode:'research',rpcId:'workbench-request'},content:[{type:'text',text:submittedWorkbenchText}]}}
  const read=(key:string,path:string,failure:boolean)=>({key,kind:'tool-call',location:position,data:{root:{kind:'tool-result',isError:failure,call:{name:'web_fetch',argsRaw:JSON.stringify({url:'https://example.com/'+path})},content:[{type:'text',text:failure?'Error: The browser could not load readable webpage content. Open the URL in a research link component to inspect it.':'Fetched https://example.com/'+path+' (HTTP 200)\n\n行情资料'}]}}})
  const nodes:any[]=[user,{key:'workbench-reasoning',kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'reasoning',text:'private workbench reasoning'}]}}]
  if(phase==='reading')nodes.push({key:'workbench-reading',kind:'tool-call',location:position,data:{root:{name:'web_fetch'}}})
  if(['sources','submitted','done','final'].includes(phase))nodes.push(read('workbench-success','success',false),read('workbench-failure1','fail-1',true),read('workbench-failure2','fail-2',true))
  if(['submitted','done','final'].includes(phase))nodes.push({key:'workbench-plan',kind:'tool-call',location:position,data:{root:{kind:'tool-result',call:{name:'research_workbench_create'},content:[{type:'text',text:'{"status":"accepted","planId":"fixture-workbench","panels":["行情","公告"]}'}]}}})
  if(phase==='final')nodes.push({key:'workbench-tail',kind:'turn-tail',location:position,data:{closing:{finalNode:{seq:100},blocks:[{kind:'text',text:'已提交工作台组件。'}]}}})
  projection.set({...current,running:open,chat:{order:nodes.map(node=>node.key),nodes:new Map(nodes.map(node=>[node.key,node])),timeline:{turns:new Map([[8,{turn:8,status:open?'open':'closed',start:{time:time-2000},end:open?null:{time}}]])}}})
 },
 historyReports(running=false){
  const position={kind:'step',turn:{turn:5,status:running?'open':'closed'}},now=Date.now()
  const reply=(key:string,text:string,seq:number)=>({key,kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'reasoning',text:'private hidden'},{kind:'text',text}],finalNode:{seq}}})
  const tool=(key:string,name:string)=>({key,kind:'tool-call',location:position,data:{root:running&&key==='history-read'?{name,argsRaw:'{}'}:{kind:'tool-call',call:{name,argsRaw:'真实工具参数'},status:'completed'}}})
  const items:any[]=[{key:'history-user',kind:'user',location:position,data:{content:[{type:'text',text:'请核对两张预算表的差额。'}]}},reply('report-1','我先核对两张预算表。',51),tool('history-search','web_search'),reply('report-2','采购金额一致，差额出在运费。',53),tool('history-read','read_file')]
  if(!running)items.push(reply('history-final','两张表相差 320 元，第二张表重复计入了一笔运费。',55))
  projection.set({...projection.getSnapshot(),running,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[5,{turn:5,status:running?'open':'closed',start:{time:now-20000},end:running?null:{time:now}}]])}}})
 },
 factoryActionHistory(){
  const current=projection.getSnapshot(),position={kind:'step',turn:{turn:24,status:'closed'}},now=Date.now()
  const call=(name:string,op?:string,isError=false)=>({kind:'tool-result',isError,call:{name,argsRaw:JSON.stringify({op,html:'private HTML'})}})
  const tool=(key:string,root:unknown)=>({key,kind:'tool-call',location:position,data:{root}})
  const reply=(key:string,text:string)=>({key,kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'text',text}]}})
  const items=[
   {key:'factory-user',kind:'user',location:position,data:{content:[{type:'text',text:'修复画笔'}]}},
   tool('factory-file',call('read_file')),
   tool('factory-code',{...call('run_code'),subCalls:[call('app_factory','read_source'),call('app_factory','patch')]}),
   reply('factory-update','我已核对并修改源码。'),
   tool('factory-save',call('app_factory','save')),tool('factory-check',call('app_factory','observe',true)),
   reply('factory-final','草稿已保存。')
  ]
  projection.set({...current,running:false,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[24,{turn:24,status:'closed',start:{time:now-2000},end:{time:now}}]])}}})
 },
 commandHistory(phase:string){
  const prior=projection.getSnapshot(),running=phase!=='done',now=Date.now()
  const position={kind:'step',turn:{turn:26,status:running?'open':'closed'}}
  const command='git status --short --branch'
  const node=(key:string,kind:string,data:any)=>({key,kind,location:position,data})
  const items=[node('command-user','user',{content:[{type:'text',text:'检查分支'}]})]
  if(phase!=='initial'){
   items.push(node('command-progress','assistant-step',{status:'settled',blocks:[{kind:'text',text:'我先检查当前分支。'}]}))
   const argsRaw=JSON.stringify({command}),callView={card:'terminal',title:command}
   const root=running?{name:'bash',argsRaw,callView}:{kind:'tool-result',call:{name:'bash',argsRaw},callView,
    resultView:{card:'terminal',output:'## codex/feature-tail',exitCode:0},content:[{type:'text',text:'## codex/feature-tail'}]}
   items.push(node('command-execution','tool-call',{root}))
  }
  if(!running)items.push(node('command-final','assistant-step',{status:'settled',blocks:[{kind:'text',text:'当前分支已核对。'}]}))
  projection.set({...prior,running,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[26,{turn:26,status:position.turn.status,start:{time:now-4500},end:running?null:{time:now}}]])}}})
 },
 imageResultHistory(running=false){
  const prior=projection.getSnapshot(),now=Date.now(),turn=27
  const lifecycle={turn,status:running?'open':'closed',start:{time:now-7000},end:running?null:{time:now}}
  const position={kind:'step',turn:lifecycle}
  const node=(key:string,kind:string,data:any)=>({key,kind,location:position,data})
  const blocks=[{kind:'text',text:'这张海报已按指定尺寸完成。'}],finalNode={seq:11,messageId:'image-answer'}
  const image={attachmentId:'fixture-generated',mediaType:'image/png',bytes:10,width:832,height:1248}
  const receipt={kind:'odyssey-image-generation',ok:true,image}
  const root=running?{name:'image_generate',callId:'poster',argsRaw:'{}'}:{kind:'tool-result',callId:'poster',call:{name:'image_generate',argsRaw:'{}'},
   content:[{type:'text',text:JSON.stringify(receipt)},{type:'image',attachment:image}]}
  const items=[
   node('image-user','user',{content:[{type:'text',text:'设计海报'}]}),
   node('image-answer','assistant-step',{status:'settled',blocks,finalNode}),
   node('image-call','tool-call',{root})
  ]
  if(!running)items.push(node('image-tail','turn-tail',{turn,closing:{blocks,finalNode,time:now},seq:12}))
  projection.set({...prior,running,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[turn,lifecycle]])}}})
 },
 firstReplyWithTools(){
  const position={kind:'step',turn:{turn:6,status:'open'}},now=Date.now(),items:any[]=[
   {key:'first-user',kind:'user',location:position,data:{content:[{type:'text',text:'中国京津冀'}]}},
   {key:'first-ack',kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'text',text:'我先查京津冀三地的数据。'}],finalNode:{seq:61}}},
   {key:'first-search',kind:'tool-call',location:position,data:{root:{name:'web_search',argsRaw:'{}'}}}
  ]
  projection.set({...projection.getSnapshot(),running:true,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[6,{turn:6,status:'open',start:{time:now-20000},end:null}]])}}})
 },
 simpleAnswer(){
  const current=projection.getSnapshot(),position={kind:'step',turn:{turn:4,status:'closed'}},now=Date.now(),items:any[]=[
   {key:'greeting-user',kind:'user',location:position,data:{content:[{type:'text',text:en?'Hello':'你好'}]}},
   {key:'greeting-reasoning',kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'reasoning',text:'private greeting reasoning'}]}},
   {key:'greeting-answer',kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'text',text:en?'Hello! How can I help?':'你好！有什么我可以帮你的吗？'}],finalNode:{seq:41}}}
  ]
  projection.set({...current,running:false,chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[4,{turn:4,status:'closed',start:{time:now-6000},end:{time:now}}]])}}})
 },
 async receiptStream(phase:string,mode='conversation',subject='处理这份资料'){
  const now=Date.now(),start=now-101000,position={kind:'step',turn:{turn:42,status:'open'},step:{step:1}}
  const blocks=phase==='fresh'?[{kind:'reasoning',text:'private stream'}]:phase==='tool'?[{kind:'tool-call',name:'app_factory',argsRaw:'{"op":"save","html":"omitted'}]:[]
  const data={status:'running',lastActivityAt:now,turn:42,step:1,blocks,...phase==='candidate'?{blocks:[{kind:'text',text:'正在复查作者供给的第一手许可说明。'}]}:{}}
  if(phase==='summary' || phase==='summary-tool'){
   const deps={Service:class{constructor(public ctx:any){}},Context:{filter:Symbol()}}
   const runtime=w.goalRuntimeDescriptor.factory((name:string)=>name==='@deepseek-ai/cordis'?deps:moduleFor(name))
   const ui=w.responseDescriptor.factory((name:string)=>name==='@deepseek-ai/dsh-client-runtime/client'?runtime:moduleFor(name))
   const ctx={get:()=>undefined,reflect:{provide(){}},effect:(fn:any)=>fn()??(()=>{})}
   const events=new runtime.ConversationEventRegistry(ctx),views=new runtime.ConversationViewRegistry(ctx)
   ui.__registerActualNodes({...ctx,conversationEvents:events,conversationViews:views})
   const frames:any[]=[]
   const event=(type:string,data:any,surfaceOp?:string)=>{const frame={seq:frames.length,time:start+frames.length,type,data,...surfaceOp&&{surfaceOp}};frames.push(frame);return frame}
   event('turn/start',{turn:42});event('step/start',{turn:42,step:1})
   event('user/message',{id:'user',role:'user',source:{kind:'user',clientMode:mode},content:[{type:'text',text:subject}]},'append')
   const session=new runtime.SessionRuntime(ctx,{sessions:{history:async()=>({result:{ok:true,value:{events:frames.map(event=>({event})),hasMore:false}}})}},{},{events,views}).manager.get('public-model-progress')
   await session.open()
   for(const delta of ['正在复查','作者提供的许可和素材清单。'])session.acceptLiveEvent(event('ework/model-summary',{turn:42,step:1,part:'0:0',delta}))
   if(phase==='summary-tool')session.acceptLiveEvent(event('assistant/chunk',{turn:42,step:1,chunk:{type:'tool-call-delta',index:1,id:'call',name:'web_fetch',argumentsDelta:'{}'}}))
   // Replay the acknowledged events just as reopening an active chat would.
   await session.resync()
   projection.set({...projection.getSnapshot(),...session.getSnapshot(),running:true});return
  }
  const step={step:1,start:{time:start},data:new Map([['assistant-step',data]])}
  const user={key:'receipt-user',kind:'user',location:position,data:{source:{kind:'user',clientMode:mode},content:[{type:'text',text:subject}]}}
  const chat={order:[user.key],nodes:new Map([[user.key,user]]),timeline:{turns:new Map([[42,{turn:42,status:'open',start:{time:start},steps:[step]}]])}}
  projection.set({...projection.getSnapshot(),running:true,chat})
 },
 statusSequence(phase:string,clientMode='conversation'){
  const current=projection.getSnapshot(),position={kind:'step',turn:{turn:3,status:phase==='done'?'closed':'open'}},items:any[]=[{key:'status-user',kind:'user',location:position,data:{source:{kind:'user',clientMode},content:[{type:'text',text:'核对这项资料'}]}},{key:'status-reasoning',kind:'assistant-step',location:position,data:{status:'settled',blocks:[{kind:'reasoning',text:'private hidden'}]}}]
  if(phase!=='initial')items.push({key:'status-ack',kind:'assistant-step',location:position,data:{status:['partial','ack'].includes(phase)?'streaming':'settled',blocks:[{kind:'reasoning',text:'private mixed reasoning'},{kind:'text',text:phase==='partial'?'我先':'我先核对资料来源，再整理关键变化。'}],...(phase==='partial'?{}:{finalNode:{seq:31}})}})
  if(['tools','done'].includes(phase))items.push({key:'status-search',kind:'tool-call',location:position,data:{root:{kind:'tool-call',call:{name:'web_search',argsRaw:JSON.stringify({query:'公开资料来源'})},status:'completed'}}},{key:'status-read',kind:'tool-call',location:position,data:{root:phase==='done'?{kind:'tool-call',call:{name:'read_file',argsRaw:'{}'},status:'completed'}:{name:'read_file',argsRaw:'{}'}}})
  projection.set({...current,running:phase!=='done',chat:{order:items.map(item=>item.key),nodes:new Map(items.map(item=>[item.key,item])),timeline:{turns:new Map([[3,{turn:3,status:phase==='done'?'closed':'open',start:{time:Date.now()-20000},end:phase==='done'?{time:Date.now()}:null}]])}}})
 },
 historySession,
 loadHistory(){const history=completedHistories.get(activeSessionId)!;historySession(activeSessionId,history.duration,true)},
 activity(kind:string,context=false){
  const current=projection.getSnapshot(),position={kind:'step',turn:{turn:2,status:'open'}},node:any={key:'activity-current',kind:'tool-call',location:position,data:{root:{name:'read_file',argsRaw:'{}'}}}
  if(kind==='reply'){node.kind='assistant-step';node.data={status:'streaming',blocks:[{kind:'text',text:'正在整理可用的结果。'}]}}
  if(kind==='thinking'){node.kind='assistant-step';node.data={status:'streaming',blocks:[{kind:'reasoning',text:'private never shown'}]}}
  if(kind==='compact'){node.kind='compaction';node.data={running:true}}
  if(kind==='retry'){node.kind='model-retry';node.data={}}
  if(kind==='waiting')node.data.root.name='request_user_input'
  const activityRows=context?[first,prose,node]:[node]
  projection.set({...current,running:kind!=='done',chat:{order:activityRows.map(item=>item.key),nodes:new Map(activityRows.map(item=>[item.key,item])),timeline:{turns:new Map([[2,{turn:2,status:kind==='done'?'closed':'open',start:{time:Date.now()-20000},end:kind==='done'?{time:Date.now()}:null}]])}}})
 },
 maintenance(phase:string,attempt=1,code='TRANSPORT'){
  const running=phase!=='failed',now=Date.now(),turn=2,step=1
  const position={kind:'step',turn:{turn,status:running?'open':'closed'},step:{step,status:running?'open':'closed'}}
  const compact=phase==='compressing', resumed=phase==='resumed'
  const assistant=resumed?{status:'running',lastActivityAt:now+1,blocks:[{kind:'text',text:'连接已恢复，继续核对。'}]}:null
  const rows:any[]=[{key:'maintenance-user',kind:'user',location:position,data:{content:[{type:'text',text:'继续检查'}]}},
   {key:'maintenance-compaction',kind:'compaction',visibility:'visible',location:position,data:{running:compact,summary:compact?null:'压缩后的摘要',shadowedItemCount:4,shadowedTokenCount:100}}]
  if(!compact)rows.push({key:'maintenance-retries',kind:'model-retry',location:position,data:{current:{turn,step,time:now,retry:attempt,maxRetries:5,retryState:'started',failure:{code}}}})
  if(assistant)rows.push({key:'maintenance-reply',kind:'assistant-step',location:position,data:assistant})
  if(!running)rows.push({key:'maintenance-error',kind:'turn-error',location:position,data:{code:'MODEL_RECONNECT_EXHAUSTED',turn}})
  projection.set({...projection.getSnapshot(),running,chat:{order:rows.map(row=>row.key),nodes:new Map(rows.map(row=>[row.key,row])),timeline:{turns:new Map([[turn,{turn,status:running?'open':'closed',start:{time:now-10000},end:running?null:{time:now},steps:[{step,data:new Map(assistant?[['assistant-step',assistant]]:[])}]}]])}}})
 },
 pendingAfterHistory(){pendingObservedAt=Date.now()-3000;admittedPending=false;root.render(h(PendingAfterHistory))},
 admitAfterHistory(){admittedPending=true;projection.set({...projection.getSnapshot()})},
 switchSession(){activeSessionId='other';root.render(h(App))},
 switchOwner(){activeOwner=(select:any)=>useSession(select);root.render(h(App))},
 pending(keepHistory=false){const previous=projection.getSnapshot(),node={...groupNode(1,'tool:pending'),location:{kind:'session'}};projection.set({...previous,running:true,chat:{order:[node.key],nodes:new Map([[node.key,node]]),timeline:{turns:keepHistory?new Map([[0,{turn:0,status:'closed',start:{time:start-10000},end:{time:start-5000}}]]):new Map()}}})},
 failPending(){const previous=projection.getSnapshot();projection.set({...previous,running:false})},
 admit(){firstTurnStart=Date.now();publish()},
 completeAdmit(){firstTurnStart=Date.now();ended=true;publish()},
 shared(remote=false){peerOnly=remote;root.render(h(SharedApp))},
 canvasOwner(){
  const now=Date.now(),user={key:'canvas-user',kind:'user',location:{kind:'turn',turn:{turn:5,status:'closed'}},data:{time:now-1000,content:[{type:'text',text:'持续观察这块画布。'}]}}
  projection.set({...projection.getSnapshot(),running:false,chat:{order:[user.key],nodes:new Map([[user.key,user]]),timeline:{turns:new Map([[5,{turn:5,status:'closed'}]])}}})
  native.__setCanvasTasks([{id:'owned',state:'running',createdAt:now-500,updatedAt:now,reason:'正在执行第 1 轮',publicModelSummary:{turn:1,step:2,part:'0:0',text:'对照所选区域。'}}])
 },
 standalone(){root.render(h(Standalone))},
 step(){step++;rows.push(groupNode(turn,'tool:'+turn+':'+step));publish()},
 finish(){ended=true;publish()},
 next(){ended=false;turn++;rows.push(groupNode(turn,'tool:'+turn+':a'));publish()},
 snapshot:()=>projection.getSnapshot(),
 dispose:()=>root.unmount()
}
root.render(h(App))
