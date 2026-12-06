import { ipcRenderer } from 'electron'
import type { FactoryAiProject, FactoryAiResult } from '../../shared/app-factory-ai'

export function completeFactoryAppAi(project: FactoryAiProject, prompt: string, signal: AbortSignal): Promise<FactoryAiResult> {
  signal.throwIfAborted()
  const jobId = crypto.randomUUID()
  const cancel = () => { void ipcRenderer.invoke('app-factory:ai-cancel', jobId).catch(() => {}) }
  signal.addEventListener('abort', cancel, { once: true })
  return ipcRenderer.invoke('app-factory:ai-complete', { ...project, jobId, prompt })
    .catch((error: Error) => { throw Error(error.message.replace(/^Error invoking remote method '[^']+': Error: /u, '')) })
    .finally(() => signal.removeEventListener('abort', cancel))
}

export function readDocumentCompareTemplate(): Promise<string> {
  return ipcRenderer.invoke('app-factory:document-compare-template')
}
