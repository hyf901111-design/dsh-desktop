import {createHash,randomUUID} from 'node:crypto'
import {EventEmitter} from 'node:events'
import {readFile} from 'node:fs/promises'
import {expect,it,vi} from 'vitest'
import {registerAppFactory} from '../packages/dsh-research-task-runtime/app-factory.js'
import {registerFirstResponseEffort} from '../packages/dsh-research-task-runtime/first-response-effort.js'
import {clientModeTurn,routeModeTools} from '../packages/dsh-research-task-runtime/client-mode-profile.js'
import {clientSdkTools} from '../packages/dsh-research-task-runtime/client-sdk-tools.js'
import {allowTaskOpening} from '../packages/dsh-research-task-runtime/model-task-replies.js'
import {importStaticApp} from '../packages/dsh-research-task-runtime/app-factory-import.js'
import {appFactoryRepositories,readAppRepository} from '../packages/dsh-research-task-runtime/app-factory-repository.js'
import {generateAppFactoryIcon} from '../packages/dsh-research-task-runtime/app-factory-icon.js'
import {serializeFactoryBundle,withFactoryBundleEdit} from '../src/shared/app-factory-bundle'
import {bindAppFactoryAgent} from '../src/preload/app-factory/agent'

it('opens a running app with a large embedded runtime and reads its live controls', async () => {
  const authorSource = '<!doctype html><button>选择旧稿</button>'
  const context = { id: 'compare', title: '文档比对', description: '比较新旧文档', mode: 'run',
    html: authorSource + '<!--' + 'x'.repeat(2_300_000) + '-->' }
  const observations = { text: '选择旧稿', controls: [{ ref: 'c1', text: '选择旧稿' }] }
  const observed = vi.fn(() => observations)
  const fetch = vi.fn(async (_url, { body }) => {
    const request = JSON.parse(body)
    if (request.op !== 'open') return Response.json({ ok: true })
    if (Buffer.byteLength(body) > 2_300_000) return Response.json({ error: '应用输入过大。' }, { status: 400 })
    if (request.context.mode === 'author') {
      return new Response(JSON.stringify({ end: true }) + '\n', { headers: { 'x-app-turn': randomUUID() } })
    }
    const messages = [{ ready: true, key: 'qa' }, { requestId: 'inspect', args: { op: 'observe' } }, { end: true }]
    return new Response(messages.map(value => JSON.stringify(value)).join('\n') + '\n',
      { headers: { 'x-app-turn': randomUUID() } })
  })
  const doc = Object.assign(new EventTarget(), { defaultView: { fetch, AbortController, setTimeout, clearTimeout }, body: { dataset: {} } })
  const agent = bindAppFactoryAgent(doc, {
    getContext: () => context, observe: observed, onArtifact: vi.fn(), onControl: vi.fn()
  })
  const packets = () => fetch.mock.calls.map(([, options]) => JSON.parse(options.body))
  try {
    const prompt = '请根据当前应用实际呈现的内容，介绍它的主要用途。'
    await expect(agent.prepare('compare-chat', prompt)).resolves.toMatchObject({ id: expect.any(String) })
    expect(packets()[0]).toMatchObject({ prompt, context: { ...context, html: '' } })
    await vi.waitFor(() => expect(packets()).toContainEqual(expect.objectContaining({ op: 'ack', requestId: 'inspect', result: observations })))
    expect(observed).toHaveBeenCalledWith('compare')
    context.mode = 'author'
    context.html = authorSource
    await agent.prepare('compare-draft', '修改按钮')
    expect(packets().at(-1)?.context.html).toBe(authorSource)
  } finally { agent.dispose() }
})

const abort=()=>new AbortController().signal
const enter=(body={})=>({op:'open',sessionId:'native_session',prompt:'请做计数器',context:{id:'board',title:'应用',description:'说明',mode:'author',html:''},...body})
function response(onWrite) {
  const res=new EventEmitter()
  res.writeHead=vi.fn();res.write=value=>onWrite?.(JSON.parse(value));res.end=vi.fn()
  return res
}
function setup(sessions, visible=['app_factory'], code=false) {
  const handlers={},definitions=[]
  const ctx={sessions,on(name,fn){handlers[name]=fn;return vi.fn()},tools:{schemas:()=>visible.map(name=>({name})),get:name=>visible.includes(name),modeFor:()=>code?'code':'native',register(def){definitions.push(def);return vi.fn()},guard(fn){handlers.guard=fn;return vi.fn()}},
    webServer:{register({handler}){handlers.route=handler;return vi.fn()}}}
  const dispose=registerAppFactory(ctx,{isTrustedRequest:()=>true,checkPrivate:()=>{},readBody:req=>req.body})
  const rpc=(body,res)=>handlers.route({method:'POST',body},res??response())
  return {handlers,tool:definitions[0],rpc,dispose}
}

it('seeds an automatic title exactly once, even when persistence must be retried',async()=>{
 const sessionId='session-53d93933-0450-4dee-adb6-f6825d80340e'
 const session={header:{},events:[],append(type,data){this.events.push({type,data})}}
 const flush=vi.fn().mockResolvedValue(true).mockResolvedValueOnce(false)
 const factory=setup({get:id=>id===sessionId?session:undefined,flush})
 try {
  const seed=async()=>{
   const res=response()
   await factory.rpc({op:'seed-title',sessionId},res)
   return res.writeHead.mock.calls[0][0]
  }
  expect(await seed()).toBe(400);expect(await seed()).toBe(200)
  expect(session.events).toEqual([{type:'session/title',data:{title:'新应用',source:{kind:'fallback'},messageSeqs:[]}}])
  session.append('session/title',{title:'我自己的名字',source:{kind:'user'},messageSeqs:[]})
  expect(await seed()).toBe(200);expect(session.events).toHaveLength(2)
  session.events=[{type:'user/message',data:{source:{kind:'user'}}}]
  expect(await seed()).toBe(200);expect(session.events).toHaveLength(1)
 }finally{factory.dispose()}
})

async function openTurn(factory, input, acknowledge) {
 let key,id
 const res=response(packet=>{
   if(packet.ready){key=packet.key;return}
   void factory.rpc({op:'ack',id,key,requestId:packet.requestId,result:acknowledge(packet.args)})
 })
 await factory.rpc(input,res)
 id=res.writeHead.mock.calls[0][1]['x-app-turn']
 const message={id:'human',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
 const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]},agent={session}
 const request=await factory.handlers['agent/request-context']({agent},async()=>({messages:[message],tools:[{name:'bash'},{name:'app_factory'}]}))
 return {request,exec:{agent,signal:abort()},session,res}
}

const prototypeContext = {...enter().context, surface:'prototype', html:'<!doctype html><main>Existing app draft</main>'}

it.each([
 ['author', 'prototype', '在原型中添加一个确定按钮', ['read_prototype','edit_prototype']],
 ['author', 'prototype', '检查画板。不要修改原型。', ['read_prototype']],
 ['author', 'prototype', 'Describe the board. Do not edit the prototype.', ['read_prototype']],
 ['author', undefined, '修改应用', ['save','read_source']],
 ['run', undefined, '读取已发布应用', ['observe']]
])('scopes %s app operations to its %s surface for %s',async(mode,surface,prompt,expected)=>{
 const factory=setup(undefined,['app_factory','create_goal','get_goal','update_goal'])
 const packets=[]
 try {
  const {exec,session}=await openTurn(factory,enter({context:{...prototypeContext,mode,surface},prompt}),args=>{packets.push(args);return {}})
  const request=await factory.handlers['agent/request-context']({agent:exec.agent},()=>({messages:[session.events[0].data],tools:[factory.tool,{name:'create_goal'}]}))
  const tool=request.tools.find(tool=>tool.name==='app_factory')
  const operations=tool.parameters.properties.op.enum
  if(surface==='prototype') {
   expect(operations).toEqual(expected)
   expect(Object.keys(tool.parameters.properties).sort()).toEqual(expected.length===2?['changes','offset','op']:['offset','op'])
   expect(request.tools.map(tool=>tool.name)).toEqual(['app_factory'])
   expect(factory.handlers.guard({...exec,name:'create_goal'})).toBeTruthy()
   expect(JSON.stringify(request.messages)).not.toContain('Existing app draft')
  } else {
   expect(operations).toEqual(expect.arrayContaining(expected))
   expect(operations).not.toContain('read_prototype')
   expect(operations).not.toContain('edit_prototype')
   expect(tool.parameters.properties).not.toHaveProperty('changes')
  }
  const refused=surface==='prototype' ? [
   {op:'save',html:'<!doctype html><main>Other app</main>'},
   {op:'patch',edits:[{find:'draft',replace:'updated'}]},
   {op:'deploy',repository:'example/other'},
   {op:'observe'},
   ...(expected.length===1 ? [{op:'edit_prototype',changes:[{action:'add',kind:'rect',x:20,y:20}]}] : [])
  ] : [{op:'read_prototype'},{op:'edit_prototype',changes:[{action:'add',kind:'rect',x:20,y:20}]}]
  for(const args of refused) {
   expect(factory.handlers.guard({...exec,name:'app_factory',arguments:args})).toBeTruthy()
   await expect(factory.tool.execute(args,exec)).rejects.toThrow()
  }
  expect(packets).toEqual([])
 } finally {factory.dispose()}
})

