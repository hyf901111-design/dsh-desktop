import { knowledgeFormat, knowledgeFormats, type KnowledgeDocument } from './knowledge-library'
import { sharedKnowledgeSessionFile } from './knowledge-sessions'

export type LibraryFile = Pick<KnowledgeDocument, 'id' | 'name' | 'updatedAt' | 'size'> & {
  owner: string
  category: string
}

// The authenticated received feed excludes the viewer's own shares. Only a
// revocable share id can be opened from a shelf, never a local document id.
export function publicLibraryFiles(received: KnowledgeDocument[]) {
  const catalog = new Map<string, LibraryFile>()
  for (const { id, name, source, updatedAt, size, received: meta } of received) {
    if (!meta || !/^[a-f0-9]{32}$/u.test(id) || sharedKnowledgeSessionFile(name, source)) continue
    const category = typeof meta.category === 'string' ? meta.category.trim() : ''
    catalog.set(id, { id, name, updatedAt, size, owner: meta.owner, category })
  }
  return [...catalog.values()].sort((a,b) => b.updatedAt - a.updatedAt || a.name.localeCompare(b.name, 'zh'))
}

// A separate circulation record. These entries never enter the search index
// and contain only the fields needed to withdraw the exact published copy.
export function libraryReceipts(documents: KnowledgeDocument[]) {
  return documents
    .filter(row => row.share && !row.received && !sharedKnowledgeSessionFile(row.name, row.source))
    .sort((a,b) => b.updatedAt - a.updatedAt)
    .map(({id, name, share}) => ({ id, name, shareId:share!.id, category:share!.category }))
}
export type LibraryReceipt = ReturnType<typeof libraryReceipts>[number]

// Publishing options describe what may be uploaded, not the folders others
// have actually shared. Preserve new categories even across client versions.
export function libraryCategories(files: LibraryFile[]) {
  return [...new Set(files.map(file => file.category).filter(Boolean))].sort((a,b) => a.localeCompare(b))
}

export function findLibraryFiles(files: LibraryFile[], category: string | undefined, query: string) {
  const words = query.trim().normalize('NFKC').toLocaleLowerCase().split(/\s+/u).filter(Boolean)
  return files.filter(file => {
    if (category && file.category !== category) return false
    if (!words.length) return true
    const text = [file.name, file.owner, file.category, knowledgeFormats[knowledgeFormat(file.name)]]
      .join(' ').normalize('NFKC').toLocaleLowerCase()
    return words.every(word => text.includes(word))
  })
}
