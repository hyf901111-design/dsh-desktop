import {it,expect,vi} from 'vitest'
import {ClientCapabilityService,installClientCapabilityBinding} from '../src/main/state/client-capability-service'
function harness(){
 let owner='alice',now=1000,scheduled=false,canvasAvailable=true,fullscreen=false,zoom=0,revision='r1',actionId='',mode='research'
 const calls:any[]=[],o:any={owner:()=>owner,canRead:(id:string)=>id==='s',scheduled:()=>scheduled,now:()=>now,canvasAvailable:()=>canvasAvailable,canvas:vi.fn(async(_id:string,method:string,args:any)=>{calls.push([method,args]);if(method==='inspect')return{revision,nodes:[{id:'n',editableFields:['title']}],writable:true};if(args.revision!==revision)throw Error('revision conflict');if(method==='apply'){revision='r2';actionId='a1';return{actionId,revision,canUndo:true}}if(args.actionId!==actionId)throw Error('wrong action');revision='r3';return{revision}}),window:vi.fn(async(action:string,args:any)=>{calls.push([action,args]);if(action==='zoom-in')zoom+=.5;if(action==='zoom-out')zoom-=.5;if(action==='zoom-reset')zoom=0;if(action==='fullscreen')fullscreen=args.enabled;return{zoomLevel:zoom,fullscreen}}),send:(v:any)=>{mode=v.mode;service.bind({sessionId:'s',mode,active:true})}}
 const service=new ClientCapabilityService(o);const bind=(m='research')=>{mode=m;service.bind({sessionId:'s',mode:m,active:true})};bind()
 const catalog=()=>service.request({sessionId:'s',turnId:'1',method:'catalog'})
 const action=(capability:string,args:any={},requestId=capability)=>service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId,capability,arguments:args}})
 return{service,o,bind,catalog,action,calls,changeOwner:()=>owner='bob',expire:(ms=100000)=>now+=ms,schedule:()=>scheduled=true,noCanvas:()=>canvasAvailable=false}
}
it('executes real canvas inspect→apply→undo and window commands with idempotent actual receipts',async()=>{
 const h=harness();await h.catalog();const read:any=await h.action('canvas.inspect');expect(read.data.revision).toBe('r1')
 const apply:any=await h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]});expect(apply.data).toMatchObject({actionId:'a1',revision:'r2'})
 expect(await h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]})).toEqual(apply);expect(h.o.canvas).toHaveBeenCalledTimes(2)
 expect((await h.action('canvas.undo',{revision:'r2',actionId:'a1'})).status).toBe('succeeded')
 expect((await h.action('ui.zoom.in') as any).data.zoomLevel).toBe(.5)
 expect((await h.action('ui.fullscreen.set',{enabled:true}) as any).data.fullscreen).toBe(true)
 expect((await h.action('ui.zoom.reset') as any).data.zoomLevel).toBe(0)
 expect(h.calls.map(c=>c[0])).toEqual(['inspect','apply','undo','zoom-in','fullscreen','zoom-reset'])
})
it('binds primary assistant management to the current owner, app, visibility and write intent', async () => {
 const h=harness(), signal=new AbortController().signal
 const listSchedule=vi.fn(async()=>({status:'succeeded',data:['晨报']}))
 const toggleSchedule=vi.fn(async()=>({status:'succeeded'}))
 h.o.management=()=>({listSchedule,toggleSchedule,listIntegrations:listSchedule})
 const view={app:'scheduled' as const,token:'scheduled-view'}
 const read={id:'turn',owner:'alice',text:'打开定时任务，查看任务列表。',primary:true,ownerApps:true as const}
 let visible=true
 const open=(request:typeof read)=>h.service.athenaManagement(view,request,()=>visible,signal)
 expect(open({...read,primary:false})).toBeUndefined()
 expect(h.service.athenaManagement({...view,app:'plugin'},read,()=>true,signal)).toBeUndefined()
 const list=open(read)!
 expect(list.capabilities.map(item=>item.id)).toEqual(['scheduled.list'])
 const action={operation:'execute' as const,capability:'scheduled.set_enabled',requestId:'toggle',
   arguments:{id:'morning',revision:'v1',enabled:false}}
 expect((await list.execute(action)).status).toBe('unavailable')
 expect(toggleSchedule).not.toHaveBeenCalled()
 expect((await list.execute({...action,capability:'scheduled.list',requestId:'list',arguments:{}})).data).toEqual(['晨报'])
 const edit=open({...read,text:'打开定时任务，再暂停晨报。'})!
 expect((await edit.execute(action)).status).toBe('succeeded')
 expect((await edit.execute(action)).status).toBe('succeeded')
 expect(toggleSchedule).toHaveBeenCalledOnce()
 visible=false
 expect((await edit.execute({...action,requestId:'after-change'})).status).toBe('unavailable')
 visible=true
 h.changeOwner()
 expect((await edit.execute({...action,requestId:'after-logout'})).status).toBe('unavailable')
 expect(toggleSchedule).toHaveBeenCalledOnce()
})
it('admits Athena only to the intended workspace and exposes writes only with current user authorization', async () => {
 const h = harness(), signal = new AbortController().signal
 const visible = h.service.currentVisibleContext('document')!
 const view = { app: 'research' as const, sessionId: 's', generation: visible.generation }
 const read = { id: 'read', owner: 'alice', text: '帮我查看研究画布。' }
 const write = { id: 'write', owner: 'alice', text: '帮我整理研究看板里的组件。' }
 const catalog = { operation: 'catalog' as const }
 expect((await h.service.athenaWorkspace(view, catalog, read, signal)).capabilities.map((item: any) => item.id)).toEqual(['canvas.inspect'])
 const action = { operation: 'execute' as const, capability: 'canvas.apply', requestId: 'arrange', arguments: { revision: 'r1', operations: [{ op: 'arrange' }] } }
 await expect(h.service.athenaWorkspace(view, action, read, signal)).rejects.toThrow('未获准')
 expect(await h.service.athenaWorkspace(view, action, write, signal)).toMatchObject({ status: 'succeeded', data: { revision: 'r2' } })
 h.service.finishAthenaTurn(write.id, write.owner)
 h.bind('conversation')
 await expect(h.service.athenaWorkspace(view, catalog, write, signal)).rejects.toThrow('工作区已变化')
})
it('captures current visible mode, navigates using the same session handler, then requires fresh catalog',async()=>{
 const h=harness();h.bind('conversation');const c:any=await h.catalog();expect(c.mode).toBe('conversation');expect(c.capabilities.find((d:any)=>d.id==='canvas.apply').available).toBe(false)
 expect((await h.action('ui.mode.set',{mode:'research'})).status).toBe('succeeded')
 await expect(h.action('canvas.inspect')).rejects.toThrow('目录')
 expect((await h.catalog() as any).mode).toBe('research');expect((await h.action('canvas.inspect')).status).toBe('succeeded')
 // Repeating a completed request after a fresh catalog replays its receipt.
 expect((await h.action('ui.mode.set',{mode:'research'})).status).toBe('succeeded')
 await expect(h.action('ui.mode.set',{mode:'notes'})).rejects.toThrow('标识')
})
it('never borrows a hidden canvas or Notes document from ordinary chat',async()=>{
 const h=harness();h.noCanvas();h.bind('conversation');const c:any=await h.catalog()
 expect(c.capabilities.filter((d:any)=>d.available).map((d:any)=>d.id)).toEqual(['ui.zoom.in','ui.zoom.out','ui.fullscreen.set','ui.mode.set','ui.zoom.reset'])
 expect((await h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]})).status).toBe('unavailable')
 expect((await h.action('notes.export',{format:'pdf'})).status).toBe('unavailable');expect(h.calls).toHaveLength(0)
})
it('refuses invalid schema, session/owner/mode changes, expired binding, scheduled execution and cancelled work',async()=>{
 const h=harness();await h.catalog()
 expect((await h.action('ui.zoom.in',{ipc:'arbitrary'})).status).toBe('failed')
 await expect(h.service.request({sessionId:'other',turnId:'1',method:'catalog'})).rejects.toThrow('绑定')
 const controller=new AbortController();controller.abort();await expect(h.service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId:'c',capability:'ui.zoom.in',arguments:{}}},controller.signal)).rejects.toThrow()
 h.changeOwner();await expect(h.action('ui.zoom.in')).rejects.toThrow('绑定');expect(h.calls).toHaveLength(0)
 const expired=harness();expired.expire();await expect(expired.catalog()).rejects.toThrow('绑定')
 const scheduled=harness();scheduled.schedule();await expect(scheduled.catalog()).rejects.toThrow('绑定')
})
it('rechecks trusted window IPC and does not accept model/UI target fields',()=>{
 const h=harness(),handlers=new Map(),frame={processId:1,routingId:2},window={isDestroyed:()=>false,webContents:{mainFrame:frame}}
 installClientCapabilityBinding({ipcMain:{removeHandler:(n:string)=>handlers.delete(n),handle:(n:string,fn:any)=>handlers.set(n,fn)},getWindow:()=>window,service:h.service})
 const bind=handlers.get('client-capabilities:bind')
 expect(()=>bind({sender:{},senderFrame:frame},{sessionId:'s',mode:'research',active:true})).toThrow('main')
 expect(()=>h.service.bind({sessionId:'s',mode:'research',active:true,nodeId:'other'})).toThrow('上下文')
})
it('keeps trusted shutdown IPC alive for late header events without allowing new bindings',()=>{
 const h=harness(),handlers=new Map(),frame={processId:1,routingId:2},window={isDestroyed:()=>false,webContents:{mainFrame:frame}}
 const event={sender:window.webContents,senderFrame:frame},request={sessionId:'s',mode:'research',active:true}
 const dispose=vi.spyOn(h.service,'dispose')
 const close=installClientCapabilityBinding({ipcMain:{removeHandler:(n:string)=>handlers.delete(n),handle:(n:string,fn:any)=>handlers.set(n,fn)},getWindow:()=>window,service:h.service})
 expect(handlers.get('client-capabilities:bind')(event,request)).toEqual({ok:true})
 close.stop()
 expect(dispose).toHaveBeenCalledOnce()
 expect(handlers.get('client-capabilities:bind')(event,request)).toEqual({ok:false})
 expect(handlers.get('client-capabilities:bind')(event,{...request,active:false})).toEqual({ok:false})
 expect(handlers.get('client-capabilities:navigation-prepare')(event,'late')).toBe(false)
 expect(handlers.get('client-capabilities:navigation-result')(event,{id:'late',ok:true})).toBe(false)
 expect(()=>handlers.get('client-capabilities:bind')({...event,sender:{}},request)).toThrow('main')
 expect(h.service.currentVisibleContext()).toBeUndefined()
 close()
 expect(handlers.size).toBe(0)
 expect(dispose).toHaveBeenCalledOnce()
})
it('keeps same-turn receipts beyond UI heartbeat intervals and refreshes a newly available canvas catalog',async()=>{
 const h=harness();h.noCanvas();await h.catalog();expect((await h.action('ui.zoom.in') as any).data.zoomLevel).toBe(.5)
 h.expire(600001);h.bind();h.o.canvasAvailable=()=>true
 const catalog:any=await h.catalog();expect(catalog.capabilities.find((d:any)=>d.id==='canvas.apply').available).toBe(true)
 expect((await h.action('ui.zoom.in') as any).data.zoomLevel).toBe(.5);expect(h.calls.filter(x=>x[0]==='zoom-in')).toHaveLength(1)
})
it.each(['mode','session','owner','dispose'])('cancels an in-flight old-context canvas operation on %s invalidation',async change=>{
 const h=harness();let mutation=false,entered!:()=>void;const ready=new Promise<void>(r=>entered=r)
 h.o.canvas=vi.fn(async(_id:string,method:string,_args:any,signal:AbortSignal)=>{if(method==='inspect')return{revision:'r1'};entered();await new Promise((resolve,reject)=>{signal!.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});setTimeout(resolve,80)});signal!.throwIfAborted();mutation=true;return{status:'applied'}})
 await h.catalog();const pending=h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]});await ready
 if(change==='mode')h.bind('conversation');if(change==='session')h.service.bind({sessionId:'s',mode:'research',active:false});if(change==='owner')h.changeOwner();if(change==='dispose')h.service.dispose()
 expect((await pending).status).toBe('cancelled');expect(mutation).toBe(false)
})
it('preserves a real pending sync result rather than reporting successful persistence',async()=>{
 const h=harness();h.o.canvas=vi.fn(async()=>({status:'pending',message:'本地已应用，同步尚未确认。'}));await h.catalog()
 expect(await h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]})).toMatchObject({status:'pending',message:'本地已应用，同步尚未确认。',data:{status:'pending'}})
})
it('stops a navigation wait on explicit caller cancellation and does not claim a late acknowledgement completed the request',async()=>{
 const h=harness(),controller=new AbortController();let requested:any
 h.o.send=(value:any)=>{requested=value}
 await h.catalog();const result=h.service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId:'nav-cancel',capability:'ui.mode.set',arguments:{mode:'notes'}}},controller.signal)
 await vi.waitFor(()=>expect(requested?.mode).toBe('notes'));controller.abort()
 expect(await result).toMatchObject({status:'cancelled',message:expect.stringContaining('请求已发出')})
 h.bind('notes');expect((await h.catalog() as any).mode).toBe('notes')
})
it('reports current shared-canvas write permission and rejects a recreated window identity',async()=>{
 const h=harness();let writable=false,windowId='first';h.o.canWrite=()=>writable;h.o.windowIdentity=()=>windowId;h.bind()
 let catalog:any=await h.catalog();expect(catalog.capabilities.find((d:any)=>d.id==='canvas.inspect').available).toBe(true);expect(catalog.capabilities.find((d:any)=>d.id==='canvas.apply').available).toBe(false)
 expect((await h.action('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]})).status).toBe('unavailable')
 writable=true;catalog=await h.catalog();expect(catalog.capabilities.find((d:any)=>d.id==='canvas.apply').available).toBe(true)
 windowId='replacement';await expect(h.action('ui.zoom.in')).rejects.toThrow('绑定');expect(h.calls).toHaveLength(0)
})
const simulatedArtifact={version:1,type:'table',title:'模拟组件',columns:['模拟列'],rows:[[17]]}
function savedConversationReceipt(requestId:string,identity:any){return{status:'succeeded' as const,effect:{kind:'conversation-component' as const,state:'saved' as const,componentId:'component'},data:{renderManifest:{version:1 as const,kind:'conversation-component' as const,status:'ready' as const,componentId:'component',sessionId:identity.sessionId,turnId:identity.turnId,requestId}},message:'已保存模拟组件。'}}
it('injects real conversation identity, keeps create independent of navigation, and projects only a valid visible lease',async()=>{
 const h=harness();let windowId='window-a';h.o.windowIdentity=()=>windowId
 const create=vi.fn(async(_args:any,identity:any,_signal:AbortSignal,requestId:string)=>savedConversationReceipt(requestId,identity));h.o.conversationComponents={create};h.bind('conversation')
 const authority={sourceInstruction:'创建一个模拟组件',authorityId:'human-auth',authoritySeq:7}
 const catalog:any=await h.service.request({sessionId:'s',turnId:'7',method:'catalog',...authority})
 expect(catalog.capabilities.find((item:any)=>item.id==='conversation.components.create').available).toBe(true)
 const visible=h.service.currentVisibleContext();expect(visible).toMatchObject({ownerAccountId:'alice',sessionId:'s',mode:'conversation',generation:expect.any(String)})
 expect(Object.keys(visible!)).toEqual(['ownerAccountId','sessionId','mode','generation'])
 const call={requestId:'create',capability:'conversation.components.create',arguments:{artifact:simulatedArtifact}}
 const result:any=await h.service.request({sessionId:'s',turnId:'7',method:'execute',call,...authority})
 expect(result).toMatchObject({requestId:'create',capability:'conversation.components.create',status:'succeeded',effect:{kind:'conversation-component',state:'saved'},data:{renderManifest:{turnId:'7'}}})
 const [args,identity,signal,requestId]=create.mock.calls[0]!
 expect(args).toEqual({artifact:simulatedArtifact});expect(requestId).toBe('create');expect(signal).toBeInstanceOf(AbortSignal)
 expect(identity).toMatchObject({ownerAccountId:'alice',sessionId:'s',turnId:'7',mode:'conversation',authorityId:'human-auth',authoritySeq:7,windowGeneration:visible?.generation})
 expect(identity.current()).toBe(true);expect(h.calls).toEqual([])
 const spoofed=await h.service.request({sessionId:'s',turnId:'7',method:'execute',call:{...call,requestId:'spoof',arguments:{artifact:simulatedArtifact,identity:{ownerAccountId:'other'}}},...authority})
 expect(spoofed).toMatchObject({status:'failed'});expect(create).toHaveBeenCalledTimes(1)
 windowId='window-b';expect(h.service.currentVisibleContext()).toBeUndefined();expect(identity.current()).toBe(false)
})
it('uses canonical conversation arguments for its host replay cache',async()=>{
 const h=harness(),create=vi.fn(async(_args:any,identity:any,_signal:AbortSignal,id:string)=>savedConversationReceipt(id,identity));h.o.conversationComponents={create};h.bind('conversation');await h.catalog()
 const first=await h.action('conversation.components.create',{artifact:simulatedArtifact,title:'模拟组件'},'stable')
 expect(first).toMatchObject({status:'succeeded'})
 expect(await h.action('conversation.components.create',{title:'模拟组件',artifact:{rows:[[17]],columns:['模拟列'],title:'模拟组件',type:'table',version:1}},'stable')).toEqual(first);expect(create).toHaveBeenCalledTimes(1)
})
it.each(['mode','owner','window','authority'])('revokes an in-flight conversation creation when %s changes',async change=>{
 const h=harness();let windowId='first';h.o.windowIdentity=()=>windowId;h.bind('conversation')
 let entered!:()=>void;const ready=new Promise<void>(resolve=>entered=resolve);let identity:any
 h.o.conversationComponents={create:async(_args:any,value:any,signal:AbortSignal,id:string)=>{identity=value;entered();await new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(Error('lease cancelled')),{once:true}));return savedConversationReceipt(id,value)}}
 const authority={sourceInstruction:'创建模拟组件',authorityId:'a',authoritySeq:1}
 await h.service.request({sessionId:'s',turnId:'1',method:'catalog',...authority})
 const pending=h.service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId:'pending',capability:'conversation.components.create',arguments:{artifact:simulatedArtifact}},...authority});await ready
 if(change==='mode')h.bind('research');if(change==='owner')h.changeOwner();if(change==='window')windowId='replacement'
 if(change==='authority')await h.service.request({sessionId:'s',turnId:'1',method:'catalog',sourceInstruction:'停止旧请求',authorityId:'b',authoritySeq:2})
 expect(identity.current()).toBe(false);expect(await pending).toMatchObject({status:'cancelled'})
})
it('preserves an already saved component receipt when cancellation follows the committed write',async()=>{
 const h=harness(),controller=new AbortController();h.o.conversationComponents={create:async(_args:any,identity:any,_signal:AbortSignal,id:string)=>{controller.abort();return savedConversationReceipt(id,identity)}};h.bind('conversation');await h.catalog()
 const result=await h.service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId:'saved',capability:'conversation.components.create',arguments:{artifact:simulatedArtifact}}},controller.signal)
 expect(result).toMatchObject({status:'succeeded',effect:{kind:'conversation-component',state:'saved'}})
})
it('reads an existing committed receipt without creating, restoring an old authority, or trusting a caller lease',async()=>{
 const h=harness(),create=vi.fn(async(_args:any,identity:any,_signal:AbortSignal,id:string)=>savedConversationReceipt(id,identity))
 h.o.conversationComponents={create};h.bind('conversation')
 const authority={sourceInstruction:'创建模拟组件',authorityId:'original-human',authoritySeq:1},call={requestId:'persisted',capability:'conversation.components.create',arguments:{artifact:simulatedArtifact}}
 const read=()=>h.service.request({sessionId:'s',turnId:'1',method:'receipt',call,...authority})
 expect(await read()).toMatchObject({status:'cancelled'});expect(create).not.toHaveBeenCalled()
 await h.service.request({sessionId:'s',turnId:'1',method:'catalog',...authority});await h.service.request({sessionId:'s',turnId:'1',method:'execute',call,...authority})
 const newer={sourceInstruction:'只读取不要创建',authorityId:'newer-human',authoritySeq:2}
 await h.service.request({sessionId:'s',turnId:'1',method:'catalog',...newer})
 expect(await read()).toMatchObject({status:'succeeded',effect:{kind:'conversation-component',state:'saved'}});expect(create).toHaveBeenCalledTimes(1)
 expect(await h.service.request({sessionId:'s',turnId:'1',method:'execute',call:{requestId:'new-zoom',capability:'ui.zoom.in',arguments:{}},...newer})).toMatchObject({status:'succeeded'})
 await expect(h.service.request({sessionId:'s',turnId:'1',method:'receipt',call:{...call,arguments:{artifact:{...simulatedArtifact,title:'不同内容'}}},...authority})).rejects.toThrow('不一致')
 await expect(h.service.request({sessionId:'s',turnId:'1',method:'receipt',call,...newer})).rejects.toThrow('不一致')
 h.bind('notes');expect(await read()).toMatchObject({status:'succeeded'});h.changeOwner();expect(await read()).toMatchObject({status:'cancelled'});expect(create).toHaveBeenCalledTimes(1)
})

