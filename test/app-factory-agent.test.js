import {EventEmitter} from 'node:events'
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
it('binds a normal turn to its exact session, saves only after the UI acknowledges and expires it at turn end',async()=>{
 const {rpc,tool,handlers,dispose}=setup()
 let key,id
 const res=response(packet=>{
   if(packet.ready){key=packet.key;return}
   expect(packet.args.html).toContain('计数')
   void rpc({op:'ack',id,key,requestId:packet.requestId,result:{saved:true}})
 })
 await rpc(enter(),res)
 id=res.writeHead.mock.calls[0][1]['x-app-turn']
 const message={id:'human',role:'user',source:{kind:'user'},content:[{type:'text',text:'请做计数器\n<odyssey-app-turn id="'+id+'"/>'}]}
 const session={id:'native_session',header:{},events:[{type:'user/message',data:message}]},agent={session}
 const makeRequest=async()=>({messages:[message],tools:[{name:'bash'},{name:'app_factory'}]})
 const result=await handlers['agent/request-context']({agent},makeRequest)
 expect(result.tools.map(x=>x.name)).toEqual(['app_factory'])
 expect(JSON.stringify(result.messages)).not.toContain('odyssey-app-turn')
 const args={op:'save',html:'<!doctype html><button>计数</button>'}
 expect(await tool.execute(args,{agent,signal:abort()})).toEqual({saved:true})
 await expect(tool.execute({op:'patch',edits:[{find:'计数',replace:'计数器'},{find:'未知锚点',replace:'其他'}]},{agent,signal:abort()})).rejects.toThrow('未唯一匹配')
 expect((await tool.execute({op:'read_source'},{agent,signal:abort()})).source).toBe(args.html)
 await tool.execute({op:'patch',edits:[{find:'计数',replace:'计数器'}]},{agent,signal:abort()})
 expect((await tool.execute({op:'read_source'},{agent,signal:abort()})).source).toContain('<button>计数器</button>')
 await expect(tool.execute(args,{agent:{session:{...session,id:'other'}},signal:abort()})).rejects.toThrow()
 handlers['session/event'](session,{type:'turn/end'})
 await expect(tool.execute(args,{agent,signal:abort()})).rejects.toThrow()
 expect(res.end).toHaveBeenCalled()
 dispose()
})
it('imports actual source files and asset dependencies from the allowed repo and rejects unsupported builds',async()=>{
 const files={'docs/index.html':'<title>Counter</title><link rel=stylesheet href="./css/base.css"><button>0</button><script type="module" src="./app.js"></script>',
 'docs/css/base.css':'button{color:red;background-image:url(../dot.png)}','docs/dot.png':Buffer.from([1,2,3]),'docs/app.js':'import { inc } from "./math.js";document.querySelector("button").onclick=inc','docs/math.js':'export function inc(){this.textContent="1"}'}
 const request=vi.fn(async url=>{
   const file=decodeURIComponent(new URL(url).pathname.split('/contents/')[1])
   if(!(file in files))return new Response('',{status:404})
   const data=Buffer.from(files[file]);return Response.json({type:'file',encoding:'base64',content:data.toString('base64'),size:data.length})
 })
 const args={repository:'Example/App',path:'docs/index.html',revision:'gh-pages'}
 const repositories=appFactoryRepositories('https://github.com/Example/App')
 const imported=await importStaticApp(args,repositories,abort(),request)
 expect(imported.fileCount).toBe(5)
 expect(imported.html).toContain('data:text/javascript;base64,')
 expect(imported.html).toContain('data:text/css;base64,')
 expect(request.mock.calls.every(([url])=>new URL(url).searchParams.get('ref')==='gh-pages')).toBe(true)
 await expect(readAppRepository({repository:'Other/Repository'},repositories,abort(),request)).rejects.toThrow()
 files['docs/app.js']='import React from "react"'
 await expect(importStaticApp(args,repositories,abort(),request)).rejects.toThrow('预先打包')
})
it('uses the configured model and returns its actual icon output',async()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><circle cx="12" cy="12" r="8"/></svg>'
 async function* model(input){
   expect(input.model).toBe('configured-model')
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

it('embeds a real board image crop, preserves its bytes on a later edit and keeps missing assets local to the draft',async()=>{
 const {embedFactoryVisuals,projectFactorySource,validFactoryVisuals}=await import('../packages/dsh-research-task-runtime/app-factory-visuals.js')
 const {default:sharp}=await import('sharp')
 const png=await sharp({create:{width:100,height:80,channels:3,background:'#f04010'}}).png().toBuffer()
 const visuals=[{name:'reference.png',mediaType:'image/png',data:png.toString('base64')}]
 expect(validFactoryVisuals(visuals)).toBe(true)
 expect(validFactoryVisuals([{...visuals[0],mediaType:'text/html'}])).toBe(false)
 const original='<html><img alt="Reference detail" src="factory-crop:1,100,200,300,250"></html>'
 const saved=await embedFactoryVisuals(original,'',visuals,abort())
 const url=saved.match(/data:image\/webp;base64,([^"]+)/)[1]
 expect(await sharp(Buffer.from(url,'base64')).metadata()).toMatchObject({width:30,height:20})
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
