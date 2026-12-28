import { digitalEfundAppId, troyAppId } from '../shared/builtin-workspace-apps'
import { createHash } from 'node:crypto'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'
import type { FactoryConversationLocation, FactoryConversationScope } from '../shared/app-factory-projects'
import { parseFactoryBundle } from '../shared/app-factory-bundle'
import { logLines } from './knowledge/history-backfill'

const sessionIdPattern = /^session-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const historyLimit = 64 * 1024 * 1024
const checkpointLabel = '对话修改 · '
const fileNames = ['session.jsonl.zstd', 'session.jsonl']
const isConversationScope = (value:unknown): value is FactoryConversationScope => value==='draft'||value==='published'
const isSessionId = (id: unknown): id is string => typeof id === 'string' && sessionIdPattern.test(id)
type Fields = Record<string, unknown>
const object = (value: unknown): Fields | undefined =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Fields : undefined
function parseObject(value: unknown) {
  if (typeof value !== 'string') return object(value)
  try { return object(JSON.parse(value)) } catch { return }
}

type Call = { start: number; args: Fields; root?: string }
type Checkpoint = { id: string; label: string; html: string; row: number }
type ResultBlock = { type?: string; text?: string; isError?: boolean; toolCallId?: string; content?: ResultBlock[] }
type NativeEvent = {
  type: string; time: number
  data: { name?: string; callId?: string; subCallId?: string; rootCallId?: string; arguments?: unknown
    isError?: boolean; content?: ResultBlock[]
    message?: { source?: { kind?: string; callId?: string }; content?: ResultBlock[] } }
}

const imageReference = (uri: string) => 'factory-image:' + createHash('sha256').update(uri).digest('hex').slice(0, 24)
// embedFactoryVisuals replaces references (including board crops) before
// committing. Every other byte of the document must still match the tool input.
function matchesSavedHtml(source: string | undefined, html: string) {
  if (!source) return false
  if (source === html) return true
  const image = /data:image\/(?:jpeg|png|webp|gif);base64,[a-z\d+/=]+/iy
  const crops = new Map<string, string>()
  let input = 0, output = 0
  for (const match of source.matchAll(/factory-image:[a-f0-9]{24}\b|factory-crop:\d+,\d+,\d+,\d+,\d+/g)) {
    const prefix = source.slice(input, match.index)
    if (!html.startsWith(prefix, output)) return false
    image.lastIndex = output + prefix.length
    const uri = image.exec(html)?.[0]
    if (!uri) return false
    const ref = match[0]
    if (ref.startsWith('factory-image:')) {
      if (ref !== imageReference(uri)) return false
    } else {
      if (!uri.startsWith('data:image/webp;base64,') || (crops.has(ref) && crops.get(ref) !== uri)) return false
      crops.set(ref, uri)
    }
    input = match.index + ref.length
    output = image.lastIndex
  }
  return input > 0 && source.slice(input) === html.slice(output)
}

function applyRecordedEdits(source: string, edits: unknown) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 12) return
  for (const edit of edits) {
    if (typeof edit?.find !== 'string' || !edit.find || typeof edit.replace !== 'string') return
    const start = source.indexOf(edit.find)
    if (start < 0 || source.indexOf(edit.find, start + 1) >= 0) return
    source = source.slice(0, start) + edit.replace + source.slice(start + edit.find.length)
  }
  return source
}