it('restricts the code SDK schema and nested dispatch on the prototype',async()=>{
 const factory=setup(undefined,['app_factory','create_goal','run_code'],true)
 try {
  const {exec,session}=await openTurn(factory,enter({context:prototypeContext,prompt:'只看画板。'}),()=>({}))
  const request=await factory.handlers['agent/request-context']({agent:exec.agent},()=>({messages:[session.events[0].data],
   tools:[factory.tool,{name:'create_goal'}],[clientSdkTools]:{}}))
  expect(request.tools.map(tool=>tool.name)).toEqual(['app_factory'])
  expect(request.tools[0].parameters.properties.op.enum).toEqual(['read_prototype'])
  expect(factory.handlers.guard({...exec,name:'app_factory',parent:'run_code',arguments:{op:'edit_prototype'}})).toBeTruthy()
  expect(factory.handlers.guard({...exec,name:'app_factory',parent:'run_code',arguments:{op:'read_prototype'}})).toBeUndefined()
 } finally {factory.dispose()}
})

it.each([
 {context:{...prototypeContext,mode:'run'}},
 {context:{...prototypeContext,surface:'other'}},
 {context:prototypeContext,goal:true,prompt:''},
 {context:prototypeContext,previewMarks:{}}
])('rejects incompatible prototype admissions',async overrides=>{
 const factory=setup(), res=response()
 try {
  await factory.rpc(enter(overrides),res)
  expect(res.writeHead.mock.calls[0][0]).toBe(400)
 } finally {factory.dispose()}
})

it('forwards bounded prototype read and edit packets and requires a native save receipt',async()=>{
 const factory=setup(), packets=[]
 const visible={x:0,y:0,width:600,height:400}
 const board={items:[{id:'existing',kind:'button',x:10,y:10,width:100,height:32,text:'确定',editable:true}],total:41,nextOffset:40,visible}
 const lastPage={items:[{id:'old',kind:'rect',x:40,y:40,width:48,height:48,editable:true}],total:41,visible}
 const receipt={saved:true,created:['fresh'],updated:1,removed:1,revision:2}
 const changes=[{action:'add',kind:'checkbox',x:20,y:30,text:'确认',checked:false},
  {action:'update',id:'existing',width:160},{action:'remove',id:'old'}]
 try {
  const {exec}=await openTurn(factory,enter({context:prototypeContext}),args=>{
   packets.push(args)
   if(args.op==='read_prototype')return args.offset ? lastPage : board
   return packets.length===3 ? receipt : {...receipt,saved:'true'}
  })
  await expect(factory.tool.execute({op:'read_prototype'},exec)).resolves.toEqual(board)
  await expect(factory.tool.execute({op:'read_prototype',offset:40},exec)).resolves.toEqual(lastPage)
  await expect(factory.tool.execute({op:'edit_prototype',changes},exec)).resolves.toEqual(receipt)
  await expect(factory.tool.execute({op:'edit_prototype',changes},exec)).rejects.toThrow(/保存回执/u)
  expect(packets).toEqual([{op:'read_prototype',offset:0},{op:'read_prototype',offset:40},{op:'edit_prototype',changes},{op:'edit_prototype',changes}])
 } finally {factory.dispose()}
})

it('rejects invalid prototype changes and pagination before contacting the native board',async()=>{
 const factory=setup(), packets=[]
 const add={action:'add',kind:'frame',x:10,y:10}
 const invalid=[{op:'read_prototype',offset:-1},{op:'read_prototype',offset:1.5},
  {op:'read_prototype',offset:Number.MAX_SAFE_INTEGER+1},{op:'read_prototype',html:'draft'},
  ...[[],Array(41).fill(add),Array.from({length:11},(_,i)=>({action:'remove',id:'item'+i})),
   [{action:'add',kind:'frame',x:10}], [{...add,id:'new'}],[{...add,x:1000001}], [{...add,width:0}],
   [{...add,text:'a'.repeat(1001)}], [{...add,checked:true}],[{...add,html:'draft'}],
   [{action:'update',id:'current'}],[{action:'update',id:'',text:'New'}],[{action:'remove',id:'old',x:1}]]
   .map(changes=>({op:'edit_prototype',changes}))]
 try {
  const {exec}=await openTurn(factory,enter({context:prototypeContext}),args=>{packets.push(args);return {saved:true}})
  for(const args of invalid)await expect(factory.tool.execute(args,exec)).rejects.toThrow()
  expect(packets).toEqual([])
 } finally {factory.dispose()}
})

it.each([
 ['在原型中画一个登录页','read_prototype'],
 ['只读。检查原型。','read_prototype']
])('keeps output-limit recovery within prototype scope for %s',async(prompt,firstOp)=>{
 const factory=setup()
 try {
  const {exec,request}=await openTurn(factory,enter({context:prototypeContext,prompt}),()=>({}))
  const notice=factory.handlers['agent/output-limit']({...exec,request},()=>undefined).notice.content[0].text
  expect(notice).toContain(firstOp)
  expect(notice).not.toMatch(/\b(?:save|patch|deploy)\b/u)
  if(prompt.startsWith('只读'))expect(notice).not.toContain('edit_prototype')
 } finally {factory.dispose()}
})

it.each([false,true])('keeps the native question available from the first app step in code mode %s and continues from its actual answer',async code=>{
 const offered=code?[{name:'run_code'}]:[{name:'app_factory'},{name:'ask_user_question'}]
 const factory=setup(undefined,['app_factory','ask_user_question','run_code'],code)
 try{
  const input=enter({prompt:'创建一个离线的设备借还应用。先用输入框选项让我选择视觉主题。等我提交后再写应用，包含设备库存、借出与归还登记、即将到期筛选和统计看板，以及浏览器本地存储。保存后用应用预览操作借出、归还和筛选。'}),res=response()
  await factory.rpc(input,res)
  const id=res.writeHead.mock.calls[0][1]['x-app-turn']
  const message={id:'human',role:'user',source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]},agent={session}
  const mode=clientModeTurn(session)
  allowTaskOpening(mode)
  const request=(step,messages)=>factory.handlers['agent/request-context']({agent,turn:1,step},async()=>routeModeTools({messages,tools:offered},mode))
  const first=await request(1,[message])
  expect(first.tools.map(item=>item.name)).toEqual(code?['run_code']:['app_factory','ask_user_question'])
  expect(first.system).toContain('单独调用 ask_user_question')
  expect(first.system).toContain('可逆的默认值直接推进')
  expect(factory.handlers.guard({agent,name:'ask_user_question'})).toBeUndefined()
  const call={id:'question-call',role:'assistant',content:[{type:'tool-call',id:'platform',name:'ask_user_question',arguments:'{}'}]}
  const answer={id:'question-answer',role:'tool',source:{kind:'tool',callId:'platform'},content:[{type:'tool-result',content:[{type:'text',text:'用户选择网页版本'}]}]}
  expect((await request(2,[message,call,answer])).messages.map(item=>item.id)).toEqual(['human','question-call','question-answer'])
 }finally{factory.dispose()}
})

