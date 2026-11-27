import {randomUUID} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {expect,it,vi} from 'vitest'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime,{LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import ToolRuntime,{defineTool} from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import WorkerThreadCodeRuntime from '@deepseek-ai/dsh-code-runtime-worker-thread'
import WebRuntime from '@deepseek-ai/dsh-web'
import {applyWebFetchTool,applyWebSearchTool} from '@deepseek-ai/dsh-tool-web'
import {SessionModelSearchProvider} from '../packages/dsh-web-search-session-model/index.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {registerClientSdkTools} from '../packages/dsh-research-task-runtime/client-sdk-tools.js'
import {registerAppFactory} from '../packages/dsh-research-task-runtime/app-factory.js'

const page='https://example.org/verified-source'
const calls = [
  ['web_search',{query:'公开资料'}],
  ['web_fetch',{url:page}],
]
const toolStream=(name,args)=>[{type:'block-start',index:0,blockType:'tool-call'},
  {type:'block-end',index:0,block:{type:'tool-call',id:randomUUID(),name,arguments:JSON.stringify(args)}},
  {type:'finish',reason:{kind:'tool-calls'}}]
const done=[{type:'block-start',index:0,blockType:'text'},{type:'text-delta',index:0,text:'已核对。'},
  {type:'block-end',index:0,block:{type:'text',text:'已核对。'}},{type:'finish',reason:{kind:'stop'}}]

it.each(['native','code','both'])('routes the actual %s model request and dispatch through the registered search and reader',async mode=>{
 const ctx=new Context(),requests=[]
 const searchDefault=vi.fn(async()=>({content:'豆包搜索测试来源。',sources:[{title:'已核实的资料',url:page}],truncated:false}))
 const readPage=vi.fn(async({url})=>({url,statusCode:200,body:{kind:'text',content:'来自已打开的资料正文。'},truncated:false}))
 const unrelated=vi.fn(async()=>'unexpected')
 try {
  new SessionStore(ctx);new AgentRegistry(ctx);new LlmRuntime(ctx);new SystemPrompt(ctx,{})
  new ToolRuntime(ctx,{mode});new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1})
  if (mode!=='native') new WorkerThreadCodeRuntime(ctx,{computeMs:1000,maxWallMs:3000,maxOutputBytes:32768,maxOldGenerationSizeMb:64})
  const search=new SessionModelSearchProvider({mode:()=> 'auto',searchDefault})
  new WebRuntime(ctx,{searchProvider:search.id,fetchProvider:'test-page'})
  ctx.web.registerSearchProvider(search)
  ctx.web.registerFetchProvider({id:'test-page',available:()=>true,fetch:readPage})
  applyWebSearchTool(ctx,5,3000,true)
  applyWebFetchTool(ctx,3000,6000)
  ctx.tools.register(defineTool({name:'unrelated_mutation',description:'无关操作',parameters:{},
   output:{schema:{type:'string'},render:(_args,value)=>[{type:'text',text:value}]},execute:unrelated}))
  registerConversationComponentsPolicy(ctx)
  const routes=new Map()
  ctx.provide('webServer',{register:({path,handler})=>{routes.set(path,handler);return ()=>routes.delete(path)}})
  const close=registerAppFactory(ctx,{isTrustedRequest:()=>true,checkPrivate:async()=>{},readBody:async req=>req.body})
  ctx.on('dispose',close)
  registerClientSdkTools(ctx)
  let step=0, invalid=false
  class Adapter extends LlmAdapter {
   async resolveModel(provider,id){return {provider,id,name:id,defaultMaxTokens:1000}}
   async *stream(request){
    requests.push(request)
    if(invalid){invalid=false;yield* toolStream('unrelated_mutation',{});return}
    const call=calls[step++]
    if (!call) {yield* done;return}
    const [name,args]=call
    if (mode==='native') yield* toolStream(name,args)
    else yield* toolStream('run_code',{description:'验证本轮资料',code:'return await tools.'+name+'('+JSON.stringify(args)+')'})
   }
  }
  ctx.llm.registerAdapter(['fixture'],new Adapter())
  const {agent}=await ctx.agents.create({sessionId:'public-web-'+mode,agentOptions:{provider:'fixture',model:'selected',maxTokens:1000}})
  const send=async (text,clientMode='notes')=>{
   agent.followup(createUserMessage({source:{kind:'user',clientMode},content:[{type:'text',text}]}))
   await agent.whenIdle()
  }
  await send('用一句话解释什么是久期。')
  expect(requests).toHaveLength(3)
  for(const request of requests){
   expect(request.tools.map(t=>t.name).sort()).toEqual(mode==='code'?['run_code']:mode==='both'?['run_code','web_fetch','web_search']:['web_fetch','web_search'])
   if(mode!=='native'){
    expect(request.system).toMatch(/web_search: \{/u)
    expect(request.system).toMatch(/web_fetch: \{/u)
    expect(request.system).not.toContain('unrelated_mutation')
   }
  }
  expect(searchDefault).toHaveBeenCalledOnce();expect(readPage).toHaveBeenCalledOnce()
  expect(JSON.stringify(requests.at(-1).messages)).toContain('来自已打开的资料正文')
  const signal=AbortSignal.timeout(3000)
  if (mode!=='native') {
   const denied=await ctx.tools.execute({agent,signal,callId:'denied-tool',name:'run_code',
    arguments:{description:'核对范围',code:'return await tools.unrelated_mutation({})'}})
   expect(denied.isError).toBe(true)
   expect(unrelated).not.toHaveBeenCalled()
  }
  if(mode!=='code'){
   invalid=true
   await send('用一句话解释什么是久期。')
   expect(unrelated).not.toHaveBeenCalled()
   expect(JSON.stringify(requests.at(-1).messages)).toContain('该工具不在本轮已授权的范围内')
  }
  const restriction=agent.ctx.tools.restrict({deny:['web_search']})
  await send('用一句话解释什么是久期。')
  const limited=requests.at(-1)
  expect(limited.tools.map(t=>t.name)).not.toContain('web_search')
  if(mode!=='native'){
   expect(limited.system).not.toMatch(/web_search: \{/u)
   expect(limited.system).toMatch(/web_fetch: \{/u)
  }
  restriction()
  await send('请勿联网，用一句话解释什么是久期。')
  const last=requests.at(-1)
  expect(last.tools.map(t=>t.name)).not.toEqual(expect.arrayContaining(['web_fetch','web_search']))
  const stale=await ctx.tools.execute({agent,signal,callId:'stale',name:mode==='native'?'web_search':'run_code',
   arguments:mode==='native'?{query:'旧的权限'}:{description:'旧的权限',code:'return await tools.web_search({query:"旧的权限"})'}})
  expect(stale.isError).toBe(true)
  expect(searchDefault).toHaveBeenCalledOnce()
  for(const appMode of ['author','run']){
   const prompt='没有任何变化啊，我希望你去找比较像街霸的那种人物3d模型来去绑定替换现在的角色'
   const registered=ctx.tools.schemas(agent).find(tool=>tool.name==='app_factory')
   const canImport=appMode==='author' && registered.parameters.properties.op.enum.includes('import_model')
   let turnId
   const response=Object.assign(new EventEmitter(),{writeHead(status,headers){expect(status).toBe(200);turnId=headers['x-app-turn']},write(){},end(){}})
   await routes.get('/sherlock/app-factory/turn')({method:'POST',body:{op:'open',sessionId:agent.session.id,prompt,
    context:{id:'project',mode:appMode,title:'测试应用',description:'',html:'<main>资料</main>'}}},response)
   expect(turnId).toBeTruthy()
   step=0
   const before=requests.length
   await send(prompt+'\n<odyssey-app-turn id="'+turnId+'"/>','conversation')
   const first=requests[before]
   const host=first.messages.at(-1)
   expect(host.source.kind).toBe('plugin')
   expect(host.content[0].text).toContain('先用 web_search')
   expect(host.content[0].text).toContain('web_fetch')
   expect(host.content[0].text.includes('import_model')).toBe(canImport)
   const current=first.messages.findLast(message=>message.source?.kind==='user')
   const context=JSON.parse(current.content.at(-1).text.split('【当前应用资料】')[1])
   expect(context.availableTools.web).toEqual(['web_search','web_fetch'])
   expect(context.availableTools.appOperations).not.toContain('deploy')
   if(appMode==='author')expect(context.models).toEqual([])
   if(mode!=='code'){
    const schema=first.tools.find(tool=>tool.name==='app_factory')
    expect(schema.parameters.properties.op.enum.includes('import_model')).toBe(canImport)
    expect(Boolean(schema.parameters.properties.url)).toBe(canImport)
   }
   if(mode!=='native')expect(first.system.includes('import_model')).toBe(canImport)
   const application=requests.at(-1)
   const functions=['app_factory','web_fetch','web_search']
   expect(application.tools.map(t=>t.name).sort()).toEqual(mode==='code'?['run_code']:mode==='both'?[...functions,'run_code'].sort():functions)
   if(mode!=='native'){
    for(const name of functions) expect(application.system).toContain(name+': {')
    expect(application.system).not.toContain('unrelated_mutation')
   }
   expect(JSON.stringify(application.messages)).toContain('来自已打开的资料正文')
  }
  expect(searchDefault).toHaveBeenCalledTimes(3)
  expect(readPage).toHaveBeenCalledTimes(3)
 }finally{await ctx.fiber.dispose()}
})