it('directly executes a mode-bound action once, refuses a changed surface and keeps legacy catalog requirements',async()=>{
 const h=harness()
 const input={sessionId:'s',turnId:'direct',method:'execute',expectedMode:'research',authorityId:'user1',authoritySeq:2,sourceInstruction:'读取当前画布。',call:{requestId:'first-read',capability:'canvas.inspect',arguments:{}}}
 expect((await Promise.all([h.service.request(input),h.service.request(input)])).map((receipt:any)=>receipt.status)).toEqual(['succeeded','succeeded'])
 expect(h.o.canvas).toHaveBeenCalledTimes(1)
 h.bind('conversation')
 await expect(h.service.request(input)).rejects.toThrow('视图已切换')
 h.bind('research')
 await expect(h.service.request(input)).rejects.toThrow('重新读取')
 await expect(h.action('canvas.inspect')).rejects.toThrow('先重新读取')
 await expect(h.service.request({...input,authorityId:undefined,authoritySeq:undefined,sourceInstruction:undefined})).rejects.toThrow('模式无效')
})

it('reads only the active admitted workspace metadata and leaves its execute lease untouched',async()=>{
 const h=harness()
 h.o.spreadsheet={referenceSettings:vi.fn(()=>({referenceScope:'ranges',referenceCount:2})),acquire:vi.fn()}
 h.o.presentation={referenceSettings:vi.fn(()=>({mode:'presentation',referenceScope:'slide'})),handlers:vi.fn()}
 const source={sessionId:'s',turnId:'1',method:'workspace-reference',authorityId:'human',authoritySeq:1,sourceInstruction:'总结一下'}
 h.bind('spreadsheet')
 expect(await h.service.request({...source,expectedMode:'spreadsheet'})).toMatchObject({referenceScope:'ranges',referenceCount:2})
 await expect(h.service.request({...source,includeContent:true})).rejects.toThrow('读取范围')
 await expect(h.service.request({...source,method:'catalog',expectedMode:'spreadsheet',includeContent:true})).rejects.toThrow('读取范围')
 expect(await h.service.request({...source,expectedMode:'presentation'})).toEqual({})
 expect(h.o.presentation.referenceSettings).not.toHaveBeenCalled()
 expect(h.o.spreadsheet.acquire).not.toHaveBeenCalled()
 h.bind('presentation')
 expect(await h.service.request({...source,expectedMode:'presentation'})).toMatchObject({referenceScope:'slide'})
 expect(await h.service.request({...source,expectedMode:'spreadsheet'})).toEqual({})
 expect(h.o.spreadsheet.referenceSettings).toHaveBeenCalledTimes(1)
 expect(h.o.presentation.handlers).not.toHaveBeenCalled()
 await expect(h.action('ui.zoom.in')).rejects.toThrow('目录')
})

