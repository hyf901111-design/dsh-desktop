import { officeRoom, type OfficeRoom } from '../../packages/digital-efund/tools/seating.mjs'
import type { OfficeArchive } from '../shared/digital-office'
import type { DatabaseSync } from 'node:sqlite'
import { audioUpdate, voicePreference, type TwinAudio } from '../shared/twin-voice'
import { digitalEfundAppId } from '../shared/builtin-workspace-apps'
import { OfficeDrafts, type OfficeDraftRecord } from '../shared/digital-office-drafts'
import type { DigitalOfficeRow } from '../../scripts/lib/digital-office-sidebar.mjs'
import { Notice } from '../../packages/digital-efund/tools/ework.mjs'
import type { SavedOfficeJob } from '../../packages/digital-efund/tools/tasks.mjs'

const valid = /^session-[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i
const missing = () => new Notice('当前会话尚未关联易方达小镇，请重新打开。', 409)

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

      -- Old sessions could contain several scenes. Retain the native binding
      -- and original payloads without assigning them to a guessed venue.
      CREATE TABLE IF NOT EXISTS digital_office_venue_sessions(
        sessionId TEXT NOT NULL, venue TEXT NOT NULL, title TEXT, team INTEGER NOT NULL DEFAULT 0,
        updatedAt INTEGER NOT NULL, draft TEXT, PRIMARY KEY(sessionId,venue));
      CREATE TABLE IF NOT EXISTS digital_office_venue_jobs(
        sessionId TEXT NOT NULL, venue TEXT NOT NULL, jobId TEXT NOT NULL, payload TEXT NOT NULL, cursor INTEGER,
        active INTEGER NOT NULL, PRIMARY KEY(sessionId,venue,jobId));
      CREATE INDEX IF NOT EXISTS digital_office_venue_active ON digital_office_venue_jobs(sessionId,venue,active);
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
  // A new session may still be on the map, before the first venue attaches.
  // Check its published binding and every room, including pre-venue history,
  // in one read. The visible room's title alone cannot establish emptiness.
  isUnused(owner: string, id: unknown) {
    if (!owner || typeof id !== 'string' || !valid.test(id)) return false
    return !!this.db.prepare(`SELECT 1 FROM project_conversations c
      WHERE c.owner=? AND c.id=? AND c.sessionId=? AND c.publishedActiveAt IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM digital_office_sessions s WHERE s.sessionId=c.sessionId
          AND (s.owner<>c.owner OR s.title IS NOT NULL OR s.draft IS NOT NULL OR s.team<>0))
        AND NOT EXISTS (SELECT 1 FROM digital_office_venue_sessions v WHERE v.sessionId=c.sessionId
          AND (v.title IS NOT NULL OR v.draft IS NOT NULL OR v.team<>0))
        AND NOT EXISTS (SELECT 1 FROM digital_office_jobs j WHERE j.sessionId=c.sessionId)
        AND NOT EXISTS (SELECT 1 FROM digital_office_venue_jobs j WHERE j.sessionId=c.sessionId)`)
      .get(owner,digitalEfundAppId,id)
  }
  // A native conversation spans the town. Pick the first room that actually
  // received a message, never the most recently visited (possibly empty) room.
  // Only the host consumes this index. The projector still uses list() below.
  sidebar(owner: string, org: string | undefined, venue: OfficeRoom): DigitalOfficeRow[] {
    const rows = this.db.prepare(`SELECT s.sessionId AS id,
      COALESCE((SELECT t.title FROM digital_office_venue_sessions t
        WHERE t.sessionId=s.sessionId AND trim(t.title)<>''
          AND (t.venue NOT LIKE 'theater%' OR t.venue=?)
        ORDER BY (SELECT min(j.rowid) FROM digital_office_venue_jobs j
          WHERE j.sessionId=t.sessionId AND j.venue=t.venue) ASC NULLS LAST, t.venue LIMIT 1),'新会话') AS title,
      max(CASE WHEN v.title IS NOT NULL OR v.draft IS NOT NULL THEN v.updatedAt ELSE s.updatedAt END) AS updatedAt,
      CASE WHEN EXISTS(SELECT 1 FROM digital_office_venue_jobs j WHERE j.sessionId=s.sessionId AND j.venue=? AND j.active=1)
        THEN '可继续' WHEN max(v.venue=? AND v.draft IS NOT NULL) THEN '草稿' END AS status
      FROM digital_office_sessions s JOIN project_conversations c USING(owner,sessionId)
      JOIN digital_office_venue_sessions v USING(sessionId)
      WHERE s.owner=? AND (? IS NULL OR s.org=?) AND c.id=? AND c.publishedActiveAt IS NOT NULL
      GROUP BY s.sessionId ORDER BY updatedAt DESC,s.sessionId`)
      .all(venue,venue,venue,owner,org ?? null,org ?? null,digitalEfundAppId)
    return rows.map(row => ({id:String(row.id), title:String(row.title), updatedAt:Number(row.updatedAt),
      ...(row.status && {status:String(row.status)})}))
  }
  list(owner: string, org: string | undefined, venue: OfficeRoom, groupOnly = false): DigitalOfficeRow[] {
    const rows = this.db.prepare(`SELECT s.sessionId AS id, COALESCE(v.title,'新会话') AS title, v.updatedAt,
      CASE WHEN EXISTS(SELECT 1 FROM digital_office_venue_jobs WHERE sessionId=s.sessionId AND venue=v.venue AND active=1)
        THEN '可继续' WHEN v.draft IS NOT NULL THEN '草稿' END AS status
      FROM digital_office_sessions s JOIN project_conversations c USING(owner,sessionId)
      JOIN digital_office_venue_sessions v USING(sessionId)
      WHERE s.owner=? AND (? IS NULL OR s.org=?) AND c.id=? AND c.publishedActiveAt IS NOT NULL
        AND v.venue=? AND (?=0 OR v.team=1)
      ORDER BY v.updatedAt DESC`).all(owner,org ?? null,org ?? null,digitalEfundAppId,venue,Number(groupOnly))
    return rows.map(row => ({id:String(row.id), title:String(row.title), updatedAt:Number(row.updatedAt),
      ...(row.status && {status:String(row.status)})}))
  }
  private legacyRows(owner: string, org: string, firstOnly: boolean) {
    return this.db.prepare(`SELECT s.sessionId, s.title, s.updatedAt, s.draft
      FROM digital_office_sessions s JOIN project_conversations c USING(owner,sessionId)
      WHERE s.owner=? AND s.org=? AND c.id=? AND c.publishedActiveAt IS NOT NULL
        AND (s.draft IS NOT NULL OR EXISTS (SELECT 1 FROM digital_office_jobs j WHERE j.sessionId=s.sessionId))
      ORDER BY s.updatedAt DESC LIMIT ?`).all(owner,org,digitalEfundAppId,firstOnly ? 1 : -1)
  }
  hasLegacy(owner: string, org: string) {
    return this.legacyRows(owner,org,true).length > 0
  }
  archive(owner: string, org: string): OfficeArchive {
    const jobs = this.db.prepare('SELECT payload FROM digital_office_jobs WHERE sessionId=? ORDER BY rowid')
    return this.legacyRows(owner,org,false).map(row => {
      const lines: OfficeArchive[number]['lines'] = []
      function add(label: string, text: unknown) {
        if (typeof text === 'string' && text.trim()) lines.push({label,text})
      }
      for (const entry of jobs.all(row.sessionId!)) {
        const job = JSON.parse(String(entry.payload))
        add('我', job.text)
        for (const turn of [...(job.past ?? []),job]) {
          for (const part of [...(turn.discussion ?? []),...(turn.parts ?? [])]) {
            add(part.agent?.name || '分身',part.answer)
            add(part.agent?.owner || '本人补充',part.ownerReply)
          }
          add('会议要点',turn.minutes)
          add('协作成果',turn.summary)
        }
        for (const note of job.interventions ?? []) add('补充',note.text)
      }
      if (row.draft) {
        const draft: OfficeDraftRecord = JSON.parse(String(row.draft))
        for (const [,text] of draft.texts) add('未发送的草稿',text)
        add('未发送的补充',draft.note?.text)
      }
      return { title:String(row.title || '旧版会话'), updatedAt:Number(row.updatedAt), lines }
    })
  }
  bind(owner: string, org: string, id: unknown, venue: OfficeRoom) {
    if (typeof id !== 'string' || !valid.test(id) || !org) throw missing()
    const row = this.db.prepare(`SELECT s.org, v.venue FROM project_conversations c
      LEFT JOIN digital_office_sessions s USING(owner,sessionId)
      LEFT JOIN digital_office_venue_sessions v ON v.sessionId=s.sessionId AND v.venue=?
      WHERE c.owner=? AND c.id=? AND c.sessionId=? AND c.publishedActiveAt IS NOT NULL`)
      .get(venue,owner,digitalEfundAppId,id)
    if (!row || row.org !== null && row.org !== org) throw missing()
    if (row.venue === venue) return id
    if (row.org === null)
      this.db.prepare('INSERT INTO digital_office_sessions(owner,org,sessionId,updatedAt) VALUES(?,?,?,?)')
        .run(owner,org,id,Date.now())
    this.db.prepare(`INSERT INTO digital_office_venue_sessions(sessionId,venue,updatedAt) VALUES(?,?,?)
      ON CONFLICT(sessionId,venue) DO NOTHING`).run(id,venue,Date.now())
    return id
  }
  draft(owner:string, org:string, id:string, venue:OfficeRoom): OfficeDraftRecord {
    const row = this.db.prepare(`SELECT v.draft,v.updatedAt FROM digital_office_venue_sessions v
      JOIN digital_office_sessions s USING(sessionId) WHERE s.owner=? AND s.org=? AND s.sessionId=? AND v.venue=?`)
      .get(owner,org,id,venue)
    if (!row) throw missing()
    return { ...(row.draft ? JSON.parse(String(row.draft)) : { texts:[] }), updatedAt:Number(row.updatedAt) }
  }
  write(owner:string, org:string, id:string, venue:OfficeRoom, data:unknown, roster:{version:string;agents:unknown[]}) {
    if (!data || !Array.isArray((data as OfficeDraftRecord).texts)) throw new Notice('草稿格式无效。')
    const draft = new OfficeDrafts()
    draft.bind({...roster, savedDraft:data},true)
    const result = this.db.prepare(`UPDATE digital_office_venue_sessions SET draft=?,updatedAt=max(updatedAt,?)
      WHERE sessionId IN (SELECT sessionId FROM digital_office_sessions WHERE owner=? AND org=? AND sessionId=?) AND venue=?`)
      .run(draft.hasDraft ? JSON.stringify(draft.record()) : null,Date.now(),owner,org,id,venue)
    if (!result.changes) throw missing()
  }
  history(owner:string, org:string, id:string, venue:OfficeRoom): SavedOfficeJob[] {
    return this.db.prepare(`SELECT j.payload, j.cursor FROM digital_office_venue_jobs j
      JOIN digital_office_sessions s USING(sessionId) WHERE s.owner=? AND s.org=? AND s.sessionId=? AND j.venue=?
      ORDER BY j.rowid`).all(owner,org,id,venue).map(row => ({
        job:JSON.parse(String(row.payload)), cursor:row.cursor == null ? undefined : Number(row.cursor)
      }))
  }
  // Only the main-process engine owns this writer. No model credentials,
  // sign-in generations, draft plans or approvals are stored with jobs.
  checkpoint(owner:string, org:string, {job,cursor,submitted}:SavedOfficeJob, active:boolean) {
    const {version:_, offered:_offered, ...value} = job
    const { officeSession:id } = job
    const venue = officeRoom(job.venue,job.theaterOrg)
    const team = job.target === '*'
    const title = job.intent === 'delegate' ? '给我的分身的任务' : team ? job.text.replace(/\s+/g,' ').trim().slice(0,48)
      : '与' + job.parts[0]!.agent.name + '的对话'
    const when = Math.max(job.created,job.assignedAt ?? 0,job.reportedAt ?? 0,job.interventions?.at(-1)?.at ?? 0,
      ...[...job.parts,...(job.discussion ?? [])].map(part=>part.answeredAt ?? 0))
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const saved = this.db.prepare(`UPDATE digital_office_venue_sessions SET
        title=CASE WHEN title IS NULL OR (team=0 AND ?=1) THEN ? ELSE title END,
        team=max(team,?), updatedAt=max(updatedAt,?)
        WHERE sessionId IN (SELECT sessionId FROM digital_office_sessions WHERE owner=? AND org=? AND sessionId=?) AND venue=?`)
        .run(Number(team),title,Number(team),when,owner,org,id,venue)
      if (!saved.changes) throw missing()
      if (submitted) {
        // Receipt and matching draft removal are one transaction, including
        // when the window closes before the IPC response comes back.
        const draft = this.draft(owner,org,id,venue)
        if (submitted === 'message') {
          const target = job.source === 'broadcast' ? '@broadcast' : job.source === 'self' ? job.parts[0]?.agent.id : job.target
          draft.texts = draft.texts.filter(([key,text]) => key !== target || text.trim() !== job.text ||
            (key === '*' && draft.group && JSON.stringify(draft.group) !== JSON.stringify(job.parts.map(p=>p.agent.id))))
          if (!draft.texts.some(([key]) => key === '*')) delete draft.group
        } else if (draft.note?.id === job.id && draft.note.revision < (job.interventions?.length ?? 0))
          delete draft.note
        const value = draft.texts.length || draft.note ? JSON.stringify(draft) : null
        this.db.prepare('UPDATE digital_office_venue_sessions SET draft=? WHERE sessionId=? AND venue=?').run(value,id,venue)
      }
      this.db.prepare(`INSERT INTO digital_office_venue_jobs(sessionId,venue,jobId,payload,cursor,active) VALUES(?,?,?,?,?,?)
        ON CONFLICT(sessionId,venue,jobId) DO UPDATE SET payload=excluded.payload,cursor=excluded.cursor,active=excluded.active`)
        .run(id,venue,job.id,JSON.stringify(value),cursor ?? null, Number(active))
      this.db.exec('COMMIT')
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
}
