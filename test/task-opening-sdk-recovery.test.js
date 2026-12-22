import {afterEach,expect,it,vi} from 'vitest'
import {appendFile,mkdtemp,readFile,writeFile,symlink,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createRequire} from 'node:module'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import LlmRuntime,{LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import ToolRuntime,{defineTool} from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import {apply as installRetry} from '@deepseek-ai/dsh-llm-retry'
import {registerModelTaskReplies} from '../packages/dsh-research-task-runtime/model-task-replies.js'
import {imageFactoryPrompt} from '../packages/dsh-research-task-runtime/image-factory-context.js'
import {registerImageGenerationTool,registerImageRegionDispatch} from '../packages/dsh-research-task-runtime/image-generation-tool.js'
import {registerFirstResponseEffort} from '../packages/dsh-research-task-runtime/first-response-effort.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {interruptedTaskContinueText,registerInterruptedTaskRecovery} from '../packages/dsh-research-task-runtime/interrupted-task-recovery.js'
import sample from './fixtures/task-opening-deepseek-public.json'
const require=createRequire(import.meta.url)
const {patchHumanSteeringYield}=require('../scripts/lib/human-steering-yield.mjs')
const {patchMemoryRequestContext}=require('../scripts/lib/memory-request-context.mjs')
const {patchFirstResponseEffort}=require('../scripts/lib/first-response-effort.mjs')
const {boundedTaskFindingStream,boundedTaskOpeningStream,publicTaskOpeningStream}=require('../scripts/lib/task-opening-stream.mjs')
const closing='已核对实际工作簿。'
const intro=sample.deltas.join('').split('\n\n')[0]
const marker='<｜｜DSML｜｜ calls>'
const tool={type:'tool-call',id:'inspect-sheet',name:'inspect_workbook',arguments:'{}'}
const close=()=>({type:'finish',reason:{kind:'stop'}})
function textStream(deltas) {
 return [{type:'block-start',index:0,blockType:'text'},...deltas.map(text=>({type:'text-delta',index:0,text})),
  {type:'block-end',index:0,block:{type:'text',text:deltas.join('')}},close()]
}
const callStream=()=>[{type:'block-start',index:0,blockType:'tool-call'},{type:'block-end',index:0,block:tool},{type:'finish',reason:{kind:'tool-calls'}}]
const cleanup=[]
afterEach(async()=>{for(const dispose of cleanup.splice(0).reverse())await dispose()})
async function fullTurn(prompt,produce, toolName = 'inspect_workbook', {mode = 'spreadsheet', configure, followup, inputModalities, patchLoop = source => source} = {}) {
 const folder=await mkdtemp(join(tmpdir(),'sherlock-opening-sdk-'))
 cleanup.push(()=>rm(folder,{force:true,recursive:true}))
 await symlink(join(process.cwd(),'node_modules'),join(folder,'node_modules'),'dir')
 const vendor=await readFile('node_modules/@deepseek-ai/dsh-agent-loop/lib/index.js','utf8')
 const prior=patchHumanSteeringYield(patchMemoryRequestContext(vendor))
 const upgraded=patchFirstResponseEffort(prior)
 expect(patchFirstResponseEffort(patchHumanSteeringYield(upgraded))===upgraded).toBe(true)
 const modulePath=join(folder,'loop.mjs')
 await writeFile(modulePath,patchLoop(upgraded))
 const {default:AgentLoop}=await import(pathToFileURL(modulePath).href)
 const ctx=new Context(),requests=[],actions=[],errors=[]
 new SessionStore(ctx);new AgentRegistry(ctx);new LlmRuntime(ctx);new SystemPrompt(ctx,{})
 new ToolRuntime(ctx);new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1})
 cleanup.push(()=>ctx.fiber.dispose())
 ctx.on('agent/error',({error})=>errors.push(error.message))
 if(toolName)ctx.tools.register(defineTool({name:toolName,description:'读取工作表',parameters:{},
  output:{schema:{type:'string'},render:(_args,data)=>[{type:'text',text:data}]},
  execute:async()=>{actions.push(toolName);return '工作表包含真实观测日。'}}))
 registerFirstResponseEffort(ctx);registerModelTaskReplies(ctx)
 configure?.(ctx,folder)
 class Adapter extends LlmAdapter {
  async resolveModel(provider,id){return {provider,id,name:id,defaultMaxTokens:1000,inputModalities}}
  async *stream(req){requests.push(req);yield*produce(requests.length,req)}
 }
 ctx.llm.registerAdapter(['fixture'],new Adapter())
 const {agent}=await ctx.agents.create({sessionId:'native-task-opening',agentOptions:{provider:'fixture',model:'selected',maxTokens:1000}})
 agent.followup(createUserMessage({source:{kind:'user',clientMode:mode},content:Array.isArray(prompt)?prompt:[{type:'text',text:prompt}]}))
 await agent.whenIdle()
 if(followup){
  agent.followup(createUserMessage({source:{kind:'user',clientMode:mode},content:[{type:'text',text:followup}]}))
  await agent.whenIdle()
 }
 return {events:agent.session.events, requests, actions, errors}
}
const endOf=events=>events.findLast(e=>e.type==='turn/end').data.reason
const publicChunks=events=>events.filter(e=>e.type==='assistant/chunk'&&e.data.chunk.type==='text-delta').map(e=>e.data.chunk.text).join('')

