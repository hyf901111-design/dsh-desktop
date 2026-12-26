import type { DatabaseSync } from 'node:sqlite'
import { audioUpdate, voicePreference, type TwinAudio } from '../shared/twin-voice'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import { OfficeDrafts, type OfficeDraftRecord } from '../shared/digital-office-drafts'
import type { DigitalOfficeRow } from '../../scripts/lib/digital-office-sidebar.mjs'
import { Notice } from '../../packages/digital-efund/tools/ework.mjs'
import type { SavedOfficeJob } from '../../packages/digital-efund/tools/tasks.mjs'

const valid = /^session-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const missing = () => new Notice('当前会话尚未关联数字易方达，请重新打开。', 409)

// Share the app factory's WAL and its native project/session bindings. The
// public app-storage API cannot enumerate or modify these private records.
export class DigitalOfficeStore {
  constructor(private readonly db: DatabaseSync) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS digital_twin_audio(
        owner TEXT PRIMARY KEY, voice TEXT NOT NULL DEFAULT 'auto', readAloud INTEGER NOT NULL DEFAULT 1);
      CREATE TABLE IF NOT EXISTS digital_office_sessions(
        owner TEXT NOT NULL, org TEXT NOT NULL, sessionId TEXT PRIMARY KEY,
        title TEXT, team INTEGER NOT NULL DEFAULT 0, updatedAt INTEGER NOT NULL,
        draft TEXT);
      CREATE INDEX IF NOT EXISTS digital_office_rows ON digital_office_sessions(owner,updatedAt DESC);
      CREATE TABLE IF NOT EXISTS digital_office_jobs(
        sessionId TEXT NOT NULL, jobId TEXT NOT NULL, payload TEXT NOT NULL, cursor INTEGER,
        active INTEGER NOT NULL, PRIMARY KEY(sessionId,jobId));
      CREATE INDEX IF NOT EXISTS digital_office_active ON digital_office_jobs(sessionId,active);
    `)
  }
  audio(owner: string, change?: unknown): TwinAudio | null {
    if (!owner) return null
    if (change !== undefined) {
      const update = audioUpdate(change)
      if (!update) return null
      if ('voice' in update)
        this.db.prepare('INSERT INTO digital_twin_audio(owner,voice) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET voice=excluded.voice')
          .run(owner, update.voice)
      else
        this.db.prepare('INSERT INTO digital_twin_audio(owner,readAloud) VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET readAloud=excluded.readAloud')
          .run(owner, Number(update.readAloud))
    }
    const row = this.db.prepare('SELECT voice,readAloud FROM digital_twin_audio WHERE owner=?').get(owner)
    return { voice: voicePreference(row?.voice), readAloud: row?.readAloud !== 0 }
  }
  projectionScope(owner: string, sessionId: string) {
    const row = this.db.prepare('SELECT org FROM digital_office_sessions WHERE owner=? AND sessionId=?').get(owner, sessionId)
    if (typeof row?.org === 'string') return row.org
  }
  list(owner: string, org?: string, groupOnly = false): DigitalOfficeRow[] {
    const rows = this.db.prepare(`SELECT s.sessionId AS id, COALESCE(s.title,'新会话') AS title, s.updatedAt,
      CASE WHEN EXISTS(SELECT 1 FROM digital_office_jobs WHERE sessionId=s.sessionId AND active=1)
        THEN '可继续' WHEN s.draft IS NOT NULL THEN '草稿' END AS status
      FROM digital_office_sessions s JOIN project_conversations c USING(owner,sessionId)
      WHERE s.owner=? AND (? IS NULL OR s.org=?) AND c.id=? AND c.publishedActiveAt IS NOT NULL
        AND (?=0 OR s.team=1)
      ORDER BY s.updatedAt DESC`).all(owner,org ?? null,org ?? null,digitalEfundAppId,Number(groupOnly))
    return rows.map(row => ({id:String(row.id), title:String(row.title), updatedAt:Number(row.updatedAt),
      ...(row.status && {status:String(row.status)})}))
  }
  bind(owner: string, org: string, id: unknown) {
    if (typeof id !== 'string' || !valid.test(id) || !org) throw missing()
    const row = this.db.prepare(`SELECT s.org FROM project_conversations c
      LEFT JOIN digital_office_sessions s USING(owner,sessionId)
      WHERE c.owner=? AND c.id=? AND c.sessionId=? AND c.publishedActiveAt IS NOT NULL`)
      .get(owner,digitalEfundAppId,id)
    if (!row || row.org !== null && row.org !== org) throw missing()
    if (row.org === null)
      this.db.prepare('INSERT INTO digital_office_sessions(owner,org,sessionId,updatedAt) VALUES(?,?,?,?)')
        .run(owner,org,id,Date.now())
    return id
  }
  draft(owner:string, org:string, id:string): OfficeDraftRecord {
    const row = this.db.prepare('SELECT draft,updatedAt FROM digital_office_sessions WHERE owner=? AND org=? AND sessionId=?')
      .get(owner,org,id)
    if (!row) throw missing()
    return { ...(row.draft ? JSON.parse(String(row.draft)) : { texts:[] }), updatedAt:Number(row.updatedAt) }
  }
  write(owner:string, org:string, id:string, data:unknown, roster:{version:string;agents:unknown[]}) {
    if (!data || !Array.isArray((data as OfficeDraftRecord).texts)) throw new Notice('草稿格式无效。')
    const draft = new OfficeDrafts()
    draft.bind({...roster, savedDraft:data},true)
    const result = this.db.prepare(`UPDATE digital_office_sessions SET draft=?,updatedAt=max(updatedAt,?)
      WHERE owner=? AND org=? AND sessionId=?`)
      .run(draft.hasDraft ? JSON.stringify(draft.record()) : null,Date.now(),owner,org,id)
    if (!result.changes) throw missing()
  }
  history(owner:string, org:string, id:string): SavedOfficeJob[] {
    return this.db.prepare(`SELECT j.payload, j.cursor FROM digital_office_jobs j
      JOIN digital_office_sessions s USING(sessionId) WHERE s.owner=? AND s.org=? AND s.sessionId=?
      ORDER BY j.rowid`).all(owner,org,id).map(row => ({
        job:JSON.parse(String(row.payload)), cursor:row.cursor == null ? undefined : Number(row.cursor)
      }))
  }
  // Only the main-process engine owns this writer. No model credentials,
  // sign-in generations, draft plans or approvals are stored with jobs.
  checkpoint(owner:string, org:string, {job,cursor,submitted}:SavedOfficeJob, active:boolean) {
    const {version:_, offered:_offered, ...value} = job
    const id = job.officeSession
    const team = job.target === '*'
    const title = job.intent === 'delegate' ? '给我的分身的任务' : team ? job.text.replace(/\s+/g,' ').trim().slice(0,48)
      : '与' + job.parts[0]!.agent.name + '的对话'
    const when = Math.max(job.created,job.assignedAt ?? 0,job.reportedAt ?? 0,job.interventions?.at(-1)?.at ?? 0,
      ...[...job.parts,...(job.discussion ?? [])].map(part=>part.answeredAt ?? 0))
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const saved = this.db.prepare(`UPDATE digital_office_sessions SET
        title=CASE WHEN title IS NULL OR (team=0 AND ?=1) THEN ? ELSE title END,
        team=max(team,?), updatedAt=max(updatedAt,?) WHERE owner=? AND org=? AND sessionId=?`)
        .run(Number(team),title,Number(team),when,owner,org,id)
      if (!saved.changes) throw missing()
      if (submitted) {
        // Receipt and matching draft removal are one transaction, including
        // when the window closes before the IPC response comes back.
        const draft = this.draft(owner,org,id)
        if (submitted === 'message') {
          const target = job.source === 'broadcast' ? '@broadcast' : job.source === 'self' ? job.parts[0]?.agent.id : job.target
          draft.texts = draft.texts.filter(([key,text]) => key !== target || text.trim() !== job.text ||
            (key === '*' && draft.group && JSON.stringify(draft.group) !== JSON.stringify(job.parts.map(p=>p.agent.id))))
          if (!draft.texts.some(([key]) => key === '*')) delete draft.group
        } else if (draft.note?.id === job.id && draft.note.revision < (job.interventions?.length ?? 0))
          delete draft.note
        const value = draft.texts.length || draft.note ? JSON.stringify(draft) : null
        this.db.prepare('UPDATE digital_office_sessions SET draft=? WHERE sessionId=?').run(value,id)
      }
      this.db.prepare(`INSERT INTO digital_office_jobs(sessionId,jobId,payload,cursor,active) VALUES(?,?,?,?,?)
        ON CONFLICT(sessionId,jobId) DO UPDATE SET payload=excluded.payload,cursor=excluded.cursor,active=excluded.active`)
        .run(id,job.id,JSON.stringify(value),cursor ?? null, Number(active))
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
}
