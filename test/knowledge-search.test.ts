import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { it, expect } from 'vitest'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { KnowledgeContent } from '../src/main/knowledge/content'
import { KnowledgeSearch } from '../src/main/knowledge/search'
import { KnowledgeStore } from '../src/main/knowledge/store'
import { AthenaService } from '../src/main/messaging/athena'
import { listPptxSlideParts } from '../src/main/pptx/content'
import type { KnowledgeDocument } from '../src/shared/knowledge-library'

it('returns real local index excerpts only from the folder shared with the group', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ework-group-local-index-'))
  const identity = () => ({ owner: 'owner', generation: 1 })
  const store = new KnowledgeStore(join(directory, 'library'), identity, () => {})
  const index = new KnowledgeSearch({ directory: join(directory, 'search'), identity, store,
    content: new KnowledgeContent(() => { throw Error('No PDF expected') }) })
  const athena = new AthenaService({ root: directory, runtime: () => undefined, token: 'fixture',
    knowledgeFolders: async () => (await store.snapshot()).folders,
    searchKnowledgeFolder: (folderId, query, offset, _owner, signal) => index.search(query, offset, 8, signal, { folderId }),
    retrieve: async () => undefined, navigate: async () => { throw Error('Unexpected workspace navigation') },
    isWorkspaceCurrent: () => false, workspace: async () => undefined, insertImage: async () => { throw Error('No image expected') } })
  try {
    await store.edit({ type: 'create-folder', name: '已共享' })
    await store.edit({ type: 'create-folder', name: '仅主人可见' })
    const { folders } = await store.snapshot()
    const shared = folders.find(folder => folder.name === '已共享')!
    const privateFolder = folders.find(folder => folder.name === '仅主人可见')!
    for (const [folder, file, token] of [[shared, '群用文件.txt', 'LOCAL-TANGO'], [privateFolder, '个人笔记.txt', 'PRIVATE-SIERRA']] as const) {
      const path = join(directory, file)
      await writeFile(path, `松塔演练验收口令为 ${token}。`)
      await store.importFile(path, folder.id)
    }
    await index.refresh()
    const result = await athena.searchGroupKnowledge(shared.id, '请查知识库里松塔演练验收口令', 'owner', new AbortController().signal)
    expect(result).toMatchObject({ status: 'ready', citations: [{ name: '群用文件.txt', excerpt: expect.stringContaining('LOCAL-TANGO') }] })
    expect(JSON.stringify(result)).not.toContain('PRIVATE-SIERRA')
  } finally {
    index.close()
    await rm(directory, { recursive: true, force: true })
  }
})

it('finds a reusable original slide by its body and drops outdated and cross-account hits', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ework-page-search-'))
  let owner = 'alice'
  const path = join(directory, 'source.pptx')
  const source = await readFile(new URL('../packages/dsh-research-task-runtime/assets/home-presentation/company-research-briefing.pptx', import.meta.url))
  const zip = unzipSync(source)
  const slideParts = listPptxSlideParts(name => Buffer.from(zip[name]!))
  const slide = slideParts[4]!
  zip[slide] = strToU8(strFromU8(zip[slide]!).replace(/<a:t>[^<]+<\/a:t>/u, '<a:t>EWork 平台研发里程碑与权限重构</a:t>'))
  const data = zipSync(zip)
  await writeFile(path, data)
  const deck: KnowledgeDocument = { id: 'doc', name: '内部素材第七批.pptx', source: 'upload',
    saved: false, starred: false, size: data.byteLength, updatedAt: 1 }
  let documents = [deck]
  const content = new KnowledgeContent(() => { throw Error('No PDF expected') })
  const index = new KnowledgeSearch({
    directory: join(directory, 'search'), identity: () => ({ owner, generation: 1 }),
    store: {
      snapshot: async () => ({ folders: [], documents: owner === 'alice' ? documents : [] }),
      file: async () => ({ document: deck, path })
    },
    content
  })
  try {
    await index.refresh()
    expect(await index.search('EWork 平台研发里程碑', 0, 5)).toMatchObject({
      coverage: { indexed: 1, pending: 0 },
      documents: [{ sourceId: deck.id, page: 5, canReuse: true, excerpt: expect.stringContaining('EWork 平台研发里程碑') }]
    })
    owner = 'bob'
    expect((await index.search('EWork', 0, 5)).documents).toEqual([])
    owner = 'alice'
    documents = [{ ...deck, updatedAt: 2 }]
    expect((await index.search('EWork', 0, 5)).documents).toEqual([])
    documents = []
    await index.refresh()
    expect((await index.search('EWork', 0, 5)).coverage.total).toBe(0)
  } finally {
    index.close()
    await rm(directory, { recursive: true, force: true })
  }
})

