import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installNotesService } from '../src/main/notes/service'

vi.mock('electron',()=>({BrowserWindow:class{},dialog:{showSaveDialog:async()=>({canceled:true})}}))
const roots: string[] = []
afterEach(() => {roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true }));vi.unstubAllGlobals()})
function service(base?:string,extra:any={}) {
  const root = mkdtempSync(join(tmpdir(), 'ework-note-ipc-')); roots.push(root)
  const progress:any[]=[]
  const window = { isDestroyed: () => false, webContents: { mainFrame: { processId: 1, routingId: 2 },send:(channel:string,value:any)=>progress.push({channel,value}) } }
  let handler: any, owner = 'alice', allowed = true
  const dispose = installNotesService({ ipcMain: { handle: (_channel: string, fn: any) => { handler = fn }, removeHandler: () => {} }, root, getWindow: () => window, owner: () => owner, canRead: () => allowed, runtimeUrl: () => base, clipboard: () => undefined,...extra })
  const event = { sender: window.webContents, senderFrame: window.webContents.mainFrame }
  return { call: (method: string, input: any = {}) => handler(event, method, { sessionId: 'session', owner, ...input }), handler: () => handler, event, progress,changeOwner: () => { owner = 'bob' }, deny: () => { allowed = false }, dispose }
}
it('reports a starting runtime as pending rather than an authoritative empty note history',async()=>{
 const s=service()
 try{expect(await s.call('conversation-load')).toEqual({rows:[],owner:'alice',pending:true})}finally{s.dispose()}
})
it('relays progress to the trusted request and separates it from the final document result',async()=>{
 const s=service('http://127.0.0.1:9999'),wire=[{type:'progress',stage:'thinking',reasoning:'先整理段落。',outputChars:0},{type:'result',result:{kind:'text',markdown:'结果正文'}}].map(v=>JSON.stringify(v)+'\n').join('')
 vi.stubGlobal('fetch',async()=>new Response(wire))
 expect(await s.call('generate',{requestId:'r',markdown:'正文',prompt:'写作',selection:''})).toEqual({kind:'text',markdown:'结果正文'})
 expect(s.progress).toEqual([{channel:'notes:progress',value:{sessionId:'session',requestId:'r',owner:'alice',stage:'thinking',reasoning:'',outputChars:0}}]);s.dispose()
})
it('returns the same host attachment on IPC completion and replay even when the model only returns prose',async()=>{
 const s=service('http://127.0.0.1:9999'),file={kind:'workspace-attachment',saved:true,path:'/workspace/附件/数据.csv',name:'数据.csv',bytes:25,sha256:'a'.repeat(64),source:'https://publisher.example/data.csv',mimeType:'text/csv'}
 const request={requestId:'note-file',entryPoint:'composer',mode:'write',markdown:'',selection:'',prompt:'请下载数据文件。'}
 const events=[{type:'progress',stage:'thinking',reasoning:'',outputChars:0,workspaceAttachments:[file]},{type:'result',result:{kind:'conversation',markdown:'来源已核对。'}}]
 const backend=vi.fn(async()=>new Response(events.map(event=>JSON.stringify(event)).join('\n')))
 vi.stubGlobal('fetch',backend)
 try{
  const result=await s.call('generate',request)
  expect(result).toEqual({kind:'conversation',markdown:'来源已核对。',workspaceAttachments:[file]})
  expect(s.progress[0].value.workspaceAttachments).toEqual([file])
  expect(await s.call('generate',request)).toEqual(result);expect(backend).toHaveBeenCalledTimes(1)
  await expect(s.call('generate',{...request,prompt:'另一份文件'})).rejects.toThrow('不同生成请求')
 }finally{s.dispose()}
})
it('forwards the exact note reference scope through the real generation request',async()=>{
 const s=service('http://127.0.0.1:9999'),context={scope:'selection',components:[{blockId:'chart',title:'收入表',type:'research',content:'123'}]};let body:any
 vi.stubGlobal('fetch',async(_url:any,options:any)=>{body=JSON.parse(options.body);return new Response(JSON.stringify({type:'result',result:{kind:'conversation',markdown:'123'}})+'\n')})
 await s.call('generate',{requestId:'context',markdown:'',selection:'',prompt:'说明',context});expect(body.context).toEqual(context);s.dispose()
})
it('captures authorized attachment sources for AI without forwarding a renderer supplied path or capability',async()=>{
 const reference=vi.fn(async()=>({path:'/owned/source.pdf',name:'source.pdf',revision:{size:42,mtimeMs:123}})),captureSources=vi.fn(()=>({captureId:'trusted-note-capture',totalSources:1})),s=service('http://127.0.0.1:9999',{files:{reference},captureSources});let body:any
 vi.stubGlobal('fetch',async(_url:any,options:any)=>{body=JSON.parse(options.body);return new Response(JSON.stringify({type:'result',result:{kind:'conversation',markdown:'内容'}})+'\n')})
 const component={blockId:'attachment-block',type:'attachment',title:'PDF',content:'文件名和页码',file:{nodeId:'note-file-one',authorizationId:'grant',path:'/private/not-authorized'}}
 await s.call('generate',{requestId:'file',markdown:'',selection:'',prompt:'总结',context:{scope:'selection',captureId:'forged',components:[component]}})
 expect(reference).toHaveBeenCalledWith('alice','session',expect.objectContaining({nodeId:'note-file-one',authorizationId:'grant'}))
 expect(captureSources).toHaveBeenCalledWith('session',[expect.objectContaining({id:'attachment-block',path:'/owned/source.pdf',revision:{size:42,mtimeMs:123}})])
 expect(body.context.captureId).toBe('trusted-note-capture');expect(body.context.components[0]).not.toHaveProperty('file');expect(JSON.stringify(body)).not.toContain('/private/');s.dispose()
})
it('never captures file contents when note references are disabled',async()=>{
 const reference=vi.fn(),captureSources=vi.fn(),s=service('http://127.0.0.1:9999',{files:{reference},captureSources});let body:any
 vi.stubGlobal('fetch',async(_url:any,options:any)=>{body=JSON.parse(options.body);return new Response(JSON.stringify({type:'result',result:{kind:'conversation',markdown:'内容'}})+'\n')})
 await s.call('generate',{requestId:'none',markdown:'',selection:'',prompt:'总结',context:{scope:'none',captureId:'forged',components:[{blockId:'file',type:'attachment',title:'PDF',content:'',file:{nodeId:'note-file-one',authorizationId:'grant'}}]}})
 expect(reference).not.toHaveBeenCalled();expect(captureSources).not.toHaveBeenCalled();expect(body.context).toEqual({scope:'none',components:[]});s.dispose()
})
it('stops before capture or model submission if the account changes while resolving an attachment',async()=>{
 const captureSources=vi.fn();let s:ReturnType<typeof service>
 const reference=vi.fn(async()=>{s.changeOwner();return {path:'/old-account/private.pdf',name:'private.pdf',revision:{size:42,mtimeMs:123}}})
 s=service('http://127.0.0.1:9999',{files:{reference},captureSources});const send=vi.fn();vi.stubGlobal('fetch',send)
 await expect(s.call('generate',{requestId:'changed-owner',markdown:'',selection:'',prompt:'总结',context:{scope:'selection',components:[{blockId:'file',type:'attachment',title:'PDF',content:'',file:{nodeId:'note-file-one',authorizationId:'grant'}}]}})).rejects.toThrow('账号或会话已变化')
 expect(captureSources).not.toHaveBeenCalled();expect(send).not.toHaveBeenCalled();s.dispose()
})
it('does not forward a previous account’s progress after identity changes',async()=>{
 const s=service('http://127.0.0.1:9999')
 vi.stubGlobal('fetch',async()=>{s.changeOwner();return new Response(JSON.stringify({type:'progress',stage:'thinking',reasoning:'旧账号内容',outputChars:0})+'\n'+JSON.stringify({type:'result',result:{kind:'text',markdown:'旧结果'}})+'\n')})
 await expect(s.call('generate',{requestId:'r'})).rejects.toThrow('账号已变化');expect(s.progress).toEqual([]);s.dispose()
})
it('refuses child frames and sessions unavailable to the account', async () => {
  const s = service()
  expect(() => s.handler()({ ...s.event, senderFrame: { processId: 1, routingId: 3 } }, 'load', { sessionId: 'session' })).toThrow('main EWork')
  s.deny(); await expect(s.call('load')).rejects.toThrow('不可用')
})
it('routes media lease lifecycle through the current note owner and rejects stale identities',async()=>{
 const media=vi.fn(async()=>({url:'sherlock-preview://opaque/',releaseId:'opaque',expiresAt:1234,kind:'video'})),s=service(undefined,{files:{media}})
 const input={nodeId:'note-file-video',authorizationId:'authorized',action:'renew',releaseId:'old'}
 expect(await s.call('file-media',input)).toMatchObject({releaseId:'opaque',kind:'video'})
 expect(media).toHaveBeenCalledWith('alice','session',expect.objectContaining(input))
 s.changeOwner();await expect(s.call('file-media',{...input,owner:'alice'})).rejects.toThrow('账号已变化')
 s.deny();await expect(s.call('file-media',input)).rejects.toThrow('不可用');expect(media).toHaveBeenCalledOnce();s.dispose()
})
it('rejects writes from an earlier account and keeps account notes separate', async () => {
  const s = service(), content = { title: 'A', blocks: [], yjs: '' }
  await s.call('save', { revision: 0, content, clientId: 'client' })
  s.changeOwner()
  await expect(s.call('save', { owner: 'alice', revision: 1, content })).rejects.toThrow('账号已变化')
  expect((await s.call('load')).saved.title).toBe('')
})
it('renders a native line chart with its real data and SVG instead of a blank block', async () => {
  const result = await service().call('render', { spec: { version: 1, type: 'chart', title: '测试', variant: 'line', labels: ['一月', '二月'], series: [{ name: '收入', values: [10, 20] }] } })
  expect(result.html).toContain('<svg')
  expect(result.html).toContain('收入')
  expect(result.html).toContain('二月')
})
it('renders a native table and escapes supplied cell markup', async () => {
  const result = await service().call('render', { spec: { version: 1, type: 'table', title: '比较', columns: ['项目', '值'], rows: [['<script>unsafe</script>', 0], ['B', -5]] } })
  expect(result.html).toContain('<table')
  expect(result.html).toContain('&lt;script&gt;unsafe&lt;/script&gt;')
  expect(result.html).toContain('-5')
})