it('continues an oversized research conversation from its original ticket, checklist and actual saved file',async()=>{
 const resume=interruptedTaskContinueText.zh
 const bulkResult='长工具结果'.repeat(1_350)
 const prompt='调查工单 RISK-741，保留证据文件，然后核对剩余的回归范围。'
 const saved='保留的 RISK-741 证据：已确认网关拒绝的是下一步请求。'
 const todos=[{content:'保存拒绝证据',status:'completed'},{content:'核对剩余的回归范围',status:'pending'}]
 let evidencePath, phase=0, resumed=false
 const toolCall=(name,args,id)=>[{type:'block-start',index:0,blockType:'tool-call'},
  {type:'block-end',index:0,block:{type:'tool-call',name,id,arguments:JSON.stringify(args)}},
  {type:'finish',reason:{kind:'tool-calls'}}]
 const usage=({messages})=>Buffer.byteLength(JSON.stringify(messages))
 const {events,requests}=await fullTurn(prompt,(_n,req)=>{
  if(usage(req)>100_000)return [{type:'finish',reason:{kind:'error',failure:{code:'CONTEXT_WINDOW_EXCEEDED',message:'fixture rejected the oversized request'}}}]
  if(!req.tools?.some(tool=>tool.name==='write'))return textStream(['我先整理已查到的拒绝证据。'])
  const transcript=JSON.stringify(req.messages)
  if(transcript.includes(resume)){
   if(!resumed){
    for(const detail of [prompt,evidencePath,todos[0].content,todos[1].content])expect(transcript).toContain(detail)
    resumed=true
    return toolCall('read_evidence',{file_path:evidencePath},'inspect-evidence')
   }
   expect(transcript).toContain(saved)
   return textStream(['已接续 RISK-741 并核对剩余的回归范围。'])
  }
  phase++
  if(phase===1)return toolCall('todo_write',{},'save-todos')
  if(phase===2)return toolCall('write',{file_path:evidencePath},'save-evidence')
  return toolCall('read_bulk',{},'large-tool-result-'+phase)
 },'inspect_workbook',{mode:'research',followup:resume,configure(ctx,folder){
  registerInterruptedTaskRecovery(ctx)
  evidencePath=join(folder,'ticket-evidence.md')
  const register=(name,execute)=>ctx.tools.register(defineTool({
   name,description:name,parameters:['write','read_evidence'].includes(name)
    ?{file_path:{type:'string',required:true}}:{},
   output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},execute
  }))
  register('todo_write',(_args,{agent})=>{agent.session.append('todo/write',{todos});return 'saved'})
  register('write',async({file_path})=>{
   expect(file_path).toBe(evidencePath)
   await writeFile(file_path,saved)
   return `<path>${file_path}</path>\n<type>file</type>\n<content>\nCreated file\n</content>`
  })
  register('read_bulk',async()=>bulkResult)
  register('read_evidence',({file_path})=>readFile(file_path,'utf8'))
 }})
 const ends=events.filter(event=>event.type==='turn/end').map(event=>event.data.reason)
 expect(events.find(event=>event.type==='todo/write'),
  JSON.stringify(events.filter(event=>event.type==='tool/result'&&event.data.error).map(event=>event.data.error))).toMatchObject({data:{todos}})
 expect(ends[0]).toMatchObject({kind:'error',error:{code:'CONTEXT_WINDOW_EXCEEDED'}})
 const rejected=requests.findIndex(request=>usage(request)>100_000)
 expect(rejected).toBeGreaterThanOrEqual(6)
 expect(usage(requests[rejected+1])).toBeLessThan(16_000)
 expect(ends.at(-1)).toEqual({kind:'completed'})
 expect(events.filter(event=>event.type==='tool/call'&&event.data.name!=='read_bulk').map(event=>event.data.name)).toEqual([
  'todo_write','write','read_evidence'
 ])
})

it('recovers the original task and its steering after a legacy empty continuation', async()=>{
 const human=(id,text,clientMode='research')=>({
  type:'user/message',data:{role:'user',id,source:{kind:'user',clientMode},content:[{type:'text',text}]}
 })
 const boundary=(type,turn,reason)=>({type:'turn/'+type,data:{turn,reason}})
 const failure={kind:'error',error:{code:'INVALID_REQUEST'}}
 const original=human('original','查工单 RISK-42。')
 const resume=human('resume',interruptedTaskContinueText.en)
 const events=[
  boundary('start',1),human('unrelated','关闭已完成的工单 OTHER-20。'),boundary('end',1,{kind:'completed'}),
  boundary('start',2),original,human('steering','补充：只核对周报。'),boundary('end',2,failure),
  boundary('start',3),human('legacy-resume','继续'),boundary('end',3,{kind:'completed'}),
  boundary('start',4),resume,human('new-steering','另外给出证据页码。')
 ]
 let recover
 registerInterruptedTaskRecovery({on:(_event,handler)=>{recover=handler}})
 const request={messages:[original.data,resume.data,events.at(-1).data]}
 const run=()=>recover({agent:{session:{events}},turn:4},()=>request)
 const recovered=await run()
 expect(recovered.messages[0].content[0].text).toContain('查工单 RISK-42。')
 expect(recovered.messages[0].content[0].text).toContain('只核对周报。')
 expect(recovered.messages[0].content[0].text).not.toContain('OTHER-20')
 expect(recovered.messages[1]).toBe(events.at(-1).data)
 original.data.source.clientMode='spreadsheet'
 expect(await run()).toBe(request)
 original.data.source.clientMode='research'
 failure.error.code='AI_QUOTA_WEEK'
 expect(await run()).toBe(request)
})

