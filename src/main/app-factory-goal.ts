import {MessageChannelMain, type BrowserWindow} from 'electron'

// The transferred port belongs to one request and the current trusted main frame.
// Its reply identifies an already-open renderer control channel, never a project chosen by the model.
export async function prepareFactoryGoalView(sessionId:string, signal:AbortSignal, getWindow:()=>BrowserWindow|undefined,
  getScope:()=>{owner:string;projectId:string}|undefined) {
  const scope=getScope()
  if(!scope)return {projectId:null}
  const window=getWindow()
  if(!window || window.isDestroyed() || signal.aborted)return {projectId:scope.projectId}
  const {port1,port2}=new MessageChannelMain()
  const lifetime=AbortSignal.any([signal,AbortSignal.timeout(8000)])
  let stop:(()=>void)|undefined
  try {
    const turnId=await new Promise<unknown>(resolve=>{
      stop=()=>resolve(undefined)
      lifetime.addEventListener('abort',stop,{once:true})
      port1.once('close',stop)
      port1.once('message',event=>resolve(event.data))
      port1.start()
      window.webContents.postMessage('app-factory:prepare-goal',{...scope,sessionId},[port2])
    })
    const current=getScope()
    if(lifetime.aborted || window!==getWindow() || window.isDestroyed() || scope.owner!==current?.owner ||
        scope.projectId!==current.projectId || typeof turnId!=='string' || !/^[a-f0-9-]{36}$/.test(turnId)) return {projectId:scope.projectId}
    return {projectId:scope.projectId,turnId}
  } finally {
    if(stop)lifetime.removeEventListener('abort',stop)
    port1.close()
  }
}