// A checkpoint was committed before the host acknowledged the call. Only the
// closed call interval can contain that checkpoint, regardless of build time.
function identifies(checkpoint: Checkpoint, args: Fields, receipt: Fields, previous: () => string | undefined,
  repositorySource: string | undefined) {
  const title = checkpoint.label.slice(checkpointLabel.length)
  if (args.op === 'deploy') {
    const ref = parseFactoryBundle(checkpoint.html)
    return !!ref && receipt.deployed === true && typeof args.repository === 'string' &&
      typeof receipt.repository === 'string' && ref.repo === args.repository.toLowerCase() &&
      ref.repo === receipt.repository.toLowerCase() && ref.commit === receipt.commit && ref.entry === receipt.entry
  }
  if (receipt.saved !== true) return false
  if (args.op === 'import') {
    if (typeof args.repository !== 'string' || !Number.isSafeInteger(receipt.importedFiles) ||
        Number(receipt.importedFiles) < 1) return false
    // Older import receipts contain the imported file count. A prior repository
    // read of this exact entry or its documented repository-name fallback can
    // identify the app even when the importer inlined its assets.
    if (repositorySource === checkpoint.html) return true
    const entryTitle = repositorySource?.match(/<title(?:\s[^>]*)?>([^<]*)<\/title\s*>/i)?.[1]?.trim()
    if (entryTitle) return entryTitle === title && checkpoint.html.includes(entryTitle)
    const savedTitle = checkpoint.html.match(/<title(?:\s[^>]*)?>([^<]*)<\/title\s*>/i)?.[1]?.trim()
    return title === args.repository.split('/')[1] && (!savedTitle || savedTitle === title)
  }
  if (typeof args.title === 'string' && args.title.trim() && args.title.slice(0, 128).trim() !== title) return false
  if (args.op === 'save') return typeof args.html === 'string' && matchesSavedHtml(args.html, checkpoint.html)
  if (args.op === 'patch') {
    const before = previous()
    if (before === undefined) return false
    // projectFactorySource exposes compact digests to the patch tool for stored images.
    const source = before.replace(/data:image\/(?:jpeg|png|webp|gif);base64,[a-z\d+/=]{320,}/gi, imageReference)
    return matchesSavedHtml(applyRecordedEdits(source, args.edits), checkpoint.html)
  }
  return false
}

const relevantEvents = new Set(['tool/call', 'tool/result', 'tool/code-dispatch-start', 'tool/code-dispatch', 'turn/start', 'turn/end'])
const mutations = new Set(['save', 'patch', 'deploy', 'import'])
function repositoryKey(args: Fields) {
  return JSON.stringify([args.repository, args.path || 'index.html', args.revision || ''])
}

function recoverLog(db: DatabaseSync, owner: string, sessionId: string, lines: Generator<string>) {
  const header = parseObject(lines.next().value)
  if (header?.type !== 'session' || header.id !== sessionId || header.parentSession || header.origin === 'subagent' ||
      header.delegationDepth || header.seedLength || header.shared || header.archived) return
  const checkpoints = db.prepare(`SELECT v.id,v.label,v.rowid AS row,json_extract(v.payload,'$.html') AS html FROM versions v
    JOIN legacy_factory_conversation_versions legacy ON legacy.owner=v.owner AND legacy.id=v.id AND legacy.versionId=v.versionId
    WHERE v.owner=? AND v.label GLOB '对话修改 · *' AND v.createdAt BETWEEN ? AND ?`)
  const prior = db.prepare(`SELECT json_extract(payload,'$.html') AS html FROM versions
    WHERE owner=? AND id=? AND rowid<? ORDER BY rowid DESC LIMIT 1`)
  const projects = new Set<string>()
  const calls = new Map<string, Call>()
  const entries = new Map<string, string>()
  let activeAt = 0
  for (const line of lines) {
    if (!line.trim()) continue
    const firstType = /^\s*\{\s*"type"\s*:\s*"([^"]+)"/.exec(line)?.[1]
    if (firstType && !relevantEvents.has(firstType)) continue
    const { type, time, data } = JSON.parse(line) as NativeEvent
    if (!relevantEvents.has(type) || !Number.isSafeInteger(time) || !data) continue
    activeAt = Math.max(activeAt, time)
    if (type.startsWith('turn/')) {
      if (type === 'turn/end') { calls.clear(); entries.clear() }
      continue
    }
    const direct = type === 'tool/call' || type === 'tool/result'
    const callId = direct ? (data.callId ?? data.message?.source?.callId) : data.subCallId
    if (!callId) continue
    if (type === 'tool/call' || type === 'tool/code-dispatch-start') {
      const args = data.name === 'app_factory' ? parseObject(data.arguments) : undefined
      if (args && (direct || data.rootCallId) && (mutations.has(String(args.op)) || args.op === 'repository')) {
        calls.set(callId, { start: time, args, root: direct ? undefined : data.rootCallId })
      }
      continue
    }
    const call = calls.get(callId)
    if (!call || call.root !== (direct ? undefined : data.rootCallId)) continue
    calls.delete(callId)
    const { start, args } = call
    if (time < start || time - start > 15 * 60 * 1000) continue // The native factory turn closes at 15 minutes.
    let blocks: ResultBlock[] | undefined
    if (direct) {
      if (data.message?.source?.kind !== 'tool' || data.message.source.callId !== callId) continue
      blocks = data.message.content?.find(block => block.type === 'tool-result' && block.isError === false &&
        (!block.toolCallId || block.toolCallId === callId))?.content
    } else if (data.name === 'app_factory' && data.isError === false) blocks = data.content
    const receipt = parseObject(blocks?.find(block => block.type === 'text')?.text)
    if (!receipt) continue
    if (args.op === 'repository') {
      if (receipt.repository === args.repository && receipt.path === args.path &&
          receipt.truncated === false && typeof receipt.text === 'string') entries.set(repositoryKey(args), receipt.text)
      continue
    }
    const candidates = checkpoints.all(owner, start, time) as unknown as Checkpoint[]
    for (const version of candidates) {
      if (identifies(version, args, receipt, () => prior.get(owner, version.id, version.row)?.html as string | undefined,
        entries.get(repositoryKey(args)))) projects.add(version.id)
    }
  }
  // A native chat that edited multiple apps cannot be offered as one app's private history.
  if (projects.size === 1) return { id: [...projects][0]!, activeAt }
}

