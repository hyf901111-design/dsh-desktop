import {randomUUID} from 'node:crypto'
import type {IpcMain} from 'electron'
import {registerTrustedMainWindowHandler,type TrustedWindow} from '../ipc-trust'
import type {ManagementWorkspaceCommand,ManagementWorkspaceState} from '../../shared/management-workspace'

type Host=TrustedWindow & {webContents:{send(channel:string,id:string):void}}
type Reply={data?:ManagementWorkspaceState; error?:string}

// The push is only a wake-up. Transfer the actual command once, just before
// use, while the original message, account and visible view still own it.
export function installManagementWorkspace(ipc:Pick<IpcMain,'handle'>,window:()=>Host|undefined){
  const pending=new Map<string,{take():ManagementWorkspaceCommand|undefined;reply(value?:Reply):void}>()
  registerTrustedMainWindowHandler(ipc,'management:take',window,(_event,id:string)=>pending.get(id)?.take())
  registerTrustedMainWindowHandler(ipc,'management:reply',window,(_event,id:string,value:Reply)=>pending.get(id)?.reply(value))
  return (command:ManagementWorkspaceCommand,current:()=>boolean,signal?:AbortSignal)=>new Promise<ManagementWorkspaceState>((resolve,reject)=>{
    signal?.throwIfAborted()
    const host=window(),id=randomUUID()
    const active=()=>host && !host.isDestroyed() && host===window() && current()
    if(!host||!active())throw Error('工作区已切换。')
    let taken=false
    const clear=()=>{
      clearTimeout(timer)
      pending.delete(id)
      signal?.removeEventListener('abort',abort)
    }
    const abort=()=>{clear();reject(signal?.reason)}
    const timer=setTimeout(()=>{clear();reject(Error('当前工作区未响应，请重新打开后重试。'))},10000)
    signal?.addEventListener('abort',abort,{once:true})
    pending.set(id,{
      take(){
        if(taken)return
        if(!active()){clear();reject(Error('工作区已切换。'));return}
        taken=true
        return command
      },
      reply(reply){
        clear()
        if(!taken||!active())return reject(Error('工作区已切换。'))
        if(!reply?.data || reply.error)return reject(Error(reply?.error?.slice(0,240)||'无法读取当前工作区。'))
        resolve(reply.data)
      }
    })
    try{host.webContents.send('management:workspace',id)}catch(error){clear();reject(error)}
  })
}
