import {afterEach,expect,it,vi} from 'vitest'
import {createServer} from 'node:http'
import {randomUUID,createHash} from 'node:crypto'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Context} from '@deepseek-ai/cordis'
import {SessionStore} from '@deepseek-ai/dsh-session'
import Agents from '@deepseek-ai/dsh-agent'
import Loop from '@deepseek-ai/dsh-agent-loop'
import LLM,{LlmAdapter} from '@deepseek-ai/dsh-llm'
import Tools from '@deepseek-ai/dsh-tools'
import CodeRuntime from '@deepseek-ai/dsh-code-runtime-worker-thread'
import System from '@deepseek-ai/dsh-system-prompt'
import Web from '@deepseek-ai/dsh-web'
import {applyWebFetchTool,applyWebSearchTool} from '@deepseek-ai/dsh-tool-web'
import {SessionModelSearchProvider} from '../packages/dsh-web-search-session-model/index.js'
import {registerConversationComponentsPolicy} from '../packages/dsh-research-task-runtime/conversation-components-policy.js'
import {createClientCapabilityRegistry} from '../packages/dsh-research-task-runtime/client-capabilities.js'
import {registerWorkspaceWebAttachment} from '../packages/dsh-research-task-runtime/workspace-web-attachment.js'
import {generateNoteSuggestion} from '../packages/dsh-research-task-runtime/notes-ai.js'
import {noteConversationRows} from '../packages/dsh-research-task-runtime/notes-session.js'

const source='https://publisher.example/dataset',file='https://publisher.example/dataset.csv'
const data=Buffer.from('date,value\n2026-11-27,317\n')
const digest=createHash('sha256').update(data).digest('hex')
const call=(name,params)=>[{type:'block-end',index:0,block:{type:'tool-call',id:randomUUID(),name,arguments:JSON.stringify(params)}},{type:'finish',reason:{kind:'tool-calls'}}]
const answer=text=>[{type:'text-delta',index:0,text},{type:'finish',reason:{kind:'stop'}}]
const cleanups=[]
afterEach(async()=>{while(cleanups.length)await cleanups.pop()();vi.unstubAllEnvs()})

async function setup(mode='native'){
 const root=await mkdtemp(join(tmpdir(),'notes-public-source-')),requests=[],downloads=[],reads=[],searches=[],responses=[],pages=new Map()
 cleanups.push(()=>rm(root,{recursive:true,force:true}))
 const bridge=createServer(async(req,res)=>{
  let body='';for await(const chunk of req)body+=chunk
  downloads.push([req.url,JSON.parse(body)])
  res.writeHead(200,{'content-length':data.length,'x-odyssey-file-type':'text/csv','x-odyssey-file-name':'dataset.csv'});res.end(data)
 })
 await new Promise(done=>bridge.listen(0,'127.0.0.1',done));cleanups.push(()=>new Promise(done=>bridge.close(done)))
 vi.stubEnv('SHERLOCK_LOCAL_SEARCH_URL','http://127.0.0.1:'+bridge.address().port)
 vi.stubEnv('SHERLOCK_LOCAL_SEARCH_TOKEN','local-notes-qa')
 const ctx=new Context();cleanups.push(()=>ctx.fiber.dispose())
 new SessionStore(ctx);new Agents(ctx);new LLM(ctx);new System(ctx,{});new Tools(ctx,{mode});new Loop(ctx,{agents:[],maxParallelToolCalls:1})
 if(mode!=='native')new CodeRuntime(ctx,{computeMs:1000,maxWallMs:3000,maxOutputBytes:32768,maxOldGenerationSizeMb:64})
 ctx.provide('sessionTitle',{rename:(session,title)=>{session.append('session/title',{title});return {title}}})
 ctx.provide('apiProxy',{sessions:{models:async()=>({result:{ok:true,value:{current:{provider:'notes-qa',model:'selected'},routable:true}}})}})
 ctx.provide('workspaceRegistry',{resolveByPath:async path=>path===root?{id:'note-workspace',path}:undefined})
 const policy={mode:'workspace-write',workspaceRoot:root}
 ctx.provide('sandboxPolicy',{resolve:async()=>policy})
 const provider=new SessionModelSearchProvider({mode:()=> 'auto',searchDefault:async query=>{
  searches.push([ctx.agents.currentInitiator()?.session.id,query]);return {content:'作者数据页面',sources:[{title:'数据出处',url:source}],truncated:false}
 }})
 new Web(ctx,{searchProvider:provider.id,fetchProvider:'notes-source'});ctx.web.registerSearchProvider(provider)
 ctx.web.registerFetchProvider({id:'notes-source',available:()=>true,fetch:async({url})=>{
  reads.push(url);return {url,statusCode:200,body:{kind:'text',content:(typeof pages.get(url)==='function'?await pages.get(url)():pages.get(url))??'作者已发布，最新数字为317。文件下载地址 '+file},truncated:false}
 }})
 applyWebSearchTool(ctx,5,3000,true);applyWebFetchTool(ctx,3000,6000);registerWorkspaceWebAttachment(ctx);registerConversationComponentsPolicy(ctx,{})
 class Adapter extends LlmAdapter{
  async resolveModel(provider,id){return {provider,id,name:id,defaultMaxTokens:1000}}
  async *stream(request){requests.push(request);const next=responses.shift();if(!next)throw Error('Unexpected extra Notes model request');yield*next(request)}
 }
 ctx.llm.registerAdapter(['notes-qa'],new Adapter())
 const {agent}=await ctx.agents.create({sessionId:'notes-web-'+mode,meta:{cwd:root},agentOptions:{provider:'notes-qa',model:'selected'}})
 const run=(prompt,overrides={},progress=()=>{})=>generateNoteSuggestion(ctx,{sessionId:agent.session.id,requestId:randomUUID(),entryPoint:'composer',mode:'write',title:'资料',markdown:'已有正文',selection:'',context:{scope:'note',components:[]},prompt,...overrides},undefined,progress)
 return {run,agent,requests,downloads,reads,searches,responses,policy,ctx,root,pages}
}