it('routes a resident conversation to the visible spreadsheet without granting the old session access',async()=>{
 const h=harness(),chat='session-00000000-0000-4000-8000-000000000001'
 h.o.canRead=(id:string)=>id==='s'||id===chat
 h.o.spreadsheet={referenceSettings:vi.fn(()=>({referenceScope:'workbook'}))}
 h.service.bind({sessionId:'s',conversationId:chat,mode:'spreadsheet',active:true})
 const query={turnId:'right-turn',method:'workspace-reference',expectedMode:'spreadsheet',authorityId:'right-user',authoritySeq:1,sourceInstruction:'查当前表格'}
 await expect(h.service.request({...query,sessionId:chat})).resolves.toEqual({referenceScope:'workbook'})
 expect(h.o.spreadsheet.referenceSettings).toHaveBeenCalledExactlyOnceWith({owner:'alice',sessionId:'s'},'查当前表格',undefined,false)
 await expect(h.service.request({...query,sessionId:'s'})).resolves.toEqual({})
 h.service.bind({sessionId:'s',mode:'research',active:true})
 await expect(h.service.request({...query,sessionId:chat})).resolves.toEqual({})
 h.service.dispose()
})

it('keeps one right chat while handing off real read and write requests to each visible document',async()=>{
 const h=harness(),chat='session-00000000-0000-4000-8000-000000000002'
 h.o.canRead=(id:string)=>id==='s'||id===chat
 const result=vi.fn(async()=>({status:'succeeded',data:{saved:true}}))
 const notes=vi.fn(async (input:any)=>({
  context:{owner:'alice',sessionId:input.sessionId,documentId:'note-doc',mode:'notes',editable:true,selectedBlockIds:[]},
  current:input.current,dispose:vi.fn(),handlers:{readNoteBlocks:result,applyNoteBlocks:result}
 }))
 const presentation=vi.fn(()=>({inspectPresentation:result,applyPresentation:result}))
 const spreadsheet=vi.fn(async()=>({handlers:{inspectSpreadsheet:result,applySpreadsheet:result}}))
 h.o.notes=()=>({identity:()=> 'note-doc',acquire:notes})
 h.o.presentation={handlers:presentation}
 h.o.spreadsheet={identity:()=> 'sheet-doc',acquire:spreadsheet}
 const options={sessionId:chat,turnId:'same-turn'}
 const catalog=()=>h.service.request({...options,method:'catalog'})
 const execute=(capability:string,args={})=>h.service.request({...options,method:'execute',call:{requestId:capability,capability,arguments:args}})
 const bind=(mode:string)=>h.service.bind({sessionId:'s',conversationId:chat,mode,active:true})
 try {
  bind('research')
  expect((await catalog()).mode).toBe('research')
  expect((await execute('canvas.inspect')).status).toBe('succeeded')
  expect(h.o.canvas.mock.calls[0][0]).toBe('s')
  bind('conversation')
  await expect(execute('canvas.apply',{revision:'r1',operations:[{op:'arrange'}]})).rejects.toThrow('目录')
  const welcome=await catalog()
  expect(welcome.capabilities.some((tool:any)=>tool.available&&/^(canvas|notes|presentation|spreadsheet)\./.test(tool.id))).toBe(false)
  for(const [mode,read,write,readArgs,writeArgs] of [
   ['notes','notes.blocks.read','notes.blocks.apply',{scope:'note'},{revision:'n1',operations:[{op:'update',blockId:'b1',block:{content:'Synthetic'}}]}],
   ['presentation','presentation.inspect','presentation.apply',{}, {revision:1,operations:[{op:'addSlide',title:'Test',text:'Synthetic'}]}],
   ['spreadsheet','spreadsheet.inspect','spreadsheet.apply',{}, {revision:1,operations:[{op:'write',sheetId:'sheet-1',range:'A1',cells:[[1]]}]}],
  ] as const){
   bind(mode)
   const current=await catalog()
   expect(current.mode).toBe(mode)
   expect(current.capabilities.filter((tool:any)=>tool.available&&/^(canvas|notes|presentation|spreadsheet)\./.test(tool.id)).every((tool:any)=>tool.id.startsWith(mode+'.'))).toBe(true)
   expect((await execute(read,readArgs)).status).toBe('succeeded')
   expect(await execute(write,writeArgs)).toMatchObject({status:'succeeded',data:{saved:true}})
  }
  expect(notes.mock.calls[0]?.[0].sessionId).toBe('s')
  expect(presentation).toHaveBeenCalledWith({owner:'alice',sessionId:'s'},expect.any(Function),expect.any(String),undefined)
  expect(spreadsheet).toHaveBeenCalledWith(expect.objectContaining({key:{owner:'alice',sessionId:'s'}}))
 } finally { h.service.dispose() }
})