it('routes generated note bindings only after the exact component has been saved',async()=>{
 const request=vi.fn(async()=>({id:'binding'})),visible=vi.fn(),reply=vi.fn(),s=service(undefined,{componentData:{request,visible,reply}})
 const spec={version:1,type:'table',title:'BTC',columns:['价格'],rows:[[100]]},node={id:'note-component-one',kind:'generated-container',containerSpec:spec},recipe={intervalMinutes:1,requests:[]}
 await expect(s.call('component-data',{action:'bind-generated',nodeId:node.id,initialSpec:spec,recipe})).rejects.toThrow('尚未保存')
 await s.call('save',{revision:0,clientId:'client',content:{title:'笔记',blocks:[{id:'block',type:'research',props:{payload:JSON.stringify(node)}}],yjs:''}})
 await expect(s.call('component-data',{action:'bind-generated',nodeId:node.id,initialSpec:{...spec,title:'过期'},recipe})).rejects.toThrow('内容已变化')
 expect(request).not.toHaveBeenCalled()
 await expect(s.call('component-data',{action:'bind-generated',nodeId:node.id,initialSpec:spec,recipe})).resolves.toEqual({id:'binding'})
 expect(request).toHaveBeenCalledWith('session',expect.objectContaining({action:'bind-generated',nodeId:node.id,initialSpec:spec,recipe}))
 await s.call('component-data-visible',{active:true});expect(visible).toHaveBeenCalledWith('session',true)
 await expect(s.call('component-data-visible',{active:'true'})).rejects.toThrow('可见状态')
 await s.call('component-data-reply',{requestId:'reply',result:{revision:'revision'}});expect(reply).toHaveBeenCalledWith(expect.objectContaining({sessionId:'session',requestId:'reply'}))
 s.changeOwner();await expect(s.call('component-data-reply',{owner:'alice',requestId:'reply'})).rejects.toThrow('账号已变化');s.dispose()
})