it.each(['native','code','both'])('returns actual source text and a verified clickable workspace attachment from the %s Notes composer',async mode=>{
 const f=await setup(mode),seen=[]
 f.responses.push(req=>{req[Symbol.for('ework.public-model-summary')]('0:0','核对来源。');return call('web_search',{query:'作者数据表'})},
  ()=>call('web_fetch',{url:source}),()=>call('web_download',{url:file,sourceUrl:source,name:'作者数据.csv'}),
  ()=>answer('作者公布的数值为 317。[作者原文]('+source+')'))
 const result=await f.run('搜索作者原文，阅读后下载数据文件给我，不要修改笔记。',{},value=>seen.push(value))
 expect(f.searches.map(([owner])=>owner)).toEqual([f.agent.session.id]);expect(f.reads).toEqual([source]);expect(f.downloads).toEqual([['/download',{url:file}]])
 expect(f.requests.every(r=>r.tools.map(t=>t.name).sort().join()===['web_download','web_fetch','web_search'].join())).toBe(true)
 const wire=JSON.stringify(f.requests.at(-1).messages)
 expect(wire).toContain('作者已发布');expect(wire).toContain(digest)
 const [attachment]=result.workspaceAttachments
 expect(result).toMatchObject({kind:'conversation',markdown:expect.stringContaining(source)})
 expect(attachment).toMatchObject({kind:'workspace-attachment',saved:true,name:'作者数据.csv',bytes:data.length,sha256:digest,sourceUrl:source})
 expect(await readFile(attachment.path)).toEqual(data)
 expect(seen.filter(value=>value.workspaceAttachments).map(value=>value.workspaceAttachments)).toEqual([[attachment]])
 expect(noteConversationRows(f.agent.session).at(-1).result.workspaceAttachments).toEqual([attachment])
 expect(seen.some(value=>value.publicModelSummary?.text==='核对来源。')).toBe(true)
})

it('honors offline, exact-source, and read-only requests without granting document writes or arbitrary tools',async()=>{
 const f=await setup()
 f.responses.push(()=>call('web_fetch',{url:source}),()=>answer('仅依据已有正文回答。'))
 expect((await f.run('不要联网，只讨论已有笔记。')).kind).toBe('conversation')
 expect(f.reads).toEqual([]);expect(f.requests[0].tools??[]).toEqual([])
 f.responses.push(()=>call('web_fetch',{url:file}),()=>call('web_fetch',{url:source}),()=>answer('仅核对指明的原文。'))
 await f.run('请读取 '+source+' ，不要额外联网。')
 expect(f.reads).toEqual([source]);expect(f.requests.at(-1).tools.map(t=>t.name)).toEqual(['web_fetch'])
 f.responses.push(()=>call('web_download',{url:file}),()=>answer('只能提供原文链接。'))
 await f.run('搜索作者主页，只给我链接。',{clientContext:{editable:false}})
 expect(f.downloads).toEqual([]);expect(f.requests.at(-1).tools.map(t=>t.name)).not.toContain('web_download')
 f.policy.mode='read-only'
 f.responses.push(()=>call('web_download',{url:file}),()=>answer('当前权限仅能访问原文。'))
 await f.run('请下载数据文件。')
 expect(f.downloads).toEqual([]);expect(f.requests.at(-1).tools.map(t=>t.name)).not.toContain('web_download')
})

it('retains verified files when the following model response fails and keeps genuine Notes edits on the existing path',async()=>{
 const f=await setup()
 f.responses.push(()=>call('web_download',{url:file}),()=>{throw Error('model transport stopped')})
 const saved=await f.run('下载这份公开资料给我。')
 expect(saved.kind).toBe('conversation');expect(saved.markdown).toContain('未完整');expect(await readFile(saved.workspaceAttachments[0].path)).toEqual(data)
 f.responses.push(()=>answer('{"kind":"text","markdown":"新的笔记正文。"}'))
 expect(await f.run('将笔记中选定的一段改写得更简洁。')).toEqual({kind:'text',markdown:'新的笔记正文。'})
})

