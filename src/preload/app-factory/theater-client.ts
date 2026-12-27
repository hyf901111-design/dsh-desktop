import { ipcRenderer } from 'electron'
import type { CloudKnowledgePage } from '../../shared/cloud-knowledge'
import type { TheaterCollection, TheaterItem } from '../../shared/theater-sources'
import type { KnowledgeDocument, KnowledgeSnapshot } from '../../shared/knowledge-library'
import type { KnowledgeSessionEntry } from '../../shared/knowledge-sessions'
import { sharedKnowledgeSessionFile } from '../../shared/knowledge-sessions'
import { knowledgeFormat, knowledgeFormats } from '../../shared/knowledge-library'

// Reuse the display titles in the current sidebar, including local renames.
// These hints never grant access to a session missing from the native list.
function displayNames(doc: Document) {
  const id = crypto.randomUUID()
  const entries = new Map<string, KnowledgeSessionEntry>()
  function receive(event: Event) {
    const result = (event as CustomEvent).detail
    if (result?.requestId === id && Array.isArray(result.entries))
      for (const item of result.entries) entries.set(item.id, item)
  }
  doc.addEventListener('sherlock:knowledge-session-catalog', receive)
  doc.dispatchEvent(
    new CustomEvent('sherlock:knowledge-session-catalog-request', { cancelable: true, detail: { requestId: id } }),
  )
  doc.removeEventListener('sherlock:knowledge-session-catalog', receive)
  return entries
}
type DocumentRow = Pick<KnowledgeDocument, 'id' | 'name' | 'updatedAt'>
const fileItem = (row: DocumentRow, detail?: string, source?: string): TheaterItem => {
  const native = sharedKnowledgeSessionFile(row.name, source ?? '')
  const format = knowledgeFormat(row.name)
  const label =
    format !== 'other'
      ? knowledgeFormats[format]
      : (row.name.split('.').pop()?.toUpperCase() || '文件').slice(0, 8)
  return {
    kind: 'knowledge',
    id: row.id,
    title: native?.title || row.name,
    group: native ? '共享会话' : label,
    updatedAt: row.updatedAt,
    detail,
  }
}

export function clientTheaterCollection(doc: Document, profile: string, session: string): TheaterCollection {
  return {
    board: (token, action) => ipcRenderer.invoke('app-factory:theater-board', token, action),
    async list(source, query = '', offset = 0) {
      if (source === 'sessions') {
        const list: TheaterItem[] = await ipcRenderer.invoke('app-factory:theater-sessions', profile, session)
        const names = displayNames(doc)
        const items = list.map((row) => {
          const meta = names.get(row.id)
          const title =
            (row.kind === 'digital-office' || row.kind === 'presentation'
              ? row.title
              : meta?.title || row.title) || '新会话'
          return { ...row, title, detail: row.detail || meta?.workspace }
        })
        return { items }
      }
      if (source === 'cloud') {
        const page: CloudKnowledgePage = await ipcRenderer.invoke('knowledge:cloud-request', {
          action: 'list',
          query,
          offset,
        })
        return {
          items: page.items.map((row) => ({ ...fileItem(row, row.folder), kind: 'cloud' as const })),
          next: page.nextOffset ?? undefined,
        }
      }
      const local: KnowledgeSnapshot =
        source === 'knowledge'
          ? await ipcRenderer.invoke('knowledge:request', 'snapshot')
          : {
              folders: [],
              documents: await ipcRenderer.invoke('knowledge:request', 'received', { refresh: true }),
            }
      const folder = new Map(local.folders.map((row) => [row.id, row.name]))
      return {
        items: local.documents
          .map((row) =>
            fileItem(row, row.received?.owner || folder.get(row.folderId ?? '') || row.sessionTitle, row.source),
          )
          .sort((a, b) => b.updatedAt - a.updatedAt),
      }
    },
    read({ id, kind }) {
      if (kind === 'knowledge') return ipcRenderer.invoke('knowledge:request', 'theater-file', { id })
      if (kind === 'cloud') return ipcRenderer.invoke('knowledge:cloud-request', { action: 'theater-file', id })
      return ipcRenderer.invoke('app-factory:theater-sessions', profile, session, { kind, id })
    },
  }
}