export class FactoryConversations {
  private scanning = Promise.resolve()
  constructor(private db: DatabaseSync, private sessions: string, private checkOwner: (owner: string) => void) {
    // CREATE ... AS SELECT enrolls only the immutable versions that already
    // existed at upgrade. On a fresh install the table starts and stays empty.
    db.exec(`CREATE TABLE IF NOT EXISTS project_conversations(
      sessionId TEXT PRIMARY KEY, owner TEXT NOT NULL, id TEXT NOT NULL, activeAt INTEGER NOT NULL, confirmed INTEGER NOT NULL,
      draftActiveAt INTEGER, publishedActiveAt INTEGER);
      CREATE INDEX IF NOT EXISTS project_conversations_activity ON project_conversations(owner,id,activeAt DESC);
      CREATE TABLE IF NOT EXISTS project_conversation_scans(
        owner TEXT NOT NULL, sessionId TEXT NOT NULL, directory TEXT NOT NULL, signature TEXT NOT NULL, PRIMARY KEY(owner,sessionId));
      CREATE INDEX IF NOT EXISTS factory_dialog_checkpoint_time ON versions(owner,createdAt) WHERE label GLOB '对话修改 · *';
      CREATE TABLE IF NOT EXISTS legacy_factory_conversation_versions AS
        SELECT owner,id,versionId FROM versions WHERE label GLOB '对话修改 · *';
      CREATE UNIQUE INDEX IF NOT EXISTS legacy_factory_conversation_version ON legacy_factory_conversation_versions(owner,id,versionId)`)
    this.migrateConversationScopes()
    if(!db.prepare("SELECT 1 FROM pragma_table_info('project_conversations') WHERE name='lastView'").get())
      db.exec('ALTER TABLE project_conversations ADD COLUMN lastView TEXT')
  }

  location(owner:string,sessionId:unknown):FactoryConversationLocation|undefined {
    if(!isSessionId(sessionId))return
    return this.db.prepare(`SELECT c.id AS projectId,CASE
      WHEN p.id IS NULL THEN 'run'
      WHEN c.lastView IS NOT NULL THEN c.lastView
      WHEN c.publishedActiveAt IS NOT NULL AND c.publishedActiveAt>=COALESCE(c.draftActiveAt,0) THEN 'run'
      WHEN json_extract(p.payload,'$.html')<>'' THEN 'preview' ELSE 'board' END AS view
      FROM project_conversations c LEFT JOIN projects p ON c.owner=p.owner AND c.id=p.id
      WHERE c.owner=? AND c.sessionId=? AND (p.id IS NOT NULL OR (c.id IN (?,?) AND c.publishedActiveAt IS NOT NULL))`)
      .get(owner,sessionId,troyAppId,digitalEfundAppId) as FactoryConversationLocation|undefined
  }
  rememberView(owner:string,id:string,value:unknown) {
    const {sessionId,view}=object(value)??{}
    if(!isSessionId(sessionId) || (view!=='home' && view!=='board' && view!=='preview' && view!=='run'))return
    this.db.prepare('UPDATE project_conversations SET lastView=? WHERE owner=? AND id=? AND sessionId=?')
      .run(view,owner,id,sessionId)
  }

