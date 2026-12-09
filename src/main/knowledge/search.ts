import { createHash } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { extname, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { setTimeout as pause } from 'node:timers/promises'
import { knowledgeFileCitationUrl, type KnowledgeDocument } from '../../shared/knowledge-library'
import type { KnowledgeContent } from './content'
import { type EmbedText, unitVector } from './embedding'
import type { KnowledgeStore } from './store'

type Identity = { owner: string; generation: number }
type Chunk = { rowid: number; fileId: string; page: number; text: string; name: string }
type Run = Identity & { db: DatabaseSync; controller: AbortController; pending?: Promise<void>; refresh: boolean }
type Options = {
  directory: string
  identity: () => Identity
  store: Pick<KnowledgeStore, 'snapshot' | 'file'>
  content: Pick<KnowledgeContent, 'supports' | 'read'>
  embed?: EmbedText
  cloud?: (owner: string, texts: string[], signal: AbortSignal) => Promise<number[][] | undefined>
}
const revision = (file: KnowledgeDocument) => JSON.stringify([file.updatedAt, file.name, file.size])
const maxSemanticChunks = 12_000
const cloudRerankTimeoutMs = 4500
const segmenter = new Intl.Segmenter('zh', { granularity: 'word' })
const commonTerms = new Set(['的', '和', '与', '及', '一个', '相关', '资料', '材料', '内容', '请', '查找', '知识库', '搜索', '找一下', '整理', '工作', '总结', 'ppt', 'pptx', 'pdf', 'for', 'a', 'the', 'of', 'and'])

function tokens(text: string, limit: number) {
  const normalized = text.normalize('NFKC').toLowerCase()
  const values = new Set<string>()
  for (const part of segmenter.segment(normalized)) {
    if (part.isWordLike) values.add(part.segment)
    if (values.size >= limit) break
  }
  for (const run of normalized.match(/\p{Script=Han}+/gu) ?? []) {
    const chars = Array.from(run)
    for (let i = 1; i < chars.length && values.size < limit; i++) values.add(chars.slice(i - 1, i + 1).join(''))
  }
  return [...values]
}
function chunks(text: string) {
  const result = []
  for (let start = 0; start < text.length; start += 400) {
    const part = text.slice(start, start + 480).trim()
    if (part) result.push(part)
    if (start + 480 >= text.length) break
  }
  return result
}
function dot(a: Float32Array, b: Float32Array) {
  let value = 0
  for (let i = 0; i < a.length; i++) value += a[i]! * b[i]!
  return value
}
function compareIdentity(a: Identity, b: Identity) {
  return a.owner === b.owner && a.generation === b.generation
}

export class KnowledgeSearch {
  private run?: Run
  private timer?: ReturnType<typeof setTimeout>
  private closed = false

  constructor(private readonly options: Options) {}

  schedule(delay = 350) {
    clearTimeout(this.timer)
    if (this.closed) return
    this.timer = setTimeout(() => { void this.refresh().catch(() => {}) }, delay)
    this.timer.unref()
  }

  reset() {
    this.run?.controller.abort()
    this.run?.db.close()
    this.run = undefined
  }

  close() {
    this.closed = true
    clearTimeout(this.timer)
    this.reset()
  }

  private current() {
    if (this.closed) throw Error('知识库索引已关闭。')
    const identity = this.options.identity()
    if (this.run && compareIdentity(this.run, identity)) return this.run
    this.reset()
    mkdirSync(this.options.directory, { recursive: true, mode: 0o700 })
    const name = createHash('sha256').update(identity.owner).digest('hex')
    const db = new DatabaseSync(join(this.options.directory, name + '-v1.sqlite'))
    db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS files(id TEXT PRIMARY KEY, revision TEXT NOT NULL, state TEXT NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS chunks(fileId TEXT NOT NULL, name TEXT NOT NULL, page INTEGER NOT NULL, text TEXT NOT NULL, vector BLOB);
      CREATE INDEX IF NOT EXISTS chunks_file ON chunks(fileId);
      CREATE VIRTUAL TABLE IF NOT EXISTS lexical USING fts5(title, body, tokenize='unicode61');
    `)
    return this.run = { ...identity, db, controller: new AbortController(), refresh: false }
  }

  refresh() {
    const run = this.current()
    run.refresh = true
    if (!run.pending) {
      run.pending = this.index(run).finally(() => {
        run.pending = undefined
        if (run.refresh && !run.controller.signal.aborted) this.schedule()
      })
    }
    return run.pending
  }

  private check(run: Run, signal?: AbortSignal) {
    signal?.throwIfAborted()
    run.controller.signal.throwIfAborted()
    if (!compareIdentity(run, this.options.identity())) throw Error('知识库账号已变化。')
  }

  private async index(run: Run) {
    const { db, controller } = run
    const signal = controller.signal
    run.refresh = false
    const snapshot = await this.options.store.snapshot()
    this.check(run)
    const documents = snapshot.documents.filter(file => this.options.content.supports(file.name))
      .sort((a, b) => b.updatedAt - a.updatedAt)
    const previous = new Map((db.prepare('SELECT * FROM files').all() as unknown as
      Array<{ id: string; revision: string; state: string }>).map(file => [file.id, file]))
    const active = new Map(documents.map(file => [file.id, revision(file)]))
    const remove = db.prepare('DELETE FROM chunks WHERE fileId=?')
    const removeLexical = db.prepare('DELETE FROM lexical WHERE rowid IN (SELECT rowid FROM chunks WHERE fileId=?)')
    const removeFile = db.prepare('DELETE FROM files WHERE id=?')
    const transaction = (change: () => void) => {
      db.exec('BEGIN')
      try { change(); db.exec('COMMIT') } catch (error) { db.exec('ROLLBACK'); throw error }
    }
    const stale = [...previous.values()].filter(file => active.get(file.id) !== file.revision)
    if (stale.length) transaction(() => {
      for (const file of stale) {
        removeLexical.run(file.id)
        remove.run(file.id)
        removeFile.run(file.id)
      }
    })
    const insert = db.prepare('INSERT INTO chunks(fileId, name, page, text) VALUES (?, ?, ?, ?)')
    const addLexical = db.prepare('INSERT INTO lexical(rowid, title, body) VALUES (?, ?, ?)')
    const addFile = db.prepare('INSERT INTO files VALUES (?, ?, ?, ?)')
    for (const row of documents) {
      if (previous.get(row.id)?.revision === revision(row)) continue
      this.check(run)
      let parts: { page: number; text: string }[] = []
      let state = 'unreadable'
      try {
        const { document, path } = await this.options.store.file(row.id)
        if (revision(document) !== revision(row)) continue
        const parsed = await this.options.content.read(document, path, signal, true)
        if (parsed) {
          parts = parsed.pages ?? [{ page: 0, text: parsed.text }]
          state = parts.some(part => part.text.trim()) ? (parsed.truncated ? 'partial' : 'indexed') : 'unreadable'
        }
      } catch { this.check(run) }
      this.check(run)
      const title = tokens(row.name, 100).join(' ')
      transaction(() => {
        addFile.run(row.id, revision(row), state, row.updatedAt)
        for (const part of parts) for (const body of chunks(part.text)) {
          const result = insert.run(row.id, row.name, part.page, body)
          addLexical.run(result.lastInsertRowid, title, tokens(body, 600).join(' '))
        }
      })
      await pause(8, undefined, { signal, ref: false })
    }

    if (!this.options.embed) return
    const missing = db.prepare(`SELECT rowid, name, text FROM (
      SELECT chunks.rowid AS rowid, chunks.name, chunks.text, chunks.vector FROM chunks JOIN files ON files.id=chunks.fileId
      ORDER BY files.updatedAt DESC, chunks.rowid LIMIT ${maxSemanticChunks}
    ) WHERE vector IS NULL`)
      .all() as unknown as Array<Pick<Chunk, 'rowid' | 'name' | 'text'>>
    const update = db.prepare('UPDATE chunks SET vector=? WHERE rowid=?')
    for (let i = 0; i < missing.length && !run.refresh; i += 4) {
      this.check(run)
      const block = missing.slice(i, i + 4)
      const vectors = await this.options.embed(block.map(chunk => chunk.name + '\n' + chunk.text), 'passage').catch(() => undefined)
      this.check(run)
      if (vectors?.length !== block.length) break
      const normalized = vectors.map(vector => unitVector(vector, 384))
      if (normalized.some(vector => !vector)) break
      transaction(() => normalized.forEach((vector, offset) => {
        update.run(Buffer.from(vector!.buffer), block[offset]!.rowid)
      }))
      await pause(15, undefined, { signal, ref: false })
    }
  }

  async search(query: string, offset: number, limit: number, signal?: AbortSignal, scope?: { folderId: string }) {
    const run = this.current()
    if (!run.pending) this.refresh().catch(() => {})
    await Promise.race([run.pending?.catch(() => {}), pause(750, undefined, { signal, ref: false })])
    this.check(run, signal)
    const snapshot = await this.options.store.snapshot()
    this.check(run, signal)
    const { db } = run
    const states = new Map((db.prepare('SELECT * FROM files').all() as unknown as
      Array<{ id: string; revision: string; state: string }>).map(file => [file.id, file]))
    const active = new Set<string>()
    const coverage = { total: 0, indexed: 0, pending: 0, partial: 0, unreadable: 0, unsupported: 0 }
    const matchesScope = (file: KnowledgeDocument) => !scope || file.folderId === scope.folderId && !file.received
    for (const file of snapshot.documents.filter(matchesScope)) {
      if (!this.options.content.supports(file.name)) { coverage.unsupported++; continue }
      coverage.total++
      const record = states.get(file.id)
      if (record?.revision !== revision(file)) { coverage.pending++; continue }
      active.add(file.id)
      if (record.state === 'indexed') coverage.indexed++
      if (record.state === 'partial') coverage.partial++
      if (record.state === 'unreadable') coverage.unreadable++
    }
    const allowed = scope ? JSON.stringify([...active]) : null
    const queryTokens = tokens(query, 40)
    const terms = queryTokens.filter(term => !commonTerms.has(term)).slice(0, 30)
    const lexical = terms.length ? (db.prepare(`
      SELECT chunks.rowid, fileId, name, page, text FROM lexical
      JOIN chunks ON chunks.rowid=lexical.rowid WHERE lexical MATCH ?1
        AND (?2 IS NULL OR fileId IN (SELECT value FROM json_each(?2)))
      ORDER BY bm25(lexical, 1.5, 1.0) LIMIT 450
    `).all(terms.map(term => '"' + term.replaceAll('"', '""') + '"').join(' OR '), allowed) as unknown as Chunk[]).filter(chunk => {
      const text = (chunk.name + '\n' + chunk.text).normalize('NFKC').toLowerCase()
      const hits = terms.filter(term => text.includes(term))
      return hits.some(term => term.length > 2) || hits.length >= Math.min(2, terms.length) ||
        hits.some(term => /^[a-z0-9]{2,}$/u.test(term))
    }) : []
    const ranked = new Map<number, { chunk: Chunk; rank: number }>()
    const add = (matches: Chunk[], weight: number) => matches.forEach((chunk, index) => {
      if (active.has(chunk.fileId)) ranked.set(chunk.rowid, { chunk, rank: (ranked.get(chunk.rowid)?.rank ?? 0) + weight / (12 + index) })
    })
    add(lexical, 1)
    const vectorScope = 'vector IS NOT NULL AND (?1 IS NULL OR fileId IN (SELECT value FROM json_each(?1)))'
    const semanticCount = Number(db.prepare(`SELECT count(*) AS count FROM chunks WHERE ${vectorScope}`).get(allowed)?.count ?? 0)
    let semantic = false
    if (semanticCount && this.options.embed) {
      const vectors = await Promise.race([this.options.embed([query], 'query').catch(() => undefined), pause(1100, undefined, { signal, ref: false })])
      this.check(run, signal)
      const needle = unitVector(vectors?.[0], 384)
      if (needle) {
        const matches: { rowid: number; similarity: number }[] = []
        const rows = db.prepare(`SELECT rowid, fileId, vector FROM chunks WHERE ${vectorScope}
          ORDER BY rowid DESC LIMIT ${maxSemanticChunks}`).iterate(allowed) as Iterable<{ rowid: number; fileId: string; vector: Uint8Array }>
        for (const row of rows) {
          if (!active.has(row.fileId)) continue
          const bytes = Uint8Array.from(row.vector)
          if (bytes.byteLength !== needle.byteLength) continue
          const similarity = dot(needle, new Float32Array(bytes.buffer))
          if (similarity >= 0.83) matches.push({ rowid: row.rowid, similarity })
        }
        const read = db.prepare('SELECT rowid, fileId, name, page, text FROM chunks WHERE rowid=?')
        add(matches.sort((a, b) => b.similarity - a.similarity).slice(0, 180)
          .map(hit => read.get(hit.rowid) as unknown as Chunk), 1)
        semantic = true
      }
    }
    const byPage = new Map<string, Chunk>()
    for (const { chunk } of [...ranked.values()].sort((a, b) => b.rank - a.rank)) {
      const key = chunk.fileId + ':' + chunk.page
      if (!byPage.has(key)) byPage.set(key, chunk)
    }
    const matches = [...byPage.values()]
    let provider = semantic ? 'local-hybrid' : 'local-keyword'
    if (!scope && offset < 5 && this.options.cloud && matches.length > 1) {
      const candidates = matches.slice(0, 5)
      const timeout = AbortSignal.timeout(cloudRerankTimeoutMs)
      const operation = AbortSignal.any([timeout, run.controller.signal, ...(signal ? [signal] : [])])
      const request = this.options.cloud(run.owner, [query, ...candidates.map(chunk => chunk.name + '\n' + chunk.text)], operation)
      const vectors = await Promise.race([request.catch(() => undefined), pause(cloudRerankTimeoutMs, undefined, { signal, ref: false })])
      this.check(run, signal)
      const queryVector = unitVector(vectors?.[0], 1024)
      if (queryVector && vectors?.length === candidates.length + 1) {
        const normalized = vectors.slice(1).map(vector => unitVector(vector, 1024))
        if (normalized.every(vector => vector !== undefined)) {
          const reranked = candidates.map((chunk, index) => ({ chunk, score: dot(queryVector, normalized[index]!) }))
          matches.splice(0, candidates.length, ...reranked.sort((a, b) => b.score - a.score).map(item => item.chunk))
          provider = 'ark-reranked'
        }
      }
    }
    // A deletion or replacement may have occurred while a model was responding.
    const latest = new Map((await this.options.store.snapshot()).documents.filter(matchesScope).map(file => [file.id, revision(file)]))
    this.check(run, signal)
    const fresh = matches.filter(chunk => latest.get(chunk.fileId) === states.get(chunk.fileId)?.revision)
    return {
      scope: 'content', provider, coverage, count: fresh.length,
      documents: fresh.slice(offset, offset + limit).map(chunk => ({
        id: chunk.fileId, sourceId: chunk.fileId, name: chunk.name, excerpt: chunk.text,
        page: chunk.page || undefined, canReuse: chunk.page > 0 && extname(chunk.name).toLowerCase() === '.pptx',
        citation: knowledgeFileCitationUrl(chunk.fileId)
      })),
      nextOffset: offset + limit < fresh.length ? offset + limit : null
    }
  }
}
