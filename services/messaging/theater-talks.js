import { admit } from '../theater/admission.js'
import { areaForVenue, withOfficeMembers } from '../../packages/digital-efund/tools/seating.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

const positive = (value) => Number.isSafeInteger(value) && value > 0
const minute = (value) => positive(value) && value < 253402300800 && value % 60 === 0
const line = (s, n) =>
  typeof s === 'string' &&
  !!s.trim() &&
  [...s.trim()].length <= n &&
  !/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(s)
export function validTalk({ title, speaker, startsAt, endsAt }) {
  return line(title, 60) && line(speaker, 48) && minute(startsAt) && minute(endsAt) && startsAt < endsAt
}

// Test and write the half-open interval in one statement, including on
// concurrent reservations from different devices or an admin restoring a slot.
export const vacant = `NOT EXISTS (SELECT 1 FROM digital_office_talks AS other
  WHERE other.organization_id=? AND other.area_id=? AND other.id<>? AND other.withdrawn_at IS NULL
  AND other.starts_at<? AND other.ends_at>?)`
export const samePlan = `coalesce((SELECT revision FROM digital_office_settings WHERE organization_id=?),0)=?`

// Select from all admitted members, including colleagues currently in a
// different scene. Never expose the roster's private membership identifiers.
const candidates = `FROM yigoutong_org_assignments m
  JOIN users u ON u.id=m.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND profile.kind='profile'
    AND profile.assistant_id=? AND ${contactAssistantEnabled}
  WHERE m.organization_id=? AND (? IS NULL OR m.membership_id IN (SELECT value FROM json_each(?)))`

// No implicit distribution list. Only the booker and explicitly selected
// people get receipts, in the same transaction as the successful reservation.
function deliverTalk(db, change, people) {
  return db
    .prepare(
      `INSERT OR IGNORE INTO digital_office_talk_inbox(talk_id,user_id,membership_id)
    SELECT t.id,m.user_id,m.membership_id FROM digital_office_talks t
    JOIN yigoutong_org_assignments m ON m.organization_id=t.organization_id
    WHERE t.change_id=? AND m.user_id IN (SELECT value FROM json_each(?))`,
    )
    .bind(change, people)
}

export async function talkInbox(db, id) {
  // Check the *current* roster even for receipts created before a transfer,
  // removal, or move to another active office. Never trust a cached room.
  const grants = await db
    .prepare(
      `SELECT m.organization_id AS org, m.membership_id AS member,
      coalesce(s.current_area,'main') AS area, coalesce(s.revision,0) AS revision, s.areas
    FROM yigoutong_org_assignments m LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
    WHERE m.user_id=?1 AND EXISTS (SELECT 1 FROM digital_office_talk_inbox WHERE user_id=?1)`,
    )
    .bind(id)
    .all()
  const allowed = []
  for (const { org, member, area, areas, revision } of grants.results) {
    if (areas) {
      const office = JSON.parse(areas).find((a) => a.id === area)
      if (!office) continue
      const theater = withOfficeMembers(areaForVenue(office, 'theater'), office)
      if (theater.mode !== 'all' && !theater.members.includes(member)) continue
    }
    allowed.push([org, area, member, revision])
  }
  if (!allowed.length) return []
  const { results } = await db
    .prepare(
      `SELECT t.id, t.title, t.speaker, t.starts_at AS startsAt, t.ends_at AS endsAt,
      t.updated_at AS updatedAt, t.change_kind AS kind, t.revision, o.name AS organization,
      i.read_revision<t.revision AS unread
    FROM digital_office_talk_inbox i JOIN digital_office_talks t ON i.talk_id=t.id
    JOIN yigoutong_organizations o ON o.id=t.organization_id
    LEFT JOIN digital_office_settings s ON s.organization_id=t.organization_id
    JOIN yigoutong_org_assignments m ON m.user_id=i.user_id AND m.membership_id=i.membership_id AND m.organization_id=t.organization_id
    JOIN yigoutong_assistant_sync profile ON profile.user_id=i.user_id AND profile.kind='profile'
      AND profile.assistant_id=? AND ${contactAssistantEnabled}
    WHERE i.user_id=? AND (t.organization_id,t.area_id,i.membership_id,coalesce(s.revision,0)) IN
      (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]'),json_extract(value,'$[3]') FROM json_each(?))
    ORDER BY t.updated_at DESC,t.id DESC LIMIT 100`,
    )
    .bind(primaryAssistant, id, JSON.stringify(allowed))
    .all()
  return results.map((row) => ({ ...row, unread: !!row.unread }))
}

export async function markTalks(db, id, value, check) {
  check(
    Array.isArray(value.items) &&
      value.items.length > 0 &&
      value.items.length <= 100 &&
      value.items.every((item) => positive(item?.id) && positive(item?.revision)),
  )
  // An acknowledgement racing a reschedule must never mark its replacement read.
  await db
    .prepare(
      `UPDATE digital_office_talk_inbox SET read_revision=(
      SELECT revision FROM digital_office_talks WHERE id=talk_id)
    WHERE user_id=? AND talk_id IN (SELECT t.id FROM digital_office_talks t JOIN json_each(?) j
      ON t.id=json_extract(j.value,'$.id') AND t.revision=json_extract(j.value,'$.revision'))`,
    )
    .bind(id, JSON.stringify(value.items))
    .run()
}

