import {EventEmitter} from 'node:events'
import {readFile} from 'node:fs/promises'
import {expect,it,vi} from 'vitest'
import {registerAppFactory} from '../packages/dsh-research-task-runtime/app-factory.js'
import {importStaticApp} from '../packages/dsh-research-task-runtime/app-factory-import.js'
import {appFactoryRepositories,readAppRepository} from '../packages/dsh-research-task-runtime/app-factory-repository.js'
import {generateAppFactoryIcon} from '../packages/dsh-research-task-runtime/app-factory-icon.js'

const abort=()=>new AbortController().signal
const enter=(body={})=>({op:'open',sessionId:'native_session',prompt:'请做计数器',context:{id:'board',title:'应用',description:'说明',mode:'author',html:''},...body})
function response(onWrite) {
  const res=new EventEmitter()
  res.writeHead=vi.fn();res.write=value=>onWrite?.(JSON.parse(value));res.end=vi.fn()
  return res
}
function setup() {
  const handlers={},definitions=[]
  const ctx={on(name,fn){handlers[name]=fn;return vi.fn()},tools:{schemas:()=>[{name:'app_factory'}],register(def){definitions.push(def);return vi.fn()},guard:()=>vi.fn()},
    webServer:{register({handler}){handlers.route=handler;return vi.fn()}}}
  const dispose=registerAppFactory(ctx,{isTrustedRequest:()=>true,checkPrivate:()=>{},readBody:req=>req.body})
  const rpc=(body,res)=>handlers.route({method:'POST',body},res??response())
  return {handlers,tool:definitions[0],rpc,dispose}
}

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

it('sends the native theme contract on an author turn and preserves the generated source through an acknowledged patch',async()=>{
 const factory=setup()
 const {tool,handlers,dispose}=factory
 const {request:result,exec,session,res}=await openTurn(factory,enter(),args=>{
   expect(args.html).toContain('计数')
   return {saved:true}
 })
 expect(result.tools.map(x=>x.name)).toEqual(['app_factory'])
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

it('uses the configured model and returns its actual icon output',async()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="8"/></svg>'
 async function* model(input){
   expect(input.model).toBe('configured-model')
   expect(input.system).toContain('单色实心剪影')
   expect(input.system).toContain('透明切口')
   expect(input.messages[0].content[0].text).toBe('计时器')
   yield {type:'block-start',index:0,blockType:'text'}
   yield {type:'text-delta',index:0,text:svg}
   yield {type:'block-end',index:0,block:{type:'text',text:svg}}
   yield {type:'finish',reason:{kind:'stop'}}
 }
 expect(await generateAppFactoryIcon({agentDefaultModel:{currentSelection:()=>({provider:'provider',model:'configured-model'})},llm:{stream:model}},'计时器',abort())).toBe(svg)
})

it('recovers malformed icon output once and uses two bars and a fork for an explicitly requested yuan symbol',async()=>{
 const prompts=[]
 async function* model(input) {
   prompts.push(input.system)
   const text=prompts.length===1?'<svg><path':`Here is the icon:
\`\`\`xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="18" rx="2" fill="none" stroke="#000"/><g data-symbol="yuan" transform="translate(12 14) scale(1)"/></svg>
\`\`\``
   yield {type:'block-start',index:0,blockType:'text'}
   yield {type:'text-delta',index:0,text}
   yield {type:'block-end',index:0,block:{type:'text',text}}
   yield {type:'finish',reason:{kind:'stop'}}
 }
 const svg=await generateAppFactoryIcon({agentDefaultModel:{currentSelection:()=>({provider:'provider',model:'local'})},llm:{stream:model}},'带人民币符号的差旅箱',abort())
 expect(prompts).toHaveLength(2)
 expect(prompts[1]).toContain('上次结果未通过校验')
 expect(svg).toContain('M-3 -4L0 -.5L3 -4M0 -.5V4M-2.2 .1H2.2M-2.2 1.8H2.2')
 expect(svg).not.toContain('data-symbol')
})

it('uses the current application conversation for racing icons and recovers from the native max-tokens finish',async()=>{
 const sessionId='session-racing'
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 14h20v3H2z"/></svg>'
 const budgets=[]
 const models=vi.fn(async({payload})=>{
   expect(payload.sessionId).toBe(sessionId)
   return {result:{ok:true,value:{routable:true,current:{provider:'ework-ark',model:'deepseek-v4.1-flash'}}}}
 })
 async function* stream(options) {
   expect([options.provider,options.model]).toEqual(['ework-ark','deepseek-v4.1-flash'])
   budgets.push(options.maxTokens)
   yield {type:'text-delta',index:0,text:budgets.length===1?'<svg':svg}
   yield {type:'finish',reason:{kind:'max-tokens'}}
 }
 const ctx={apiProxy:{sessions:{models}},llm:{stream}}
 expect(await generateAppFactoryIcon(ctx,'赛车游戏',abort(),sessionId)).toBe(svg)
 expect(models).toHaveBeenCalledTimes(1)
 expect(budgets).toHaveLength(2)
 expect(budgets[1]).toBeGreaterThan(budgets[0])
})

it('keeps quota and unavailable-session failures actionable without retrying another model',async()=>{
 async function* stream() {yield {type:'finish',reason:{kind:'error',failure:{code:'AI_QUOTA_WEEK',message:'provider detail'}}}}
 const model=vi.fn(stream)
 const ctx={llm:{stream:model},agentDefaultModel:{currentSelection:()=>({provider:'ework-ark',model:'deepseek-v4.1-flash'})},
   apiProxy:{sessions:{models:()=>({result:{ok:true,value:{routable:false}}})}}}
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',abort(),'session-racing')).rejects.toThrow('当前会话的模型不可用')
 expect(model).not.toHaveBeenCalled()
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',abort())).rejects.toThrow('本周额度不足')
 expect(model).toHaveBeenCalledTimes(1)
})

it('preserves a validated complete icon if the transport disconnects after the SVG',async()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="7"/></svg>'
 let text=svg
 async function* stream(){
   yield {type:'text-delta',index:0,text}
   yield {type:'finish',reason:{kind:'error',failure:{code:'TRANSPORT'}}}
 }
 const ctx={llm:{stream},agentDefaultModel:{currentSelection:()=>({provider:'provider',model:'model'})}}
 expect(await generateAppFactoryIcon(ctx,'赛车游戏',abort())).toBe(svg)
 text='<svg><path'
 await expect(generateAppFactoryIcon(ctx,'赛车游戏',abort())).rejects.toThrow('连接中断')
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
