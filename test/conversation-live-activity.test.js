import {it,expect} from 'vitest'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {gunzipSync} from 'node:zlib'
// Strict installation bytes must use Node's untransformed function source.
const require=createRequire(import.meta.url)
const {conversationLiveActivity,conversationModelTicker,factoryConversationActivity,patchConversationLiveActivity,stripConversationLiveActivity,tickerBindings}=require('../scripts/lib/conversation-live-activity.mjs')
const {conversationActivityRecords,conversationToolFailureLabel,transformWorkbenchConversationPresentation}=require('../scripts/lib/conversation-status-presentation.mjs')
const {stripSessionFeedbackConversation}=require('../scripts/lib/session-feedback-export.mjs')
const {stripConversationMaintenanceStatus}=require('../scripts/lib/conversation-maintenance-status.mjs')
const readLiveActivityClient=async()=>stripConversationMaintenanceStatus(stripSessionFeedbackConversation(
 await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')))
const tool=(name,done=false,turn=2)=>({kind:'tool-call',location:{turn:{turn}},data:{root:done?{kind:'tool-call',call:{name}}:{name}}})
const activity=(nodes=[],rest={})=>conversationLiveActivity({running:true,runningTurn:2,order:nodes.map((_,i)=>i),nodeStore:new Map(nodes.map((n,i)=>[i,n])),labelForNode:n=>'Working: '+n.data.root.name,...rest})
it('installs one reversible activity footer on both native conversation hosts',async()=>{
 const source=await readLiveActivityClient(),base=stripConversationLiveActivity(source),next=patchConversationLiveActivity(base)
 expect(patchConversationLiveActivity(next)).toBe(next);expect(stripConversationLiveActivity(next)).toBe(base)
 expect(next.match(/react.createElement\(ConversationLiveActivity,/g)).toHaveLength(2)
 expect(()=>stripConversationLiveActivity(next.replace('2.4s linear infinite','1s linear infinite'))).toThrow(/drifted/)
})
function legacyLiveHooks(current,workbench) {
 const text='(0, react_jsx_runtime.jsx)("span", {\n\t\t\t\t\t\tclassName: ChatView_module_css_default.executionText,'
 const stamp='entry.running && liveActivity && react.createElement("span",{"data-chat-progress-evidence":"","aria-live":"off"},conversationReceiptTiming(liveActivity,now,document.documentElement.dataset.odysseyLocale==="en")), '
 const originalOwner=tickerBindings(current,true).replace('\n                        ...(entry.running && (entry.noteTask || entry.canvasTask) ? ticker : undefined),','').replace('entry.running && (entry.noteTask || entry.canvasTask) ? ConversationOwnerActivityText : "span"','"span"').replace('ConversationLiveActivity,{sessionId,running,','ConversationLiveActivity,{running,')
 const base=transformWorkbenchConversationPresentation(originalOwner,true,false).replace(text,stamp+text)
 return workbench?transformWorkbenchConversationPresentation(base):base
}
it('upgrades the exact installed calendar classifier and rejects changes elsewhere in the same layer',async()=>{
 const source=await readLiveActivityClient()
 const current=patchConversationLiveActivity(source)
 const legacy=legacyLiveHooks(current,true)
 const block=legacy.match(/\/\* ework:conversation-live-activity:v\d+ \*\/[\s\S]*?\/\* ework:conversation-live-activity:end \*\/\n/u)[0]
 for (const version of ['v9','v10']) {
  const prior=gunzipSync(await readFile(`test/fixtures/conversation-live-activity-${version}-before-calendar.txt.gz`)).toString('utf8')
  expect(prior).not.toBe(block)
  expect(patchConversationLiveActivity(legacy.replace(block,prior))).toBe(current)
  expect(()=>stripConversationLiveActivity(legacy.replace(block,prior.replace('2.4s linear infinite','1s linear infinite')))).toThrow('definition drifted')
 }
})
it('shows immediate preparation and never mistakes old completed tools for current work',()=>{
 expect(activity()).toEqual({kind:'model-wait',label:'请求已收到，等待模型输出…'})
 expect(activity([tool('read',true),tool('bash',false,1)])).toMatchObject({kind:'model-wait'})
 expect(activity([tool('read',false)])).toMatchObject({kind:'tool',label:'Working: read',parallelCount:1})
 expect(activity([tool('read'),tool('bash')])).toMatchObject({kind:'tool',parallelCount:2})
})
it('publishes only phase labels while private reasoning and credentials stay in their original owner',()=>{
 const node={kind:'assistant-step',location:{turn:{turn:2}},data:{status:'streaming',blocks:[{kind:'reasoning',text:'secret Bearer xxx'}]}}
 expect(activity([node])).toMatchObject({kind:'thinking'});node.data.blocks.push({kind:'text',text:'The real answer'})
 expect(activity([node])).toEqual({kind:'reply',label:'正在整理回复…'})
 expect(JSON.stringify(activity([node]))).not.toMatch(/secret|Bearer|real answer/)
})
it('names explicit input waits, compaction and retries without a false running tool label',()=>{
 expect(activity([tool('request_user_input')])).toEqual({kind:'waiting',label:'等待你的回答'})
 expect(activity([tool('request_permissions')],{english:true})).toEqual({kind:'waiting',label:'Waiting for your approval'})
 expect(activity([{kind:'compaction',location:{turn:{turn:2}},data:{running:true}}])).toMatchObject({kind:'compaction'})
 expect(activity([{kind:'model-retry',location:{turn:{turn:2}}}],{english:true})).toEqual({kind:'retry',label:'Retrying the model connection…'})
})
it('hides at termination, failure, session loading and for queued messages alone',()=>{
 for(const rest of [{running:false},{openState:'error'},{openState:'loading'}])expect(activity([tool('read')],rest)).toBeNull()
 expect(activity([],{running:false,flow:[{kind:'pending-steering'}]})).toBeNull()
})
it('retains honest note and canvas activity when those owners run without a parent turn',()=>{
 expect(activity([],{running:false,noteRows:[{phase:'generating',stage:'writing'}]})).toEqual({kind:'note',label:'正在写入笔记…'})
 expect(activity([],{running:false,noteRows:[{phase:'completed'}]})).toBeNull()
 expect(activity([],{running:false,canvasTasks:[{state:'waiting'}],english:true})).toEqual({kind:'canvas',label:'Waiting for canvas updates…'})
 expect(activity([],{running:false,canvasTasks:[{state:'paused'}]})).toBeNull()
})

it('upgrades the exact installed v2 status layer while rejecting a changed historical definition',async()=>{
 const source=await readLiveActivityClient(),next=patchConversationLiveActivity(source)
 const frozen=JSON.parse(await readFile('test/fixtures/conversation-live-activity-v2.json','utf8')).definition
 const compatible=legacyLiveHooks(next,false)
 const start=compatible.indexOf('/* ework:conversation-live-activity:v17 */'),end=compatible.indexOf('/* ework:conversation-live-activity:end */',start)+'/* ework:conversation-live-activity:end */'.length+1
 const previous=compatible.slice(0,start)+frozen+compatible.slice(end)
 expect(patchConversationLiveActivity(previous)).toBe(next)
 expect(()=>patchConversationLiveActivity(previous.replace('2.4s linear infinite','1s linear infinite'))).toThrow('definition drifted')
})

const result=(key,name,root={},turn=4)=>({key,kind:'tool-call',location:{turn:{turn}},data:{root:{kind:'tool-result',call:{name,argsRaw:'{}'},...root}}})
it('keeps a recoverable tool failure out of the live activity label',()=>{
 for(const name of ['web_fetch','app_factory']){
  expect(activity([result('failed',name,{isError:true},2)])).toEqual({kind:'tool-result',label:'正在继续处理…'})
 }
})
const pending=(props={})=>({kind:'native-submitted-user',key:'submitted:r1',submission:{mode:'queue',initialImmediate:true,accepted:true,content:[{type:'text',text:'核对资料'}],...props}})

it('distinguishes transport from host acknowledgement until the real run starts',()=>{
 const options={running:false,runningTurn:null}
 expect(activity([],{...options,flow:[pending()]})).toMatchObject({kind:'pending'})
 expect(activity([],{...options,flow:[pending({accepted:false})]})).toMatchObject({kind:'sending'})
 for(const state of [{initialImmediate:false},{mode:'steer'},{admitted:true}])
  expect(activity([],{...options,flow:[pending(state)]})).toBeNull()
})

it('groups adjacent webpage read failures and preserves each original activity record',()=>{
 const a=result('a','web_fetch',{isError:true,content:[{type:'text',text:'Error: The browser could not load readable webpage content. Open the URL in a research link component to inspect it.'}]}),b=result('b','web_fetch',{isError:true}),s=result('s','web_search'),c=result('c','web_fetch',{isError:true})
 expect(conversationToolFailureLabel(a.data.root)).toBe('网页读取失败，浏览器未取得可读内容')
 expect(conversationToolFailureLabel(b.data.root)).toBe('网页读取失败')
 expect(conversationToolFailureLabel(s.data.root)).toBeNull()
 expect(conversationActivityRecords([a,b,s,c]).map(group=>group.map(node=>node.key))).toEqual([['a','b'],['s'],['c']])
})


it('classifies invisible tool output from the live step without displaying partial arguments or private model data',()=>{
 const fresh=Date.now(),start=fresh-101000
 const stream={status:'running',lastActivityAt:fresh,blocks:[{kind:'reasoning',text:'private calculation'},{kind:'tool-call',name:'app_factory',argsRaw:'{"op":"save","html":"private filename'}]}
 const step={step:2,start:{time:start},data:new Map([['assistant-step',stream]])},timeline={turns:new Map([[2,{status:'open',steps:[step]}]])}
 expect(activity([],{timeline})).toEqual({kind:'preparing-tool',label:'正在生成应用草稿…',lastEventAt:fresh,startedAt:start})
 step.data.clear()
 expect(activity([],{timeline})).toMatchObject({kind:'model-wait',lastEventAt:start})
 const action=(name,args)=>({kind:'tool-call',location:{turn:{turn:2},step:{step:2}},data:{root:{name,argsRaw:JSON.stringify(args),time:fresh}}})
 for(const [capability,label]of [['knowledge.local.search','正在检索知识库资料…'],['presentation.apply','正在修改演示文稿…'],['spreadsheet.inspect','正在读取工作表…'],['notes.blocks.read','正在读取笔记…']])
  expect(activity([action('client_action',{capability,private:'secret'})],{timeline})).toMatchObject({kind:'tool',label,lastEventAt:fresh})
 expect(activity([action('browser_use',{op:'input',private:'secret'})],{timeline})).toMatchObject({label:'正在填写网页输入框…'})
 const retry={kind:'model-retry',location:{turn:{turn:2},step:{step:2}},data:{current:{retry:2,retryState:'scheduled',time:fresh}}}
 expect(activity([retry],{timeline})).toMatchObject({kind:'retry',label:'等待重试模型连接（第 2 次）…'})
 timeline.turns.get(2).status='closed'
 expect(activity([retry],{timeline})).toBeNull()
})

it('upgrades the exact installed v14 without accepting mutated definitions',async()=>{
 const source=await readLiveActivityClient(),next=patchConversationLiveActivity(source)
 const old=gunzipSync(await readFile('test/fixtures/conversation-live-activity-v14.txt.gz')).toString('utf8')
 const legacy=tickerBindings(next,true).replace('\n                        ...(entry.running && (entry.noteTask || entry.canvasTask) ? ticker : undefined),','').replace('ConversationLiveActivity,{sessionId,running,','ConversationLiveActivity,{running,')
 const fixture=legacy.replace(/\/\* ework:conversation-live-activity:v17 \*\/[\s\S]*?\/\* ework:conversation-live-activity:end \*\/\n/u,()=>old)
 expect(patchConversationLiveActivity(fixture)).toBe(next)
 expect(()=>stripConversationLiveActivity(fixture.replace(old,()=>old.replace('infinite alternate','infinite normal')))).toThrow('definition drifted')
})

it('reads app generation stages only for the visible factory conversation that owns them',()=>{
 const body={dataset:{workspaceSurface:'app-factory',appFactoryChatSession:'current'}}
 const surface={dataset:{factoryActivitySession:'current',factoryActivity:'正在编写应用源码'}}
 const doc={body,querySelector:()=>surface}
 expect(factoryConversationActivity(doc,'current')).toBe('正在编写应用源码')
 expect(factoryConversationActivity(doc,'other')).toBe('')
 body.dataset.appFactoryChatSession='other'
 expect(factoryConversationActivity(doc,'other')).toBe('')
 body.dataset.appFactoryChatSession='current'
 delete surface.dataset.factoryActivity
 expect(factoryConversationActivity(doc,'current')).toBe('')
 body.dataset.workspaceSurface='notes'
 expect(factoryConversationActivity(doc,'current')).toBe('')
})

it('keeps raw thinking, old steps, tool arguments, and text already in the public conversation out of the ticker',()=>{
 const data={turn:4,step:3,status:'running',blocks:[{kind:'reasoning',text:'private raw text'}]}
 const node={kind:'assistant-step',location:{turn:{turn:4},step:{step:3}},data}
 const step={step:3,data:new Map([['assistant-step',data]])}
 const input={running:true,runningTurn:4,timeline:{turns:new Map([[4,{turn:4,status:'open',steps:[step]}]])},order:['latest'],nodeStore:new Map([['latest',node]])}
 expect(conversationModelTicker(input)).toBeUndefined()
 data.publicModelSummary={part:'0:0',text:'正在核对作者的许可。'}
 expect(conversationModelTicker(input)).toEqual({detail:'正在核对作者的许可。',streamKey:'4:3:summary:0:0'})
 expect(conversationModelTicker({...input,owner:{nodeKeys:['earlier']}})).toBeUndefined()
 expect(conversationModelTicker({...input,owner:{nodeKeys:['latest']}})?.detail).toBe('正在核对作者的许可。')
 data.publicModelSummary.visibility='private';expect(conversationModelTicker(input)).toBeUndefined()
 delete data.publicModelSummary.visibility
 data.internal=true;expect(conversationModelTicker(input)).toBeUndefined()
 delete data.internal
 input.nodeStore.set('old-step',{...node,location:{turn:{turn:4},step:{step:2}}})
 expect(conversationModelTicker({...input,owner:{nodeKeys:['old-step']}})).toBeUndefined()
 const separate={...node,data:{...data,blocks:[{kind:'text',text:'稍后整理。正在核对'}, {kind:'text',text:'作者的许可。将继续。'}]}}
 input.nodeStore.set('visible-prose',separate)
 expect(conversationModelTicker({...input,flow:[{kind:'node',key:'visible-prose'}]})).toBeUndefined()
 delete data.publicModelSummary;data.blocks=[{kind:'text',text:'内部通知',visibility:'internal'}]
 expect(conversationModelTicker(input)).toBeUndefined()
 data.blocks=[{kind:'text',text:'真实模型阶段说明。'}]
 expect(conversationModelTicker({...input,flow:[{kind:'node',key:'latest'}]})).toBeUndefined()
 data.step=2;expect(conversationModelTicker(input)).toBeUndefined()
})
