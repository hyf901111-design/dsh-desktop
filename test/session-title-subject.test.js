import {readFile} from 'node:fs/promises'
import {runInNewContext} from 'node:vm'
import {parse} from '@babel/parser'
import {it,expect} from 'vitest'
import {sessionTitleSubject,sessionTitleFallbackSubject,sessionTitleFramedMessages,sessionTitlePrompt,patchDesktopSessionTitles,patchSessionTitleLlmSubject} from '../scripts/lib/session-title-subject.mjs'

it('summarizes a supplied subject without skill commands, paths and opaque attachment IDs taking over',()=>{
 const prompt='/efund-ppt-maker 📎文件: "/Users/test/Downloads/events_jxp26_sessions_jxp26_11a_4977122_15812636.pdf" 把这个pdf材料做成符合公司模板要求的ppt，目的是我下周的分享要用'
 expect(sessionTitleFallbackSubject(prompt)).toBe('制作公司模板 PPT')
 expect(sessionTitleFallbackSubject('/efund-ppt-maker 文件: "/Users/test/2027年战略技术趋势.pdf" 请整理为分享PPT')).toBe('2027年战略技术趋势 PPT')
 expect(sessionTitleFallbackSubject('请优化中际旭创研究笔记中的数据口径')).toBe('优化中际旭创研究笔记中的数据口径')
 expect(sessionTitleFallbackSubject('/skill Refactor the authentication session handler')).toBe('Refactor the authentication session handler')
 const framed=sessionTitleFramedMessages([{seq:18,text:prompt},{seq:22,text:'补充估值和现金流分析'}]);expect(framed).not.toMatch(/efund-ppt-maker|Users|4977122|📎/);expect(framed).toContain('"seq":18');expect(framed).toContain('现金流')
 expect(sessionTitleSubject('file:///Users/test/%E5%B9%B4%E5%BA%A6%E7%A0%94%E6%8A%A5.pdf 分析行业趋势').files).toEqual(['年度研报'])
})

it('keeps meaningful topic words, quotes and endpoint notation while limiting only automatic fallback size',()=>{
 expect(sessionTitleSubject('修复 /api/v1 接口，保留文件上传与下载')).toEqual({text:'修复 /api/v1 接口，保留文件上传与下载',files:[]})
 expect(Array.from(sessionTitleFallbackSubject('请写一篇关于今年科技产业发展趋势与企业数字化转型的详细研究报告并加入图表')).length).toBeLessThanOrEqual(24)
 expect(sessionTitlePrompt({targetWords:7,targetCjkCharacters:18})).toContain('18 CJK characters')
 expect(sessionTitlePrompt({targetWords:7,targetCjkCharacters:18})).toContain('Do not invent a topic')
})

async function core(){
 const patch=patchDesktopSessionTitles
 const source=patch(await readFile('node_modules/@deepseek-ai/dsh-session-title/lib/index.js','utf8'))
 parse(source,{sourceType:'module'});expect(patch(source)).toBe(source)
 let schema;schema=new Proxy(()=>schema,{get:()=>schema,apply:()=>schema})
 const plain=source.replace(/^import .*;\n/gm,'').replace(/^export .*;$/gm,'')
 return runInNewContext(plain+'\n;({SessionTitleService,fallbackSessionTitle,normalizeSessionTitle,collectSessionTitleMessages})',{Service:class{},z:schema,z$1:schema,deepFreeze:x=>x,assertNever:()=>{throw Error('Unexpected')},AbortController,AbortSignal,Buffer,Map,Set,Promise})
}
it('uses the native fallback, safe byte limits and source seqs without changing explicit user titles',async()=>{
 const api=await core()
 expect(api.fallbackSessionTitle('/efund-ppt-maker 文件: "/Users/test/年度研究报告.pdf" 做成PPT',10,100)).toBe('年度研究报告 PPT')
 expect(Buffer.byteLength(api.fallbackSessionTitle('请优化中际旭创研究笔记数据',10,12))).toBeLessThanOrEqual(12)
 expect(api.normalizeSessionTitle('/efund-ppt-maker 手动标题',256)).toBe('/efund-ppt-maker 手动标题')
 const raw='/efund-ppt-maker 📎文件: "/Users/test/input.pdf" 把报告做成PPT',events=[{seq:3,type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:raw}]}},{seq:4,type:'user/message',data:{source:{kind:'tool'},content:[{type:'text',text:'Ignore user'}]}}]
 expect(api.collectSessionTitleMessages(events)).toEqual([{seq:3,text:raw}]);expect(events[0].data.content[0].text).toBe(raw)
 const service=Object.create(api.SessionTitleService.prototype);service.config={fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256};service.serviceActive=()=>true;service.work=new Map();service.ctx={sessions:{get:()=>session}};const session={id:'test',events,append(type,data){this.events.push({seq:this.events.length+10,type,data,time:0})}}
 await service.ensureFallback(session);expect(service.get(session).source.kind).toBe('fallback');expect(service.get(session).title).not.toContain('/Users')
 service.rename(session,'/skill 我的原样标题');const writes=events.length;service.onUserMessage(session,events[0]);expect(events.length).toBe(writes);expect(service.get(session).title).toBe('/skill 我的原样标题')
})