it('keeps the workspace connected from inbox claim through a long-running turn and closes it at turn end',async()=>{
 vi.useFakeTimers()
 const factory=setup()
 try {
  const input=enter(), saved=[]
  let id,key
  const res=response(packet=>{
   if(packet.ready){key=packet.key;return}
   saved.push(packet.args.html)
   void factory.rpc({op:'ack',id,key,requestId:packet.requestId,result:{saved:true}})
  })
  await factory.rpc(input,res)
  id=res.writeHead.mock.calls[0][1]['x-app-turn']
  const message={id:'long-turn',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]}
  const agent={session}, turn=8
  factory.handlers['agent/inbox/claimed']({agent,message,turn})
  vi.advanceTimersByTime(16*60*1000)
  expect(res.end).not.toHaveBeenCalled()
  const request=await factory.handlers['agent/request-context']({agent,turn,step:2},()=>({messages:[message],tools:[factory.tool]}))
  expect(request.tools.map(tool=>tool.name)).toContain('app_factory')
  vi.advanceTimersByTime(16*60*1000)
  const html='<!doctype html><main>素材清单</main>', exec={agent,signal:abort()}
  await expect(factory.tool.execute({op:'save',html},exec)).resolves.toEqual({saved:true})
  expect(saved).toEqual([html])
  factory.handlers['session/event'](session,{type:'turn/end',data:{turn}})
  expect(res.end).toHaveBeenCalledOnce()
  await expect(factory.tool.execute({op:'read_source'},exec)).rejects.toThrow()
 } finally {factory.dispose();vi.useRealTimers()}
})

it('restores the same running app channel after a transport disconnect and replays its pending request',async()=>{
 const factory=setup()
 try{
  const input=enter()
  let key
  const original=response(packet=>{if(packet.ready)key=packet.key})
  await factory.rpc(input,original)
  const id=original.writeHead.mock.calls[0][1]['x-app-turn']
  const message={id:'running',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]},agent={session},turn=9
  const request=()=>factory.handlers['agent/request-context']({agent,turn,step:9},()=>({messages:[message],tools:[factory.tool]}))
  await request()
  original.emit('close')
  const invalid=response()
  await factory.rpc({op:'resume',id,key:'wrong'},invalid)
  expect(invalid.writeHead.mock.calls[0][0]).toBe(409)
  expect((await request()).tools.map(tool=>tool.name)).toContain('app_factory')
  const pending=factory.tool.execute({op:'observe'},{agent,signal:abort()})
  const resumed=response(packet=>{
   if(packet.requestId)void factory.rpc({op:'ack',id,key,requestId:packet.requestId,result:{text:'原有预览'}})
  })
  await factory.rpc({op:'resume',id,key},resumed)
  expect(resumed.writeHead.mock.calls[0][0]).toBe(200)
  await expect(pending).resolves.toEqual({text:'原有预览'})
  factory.handlers['session/event'](session,{type:'turn/end',data:{turn}})
  expect(resumed.end).toHaveBeenCalledOnce()
  const ended=response()
  await factory.rpc({op:'resume',id,key},ended)
  expect(ended.writeHead.mock.calls[0][0]).toBe(409)
 }finally{factory.dispose()}
})

it('delivers a cancelled asset operation after reconnect instead of replaying it',async()=>{
 const factory=setup()
 try{
  const input=enter({prompt:'下载授权的 GLB 模型'})
  let key
  const original=response(packet=>{if(packet.ready)key=packet.key})
  await factory.rpc(input,original)
  const id=original.writeHead.mock.calls[0][1]['x-app-turn']
  const message={id:'running-import',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]},agent={session}
  await factory.handlers['agent/request-context']({agent,turn:8,step:1},()=>({messages:[message],tools:[factory.tool]}))
  const controller=new AbortController()
  const result=factory.tool.execute({op:'import_model',url:'https://example.org/asset.glb'},{agent,signal:controller.signal})
  original.emit('close')
  controller.abort()
  await expect(result).rejects.toThrow('素材导入已停止')
  const packets=[]
  await factory.rpc({op:'resume',id,key},response(packet=>packets.push(packet)))
  expect(packets).toEqual([{ready:true,key},{cancelRequest:expect.any(String)}])
 }finally{factory.dispose()}
})

it('records a blocking interruption when the active app channel cannot reconnect',async()=>{
 vi.useFakeTimers()
 const factory=setup()
 try{
  const input=enter()
  const original=response()
  await factory.rpc(input,original)
  const id=original.writeHead.mock.calls[0][1]['x-app-turn']
  const message={id:'running',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:message}]},agent={session}
  const request=()=>factory.handlers['agent/request-context']({agent,turn:12,step:3},()=>({messages:[message],tools:[factory.tool]}))
  await request()
  original.emit('close')
  await vi.advanceTimersByTimeAsync(8100)
  await expect(request()).rejects.toMatchObject({failure:{code:'APP_FACTORY_WORKSPACE_DISCONNECTED'}})
 }finally{factory.dispose();vi.useRealTimers()}
})

it.each([[false,15*60*1000],[true,15000]])('expires an unclaimed workspace (goal %s)',async(goal,timeout)=>{
 vi.useFakeTimers()
 const factory=setup()
 try {
  const res=response()
  await factory.rpc(enter({goal,prompt:''}),res)
  vi.advanceTimersByTime(timeout-1)
  expect(res.end).not.toHaveBeenCalled()
  vi.advanceTimersByTime(1)
  expect(res.end).toHaveBeenCalledOnce()
 } finally {factory.dispose();vi.useRealTimers()}
})

it.each([false,true])('offers registered search and page reading to the bound app and its dispatch guard (code mode %s)',async code=>{
 const visible=['run_code','app_factory','web_search','web_fetch','bash']
 const factory=setup(undefined,visible,code)
 try {
   const {session,exec}=await openTurn(factory,enter({prompt:'在网上找公开授权的游戏角色模型'}),()=>({}))
   const request=names=>factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:2},
     async()=>({messages:[session.events[0].data],tools:names.map(name=>({name}))}))
   const offered=await request(code?['run_code']:visible)
   expect(offered.tools.map(tool=>tool.name)).toEqual(code?['run_code']:['app_factory','web_search','web_fetch'])
   expect(offered.system).toContain('web_search、web_fetch')
   for(const name of ['web_search','web_fetch'])expect(factory.handlers.guard({...exec,name})).toBeUndefined()
   expect(factory.handlers.guard({...exec,name:'bash'})).toBeTruthy()
   const restricted=await request(['app_factory'])
   expect(restricted.system).not.toContain('应用对话可以调用')
   expect(factory.handlers.guard({...exec,name:'web_search'})).toBeTruthy()
 } finally {factory.dispose()}
})

it.each(['author','run'])('respects live lookup permission independently of the offline %s app',async mode=>{
 const names=['app_factory','web_search','web_fetch','bash']
 for(const [prompt,online] of [['制作一个离线应用，先查网上资料，再读取官网说明。',true],['请勿联网，只用本地资料修改应用。',false]]){
  const factory=setup(undefined,names)
  try {
   const {session,exec}=await openTurn(factory,enter({prompt:prompt+' 项目 https://github.com/example/demo',context:{...enter().context,mode}}),()=>({}))
   const scoped=await factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:2},
     ()=>({messages:[session.events[0].data],tools:[...names.filter(n=>n!=='app_factory').map(name=>({name})),factory.tool]}))
   expect(scoped.tools.map(t=>t.name)).toEqual(online?names.slice(0,3):names.slice(0,1))
   const ops=scoped.tools[0].parameters.properties.op.enum
   expect(ops).toContain('observe')
   expect(ops.includes('repository')).toBe(online)
   for(const name of ['web_search','web_fetch'])expect(!factory.handlers.guard({...exec,name})).toBe(online)
   expect(!factory.handlers.guard({...exec,name:'app_factory',arguments:{op:'deploy'}})).toBe(online && mode==='author')
  } finally {factory.dispose()}
 }
})

