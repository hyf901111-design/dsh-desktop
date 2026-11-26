import type {IpcRenderer, IpcRendererEvent} from 'electron'

export type FactoryGoalScope = {owner:string;projectId:string;sessionId:string}

export function bindFactoryGoalRequests(ipc:Pick<IpcRenderer,'on'|'off'>, prepare:(scope:FactoryGoalScope)=>Promise<{id:string}|undefined>) {
  const receive=async (event:IpcRendererEvent, scope:FactoryGoalScope) => {
    const port=event.ports[0]
    if(!port)return
    let id:string|undefined
    try {id=(await prepare(scope))?.id}
    catch { /* A closed or superseded view has no control channel. */ }
    try {port.postMessage(id??null)} finally {port.close()}
  }
  ipc.on('app-factory:prepare-goal',receive)
  return ()=>ipc.off('app-factory:prepare-goal',receive)
}