it('preserves exact active task facts when native compaction lands a lossy summary', async()=>{
 const original={id:'original',role:'user',source:{kind:'user'},content:[{type:'text',text:'核对工单 RISK-741 的回归边界。'}]}
 const summary={id:'summary',role:'user',source:{kind:'plugin',plugin:'compact',compactionId:'cmp-1'},
  content:[{type:'text',text:'Investigate the remaining boundary.'}]}
 const result={role:'tool',source:{kind:'tool',callId:'save'},content:[{type:'tool-result',toolCallId:'save',isError:false,content:[]}]}
 const events=[
  {type:'turn/start',seq:1,data:{turn:1}},
  {type:'user/message',seq:2,data:original},
  {type:'todo/write',seq:3,data:{todos:[{status:'pending',content:'核对网关回归'}]}},
  {type:'tool/call',seq:4,data:{turn:1,callId:'save',name:'write',arguments:{file_path:'evidence.md'}}},
  {type:'tool/result',seq:5,data:{turn:1,message:result}},
  {type:'compaction/start',seq:6,data:{turn:1,compactionId:'cmp-1'}},
  {type:'compaction/summary',seq:7,data:{compactionId:'cmp-1',shadowedSeqs:[2,4,5]}},
  {type:'user/message',seq:8,data:summary},
  {type:'compaction/end',seq:9,data:{turn:1,compactionId:'cmp-1'}}
 ]
 let project
 registerInterruptedTaskRecovery({on:(_event,handler)=>{project=handler}})
 const run=messages=>project({agent:{session:{events}},turn:1},()=>({messages}))
 const pending={id:'latest',role:'user',source:{kind:'plugin',plugin:'test'},content:[{type:'text',text:'Continue.'}]}
 const projected=await run([summary,pending])
 expect(projected.messages).toHaveLength(3)
 expect(projected.messages.slice(0,2)).toEqual([summary,pending])
 const facts=projected.messages[2].content[0].text
 expect(facts).toContain('RISK-741')
 expect(facts).toContain('evidence.md')
 expect(facts).toContain('核对网关回归')
 expect((await run([original,pending])).messages).toEqual([original,pending])
})

it.each([true,false])('retries interrupted model requests in the native turn without repeating a completed tool: %s',async succeeds=>{
 const {patchModelReconnect}=require('../scripts/lib/model-reconnect.mjs')
 const interruptions=['HOSTED_AI_UPSTREAM_BEFORE_OUTPUT','TIMEOUT','HOSTED_AI_UPSTREAM_TIMEOUT','STREAM_CLOSED','HOSTED_AI_STREAM_INTERRUPTED','TRANSPORT']
 const {events,requests,actions}=await fullTurn('调用 inspect_workbook 一次，然后报告结果。',n=>{
  if(n===1)return callStream()
  if(n===7&&succeeds)return textStream([closing])
  return [{type:'finish',reason:{kind:'error',failure:{code:interruptions[(n-2)%interruptions.length],message:'Connection lost'}}}]
 },'inspect_workbook',{mode:'conversation',configure:ctx=>installRetry(ctx),patchLoop:source=>
  patchModelReconnect(source).replace('initialDelayMs: 500, maxDelayMs: 5000','initialDelayMs: 1, maxDelayMs: 1')})
 expect(actions).toEqual(['inspect_workbook'])
 expect(requests).toHaveLength(7)
 const retries=events.filter(event=>event.type==='llm/retry').map(event=>event.data)
 expect(retries.map(({retry,maxRetries})=>[retry,maxRetries])).toEqual([[1,5],[2,5],[3,5],[4,5],[5,5]])
 expect(new Set(retries.map(({turn,step,retryId})=>JSON.stringify([turn,step,retryId]))).size).toBe(1)
 expect(events.filter(event=>event.type==='llm/retry-started')).toHaveLength(5)
 expect(endOf(events)).toMatchObject(succeeds?{kind:'completed'}:{kind:'error',error:{code:'MODEL_RECONNECT_EXHAUSTED'}})
})