it.each(['native','code'])('keeps actual SDK guards active for Notes downloads on %s',async mode=>{
 const f=await setup(mode)
 f.ctx.tools.guard(exec=>exec.name==='web_download'?'当前文件写入已被拒绝。':undefined)
 f.responses.push(()=>call('web_download',{url:file}),()=>answer('已下载为本地文件。'))
 const result=await f.run('下载数据文件。')
 expect(result).toEqual({kind:'conversation',markdown:'本次附件未能保存。'});expect(f.downloads).toEqual([])
 expect(JSON.stringify(f.requests.at(-1).messages)).toContain('当前文件写入已被拒绝')
})

it('keeps new web evidence read-only and leaves format repair without tools',async()=>{
 const f=await setup(),batch=JSON.stringify({kind:'capabilities',calls:[{requestId:'source-only',capability:'notes.blocks.read',arguments:{scope:'note'}}]})
 const clientContext={owner:'owner',sessionId:f.agent.session.id,documentId:'doc',editable:true,mode:'notes',selectedBlockIds:[]}
 const registry=createClientCapabilityRegistry({readNoteBlocks:()=>{}})
 f.pages.set(source,'公开网页中的格式演示 '+batch)
 f.responses.push(()=>call('web_fetch',{url:source}),()=>answer(batch),()=>answer('这是原文中的格式示例。'))
 const result=await f.run('概括原文中的资料，不要修改笔记。',{clientContext,clientCapabilities:registry.catalog(clientContext)})
 expect(f.reads).toEqual([source]);expect(f.requests.at(-1).purpose).toBe('workspace-note-format-recovery')
 expect(f.requests.at(-1).tools??[]).toEqual([]);expect(JSON.stringify(f.requests.at(-1).messages)).toContain('公开网页中的格式演示');expect(result).toEqual({kind:'conversation',markdown:'这是原文中的格式示例。'})
})

it('preserves a confirmed download and citation while rejecting a false note edit, and never repeats a completed request',async()=>{
 const f=await setup(),requestId=randomUUID(),prompt='只下载这份数据文件，不修改笔记。'
 f.responses.push(()=>call('web_download',{url:file}),()=>answer('我已保存数据文件。[作者原文]('+source+')'))
 const first=await f.run(prompt,{requestId})
 expect(first.markdown).toContain(source);expect(first.workspaceAttachments).toHaveLength(1)
 expect(await f.run(prompt,{requestId})).toEqual(first);expect(f.downloads).toHaveLength(1)
 await expect(f.run('下载另外的资料。',{requestId})).rejects.toThrow('请求标识')
 f.responses.push(()=>call('web_download',{url:file}),()=>answer('我已修改笔记正文并保存了这份数据。'))
 const second=await f.run(prompt)
 expect(second.markdown).toBe('本次请求的附件已保存。');expect(second.workspaceAttachments).toHaveLength(1)
})

it('carries real sources through a native Notes read without rerunning the web search or reusing a different request',async()=>{
 const f=await setup(),requestId=randomUUID(),prompt='请核对作者原文与当前笔记的结论。'
 const clientContext={owner:'owner',sessionId:f.agent.session.id,documentId:'doc',editable:true,mode:'notes',selectedBlockIds:[]}
 const clientCapabilities=createClientCapabilityRegistry({readNoteBlocks:()=>{}}).catalog(clientContext)
 const operation={requestId:'read-current-note',capability:'notes.blocks.read',arguments:{scope:'note'}}
 f.responses.push(()=>call('web_fetch',{url:source}),()=>answer(JSON.stringify({kind:'capabilities',calls:[operation]})))
 expect(await f.run(prompt,{requestId,clientContext,clientCapabilities})).toEqual({kind:'capabilities',calls:[operation]})
 const receipt={requestId:operation.requestId,capability:operation.capability,status:'succeeded',data:{blocks:[]}}
 f.responses.push(request=>{
  expect(JSON.stringify(request.messages.find(message=>message.content.some(block=>block.text?.includes('sameRequestWebEvidence'))))).toContain('作者已发布')
  return answer('原文中的数值为 317。')
 })
 const reply=await f.run(prompt,{requestId,clientContext,clientCapabilities,clientReceipts:[receipt]})
 expect(reply.markdown).toContain('原文中的数值为 317。');expect(f.reads).toEqual([source])
 f.responses.push(request=>{expect(JSON.stringify(request.messages)).not.toContain('sameRequestWebEvidence');return answer('已阅读。')})
 await f.run('只讨论当前的笔记。',{clientContext,clientCapabilities})
})

it('discards source results if the account changes during a Notes lookup',async()=>{
 const f=await setup(),scope={snapshot:{ownerAccountId:'original',runtimeEpoch:'start'}}
 f.ctx.provide('eworkIntegrations',scope)
 f.pages.set(source,()=>{scope.snapshot={ownerAccountId:'other',runtimeEpoch:'next'};return '上一账号的未交付来源'})
 f.responses.push(()=>call('web_fetch',{url:source}))
 await expect(f.run('阅读这个作者的原文。')).rejects.toThrow('会话已变化')
 expect(f.requests).toHaveLength(1);expect(f.downloads).toEqual([])
})
