import {it,expect} from 'vitest'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime,{LlmAdapter} from '@deepseek-ai/dsh-llm'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import JsonlPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import {ConversationComponentStore} from '../src/main/state/conversation-components'
import {ClientCapabilityService} from '../src/main/state/client-capability-service'
import {ResearchContextBridge} from '../src/main/state/research-context-bridge'
import {registerClientTools} from '../packages/dsh-research-task-runtime/client-tools.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {registerWorkbenchExecutionPolicy} from '../packages/dsh-research-task-runtime/workbench-execution-policy.js'

it('offers client_action for the exact first conversation request and persists its native table on direct SDK dispatch',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'conversation-insert-')),file=join(dir,'components.json'),store=new ConversationComponentStore(file)
 await store.load()
 const ctx=new Context(),offered=[],errors=[]
 new SessionStore(ctx);new JsonlPersistence(ctx,{root:join(dir,'sessions'),compression:'none',packChunks:false});new AgentRegistry(ctx)
 new LlmRuntime(ctx);new SystemPrompt(ctx,{});new ToolRuntime(ctx);new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1})
 ctx.on('agent/error',({error})=>errors.push(error))
 const sessionId='insert-session',service=new ClientCapabilityService({owner:()=>'local',canRead:id=>id===sessionId,scheduled:()=>false,
  canvasAvailable:()=>false,conversationComponents:{create:(args,identity,signal,request)=>store.create(args,identity,request,()=>!signal.aborted&&identity.current())}})
 service.bind({sessionId,mode:'conversation',active:true})
 const bridge=new ResearchContextBridge({readCanvas:()=>({files:[],artifacts:[]}),resolveFile:async()=>null,clientCapability:(input,signal)=>service.request(input,signal)})
 const endpoint=await bridge.start()
 const dispose=[registerClientTools(ctx,{env:{SHERLOCK_RESEARCH_CONTEXT_URL:endpoint.url,SHERLOCK_RESEARCH_CONTEXT_TOKEN:endpoint.token}}),
  registerConversationComponentsPolicy(ctx),registerWorkbenchExecutionPolicy(ctx)]
 const artifact={version:1,type:'table',title:'插入验收',columns:['名称','数量'],rows:[['本地插入回读',73]]}
 class OfflineModel extends LlmAdapter{
  async resolveModel(provider,id){return {provider,id,name:id,defaultMaxTokens:16000,reasoning:{efforts:[{id:'low',name:'Low'}],defaultEffort:'low'}}}
  async *stream(request){
   offered.push(request.tools?.map(tool=>tool.name)??[])
   if(offered.length===1){
    const name='client_action',args={requestId:'ODYSYN-LOCAL73',capability:'conversation.components.create',arguments:{artifact}}
    yield {type:'block-start',index:0,blockType:'tool-call'}
    yield {type:'block-end',index:0,block:{type:'tool-call',id:'insert-native',name,arguments:JSON.stringify(args)}}
   }else{
    yield {type:'block-start',index:0,blockType:'text'};yield {type:'block-end',index:0,block:{type:'text',text:'已保存。'}}
   }
   yield {type:'finish',reason:{kind:'stop'}}
  }
 }
 ctx.llm.registerAdapter(['fixture'],new OfflineModel())
 try{
  const {agent}=await ctx.agents.create({sessionId,agentOptions:{provider:'fixture',model:'offline',maxTokens:16000}})
  agent.followup({id:'message-local-insert',role:'user',source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text:'请直接在当前对话中插入一个原生表格组件，标题为插入验收，两列是名称和数量，数据是本地插入回读、73。ODYSYN-LOCAL73'}]})
  await agent.whenIdle()
  expect(errors).toEqual([])
  expect(offered[0]).toContain('client_action')
  expect(offered[0]).not.toContain('research_workbench_create')
  const receipt=agent.session.events.find(event=>event.type==='tool/result')?.data.message.content[0]
  expect(receipt?.isError,JSON.stringify(receipt)).toBe(false)
  expect(JSON.parse(receipt.content[0].text)).toMatchObject({status:'succeeded',effect:{kind:'conversation-component',state:'saved'}})
  const {items}=JSON.parse(await readFile(file,'utf8'))
  expect(items).toHaveLength(1)
  expect(items[0].node.containerSpec).toMatchObject({type:'table',title:artifact.title,columns:artifact.columns,rows:artifact.rows})
 }finally{for(const stop of dispose.reverse())stop();service.dispose();await ctx.fiber.dispose();await bridge.stop();await rm(dir,{recursive:true,force:true})}
},15000)
