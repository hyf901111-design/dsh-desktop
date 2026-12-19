import {expect,it,vi} from 'vitest'
import {installManagementWorkspace} from '../src/main/state/management-workspace'
import {bindManagementWorkspace} from '../src/preload/management-workspace'

function harness() {
  const handlers=new Map<string,Function>()
  const webContents={mainFrame:{processId:1,routingId:2},send:vi.fn()}
  const window={isDestroyed:()=>false,webContents}
  const event={sender:webContents,senderFrame:webContents.mainFrame}
  const main=installManagementWorkspace({handle:(name:string,handler:Function)=>handlers.set(name,handler)} as any,()=>window)
  const invoke=(name:string,...args:any[])=>handlers.get(name)!(event,...args)
  return {webContents,handlers,event,main,invoke}
}

it('delivers one scoped panel command to the trusted active view and rejects stale replies',async()=>{
  const {main,webContents,handlers,event,invoke}=harness()
  let current=true
  const result=main({action:'inspect',app:'scheduled'},()=>current)
  const id=webContents.send.mock.calls[0]![1]
  const take='management:take'
  expect(()=>handlers.get(take)!({...event,senderFrame:null},id)).toThrow(/window/)
  expect(invoke(take,id)).toEqual({action:'inspect',app:'scheduled'})
  expect(invoke(take,id)).toBeUndefined()
  current=false
  invoke('management:reply',id,{data:{query:'private draft'}})
  await expect(result).rejects.toThrow(/切换/)
  current=true
  const controller=new AbortController()
  const stale=main({app:'scheduled',action:'select',id:'b'},()=>current,controller.signal)
  controller.abort()
  await expect(stale).rejects.toMatchObject({name:'AbortError'})
  expect(invoke(take,webContents.send.mock.calls[1]![1])).toBeUndefined()
})
it('round trips live form values only to the matching app',async()=>{
  const {main,invoke,webContents}=harness()
  const emitter=new Map<string,Function>()
  const renderer={on:(name:string,fn:Function)=>emitter.set(name,fn),removeListener:(name:string)=>emitter.delete(name),invoke:async(...args:[string,...unknown[]])=>invoke(...args)}
  webContents.send.mockImplementation((name:string,id:string)=>emitter.get(name)?.({},id))
  const scheduled=vi.fn(()=>({revision:'rev',selectedId:'a',state:'all',taskType:'all',query:'早报',dirty:false}))
  let surface='scheduled'
  const unbind=bindManagementWorkspace(renderer,{active:()=>surface,scheduled})
  expect(await main({app:'scheduled',action:'filter',query:'早报'},()=>true)).toMatchObject({query:'早报'})
  expect(scheduled).toHaveBeenCalledExactlyOnceWith({action:'filter',query:'早报'})
  surface='integrations'
  await expect(main({app:'scheduled',action:'select',id:'a'},()=>true)).rejects.toThrow(/切换/)
  expect(scheduled).toHaveBeenCalledOnce()
  unbind()
  expect(emitter.size).toBe(0)
})

it('routes integration commands only to the live integration view', async()=>{
  const {main,invoke,webContents}=harness()
  const emitter=new Map<string,Function>()
  const renderer={on:(name:string,fn:Function)=>emitter.set(name,fn),removeListener:(name:string)=>emitter.delete(name),invoke:async(...args:[string,...unknown[]])=>invoke(...args)}
  webContents.send.mockImplementation((name:string,id:string)=>emitter.get(name)?.({},id))
  const scheduled=vi.fn()
  const integrations=vi.fn(async()=>({page:'list',tab:'mcp' as const,query:'',dirty:false,revision:'1',snapshotRevision:1}))
  const unbind=bindManagementWorkspace(renderer,{active:()=>'integrations',scheduled,integrations})
  expect(await main({app:'integrations',action:'list',tab:'mcp'},()=>true)).toMatchObject({page:'list',tab:'mcp'})
  expect(integrations).toHaveBeenCalledExactlyOnceWith({action:'list',tab:'mcp'})
  expect(scheduled).not.toHaveBeenCalled()
  unbind()
})
