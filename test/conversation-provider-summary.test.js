import {afterAll,beforeAll,expect,it} from 'vitest'
import {mkdtemp,readFile,rm,symlink} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {createServer} from 'node:http'
import {build} from 'esbuild'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import Agents from '@deepseek-ai/dsh-agent'
import Loop from '@deepseek-ai/dsh-agent-loop'
import LLM,{createUserMessage,resolveRetryPolicy} from '@deepseek-ai/dsh-llm'
import Tools from '@deepseek-ai/dsh-tools'
import System from '@deepseek-ai/dsh-system-prompt'
import {createProvider} from '@earendil-works/pi-ai'
import {patchAdapterPublicSummary,patchCompletionPublicSummary,patchResponsesPublicSummary,patchResponsesSummaryContext} from '../scripts/lib/conversation-provider-summary.mjs'
import {registerPublicModelSummary} from '../packages/dsh-research-task-runtime/public-model-summary.js'

let temp,completion,responses,responsesApi,adapter,server,origin
let supplied=[]
beforeAll(async()=>{
 temp=await mkdtemp(join(tmpdir(),'odyssey-public-model-summary-'))
 await symlink(resolve('node_modules'),join(temp,'node_modules'),'dir')
 const bundle=async(file,name,patch,plugins=[])=>{
  const full=resolve('node_modules',file),original=await readFile(full,'utf8'),upgraded=patch(original)
  expect(patch(upgraded)).toBe(upgraded)
  const output=join(temp,name+'.mjs')
  await build({stdin:{contents:upgraded,resolveDir:join(full,'..')},bundle:true,platform:'node',format:'esm',packages:'external',plugins,outfile:output,logLevel:'silent'})
  return import(/* @vite-ignore */pathToFileURL(output).href)
 }
 const sharedParser={name:'same-patched-responses-parser',setup(plugin){
  plugin.onLoad({filter:/openai-responses-shared\.js$/},async({path})=>({contents:patchResponsesPublicSummary(await readFile(path,'utf8')),loader:'js'}))
 }}
 ;[completion,responses,responsesApi,adapter]=await Promise.all([
  bundle('@earendil-works/pi-ai/dist/api/openai-completions.js','completions',patchCompletionPublicSummary),
  bundle('@earendil-works/pi-ai/dist/api/openai-responses-shared.js','responses',patchResponsesPublicSummary),
  bundle('@earendil-works/pi-ai/dist/api/openai-responses.js','responses-api',patchResponsesSummaryContext,[sharedParser]),
  bundle('@deepseek-ai/dsh-llm-pi-ai/lib/index.js','adapter',patchAdapterPublicSummary)
 ])
 server=createServer(async(req,res)=>{
  for await(const _ of req){}
  res.writeHead(200,{'content-type':'text/event-stream'})
  if(req.url.endsWith('/responses')){
   const frames=[{type:'response.output_item.added',output_index:0,item:{type:'reasoning',id:'r'}}]
   for(const chunk of supplied){
    if(chunk.reasoning_content)frames.push({type:'response.reasoning_text.delta',output_index:0,delta:chunk.reasoning_content})
    if(chunk.reasoning_summary_text)frames.push({type:'response.reasoning_summary_text.delta',output_index:0,summary_index:0,delta:chunk.reasoning_summary_text,visibility:chunk.visibility,redacted:chunk.redacted})
   }
   const message={type:'message',id:'m',role:'assistant',content:[{type:'output_text',text:'已完成。'}]}
   frames.push({type:'response.output_item.done',output_index:0,item:{type:'reasoning',id:'r',summary:[],encrypted_content:'opaque token'}},
    {type:'response.output_item.added',output_index:1,item:{...message,content:[]}},
    {type:'response.output_text.delta',output_index:1,delta:'已完成。'},{type:'response.output_item.done',output_index:1,item:message},
    {type:'response.completed',response:{id:'result',status:'completed'}})
   for(const frame of frames)res.write('data: '+JSON.stringify(frame)+'\n\n')
   res.end();return
  }
  for(const delta of [...supplied,{content:'已完成。'}])res.write('data: '+JSON.stringify({id:'public-qa',object:'chat.completion.chunk',created:1,model:'game',choices:[{index:0,delta,finish_reason:null}]})+'\n\n')
  res.end('data: '+JSON.stringify({id:'public-qa',object:'chat.completion.chunk',created:1,model:'game',choices:[{index:0,delta:{},finish_reason:'stop'}]})+'\n\ndata: [DONE]\n\n')
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));origin='http://127.0.0.1:'+server.address().port+'/v1'
})
afterAll(async()=>{if(server)await new Promise(resolve=>server.close(resolve));if(temp)await rm(temp,{recursive:true,force:true})})