it('advances only an acknowledged same-conversation handoff, with a fresh destination catalog and idempotent action receipts',async()=>{
 const documentId='document',conversationId='session-6a9977ae-4526-4ac5-9759-3b7beabbef18'
 const bind=(mode:string,actor=conversationId)=>service.bind({sessionId:documentId,conversationId:actor,mode,active:true})
 const sent:any[]=[]
 const service=new ClientCapabilityService({owner:()=> 'alice',canRead:()=>true,scheduled:()=>false,
  canvasAvailable:()=>false,canvas:async()=>({}),window:async()=>({}),send:value=>sent.push(value)})
 try{
  bind('knowledge')
  const scope={sessionId:conversationId,turnId:'cross-workspace',expectedMode:'knowledge',
   authorityId:'human-1',authoritySeq:4,sourceInstruction:'把检索到的材料做成演示。'}
  const catalog=()=>service.request({...scope,method:'catalog'})
  const navigate=()=>service.request({...scope,method:'execute',call:{capability:'ui.mode.set',requestId:'switch',arguments:{mode:'presentation'}}})
  const inspect=()=>service.request({...scope,method:'execute',call:{capability:'presentation.inspect',requestId:'inspect',arguments:{}}})
  expect((await catalog()).mode).toBe('knowledge')
  const nav=navigate()
  await vi.waitFor(()=>expect(sent).toHaveLength(1))
  const {navigationId}=sent[0]
  expect(sent[0]).toMatchObject({sessionId:documentId,conversationId,mode:'presentation',from:'knowledge'})
  expect(service.prepareNavigation(navigationId)).toBe(true)
  bind('presentation')
  await expect(catalog()).rejects.toThrow('视图已切换')
  service.acknowledgeNavigation({id:navigationId,ok:true})
  expect(await nav).toMatchObject({status:'succeeded',data:{mode:'presentation',catalogRequired:true}})
  await expect(inspect()).rejects.toThrow('目录')
  expect((await catalog()).mode).toBe('presentation')
  expect((await inspect()).status).toBe('unavailable')
  expect(await navigate()).toEqual(await nav)
  await expect(service.request({...scope,method:'catalog',authorityId:'human-2',authoritySeq:5})).rejects.toThrow('视图已切换')
  bind('spreadsheet');bind('presentation')
  await expect(catalog()).rejects.toThrow('视图已切换')
 }finally{service.dispose()}
})