it('keeps a completed shell write visible when continuing after model reconnect exhaustion', async () => {
 const {patchModelReconnect}=require('../scripts/lib/model-reconnect.mjs')
 const resume=interruptedTaskContinueText.zh
 const command='echo saved-once >> reconnect-marker.txt'
 const args={command,description:'保存断线测试的阶段结果'}
 const call={type:'tool-call',id:'save-marker',name:'bash',arguments:JSON.stringify(args)}
 const write=()=>[{type:'block-start',index:0,blockType:'tool-call'},
  {type:'block-end',index:0,block:call},{type:'finish',reason:{kind:'tool-calls'}}]
 let markerPath, continued=false, receipt
 const {events}=await fullTurn('保存一条验收记录，再汇报剩余工作。',(n,request)=>{
  const current=JSON.stringify(request.messages)
  if(current.includes(resume)){
   if(!request.tools?.some(tool=>tool.name==='bash'))return textStream(['我先核对上一轮的保存状态。'])
   receipt=request.messages[0].content?.find(block=>block.type==='text' && block.text.includes('已返回成功回执的终端命令'))
   if(continued || receipt?.text.includes(command))return textStream(['保留已保存的结果，继续汇报。'])
   continued=true
   return write()
  }
  if(n===1)return write()
  return [{type:'finish',reason:{kind:'error',failure:{code:'HOSTED_AI_UPSTREAM_TIMEOUT',message:'Connection lost'}}}]
 },null,{mode:'conversation',followup:resume,patchLoop:source=>
  patchModelReconnect(source).replace('initialDelayMs: 500, maxDelayMs: 5000','initialDelayMs: 1, maxDelayMs: 1'),
  configure(ctx,folder){
   installRetry(ctx)
   registerInterruptedTaskRecovery(ctx)
   markerPath=join(folder,'reconnect-marker.txt')
   ctx.tools.register(defineTool({name:'bash',description:'Shell command',parameters:{
    command:{type:'string',required:true},description:{type:'string',required:true}},
    output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},
    execute:async()=>{await appendFile(markerPath,'saved-once\n');return '阶段结果已写入。'}}))
  }})
 const ends=events.filter(event=>event.type==='turn/end').map(event=>event.data.reason)
 expect(ends[0]).toMatchObject({kind:'error',error:{code:'MODEL_RECONNECT_EXHAUSTED'}})
 expect(ends.at(-1)).toEqual({kind:'completed'})
 expect(receipt?.text).toContain(command)
 expect(await readFile(markerPath,'utf8')).toBe('saved-once\n')
})

it.each(['AI_QUOTA_FIVE_HOUR','AUTH','HOSTED_AI_DUPLICATE'])('does not reconnect an ineligible %s failure',async code=>{
 const {patchModelReconnect}=require('../scripts/lib/model-reconnect.mjs')
 const {events,requests}=await fullTurn('回答连通性测试。',()=>[
  {type:'finish',reason:{kind:'error',failure:{code,message:'Provider rejected the call'}}}
 ],null,{mode:'conversation',configure:ctx=>installRetry(ctx),patchLoop:patchModelReconnect})
 expect(requests).toHaveLength(1)
 expect(events.some(event=>event.type==='llm/retry')).toBe(false)
 expect(endOf(events)).toMatchObject({kind:'error',error:{code}})
})

function updateRuntimeContextAfterReply(ctx) {
 ctx.systemPrompt.context({name:'fixture:source-guidance',order:150,text:({agent})=>
  agent.session.events.some(event=>event.type==='assistant/message') ? '当前应用的数据来源已就绪。' : ''})
}

it.each([
 ['请用 Markdown 小标题“跨应用工作”开头，接着用两段具体中文说明，举一个从研究看板切到表格再到演示的例子。不要调用工具，直接回答。',
  '## 跨应用工作\n\n在研究看板汇总行情，根据筛选结果确定要对比的产品。\n\n将结果整理到表格计算变化，再把结论放进演示。'],
 ['P1-09 修复签名版复测。只回复一个 Markdown 二级标题“跨应用工作”，下一行写 P1_09_SIGNED_SINGLE_RETURN，不调用工具，也不要生成其他内容。',
  '## 跨应用工作\nP1_09_SIGNED_SINGLE_RETURN'],
 ['请用 Markdown 小标题“跨应用工作”开头，举一个从研究看板切到表格的例子。不使用工具，直接回答。',
  '## 跨应用工作\n\n先在研究看板选定标的，再把行情填入表格。'],
])('delivers one complete Markdown answer for the no-tools request %s', async(prompt,answer)=>{
 const {events,requests,actions,errors}=await fullTurn(prompt,n=>textStream([n===1?answer:'已收到新的运行环境信息。']),
  'public_data_query',{mode:'conversation',configure(ctx){
   registerConversationComponentsPolicy(ctx)
   updateRuntimeContextAfterReply(ctx)
  }})
 expect(errors).toEqual([])
 expect(requests).toHaveLength(1)
 expect(requests[0].tools ?? []).toEqual([])
 expect(actions).toEqual([])
 expect(events.filter(event=>event.type==='step/start')).toHaveLength(1)
 expect(events.filter(event=>event.type==='assistant/message')).toHaveLength(1)
 expect(publicChunks(events)).toBe(answer)
 expect(endOf(events)).toEqual({kind:'completed'})
})