const pageSize = 4
export async function schedule(db, request, user, input, { requireRequest: check, json, authError, isId, members }) {
  const org = request.headers.get('x-ework-organization'),
    area = request.headers.get('x-ework-area')
  const valid = (key) => typeof key === 'string' && /^[\w-]{1,128}$/.test(key)
  check(valid(org) && valid(area))
  const seat = await admit(db, { id: user.id, session: user.session_hash, org, area })
  if (!seat) return authError('THEATER_UNAVAILABLE', 403)
  const allowed = seat.members === null ? null : JSON.stringify(seat.members)
  const roster = [primaryAssistant, org, allowed, allowed]
  if (members) {
    const { results } = await db
      .prepare(
        `SELECT u.id,coalesce(nullif(trim(u.display_name),''),u.username) AS name
       ${candidates} AND u.id<>? AND ${samePlan} ORDER BY name,u.id`,
      )
      .bind(...roster, user.id, org, seat.revision)
      .all()
    return json({ members: results })
  }
  const now = Math.floor(Date.now() / 1000)
  if (request.method === 'GET') {
    const raw = request.headers.get('x-ework-after')
    check(raw === null || (/^\d{1,12}$/.test(raw) && minute(Number(raw))))
    const { results } = await db
      .prepare(
        `SELECT id,title,speaker,starts_at AS startsAt,ends_at AS endsAt,revision,
        owner_member=? AS mine FROM digital_office_talks
      WHERE organization_id=? AND area_id=? AND withdrawn_at IS NULL AND ends_at>? AND starts_at>?
        AND ${samePlan} ORDER BY starts_at LIMIT ?`,
      )
      .bind(seat.member, org, area, now, Number(raw), org, seat.revision, pageSize + 1)
      .all()
    const items = results.slice(0, pageSize).map((row) => ({ ...row, mine: !!row.mine }))
    return json({ items, now, after: results.length > pageSize ? items.at(-1).startsAt : null })
  }
  const { action, operationId, id, revision, title, startsAt, endsAt, recipients } = input
  const owner = `EXISTS (SELECT 1 FROM yigoutong_org_assignments m
    JOIN digital_office_presence p ON p.user_id=m.user_id AND p.revision=? AND p.venue='theater'
    JOIN yigoutong_assistant_sync profile ON profile.user_id=m.user_id AND profile.kind='profile'
      AND profile.assistant_id=? AND ${contactAssistantEnabled}
    WHERE m.user_id=? AND m.membership_id=? AND m.organization_id=?) AND ${samePlan}`
  const guard = [seat.presence, primaryAssistant, user.id, seat.member, org, org, seat.revision]
  const change = crypto.randomUUID()
  if (action === 'withdraw') {
    check(positive(id) && positive(revision) && Object.keys(input).length === 3)
    const result = await db
      .prepare(
        `UPDATE digital_office_talks SET withdrawn_at=unixepoch(),
        change_id=?, change_kind='withdraw', updated_at=unixepoch(), revision=revision+1
      WHERE id=? AND revision=? AND owner_member=? AND organization_id=? AND area_id=?
        AND withdrawn_at IS NULL AND starts_at>unixepoch() AND ${owner}`,
      )
      .bind(change, id, revision, seat.member, org, area, ...guard)
      .run()
    return result.meta.changes ? json({ ok: true }) : authError('THEATER_BOOKING_CHANGED', 409)
  }
  check(
    action === 'reserve' &&
      Object.keys(input).length === 6 &&
      Array.isArray(recipients) &&
      recipients.every((id) => valid(id) && id !== user.id) &&
      new Set(recipients).size === recipients.length &&
      isId(operationId) &&
      validTalk({ title, speaker: seat.name, startsAt, endsAt }),
  )
  const people = JSON.stringify([user.id, ...recipients])
  const insert = db
    .prepare(
      `INSERT INTO digital_office_talks
    (organization_id,area_id,reservation_id,owner_member,title,speaker,starts_at,ends_at,change_id,change_kind)
    SELECT ?,?,?,?,?,?,?,?,?,'reserve' WHERE ?>unixepoch() AND ${owner} AND ${vacant}
      AND (SELECT count(*) ${candidates} AND u.id IN (SELECT value FROM json_each(?)))=?
      AND NOT EXISTS (SELECT 1 FROM digital_office_talks WHERE reservation_id=?)`,
    )
    .bind(
      org,
      area,
      operationId,
      seat.member,
      title.trim(),
      seat.name,
      startsAt,
      endsAt,
      change,
      startsAt,
      ...guard,
      org,
      area,
      0,
      endsAt,
      startsAt,
      ...roster,
      people,
      recipients.length + 1,
      operationId,
    )
  const [saved] = await db.batch([insert, deliverTalk(db, change, people)])
  if (saved.meta.changes) return json({ ok: true }, 201)
  const replay = await db
    .prepare(
      `SELECT 1 FROM digital_office_talks WHERE reservation_id=? AND owner_member=?
      AND organization_id=? AND area_id=? AND title=? AND starts_at=? AND ends_at=? AND withdrawn_at IS NULL
      AND (SELECT count(*) FROM digital_office_talk_inbox i WHERE i.talk_id=digital_office_talks.id)=?
      AND NOT EXISTS (SELECT 1 FROM digital_office_talk_inbox i WHERE i.talk_id=digital_office_talks.id
        AND i.user_id NOT IN (SELECT value FROM json_each(?)))`,
    )
    .bind(operationId, seat.member, org, area, title.trim(), startsAt, endsAt, recipients.length + 1, people)
    .first()
  if (replay) return json({ ok: true })
  const current = await db
    .prepare(
      `SELECT count(*) AS total ${candidates}
    AND u.id IN (SELECT value FROM json_each(?))`,
    )
    .bind(...roster, people)
    .first()
  if (current.total !== recipients.length + 1) return authError('THEATER_RECIPIENT_CHANGED', 409)
  return authError(startsAt <= now ? 'THEATER_BOOKING_PAST' : 'THEATER_BOOKING_CONFLICT', 409)
}