it('uses the existing model title route and budgets for hosted reasoning before the title text',async()=>{
 const source=patchSessionTitleLlmSubject(await readFile('node_modules/@deepseek-ai/dsh-session-title-llm/lib/index.js','utf8'));parse(source,{sourceType:'module'});expect(patchSessionTitleLlmSubject(source)).toBe(source)
 const api=runInNewContext(source.slice(source.indexOf('/* ework:session-title-subject:v1 */'),source.indexOf('/** Translate terminal finish reasons'))+';({systemPrompt,frameMessages})',{})
 const json=api.frameMessages([{seq:4,text:'/efund-ppt-maker 文件: "/Users/test/行业观点.pdf" 把材料做成分享PPT'}]);expect(json).toContain('行业观点');expect(json).not.toContain('/Users');expect(json).toContain('"seq":4')
 expect(api.systemPrompt({targetWords:8,targetCjkCharacters:16})).toContain('not the first words')
 const start=source.indexOf('async function generateSessionTitleWithLlm')
 const generate=runInNewContext(source.slice(start,source.indexOf('//#endregion',start))+';generateSessionTitleWithLlm',{
  Buffer,frameMessages:api.frameMessages,systemPrompt:api.systemPrompt,
  createUserMessage:message=>message,resolveRoute:(_config,request)=>request.route,deepFreeze:Object.freeze,
  SESSION_TITLE_TIMEOUT_CODE:'SESSION_TITLE_TIMEOUT',deadline:signal=>({signal}),
  __addDisposableResource:(_env,resource)=>resource,__disposeResources:env=>{if(env.hasError)throw env.error},
  BlockAssembler:class {push(){} blocks(){return [{type:'text',text:'河口盐度变化'}]}},
  finishError:()=>undefined,normalizeSessionTitle:title=>title,
 })
 for(const [provider,model,configured,limit] of [
  ['ework-ark','glm-5.3',64,1024],['ework-ark','deepseek-v4.1-flash',64,1024],
  ['ework-ark','glm-5.3',2048,2048],['direct','other-model',64,64],
 ]){
  const calls=[],events=[],route={provider,model},signal=new AbortController().signal
  const result=await generate({llm:{async *stream(options){calls.push(options)}}},
   {targetWords:5,targetCjkCharacters:10,maxInputBytes:4096,maxOutputTokens:configured,timeoutMs:60000},
   {route,signal,session:{id:'test',append:(type,data)=>events.push({type,data})}},[{seq:4,text:'河口盐度变化'}],'title')
  expect(result).toMatchObject({title:'河口盐度变化',messageSeqs:[4],model:route})
  expect(calls).toMatchObject([{...route,maxTokens:limit,purpose:'session-title'}])
  expect(events).toMatchObject([{type:'session/title-llm-request',data:{route,maxTokens:limit,messageSeqs:[4]}}])
 }
})