it('exposes previously imported models only to authoring and keeps a lookup-only draft unchanged',async()=>{
 const factory=setup(undefined,['app_factory','web_fetch','web_search'])
 try {
  const model={id:'glb-'+'a'.repeat(64),name:'练习角色',bytes:2048}
  const input=enter({prompt:'找个可用的角色模型，保留当前应用草稿。',context:{...enter().context,models:[model]}})
  const {exec,session}=await openTurn(factory,input,()=>({}))
  const scoped=await factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:1},
   ()=>({messages:[session.events[0].data],tools:[factory.tool,{name:'web_search'},{name:'web_fetch'}]}))
  const ops=scoped.tools.find(tool=>tool.name==='app_factory').parameters.properties.op.enum
  expect(ops).toEqual(['observe','read_source'])
  const context=JSON.parse(scoped.messages[0].content.at(-1).text.split('【当前应用资料】')[1])
  expect(context.models).toEqual([model])
  expect(scoped.messages.at(-1).content[0].text).toContain('web_search')
  expect(scoped.messages.at(-1).content[0].text).not.toContain('import_model')
  for(const op of ['import_model','save','click','patch']){
   expect(factory.handlers.guard({...exec,name:'app_factory',arguments:{op}})).toMatch(/仅可查阅/u)
   await expect(factory.tool.execute({op},exec)).rejects.toThrow('仅可查阅')
  }
  const invalid=response()
  await factory.rpc({...input,context:{...input.context,models:[{...model,id:'unbound'}]}},invalid)
  expect(invalid.writeHead.mock.calls[0][0]).toBe(400)
 }finally{factory.dispose()}
})