  private migrateConversationScopes() {
    if (this.db.prepare("SELECT 1 FROM pragma_table_info('project_conversations') WHERE name='draftActiveAt'").get()) return
    this.db.exec('BEGIN IMMEDIATE')
    try {
      // Legacy rows kept their first insertion order but only their latest
      // activity time. Before a release, every association was for editing.
      // Keep the original binding even when that conversation was used again.
      this.db.exec(`ALTER TABLE project_conversations ADD COLUMN draftActiveAt INTEGER;
        ALTER TABLE project_conversations ADD COLUMN publishedActiveAt INTEGER;
        WITH first_release AS (
          SELECT owner,id,MIN(createdAt) AS time FROM versions
          WHERE json_extract(payload,'$.releaseNumber') IS NOT NULL GROUP BY owner,id
        ), first_binding AS (
          SELECT owner,id,MIN(rowid) AS original FROM project_conversations GROUP BY owner,id
        )
        UPDATE project_conversations AS c SET
          draftActiveAt=CASE WHEN c.confirmed=0 OR c.activeAt<COALESCE(r.time,9223372036854775807)
              OR c.rowid=b.original THEN c.activeAt END,
          publishedActiveAt=CASE WHEN c.confirmed=1 AND c.activeAt>=r.time THEN c.activeAt END
        FROM first_binding b LEFT JOIN first_release r USING(owner,id)
        WHERE c.owner=b.owner AND c.id=b.id;`)
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  bind(owner: string, id: string, value: unknown) {
    const input=object(value)
    const sessionId=input ? input.sessionId : value
    const scope=input ? input.scope : 'draft'
    if (!isSessionId(sessionId) || !isConversationScope(scope)) throw Error('应用对话无效。')
    const column=scope==='draft'?'draftActiveAt':'publishedActiveAt'
    const result = this.db.prepare(`WITH selected(time) AS (
        SELECT MAX(?,COALESCE(MAX(${column})+1,0)) FROM project_conversations WHERE owner=? AND id=?
      )
      INSERT INTO project_conversations(sessionId,owner,id,activeAt,confirmed,${column})
      SELECT ?,?,?,selected.time,1,selected.time FROM selected
      WHERE ? OR EXISTS (SELECT 1 FROM projects WHERE owner=? AND id=?)
      ON CONFLICT(sessionId) DO UPDATE SET activeAt=MAX(project_conversations.activeAt,excluded.activeAt),
        confirmed=1,${column}=excluded.${column}
      WHERE project_conversations.owner=excluded.owner AND project_conversations.id=excluded.id`)
      .run(Date.now(), owner, id, sessionId, owner, id, Number((id === troyAppId || id === digitalEfundAppId) && scope === 'published'), owner, id)
    if (!result.changes) throw Error('项目已删除或此对话已属于其他应用。')
  }
  async list(owner: string, id: string, value: unknown) {
    const input=object(value)
    const visibleIds=input ? input.visibleIds : value
    const scope=input ? input.scope : 'draft'
    if (!Array.isArray(visibleIds) || !isConversationScope(scope)) throw Error('应用对话列表无效。')
    const visible = new Set(visibleIds.filter(isSessionId))
    if (!visible.size) return []
    const hasLegacy = this.db.prepare('SELECT 1 FROM legacy_factory_conversation_versions WHERE owner=? AND id=? LIMIT 1')
      .get(owner, id)
    if (hasLegacy) {
      const scan = this.scanning.then(() => this.recover(owner, visible))
      this.scanning = scan.catch(() => {})
      await scan
    }
    this.checkOwner(owner)
    const sql=scope==='draft'
      ? 'SELECT sessionId FROM project_conversations WHERE owner=? AND id=? AND draftActiveAt IS NOT NULL ORDER BY draftActiveAt DESC, sessionId'
      : id===troyAppId || id===digitalEfundAppId
      ? 'SELECT sessionId FROM project_conversations WHERE owner=? AND id=? AND publishedActiveAt IS NOT NULL ORDER BY publishedActiveAt DESC, sessionId'
      : 'SELECT sessionId FROM project_conversations WHERE owner=? AND id=? ORDER BY publishedActiveAt IS NULL, COALESCE(publishedActiveAt,draftActiveAt) DESC, sessionId'
    return this.db.prepare(sql).all(owner, id).map(row => String(row.sessionId)).filter(sessionId => visible.has(sessionId))
  }
  private async recover(owner: string, visible: Set<string>) {
    this.checkOwner(owner)
    const candidates = new Set(visible)
    const ids = JSON.stringify([...visible])
    for (const row of this.db.prepare(`SELECT sessionId FROM project_conversations WHERE (confirmed=1 OR owner<>?)
      AND sessionId IN (SELECT value FROM json_each(?))`).all(owner, ids)) candidates.delete(String(row.sessionId))
    if (!candidates.size) return
    const previous = new Map(this.db.prepare(`SELECT sessionId,directory,signature FROM project_conversation_scans
      WHERE owner=? AND sessionId IN (SELECT value FROM json_each(?))`).all(owner, ids)
      .map(row => [String(row.sessionId), { directory: String(row.directory), signature: String(row.signature) }]))
    const directories = new Map<string, string>()
    for (const sessionId of candidates) {
      const known = previous.get(sessionId)
      if (known) directories.set(sessionId, known.directory)
    }
    if (directories.size < candidates.size) {
      // Only enumerate partition names for unlocated visible IDs. No archived
      // partitions, nested worktrees, symlinks, or other sessions' logs are read.
      for (const bucket of await readdir(this.sessions, { withFileTypes: true }).catch(() => [])) {
        if (!bucket.isDirectory() || bucket.name.startsWith('.')) continue
        const path = join(this.sessions, bucket.name)
        for (const entry of await readdir(path, { withFileTypes: true }).catch(() => [])) {
          if (entry.isDirectory() && candidates.has(entry.name)) directories.set(entry.name, bucket.name)
        }
      }
    }
    for (const [sessionId, bucket] of directories) {
      this.checkOwner(owner)
      const partition = join(this.sessions, bucket)
      if (basename(bucket) !== bucket || bucket.startsWith('.') || !(await lstat(partition).catch(() => undefined))?.isDirectory()) continue
      const directory = join(partition, sessionId)
      if (!(await lstat(directory).catch(() => undefined))?.isDirectory()) continue
      for (const name of fileNames) {
        const path = join(directory, name)
        const stat = await lstat(path).catch(() => undefined)
        if (!stat?.isFile()) continue
        const signature = JSON.stringify([1, bucket, name, stat.size, stat.mtimeMs])
        if (previous.get(sessionId)?.signature === signature || stat.size > historyLimit) break
        this.checkOwner(owner)
        const bytes = await readFile(path).catch(() => undefined)
        if (!bytes || bytes.length !== stat.size) break
        this.checkOwner(owner)
        let match: ReturnType<typeof recoverLog>
        try { match = recoverLog(this.db, owner, sessionId, logLines(bytes, name.endsWith('.zstd'), historyLimit)) }
        catch { break } // An active native writer may have only flushed part of a frame.
        this.db.exec('BEGIN IMMEDIATE')
        try {
          this.db.prepare('DELETE FROM project_conversations WHERE owner=? AND sessionId=? AND confirmed=0').run(owner, sessionId)
          if (match) this.db.prepare(`INSERT OR IGNORE INTO project_conversations(sessionId,owner,id,activeAt,confirmed,draftActiveAt)
            SELECT ?,owner,id,?,0,? FROM projects WHERE owner=? AND id=?`).run(sessionId, match.activeAt, match.activeAt, owner, match.id)
          this.db.prepare('INSERT OR REPLACE INTO project_conversation_scans(owner,sessionId,directory,signature) VALUES(?,?,?,?)')
            .run(owner, sessionId, bucket, signature)
          this.db.exec('COMMIT')
        } catch (error) { this.db.exec('ROLLBACK'); throw error }
        break
      }
    }
  }
}