it('retains a changed runtime snapshot and resumes an actual document task after its opening', async()=>{
 const prompt='请先核对这张表的日期，再逐行列出使用了休市日的公式。'
 const {events,requests,actions,errors}=await fullTurn(prompt,(n)=>[
  textStream(['我先核对日期，再按实际工作簿检查公式。']),callStream(),textStream([closing])
 ][n-1], 'inspect_workbook', {configure:updateRuntimeContextAfterReply})
 expect(errors).toEqual([])
 expect(requests).toHaveLength(3)
 expect(requests[1].tools.map(tool=>tool.name)).toContain('inspect_workbook')
 expect(requests[1].messages).toContainEqual(expect.objectContaining({source:expect.objectContaining({
  kind:'plugin',plugin:'@deepseek-ai/dsh-system-prompt'
 })}))
 expect(requests[1].messages.at(-1).source).toMatchObject({kind:'plugin',plugin:'dsh-research-task-runtime',form:'instructions'})
 expect(events.filter(event=>event.type==='user/message'&&event.data.source.plugin==='@deepseek-ai/dsh-system-prompt')).toHaveLength(1)
 expect(actions).toEqual(['inspect_workbook'])
 expect(endOf(events)).toEqual({kind:'completed'})
})
it('publishes a concrete finding from an admitted read before continuing a repair on the original model and toolset',async()=>{
 const prompt='先核对这张表的日期，再修复明细表引用了休市日的问题，最后验证公式。'
 const finding='表中只有实际观测日，我在核对明细公式是否引用了休市日。'
 const {events,requests,actions,errors}=await fullTurn(prompt,(_n,req)=>{
   if (req.system.includes('本次实际观察')) {
     const data=JSON.parse(req.messages[0].content[0].text)
     expect(data.task).toContain('休市日')
     expect(data.evidence).toBe('工作表包含真实观测日。')
     expect(req.tools??[]).toEqual([])
     return textStream([finding])
   }
   if (!req.tools?.length) return textStream(['我先看明细表的日期引用。'])
   return req.messages.some(m=>m.source?.kind==='tool') ? textStream([closing]) : callStream()
 })
 expect(errors).toEqual([]);expect(endOf(events).kind).toBe('completed')
 expect(actions).toEqual(['inspect_workbook'])
 expect(publicChunks(events)).toContain(finding+closing)
 expect(requests.map(req=>req.maxTokens)).toEqual([384,1000,384,1000])
 expect(requests.every(req=>req.model==='selected')).toBe(true)
 expect(requests.every(req=>req.system.startsWith('You are EWork Odyssey Agent.'))).toBe(true)
 expect(requests.at(-1).messages.some(m=>m.source?.callId==='inspect-sheet')).toBe(true)
 expect(requests.at(-1).tools.map(t=>t.name)).toContain('inspect_workbook')
})
it.each([false,true])('sends both native poster tool receipts directly to the next execution step (background failed: %s)',async failed=>{
 const id='2d7baf9c-6cf8-44aa-bd7f-644ea3c08bdb'
 const prompt=imageFactoryPrompt('把海报改成中秋祝福主题，替换底图并更新标题。',{
  id,operation:'layer',size:'1024x1536',width:800,height:1000,title:'节日海报',internalReference:true,wholeCanvas:true,
  targetLayers:[{key:1,kind:'image',label:'底图',description:'山水'},{key:2,kind:'text',label:'标题',description:'旧标题'}],
 })
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=','base64')
 const source={attachmentId:'poster-source',mediaType:'image/png',width:1,height:1,bytes:png.length}
 const generated={...source,attachmentId:'poster-generated'}
 const now=Date.now.bind(Date)
 let elapsed=0
 const clock=vi.spyOn(Date,'now').mockImplementation(()=>now()+elapsed)
 cleanup.push(()=>clock.mockRestore())
 const generate=vi.fn(async()=>{
  // The native milestone gate consults wall time after the tools finish.
  elapsed=190_000
  if(failed)throw Error('离线底图服务暂不可用')
  return {data:png,mediaType:'image/png'}
 })
 const calls=(items)=>[...items.flatMap(([id,name,args],index)=>[
  {type:'block-start',index,blockType:'tool-call'},
  {type:'block-end',index,block:{type:'tool-call',id,name,arguments:JSON.stringify(args)}},
 ]),{type:'finish',reason:{kind:'tool-calls'}}]
 const closing=failed?'底图服务暂不可用，已保留原图并更新标题。':'底图和标题均已更新。'
 const content=[{type:'text',text:prompt},{type:'image',attachment:source}]
 const {events,requests,errors}=await fullTurn(content,(n,req)=>{
  if(!req.tools?.length)return textStream(['已收到阶段回执。'])
  if(n===1)return calls([['background','image_generate',{prompt:'中秋明月山水底图',layer_target:1}],
   ['headline','image_edit_layer',{target:2,text:'月满中秋'}]])
  if(failed&&!req.messages.some(m=>m.source.callId==='headline-color'))return calls([
   ['headline-color','image_edit_layer',{target:2,color:'#efcf75'}],
  ])
  return textStream([closing])
 },null,{mode:'image',inputModalities:['text','image'],configure(ctx){
  ctx.provide('attachments',{imageLimits:{maxImageBytes:20*1024*1024},
   readImage:async ref=>({ref,data:png}),saveImage:async()=>generated})
  cleanup.push(registerImageGenerationTool(ctx,{hosted:{available:()=>true,models:[{id:'test-poster'}],generate}}))
 }})
 expect(errors).toEqual([])
 expect(endOf(events)).toEqual({kind:'completed'})
 expect(generate).toHaveBeenCalledTimes(1)
 expect(requests.map(req=>req.tools?.map(tool=>tool.name).sort())).toEqual(
  Array.from({length:failed?3:2},()=>['image_edit_layer','image_generate']))
 const executions=events.filter(event=>event.type==='tool/call').map(event=>[event.data.step,event.data.name])
 expect(executions).toEqual([[1,'image_generate'],[1,'image_edit_layer'],...(failed?[[2,'image_edit_layer']]:[])])
 const [imageResult,textResult]=requests[1].messages.filter(m=>m.source.kind==='tool').map(m=>m.content[0])
 expect(imageResult).toMatchObject({toolCallId:'background',isError:failed})
 if(failed)expect(imageResult.content[0].text).toContain('图片生成连接失败')
 else {
  expect(JSON.parse(imageResult.content[0].text)).toMatchObject({kind:'odyssey-image-generation',ok:true,factory:{id,layerTarget:1}})
  expect(imageResult.content[1]).toMatchObject({type:'image',attachment:{attachmentId:generated.attachmentId}})
 }
 expect(textResult).toMatchObject({toolCallId:'headline',isError:false})
 expect(JSON.parse(textResult.content[0].text)).toMatchObject({kind:'odyssey-image-layer-edit',id,target:2,patch:{text:'月满中秋'}})
 expect(publicChunks(events)).toContain(closing)
})