it('uses the selected model with the bound draft immediately and preserves continuity after a real receipt',async()=>{
 const factory=setup(), prompt='创建一个器材借用应用，先做登记再按到期日提醒。'
 const draft='<main>已有的内部草稿</main>', input=enter({prompt,context:{...enter().context,html:draft}})
 try {
   const res=response()
   await factory.rpc(input,res)
   const id=res.writeHead.mock.calls[0][1]['x-app-turn']
   const message={role:'user',id:'borrower',source:{kind:'user',clientMode:'conversation'},content:[{type:'text',text:prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
   const events=[{type:'turn/start',time:Date.now(),data:{turn:1}},{type:'user/message',data:message}]
   const agent={session:{id:input.sessionId,header:{},events}}
   const original={provider:'selected',model:'selected',messages:[message],tools:[{name:'app_factory'},{name:'bash'}]}
   let configure
   registerFirstResponseEffort({on:(_name,hook)=>{configure=hook}})
   await configure({agent,step:1,supportsTaskOpening:true},async()=>original)
   const wire=(step,messages)=>factory.handlers['agent/request-context']({agent,turn:1,step},async()=>({...original,messages}))
   const first=await wire(1,[message])
   expect(first[Symbol.for('ework.model-task-opening')]).toBeUndefined()
   expect(first.messages[0].content[0].text.trim()).toBe(prompt)
   expect(first.tools.map(t=>t.name)).toEqual(['app_factory'])
   expect(JSON.stringify(first.messages)).toContain(draft)
   expect(JSON.stringify(first.messages)).not.toContain('odyssey-app-turn')
   const spoken={role:'assistant',content:[{type:'text',text:'我先把借用人和到期日连到同一条登记记录。'}]}
   events.push({type:'assistant/message',time:Date.now(),data:{turn:1,message:spoken}})
   const execution=await wire(2,[message,spoken])
   expect(execution.tools.map(t=>t.name)).toEqual(['app_factory'])
   expect(execution.messages.at(-1)).toBe(spoken)
   expect(JSON.stringify(execution.messages)).toContain(draft)
   expect(JSON.stringify(execution.messages)).not.toContain('odyssey-app-turn')
   const receipt={role:'user',source:{kind:'tool'},content:[{type:'tool-result',isError:false,content:[{type:'text',text:'已保存借用清单'}]}]}
   events.push({type:'tool/result',time:Date.now(),data:{turn:1,message:receipt}})
   const found=await wire(3,[message,spoken,receipt])
   expect(found.messages.at(-1)).toBe(receipt)
   expect(found.system).toContain('接到上一次实际公开进展')
   events.push({type:'assistant/message',time:Date.now(),data:{turn:1,message:spoken}})
   const quiet=await wire(4,[message,spoken,receipt,spoken])
   expect(quiet.messages.at(-1)).toBe(spoken)
 } finally {factory.dispose()}
})

it.each([
  {name:'a plan-only update', reply:'我先定位演示中的角色模型和动画加载逻辑，再换成带待机等动作的模型并验证效果。', retry:true},
  {name:'a repeated plan-only update', retry:true, repeated:true},
  {name:'an English plan-only update', reply:"I'll inspect the current character and then replace the model and verify the preview.", retry:true},
  {name:'a completed reply', reply:'已调整角色比例并核验预览。'},
  {name:'a real question', reply:'我会替换角色。你希望使用哪个模型？'},
  {name:'a reported blocker', reply:'我会调整角色比例，但需要你先提供模型文件。'},
  {name:'a cancellation', kind:'aborted'},
  {name:'an explicit stop', stopped:true},
  {name:'a queued user request', queued:true, retry:false},
  {name:'a permission denial', denied:true, retry:false},
  {name:'a read-only request', readOnly:true, retry:false},
  {name:'a superseding user request', superseded:true, retry:false}
])('handles a normal stop after $name without treating a plan as completed work',async scenario=>{
 const factory=setup(), steer=vi.fn(), saved=[]
 try {
  const html='<!doctype html><main>原角色</main>'
  const input=enter({prompt:scenario.readOnly?'只读。检查角色比例。':'调整角色比例并替换庄家模型',context:{...enter().context,html}})
  let key
  const res=response(packet=>{
   if(packet.ready){key=packet.key;return}
   if(!packet.requestId)return
   saved.push(packet.args.html)
   void factory.rpc({op:'ack',id,key,requestId:packet.requestId,result:{saved:true}})
  })
  await factory.rpc(input,res)
  const id=res.writeHead.mock.calls[0][1]['x-app-turn']
  const first={id:'initial',role:'user',source:{kind:'user'},content:[{type:'text',text:'角色比例太小了'}]}
  const message={id:'follow-up',role:'user',source:{kind:'user'},content:[{type:'text',text:input.prompt+'\n<odyssey-app-turn id="'+id+'"/>'}]}
  const session={id:input.sessionId,header:{},events:[{type:'user/message',data:first},{type:'user/message',data:message}]}
  const agent={session,steer,inbox:{nextStep:[],nextTurn:scenario.queued?[{source:{kind:'user'}}]:[]}},turn=5
  const prompt=(step,messages)=>factory.handlers['agent/request-context']({agent,turn,step},
    ()=>({messages,tools:[factory.tool]}))
  await prompt(2,[first,message])
  if(scenario.superseded)session.events.push({type:'user/message',data:{id:'superseded',role:'user',source:{kind:'user'}}})
  if(scenario.denied)session.events.push({type:'tool/result',data:{turn,step:1,error:{code:'TOOL_PERMISSION_DENIED'}}})
  const reply={id:'planned',role:'assistant',content:[{type:'text',text:scenario.reply??'我先读取源码，再替换角色并验证。'}]}
  session.events.push(
    {type:'assistant/chunk',data:{turn,step:2,chunk:{type:'finish',reason:{kind:scenario.kind??'stop'}}}},
    {type:'assistant/message',data:{turn,step:2,message:reply}}
  )
  const signal=scenario.stopped?AbortSignal.abort():abort()
  const stop=()=>factory.handlers['agent/turn-stopping']?.({agent,turn,signal})
  await stop()
  if(!scenario.retry) {
   expect(steer).not.toHaveBeenCalled()
   expect(saved).toEqual([])
   return
  }
  expect(steer).toHaveBeenCalledOnce()
  const notice=steer.mock.calls[0][0]
  expect(notice.source).toMatchObject({kind:'plugin',form:'notice'})
  await stop()
  const resumed=await prompt(3,[first,message,reply,notice])
  expect(resumed.messages.map(item=>item.id)).toEqual([first.id,message.id,reply.id,notice.id])
  expect(resumed.tools.map(tool=>tool.name)).toContain('app_factory')
  if (scenario.repeated) {
   session.events.push(
     {type:'assistant/chunk',data:{turn,step:3,chunk:{type:'finish',reason:{kind:'stop'}}}},
     {type:'assistant/message',data:{turn,step:3,message:reply}}
   )
   await expect(async()=>stop()).rejects.toThrow('应用任务尚未完成')
   expect(steer).toHaveBeenCalledOnce()
   return
  }
  await expect(factory.tool.execute({op:'patch',edits:[{find:'原角色',replace:'新角色'}]},{agent,signal:abort()})).resolves.toEqual({saved:true})
  expect(saved).toEqual([html.replace('原角色','新角色')])
 } finally {factory.dispose()}
})

it('reuses a confirmed repository build on automatic continuation and lets a superseding user message take over',async()=>{
 const factory=setup(), deployed=[]
 const repository='example/folio', commit='a'.repeat(40)
 try {
  const {request,exec,session}=await openTurn(factory,enter({prompt:'请部署 https://github.com/example/folio'}),args=>{
   deployed.push(args)
   return {deployed:true,repository,commit,html:'<!doctype html><title>Folio</title>'}
  })
  const args={op:'deploy',repository}
  const first=await factory.tool.execute(args,exec)
  const limit=()=>factory.handlers['agent/output-limit']({...exec,request},()=>undefined)
  expect(limit().notice.content[0].text).toContain('原项目已经部署')
  expect(await factory.tool.execute(args,exec)).toEqual(first)
  expect(deployed).toHaveLength(1)
  session.events.push({type:'user/message',data:{id:'next',source:{kind:'user'}}})
  expect(limit()).toBeUndefined()
 } finally {factory.dispose()}
})

it('addresses only the DOM elements quoted by the user when editing a deployed project',async()=>{
 const factory=setup()
 const project={repo:'example/game',commit:'a'.repeat(40),entry:'index.html'}
 const html=serializeFactoryBundle(project)
 const captured={tag:'button',text:'提交',selector:'#first'}
 const target={kind:'point',region:{x:0.5,y:0.3},viewport:{width:600,height:500,scrollX:0,scrollY:0},path:'index.html',elements:[captured]}
 const input=enter({prompt:'按标记修改',context:{...enter().context,html}})
 input.previewMarks={projectId:input.context.id,sessionId:input.sessionId,previewKey:createHash('sha256').update(html).digest('hex'),
   marks:[{id:randomUUID(),ordinal:2,comment:'把这个按钮改为保存',target}]}
 try {
   const forwarded=[]
   const run=await openTurn(factory,input,args=>{
     forwarded.push(args)
     return {saved:true,html:withFactoryBundleEdit(project,{...captured,path:target.path,text:args.text})}
   })
   expect(run.request.system).toContain('edit_mark')
   await expect(factory.tool.execute({op:'edit_mark',mark:1,text:'保存'},run.exec)).rejects.toThrow('引用')
   await expect(factory.tool.execute({op:'patch',edits:[{find:'提交',replace:'保存'}]},run.exec)).rejects.toThrow('edit_mark')
   await expect(factory.tool.execute({op:'edit_mark',mark:2,element:2,text:'保存'},run.exec)).rejects.toThrow('引用')
   expect(await factory.tool.execute({op:'edit_mark',mark:2,text:'保存'},run.exec)).toEqual({saved:true,mark:2,element:1})
   expect(forwarded).toEqual([{op:'edit_mark',mark:2,element:1,text:'保存'}])
 } finally {factory.dispose()}
})

it('edits each quoted source label by parser offsets while preserving identical controls, event handlers and feedback strings',async()=>{
 const html='<!doctype html><main><button id="first"><svg><title>图标</title></svg><span> 登记借出 </span></button>'+
   '<button id="other">登记借出</button><label for="pending"><span>仅看未归还</span></label><input id="pending" type="checkbox">'+
   '<input id="item" placeholder="器材名"><button id="mixed"><b>登记</b><i>借出</i></button></main>'+
   '<script>first.onclick=()=>showHint("已登记借出"); const empty="当前没有未归还的记录";</script>'
 const factory=setup(),saved=[]
 const input=enter({context:{...enter().context,html}})
 const elements=[['button','#first','登记借出'],['input','#pending','仅看未归还'],['input','#item','器材名'],
   ['button','#mixed','登记借出'],['button','#dynamic','登记借出'],['button','#other','此刻显示的不同文案']]
 input.previewMarks={projectId:input.context.id,sessionId:input.sessionId,previewKey:createHash('sha256').update(html).digest('hex'),
   marks:elements.map(([tag,selector,text],i)=>({id:randomUUID(),ordinal:i+1,comment:'修改控件文案',
     target:{kind:'point',region:{x:0.3,y:0.4},path:'index.html',viewport:{width:600,height:500,scrollX:0,scrollY:0},elements:[{tag,selector,text}]}}))}
 try{
   const {exec}=await openTurn(factory,input,args=>{saved.push(args);return {saved:true}})
   for(const [i,text] of ['登记领用','只看待归还','输入 "型号" <A&B>'].entries())
     expect(await factory.tool.execute({op:'edit_mark',mark:i+1,text},exec)).toEqual({saved:true,mark:i+1,element:1})
   const expected=html.replace('<span> 登记借出 </span>','<span> 登记领用 </span>').replace('<span>仅看未归还</span>','<span>只看待归还</span>')
     .replace('placeholder="器材名"','placeholder="输入 &quot;型号&quot; &lt;A&amp;B&gt;"')
   expect(saved.at(-1)).toEqual({op:'save',html:expected})
   expect(await factory.tool.execute({op:'edit_mark',mark:1,text:'登记领用'},exec)).toEqual({saved:true,mark:1,element:1})
   for (const mark of [4,5,6]) await expect(factory.tool.execute({op:'edit_mark',mark,text:'猜测替换'},exec)).rejects.toThrow('唯一的静态文案')
   expect(saved).toHaveLength(3)
   expect((await factory.tool.execute({op:'read_source'},exec)).source).toBe(expected)
 }finally{factory.dispose()}
})

it('confines a model-generated patch or full save that renames a marked control and unrelated status messages',async()=>{
 const html='<!doctype html><button id="loan">登记领用</button><button id="other">登记领用</button>'+
   '<label><input id="filter" type="checkbox"><span>只看待归还</span></label><script>hint("已登记领用"); empty="没有待归还的记录"</script>'
 const caption=html.replace('id="loan">登记领用','id="loan">记录领用').replace('>只看待归还<','>仅看待还<')
 const proposed=caption.replace('id="other">登记领用','id="other">记录领用').replace('已登记领用','已记录领用').replace('没有待归还的记录','没有待还的记录')
 for(const op of ['patch','save']){
   const factory=setup(),writes=[]
   const input=enter({prompt:'按标记改名',context:{...enter().context,html}})
   const target=(elements)=>({kind:'rect',region:{x:0.1,y:0.1,width:0.4,height:0.2},path:'index.html',viewport:{width:600,height:400,scrollX:0,scrollY:0},elements})
   input.previewMarks={projectId:input.context.id,sessionId:input.sessionId,previewKey:createHash('sha256').update(html).digest('hex'),marks:[
     {id:randomUUID(),ordinal:1,comment:'把按钮的文字改为记录领用',target:target([{tag:'button',selector:'#loan',text:'登记领用'}])},
     {id:randomUUID(),ordinal:2,comment:'改为仅看待还',target:target([{tag:'span',selector:'label > span',text:'只看待归还'},{tag:'input',selector:'#filter',text:'只看待归还'}])}]}
   try{
     const {exec}=await openTurn(factory,input,args=>{writes.push(args);return {saved:true}})
     const request=op==='save'?{op,html:proposed}:{op,edits:[{find:html,replace:proposed}]}
     expect(await factory.tool.execute(request,exec)).toMatchObject({saved:true,marks:expect.arrayContaining([{mark:1,element:1},{mark:2,element:1}]),note:expect.any(String)})
     expect(writes).toEqual([{op:'save',html:caption}])
     const layout={op:'patch',edits:[{find:'<button id="loan"',replace:'<button class="wide" id="loan"'}]}
     await expect(factory.tool.execute(layout,exec)).rejects.toThrow('mark')
     expect(await factory.tool.execute({...layout,mark:1},exec)).toEqual({saved:true})
     expect(writes[1].html).toBe(caption.replace('<button id="loan"','<button class="wide" id="loan"'))
   }finally{factory.dispose()}
 }
})

it('directs automatic checks after an authored save to a disposable copy and honours explicit live actions',async()=>{
 const factory=setup(),actions=[]
 try{
   const run=await openTurn(factory,enter(),args=>{actions.push(args);return args.op==='save'?{saved:true}:{text:'当前页面',controls:[]}})
   await factory.tool.execute({op:'save',html:'<!doctype html><button>登记</button>'},run.exec)
   await factory.tool.execute({op:'observe'},run.exec)
   await factory.tool.execute({op:'click',ref:'c1'},run.exec)
   await factory.tool.execute({op:'click',ref:'c1',surface:'current'},run.exec)
   expect(actions.slice(1)).toEqual([{op:'observe',surface:'test'},{op:'click',ref:'c1',surface:'test'},{op:'click',ref:'c1',surface:'current'}])
 }finally{factory.dispose()}
})

it('stops automatic continuation after an unconfirmed write',async()=>{
 const factory=setup()
 try {
  const run=await openTurn(factory,enter({prompt:'部署 https://github.com/example/folio'}),()=>({deployed:false}))
  await expect(factory.tool.execute({op:'deploy',repository:'example/folio'},run.exec)).rejects.toThrow('尚未完成')
  expect(factory.handlers['agent/output-limit']({...run.exec,request:run.request},()=>undefined)).toEqual({})
 } finally {factory.dispose()}
})

it('sends the native theme contract on an author turn and preserves the generated source through an acknowledged patch',async()=>{
 const factory=setup()
 const {tool,handlers,dispose}=factory
 const {request:result,exec,session,res}=await openTurn(factory,enter(),args=>{
   expect(args.html).toContain('计数')
   return {saved:true}
 })
 expect(result.tools.map(x=>x.name)).toEqual(['app_factory'])
 expect(result.system).toContain('「创建新应用」')
 expect(JSON.stringify(result.messages)).not.toContain('odyssey-app-turn')
 const css=await readFile(new URL('../src/preload/app-factory/native-ui.css',import.meta.url),'utf8')
 const tokens=new Set(result.system.match(/--od-[a-z-]+/g))
 const declared=new Set([...css.matchAll(/(--od-[a-z-]+)\s*:/g)].map(match=>match[1]))
 expect(tokens.size).toBeGreaterThanOrEqual(13)
 expect([...tokens].filter(token=>!declared.has(token))).toEqual([])
 const classes=new Set(result.system.match(/\.od-[a-z-]+/g))
 const selectors=new Set(css.match(/\.od-[a-z-]+/g))
 expect(classes.size).toBeGreaterThanOrEqual(6)
 expect(classes).toContain('.od-selected')
 expect([...classes].filter(name=>!selectors.has(name))).toEqual([])
 for(const api of ['data-odyssey-theme','odyssey:themechange','event.detail.theme','getComputedStyle(document.documentElement)'])expect(result.system).toContain(api)
 const args={op:'save',html:'<!doctype html><main class="od-app"><button class="od-primary">计数</button></main>'}
 expect(await tool.execute(args,exec)).toEqual({saved:true})
 await expect(tool.execute({op:'patch',edits:[{find:'计数',replace:'计数器'},{find:'未知锚点',replace:'其他'}]},exec)).rejects.toThrow('未唯一匹配')
 expect((await tool.execute({op:'read_source'},exec)).source).toBe(args.html)
 await tool.execute({op:'patch',edits:[{find:'计数',replace:'计数器'}]},exec)
 expect((await tool.execute({op:'read_source'},exec)).source).toBe(args.html.replace('计数','计数器'))
 await expect(tool.execute(args,{agent:{session:{...session,id:'other'}},signal:abort()})).rejects.toThrow()
 handlers['session/event'](session,{type:'turn/end'})
 await expect(tool.execute(args,exec)).rejects.toThrow()
 expect(res.end).toHaveBeenCalled()
 dispose()
})

it('sends a short excerpt of a large draft and supports bounded, paginated source lookup',async()=>{
 const factory=setup()
 try {
   const selector='.od-app.immersive'
   const html='<!doctype html><style>'+'/* spacer */'.repeat(4400)+Array.from({length:8},(_,i)=>selector+'{--n:'+i+'}').join('\n')+'</style>'
   const {request,exec}=await openTurn(factory,enter({context:{...enter().context,html}}),()=>({}))
   const context=JSON.parse(request.messages[0].content.at(-1).text.split('【当前应用资料】')[1])
   expect(context.source).toBe(html.slice(0,8192))
   expect(context.sourceLength).toBe(html.length)
   const search=(offset=0)=>factory.tool.execute({op:'read_source',query:selector,offset},exec)
   const first=await search()
   expect(first.matches).toHaveLength(6)
   expect(first.matches[0]).toMatchObject({offset:html.indexOf(selector)-640,matchOffset:html.indexOf(selector),source:expect.stringContaining(selector+'{--n:0}')})
   expect((await search(first.nextOffset)).matches).toHaveLength(2)
   expect((await factory.tool.execute({op:'read_source',offset:32000},exec)).source).toBe(html.slice(32000))
   await expect(factory.tool.execute({op:'read_source',query:' ',offset:0},exec)).rejects.toThrow('搜索内容')
 } finally {factory.dispose()}
})

it('guides order selection edits toward a row fill and keeps unrelated focus and chart styling in the saved document',async()=>{
 const factory=setup()
 const rail='.current{border-inline-start:3px solid blue;box-shadow:inset 2px 0 blue}.current::before{content:"";background:blue}'
 const indicators='.chart-axis{border-left:1px solid currentColor}button:focus-visible{outline:2px solid var(--od-accent)}'
 const source='<!doctype html><style>'+rail+indicators+'</style><main class="od-app"><table role="grid"><tr class="current" aria-selected="true"><td>订单一</td></tr></table><figure class="chart-axis"></figure></main>'
 const input=enter({prompt:'把订单选中效果改成原生样式',context:{...enter().context,html:source}})
 try {
   let saved
   const {request,exec}=await openTurn(factory,input,args=>{saved=args.html;return {saved:true}})
   expect(request.system).toContain('.od-selected')
   for(const form of ['装饰性左侧彩条','border-left','border-inline-start','inset','伪元素'])expect(request.system).toContain(form)
   expect(request.system).toContain('键盘焦点')
   expect((await factory.tool.execute({op:'read_source'},exec)).source).toBe(source)
   await factory.tool.execute({op:'patch',edits:[{find:rail,replace:''},{find:'class="current"',replace:'class="od-selected"'}]},exec)
   expect(saved).toBe(source.replace(rail,'').replace('class="current"','class="od-selected"'))
 } finally {factory.dispose()}
})

it('uses observe and live control receipts on a published run without sending authoring instructions or source',async()=>{
 const factory=setup()
 const context={...enter().context,mode:'run',html:'<!doctype html><button>保留原应用</button>'}
 const received=[]
 try {
   const {request,exec}=await openTurn(factory,enter({prompt:'点一下按钮',context}),args=>{
     received.push(args)
     return args.op==='observe'?{controls:[{ref:'c1',name:'保留原应用'}]}:{text:'已更新'}
   })
   expect(request.system).toContain('observe')
   expect(request.system).toContain('click/input/select')
   expect(request.system).not.toContain('「创建新应用」')
   expect(request.system).not.toMatch(/--od-|factory-crop:|read_source/)
   expect(JSON.stringify(request.messages)).not.toContain(context.html)
   expect(await factory.tool.execute({op:'observe'},exec)).toEqual({controls:[{ref:'c1',name:'保留原应用'}]})
   expect(await factory.tool.execute({op:'click',ref:'c1'},exec)).toEqual({text:'已更新'})
   await expect(factory.tool.execute({op:'save',html:context.html},exec)).rejects.toThrow()
   expect(received).toEqual([{op:'observe'},{op:'click',ref:'c1'}])
 } finally {factory.dispose()}
})
it('imports the allowed GitHub project with its own styles and dependencies and rejects unsupported builds',async()=>{
 const files={'docs/index.html':'<title>Counter</title><link rel=stylesheet href="./css/base.css"><button>0</button><script type="module" src="./app.js"></script>',
 'docs/css/base.css':'button{color:red;border-left:3px solid maroon;background-image:url(../dot.png)}','docs/dot.png':Buffer.from([1,2,3]),'docs/app.js':'import { inc } from "./math.js";document.querySelector("button").onclick=inc','docs/math.js':'export function inc(){this.textContent="1"}'}
 const request=vi.fn(async url=>{
   const file=decodeURIComponent(new URL(url).pathname.split('/contents/')[1])
   if(!(file in files))return new Response('',{status:404})
   const data=Buffer.from(files[file]);return Response.json({type:'file',encoding:'base64',content:data.toString('base64'),size:data.length})
 })
 const args={repository:'Example/App',path:'docs/index.html',revision:'gh-pages'}
 const repositories=appFactoryRepositories('https://github.com/Example/App')
 const factory=setup(),fetch=vi.spyOn(globalThis,'fetch').mockImplementation(request)
 try {
   let html
   const {request:turn,exec}=await openTurn(factory,enter({prompt:'部署 https://github.com/Example/App'}),artifact=>{
     html=artifact.html
     return {saved:true}
   })
   expect(turn.system).toContain('保留原项目界面和样式')
   const imported=await factory.tool.execute({op:'import',...args},exec)
   expect(imported).toEqual({saved:true,importedFiles:5})
   expect(html).toContain('data:text/javascript;base64,')
   const css=html.match(/href="data:text\/css;base64,([^"]+)"/)[1]
   expect(Buffer.from(css,'base64').toString()).toContain('button{color:red;border-left:3px solid maroon;')
   expect(html).toContain('<button>0</button>')
   expect(request.mock.calls.every(([url])=>new URL(url).searchParams.get('ref')==='gh-pages')).toBe(true)
   await expect(readAppRepository({repository:'Other/Repository'},repositories,abort(),request)).rejects.toThrow()
   files['docs/app.js']='import React from "react"'
   await expect(importStaticApp(args,repositories,abort(),request)).rejects.toThrow('预先打包')
 } finally {fetch.mockRestore();factory.dispose()}
})
it('builds the repository named in the user message, preserves the host receipt, and refuses a stand-in page', async()=>{
 const factory=setup()
 const repository='Example/Folio', commit='0123456789abcdef0123456789abcdef01234567'
 const context={...enter().context,description:'参考资料 https://github.com/Another/Other'}
 const html='<!--immutable bundle from the desktop-->'
 try {
   const {exec,request}=await openTurn(factory,enter({prompt:'部署 https://github.com/Example/Folio 到客户端，名称为赛车作品集',context}),args=>{
     expect(args).toEqual({op:'deploy',repository,revision:'v2',title:'赛车作品集'})
     return {repository,commit,html,title:args.title,entry:'index.html',deployed:true,previewLoaded:true,files:17,bytes:8192}
   })
   expect(request.system).toContain('直接调用 deploy')
   await expect(factory.tool.execute({op:'deploy',repository:'Another/Other'},exec)).rejects.toThrow('当前消息')
   await expect(factory.tool.execute({op:'deploy',repository,revision:'无效 版本'},exec)).rejects.toThrow('版本')
   await expect(factory.tool.execute({op:'save',html:'<!doctype html><p>项目详情和外部网页链接</p>'},exec)).rejects.toThrow('部署原仓库')
   const result=await factory.tool.execute({op:'deploy',repository:'example/folio',revision:'v2',title:' 赛车作品集 '},exec)
   expect(result).toEqual({repository,commit,title:'赛车作品集',entry:'index.html',deployed:true,previewLoaded:true,files:17,bytes:8192})
   expect((await factory.tool.execute({op:'read_source'},exec)).source).toBe(html)
 } finally {factory.dispose()}
})

it('draws the requested subject with the standalone image provider and turns its real pixels into a transparent catalog icon',async()=>{
 const {default:sharp}=await import('sharp')
 // White interior of the ring must remain a hole, including on dark themes.
 const pixels=await sharp(Buffer.from('<svg width="128" height="128"><rect width="128" height="128" fill="white"/><circle cx="80" cy="75" r="34"/><circle cx="80" cy="75" r="14" fill="white"/></svg>')).png().toBuffer()
 const generate=vi.fn(async()=>({data:pixels})), capture=vi.fn(()=>generate)
 const hosted={available:()=>true,models:[{id:'hosted-image'}],capture}
 const ctx={llm:{stream:vi.fn()},sessions:{get:vi.fn()},agentDefaultModel:{currentSelection:vi.fn()}}
 const signal=abort()
 const svg=await generateAppFactoryIcon(ctx,'带人民币符号的赛车游戏',signal,hosted)
 expect(generate).toHaveBeenCalledTimes(1)
 const [request,options]=generate.mock.calls[0]
 expect(request).toMatchObject({model:'hosted-image',references:[{mediaType:'image/png',data:expect.any(Uint8Array)}],size:'1024x1024',quality:'low',background:'opaque'})
 expect(await sharp(request.references[0].data).metadata()).toMatchObject({format:'png',width:384,height:384})
 expect(request.prompt).toContain('纯黑实心剪影')
 expect(request.prompt).toContain('带人民币符号的赛车游戏')
 expect(request).not.toHaveProperty('messages')
 expect(options).toMatchObject({signal,requestId:expect.any(String)})
 expect(ctx.llm.stream).not.toHaveBeenCalled()
 expect(ctx.sessions.get).not.toHaveBeenCalled()
 expect(ctx.agentDefaultModel.currentSelection).not.toHaveBeenCalled()
 expect(svg).toContain('viewBox="0 0 24 24"')
 expect(svg).toContain('fill-rule="evenodd"')
 expect(svg.match(/M/g)).toHaveLength(2)
 expect(svg).toContain('Q')
 expect(('data:image/svg+xml,'+encodeURIComponent(svg)).length).toBeLessThan(32768)
 const {data,info}=await sharp(Buffer.from(svg)).resize(48,48).ensureAlpha().raw().toBuffer({resolveWithObject:true})
 const alpha=(x,y)=>data[(y*48+x)*info.channels+3]
 expect(alpha(24,24)).toBe(0)
 expect(alpha(24,9)).toBeGreaterThan(225)
 expect(alpha(1,1)).toBe(0)
})

it('reports image quota and cancellation without another generation or a chat-model fallback',async()=>{
 const blocked=vi.fn(async()=>{throw Error('套餐生图额度不足')})
 const hosted={available:()=>true,models:[{id:'hosted-image'}],capture:()=>blocked}
 const chat=vi.fn(),ctx={llm:{stream:chat}}
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',abort(),hosted)).rejects.toThrow('套餐生图额度不足')
 expect(blocked).toHaveBeenCalledTimes(1)
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',AbortSignal.abort(),hosted)).rejects.toThrow()
 expect(blocked).toHaveBeenCalledTimes(1)
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',abort(),{available:()=>false,unavailable:()=>true})).rejects.toThrow('套餐生图服务暂时不可用')
 expect(chat).not.toHaveBeenCalled()
})

it('serves the dedicated icon action without opening a conversation or sending chat history',async()=>{
 const routes=new Map(),{default:sharp}=await import('sharp')
 const data=await sharp({create:{width:32,height:32,channels:3,background:'white'}}).png().toBuffer()
 const gen=vi.fn(async()=>({data})),checkPrivate=vi.fn(),ctx={on:()=>()=>{},tools:{register:()=>()=>{}},
  webServer:{register:({path,handler})=>{routes.set(path,handler);return ()=>routes.delete(path)}}}
 const dispose=registerAppFactory(ctx,{isTrustedRequest:()=>true,readBody:req=>req.body,checkPrivate,hostedImage:{available:()=>true,models:[{id:'image'}],capture:()=>gen}})
 try {
  const res=response()
  await routes.get('/sherlock/app-factory/icon')({method:'POST',body:{description:'赛车游戏'}},res)
  expect(gen).toHaveBeenCalledTimes(1)
  expect(gen.mock.calls[0][0].prompt).toContain('赛车游戏')
  expect(JSON.parse(res.end.mock.calls[0][0]).error).toContain('没有清晰的图标轮廓')
  expect(checkPrivate).not.toHaveBeenCalled()
 } finally {dispose()}
 expect(routes.size).toBe(0)
})

it('embeds a real board image crop, preserves its bytes on a later edit and keeps missing assets local to the draft',async()=>{
 const {embedFactoryVisuals,projectFactorySource,validFactoryVisuals}=await import('../packages/dsh-research-task-runtime/app-factory-visuals.js')
 const {default:sharp}=await import('sharp')
 const png=await sharp({create:{width:100,height:80,channels:3,background:'#f04010'}}).png().toBuffer()
 const visuals=[{name:'reference.png',mediaType:'image/png',data:png.toString('base64')}]
 expect(validFactoryVisuals(visuals)).toBe(true)
 expect(validFactoryVisuals([{...visuals[0],mediaType:'text/html'}])).toBe(false)
 const original='<html><style>figure{background:#126654}</style><figure><img alt="Reference detail" src="factory-crop:1,100,200,300,250"></figure></html>'
 const saved=await embedFactoryVisuals(original,'',visuals,abort())
 const url=saved.match(/data:image\/webp;base64,([^"]+)/)[1]
 expect(await sharp(Buffer.from(url,'base64')).metadata()).toMatchObject({width:30,height:20})
 const factory=setup()
 try {
   const input=enter({prompt:'只修改图片说明',visuals,context:{...enter().context,html:saved}})
   let updated
   const {request,exec}=await openTurn(factory,input,artifact=>{updated=artifact.html;return {saved:true}})
   expect(request.system).toContain('factory-crop:')
   expect(request.system).toContain('保留真实布局、内容和品牌色')
   expect(request.system).toContain('--od-bg')
   await factory.tool.execute({op:'patch',edits:[{find:'Reference detail',replace:'更新说明'}]},exec)
   expect(updated).toBe(saved.replace('Reference detail','更新说明'))
 } finally {factory.dispose()}
 // Large offline images are represented compactly on the next turn. Force a
 // larger original image to cover this path independently of WebP compression.
 const previous='<img src="data:image/png;base64,'+Buffer.alloc(900,42).toString('base64')+'">'
 const projected=projectFactorySource(previous)
 expect(projected.source).toMatch(/factory-image:[a-f0-9]{24}/)
 expect(await embedFactoryVisuals(projected.source,previous,[],abort())).toBe(previous)
 await expect(embedFactoryVisuals(projected.source,'',[],abort())).rejects.toThrow('素材')
 await expect(embedFactoryVisuals(original.replace('1,100','2,100'),'',visuals,abort())).rejects.toThrow('范围')
 await expect(embedFactoryVisuals(original.replace('100,200,300,250','0,0,1000,1000'),'',visuals,abort())).rejects.toThrow('范围')
})

it('imports a project model through the author bridge and keeps its receipt in the next source read',async()=>{
  const factory=setup(),sha256='a'.repeat(64),id='glb-'+sha256
  const args={op:'import_model',url:'https://cdn.example.org/robot.glb',name:'机器人',sourceUrl:'https://example.org/credits',license:'CC0'}
  const empty=()=>({count:0,names:[]})
  const model={sha256,id,name:args.name,bytes:384,url:args.url,nodes:{count:1,names:['Root']},meshes:{count:1,names:['Body']},skins:empty(),joints:empty(),animations:empty()}
  const receipt={imported:true,reused:false,model,readExample:'const bytes = await window.odysseyApp.assets.readModel('+JSON.stringify(id)+');'}
  let acknowledge=receipt
  const callback=vi.fn(()=>acknowledge)
  try{
    const {exec}=await openTurn(factory,enter({prompt:'请搜索并导入一个可用的模型到当前应用。'}),callback)
    await expect(factory.tool.execute({...args,url:'file:///unavailable'},exec)).rejects.toThrow('HTTPS')
    expect(callback).not.toHaveBeenCalled()
    expect(await factory.tool.execute(args,exec)).toEqual(receipt)
    expect(callback).toHaveBeenCalledWith(args)
    expect((await factory.tool.execute({op:'read_source'},exec)).models).toEqual([{id,name:args.name,bytes:384}])
    acknowledge={imported:true,model:{id}}
    await expect(factory.tool.execute(args,exec)).rejects.toThrow('回执')
  }finally{factory.dispose()}
})

it('advertises the reusable asset library on an ordinary author turn and keeps the exact imported file in source context',async()=>{
  const factory=setup(undefined,['app_factory','web_search','web_fetch']),sha256='b'.repeat(64)
  const input=enter({prompt:'为我的城市自然展览做一页参观导览。'})
  const asset={id:'asset-'+sha256,name:'展览封面',mimeType:'image/jpeg',bytes:500,sha256,url:'https://cdn.example.org/photo'}
  const receipt={asset,imported:true,reused:false,readExample:'const blob = await window.odysseyApp.assets.readAsset('+JSON.stringify(asset.id)+');'}
  try{
    const {session,exec}=await openTurn(factory,input,()=>receipt)
    const request=await factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:2},
      ()=>({messages:[session.events[0].data],tools:[factory.tool,{name:'web_search'},{name:'web_fetch'}]}))
    expect(request.tools.map(tool=>tool.name)).toEqual(['app_factory','web_search','web_fetch'])
    const app=request.tools.find(tool=>tool.name==='app_factory')
    expect(app.parameters.properties.op.enum).toContain('import_asset')
    expect(app.description).toContain('MIME');expect(request.system).toContain('assets.readAsset(id)')
    expect(request.system).toContain('浏览器原生 API')
    expect(await factory.tool.execute({op:'import_asset',url:asset.url,name:asset.name},exec)).toEqual(receipt)
    expect((await factory.tool.execute({op:'read_source'},exec)).assets).toEqual([{id:asset.id,name:asset.name,mimeType:asset.mimeType,bytes:asset.bytes}])
  }finally{factory.dispose()}
})

it.each(['author','run'])('describes the installed offline preview module to a generic read-only %s request',async mode=>{
 const factory=setup(), libraries=[{id:'three',version:'0.180.0'}]
 try{
  const input=enter({prompt:'只查别改，禁止联网。',context:{...enter().context,mode,libraries}})
  const {exec,session}=await openTurn(factory,input,()=>{throw Error('读取模块清单不应更改项目')})
  const request=await factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:2},
    ()=>({messages:[session.events[0].data],tools:[factory.tool]}))
  const operations=request.tools[0].parameters.properties.op.enum
  expect(operations).toContain('list_libraries')
  expect(operations).not.toContain('save')
  expect(request.system).toContain('window.odysseyApp.libraries.load')
  const details=JSON.parse(request.messages[0].content.at(-1).text.split('【当前应用资料】')[1])
  expect(details.availableTools.previewLibraries).toEqual(libraries)
  const list=await factory.tool.execute({op:'list_libraries'},exec)
  expect(list.libraries).toEqual([expect.objectContaining({...libraries[0],exports:['THREE','GLTFLoader'],
    loadExample:expect.stringContaining("libraries.load('three')"),parseExample:expect.stringContaining('assets.readAsset(id)'),
    animationExample:expect.stringContaining('THREE.AnimationMixer')})])
 }finally{factory.dispose()}
})

it.each([undefined,[{id:'three',version:'0.179.0'}]])('keeps uninstalled or incompatible preview libraries out of both schema and dispatch',async libraries=>{
 const factory=setup()
 try{
  const {exec,session}=await openTurn(factory,enter({context:{...enter().context,libraries}}),()=>({}))
  const request=await factory.handlers['agent/request-context']({agent:exec.agent,turn:1,step:2},
    ()=>({messages:[session.events[0].data],tools:[factory.tool]}))
  expect(request.tools[0].parameters.properties.op.enum).not.toContain('list_libraries')
  expect(request.system).not.toContain('window.odysseyApp.libraries.load')
  expect(factory.handlers.guard({...exec,name:'app_factory',arguments:{op:'list_libraries'}})).toContain('没有可用')
  await expect(factory.tool.execute({op:'list_libraries'},exec)).rejects.toThrow('没有可用')
 }finally{factory.dispose()}
})