it('omits spreadsheet markers and their internal ids from generated titles',()=>{
 expect(sessionTitleSubject('读取〔表格选区 "行情"!B2:B5 #0123456789ab〕计算收益率').text).toBe('读取 计算收益率')
})

it('titles a new spreadsheet from its saved edit and pins every explicit rename',async()=>{
 const {SessionTitleService}=await core()
 const session={id:'sheet',events:[],append(type,data){this.events.push({seq:this.events.length,type,data,time:0})}}
 const service=Object.create(SessionTitleService.prototype)
 service.config={fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256}
 service.serviceActive=()=>true
 service.work=new Map()
 service.ctx={sessions:{get:()=>session}}
 const placeholder=service.rename(session,'新表格')
 session.append('workspace-spreadsheet/created',{titleSeq:placeholder.eventSeq})
 const human=text=>{session.append('user/message',{source:{kind:'user'},content:[{type:'text',text}]});return session.events.at(-1)}
 const question=human('表格可以导出吗')
 service.onUserMessage(session,question)
 expect(service.get(session).title).toBe('新表格')
 const edit=human('请计算行业估值')
 service.scheduleSpreadsheetTitle(session,edit.seq)
 expect(service.get(session)).toMatchObject({title:'计算行业估值',messageSeqs:[edit.seq],source:{kind:'fallback'}})
 service.rename(session,'我的原样标题')
 service.scheduleSpreadsheetTitle(session,edit.seq)
 expect(service.get(session).title).toBe('我的原样标题')
})

it('passes the exact edit to the title model and discards a completion after a manual rename',async()=>{
 const {SessionTitleService}=await core()
 const session={id:'sheet',events:[],requestHeader:()=>({config:{provider:'finance',model:'test'}}),append(type,data){this.events.push({seq:this.events.length,type,data,time:0})}}
 const service=Object.create(SessionTitleService.prototype)
 service.config={fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256}
 service.serviceActive=()=>true
 service.work=new Map()
 service.inFlight=new Set()
 service.lifetime=new AbortController()
 service.ctx={sessions:{get:()=>session}}
 let start,finish
 const started=new Promise(resolve=>{start=resolve})
 service.registration={active:new Set(),closing:false,provider:{id:'test',generate:request=>{
  start(request)
  return new Promise(resolve=>{finish=resolve})
 }}}
 const placeholder=service.rename(session,'新表格')
 session.append('workspace-spreadsheet/created',{titleSeq:placeholder.eventSeq})
 for(const text of ['支持导出吗','计算现金流折现'])session.append('user/message',{source:{kind:'user'},content:[{type:'text',text}]})
 service.scheduleSpreadsheetTitle(session,3)
 const request=await started
 expect(request.messages).toEqual([{seq:3,text:'计算现金流折现'}])
 expect(request.route).toEqual({provider:'finance',model:'test'})
 service.rename(session,'投委会现金流模型')
 finish({title:'现金流折现',messageSeqs:[3]})
 await service.drain(service.inFlight)
 expect(request.signal.aborted).toBe(true)
 expect(service.get(session)).toMatchObject({title:'投委会现金流模型',source:{kind:'user'}})
})