it('drops a partial optional finding at its deadline and respects user cancellation',async()=>{
 const signal=new AbortController()
 const idle={async *stream(req){
   yield* textStream(['未完成的一句']).slice(0,2)
   await new Promise(resolve=>req.signal.addEventListener('abort',resolve,{once:true}))
   req.signal.throwIfAborted()
 }}
 const collect=async (controller,timeout)=>{
   const chunks=[]
   try {
     for await(const c of boundedTaskFindingStream(idle,undefined,{model:'selected'},controller.signal,x=>x,x=>x,timeout)) chunks.push(c)
   } finally {expect(chunks).toEqual([])}
 }
 await expect(collect(signal,10)).rejects.toThrow()
 const cancelled=collect(signal,10000)
 signal.abort(new Error('user stopped'))
 await expect(cancelled).rejects.toThrow('user stopped')
})
it('replays the public DeepSeek wire chunks through the actual steering-enabled SDK and executes the next model step',async()=>{
 const {events,requests,actions,errors}=await fullTurn(sample.request,n=>[textStream(sample.deltas),callStream(),textStream([closing])][n-1])
 expect(errors).toEqual([]);expect(endOf(events)).toEqual({kind:'completed'});expect(requests).toHaveLength(3)
 expect(requests[0].tools??[]).toEqual([]);expect(requests[1].tools.map(t=>t.name)).toContain('inspect_workbook')
 expect(actions).toEqual(['inspect_workbook']);expect(events.filter(e=>e.type==='tool/call').map(e=>e.data.name)).toEqual(actions)
 expect(events.filter(e=>e.type==='tool/result')).toHaveLength(1)
 expect(publicChunks(events)).toContain(intro);expect(publicChunks(events)).toContain(closing)
 expect(JSON.stringify(events.filter(e=>['assistant/chunk','assistant/message'].includes(e.type)))).not.toMatch(/DSML|pwd && ls/)
 expect(requests[2].messages.some(msg=>msg.source?.kind==='tool' && msg.source.callId==='inspect-sheet')).toBe(true)
 expect(requests.map(req=>req.maxTokens)).toEqual([384,1000,1000])
})
it('passes a normal user-requested protocol example unchanged in one ordinary reply',async()=>{
 const example='字面示例\n'+sample.deltas.join('').split('\n\n')[1]
 const {events,requests,errors}=await fullTurn('请解释这段工具协议的格式，用示例回答。',()=>textStream([example]))
 expect(requests).toHaveLength(1);expect(errors).toEqual([]);expect(endOf(events).kind).toBe('completed');expect(publicChunks(events)).toBe(example)
})
const editRequest = '请把稿件改得更通顺，去掉难懂的句子。'
const editIntro = '我先通读全文，再用平实的说法改写。'
const filePath = '/example/案例稿件.md'
const readCall = {type:'tool-call',id:'read-1',name:'read',arguments:JSON.stringify({file_path:filePath})}
const readStream = () => callStream().map(chunk => chunk.block ? {...chunk,block:readCall} : chunk)
const leak = '<｜｜DSML｜｜ calls><｜｜DSML｜｜ invoke name="read"><｜｜DSML｜｜ parameter name="file_path" string="true">'+filePath+'</｜｜DSML｜｜ parameter></｜｜DSML｜｜ invoke></｜｜DSML｜｜ calls>'
it.each([leak, leak.replaceAll('｜｜','| |')])('recovers a serialized read in an ordinary editing turn using only a native tool receipt', async wire => {
 const {events,requests,actions,errors}=await fullTurn(editRequest,n=>[
  textStream([...editIntro+'\n\n'+wire]),readStream(),textStream([closing])
 ][n-1],'read')
 expect(errors).toEqual([]); expect(endOf(events).kind).toBe('completed')
 expect(actions).toEqual(['read']); expect(requests).toHaveLength(3)
 expect(requests[1].tools.map(t=>t.name)).toContain('read')
 expect(requests[1].system).toContain('structured tool calls')
 expect(requests[1].messages.at(-1).role).toBe('user')
 expect(requests[2].messages.some(m=>m.source?.callId==='read-1')).toBe(true)
 expect(publicChunks(events)).toBe(editIntro+'\n\n'+closing)
 expect(JSON.stringify(events.filter(e=>e.type.startsWith('assistant/')))).not.toContain('DSML')
})
it('limits recovery when the model keeps printing a call and never executes its text arguments',async()=>{
 const {events,requests,actions}=await fullTurn(editRequest,()=>textStream([leak]),'read')
 expect(requests).toHaveLength(2); expect(actions).toEqual([])
 expect(endOf(events).kind).toBe('error'); expect(publicChunks(events)).toBe('')
})
it('uses an existing structured call only once when the same stream also contains a textual envelope',async()=>{
 const {requests,actions,events}=await fullTurn(editRequest,n=>n===1?[
  ...textStream([editIntro+'\n'+leak]).slice(0,-1),
  ...readStream().map(e=>e.index===0?{...e,index:1}:e)
 ]:textStream([closing]),'read')
 expect(requests).toHaveLength(2); expect(actions).toEqual(['read'])
 expect(publicChunks(events)).toBe(editIntro+'\n'+closing)
})
it('continues after an opening stream error and keeps the actual execution error on the correct step',async()=>{
 const {events,requests,errors}=await fullTurn(sample.request,n=>{if(n===1)throw Error('opening transport error');return [{type:'finish',reason:{kind:'error',failure:{code:'UPSTREAM',message:'execution transport error'}}}]})
 expect(requests).toHaveLength(2);expect(errors.join(' ')).toContain('execution transport error')
 expect(endOf(events)).toMatchObject({kind:'error',error:{message:'execution transport error'}})
})
it('protects partial markers without swallowing Markdown examples or unrelated inline syntax',async()=>{
 const prefix='说明\n```xml\n'+marker+'\n```\n> '+marker+'\n句内 '+marker+'\n    '+marker+'\n'
 const text=prefix+sample.deltas.join('').split('\n\n')[1]
 const filter=async wire=>{const chunks=[];for await(const chunk of publicTaskOpeningStream(wire))chunks.push(chunk);return chunks}
 const safe=await filter(textStream([...text]))
 expect(safe.filter(c=>c.type==='text-delta').map(c=>c.text).join('')).toBe(prefix)
 expect(safe.find(c=>c.type==='block-end').block.text).toBe(prefix)
 const snapshot=await filter([{type:'block-end',index:4,block:{type:'text',text}},...callStream(),{...close(),replayState:{unredacted:text}}])
 expect(snapshot.find(c=>c.type==='block-end').block.text).toBe(prefix)
 expect(snapshot.at(-1)).not.toHaveProperty('replayState')
 expect(snapshot.some(c=>c.block?.type==='tool-call')).toBe(false)
 const crossed=await filter([{type:'text-delta',index:0,text:'首句。\n'+marker},{type:'text-delta',index:1,text:'private-parameters'},{type:'block-end',index:1,block:{type:'text',text:'private-parameters'}},close()])
 expect(JSON.stringify(crossed)).not.toContain('private-parameters')
 const truncated=await filter([{type:'text-delta',index:0,text:'首句。\n<｜｜DSML｜｜ ca'},close()])
 expect(truncated.filter(c=>c.type==='text-delta').map(c=>c.text).join('')).toBe('首句。\n')
})

