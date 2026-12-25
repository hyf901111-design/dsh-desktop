import { createHash } from 'node:crypto'
import { nextRun } from '../../src/shared/scheduled-tasks.ts'
import { messagingDisplayName, sendMessage } from './repository.js'
import { primaryName } from '../../packages/digital-efund/tools/appearance.mjs'
import { primaryAssistant, regularRoom } from './contact-assistants.js'

const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/u
const validId = value => typeof value === 'string' && idPattern.test(value)
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const rowView = row => ({
  id: row.id,
  title: row.title,
  prompt: row.body,
  schedule: JSON.parse(row.schedule),
  state: row.state,
  nextRun: row.next_run,
  createdAt: row.created_at,
  lastSentAt: row.last_sent_at
})

function remindMessageId(id, slot) {
  const hex = createHash('sha256').update(JSON.stringify([id, slot])).digest('hex')
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-')
}

function scheduleInput(payload, now) {
  if (!text(payload.title, 120) || !text(payload.body, 1000))
    throw Error('INVALID_REMINDER')
  const { frequency, time, timezone, date, weekday, intervalMinutes } = payload.schedule ?? {}
  if (typeof time !== 'string' || typeof date !== 'string' || time.length > 5 || date.length > 10 ||
      typeof timezone !== 'string' || timezone.length > 80)
    throw Error('INVALID_REMINDER')
  const schedule = { frequency, time, timezone, date, weekday, ...(frequency === 'interval' && { intervalMinutes }) }
  const next = nextRun(schedule, now)
  if (next === null) throw Error('INVALID_REMINDER')
  return { schedule, next }
}

const owned = `SELECT * FROM yigoutong_group_reminders WHERE id=?1 AND owner_membership_id=?2 AND state<>'deleted'`
const eligible = `
  SELECT task.*, agent.profile_id AS profileId, member.user_id, member.organization_id, user.username, user.display_name, coalesce(json_extract(profile.payload, '$.name'), agent.name) AS assistant_name
  FROM yigoutong_group_reminders task
  JOIN yigoutong_room_assistants agent ON agent.room_id=task.room_id AND agent.id=task.assistant_id
    AND agent.owner_membership_id=task.owner_membership_id
  JOIN yigoutong_organization_members member ON member.membership_id=task.owner_membership_id
  JOIN users user ON user.id=member.user_id AND user.disabled=0
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=member.user_id AND profile.kind='profile'
    AND profile.assistant_id=agent.profile_id`

async function deliver(db, row, slot, now, automatic) {
  const actor = { user_id: row.user_id, organization_id: row.organization_id, membership_id: row.owner_membership_id }
  const message = {
    id: remindMessageId(row.id, slot),
    roomId: row.room_id,
    senderId: row.assistant_id,
    senderName: row.profileId === primaryAssistant ? primaryName(messagingDisplayName(row)) : `${messagingDisplayName(row)}的${row.assistant_name}`,
    createdAt: now,
    text: row.body,
    mentions: [],
    attachments: []
  }
  const fingerprint = createHash('sha256').update(JSON.stringify([row.id, slot, row.body])).digest('hex')
  const saved = await sendMessage(db, actor, message, fingerprint, { id: row.id, revision: row.revision, dueAt: automatic ? slot : null })
  if (saved.result !== 'accepted' && saved.result !== 'recalled') return false
  if (!automatic) {
    await db.prepare(`UPDATE yigoutong_group_reminders SET last_sent_at=?1 WHERE id=?2 AND revision=?3`)
      .bind(saved.createdAt ?? now, row.id, row.revision).run()
    return true
  }
  const schedule = JSON.parse(row.schedule)
  const next = schedule.frequency === 'once' ? null : nextRun(schedule, now)
  await db.prepare(`UPDATE yigoutong_group_reminders
    SET next_run=?1, state=?2, last_sent_at=?3, revision=revision+1
    WHERE id=?4 AND revision=?5 AND next_run=?6`)
    .bind(next, next === null ? 'completed' : 'enabled', saved.createdAt ?? now, row.id, row.revision, slot).run()
  return true
}

export async function sendDueGroupReminders(db, now) {
  const { results } = await db.prepare(`${eligible} WHERE task.state='enabled' AND task.next_run<=?1
    ORDER BY task.next_run, task.id LIMIT 50`).bind(now).all()
  const outcomes = await Promise.allSettled(results.map(row => deliver(db, row, row.next_run, now, true)))
  if (outcomes.some(result => result.status === 'rejected')) throw Error('Some group reminders could not be delivered')
}