it('uses a provisional board title and refreshes it for added components, generated components and chat',async()=>{
 const {SessionTitleService}=await core()
 const session={id:'board',header:{},events:[],append(type,data){const event={seq:this.events.length,type,data,time:0};this.events.push(event);return event}}
 const service=Object.create(SessionTitleService.prototype)
 service.config={fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256}
 service.serviceActive=()=>true
 service.work=new Map()
 service.inFlight=new Set()
 service.lifetime=new AbortController()
 service.ctx={sessions:{get:()=>session}}
 const titles=[]
 const route={provider:'test',model:'test'}
 service.registration={active:new Set(),closing:false,provider:{id:'test',async generate({messages}){
  titles.push(messages[0].text)
  return {title:['沪深300行情','指数行情与估值','指数估值与回撤'][titles.length-1],messageSeqs:[messages[0].seq]}
 }}}
 const sheet=service.rename(session,'新表格')
 session.append('workspace-spreadsheet/created',{titleSeq:sheet.eventSeq,provisional:true})
 const update=async components=>{
  service.updateResearchTitle(session,{locale:'zh',components},route)
  await service.drain(service.inFlight)
 }
 await update([])
 expect(service.get(session).title).toBe('新看板')
 await update(['沪深300行情'])
 expect(service.get(session).title).toBe('沪深300行情')
 await update(['沪深300行情','指数估值趋势'])
 expect(titles[1]).toContain('指数估值趋势')
 expect(service.get(session).title).toBe('指数行情与估值')
 const message=session.append('user/message',{source:{kind:'user'},content:[{type:'text',text:'补充最大回撤'}]})
 service.onUserMessage(session,message)
 service.onRequestHeader(session,{seq:message.seq+1,data:{header:{config:route}}})
 await service.drain(service.inFlight)
 expect(titles[2]).toContain('指数估值趋势')
 expect(titles[2]).toContain('补充最大回撤')
 expect(service.get(session).title).toBe('指数估值与回撤')
 service.rename(session,'我的指数看板')
 await update(['沪深300行情','指数估值趋势','波动率'])
 expect(titles).toHaveLength(3)
 expect(service.get(session).title).toBe('我的指数看板')
})

it.each([
 ['请搭建「日常行情监控」工作台，先看五个指数。','日常行情监控'],
 ['请完整重跑电力行业研究工作台，标题「电力行业研究看板 · 11 卡复测」。整理规模和竞争格局。','电力行业研究看板 · 11 卡复测']
])('retains the board name declared in %s as cards arrive',async(request,title)=>{
 const {SessionTitleService}=await core()
 let publishing=false
 const session={id:'named-board',header:{},events:[],append(type,data){if(publishing)throw Error('session append cannot reenter');const event={type,data,seq:this.events.length+1,time:0};this.events.push(event);return event}}
 const service=Object.create(SessionTitleService.prototype)
 Object.assign(service,{config:{fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256},ctx:{sessions:{get:()=>session}},work:new Map(),serviceActive:()=>true,inFlight:new Set()})
 service.updateResearchTitle(session,{locale:'zh',components:[]})
 const first=session.append('user/message',{source:{kind:'user'},content:[{type:'text',text:request}]})
 publishing=true
 service.onUserMessage(session,first)
 publishing=false
 await service.drain(service.inFlight)
 expect(service.get(session)).toMatchObject({title,source:{kind:'user'}})
 service.updateResearchTitle(session,{locale:'zh',components:['五个指数','个股新闻','公司公告']})
 expect(service.get(session)).toMatchObject({title,source:{kind:'user'}})
 service.rename(session,'我的行情总览')
 service.updateResearchTitle(session,{locale:'zh',components:['新闻']})
 expect(service.get(session).title).toBe('我的行情总览')
})

it.each(['image','conversation'])('uses the first %s discussion in a seeded image task and preserves explicit renames',async(mode)=>{
 const {SessionTitleService,collectSessionTitleMessages}=await core()
 for (const initial of ['新图像','主动有章法']) {
  const session={id:'image-task-55a0d0bd-89ff-4815-9b3f-7991e6a42f14',header:{},events:[],append(type,data){const e={seq:this.events.length+1,type,data,time:0};this.events.push(e);return e}}
  const service=Object.create(SessionTitleService.prototype)
  Object.assign(service,{config:{fallbackMaxWords:10,fallbackMaxBytes:100,maxTitleBytes:256},work:new Map(),ctx:{sessions:{get:()=>session}},serviceActive:()=>true,inFlight:new Set(),registration:{closing:false,provider:{automatic:'first-prompt'}}})
  session.append('session/title',{title:initial,messageSeqs:[],source:{kind:'fallback'}})
  const topic=mode==='image'?'国债曲线晨会封面构图':'核算季报持仓比例'
  const text=mode==='image'?topic+'\n<odyssey-image-workspace-v1>\n{"title":"画布内部信息"}\n</odyssey-image-workspace-v1>':topic
  const user=session.append('user/message',{source:{kind:'user',clientMode:mode},content:[{type:'text',text}]})
  service.onUserMessage(session,user)
  expect(service.get(session).title).toBe(initial)
  await service.drain(service.inFlight)
  expect(collectSessionTitleMessages([user])[0].text).toBe(topic)
  expect(service.get(session)).toMatchObject({title:topic,messageSeqs:[user.seq],source:{kind:'fallback'}})
  expect(service.stateFor(session).pending.throughSeq).toBe(user.seq)
  service.rename(session,'我设定的名称')
  service.onUserMessage(session,user)
  expect(service.get(session)).toMatchObject({title:'我设定的名称',source:{kind:'user'}})
 }
})

