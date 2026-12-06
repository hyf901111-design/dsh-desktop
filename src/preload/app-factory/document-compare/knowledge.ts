import { ipcRenderer } from 'electron'
import type { ReadCompareKnowledgeFile } from './host-drop'

export function readDocumentCompareTemplate(): Promise<string> {
  return ipcRenderer.invoke('app-factory:document-compare-template')
}

export function ensureDocumentCompareDemoFiles(): Promise<{ name: string; fileId: string }[]> {
  return ipcRenderer.invoke('knowledge:document-compare-guide-sources')
}

export const readCompareKnowledgeFile: ReadCompareKnowledgeFile = id => ipcRenderer
  .invoke('knowledge:request', 'document-compare-file', { id })
  .catch((error: Error) => { throw Error(error.message.replace(/^Error invoking remote method '[^']+': Error: /u, '')) })
