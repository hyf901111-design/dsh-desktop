import { it, expect } from 'vitest'
import { CanvasActionBridge } from '../src/main/state/canvas-action-bridge'
import { ClientCapabilityService } from '../src/main/state/client-capability-service'

it('dispatches a resident chat to its verified open board and cancels the lease when the user switches',async()=>{
 const owner='session-65ead676-15cd-4a02-ad17-4c74ca0f7941',chat='session-a3710477-4f74-4a22-8463-4158e49a20dd'
 const other='session-7f64f685-82b1-4e50-8494-7a588f01b970'
 const denied=new Set<string>(),packets:any[]=[]
 const canRead=(id:string)=>!denied.has(id)
 const visible=new ClientCapabilityService({owner:()=>'local',canRead,scheduled:()=>false} as any)
 const bridge=new CanvasActionBridge({canRead,send:value=>packets.push(value),residentLease:(id,doc)=>visible.researchCanvasLease(id,doc)})
 const focus=(id:string,doc:string)=>visible.bind({sessionId:doc,conversationId:id,mode:'research',active:true})
 const attach=(id:string,doc:string)=>bridge.bind({sessionId:doc,conversationId:id,selectedIds:['card']})
 const inspect=(id:string)=>bridge.execute({sessionId:id,method:'inspect',args:{}})
 try {
  expect(()=>attach(chat,owner)).toThrow()
  focus(chat,owner);expect(()=>attach(chat,other)).toThrow()
  attach(chat,owner)
  expect(bridge.residentTarget(chat)?.sessionId).toBe(owner)
  expect(bridge.isAvailable(owner)).toBe(true)
  const initial=inspect(chat),packet=packets.at(-1)
  expect(packet).toMatchObject({sessionId:owner,selectedIds:['card']})
  bridge.respond({requestId:packet.requestId,sessionId:chat,result:'wrong'})
  bridge.respond({requestId:packet.requestId,sessionId:owner,result:'original'})
  await expect(initial).resolves.toBe('original')
  denied.add(owner);await expect(inspect(chat)).rejects.toThrow();denied.clear()
  denied.add(chat);expect(()=>bridge.residentTarget(chat)).toThrow();denied.clear()
  const revoked=inspect(chat),deniedReply=packets.at(-1)
  denied.add(owner);bridge.respond({requestId:deniedReply.requestId,sessionId:owner,result:'revoked'})
  await expect(revoked).rejects.toThrow();denied.clear()
  await expect(bridge.execute({sessionId:chat,method:'apply',scheduled:true,args:{}})).rejects.toThrow()
  const stale=inspect(chat),old=packets.at(-1)
  focus(other,other)
  expect(packets.at(-1)).toEqual({requestId:old.requestId,cancel:true})
  await expect(stale).rejects.toThrow('取消')
  bridge.respond({requestId:old.requestId,sessionId:owner,result:'too late'})
  await expect(inspect(chat)).rejects.toThrow()
  expect(()=>bridge.residentTarget(chat)).toThrow()
  focus(chat,other);expect(()=>attach(chat,other)).toThrow()
  focus(chat,owner);attach(chat,owner)
  const beforeLogout=inspect(chat);bridge.resetResident()
  await expect(beforeLogout).rejects.toThrow('取消')
  expect(bridge.isAvailable(chat)).toBe(false)
  expect(bridge.isAvailable(owner)).toBe(true)
 } finally {bridge.dispose();visible.dispose()}
})
it('requires a bound session and correlates only its renderer response',async()=>{
 let sent:any
 const bridge=new CanvasActionBridge({send:value=>{sent=value},canRead:()=>true})
 await expect(bridge.execute({sessionId:'s',method:'inspect',args:{}})).rejects.toThrow()
 bridge.bind({sessionId:'s',selectedIds:['one']})
 const pending=bridge.execute({sessionId:'s',method:'inspect',args:{}})
 expect(sent.selectedIds).toEqual(['one'])
 bridge.respond({requestId:sent.requestId,sessionId:'other',result:{bad:true}})
 bridge.respond({requestId:sent.requestId,sessionId:'s',result:{ok:true}})
 expect(await pending).toEqual({ok:true});bridge.dispose()
})
it('cancels pending renderer work when its runtime request disconnects',async()=>{
 const sent:any[]=[]
 const bridge=new CanvasActionBridge({send:value=>sent.push(value),canRead:()=>true})
 bridge.bind({sessionId:'s',selectedIds:[]})
 const controller=new AbortController(),pending=bridge.execute({sessionId:'s',method:'apply',args:{}},controller.signal)
 controller.abort()
 await expect(pending).rejects.toThrow(/取消/)
 expect(sent[1]).toEqual({requestId:sent[0].requestId,cancel:true});bridge.dispose()
})
it('carries refresh origin without marking ordinary scheduled canvas edits as data refresh',async()=>{
 let sent:any
 const bridge=new CanvasActionBridge({send:value=>{sent=value},canRead:()=>true});bridge.bind({sessionId:'s',selectedIds:[]})
 for(const source of ['component-data-refresh',undefined]){
  const pending=bridge.execute({sessionId:'s',method:'apply',args:{},scheduled:true,source})
  expect(sent.source).toBe(source)
  bridge.respond({requestId:sent.requestId,sessionId:'s',result:{ok:true}});await pending
 }
 bridge.dispose()
})

it('binds Siren to the visible research header without borrowing or replacing saved conversation references',async()=>{
 const lease=new AbortController()
 const sent:any[]=[]
 const bridge=new CanvasActionBridge({send:v=>sent.push(v),canRead:id=>id!=='hidden',
   residentLease:(chat,doc)=>chat==='chat'&&doc==='shown'?lease.signal:undefined})
 try{
  const inspect=()=>bridge.executeVisible('chat','shown','inspect',{})
  await expect(bridge.executeVisible('chat','hidden','inspect',{})).rejects.toThrow()
  await expect(bridge.executeVisible('chat','shown','use',{})).rejects.toThrow()
  expect(sent).toHaveLength(0)
  const current=inspect()
  expect(sent[0]).toMatchObject({sessionId:'shown',liveSelection:true,selectedIds:[]})
  expect(bridge.isAvailable('shown')).toBe(false)
  bridge.respond({...sent[0],result:{selectedIds:['fresh']}})
  expect(await current).toEqual({selectedIds:['fresh']})
  bridge.bind({sessionId:'shown',selectedIds:['attachment']})
  const live=inspect()
  const conversation=bridge.execute({sessionId:'shown',method:'inspect',args:{}})
  expect(sent[1]).toMatchObject({sessionId:'shown',liveSelection:true,selectedIds:[]})
  expect(sent[2].liveSelection).toBeUndefined()
  expect(sent[2].selectedIds).toEqual(['attachment'])
  lease.abort()
  await expect(live).rejects.toThrow(/取消/)
  expect(sent[3]).toMatchObject({requestId:sent[1].requestId,cancel:true})
  bridge.respond({...sent[2],result:{selectedIds:['attachment']}})
  expect(await conversation).toEqual({selectedIds:['attachment']})
  await expect(inspect()).rejects.toThrow()
 }finally{bridge.dispose()}
})