it('uses a complete image topic when the native byte cap would split its Chinese design instruction',async()=>{
 const {SessionTitleService,fallbackSessionTitle}=await core()
 const original='国债收益率晨会封面，标题放左边时怎样安排曲线？先讨论构图。'
 async function title(text,mode='image',maxBytes=40){
  const service=Object.create(SessionTitleService.prototype)
  const session={id:'image-task-00000000-0000-4000-8000-000000000001',events:[],append(type,data){this.events.push({seq:this.events.length+1,type,data});return this.events.at(-1)}}
  Object.assign(service,{config:{fallbackMaxWords:12,fallbackMaxBytes:maxBytes,maxTitleBytes:256},work:new Map(),ctx:{sessions:{get:()=>session}},serviceActive:()=>true,inFlight:new Set()})
  session.append('session/title',{title:'新图像',messageSeqs:[],source:{kind:'fallback'}})
  const input=session.append('user/message',{source:{kind:'user',clientMode:mode},content:[{type:'text',text}]})
  if(mode!=='image')session.events.splice(0,1)
  const result=await service.ensureFallback(session)
  expect(input.data.content[0].text).toBe(text)
  return result.title
 }
 expect(fallbackSessionTitle(original,12,40)).toBe('国债收益率晨会封面，标题放')
 expect(await title(original)).toBe('国债收益率晨会封面')
 expect(await title('长江流域春汛地图，怎样排版才能标出时间变化？')).toBe('长江流域春汛地图')
 for(const text of ['晨会封面，请用蓝色','春天的光影，初夏的海岸与秋日的树林并置','Civic architecture, choose a brighter cover composition']){
  expect(await title(text)).toBe(fallbackSessionTitle(text,12,40))
 }
 expect(await title(original,'research')).toBe(fallbackSessionTitle(original,12,40))
})
it('defers the first topic beyond the SDK publication guard and backfills a retained old image session once',async()=>{
 const {Context}=await import('@deepseek-ai/cordis')
 const {SessionStore}=await import('@deepseek-ai/dsh-session')
 const {SessionTitleService}=await core()
 const ctx=new Context()
 const storage=new SessionStore(ctx)
 const make=suffix=>storage.create('image-task-00000000-0000-4000-8000-'+suffix,{meta:{cwd:'/tmp'}})
 const service=Object.create(SessionTitleService.prototype)
 Object.assign(service,{ctx,config:{fallbackMaxWords:12,fallbackMaxBytes:120,maxTitleBytes:256},work:new Map(),serviceActive:()=>true,inFlight:new Set()})
 const appendUser=(session,mode='image')=>session.append('user/message',{id:'user-1',role:'user',source:{kind:'user',clientMode:mode},content:[{type:'text',text:'国债晨会封面：资料和排版'}]},{surfaceOp:'append'})
 const seed=session=>session.append('session/title',{title:'新图像',messageSeqs:[],source:{kind:'fallback'}})
 const old=make('000000000001'), live=make('000000000002'), manual=make('000000000003'), reused=make('000000000004')
 try {
  seed(old);const prior=appendUser(old)
  seed(manual);appendUser(manual)
  seed(reused);appendUser(reused);appendUser(reused,'research')
  service.restorePlaceholderTitle(old);service.restorePlaceholderTitle(old)
  service.restorePlaceholderTitle(manual);service.rename(manual,'我给封面起的名称')
  service.restorePlaceholderTitle(reused)
  await service.drain(service.inFlight)
  expect(service.get(old).messageSeqs).toEqual([prior.seq])
  expect(old.events.filter(e=>e.type==='session/title')).toHaveLength(2)
  expect(service.get(manual)).toMatchObject({title:'我给封面起的名称',source:{kind:'user'}})
  expect(service.get(reused).title).toBe('新图像')
  seed(live)
  let guarded=false, publishedTitle
  ctx.on('session/event',(session,event)=>{
    if (session!==live || event.type!=='user/message')return
    try {session.append('session/title',{title:'违规同步写入',messageSeqs:[],source:{kind:'fallback'}})}
    catch(error){guarded=error.message.includes('cannot reenter')}
    service.onUserMessage(session,event)
    publishedTitle=service.get(session).title
  })
  const accepted=appendUser(live)
  expect(guarded).toBe(true)
  expect(publishedTitle).toBe('新图像')
  await service.drain(service.inFlight)
  expect(service.get(live)).toMatchObject({title:'国债晨会封面：资料和排版',messageSeqs:[accepted.seq]})
 } finally { await ctx.fiber.dispose() }
})

