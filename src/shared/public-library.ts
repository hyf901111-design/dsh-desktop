import { knowledgeFormat, knowledgeFormats, knowledgeSharedCategories, type KnowledgeDocument } from './knowledge-library'
import { sharedKnowledgeSessionFile } from './knowledge-sessions'

export type Shelf = typeof knowledgeSharedCategories[number]
export type LibraryFile = Pick<KnowledgeDocument, 'id' | 'name' | 'updatedAt' | 'size'> & {
  owner: string
  category: Shelf
}

// Shared knowledge has two distinct namespaces. An owner's copy opens by
// local document id; other readers must use the revocable public share id.
export function publicLibraryFiles(received: KnowledgeDocument[], local: KnowledgeDocument[]) {
  const catalog = new Map<string, LibraryFile>()
  function include(row: KnowledgeDocument, mine: boolean) {
    const ticket = mine ? row.share?.id : row.id
    const meta = mine ? row.share : row.received
    if (!meta || !ticket || !/^[a-f0-9]{32}$/u.test(ticket)) return
    if (mine && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(row.id)) return
    if (sharedKnowledgeSessionFile(row.name, row.source)) return
    const category = knowledgeSharedCategories.find(value => value === meta.category) ?? '其他'
    const { id, name, updatedAt, size } = row
    const owner = mine ? '我的共享' : row.received?.owner || '共享文件'
    catalog.set(ticket, { id, name, updatedAt, size, owner, category })
  }
  for (const row of received) include(row, false)
  for (const row of local) include(row, true)
  return [...catalog.values()].sort((a,b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name, 'zh'))
}

export function findLibraryFiles(files: LibraryFile[], shelf: number, query: string) {
  const words = query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/u).filter(Boolean)
  return files.filter(file => {
    if (shelf !== -1 && file.category !== knowledgeSharedCategories[shelf]) return false
    if (!words.length) return true
    const text = [file.name, file.owner, file.category, knowledgeFormats[knowledgeFormat(file.name)]]
      .join(' ').normalize('NFKC').toLocaleLowerCase()
    return words.every(word => text.includes(word))
  })
}