it('only admits cross-session search when the latest human explicitly requests past conversations', async () => {
 const h = harness()
 h.bind('conversation')
 h.o.history = vi.fn(async () => ({ items: [] }))
 const call = { requestId: 'history', capability: 'history.search', arguments: { query: '研发进展' } }
 const request = (sourceInstruction: string, authoritySeq: number) => ({
   sessionId: 's', turnId: 'history-turn', authorityId: 'human-' + authoritySeq,
   authoritySeq, sourceInstruction, expectedMode: 'conversation'
 })
 expect((await h.service.request({ ...request('整理当前讨论', 1), method: 'execute', call })).status).toBe('unavailable')
 expect(h.o.history).not.toHaveBeenCalled()
 expect((await h.service.request({ ...request('帮我查下之前的对话里提到的研发进展', 2), method: 'execute', call: { ...call, requestId: 'authorized' } })).status).toBe('succeeded')
 expect(h.o.history).toHaveBeenCalledTimes(1)
 expect((await h.service.request({ ...request('不用搜索历史对话，只用当前资料', 3), method: 'execute', call: { ...call, requestId: 'withdrawn' } })).status).toBe('unavailable')
 expect(h.o.history).toHaveBeenCalledTimes(1)
})

import { managementCapabilities, type TaskRequest } from '../src/main/state/management-capabilities'
import { TaskStore } from '../src/main/scheduled/task-store'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function managementTurn(h: ReturnType<typeof harness>, mode:string, sourceInstruction:string, turnId='1') {
  const scope = {sessionId:'s', turnId, authorityId:'msg'+turnId,authoritySeq:1,expectedMode:mode,sourceInstruction}
  return (capability:string,args:Record<string,unknown>={},requestId=capability) =>
    h.service.request({...scope,method:'execute',call:{requestId,capability,arguments:args}}) as Promise<any>
}