it.each(['openai-completions','openai-responses'])('carries only explicit public summary fields from %s HTTP SSE through the actual Pi/DSH adapter and native session',async(api)=>{
 const ctx=new Context()
 try{
  new SessionStore(ctx);new Agents(ctx);new LLM(ctx);new System(ctx,{});new Tools(ctx);new Loop(ctx,{agents:[],maxParallelToolCalls:1})
  registerPublicModelSummary(ctx)
  const id='ticker-source',model={id:'game',name:'Game',provider:id,api,baseUrl:origin,contextWindow:8192,maxTokens:512,input:['text'],reasoning:false,cost:{input:0,output:0,cacheRead:0,cacheWrite:0}}
  const reader=api==='openai-completions'?completion:responsesApi
  const piProvider=createProvider({id,name:id,baseUrl:origin,models:[model],auth:{apiKey:{name:'QA',resolve:async()=>({auth:{apiKey:'local-qa'},source:'local'})}},api:{stream:reader.stream,streamSimple:reader.streamSimple}})
  const profiles=new Map([[id,{displayName:id,piProvider,streamIdleTimeoutMs:5000,configuredMaxTokens:new Map(),retryPolicy:resolveRetryPolicy({mode:'normal',maxRetries:0},id)}]])
  ctx.llm.registerAdapter([id],new adapter.PiAiAdapter({profiles:()=>profiles,resolveApiKey:async()=>'local-qa'}))
  const {agent}=await ctx.agents.create({sessionId:'public-summary-integration',agentOptions:{provider:id,model:'game',maxTokens:256}})
  for (const deltas of [[{reasoning_content:'private-text'},{reasoning_summary_text:'私有标记',redacted:true},{reasoning_summary_text:'内部附记',visibility:'internal'},{reasoning_summary_text:'核对'},{reasoning_content:'other private',reasoning_summary_text:'许可。'}],[{reasoning_content:'private-only'}]]){
   supplied=deltas;agent.followup(createUserMessage({content:[{type:'text',text:'继续。'}],source:{kind:'user',clientMode:'conversation'}}));await agent.whenIdle()
   const reason=agent.session.events.filter(e=>e.type==='turn/end').at(-1)?.data.reason
   expect(reason?.kind,JSON.stringify(reason)).toBe('completed')
  }
  expect(agent.session.events.filter(e=>e.type==='ework/model-summary').map(e=>e.data)).toEqual([{turn:1,step:1,part:'0:0',delta:'核对'},{turn:1,step:1,part:'0:0',delta:'许可。'}])
  expect(agent.session.events.filter(e=>e.type==='assistant/message').flatMap(e=>e.data.message.content.filter(b=>b.type==='text').map(b=>b.text))).toEqual(['已完成。','已完成。'])
 }finally{await ctx.fiber.dispose()}
})

it('distinguishes Responses public summary deltas from plain reasoning, encrypted content, and redacted fields',async()=>{
 const events=[{type:'response.output_item.added',output_index:0,item:{type:'reasoning',id:'r'}},
  {type:'response.reasoning_text.delta',output_index:0,delta:'private thinking'},
  {type:'response.reasoning_summary_text.delta',output_index:0,summary_index:2,delta:'真实公开摘要'},
  {type:'response.reasoning_summary_text.delta',output_index:0,summary_index:2,delta:'redacted payload',redacted:true},
  {type:'response.output_item.done',output_index:0,item:{type:'reasoning',id:'r',summary:[],encrypted_content:'opaque token'}},{type:'response.completed',response:{id:'r',status:'completed'}}]
 const observed=[],normal=[]
 const cost={input:0,output:0,cacheRead:0,cacheWrite:0,total:0}
 await responses.processResponsesStream(events,{content:[],usage:{...cost,cost:{...cost}}},{push:event=>normal.push(event.type)},{cost},{[Symbol.for('ework.public-model-summary')]:(part,text)=>observed.push({part,text})})
 expect(observed).toEqual([{part:'0:2',text:'真实公开摘要'}])
 expect(normal).toContain('thinking_delta')
 expect(normal.every(type=>!type.includes('summary'))).toBe(true)
})