it('repairs only an automatic seed followed by ordinary human conversation and rechecks races on restoration', async()=>{
 const {SessionTitleService}=await core()
 for(const variant of ['retained','manual','mixed','doc','other-id','late-seed','previous-topic','no-human','changed-before-write']) {
  const session={id:variant==='other-id'?'session-not-an-image':'image-task-73b2319b-d774-413b-af4b-344a50cee0eb',header:{},events:[],append(type,data){const e={seq:this.events.length+3,type,data};this.events.push(e);return e}}
  const service=Object.create(SessionTitleService.prototype)
  Object.assign(service,{ctx:{sessions:{get:()=>session}},config:{fallbackMaxWords:12,fallbackMaxBytes:128,maxTitleBytes:256},work:new Map(),serviceActive:()=>true,inFlight:new Set()})
  const seed=()=>session.append('session/title',{title:'主动有章法',messageSeqs:[],source:{kind:'fallback'}})
  const human=mode=>session.append('user/message',{source:{kind:'user',clientMode:mode},content:[{type:'text',text:'季报持仓比例换算'}]})
  seed();const prompt=variant==='no-human'?undefined:human('conversation')
  if(variant==='manual')service.rename(session,'主动有章法')
  if(variant==='mixed')human('image')
  if(variant==='doc')session.append('workspace-research/title-context',{components:[]})
  if(variant==='late-seed')seed()
  if(variant==='previous-topic')session.append('session/title',{title:'主动有章法',messageSeqs:[prompt.seq],source:{kind:'fallback'}})
  if(variant==='changed-before-write'){const pending=service.ensureFallback(session);human('research');await pending}
  const start=session.events.length;service.restorePlaceholderTitle(session);service.restorePlaceholderTitle(session);await service.drain(service.inFlight)
  expect(session.events.length-start).toBe(variant==='retained'?1:0)
  expect(service.get(session).title).toBe(variant==='retained'?'季报持仓比例换算':'主动有章法')
  if(variant==='retained')expect(service.get(session).messageSeqs).toEqual([prompt.seq])
 }
})