it('edits an isolated task through a bound right panel and rejects stale or cross-app actions', async () => {
  const root = await mkdtemp(join(tmpdir(),'odyssey-task-chat-'))
  try {
    const store = new TaskStore(join(root,'tasks.json'))
    const tasks:TaskRequest = async (method,args) => {
      if (method==='workspaces') return [{workspaceId:'w',title:'工作区',path:'/sensitive'}]
      if (method==='list') return store.list()
      if (method==='save') return store.save(args?.input,args?.id)
      if(method==='run')throw Error('unexpected run')
      return store.action(args!.id!,method)
    }
    const h=harness(), changed=vi.fn()
    h.o.management=(instruction:string,current:()=>boolean)=>managementCapabilities({tasks,integrations:vi.fn(),changed},instruction,current)
    h.bind('scheduled')
    const run=managementTurn(h,'scheduled','新建早报任务，每天九点整理资料')
    const read=await run('scheduled.list')
    expect(read.data.workspaces).toEqual([{workspaceId:'w',title:'工作区'}])
    const input={title:'早报',prompt:'整理资料',workspaceId:'w',frequency:'daily',time:'09:00'}
    const saved=await run('scheduled.save',input)
    expect(saved).toMatchObject({status:'succeeded',data:{state:'enabled',title:'早报'}})
    expect(await run('scheduled.save',input)).toEqual(saved)
    expect(store.list()).toHaveLength(1)
    const {id,revision}=saved.data
    const edit=managementTurn(h,'scheduled','把早报的时间改为十点','2')
    const updated=await edit('scheduled.save',{id,revision,time:'10:00'})
    expect(updated).toMatchObject({status:'succeeded',data:{schedule:{time:'10:00'}}})
    const pause=managementTurn(h,'scheduled','暂停早报','3')
    expect((await pause('scheduled.set_enabled',{id,revision,enabled:false})).status).toBe('failed')
    expect((await pause('scheduled.set_enabled',{id,revision:updated.data.revision,enabled:false},'fresh')).status).toBe('succeeded')
    expect(store.list()[0]).toMatchObject({state:'paused',prompt:'整理资料',schedule:{time:'10:00'}})
    expect(changed).toHaveBeenCalledTimes(3)
    h.bind('integrations')
    await expect(run('scheduled.list')).rejects.toThrow()
  } finally { await rm(root,{recursive:true,force:true}) }
})

