const uploadLifetime = 7 * 24 * 60 * 60 * 1000
const liveAssistant = `(?2 = 'athena:personal' OR EXISTS (
  SELECT 1 FROM yigoutong_assistant_sync
  WHERE user_id = ?1 AND kind = 'profile' AND assistant_id = ?2 AND payload IS NOT NULL
))`
const memoryHead = `FROM yigoutong_assistant_sync WHERE user_id = ?1 AND kind = 'memory' AND assistant_id = ?2`
const headRevision = `COALESCE((SELECT revision ${memoryHead}), 0)`
const stageAllowed = `${liveAssistant} AND ${headRevision} = ?4 AND (SELECT json_extract(payload, '$.uploadId') ${memoryHead}) IS NOT ?3`

export function isAssistantMemoryManifest(value) {
  return typeof value?.uploadId === 'string' && Number.isSafeInteger(value.parts) && value.parts > 0
}

export async function loadAssistantMemoryPage(db, userId, assistantId, part, revision) {
  const row = await db.prepare(`
    SELECT h.revision, h.payload, u.enabled, p.records
    FROM yigoutong_assistant_sync h
    LEFT JOIN yigoutong_assistant_memory_uploads u
      ON u.user_id = h.user_id AND u.assistant_id = h.assistant_id AND u.upload_id = json_extract(h.payload, '$.uploadId')
    LEFT JOIN yigoutong_assistant_memory_pages p
      ON p.user_id = u.user_id AND p.assistant_id = u.assistant_id AND p.upload_id = u.upload_id AND p.part = ?3
    WHERE h.user_id = ?1 AND h.kind = 'memory' AND h.assistant_id = ?2
  `).bind(userId, assistantId, part).first()
  if (revision !== undefined && row?.revision !== revision) return { conflict: true }
  if (!row) return
  const saved = JSON.parse(row.payload)
  if (!isAssistantMemoryManifest(saved)) {
    if (!part) return { revision: row.revision, value: saved, nextPart: null }
    return
  }
  if (part >= saved.parts) return
  if (row.records === null) throw Error('Missing committed assistant memory page')
  return {
    revision: row.revision, value: { enabled: Boolean(row.enabled), records: JSON.parse(row.records) },
    nextPart: part + 1 < saved.parts ? part + 1 : null
  }
}

export async function stageAssistantMemoryPage(db, userId, { assistantId, uploadId, part }, revision, value, now) {
  const args = [userId, assistantId, uploadId, revision, Number(value.enabled), now + uploadLifetime]
  const [, , saved] = await db.batch([
    db.prepare(`
      DELETE FROM yigoutong_assistant_memory_uploads
      WHERE user_id = ? AND assistant_id = ? AND expires_at <= ?
    `).bind(userId, assistantId, now),
    db.prepare(`
      INSERT INTO yigoutong_assistant_memory_uploads (user_id, assistant_id, upload_id, base_revision, enabled, expires_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ${stageAllowed}
      ON CONFLICT (user_id, assistant_id, upload_id) DO UPDATE SET expires_at = excluded.expires_at
      WHERE base_revision = excluded.base_revision AND enabled = excluded.enabled AND expires_at IS NOT NULL
    `).bind(...args),
    db.prepare(`
      INSERT INTO yigoutong_assistant_memory_pages (user_id, assistant_id, upload_id, part, records)
      SELECT ?1, ?2, ?3, ?7, ?8
      WHERE ${stageAllowed} AND EXISTS (
        SELECT 1 FROM yigoutong_assistant_memory_uploads
        WHERE user_id = ?1 AND assistant_id = ?2 AND upload_id = ?3
          AND base_revision = ?4 AND enabled = ?5 AND expires_at = ?6
      )
      ON CONFLICT (user_id, assistant_id, upload_id, part) DO UPDATE SET records = excluded.records
      WHERE records = excluded.records
      RETURNING part
    `).bind(...args, part, JSON.stringify(value.records))
  ])
  return saved.results[0]
}

export async function commitAssistantMemoryUpload(db, userId, assistantId, { uploadId, revision, parts }, now) {
  const [, head] = await db.batch([
    db.prepare(`
      INSERT INTO yigoutong_assistant_sync (user_id, kind, assistant_id, revision, payload)
      SELECT ?1, 'memory', ?2, ?4 + 1, json_object('uploadId', ?3, 'parts', ?5)
      WHERE ${stageAllowed} AND EXISTS (
        SELECT 1 FROM yigoutong_assistant_memory_uploads
        WHERE user_id = ?1 AND assistant_id = ?2 AND upload_id = ?3 AND base_revision = ?4 AND expires_at > ?6
      ) AND EXISTS (
        SELECT 1 FROM yigoutong_assistant_memory_pages
        WHERE user_id = ?1 AND assistant_id = ?2 AND upload_id = ?3
        GROUP BY upload_id HAVING COUNT(*) = ?5 AND MIN(part) = 0 AND MAX(part) = ?5 - 1
      )
      ON CONFLICT (user_id, kind, assistant_id) DO UPDATE SET revision = excluded.revision, payload = excluded.payload
      WHERE revision = ?4
    `).bind(userId, assistantId, uploadId, revision, parts, now),
    db.prepare(`
      SELECT ${liveAssistant} AS available, ${headRevision} AS revision,
        (SELECT json_extract(payload, '$.uploadId') ${memoryHead}) AS uploadId,
        (SELECT json_extract(payload, '$.parts') ${memoryHead}) AS parts
    `).bind(userId, assistantId)
  ])
  const current = head.results[0]
  // A lost commit response can be retried while that exact upload is current.
  if (current.revision === revision + 1 && current.uploadId === uploadId && current.parts === parts)
    return { revision: current.revision }
  if (!current.available || current.revision !== revision) return { conflict: true }
  return { incomplete: true }
}

export function pruneExpiredAssistantMemoryUploads(db, now) {
  return db.prepare(`
    DELETE FROM yigoutong_assistant_memory_uploads WHERE (user_id, assistant_id, upload_id) IN (
      SELECT user_id, assistant_id, upload_id FROM yigoutong_assistant_memory_uploads
      WHERE expires_at <= ? ORDER BY expires_at LIMIT 100
    )
  `).bind(now).run()
}
