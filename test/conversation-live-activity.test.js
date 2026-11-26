import {it,expect} from 'vitest'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import {gunzipSync} from 'node:zlib'
// Strict installation bytes must use Node's untransformed function source.
const require=createRequire(import.meta.url)
const {conversationLiveActivity,patchConversationLiveActivity,stripConversationLiveActivity,workbenchConversationUpdate}=require('../scripts/lib/conversation-live-activity.mjs')
const {conversationActivityRecords,conversationToolFailureLabel,transformWorkbenchConversationPresentation}=require('../scripts/lib/conversation-status-presentation.mjs')
const tool=(name,done=false,turn=2)=>({kind:'tool-call',location:{turn:{turn}},data:{root:done?{kind:'tool-call',call:{name}}:{name}}})
const activity=(nodes=[],rest={})=>conversationLiveActivity({running:true,runningTurn:2,order:nodes.map((_,i)=>i),nodeStore:new Map(nodes.map((n,i)=>[i,n])),labelForNode:n=>'Working: '+n.data.root.name,...rest})
it('installs one reversible activity footer on both native conversation hosts',async()=>{
 const source=await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'),base=stripConversationLiveActivity(source),next=patchConversationLiveActivity(base)
 expect(patchConversationLiveActivity(next)).toBe(next);expect(stripConversationLiveActivity(next)).toBe(base)
 expect(next.match(/react.createElement\(ConversationLiveActivity,/g)).toHaveLength(2)
 expect(()=>stripConversationLiveActivity(next.replace('2.4s linear infinite','1s linear infinite'))).toThrow(/drifted/)
})
it('upgrades the exact installed calendar classifier and rejects changes elsewhere in the same layer',async()=>{
 const source=await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8')
 const current=patchConversationLiveActivity(source)
 const block=current.match(/\/\* ework:conversation-live-activity:v\d+ \*\/[\s\S]*?\/\* ework:conversation-live-activity:end \*\/\n/u)[0]
 for (const version of ['v9','v10']) {
  const prior=gunzipSync(await readFile(`test/fixtures/conversation-live-activity-${version}-before-calendar.txt.gz`)).toString('utf8')
  expect(prior).not.toBe(block)
  expect(patchConversationLiveActivity(current.replace(block,prior))).toBe(current)
  expect(()=>stripConversationLiveActivity(current.replace(block,prior.replace('2.4s linear infinite','1s linear infinite')))).toThrow('definition drifted')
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
 const source=await readFile('node_modules/@deepseek-ai/dsh-client-ui-conversation/lib/client.js','utf8'),next=patchConversationLiveActivity(source)
 const frozen=JSON.parse(await readFile('test/fixtures/conversation-live-activity-v2.json','utf8')).definition
 const compatible=transformWorkbenchConversationPresentation(next,true)
 const start=compatible.indexOf('/* ework:conversation-live-activity:v12 */'),end=compatible.indexOf('/* ework:conversation-live-activity:end */',start)+'/* ework:conversation-live-activity:end */'.length+1
 const previous=compatible.slice(0,start)+frozen+compatible.slice(end)
 expect(patchConversationLiveActivity(previous)).toBe(next)
 expect(()=>patchConversationLiveActivity(previous.replace('2.4s linear infinite','1s linear infinite'))).toThrow('definition drifted')
})

const request='请创建一个工作台，包含行情与公告'
const user=(text=request,turn=4,kind='user')=>({key:'prompt',kind,location:{turn:{turn}},data:{content:[{type:'text',text}],source:{kind:'user',clientMode:'research'}}})
const result=(key,name,root={},turn=4)=>({key,kind:'tool-call',location:{turn:{turn}},data:{root:{kind:'tool-result',call:{name,argsRaw:'{}'},...root}}})
const update=(nodes,props={})=>workbenchConversationUpdate({running:true,runningTurn:4,openState:'open',order:nodes.map(n=>n.key),nodeStore:new Map(nodes.map(n=>[n.key,n])),flow:nodes.map(n=>({kind:'node',key:n.key})),readText:parts=>parts.map(part=>part.text).join(''),...props})
const pending=(props={})=>({kind:'native-submitted-user',key:'submitted:r1',submission:{mode:'queue',initialImmediate:true,accepted:true,content:user().data.content,...props}})

it('distinguishes transport from host acknowledgement until the real run starts',()=>{
 const options={running:false,runningTurn:null}
 expect(activity([],{...options,flow:[pending()]})).toMatchObject({kind:'pending'})
 expect(activity([],{...options,flow:[pending({accepted:false})]})).toMatchObject({kind:'sending'})
 for(const state of [{initialImmediate:false},{mode:'steer'},{admitted:true}])
  expect(activity([],{...options,flow:[pending(state)]})).toBeNull()
 expect(update([],{...options,flow:[pending()]})).toBeNull()
})

it('reports actual source observations and verified plan acceptance without leaking payloads',()=>{
 const search=result('s','web_search'),old=result('old','web_fetch',{isError:true},3)
 const failure=result('failure','web_fetch',{isError:true,call:{name:'web_fetch',argsRaw:'{"url":"https://example.com?secret=123"}'}})
 const fetch=result('fetch','web_fetch',{meta:{statusCode:200,truncated:false},content:[{type:'text',text:'Fetched https://example.com/private (HTTP 200)\n\nactual source content'}]})
 const truncated=result('truncated','web_fetch',{meta:{statusCode:200,truncated:true},content:fetch.data.root.content})
 const plan=result('plan','research_workbench_create',{content:[{type:'text',text:'{"status":"accepted","planId":"id-1","panels":["private name","other"]}'}]})
 expect(update([user(),search,old])).toMatchObject({kind:'checked'})
 expect(update([user(),search,failure])).toMatchObject({kind:'sources',text:expect.stringMatching(/未能读取/)})
 expect(update([user(),fetch,truncated])).toMatchObject({kind:'sources',text:expect.stringMatching(/读取部分.*不完整/)})
 expect(update([user(),fetch])).toMatchObject({kind:'sources',text:expect.stringMatching(/已读取/)})
 expect(update([user(),{...tool('research_workbench_create',false,4),key:'creating-plan'}])).toMatchObject({kind:'submitting'})
 expect(update([user(),plan])).toMatchObject({kind:'submitted',text:expect.stringMatching(/已受理.*2 个组件/)})
 expect(update([user(),plan],{running:false,settledTurn:4})).toMatchObject({kind:'submitted'})
 expect(update([user(),plan],{running:false,settledTurn:5})).toBeNull()
 expect(update([user(),search],{running:false,settledTurn:4})).toBeNull()
 expect(update([user(),{...plan,data:{root:{...plan.data.root,isError:true}}}])).toMatchObject({kind:'plan-failed'})
 expect(update([user(),{...plan,data:{root:{...plan.data.root,content:[]}}}])).toBeNull()
 expect(JSON.stringify(update([user(),search,failure,fetch,plan]))).not.toMatch(/https|secret|private|id-1/)
})

it('distinguishes data queries from discovery calls and avoids a success claim for empty rows',()=>{
 const data=(operation,records)=>result('data','public_data_query',{call:{name:'public_data_query',argsRaw:JSON.stringify({operation})},content:[{type:'text',text:JSON.stringify({records})}]})
 expect(update([user(),data('catalog',[{value:1}])])).toMatchObject({kind:'checked'})
 expect(update([user(),data('query',[])])).toMatchObject({kind:'sources',text:expect.stringMatching(/未能读取/)})
 expect(update([user(),data('query',[{value:123456}])],{english:true})).toMatchObject({kind:'sources',text:expect.stringMatching(/Some source material was retrieved/)})
 expect(update([user(),data('query',[{value:123456}])]).text).not.toContain('123456')
})

it('groups adjacent webpage read failures and preserves each original activity record',()=>{
 const a=result('a','web_fetch',{isError:true,content:[{type:'text',text:'Error: The browser could not load readable webpage content. Open the URL in a research link component to inspect it.'}]}),b=result('b','web_fetch',{isError:true}),s=result('s','web_search'),c=result('c','web_fetch',{isError:true})
 expect(conversationToolFailureLabel(a.data.root)).toBe('网页读取失败，浏览器未取得可读内容')
 expect(conversationToolFailureLabel(b.data.root)).toBe('网页读取失败')
 expect(conversationToolFailureLabel(s.data.root)).toBeNull()
 expect(conversationActivityRecords([a,b,s,c]).map(group=>group.map(node=>node.key))).toEqual([['a','b'],['s'],['c']])
})


it.each(['conversation','research','spreadsheet','presentation','notes','image','knowledge','browser','trajectory'])('never fabricates a %s opening before the actual answer',mode=>{
 const message=user('生成一个期货衍生品研究工作台')
 message.data.source.clientMode=mode
 const step={key:'answer',kind:'assistant-step',location:{turn:{turn:4}},data:{blocks:[{kind:'reasoning',text:'private'}]}}
 expect(update([message])).toBeNull()
 expect(update([message,step])).toBeNull()
 step.data.blocks.push({kind:'text',text:'从时间看，'})
 expect(update([message,step])).toBeNull()
})

it('classifies invisible tool output from the live step without displaying partial arguments or private model data',()=>{
 const fresh=Date.now(),start=fresh-101000
 const stream={status:'running',lastActivityAt:fresh,blocks:[{kind:'reasoning',text:'private calculation'},{kind:'tool-call',name:'app_factory',argsRaw:'{"op":"save","html":"private filename'}]}
 const step={step:2,start:{time:start},data:new Map([['assistant-step',stream]])},timeline={turns:new Map([[2,{status:'open',steps:[step]}]])}
 expect(activity([],{timeline})).toEqual({kind:'preparing-tool',label:'正在生成应用草稿…',lastEventAt:fresh,startedAt:start})
 const {conversationReceiptTiming}=require('../scripts/lib/conversation-turn-receipt.mjs')
 expect(conversationReceiptTiming(activity([],{timeline}),fresh,false)).toBe('最近 15 秒内收到模型更新')
 expect(conversationReceiptTiming(activity([],{timeline}),fresh+101000,true)).toBe('Last update 1m 41s ago')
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