it('forwards an explicit selected component target to the child generation boundary',async()=>{
 const s=service('http://127.0.0.1:9999');let body:any
 vi.stubGlobal('fetch',async(_url:any,options:any)=>{body=JSON.parse(options.body);return new Response(JSON.stringify({type:'result',result:{kind:'component',targetBlockId:'selected',node:{id:'generated'}}})+'\n')})
 await s.call('generate',{requestId:'target',mode:'component',targetBlockId:'selected',prompt:'重新生成所选图表',context:{scope:'selection',components:[{blockId:'selected',type:'research',title:'所选图表',content:'内容'}]}})
 expect(body.targetBlockId).toBe('selected');expect(body.context.components.map((item:any)=>item.blockId)).toEqual(['selected']);s.dispose()
})

it('admits three card-local jobs plus one ordinary job and scopes each stop to its owner, session and request',async()=>{
 const s=service('http://127.0.0.1:9999'),jobs=new Map<string,{signal:AbortSignal;body:any;finish():void}>(),pending:Promise<any>[]=[]
 vi.stubGlobal('fetch',(_url:any,options:any)=>new Promise<Response>((resolve,reject)=>{
  const body=JSON.parse(options.body),signal=options.signal as AbortSignal
  jobs.set(body.requestId,{signal,body,finish:()=>resolve(new Response(JSON.stringify({type:'result',result:{kind:'text',markdown:'完成'}})+'\n'))})
  signal.addEventListener('abort',()=>reject(signal.reason),{once:true})
 }))
 const start=(requestId:string,local:boolean)=>s.call('generate',{requestId,prompt:'需求',markdown:'',selection:'',mode:local?'component':'write',...(local?{entryPoint:'component'}:{})})
 try{
  for(const id of ['card-1','card-2','card-3'])pending.push(start(id,true).then((result:any)=>({result}),(error:unknown)=>({error})))
  await new Promise(resolve=>setImmediate(resolve));expect(jobs.size).toBe(3)
  await expect(start('card-overflow',true)).rejects.toThrow('等待')
  pending.push(start('right-1',false).then((result:any)=>({result}),(error:unknown)=>({error})));await new Promise(resolve=>setImmediate(resolve));expect(jobs.size).toBe(4)
  expect(jobs.get('card-1')!.body.entryPoint).toBe('component');expect(jobs.get('right-1')!.body.entryPoint).toBeUndefined()
  await s.call('stop',{requestId:'card-1',sessionId:'other-note'});expect(jobs.get('card-1')!.signal.aborted).toBe(false)
  await s.call('stop',{requestId:'card-1'});expect(jobs.get('card-1')!.signal.aborted).toBe(true);expect(jobs.get('card-2')!.signal.aborted).toBe(false);expect(jobs.get('right-1')!.signal.aborted).toBe(false)
  await pending[0];await expect(start('right-overflow',false)).rejects.toThrow('等待')
  s.changeOwner();await s.call('stop',{requestId:'card-2'});expect(jobs.get('card-2')!.signal.aborted).toBe(false)
 }finally{for(const job of jobs.values())job.finish();await Promise.all(pending);s.dispose()}
})
it('forwards an inline insertion anchor through the existing capability loop and refuses malformed or cross-document anchors',async()=>{
 const s=service('http://127.0.0.1:9999'),sent:any[]=[]
 vi.stubGlobal('fetch',async(url:any,options:any)=>{if(String(url).includes('/notes/generate'))sent.push(JSON.parse(options.body));return new Response(JSON.stringify({type:'result',result:{kind:'text',markdown:'新增段落',inlineOrder:'before-components'}})+'\n')})
 const insertionAnchor={documentId:'opened-doc',blockId:'blank-paragraph',position:{type:{client:1,clock:2},assoc:0}}
 const input={requestId:'inline-forward',mode:'write',entryPoint:'inline',prompt:'在这里写一段',markdown:'原文',selection:'',context:{scope:'note',components:[]},capabilityContext:{documentId:'opened-doc',selectedBlockIds:[],selectedParagraphIds:[]},insertionAnchor}
 try{
  expect(await s.call('generate',input)).toMatchObject({kind:'text',markdown:'新增段落',inlineOrder:'before-components'});expect(sent[0]).toMatchObject({insertionAnchor,entryPoint:'inline',clientContext:{documentId:'opened-doc'},clientCapabilities:expect.any(Array)})
  await expect(s.call('generate',{...input,requestId:'wrong-doc',insertionAnchor:{...insertionAnchor,documentId:'other-doc'}})).rejects.toThrow('插入位置')
  await expect(s.call('generate',{...input,requestId:'bad-position',insertionAnchor:{...insertionAnchor,position:null}})).rejects.toThrow('插入位置');expect(sent).toHaveLength(1)
 }finally{s.dispose()}
})
it('reads binding statuses from the Notes engine under read permission without routing to the Research engine',async()=>{
 const rows=[{nodeId:'note-node',status:'error'}],request=vi.fn(async()=>rows),s=service(undefined,{canWrite:()=>false,componentData:{request}})
 try{expect(await s.call('component-data-status')).toEqual({owner:'alice',rows});expect(request).toHaveBeenCalledWith('session',{action:'list'});s.deny();await expect(s.call('component-data-status')).rejects.toThrow();expect(request).toHaveBeenCalledOnce()}finally{s.dispose()}
})
it.each([true,false])('returns actual native edit permission with the existing trusted document readiness acknowledgement (writable=%s)',async editable=>{
 const s=service(undefined,{canWrite:()=>editable})
 try{expect(await s.call('capability-ready',{documentId:'native-doc',active:true})).toEqual({ok:true,editable})}finally{s.dispose()}
})