export async function groupReminderRequest(db, actor, payload, now) {
  const { action, id, roomId, assistantId, requestId } = payload
  if (action === 'list') {
    const { results } = await db.prepare(`SELECT * FROM yigoutong_group_reminders
      WHERE owner_membership_id=? AND state<>'deleted' ORDER BY created_at DESC, id LIMIT 60`).bind(actor.membership_id).all()
    return { tasks: results.map(rowView) }
  }
  if (!validId(id)) return { error: 'INVALID_REQUEST', status: 400 }
  if (action === 'create' || action === 'save') {
    let planned
    try { planned = scheduleInput(payload, now) }
    catch { return { error: 'INVALID_GROUP_REMINDER', status: 400 } }
    const { schedule, next } = planned
    if (action === 'create') {
      if (!validId(roomId) || typeof assistantId !== 'string' || !assistantId.startsWith('assistant-') || !validId(assistantId.slice(10)))
        return { error: 'INVALID_REQUEST', status: 400 }
      await db.prepare(`
        INSERT OR IGNORE INTO yigoutong_group_reminders
        (id, owner_membership_id, room_id, assistant_id, title, body, schedule, state, next_run, created_at)
        SELECT source.id, agent.owner_membership_id, agent.room_id, agent.id, ?5, ?6, ?7, 'enabled', ?8, ?9
        FROM yigoutong_send_receipts source
        JOIN yigoutong_room_assistant_mentions mention ON mention.message_id=source.id AND mention.room_id=?3 AND mention.assistant_id=?4
        JOIN yigoutong_room_assistants agent ON agent.room_id=mention.room_id AND agent.id=mention.assistant_id
        WHERE source.id=?1 AND source.sender_membership_id=?2 AND agent.owner_membership_id=?2
          AND ${regularRoom('agent.room_id')}
          AND source.expires_at>?9 AND source.recalled_at IS NULL AND mention.root_message_id IS NULL
          AND (SELECT count(*) FROM yigoutong_group_reminders WHERE owner_membership_id=?2 AND state<>'deleted')<60
      `).bind(id, actor.membership_id, roomId, assistantId, payload.title.trim(), payload.body.trim(), JSON.stringify(schedule), next, now).run()
    } else {
      await db.prepare(`UPDATE yigoutong_group_reminders SET title=?3, body=?4, schedule=?5,
        next_run=CASE WHEN state='paused' THEN NULL ELSE ?6 END,
        state=CASE WHEN state='paused' THEN 'paused' ELSE 'enabled' END, revision=revision+1
        WHERE id=?1 AND owner_membership_id=?2 AND state<>'deleted'`)
        .bind(id, actor.membership_id, payload.title.trim(), payload.body.trim(), JSON.stringify(schedule), next).run()
    }
    const row = await db.prepare(owned).bind(id, actor.membership_id).first()
    return row && (action === 'save' || row.room_id === roomId && row.assistant_id === assistantId)
      ? { task: rowView(row) } : { error: 'GROUP_REMINDER_UNAVAILABLE', status: 403 }
  }
  const row = await db.prepare(`${eligible} WHERE task.id=?1 AND task.owner_membership_id=?2 AND task.state<>'deleted'`)
    .bind(id, actor.membership_id).first()
  if (!row) return { error: 'GROUP_REMINDER_UNAVAILABLE', status: 403 }
  if (action === 'run') {
    if (!validId(requestId)) return { error: 'INVALID_REQUEST', status: 400 }
    return await deliver(db, row, requestId, now, false)
      ? { ok: true } : { error: 'GROUP_REMINDER_UNAVAILABLE', status: 409 }
  }
  if (!['pause', 'resume', 'delete'].includes(action)) return { error: 'INVALID_REQUEST', status: 400 }
  const state = action === 'resume' ? 'enabled' : action === 'pause' ? 'paused' : 'deleted'
  const next = action === 'resume' ? nextRun(JSON.parse(row.schedule), now) : null
  if (action === 'resume' && next === null) return { error: 'INVALID_GROUP_REMINDER', status: 400 }
  const result = await db.prepare(`UPDATE yigoutong_group_reminders SET state=?1, next_run=?2, revision=revision+1
    WHERE id=?3 AND owner_membership_id=?4 AND state<>'deleted' AND revision=?5`)
    .bind(state, next, id, actor.membership_id, row.revision).run()
  return result.meta.changes ? { ok: true } : { error: 'GROUP_REMINDER_UNAVAILABLE', status: 409 }
}
