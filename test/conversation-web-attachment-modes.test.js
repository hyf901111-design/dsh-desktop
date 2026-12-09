import {randomUUID} from 'node:crypto'
import {mkdtemp,readFile,readdir,realpath,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {expect,it,vi} from 'vitest'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import LlmRuntime,{LlmAdapter,createUserMessage} from '@deepseek-ai/dsh-llm'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import WorkerThreadCodeRuntime from '@deepseek-ai/dsh-code-runtime-worker-thread'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {clientModeTurn,disallowedModeTool,routeModeTools} from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import {verifiedCodeFileDelivery,verifiedFileDelivery} from '../packages/dsh-research-task-runtime/delivery-file-model.js'
import {registerClientSdkTools} from '../packages/dsh-research-task-runtime/client-sdk-tools.js'
import {registerWorkspaceWebAttachment} from '../packages/dsh-research-task-runtime/workspace-web-attachment.js'

const names=['web_search','web_fetch','web_download']
const schemas=names.map(name=>({name,parameters:{type:'object',properties:{}}}))
const toolsFor=(mode,text)=>{
  const data={role:'user',id:'admitted',source:{kind:'user',clientMode:mode},content:[{type:'text',text}]}
  const turn=clientModeTurn({id:'s',header:{},events:[{type:'turn/start',data:{turn:1}},{type:'user/message',data}]})
  const wire=routeModeTools({tools:schemas},turn)
  return {turn,names:wire.tools.map(tool=>tool.name),system:wire.system}
}

it.each(['conversation','research','notes','spreadsheet','presentation','image','browser','knowledge','trajectory'])('includes registered file acquisition in %s, including quick Q&A, while preserving source-only limits',mode=>{
  for(const prompt of ['什么是复利？','搜一款可免费商用的字体，把原始文件作为会话附件。']){
    const result=toolsFor(mode,prompt)
    expect(result.names).toEqual(names)
    expect(disallowedModeTool(result.turn,'web_download',{})).toBeUndefined()
  }
  expect(toolsFor(mode,'请找字体，仅提供链接。').names).toEqual(names.slice(0,2))
  expect(toolsFor(mode,'请勿联网，找字体。').names).toEqual([])
  const app=toolsFor(mode,'读已给链接 https://docs.example.org/p ，禁止额外联网。')
  expect(app.names).toEqual(['web_fetch'])
  expect(disallowedModeTool(app.turn,'web_download',{})).toBeTruthy()
})

const textResult=[{type:'block-start',index:0,blockType:'text'},{type:'text-delta',index:0,text:'已保存。'},{type:'block-end',index:0,block:{type:'text',text:'已保存。'}},{type:'finish',reason:{kind:'stop'}}]
function toolResult(name,args){
  return [{type:'block-start',index:0,blockType:'tool-call'},
    {type:'block-end',index:0,block:{type:'tool-call',id:randomUUID(),name,arguments:JSON.stringify(args)}},
    {type:'finish',reason:{kind:'tool-calls'}}]
}

it.each(['native','code','both'])('projects and dispatches the real %s registry, producing a durable host receipt without a model-authored file link',async mode=>{
  const cwd=await realpath(await mkdtemp(join(tmpdir(),'workspace-attachment-loop-'))),ctx=new Context()
  const bytes=Buffer.from([0x49,0x49,0x2a,0]),calls=[],uri='https://example.org/source.tiff'
  const fetch=vi.fn(async()=>new Response(bytes,{headers:{'content-length':'4','x-odyssey-file-name':'source.tiff','x-odyssey-file-type':'image/tiff'}}))
  let sandbox='workspace-write',nextCall,goals
  try{
    new SessionStore(ctx);new AgentRegistry(ctx);new LlmRuntime(ctx);new SystemPrompt(ctx,{})
    new ToolRuntime(ctx,{mode});new AgentLoop(ctx,{agents:[],maxParallelToolCalls:1})
    if(mode!=='native')new WorkerThreadCodeRuntime(ctx,{computeMs:1000,maxWallMs:3000,maxOutputBytes:32768,maxOldGenerationSizeMb:64})
    ctx.provide('workspaceRegistry',{resolveByPath:async()=>({id:'fixture-workspace',path:cwd})})
    ctx.provide('sandboxPolicy',{resolve:({session})=>({mode:sandbox,sessionId:session.id,workspaceRoot:cwd})})
    ctx.provide('goals',{get:()=>goals})
    registerConversationComponentsPolicy(ctx)
    registerWorkspaceWebAttachment(ctx,{env:{SHERLOCK_LOCAL_SEARCH_URL:'http://127.0.0.1:18011',SHERLOCK_LOCAL_SEARCH_TOKEN:'test'},fetch})
    registerClientSdkTools(ctx)
    class Adapter extends LlmAdapter{
      async resolveModel(provider,id){return {provider,id,name:id,defaultMaxTokens:1000}}
      async *stream(request){
        calls.push(request)
        if(!nextCall){yield* textResult;return}
        nextCall=false
        yield* mode==='native'?toolResult('web_download',{url:uri}):toolResult('run_code',{description:'取得文件',code:'return await tools.web_download({url:'+JSON.stringify(uri)+'})'})
      }
    }
    ctx.llm.registerAdapter(['fixture'],new Adapter())
    const {agent}=await ctx.agents.create({sessionId:'file-'+mode,meta:{cwd},agentOptions:{provider:'fixture',model:'selected',maxTokens:1000}})
    const send=async (prompt,source={kind:'user',clientMode:'conversation'})=>{
      calls.length=0
      agent.followup(createUserMessage({source,content:[{type:'text',text:prompt}]}))
      await agent.whenIdle()
    }
    const advertised=()=>mode==='code'?calls[0].system.includes('web_download: {'):calls[0].tools?.some(tool=>tool.name==='web_download')??false
    nextCall=true
    await send('帮我把公开原图下载为附件。')
    expect(advertised()).toBe(true)
    expect(fetch).toHaveBeenCalledOnce()
    const settlement=agent.session.events.find(e=>e.type===(mode==='native'?'tool/result':'tool/code-dispatch'))
    const delivery=mode==='native'?verifiedFileDelivery(settlement.data.message,'web_download',settlement.data.turn):verifiedCodeFileDelivery(settlement)
    expect(delivery?.paths).toHaveLength(1)
    expect(await readFile(delivery.paths[0])).toEqual(bytes)
    expect(calls.at(-1).messages.at(-1).content[0].content[0].text).toContain('workspace-attachment')
    await send('请只给链接，不要保存文件。')
    expect(advertised()).toBe(false)
    sandbox='read-only';await send('帮我下载原图。');expect(advertised()).toBe(false)
    sandbox='workspace-write'
    goals={id:'current',phase:'active',activation:'armed',revision:1,roundsStarted:1,objective:'找一份公开原图并下载成附件。'}
    nextCall=true;await send('Continue the objective',{kind:'goal',goalId:'current',revision:1,round:1})
    expect(advertised()).toBe(true);expect(fetch).toHaveBeenCalledTimes(2)
    goals={...goals,revision:2,roundsStarted:2,objective:'只用本地数据，禁止联网。'}
    nextCall=true;await send('Continue the objective',{kind:'goal',goalId:'current',revision:2,round:2})
    expect(advertised()).toBe(false);expect(fetch).toHaveBeenCalledTimes(2)
    expect(await readdir(cwd)).toHaveLength(1)
  }finally{await ctx.fiber.dispose();await rm(cwd,{force:true,recursive:true})}
})
