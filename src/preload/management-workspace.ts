import type {ManagementWorkspaceCommand,TaskWorkspaceCommand,TaskWorkspaceState} from '../shared/management-workspace'

type Handler=(event:unknown,id:string)=>void
type Renderer={
  invoke(channel:string,...args:unknown[]):Promise<any>
  on(channel:string,handler:Handler):unknown
  removeListener(channel:string,handler:Handler):unknown
}
type Surfaces={
  active():string|undefined
  scheduled(command:TaskWorkspaceCommand):TaskWorkspaceState
}
export function bindManagementWorkspace(ipc:Renderer,views:Surfaces){
  let live=true
  const handler=async (_:unknown,id:string)=>{
    try{
      const request:ManagementWorkspaceCommand|undefined=await ipc.invoke('management:take',id)
      if(!request)return
      const {app,...command}=request
      if(!live||views.active()!==app)throw Error('工作区已切换，请回到原应用。')
      const data=views.scheduled(command)
      await ipc.invoke('management:reply',id,{data})
    }catch(error){
      await ipc.invoke('management:reply',id,{error:error instanceof Error?error.message:'无法打开工作区。'}).catch(()=>{})
    }
  }
  ipc.on('management:workspace',handler)
  return ()=>{live=false;ipc.removeListener('management:workspace',handler)}
}