it('rejects unready, stale, read-only or non-empty-table native shortcut requests before any model or write',async()=>{
 let writable=true;const s=service('http://127.0.0.1:9999',{canWrite:()=>writable}),send=vi.fn();vi.stubGlobal('fetch',send)
 const input={requestId:'native-one',documentId:'document',anchorId:'anchor',prompt:'创建一个3乘3的表格',title:'原生笔记'}
 await expect(s.call('native-table',input)).rejects.toThrow('过期')
 await s.call('capability-ready',{documentId:'document',active:true})
 await expect(s.call('native-table',{...input,documentId:'foreign'})).rejects.toThrow('过期');writable=false;await expect(s.call('native-table',input)).rejects.toThrow('不可编辑');writable=true
 await expect(s.call('native-table',{...input,prompt:'创建一个3乘3的表格，填入收入数据'})).rejects.toThrow('过期')
 await expect(s.call('native-table',{...input,effect:{state:'saved'}})).rejects.toThrow('过期');expect(send).not.toHaveBeenCalled();expect(s.progress).toEqual([]);s.dispose()
})
it('never accepts a renderer saved flag without a matching actual native table in NotesStore',async()=>{
 const s=service('http://127.0.0.1:9999');vi.stubGlobal('fetch',async(_url:any,options:any)=>{const input=JSON.parse(options.body);return new Response(JSON.stringify(input.action==='conversation-native-end'?{ok:true,phase:input.phase,result:{kind:'conversation',markdown:input.receipt.message,capabilityReceipts:[input.receipt]}}:{ok:true}))})
 await s.call('capability-ready',{documentId:'document',active:true})
 const pending=s.call('native-table',{requestId:'native-one',documentId:'document',anchorId:'anchor',prompt:'创建一个3乘3的表格',title:'原生笔记'})
 await vi.waitFor(()=>expect(s.progress.filter(row=>row.value.action==='notes.blocks.read')).toHaveLength(1));const read=s.progress.find(row=>row.value.action==='notes.blocks.read').value
 await s.call('capability-reply',{requestId:read.requestId,result:{status:'succeeded',data:{revision:'revision',blocks:[{block:{id:'anchor',type:'paragraph'}}]}}})
 await vi.waitFor(()=>expect(s.progress.filter(row=>row.value.action==='notes.blocks.apply')).toHaveLength(1));const apply=s.progress.find(row=>row.value.action==='notes.blocks.apply').value
 await s.call('capability-reply',{requestId:apply.requestId,result:{status:'succeeded',effect:{kind:'native-blocks',state:'saved',actionId:'native-one',changedBlockIds:['invented-table'],revision:'saved-revision'}}})
 expect(await pending).toMatchObject({phase:'failed',receipt:{status:'failed',message:expect.stringContaining('尚未确认')}});s.dispose()
})
it('does not repeat an already durable native request after the Main response cache is gone',async()=>{
 const prior={requestId:'native-one',phase:'accepted',nativeOperation:'table',prompt:'创建一个3乘3的表格',result:{kind:'conversation',markdown:'已保存原生笔记内容。',capabilityReceipts:[{status:'succeeded',capability:'notes.blocks.apply',effect:{kind:'native-blocks',state:'saved',actionId:'native-one',changedBlockIds:['old-table'],revision:'saved'}}]}}
 const s=service('http://127.0.0.1:9999'),send=vi.fn(async()=>new Response(JSON.stringify({ok:true,row:prior})));vi.stubGlobal('fetch',send)
 await s.call('capability-ready',{documentId:'document',active:true})
 expect(await s.call('native-table',{requestId:'native-one',documentId:'document',anchorId:'anchor',prompt:prior.prompt,title:'原生笔记'})).toMatchObject({phase:'accepted',result:prior.result});expect(send).toHaveBeenCalledOnce();expect(s.progress).toEqual([]);s.dispose()
})