it('filters the hosted workbook opening’s paired ASCII controls from every split without hiding quoted protocol examples',async()=>{
 const begin='<|tool_call_start|>bash<|tool_call_end|>'
 const arg='<|tool_call_argument_start|>{"cmd": "ls -la && find . -maxdepth 2 -type f", "workdir": "/workspace", "timeout": 10000}<|tool_call_argument_end|>'
 const prefix='我先定位并打开工作簿，核对 2024 年 12 月美债曲线所在的表头与日期范围，再在 F、G 列写入可复算的基点利差公式。\n\n'
 const wire=prefix+begin+'\n'+arg+'\n'+begin+'\n'+arg
 const project=async deltas=>{
  const response=[]
  for await(const event of publicTaskOpeningStream(textStream(deltas)))response.push(event)
  return [response.filter(e=>e.type==='text-delta').map(e=>e.text).join(''),response.find(e=>e.type==='block-end').block.text]
 }
 for(let split=0;split<=wire.length;split++) expect(await project([wire.slice(0,split),wire.slice(split)])).toEqual([prefix,prefix])
 expect(await project([...wire])).toEqual([prefix,prefix])
 expect(await project([prefix+begin+'\n<|tool_call_argument_s'])).toEqual([prefix,prefix])
 expect(await project([prefix+'<|tool_call_sta'])).toEqual([prefix,prefix])
 const examples=['三反引号内的示例', '```text',begin,arg,'```','> '+begin,'句内 '+begin,'    '+begin,begin,'这是标记举例。'].join('\n')
 expect(await project([...examples])).toEqual([examples,examples])
})

it('honors a smaller explicit output budget and explicit reasoning setting without rebinding the prepared adapter',async()=>{
 const request={maxTokens:128,reasoningEffort:'high'},calls=[]
 const prepared={stream:wire=>{calls.push(wire);return textStream(['已确认目标。'])}}
 const llm={prepareCall:()=>{throw Error('the original prepared call already has the right budget')}}
 const chunks=[]
 for await(const chunk of boundedTaskOpeningStream(llm,prepared,request,new AbortController().signal,x=>x,x=>x))chunks.push(chunk)
 expect(calls).toEqual([request]);expect(calls[0]).toBe(request);expect(chunks.at(-1).reason.kind).toBe('stop')
})

it.each([
 ['ework-ark','deepseek-v4.1-flash',16384,1024],['ework-ark','deepseek-v4.1-flash',256,256],
 ['ework-ark','kimi-k3.1-pro',65536,1024],['ework-ark','kimi-k3.1-pro',128,128],
 ['ework-ark','other-model',16384,384],['other-provider','deepseek-v4.1-flash',4096,384],
])('caps %s/%s with a %i session limit and omits private opening blocks',async(provider,model,limit,expected)=>{
 const request={provider,model,maxTokens:limit,reasoningEffort:'high'},wire=[]
 const stream=options=>{
  wire.push(options)
  return [{type:'block-start',index:0,blockType:'reasoning'},{type:'reasoning-delta',index:0,text:'private deliberation'},
   {type:'block-end',index:0,block:{type:'reasoning',text:'private deliberation'}},
   ...textStream(['我先核对披露日期。']).map(c=>c.index===0?{...c,index:1}:c).slice(0,-1),
   {...close(),replayState:{reasoning:'private deliberation'}}]
 }
 const prepared={config:request,stream}
 const llm={prepareCall:async config=>({config,stream})}
 const chunks=[]
 for await(const chunk of boundedTaskOpeningStream(llm,prepared,request,new AbortController().signal,x=>x,x=>x))chunks.push(chunk)
 expect(wire).toHaveLength(1)
 expect(wire[0]).toMatchObject({...request,maxTokens:expected})
 expect(chunks.filter(c=>c.type==='text-delta').map(c=>c.text).join('')).toBe('我先核对披露日期。')
 expect(JSON.stringify(chunks)).not.toMatch(/private deliberation|reasoning|replayState/)
 expect(request.maxTokens).toBe(limit)
})

