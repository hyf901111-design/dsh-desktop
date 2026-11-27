import { ipcRenderer } from 'electron'
import type { FactoryModelInput,FactoryModelReceipt } from '../../shared/app-factory-models'
import type { FactoryBundleAddress, FactoryBundleRequest } from '../../shared/app-factory-bundle'

export type FactoryDeployment = {
  repository: string
  commit: string
  entry: string
  title: string
  files: number
  bytes: number
}

export const openFactoryBundle = (request: FactoryBundleRequest): Promise<FactoryBundleAddress> =>
  ipcRenderer.invoke('app-factory:bundle-open', request)

export async function deployFactoryRepository(owner: string, projectId: string, repository: string,
  revision: string | undefined, signal: AbortSignal, onProgress: (line: string) => void): Promise<FactoryDeployment> {
  signal.throwIfAborted()
  const jobId = crypto.randomUUID()
  const progress = (_event: Electron.IpcRendererEvent, id: string, line: string) => {
    if (id === jobId && !signal.aborted && typeof line === 'string') onProgress(line)
  }
  const cancel = () => { void ipcRenderer.invoke('app-factory:deploy-cancel', jobId).catch(() => {}) }
  ipcRenderer.on('app-factory:deploy-progress', progress)
  signal.addEventListener('abort', cancel, { once: true })
  try {
    const result = await ipcRenderer.invoke('app-factory:deploy', { owner, projectId, repository, revision, jobId })
    signal.throwIfAborted()
    return result
  } finally {
    signal.removeEventListener('abort', cancel)
    ipcRenderer.removeListener('app-factory:deploy-progress', progress)
  }
}

export async function importFactoryModel(owner:string,projectId:string,input:FactoryModelInput,signal:AbortSignal):Promise<FactoryModelReceipt> {
  signal.throwIfAborted()
  const jobId=crypto.randomUUID()
  const cancel=()=>{void ipcRenderer.invoke('app-factory:model-cancel',jobId).catch(()=>{})}
  signal.addEventListener('abort',cancel,{once:true})
  try {
    const result=await ipcRenderer.invoke('app-factory:model-import',{jobId,owner,projectId,input})
    signal.throwIfAborted()
    return result
  }finally{signal.removeEventListener('abort',cancel)}
}