it('settles a recovered preparing native admission as a real failed history row instead of caching a nonterminal response',async()=>{
 const requests:any[]=[],s=service('http://127.0.0.1:9999');vi.stubGlobal('fetch',async(_url:any,options:any)=>{const input=JSON.parse(options.body);requests.push(input);return new Response(JSON.stringify(input.action==='conversation-native-begin'?{ok:true,row:{requestId:'native-retry',nativeOperation:'table',phase:'preparing',prompt:'创建一个3乘3的表格'}}:{ok:true,phase:input.phase,result:{kind:'conversation',markdown:input.receipt.message,capabilityReceipts:[input.receipt]}}))})
 await s.call('capability-ready',{documentId:'document',active:true});const input={requestId:'native-retry',documentId:'document',anchorId:'anchor',prompt:'创建一个3乘3的表格',title:'原生笔记'}
 expect(await s.call('native-table',input)).toMatchObject({phase:'failed',receipt:{status:'failed'}});expect(requests.map(row=>row.action)).toEqual(['conversation-native-begin','conversation-native-end']);expect(requests[1].phase).toBe('failed');expect(s.progress).toEqual([])
 expect(await s.call('native-table',input)).toMatchObject({phase:'failed'});expect(requests).toHaveLength(2);s.dispose()
})

