import { createHash } from 'node:crypto'

const pageSize = 50
const deletedConversationPrefix = 'conversation-delete:'

function conversationFor(payload, userId) {
  return `coalesce('group:' || json_extract(${payload}, '$.roomId'),
    'direct:' || CASE WHEN json_extract(${payload}, '$.senderId') = ${userId}
    THEN json_extract(${payload}, '$.recipientId') ELSE json_extract(${payload}, '$.senderId') END)`
}

// A conversation tombstone is also a cursor entry, so one event clears every
// device's cache even when some old messages have never been downloaded.
export function accountDeletedMessage(userId, messageId, payload, createdAt) {
  return `EXISTS (
    SELECT 1 FROM yigoutong_account_history deleted WHERE deleted.user_id = ${userId} AND deleted.deleted = 1
      AND (deleted.message_id = ${messageId} OR
        (deleted.message_id = '${deletedConversationPrefix}' || ${conversationFor(payload, userId)}
         AND deleted.created_at >= ${createdAt}))
  )`
}
const allowedRoom = row => `(${row}.room_id IS NULL OR EXISTS (
  SELECT 1 FROM yigoutong_room_members seat
  JOIN yigoutong_organization_members member ON member.membership_id = seat.membership_id
  WHERE seat.room_id = ${row}.room_id AND member.user_id = ${row}.user_id
    AND seat.membership_id = ${row}.membership_id
))`

export async function readHistory(db, owner, after) {
  const { results } = await db.prepare(`
    SELECT h.seq, h.message_id AS id, h.conversation_id, h.created_at, h.deleted, h.title, h.private_payload, m.payload, m.recalled
    FROM yigoutong_account_history h LEFT JOIN yigoutong_history_messages m ON m.id = h.message_id
    WHERE h.user_id = ?1 AND h.seq > ?2 AND (h.deleted = 1 OR ${allowedRoom('h')})
    ORDER BY h.seq LIMIT ${pageSize}
  `).bind(owner, after).all()
  return results.map(row => {
    if (row.id.startsWith(deletedConversationPrefix))
      return { seq: row.seq, conversationId: row.conversation_id, before: row.created_at }
    if (row.deleted) return { id: row.id, seq: row.seq, deleted: true }
    const message = JSON.parse(row.private_payload ?? row.payload)
    if (row.recalled || message.recalled === true) {
      // Also repair old records on read. A hosted assignment with no matching
      // mention invalidates the entire page on clients predating this fix.
      message.recalled = true
      message.text = ''
      message.mentions = []
      message.attachments = []
      for (const key of ['groupAssignments', 'groupKnowledgeAssignments', 'groupContinuation', 'groupReportIds',
        'groupRunFailed', 'replyTo', 'forwarded', 'forwardedChildren', 'recallUntil']) delete message[key]
    }
    return { id: row.id, seq: row.seq, message, ...(row.title === null ? {} : { title: row.title }) }
  })
}

export async function importHistory(db, owner, message, title) {
  const [, result] = await db.batch([
    db.prepare(`
      INSERT INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, room_id, membership_id, private_payload, title)
      SELECT ?1, ?2, ?6, ?7, ?3, (SELECT membership_id FROM yigoutong_organization_members WHERE user_id = ?1),
        CASE WHEN EXISTS (SELECT 1 FROM yigoutong_send_receipts WHERE id = ?2 AND recalled_at IS NOT NULL)
          THEN json_remove(json_set(?4, '$.recalled', json('true'), '$.text', '', '$.mentions', json('[]'), '$.attachments', json('[]')), '$.replyTo', '$.forwarded', '$.forwardedChildren', '$.groupAssignments')
          ELSE ?4 END, ?5
      WHERE NOT EXISTS (SELECT 1 FROM yigoutong_history_messages WHERE id = ?2)
        AND NOT EXISTS (SELECT 1 FROM yigoutong_account_history
          WHERE user_id = ?1 AND message_id = '${deletedConversationPrefix}' || ?6 AND created_at >= ?7)
        AND (?3 IS NULL OR EXISTS (
          SELECT 1 FROM yigoutong_room_members seat JOIN yigoutong_organization_members member USING (membership_id)
          WHERE seat.room_id = ?3 AND member.user_id = ?1
        ))
      ON CONFLICT (user_id, message_id) DO NOTHING
    `).bind(owner, message.id, message.roomId ?? null, JSON.stringify(message), title, message.conversationId, message.createdAt),
    db.prepare(`
      SELECT a.value ->> '$.id' AS id
      FROM yigoutong_account_history h, json_each(h.private_payload, '$.attachments') a
      WHERE h.user_id = ?1 AND h.message_id = ?2 AND h.deleted = 0 AND ${allowedRoom('h')}
        AND NOT EXISTS (SELECT 1 FROM yigoutong_history_files f
          WHERE f.user_id = h.user_id AND f.attachment_id = a.value ->> '$.id' AND f.ready = 1)
    `).bind(owner, message.id)
  ])
  return result.results.map(row => row.id)
}

export function deleteHistory(db, owner, ids) {
  return db.prepare(`
    INSERT INTO yigoutong_account_history (user_id, message_id, deleted)
    SELECT ?1, value, 1 FROM json_each(?2) WHERE true
    ON CONFLICT (user_id, message_id) DO UPDATE SET seq = excluded.seq, deleted = 1, private_payload = NULL, title = NULL
    WHERE deleted = 0
  `).bind(owner, JSON.stringify(ids)).run()
}