it('fuses keyword search with a local vector so a semantic match needs no common words', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ework-semantic-search-'))
  const file = join(directory, 'untitled.txt')
  const body = '供客户端发布验收使用的签名流程'
  await writeFile(file, body)
  const document: KnowledgeDocument = { id: 'doc', name: 'untitled.txt', source: 'upload',
    saved: false, starred: false, size: Buffer.byteLength(body), updatedAt: 1 }
  const vector = Array.from({ length: 384 }, (_, index) => Number(index === 0))
  const index = new KnowledgeSearch({
    directory, identity: () => ({ owner: 'alice', generation: 1 }),
    store: {
      snapshot: async () => ({ folders: [], documents: [document] }),
      file: async () => ({ document, path: file })
    },
    content: new KnowledgeContent(() => { throw Error('No PDF expected') }),
    embed: async texts => texts.map(() => vector)
  })
  try {
    await index.refresh()
    expect(await index.search('怎样交付桌面程序', 0, 5)).toMatchObject({
      provider: 'local-hybrid', documents: [{ excerpt: body, canReuse: false }]
    })
  } finally {
    index.close()
    await rm(directory, { recursive: true, force: true })
  }
})

it('uses completed cloud reranking when the response takes longer than the former local cutoff', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ework-cloud-rerank-'))
  const content = new KnowledgeContent(() => { throw Error('No PDF expected') })
  const sources = await Promise.all(['amber', 'blue'].map(async id => {
    const text = '虚构向量验收材料 ' + id
    const path = join(directory, id + '.txt')
    await writeFile(path, text)
    const document: KnowledgeDocument = {
      id, name: id + '.txt', source: 'upload', saved: false, starred: false,
      size: Buffer.byteLength(text), updatedAt: 1
    }
    return { document, path }
  }))
  const index = new KnowledgeSearch({
    directory: join(directory, 'search'),
    identity: () => ({ owner: 'alice', generation: 1 }),
    store: {
      snapshot: async () => ({ folders: [], documents: sources.map(source => source.document) }),
      file: async id => sources.find(source => source.document.id === id)!
    },
    content,
    cloud: async (_owner, texts, signal) => {
      await new Promise(resolve => setTimeout(resolve, 2550))
      signal.throwIfAborted()
      return texts.map(text => {
        const vector = Array<number>(1024).fill(0)
        vector[text.includes('amber') ? 1 : 0] = 1
        return vector
      })
    }
  })
  try {
    await index.refresh()
    const result = await index.search('虚构向量验收材料', 0, 2)
    expect(result.provider).toBe('ark-reranked')
    expect(result.documents.map(document => document.id)).toEqual(['blue', 'amber'])
  } finally {
    index.close()
    await rm(directory, { recursive: true, force: true })
  }
})

it('limits a folder search to files that are currently in the selected folder', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ework-folder-search-'))
  const selected = 'room-library'
  const files = await Promise.all([selected, 'private-library'].map(async id => {
    const text = `航标流程与设备登记 ${id}`
    const path = join(directory, id + '.txt')
    await writeFile(path, text)
    const document: KnowledgeDocument = { id, folderId: id, name: id + '.txt', source: 'upload', saved: false, starred: false,
      size: Buffer.byteLength(text), updatedAt: 1 }
    return { document, path }
  }))
  let reranks = 0
  const index = new KnowledgeSearch({
    directory: join(directory, 'search'), identity: () => ({ owner: 'alice', generation: 1 }),
    store: { snapshot: async () => ({ folders: [], documents: files.map(entry => entry.document) }),
      file: async id => files.find(entry => entry.document.id === id)! },
    content: new KnowledgeContent(() => { throw Error('No PDF expected') }),
    cloud: async () => { reranks++; return undefined }
  })
  try {
    await index.refresh()
    const scope = { folderId: selected }
    expect(await index.search('航标流程', 0, 8, undefined, scope)).toMatchObject({
      coverage: { total: 1, indexed: 1 }, documents: [{ id: selected, excerpt: expect.stringContaining(selected) }]
    })
    expect(reranks).toBe(0)
    files[0]!.document.folderId = 'private-library'
    expect((await index.search('航标流程', 0, 8, undefined, scope)).documents).toEqual([])
  } finally {
    index.close()
    await rm(directory, { recursive: true, force: true })
  }
})