it('returns only display fields for plugins and verifies switches against a new snapshot', async () => {
  const h=harness(),changed=vi.fn()
  const item={kind:'plugin',name:'示例工具',id:'sample',enabled:true,toggleable:true,revision:1,token:'private'}
  const integrations=vi.fn(async (cmd:any):Promise<any>=>{
    if(cmd.type==='snapshot') return {type:'snapshot',snapshot:{rows:[item]}}
    expect(cmd).toMatchObject({type:'set-enabled',kind:'plugin',id:'sample',meta:{expectedRevision:1}})
    item.enabled=cmd.enabled
    item.revision++
    return {type:'operation',operation:{status:'succeeded'}}
  })
  h.o.management=(instruction:string,current:()=>boolean)=>managementCapabilities({tasks:vi.fn(),integrations,changed},instruction,current)
  h.bind('integrations')
  const read=managementTurn(h,'integrations','哪些插件已停用？')
  const args={id:'sample',kind:'plugin',enabled:false,revision:1}
  const rows=await read('integrations.list')
  expect(rows.data[0].name).toBe(item.name)
  expect(JSON.stringify(rows)).not.toContain('private')
  expect((await read('integrations.set_enabled',args)).status).toBe('failed')
  expect(item.enabled).toBe(true)
  const toggle=managementTurn(h,'integrations','停用示例工具','2')
  expect((await toggle('integrations.set_enabled',{...args,revision:0},'old')).status).toBe('failed')
  expect(await toggle('integrations.set_enabled',args)).toMatchObject({status:'succeeded',data:{enabled:false,revision:2}})
  expect(changed).toHaveBeenCalledOnce()
})