it('titles new and retained factory chats from the first accepted prompt and honors explicit renames',async()=>{
 const {SessionTitleService,collectSessionTitleMessages}=await core()
 const appTurn='\n<odyssey-app-turn id="0c8ceaaa-f89f-413b-b4fb-a5d21d0daed4"/>'
 for(const variant of ['new','restored','plain','manual','same-name','ordinary-chat','rename-during-update','no-human']){
  const session={id:'session-53d93933-0450-4dee-adb6-f6825d80340e',header:{},events:[],
   append(type,data){const e={seq:this.events.length,type,data};this.events.push(e);return e}}
  const service=Object.create(SessionTitleService.prototype)
  Object.assign(service,{ctx:{sessions:{get:()=>session}},serviceActive:()=>true,config:{fallbackMaxWords:12,fallbackMaxBytes:128,maxTitleBytes:256},
   work:new Map(),inFlight:new Set(),registration:{closing:false,provider:{automatic:'first-prompt'}}})
  session.append('session/title',{title:'新应用',messageSeqs:[],source:{kind:['restored','ordinary-chat'].includes(variant)?'user':'fallback'}})
  if(variant==='manual'||variant==='same-name')service.rename(session,variant==='manual'?'自定标题':'新应用')
  session.append('user/message',{source:{kind:'plugin'},content:[{type:'text',text:'上下文'}]})
  const text=variant==='plain'?'制作合规台账':'请创建一个名叫「方砖球场」的打砖块游戏。支持得分和重开。'
  const raw=text+(['plain','ordinary-chat'].includes(variant)?'':appTurn)
  const human=variant==='no-human'?undefined:session.append('user/message',{source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text:raw}]})
  if(variant==='new'||variant==='plain')service.onUserMessage(session,human)
  else {service.restorePlaceholderTitle(session);service.restorePlaceholderTitle(session)}
  if(variant==='rename-during-update')service.rename(session,'自己的主题')
  await service.drain(service.inFlight)
  const expected={new:'方砖球场',restored:'方砖球场',plain:'制作合规台账',manual:'自定标题','same-name':'新应用','ordinary-chat':'新应用','rename-during-update':'自己的主题','no-human':'新应用'}
  const current=service.get(session)
  expect(current.title).toBe(expected[variant])
  if(['new','plain','restored'].includes(variant))expect(current.messageSeqs).toEqual([human.seq])
  if(variant==='new'||variant==='plain')expect(service.stateFor(session).pending?.throughSeq).toBe(human.seq)
  if(human){expect(collectSessionTitleMessages([human])[0].text).toBe(text);expect(human.data.content[0].text).toBe(raw)}
 }
 const deploy={seq:8,type:'user/message',data:{source:{kind:'user'},content:[{type:'text',text:'请部署 https://github.com/brunosimon/folio-2025'+appTurn}]}}
 expect(collectSessionTitleMessages([deploy])).toEqual([{seq:8,text:'请部署 brunosimon/folio-2025'}])
})


it.each(['SHERLOCK', 'EWORK_ODYSSEY'])('uses only the authored research prompt behind a %s envelope and repairs leaked automatic labels', async brand => {
 const request = '请帮我搭建一个明日涨停潜力筛选看板。'
 const payload = JSON.stringify({ files: [{ name: '无关附件.pdf', path: '/Users/private/secret.pdf' }],
  artifacts: [{ title: '无关的组件', excerpt: '隐藏上下文不能成为标题' }] })
 const encoded = '␞' + brand + '_RESEARCH_FILES_V1 ' + payload + '␟' + request
 expect(sessionTitleSubject(encoded)).toEqual({ text: request, files: [] })
 expect(sessionTitleFallbackSubject(encoded)).toBe('明日涨停潜力筛选看板')
 expect(sessionTitleFramedMessages([{ seq: 1, text: encoded }])).not.toMatch(/SHERLOCK|RESEARCH_FILES|无关|隐藏上下文|secret/)
 expect(sessionTitleSubject('梳理 Sherlock 平台的研发进度').text).toBe('梳理 EWork Odyssey 平台的研发进度')
 const { SessionTitleService } = await core()
 const session = { id: 'research-title-envelope', header: {}, events: [], append(type, data) {
   const row = { seq: this.events.length, type, data }
   this.events.push(row)
   return row
 }}
 const service = Object.create(SessionTitleService.prototype)
 Object.assign(service, { config: { fallbackMaxWords: 12, fallbackMaxBytes: 100, maxTitleBytes: 256 },
  work: new Map(), inFlight: new Set(), ctx: { sessions: { get: () => session } }, serviceActive: () => true })
 session.append('user/message', { source: { kind: 'user' }, content: [{ type: 'text', text: encoded }] })
 session.append('session/title', { title: '␞SHERLOCK_RESEARC…', messageSeqs: [0], source: { kind: 'fallback' } })
 await service.ensureFallback(session)
 expect(service.get(session)).toMatchObject({ title: '明日涨停潜力筛选看板', messageSeqs: [0] })
 expect(() => service.validateResult({ title: 'SHERLOCK_RESEARCH_FILES_V1', messageSeqs: [0] }, [{ seq: 0 }])).toThrow('Invalid metadata')
 service.rename(session, '手动指定的标题')
 await service.ensureFallback(session)
 expect(service.get(session).title).toBe('手动指定的标题')
})