it('recovers once from a real reasoning-only opening limit without double counting public text or losing usage',async()=>{
 const route={provider:'ework-ark',model:'deepseek-v4.1-flash',maxTokens:16384,reasoningEffort:'high'}
 const budgets=[]
 const llm={prepareCall:async config=>({config,stream:()=>{
  budgets.push(config.maxTokens)
  if (budgets.length===1) return [{type:'block-start',index:0,blockType:'reasoning'},
   {type:'block-end',index:0,block:{type:'reasoning',text:'private'}},{type:'usage',usage:{inputTokens:257,outputTokens:1024}},
   {type:'finish',reason:{kind:'max-tokens'}}]
  return [...textStream(['我先核对两个交易日的曲线。']).slice(0,-1),{type:'usage',usage:{inputTokens:257,outputTokens:350}},close()]
 }})}
 const chunks=[]
 for await(const chunk of boundedTaskOpeningStream(llm,{config:route},route,new AbortController().signal,x=>x,x=>x))chunks.push(chunk)
 expect(budgets).toEqual([1024,2048]);expect(chunks.filter(c=>c.type==='finish')).toHaveLength(1)
 expect(chunks.at(-2)).toEqual({type:'usage',usage:{inputTokens:514,outputTokens:1374}})
 expect(chunks.filter(c=>c.type==='text-delta').map(c=>c.text)).toEqual(['我先核对两个交易日的曲线。'])
 expect(JSON.stringify(chunks)).not.toContain('private')
})

it('keeps component markup out of the dedicated spoken opening without rewriting requested HTML or spending a second opening budget',async()=>{
 const prose='两只持仓适合共用一条百分比刻度。\n'
 const document='<html lang="zh-CN"><body><table><tr><td>3.81%</td></tr></table></body></html>'
 const fenced='```html\n<!DOCTYPE html>\n'+document
 for(const source of [fenced,document]){
  const literal=prose+source
  const text=async explicit=>{const out=[];for await(const e of publicTaskOpeningStream(textStream([...literal]),explicit))out.push(e);return [out.filter(e=>e.type==='text-delta').map(e=>e.text).join(''),out.find(e=>e.type==='block-end').block.text]}
  expect(await text(true)).toEqual([prose,prose])
  expect(await text(false)).toEqual([literal,literal])
 }
 const request={provider:'ework-ark',model:'deepseek-v4.1-flash',maxTokens:4096,[Symbol.for('ework.native-component-opening')]:true}
 const calls=[],chunks=[];const llm={stream:r=>{calls.push(r);return [...textStream([fenced]).slice(0,-1),{type:'finish',reason:{kind:'max-tokens'}}]}}
 for await(const e of boundedTaskOpeningStream(llm,undefined,request,new AbortController().signal,x=>x,x=>x))chunks.push(e)
 expect(calls).toHaveLength(1);expect(JSON.stringify(chunks)).not.toContain('DOCTYPE')
})

it('hands a storyboard follow-up directly to the image provider once with the admitted previous brief',async()=>{
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aP1sAAAAASUVORK5CYII=','base64')
 const generate=vi.fn(async()=>({data:png,mediaType:'image/png'}))
 const brief='帮我做个视频，16：9，视频内容是赛璐璐风格日漫，非常激情的战斗场面，有酷炫的镜头感和转场。10秒钟'
 const {events,requests,errors}=await fullTurn(brief,()=>textStream(['视频暂不可用。']),null,{
  mode:'conversation',followup:'先生成一个这个画面的分镜图片',inputModalities:['text','image'],configure(ctx){
   ctx.provide('attachments',{imageLimits:{maxImageBytes:20*1024*1024},
    saveImage:async input=>({attachmentId:'storyboard',mediaType:'image/png',width:1,height:1,bytes:input.data.length})})
   cleanup.push(registerImageGenerationTool(ctx,{hosted:{available:()=>true,models:[{id:'test-image'}],generate}}))
   cleanup.push(registerImageRegionDispatch(ctx))
  }})
 expect(errors).toEqual([])
 expect(endOf(events)).toEqual({kind:'completed'})
 expect(requests).toHaveLength(1)
 expect(generate).toHaveBeenCalledTimes(1)
 const prompt=generate.mock.calls[0][0].prompt
 expect(prompt).toContain('分镜')
 expect(prompt).toContain('赛璐璐风格日漫')
 expect(prompt).toContain('10秒')
 expect(prompt).toContain('16:9')
 expect(prompt).not.toContain('暂不可用')
 expect(events.filter(e=>e.type==='tool/call').map(e=>e.data.name)).toEqual(['image_generate'])
})