export async function deleteHistoryConversation(db, owner, conversationId, before) {
  const marker = deletedConversationPrefix + conversationId
  await db.batch([
    db.prepare(`
      INSERT INTO yigoutong_account_history (user_id, message_id, conversation_id, created_at, deleted)
      VALUES (?1, ?2, ?3, ?4, 1)
      ON CONFLICT (user_id, message_id) DO UPDATE SET seq = excluded.seq, created_at = excluded.created_at
      WHERE created_at < excluded.created_at
    `).bind(owner, marker, conversationId, before),
    db.prepare(`
      DELETE FROM yigoutong_deliveries WHERE membership_id IN (
        SELECT membership_id FROM yigoutong_organization_members WHERE user_id = ?1
      ) AND EXISTS (
        SELECT 1 FROM yigoutong_mail mail WHERE mail.id = message_id
          AND mail.created_at <= ?3 AND ${conversationFor('mail.payload', '?1')} = ?2
      )
    `).bind(owner, conversationId, before),
    db.prepare(`
      DELETE FROM yigoutong_account_history
      WHERE user_id = ?1 AND conversation_id = ?2 AND created_at <= ?3 AND message_id <> ?4
    `).bind(owner, conversationId, before, marker)
  ])
}

const privateFile = `
  SELECT a.value ->> '$.name' AS name, a.value ->> '$.mime' AS mime, a.value ->> '$.size' AS size
  FROM yigoutong_account_history h, json_each(h.private_payload, '$.attachments') a
  WHERE h.user_id = ?1 AND h.message_id = ?2 AND a.value ->> '$.id' = ?3 AND h.deleted = 0 AND ${allowedRoom('h')}
`

export async function saveHistoryFile(db, bucket, owner, messageId, id, bytes, mime) {
  const file = await db.prepare(privateFile).bind(owner, messageId, id).first()
  if (!file || file.mime !== mime || file.size !== bytes.byteLength) return false
  const fingerprint = createHash('sha256').update(bytes).digest('hex')
  const key = 'history/' + createHash('sha256').update(owner + ':' + id).digest('hex')
  await db.prepare(`
    INSERT OR IGNORE INTO yigoutong_history_files
      (user_id, attachment_id, message_id, object_key, fingerprint, created_at) VALUES (?, ?, ?, ?, ?, ?)
  `).bind(owner, id, messageId, key, fingerprint, Date.now()).run()
  const reserved = await db.prepare(`SELECT fingerprint, message_id FROM yigoutong_history_files WHERE user_id = ? AND attachment_id = ?`)
    .bind(owner, id).first()
  if (reserved?.fingerprint !== fingerprint || reserved.message_id !== messageId) return false
  await bucket.put(key, bytes, { onlyIf: new Headers({ 'if-none-match': '*' }), sha256: fingerprint })
  await db.prepare(`UPDATE yigoutong_history_files SET ready = 1 WHERE object_key = ?`).bind(key).run()
  return true
}

export async function findHistoryFile(db, owner, id) {
  const saved = await db.prepare(`
    SELECT message_id, object_key FROM yigoutong_history_files WHERE user_id = ? AND attachment_id = ? AND ready = 1
  `).bind(owner, id).first()
  if (saved) {
    const file = await db.prepare(privateFile).bind(owner, saved.message_id, id).first()
    if (file) return { ...file, object_key: saved.object_key }
  }
  return db.prepare(`
    SELECT a.object_key, a.name, a.mime, a.size
    FROM yigoutong_attachments a JOIN yigoutong_history_messages m ON m.id = a.message_id AND m.recalled = 0
    JOIN yigoutong_account_history h ON h.message_id = m.id AND h.user_id = ?1 AND h.deleted = 0 AND h.private_payload IS NULL
    WHERE a.id = ?2 AND a.ready = 1 AND ${allowedRoom('h')}
  `).bind(owner, id).first()
}

const hasRoomArchive = message => `EXISTS (
  SELECT 1 FROM yigoutong_shared_room_history saved
  JOIN yigoutong_room_members seat ON seat.room_id = saved.room_id
  WHERE saved.id = ${message}
)`

export const hasArchivedAudience = message => `(EXISTS (
  SELECT 1 FROM yigoutong_history_messages m JOIN yigoutong_account_history h ON h.message_id = m.id
  WHERE m.id = ${message} AND m.recalled = 0 AND h.deleted = 0 AND h.private_payload IS NULL AND ${allowedRoom('h')}
) OR EXISTS (
  SELECT 1 FROM yigoutong_history_messages m WHERE m.id = ${message} AND m.recalled = 0 AND ${hasRoomArchive('m.id')}
))`

export async function removeUnusedHistory(db, bucket, now) {
  const { results } = await db.prepare(`
    SELECT f.object_key FROM yigoutong_history_files f
    LEFT JOIN yigoutong_account_history h ON h.user_id = f.user_id AND h.message_id = f.message_id
    WHERE f.created_at <= ? AND (h.seq IS NULL OR h.deleted = 1 OR
      NOT EXISTS (SELECT 1 FROM json_each(h.private_payload, '$.attachments') a
        WHERE a.value ->> '$.id' = f.attachment_id))
    LIMIT 1000
  `).bind(now - 86_400_000).all()
  if (results.length) {
    const keys = results.map(row => row.object_key)
    await bucket.delete(keys)
    await db.prepare(`DELETE FROM yigoutong_history_files WHERE object_key IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify(keys)).run()
  }
  // Keep an ID marker for retry/recall safety while discarding bodies nobody can restore.
  await db.prepare(`
    UPDATE yigoutong_history_messages SET payload = '{}'
    WHERE id IN (
      SELECT m.id FROM yigoutong_history_messages m WHERE m.payload <> '{}'
        AND NOT ${hasRoomArchive('m.id')}
        AND NOT EXISTS (SELECT 1 FROM yigoutong_account_history h WHERE h.message_id = m.id AND h.deleted = 0)
      LIMIT 1000
    )
  `).run()
}