it('turns a sidebar image prompt into a note-owned image and reads the same PNG after saving and loading',async()=>{
  const {generateNoteSuggestion}=createRequire(import.meta.url)('../packages/dsh-research-task-runtime/notes-ai.js')
  const {NoteFiles}=await import('../src/main/notes/files')
  const {ResearchFilePreviewRegistry}=await import('../src/main/state/research-file-preview')
  const {noteImageBlocks}=await import('../src/shared/note-files')
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAIAAAA2iEnWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWP4z8DwnwGMERQARNAF+661WskAAAAASUVORK5CYII=','base64')
  const ref={attachmentId:'image-reference',mediaType:'image/png',bytes:png.length,width:2,height:3,name:'海边.png'}
  const session={events:[] as any[],append(type:string,data:any){const event={seq:this.events.length,time:Date.now(),type,data};this.events.push(event);return event}}
  const provider={models:[{id:'test-image'}],generate:vi.fn(async()=>({data:png}))}
  const store={imageLimits:{maxImageBytes:1024,maxMessageImageBytes:4096,maxImagesPerMessage:4,mediaTypes:['image/png']},saveImage:vi.fn(async()=>ref),saveImages:vi.fn(async()=>[ref])}
  const ctx={attachments:store,sessions:{get:()=>session},sessionTitle:{rename:(_:any,title:string)=>{session.append('session/title',{title});return {title}}}}
  const root=mkdtempSync(join(tmpdir(),'note-image-flow-'));roots.push(root)
  const registry=new ResearchFilePreviewRegistry({storage:{load:()=>[],save:()=>true},canReadAuthorization:()=>true})
  const files=new NoteFiles({root,registry,owner:()=>'alice',canRead:()=>true,workspaceRoot:async()=>null,reveal:()=>{}})
  const s=service('http://127.0.0.1:9999',{files})
  const attachmentReads:string[]=[]
  vi.stubGlobal('fetch',async(url:URL,init:RequestInit)=>{
    const body=JSON.parse(String(init.body))
    if(url.pathname==='/sherlock/notes/generate'){
      const result=await generateNoteSuggestion(ctx,body,undefined,undefined,{localImage:provider})
      return new Response(JSON.stringify({type:'result',result})+'\n')
    }
    if(url.pathname==='/api/session.attachment'){
      const reference=session.events.flatMap(e=>e.data.message?.content||[]).find(b=>b.attachment?.attachmentId===body.payload.attachmentId)
      expect(body.payload.sessionId).toBe('session')
      attachmentReads.push(body.payload.attachmentId)
      return Response.json({rpcId:body.rpcId,result:{ok:true,value:{attachment:reference.attachment,data:png.toString('base64')}}})
    }
    return Response.json({})
  })
  try{
    await s.call('capability-ready',{documentId:'document',active:true})
    const input={requestId:'draw',entryPoint:'composer',mode:'write',prompt:'在笔记里插入一张海边日落的水彩插画',title:'笔记',selection:'',markdown:'海边',images:[],capabilityContext:{documentId:'document',selectedBlockIds:[]}}
    const result=await s.call('generate',input)
    expect(result).toMatchObject({kind:'image',files:[{mediaKind:'image',noteDisplay:'inline',authorizationId:expect.any(String)}]})
    expect(await s.call('generate',input)).toEqual(result)
    const uploaded=await s.call('generate',{...input,requestId:'upload',prompt:'把上传的图片插入笔记',images:[{type:'image',mediaType:'image/png',data:png.toString('base64')}]})
    expect(uploaded.files).toHaveLength(1)
    expect(attachmentReads).toEqual(['image-reference','image-reference'])
    expect(provider.generate).toHaveBeenCalledTimes(1)
    const blocks=noteImageBlocks(result.files)
    const saved=await s.call('save',{revision:0,content:{title:'笔记',blocks,yjs:''},clientId:'client'})
    expect(saved.status).toBe('saved')
    const loaded=await s.call('load'),node=JSON.parse(loaded.saved.blocks[0].props.payload)
    const identity={nodeId:node.id,authorizationId:node.authorizationId}
    const lease=await s.call('file-media',identity)
    expect(JSON.stringify(loaded.saved)).not.toContain(lease.releaseId)
    expect(Buffer.from(await(await registry.handle(new Request(lease.url))).arrayBuffer())).toEqual(png)
  }finally{s.dispose()}
})

it('keeps image questions, quoted examples and requests for captions on the normal writing route',async()=>{
  const {noteImageIntent}=createRequire(import.meta.url)('../packages/dsh-research-task-runtime/note-images.js')
  const intent=(prompt:string)=>noteImageIntent({mode:'write',entryPoint:'composer',clientContext:{editable:true},prompt})
  for(const prompt of ['如何在笔记插入图片？','写一个生成图片的提示词','把图片说明插入笔记','不要生成图片','解释“生成一张水彩插画”','如何生成一张图？','generate an image caption','帮我写一个海报生图提示词','这里可以插入图片吗？','帮我写一段关于生成图片的说明','插入一张数据表格','请给这张图片配个标题','可以教我插入一张图片吗？'])expect(intent(prompt)).toBeUndefined()
  for(const prompt of ['请给本文配一张图','画一只猫','Generate an illustration of the sea','可以帮我在笔记里插入一张海报吗？','用这个提示词生成图片：一片树林','生成一张小猫在草坪上玩耍'])expect(intent(prompt)).toBe('generate')
})