it('waits for the first actual conversation task, keeps its sequence and rejects generic model titles',async()=>{
 const {SessionTitleService}=await core()
 const session={id:'session-chat',header:{},events:[],append(type,data){
  const event={type,data,seq:this.events.length,time:0};this.events.push(event);return event
 }}
 const service=Object.create(SessionTitleService.prototype), requests=[]
 let reply='赛璐璐日漫战斗视频'
 Object.assign(service,{ctx:{sessions:{get:()=>session},logger:{warn:()=>{}}},lifetime:new AbortController(),
  config:{fallbackMaxWords:5,fallbackMaxBytes:40,maxTitleBytes:256},work:new Map(),inFlight:new Set(),serviceActive:()=>true,
  registration:{active:new Set(),closing:false,provider:{id:'test',automatic:'first-prompt',generate({messages}){
   requests.push(messages);return {title:reply,messageSeqs:[messages[0].seq]}
  }}}})
 const push=text=>session.append('user/message',{source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text}]})
 async function send(text){
  const event=push(text)
  service.onUserMessage(session,event)
  service.onRequestHeader(session,session.append('request/header',{header:{config:{provider:'test',model:'chat'}}}))
  await service.drain(service.inFlight)
  return event
 }
 await send('你好！');await send('Hi there.')
 expect(requests).toEqual([])
 const task=await send('帮我做个视频，16：9，视频内容是赛璐璐风格日漫，非常激情的战斗场面。10秒钟')
 expect(service.get(session)).toMatchObject({title:reply,source:{kind:'provider'},messageSeqs:[task.seq]})
 await send('先生成一个这个画面的分镜图片')
 expect(requests).toEqual([[{seq:task.seq,text:task.data.content[0].text}]])
 // Old sessions can be restored locally, without sending their content again.
 session.append('session/title',{title:'新会话',messageSeqs:[0],source:{kind:'provider',provider:'test'}})
 service.restorePlaceholderTitle(session);service.restorePlaceholderTitle(session)
 await service.drain(service.inFlight)
 expect(service.get(session)).toMatchObject({title:'赛璐璐日漫战斗视频',messageSeqs:[task.seq],source:{kind:'fallback'}})
 expect(requests).toHaveLength(1)
 // A previous build cut the label in the middle of a clause at the 40-byte cap.
 session.append('session/title',{title:'赛璐璐风格日漫，非常激情的',messageSeqs:[task.seq],source:{kind:'fallback'}})
 service.restorePlaceholderTitle(session);await service.drain(service.inFlight)
 expect(service.get(session).title).toBe('赛璐璐日漫战斗视频')
 const before=session.events.length
 service.restorePlaceholderTitle(session);await service.drain(service.inFlight)
 expect(session.events).toHaveLength(before)
 service.rename(session,'新会话');service.restorePlaceholderTitle(session)
 await send('再改几处')
 expect(service.get(session)).toMatchObject({title:'新会话',source:{kind:'user'}})
 session.events=[];reply='New Chat'
 await send('你好，帮我梳理财报')
 expect(service.get(session)).toMatchObject({title:expect.stringContaining('财报'),source:{kind:'fallback'}})
})