it('manages task history, workspace form, explicit grants, run and delete through the scoped right chat',async()=>{
 const root=await mkdtemp(join(tmpdir(),'odyssey-management-test-'))
 try{
  const store=new TaskStore(join(root,'tasks.json'))
  const ran=vi.fn(),review=vi.fn(async()=>true)
  const tasks:TaskRequest=async(method,args,current)=>{
    if(method==='workspaces')return [{workspaceId:'w',title:'示例',path:'/private'}]
    if(method==='list')return store.list()
    if(method==='save')return store.save(args?.input,args?.id)
    if(method==='run'){ran(args?.id);return}
    if(!current?.())throw Error('过期')
    return store.action(args!.id!,method)
  }
  const tools=[{name:'读取日历',id:'today',allowed:true,effect:'read',schemaDigest:'b'.repeat(64)}]
  const integrations=vi.fn(async():Promise<any>=>({type:'snapshot',snapshot:{rows:[],taskCapabilities:[{name:'日历',entityId:'calendar',kind:'connection',available:true,revision:3,tools}]}}))
  const workspace=vi.fn(async(command:any)=>({revision:'view-1',selectedId:store.list()[0]?.id,query:command.query??'',state:'all',taskType:'all',dirty:false}))
  const h=harness()
  h.o.management=(instruction:string,current:()=>boolean)=>managementCapabilities({tasks,integrations,changed:vi.fn(),review,workspace},instruction,current)
  h.bind('scheduled')
  const create=managementTurn(h,'scheduled','创建工作日早报任务，在示例工作区读日历')
  const submitted={title:'早报',prompt:'整理日历',workspaceId:'w',frequency:'weekdays',time:'09:00',bindings:[{kind:'connection',entityId:'calendar',revision:3,toolIds:['today']}]}
  expect((await create('scheduled.list',{includeCapabilities:true})).data?.capabilities[0].tools[0].name).toBe('读取日历')
  expect((await create('scheduled.save',{...submitted,bindings:[{...submitted.bindings[0],toolIds:['bad']}]},'invalid')).status).toBe('failed')
  const saved=await create('scheduled.save',submitted)
  expect(saved.status).toBe('succeeded')
  expect(store.list()[0]?.integrationBindings?.[0]).toMatchObject({bindingRevision:3,allowWrite:false,schemaDigests:{today:'b'.repeat(64)}})
  const {id,revision}=saved.data
  expect((await create('scheduled.list',{id},'detail')).data.tasks[0].runs).toEqual([])
  const action=managementTurn(h,'scheduled','选中早报任务并立即执行一次','2')
  expect((await action('scheduled.workspace',{action:'select',id})).data?.selectedId).toBe(id)
  expect((await action('scheduled.action',{id,revision,action:'run'})).status).toBe('succeeded')
  expect(ran).toHaveBeenCalledExactlyOnceWith(id)
  const read=managementTurn(h,'scheduled','查看这个任务，不要删除','3')
  expect((await read('scheduled.action',{id,revision,action:'delete'})).status).toBe('failed')
  const remove=managementTurn(h,'scheduled','删除当前选中的任务','4')
  review.mockResolvedValueOnce(false)
  expect((await remove('scheduled.action',{id,revision,action:'delete'})).status).toBe('cancelled')
  expect(store.list()).toHaveLength(1)
  expect((await remove('scheduled.action',{id,revision,action:'delete'},'confirmed')).status).toBe('succeeded')
  expect(store.list()).toHaveLength(0)
 }finally{await rm(root,{recursive:true,force:true})}
})

it('binds plugin authoring to the actual right panel request, blocks accidental edits and returns a verified row',async()=>{
  const h=harness(),changed=vi.fn(),review=vi.fn(async()=>true)
  const rows:any[]=[]
  const integrations=vi.fn(async(command:any)=>{
    if(command.type==='snapshot')return {type:'snapshot',snapshot:{rows,revision:rows.length}}
    expect(command.type).toBe('save-skill')
    expect(command.content).toContain('整理记录')
    rows.push({id:'mine',name:'周报',enabled:true,revision:1,kind:'skill',tab:'skills'})
    return {type:'operation',operation:{status:'succeeded',entityId:'mine',id:'installed'}}
  })
  h.o.management=(instruction:string,current:()=>boolean)=>managementCapabilities({tasks:vi.fn(),integrations:integrations as any,changed,review},instruction,current)
  h.bind('integrations')
  const args={name:'周报',body:'整理记录',description:'写周报'}
  const read=managementTurn(h,'integrations','请列出技能，不要创建')
  expect((await read('integrations.save_skill',args)).status).toBe('failed')
  expect(review).not.toHaveBeenCalled()
  const write=managementTurn(h,'integrations','请创建一个周报技能','2')
  expect(await write('integrations.save_skill',args)).toMatchObject({status:'succeeded',data:{id:'mine',name:'周报'}})
  expect(changed).toHaveBeenCalledWith('integrations',{id:'mine'})
  expect(rows).toHaveLength(1)
  h.bind('scheduled')
  await expect(write('integrations.list')).rejects.toThrow()
})

it('distinguishes filling a task draft from saving it on a later turn and never runs a status question', async()=>{
 const scheduled={id:'d',title:'周四早报',prompt:'查天气',workspaceId:'w',notification:'always',state:'enabled',schedule:{frequency:'daily',time:'09:00',timezone:'Asia/Shanghai'},runs:[]}
 const form={selectedId:'d',revision:'form1',dirty:true,draft:{...scheduled,prompt:'查天气和交通',bindings:[]}}
 const tasks=vi.fn(async(method:string,args?:any)=>{
   if(method==='list')return [scheduled]
   if(method==='workspaces')return [{workspaceId:'w',title:'示例'}]
   if(method==='save'){Object.assign(scheduled,args.input);return scheduled}
   throw Error('unexpected '+method)
 })
 const h=harness(),workspace=vi.fn(async()=>form),review=vi.fn(async()=>true)
 h.o.management=(instruction:string,current:()=>boolean)=>managementCapabilities({tasks:tasks as any,integrations:vi.fn(),changed:vi.fn(),review,workspace:workspace as any},instruction,current)
 h.bind('scheduled')
 const fill=managementTurn(h,'scheduled','把任务内容填到草稿，先不要保存')
 const {id,revision}=(await fill('scheduled.list')).data.tasks[0]
 expect((await fill('scheduled.workspace',{action:'fill',revision:'form1',prompt:'查天气和交通'})).status).toBe('succeeded')
 expect((await fill('scheduled.save',{id,revision,draftRevision:'form1'})).status).toBe('failed')
 const save=managementTurn(h,'scheduled','保存草稿','2')
 expect((await save('scheduled.save',{id,revision,draftRevision:'form1'})).status).toBe('succeeded')
 expect(scheduled.prompt).toBe('查天气和交通')
 const status=managementTurn(h,'scheduled','周四早报现在正常吗？','3')
 const latest=(await status('scheduled.list')).data.tasks[0]
 expect((await status('scheduled.action',{id,revision:latest.revision,action:'run'})).status).toBe('failed')
 expect(review).not.toHaveBeenCalled()
})
