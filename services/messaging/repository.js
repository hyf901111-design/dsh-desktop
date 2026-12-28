import { readAppearance, primaryName } from '../../packages/digital-efund/tools/appearance.mjs'
import { accountDeletedMessage, hasArchivedAudience, removeUnusedHistory } from './history.js'
import { authorizedHostedReply, enqueueGroupKnowledge } from './group-knowledge.js'
import { addedExternalContact, canChatWithContactAssistant, contactAssistantEnabled, primaryAssistant, regularRoom, sharesOrganization } from './contact-assistants.js'

export const MAIL_TTL_MS = 7 * 24 * 60 * 60 * 1000
export const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000

export const messagingDisplayName = user => user.display_name?.trim() || user.username
const displayNameColumn = alias => `COALESCE(NULLIF(TRIM(${alias}.display_name), ''), ${alias}.username)`

const memberScope = `
  SELECT m.user_id, m.organization_id, m.membership_id
  FROM yigoutong_organization_members m JOIN users u ON u.id = m.user_id
  WHERE m.user_id = ?1 AND u.disabled = 0
`

export function getMembership(db, userId) {
  return db.prepare(memberScope).bind(userId).first()
}

const publicContactMatch = `
  SELECT target.id, ${displayNameColumn('target')} AS name, actor.organization_id AS organizationId,
    NOT ${sharesOrganization('actor', 'member')} AS external,
    actor.membership_id AS owner_membership_id, member.membership_id AS contact_membership_id
  FROM research_public_ids p
  JOIN yigoutong_organization_members member ON member.user_id = p.user_id
  JOIN users target ON target.id = member.user_id AND target.disabled = 0
  JOIN yigoutong_organization_members actor ON actor.membership_id = ?1
  JOIN users own ON own.id = actor.user_id AND own.disabled = 0
  WHERE p.public_id = ?2 AND (?3 IS NULL OR p.user_id = ?3)
`

const contactStatus = `
  SELECT match.id, match.name, match.organizationId, match.external,
    match.external AND EXISTS (
      SELECT 1 FROM yigoutong_external_contacts contact
      WHERE contact.owner_membership_id = match.owner_membership_id
        AND contact.contact_membership_id = match.contact_membership_id
    ) AS added
  FROM (${publicContactMatch}) match
`

export function findContact(db, actor, publicId) {
  return db.prepare(contactStatus).bind(actor.membership_id, publicId, null).first()
}

export async function addContact(db, actor, publicId, contactId) {
  const match = [actor.membership_id, publicId, contactId]
  const [, result] = await db.batch([
    db.prepare(`
      INSERT INTO yigoutong_external_contacts (owner_membership_id, contact_membership_id)
      SELECT owner_membership_id, contact_membership_id FROM (${publicContactMatch})
      WHERE external
      ON CONFLICT(owner_membership_id, contact_membership_id) DO NOTHING
    `).bind(...match),
    db.prepare(contactStatus).bind(...match)
  ])
  return result.results[0] ?? null
}

const personalContactMatch = `
  SELECT target.id, ${displayNameColumn('target')} AS name
  FROM research_public_ids p
  JOIN users target ON target.id = p.user_id AND target.disabled = 0
  JOIN users owner ON owner.id = ?1 AND owner.disabled = 0
  WHERE p.public_id = ?2 AND (?3 IS NULL OR p.user_id = ?3)
`

const personalContactStatus = `
  SELECT target.id, target.name, NULL AS organizationId, 0 AS external, EXISTS (
    SELECT 1 FROM yigoutong_personal_contacts contact
    WHERE contact.owner_user_id = ?1 AND contact.contact_user_id = target.id
  ) AS added
  FROM (${personalContactMatch}) target
`

export function findPersonalContact(db, userId, publicId) {
  return db.prepare(personalContactStatus).bind(userId, publicId, null).first()
}

export async function addPersonalContact(db, userId, publicId, contactId) {
  const match = [userId, publicId, contactId]
  const [, result] = await db.batch([
    db.prepare(`
      INSERT INTO yigoutong_personal_contacts (owner_user_id, contact_user_id)
      SELECT ?1, id FROM (${personalContactMatch}) WHERE id <> ?1
      ON CONFLICT(owner_user_id, contact_user_id) DO NOTHING
    `).bind(...match),
    db.prepare(personalContactStatus).bind(...match)
  ])
  return result.results[0] ?? null
}

const canAddRoomMember = (actor, member) =>
  `(${sharesOrganization(actor, member)} OR ${addedExternalContact(actor, member)})`

const permitsGroupMention = seat => `NOT EXISTS (
  SELECT 1 FROM yigoutong_organization_members membership
  LEFT JOIN yigoutong_contact_assistant_rooms private_chat ON private_chat.room_id=${seat}.room_id
  JOIN yigoutong_assistant_sync profile ON profile.user_id=coalesce(private_chat.owner_user_id, membership.user_id)
    AND profile.kind='profile' AND profile.assistant_id=${seat}.profile_id
  WHERE membership.membership_id=${seat}.owner_membership_id
    AND (profile.payload IS NULL OR json_extract(profile.payload, '$.groupMentionEnabled')=0)
)`

const roomRows = `
  SELECT r.id, CASE WHEN actor.user_id=private_chat.owner_user_id
      THEN substr(${displayNameColumn('request_user')} || '与' || coalesce(json_extract(profile.payload, '$.name'), private_seat.name), 1, 157) || '的会话'
      ELSE coalesce(substr(${displayNameColumn('peer_user')} || '的' || json_extract(profile.payload, '$.name'), 1, 160), r.name) END AS name,
    CASE WHEN private_chat.shared=1 THEN requester.user_id END AS requesterId,
    u.id AS memberId, owner.user_id AS ownerId,
    CASE WHEN NOT ${sharesOrganization('actor', 'm')} THEN ${displayNameColumn('u')} END AS externalMemberName,
    avatar.revision AS avatarRevision, private_seat.id AS contactAssistantId, private_chat.owner_user_id AS contactOwnerId,
    ${displayNameColumn('peer_user')} AS contactOwnerName,
    CASE WHEN actor.user_id=private_chat.owner_user_id THEN ${displayNameColumn('request_user')} END AS contactVisitorName,
    coalesce(json_extract(profile.payload, '$.character'), private_seat.character) AS contactAssistantCharacter,
    json_extract(profile.payload, '$.appearance') AS contactAppearance,
    request_user.disabled=0 AND peer_user.disabled=0 AND ${contactAssistantEnabled}
      AND ${canChatWithContactAssistant('requester', 'peer')} AS contactAssistantAvailable
  FROM (${memberScope}) actor
  JOIN yigoutong_room_members own ON own.membership_id = actor.membership_id
  JOIN yigoutong_rooms r ON r.id = own.room_id
  JOIN yigoutong_room_members room_member ON room_member.room_id = r.id
  JOIN yigoutong_organization_members m ON m.membership_id = room_member.membership_id
  JOIN users u ON u.id = m.user_id AND u.disabled = 0
  LEFT JOIN yigoutong_account_avatars avatar ON avatar.user_id = u.id
  LEFT JOIN yigoutong_room_owners owners ON owners.room_id = r.id
  LEFT JOIN yigoutong_organization_members owner ON owner.membership_id = owners.membership_id
  LEFT JOIN yigoutong_contact_assistant_rooms private_chat ON private_chat.room_id=r.id
  LEFT JOIN yigoutong_organization_members requester ON requester.membership_id=private_chat.requester_membership_id
  LEFT JOIN users request_user ON request_user.id=requester.user_id
  LEFT JOIN yigoutong_room_assistants private_seat ON private_seat.room_id=private_chat.room_id
  LEFT JOIN users peer_user ON peer_user.id=private_chat.owner_user_id
  LEFT JOIN yigoutong_organization_members peer ON peer.user_id=peer_user.id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=peer_user.id AND profile.kind='profile'
    AND profile.assistant_id='${primaryAssistant}'
`

const roomAssistantRows = `
  SELECT a.room_id, a.id, a.profile_id AS profileId, ${displayNameColumn('u')} AS ownerDisplayName, a.name AS shortName, a.character AS initialCharacter,
    coalesce(json_extract(identity.payload, '$.character'), a.character) AS character, u.id AS ownerId,
    CASE WHEN a.profile_id='${primaryAssistant}' THEN json_extract(identity.payload, '$.appearance') END AS appearanceJson,
    NOT (${permitsGroupMention('a')}) AS groupMentionDisabled,
    ${displayNameColumn('u')} || '的' || coalesce(json_extract(identity.payload, '$.name'), a.name) AS name
  FROM (${memberScope}) actor
  JOIN yigoutong_room_members own ON own.membership_id = actor.membership_id
  JOIN yigoutong_room_assistants a ON a.room_id = own.room_id
  JOIN yigoutong_organization_members owner ON owner.membership_id = a.owner_membership_id
  JOIN users u ON u.id = owner.user_id AND u.disabled = 0
  LEFT JOIN yigoutong_assistant_sync identity ON identity.user_id=owner.user_id
    AND identity.kind='profile' AND identity.assistant_id=a.profile_id
  WHERE (?2 IS NULL OR a.room_id = ?2) AND ${regularRoom('a.room_id')} ORDER BY a.id
`

const roomJoinRows = `
  SELECT room_id, id, createdAt, people, reason FROM (
    SELECT notice.room_id, notice.id, notice.created_at AS createdAt, notice.people, notice.reason,
      row_number() OVER (PARTITION BY notice.room_id, notice.reason IS NULL ORDER BY notice.created_at DESC, notice.id DESC) AS position
    FROM (${memberScope}) actor
    JOIN yigoutong_room_members own ON own.membership_id = actor.membership_id
    JOIN (
      SELECT room_id, id, created_at, people, audience, NULL AS reason FROM yigoutong_room_join_notices
      UNION ALL
      SELECT room_id, id, created_at, people, audience, reason FROM yigoutong_room_assistant_departures
    ) notice ON notice.room_id = own.room_id
    WHERE (?2 IS NULL OR notice.room_id = ?2)
      AND EXISTS (SELECT 1 FROM json_each(notice.audience) WHERE value = actor.membership_id)
  ) WHERE position <= 50 ORDER BY createdAt, id
`

// Expose only validated styling fields from a primary profile. Never return
// the profile itself, its persona, model, memory or knowledge settings.
function withAppearance(raw) {
  if (typeof raw !== 'string' || raw.length > 1024) return {}
  try {
    const appearance = readAppearance(JSON.parse(raw))
    return appearance ? { appearance } : {}
  } catch { return {} }
}

function collectRooms(rows, assistants, joins = []) {
  const roomById = new Map()
  for (const { id, name, memberId, ownerId, externalMemberName, avatarRevision,
    contactAssistantId, contactOwnerId, contactOwnerName, contactVisitorName, contactAssistantCharacter, contactAppearance, contactAssistantAvailable, requesterId } of rows) {
    const contactAssistantName = primaryName(contactOwnerName)
    const title = !contactAssistantId ? name : contactVisitorName ? (contactVisitorName + '与' + contactAssistantName).slice(0,157) + '的会话' : contactAssistantName
    if (!roomById.has(id)) roomById.set(id, { id, name: title, memberIds: [], ...(ownerId ? { ownerId } : {}),
      ...(contactAssistantId && { contactAssistant: { id: contactAssistantId, ownerId: contactOwnerId, name: contactAssistantName,
        character: contactAssistantCharacter, ...withAppearance(contactAppearance), ...(requesterId && { requesterId }), ...(contactAssistantAvailable ? {} : { unavailable: true }) } }) })
    const room = roomById.get(id)
    room.memberIds.push(memberId)
    if (externalMemberName) (room.externalMembers ??= []).push({ id: memberId, name: externalMemberName, ...withAvatar(avatarRevision) })
  }
  for (const { room_id, shortName, initialCharacter, ownerDisplayName, groupMentionDisabled, appearanceJson, ...assistant } of assistants) {
    const room = roomById.get(room_id)
    if (assistant.profileId === primaryAssistant) assistant.name = primaryName(ownerDisplayName)
    if (room) (room.assistants ??= []).push({ ...assistant, ...withAppearance(appearanceJson), ...(groupMentionDisabled && { groupMentionEnabled: false }) })
  }
  for (const { room_id, people, reason, ...event } of joins) {
    const room = roomById.get(room_id)
    if (!room) continue
    // Older clients always label joinNotices as joins. Keep departures separate on the wire.
    if (reason) (room.assistantDepartures ??= []).push({ ...event, people: JSON.parse(people), reason })
    else {
      // Older clients sent a character name on invite. Use the same primary
      // identity as the roster, scoped to this room and this exact seat.
      const joined = JSON.parse(people)
      for (const person of joined) {
        if (!person.assistantCharacter) continue
        const seat = room.assistants?.find(item => item.id === person.id && item.profileId === primaryAssistant)
        if (seat) person.name = seat.name
      }
      (room.joinNotices ??= []).push({ ...event, people: joined })
    }
  }
  return Array.from(roomById.values())
}

const withAvatar = revision => revision ? { avatarRevision: revision } : {}

export function readAccountAvatar(db, viewer, owner) {
  return db.prepare(`
    SELECT profile.revision, profile.png
    FROM users u JOIN yigoutong_account_avatars profile ON profile.user_id = u.id
    LEFT JOIN yigoutong_organization_members target_member ON target_member.user_id = u.id
    LEFT JOIN yigoutong_organization_members actor ON actor.user_id = ?1
    WHERE u.id = ?2 AND u.disabled = 0 AND (
      u.id = ?1 OR ${sharesOrganization('actor', 'target_member')} OR
      ${addedExternalContact('actor', 'target_member')} OR ${addedExternalContact('target_member', 'actor')} OR
      EXISTS (
        SELECT 1 FROM yigoutong_room_members mine
        JOIN yigoutong_room_members theirs ON theirs.room_id = mine.room_id
        WHERE mine.membership_id = actor.membership_id AND theirs.membership_id = target_member.membership_id
      ) OR EXISTS (
        SELECT 1 FROM yigoutong_personal_contacts WHERE owner_user_id = ?1 AND contact_user_id = ?2
      )
    )
  `).bind(viewer, owner).first()
}

export async function writeAccountAvatar(db, owner, revision, png, ifMissing = false) {
  const bytes = png ? png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength) : null
  const result = await db.prepare(`
    INSERT INTO yigoutong_account_avatars(user_id, revision, png) VALUES (?1, ?2, ?3)
    ON CONFLICT(user_id) DO UPDATE SET revision = excluded.revision, png = excluded.png WHERE NOT ?4
  `).bind(owner, revision, bytes, Number(ifMissing)).run()
  return result.meta.changes > 0
}

const contactAssistantProfiles = `
  SELECT peer.user_id AS ownerId, ${displayNameColumn('target')} AS ownerName, actor.organization_id AS organizationId,
    json_extract(profile.payload, '$.name') AS name, json_extract(profile.payload, '$.character') AS character,
    json_extract(profile.payload, '$.appearance') AS appearanceJson
  FROM (${memberScope}) actor
  JOIN yigoutong_assistant_sync profile ON profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  JOIN users target ON target.id=profile.user_id AND target.disabled=0
  JOIN yigoutong_organization_members peer ON peer.user_id=target.id
  WHERE ${contactAssistantEnabled} AND ${canChatWithContactAssistant('actor', 'peer')}
`

export async function openContactAssistant(db, actor, ownerId, now, shared = false) {
  const id = crypto.randomUUID()
  const [, , , , rows] = await db.batch([
    db.prepare(`INSERT INTO yigoutong_rooms (id, organization_id, name, created_at, creation_id)
      SELECT ?3, assistant.organizationId, substr(assistant.ownerName || '的' || assistant.name, 1, 160), ?5, ?3
      FROM (${contactAssistantProfiles}) assistant WHERE assistant.ownerId=?2 AND NOT EXISTS (
        SELECT 1 FROM yigoutong_contact_assistant_rooms WHERE requester_membership_id=?4 AND owner_user_id=?2 AND shared=?6
      )`).bind(actor.user_id, ownerId, id, actor.membership_id, now, Number(shared)),
    db.prepare(`INSERT INTO yigoutong_contact_assistant_rooms (room_id, requester_membership_id, owner_user_id, shared)
      SELECT id, ?2, ?3, ?4 FROM yigoutong_rooms WHERE id=?1`).bind(id, actor.membership_id, ownerId, Number(shared)),
    db.prepare(`INSERT INTO yigoutong_room_members (room_id, membership_id)
      SELECT room_id, requester_membership_id FROM yigoutong_contact_assistant_rooms WHERE room_id=?`).bind(id),
    // The requester hosts the delivery seat. Add the owner only on the first accepted shared message.
    db.prepare(`INSERT INTO yigoutong_room_assistants (room_id, owner_membership_id, id, profile_id, name, character)
      SELECT private_chat.room_id, private_chat.requester_membership_id, 'assistant-' || private_chat.room_id,
        '${primaryAssistant}', assistant.name, assistant.character
      FROM yigoutong_contact_assistant_rooms private_chat
      JOIN (${contactAssistantProfiles}) assistant ON assistant.ownerId=private_chat.owner_user_id
      WHERE private_chat.room_id=?2`).bind(actor.user_id, id),
    db.prepare(`${roomRows} WHERE private_chat.owner_user_id=?2 AND private_chat.shared=?3`).bind(actor.user_id, ownerId, Number(shared))
  ])
  const saved = collectRooms(rows.results, [])[0]
  return saved?.contactAssistant && !saved.contactAssistant.unavailable ? saved : null
}

export async function readContactAssistantRoom(db, actor, roomId) {
  const row = await db.prepare(`${roomRows} WHERE r.id=?2 AND private_chat.room_id IS NOT NULL`).bind(actor.user_id, roomId).first()
  return collectRooms(row ? [row] : [], [])[0]?.contactAssistant
}

export async function readDirectory(db, user, hostedAssistants = false, participation = false) {
  const [organizations, contacts, externalContacts, rooms, personalContacts, assistants, joins, contactAssistants] = await db.batch([
    db.prepare(`
      SELECT o.id, o.name FROM (${memberScope}) actor
      JOIN yigoutong_org_assignments assignment ON assignment.user_id = actor.user_id
      JOIN yigoutong_organizations o ON o.id = assignment.organization_id
      ORDER BY (o.id = actor.organization_id) DESC, o.name COLLATE NOCASE, o.id
    `).bind(user.id),
    db.prepare(`
      SELECT u.id, ${displayNameColumn('u')} AS name, JSON_GROUP_ARRAY(peer.organization_id) AS organizationIds,
        avatar.revision AS avatarRevision
      FROM (${memberScope}) actor
      JOIN yigoutong_org_assignments own ON own.user_id = actor.user_id
      JOIN yigoutong_org_assignments peer ON peer.organization_id = own.organization_id
      JOIN users u ON u.id = peer.user_id
      LEFT JOIN yigoutong_account_avatars avatar ON avatar.user_id = u.id
      WHERE u.disabled = 0 AND u.id <> actor.user_id
      GROUP BY u.id ORDER BY name COLLATE NOCASE, u.id
    `).bind(user.id),
    db.prepare(`
      WITH actor AS (${memberScope}), neighbors AS (
        SELECT contact.contact_membership_id AS membership_id, 1 AS added
        FROM actor JOIN yigoutong_external_contacts contact ON contact.owner_membership_id = actor.membership_id
        UNION ALL
        SELECT contact.owner_membership_id, 0 AS added
        FROM actor JOIN yigoutong_external_contacts contact ON contact.contact_membership_id = actor.membership_id
      )
      SELECT u.id, ${displayNameColumn('u')} AS name, MAX(neighbors.added) AS added, avatar.revision AS avatarRevision
      FROM actor CROSS JOIN neighbors
      JOIN yigoutong_organization_members m ON m.membership_id = neighbors.membership_id
        AND NOT ${sharesOrganization('actor', 'm')}
      JOIN users u ON u.id = m.user_id AND u.disabled = 0
      LEFT JOIN yigoutong_account_avatars avatar ON avatar.user_id = u.id
      GROUP BY u.id ORDER BY name COLLATE NOCASE, u.id
    `).bind(user.id),
    db.prepare(`${roomRows} ORDER BY r.created_at, r.id, u.id`).bind(user.id),
    db.prepare(`
      SELECT target.id, ${displayNameColumn('target')} AS name, avatar.revision AS avatarRevision
      FROM yigoutong_personal_contacts contact
      JOIN users target ON target.id = contact.contact_user_id AND target.disabled = 0
      LEFT JOIN yigoutong_account_avatars avatar ON avatar.user_id = target.id
      WHERE contact.owner_user_id = ?1 ORDER BY name COLLATE NOCASE, target.id
    `).bind(user.id),
    db.prepare(roomAssistantRows).bind(user.id, null),
    db.prepare(roomJoinRows).bind(user.id, null),
    db.prepare(`SELECT ownerId, ownerName, character, appearanceJson FROM (${contactAssistantProfiles}) WHERE ?2 ORDER BY ownerId`)
      .bind(user.id, Number(hostedAssistants))
  ])
  const hasMultipleOrganizations = organizations.results.length > 1
  return {
    self: { id: user.id, name: messagingDisplayName(user) },
    organization: organizations.results[0] ?? null,
    ...(hasMultipleOrganizations && { organizations: organizations.results }),
    contacts: contacts.results.map(({ id, name, organizationIds, avatarRevision }) => ({
      id, name, ...withAvatar(avatarRevision), ...(hasMultipleOrganizations && { organizationIds: JSON.parse(organizationIds).sort() })
    })),
    externalContacts: externalContacts.results.map(({ avatarRevision, ...contact }) => ({
      ...contact, added: Boolean(contact.added), ...withAvatar(avatarRevision)
    })),
    ...(personalContacts.results.length && { personalContacts: personalContacts.results.map(({ avatarRevision, ...contact }) => ({
      ...contact, ...withAvatar(avatarRevision)
    })) }),
    ...(hostedAssistants && { contactAssistants: contactAssistants.results.map(({ ownerName, appearanceJson, ...identity }) =>
      ({ ...identity, name: primaryName(ownerName), ...withAppearance(appearanceJson) })) }),
    ...(hostedAssistants && participation && { contactParticipation: true }),
    rooms: collectRooms(rooms.results, assistants.results, joins.results).map(room => {
      if (participation || !room.contactAssistant?.requesterId) return room
      // Older clients only accept one member and do not disclose the audience.
      return { ...room, memberIds: [user.id], contactAssistant: { ...room.contactAssistant, unavailable: true } }
    })
  }
}

export async function createRoom(db, actor, room, now) {
  const receipt = crypto.randomUUID()
  const expectedMembers = JSON.stringify(room.memberIds)
  const expectedAssistants = JSON.stringify(room.assistants ?? [])
  const [created, , , existing, assistants] = await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO yigoutong_rooms (id, organization_id, name, created_at, creation_id, owner_membership_id)
      SELECT ?1, actor.organization_id, ?2, ?3, ?4, actor.membership_id
      FROM yigoutong_organization_members actor JOIN users own ON own.id = actor.user_id AND own.disabled = 0
      WHERE actor.membership_id = ?5 AND NOT EXISTS (
        SELECT 1 FROM json_each(?6) expected
        WHERE NOT EXISTS (
          SELECT 1 FROM yigoutong_organization_members m JOIN users u ON u.id = m.user_id AND u.disabled = 0
          WHERE m.user_id = expected.value AND ${canAddRoomMember('actor', 'm')}
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?7) candidate JOIN yigoutong_assistant_sync profile
          ON profile.user_id=actor.user_id AND profile.kind='profile'
          AND profile.assistant_id=json_extract(candidate.value, '$.profileId') AND profile.payload IS NULL
      )
    `).bind(room.id, room.name, now, receipt, actor.membership_id, expectedMembers, expectedAssistants),
    db.prepare(`
      INSERT INTO yigoutong_room_members (room_id, membership_id)
      SELECT r.id, m.membership_id FROM yigoutong_rooms r
      JOIN json_each(?) expected
      JOIN yigoutong_organization_members m ON m.user_id = expected.value
      WHERE r.id = ? AND r.creation_id = ?
    `).bind(expectedMembers, room.id, receipt),
    db.prepare(`
      INSERT INTO yigoutong_room_assistants (room_id, owner_membership_id, id, profile_id, name, character)
      SELECT r.id, r.owner_membership_id, json_extract(a.value, '$.id'), json_extract(a.value, '$.profileId'),
        json_extract(a.value, '$.name'), json_extract(a.value, '$.character')
      FROM yigoutong_rooms r CROSS JOIN json_each(?) a WHERE r.id = ? AND r.creation_id = ?
    `).bind(expectedAssistants, room.id, receipt),
    db.prepare(`${roomRows} WHERE r.id = ?2 ORDER BY u.id`).bind(actor.user_id, room.id),
    db.prepare(roomAssistantRows).bind(actor.user_id, room.id)
  ])
  const saved = collectRooms(existing.results, assistants.results)[0]
  if (!saved) return { result: 'unavailable' }
  if (created.meta.changes) return { result: 'created', room: saved }
  const matches = saved.name === room.name && JSON.stringify(saved.memberIds) === expectedMembers &&
    JSON.stringify(assistants.results.map(({ id, profileId, shortName, initialCharacter: character }) => ({ id, profileId, name: shortName, character }))) === expectedAssistants
  return matches ? { result: 'exists', room: saved } : { result: 'conflict' }
}

const manageableRoom = `
  SELECT r.id, actor.user_id, actor.membership_id, owners.membership_id IS ?2 AS is_owner
  FROM yigoutong_rooms r
  JOIN yigoutong_room_members seat ON seat.room_id = r.id AND seat.membership_id = ?2
  JOIN yigoutong_organization_members actor ON actor.membership_id = seat.membership_id
  JOIN users u ON u.id = actor.user_id AND u.disabled = 0
  LEFT JOIN yigoutong_room_owners owners ON owners.room_id = r.id
  WHERE r.id = ?1 AND ${regularRoom('r.id')}
`

const ownedRoom = `SELECT id FROM (${manageableRoom}) WHERE is_owner`

const roomInvite = `
  WITH room AS (${manageableRoom}), requested AS (
    SELECT member.membership_id, u.id, ${displayNameColumn('u')} AS name FROM room
    CROSS JOIN json_each(?3) expected
    JOIN yigoutong_organization_members member ON member.user_id = expected.value
      AND ${canAddRoomMember('room', 'member')}
    JOIN users u ON u.id = member.user_id AND u.disabled = 0
  ), requested_assistants AS (
    SELECT json_extract(value, '$.id') AS id, json_extract(value, '$.profileId') AS profile_id,
      json_extract(value, '$.name') AS name, json_extract(value, '$.character') AS character
    FROM json_each(?4)
  ), new_members AS (
    SELECT requested.* FROM requested CROSS JOIN room
    WHERE NOT EXISTS (
      SELECT 1 FROM yigoutong_room_members seat
      WHERE seat.room_id = room.id AND seat.membership_id = requested.membership_id
    )
  ), new_assistants AS (
    SELECT requested_assistants.* FROM requested_assistants CROSS JOIN room
    WHERE NOT EXISTS (
      SELECT 1 FROM yigoutong_room_assistants seat
      WHERE seat.room_id = room.id AND seat.owner_membership_id = room.membership_id
        AND seat.profile_id = requested_assistants.profile_id
    )
  ), eligibility AS (
    SELECT room.id, room.membership_id, CASE
      WHEN (SELECT COUNT(*) FROM requested) <> json_array_length(?3) THEN 'members'
      WHEN EXISTS (
        SELECT 1 FROM requested_assistants candidate JOIN yigoutong_assistant_sync profile
          ON profile.user_id=room.user_id AND profile.kind='profile'
          AND profile.assistant_id=candidate.profile_id AND profile.payload IS NULL
      ) THEN 'members'
      WHEN EXISTS (
        SELECT 1 FROM new_assistants candidate JOIN yigoutong_room_assistants existing
          ON existing.room_id = room.id AND existing.id = candidate.id
      ) THEN 'members'
      WHEN (SELECT COUNT(*) FROM yigoutong_room_members WHERE room_id = room.id) +
        (SELECT COUNT(*) FROM yigoutong_room_assistants WHERE room_id = room.id) +
        (SELECT COUNT(*) FROM new_members) + (SELECT COUNT(*) FROM new_assistants) > ?5 THEN 'limit'
      ELSE 'accepted' END AS result FROM room
  )
`

export async function manageRoom(db, actor, change, maxMembers, now) {
  const room = [change.id, actor.membership_id]
  if (change.operation === 'leave') {
    await db.prepare(`
      DELETE FROM yigoutong_room_members WHERE membership_id = ?2 AND room_id IN (SELECT id FROM (${manageableRoom}))
    `).bind(...room).run()
    return { result: 'accepted', room: null }
  }

  let status = db.prepare(`
    SELECT CASE WHEN is_owner THEN 'accepted' ELSE 'forbidden' END AS result FROM (${manageableRoom})
  `).bind(...room)
  const mutations = []
  switch (change.operation) {
    case 'invite': {
      const args = [...room, JSON.stringify(change.memberIds), JSON.stringify(change.assistants), maxMembers]
      status = db.prepare(`${roomInvite} SELECT result FROM eligibility`).bind(...args)
      // Record only newly added seats and their audience in the same batch as the roster changes.
      mutations.push(db.prepare(`
        ${roomInvite}
        INSERT INTO yigoutong_room_join_notices (id, room_id, created_at, people, audience)
        SELECT ?6, eligibility.id, ?7,
          (SELECT json_group_array(json(person)) FROM (
            SELECT json_object('id', id, 'name', name) AS person, 0 AS kind, id FROM new_members
            UNION ALL
            SELECT json_object('id', a.id, 'name', ${displayNameColumn('u')} || '的' || a.name,
                'assistantCharacter', a.character), 1, a.id
            FROM new_assistants a CROSS JOIN room JOIN users u ON u.id = room.user_id
            ORDER BY kind, id
          )),
          (SELECT json_group_array(membership_id) FROM (
            SELECT membership_id FROM yigoutong_room_members WHERE room_id = eligibility.id
            UNION ALL SELECT membership_id FROM new_members
          ))
        FROM eligibility
        WHERE result = 'accepted' AND (EXISTS (SELECT 1 FROM new_members) OR EXISTS (SELECT 1 FROM new_assistants))
      `).bind(...args, crypto.randomUUID(), now), db.prepare(`
        ${roomInvite}
        INSERT INTO yigoutong_room_members (room_id, membership_id)
        SELECT eligibility.id, new_members.membership_id FROM eligibility CROSS JOIN new_members
        WHERE eligibility.result = 'accepted'
      `).bind(...args), db.prepare(`
        ${roomInvite}
        INSERT INTO yigoutong_room_assistants (room_id, owner_membership_id, id, profile_id, name, character)
        SELECT eligibility.id, eligibility.membership_id, a.id, a.profile_id, a.name, a.character
        FROM eligibility CROSS JOIN new_assistants a WHERE eligibility.result = 'accepted'
      `).bind(...args))
      break
    }
    case 'rename':
      mutations.push(db.prepare(`UPDATE yigoutong_rooms SET name = ?3 WHERE id IN (${ownedRoom})`).bind(...room, change.name))
      break
    case 'remove':
      if (change.memberId.startsWith('assistant-')) {
        // Check both membership and ownership in the mutation, not just in the response.
        const mayRemove = `is_owner OR EXISTS (
          SELECT 1 FROM yigoutong_room_assistants target WHERE target.room_id=?1
            AND target.owner_membership_id=?2 AND target.id=?3
        )`
        status = db.prepare(`SELECT CASE WHEN ${mayRemove} THEN 'accepted' ELSE 'forbidden' END AS result
          FROM (${manageableRoom})`).bind(...room, change.memberId)
        mutations.push(db.prepare(`DELETE FROM yigoutong_room_assistants
          WHERE id=?3 AND room_id IN (SELECT id FROM (${manageableRoom}) WHERE ${mayRemove})`).bind(...room, change.memberId))
        break
      }
      mutations.push(db.prepare(`
        DELETE FROM yigoutong_room_members WHERE room_id IN (${ownedRoom}) AND membership_id <> ?2
          AND membership_id IN (SELECT membership_id FROM yigoutong_organization_members WHERE user_id = ?3)
      `).bind(...room, change.memberId))
      break
  }
  const results = await db.batch([
    status, ...mutations,
    db.prepare(`${roomRows} WHERE r.id = ?2 ORDER BY u.id`).bind(actor.user_id, change.id),
    db.prepare(roomAssistantRows).bind(actor.user_id, change.id),
    db.prepare(roomJoinRows).bind(actor.user_id, change.id)
  ])
  const [updated, assistants, joins] = results.slice(-3)
  const [authorized] = results
  const result = authorized.results[0]?.result ?? 'missing'
  return { result, room: result === 'accepted' ? collectRooms(updated.results, assistants.results, joins.results)[0] : null }
}

export function ownedRoomAssistant(db, actor, roomId, id) {
  return db.prepare(`SELECT seat.profile_id AS profileId, coalesce(json_extract(profile.payload, '$.name'), seat.name) AS name
    FROM yigoutong_room_assistants seat
    JOIN yigoutong_organization_members membership ON membership.membership_id=seat.owner_membership_id
    LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=membership.user_id AND profile.kind='profile' AND profile.assistant_id=seat.profile_id
    WHERE seat.room_id=? AND seat.id=? AND seat.owner_membership_id=? AND ${regularRoom('seat.room_id')}`)
    .bind(roomId, id, actor.membership_id).first()
}

export async function roomKnowledgeParticipants(db, actor, roomId) {
  const { results } = await db.prepare(`
    SELECT seat.id, seat.profile_id AS profileId, seat.name AS original, coalesce(json_extract(profile.payload, '$.name'), seat.name) AS alias, ${displayNameColumn('owner')} AS ownerName
    FROM yigoutong_room_members member
    JOIN yigoutong_room_assistants seat ON seat.room_id=member.room_id
    JOIN yigoutong_organization_members membership ON membership.membership_id=seat.owner_membership_id
    JOIN users owner ON owner.id=membership.user_id AND owner.disabled=0
    LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=membership.user_id AND profile.kind='profile' AND profile.assistant_id=seat.profile_id
    WHERE member.room_id=? AND member.membership_id=? ORDER BY seat.id
  `).bind(roomId, actor.membership_id).all()
  return results.map(({ id, alias, original, ownerName, profileId }, index) => ({
    id, ownerName, originalName: `${ownerName}的${original}`, key: `A${index + 1}`,
    alias: profileId === primaryAssistant ? primaryName(ownerName) : alias,
    name: profileId === primaryAssistant ? primaryName(ownerName) : `${ownerName}的${alias}`
  }))
}

export async function setAssistantTyping(db, actor, { roomId, assistantId, messageId, active }, now) {
  const { meta } = await db.prepare(`
    UPDATE yigoutong_room_assistant_mentions SET typing_until=?1
    WHERE room_id=?2 AND assistant_id=?3 AND message_id=?4 AND reply_id IS NULL
      AND EXISTS (SELECT 1 FROM yigoutong_room_assistants a
        WHERE a.room_id=?2 AND a.id=?3 AND a.owner_membership_id=?5 AND (?1 IS NULL OR ${permitsGroupMention('a')}))
      AND EXISTS (SELECT 1 FROM yigoutong_send_receipts source
        WHERE source.id=?4 AND source.recalled_at IS NULL AND source.expires_at>?6)
      AND EXISTS (SELECT 1 FROM yigoutong_send_receipts root
        WHERE root.id=COALESCE(root_message_id, (SELECT source.group_continuation
          FROM yigoutong_send_receipts source WHERE source.id=?4), message_id) AND root.recalled_at IS NULL AND root.expires_at>?6)
  `).bind(active ? now + 40_000 : null, roomId, assistantId, messageId, actor.membership_id, now).run()
  return meta.changes > 0
}

export async function readAssistantTyping(db, actor, roomId, now) {
  const { results } = await db.prepare(`
    SELECT DISTINCT task.assistant_id AS assistantId FROM yigoutong_room_assistant_mentions task
    JOIN yigoutong_send_receipts source ON source.id=task.message_id
    JOIN yigoutong_send_receipts root ON root.id=COALESCE(task.root_message_id, source.group_continuation, task.message_id)
    JOIN yigoutong_room_members member ON member.room_id=task.room_id AND member.membership_id=?1
    JOIN yigoutong_room_assistants seat ON seat.room_id=task.room_id AND seat.id=task.assistant_id
    WHERE task.room_id=?2 AND task.typing_until>?3 AND task.reply_id IS NULL
      AND source.recalled_at IS NULL AND source.expires_at>?3
      AND root.recalled_at IS NULL AND root.expires_at>?3
      AND ${permitsGroupMention('seat')}
    ORDER BY task.assistant_id
  `).bind(actor.membership_id, roomId, now).all()
  return results.map(row => row.assistantId)
}

const hasExternalContact = (from, to) => `(${addedExternalContact(from, to)} OR ${addedExternalContact(to, from)})`

const canReadRoomMail = member => `(
  json_type(mail.payload, '$.roomId') IS NULL OR EXISTS (
    SELECT 1 FROM yigoutong_room_members seat
    WHERE seat.room_id = json_extract(mail.payload, '$.roomId') AND seat.membership_id = ${member}.membership_id
  )
)`

const canReceiveMail = (from, to) => `(
  (json_type(mail.payload, '$.roomId') IS NOT NULL AND ${canReadRoomMail(to)}) OR (
    json_extract(mail.payload, '$.recipientId') = ${to}.user_id
    AND json_type(mail.payload, '$.roomId') IS NULL
    AND (${sharesOrganization(from, to)} OR ${hasExternalContact(from, to)})
  )
)`

// The batch uses the very same audience for authorization and delivery. No separate
// membership read can become stale between creating the receipt and fanning out.
const audience = `
  actor AS (
    SELECT m.* FROM yigoutong_organization_members m
    JOIN users u ON u.id = m.user_id AND u.disabled = 0
    WHERE m.membership_id = ?1
  ),
  audience AS (
    SELECT m.user_id, m.membership_id FROM actor
    JOIN yigoutong_organization_members m ON m.user_id = ?2 AND m.membership_id <> actor.membership_id
    JOIN users u ON u.id = m.user_id AND u.disabled = 0
    WHERE ?3 IS NULL AND (${sharesOrganization('actor', 'm')} OR ${hasExternalContact('actor', 'm')})
    UNION ALL
    SELECT m.user_id, m.membership_id FROM actor
    JOIN yigoutong_rooms r ON r.id = ?3
    JOIN yigoutong_room_members own ON own.room_id = r.id AND own.membership_id = actor.membership_id
    JOIN yigoutong_room_members rm ON rm.room_id = r.id AND rm.membership_id <> actor.membership_id
    JOIN yigoutong_organization_members m ON m.membership_id = rm.membership_id
    JOIN users u ON u.id = m.user_id AND u.disabled = 0
    WHERE ?2 IS NULL
  )
`

// Complete a round only when a real, accepted contributor reply settles its last
// outstanding assignment. These statements run in the same D1 batch as that reply.
function continueGroupRound(db, message, assistantId, attempt) {
  return [
    db.prepare(`UPDATE yigoutong_send_receipts SET group_continuation=(
      SELECT contribution.root_message_id
      FROM yigoutong_room_assistant_mentions contribution
      JOIN yigoutong_history_messages delegation ON delegation.id=contribution.message_id
      JOIN yigoutong_room_assistants lead ON lead.room_id=contribution.room_id
        AND lead.id=json_extract(delegation.payload, '$.senderId')
      JOIN yigoutong_organization_members member ON member.membership_id=lead.owner_membership_id
      JOIN users user ON user.id=member.user_id AND user.disabled=0
      WHERE contribution.message_id=?3 AND contribution.assistant_id=?4 AND contribution.reply_id=?1
        AND contribution.root_message_id IS NOT NULL AND ${permitsGroupMention('lead')}
        AND EXISTS (SELECT 1 FROM json_each(delegation.payload, '$.groupAssignments')
          WHERE json_extract(value, '$.assistantId')=contribution.assistant_id)
        AND NOT EXISTS (
          SELECT 1 FROM yigoutong_room_assistant_mentions pending
          JOIN yigoutong_room_assistants seat ON seat.id=pending.assistant_id AND seat.room_id=pending.room_id
          JOIN yigoutong_organization_members participant ON participant.membership_id=seat.owner_membership_id
          JOIN users active ON active.id=participant.user_id AND active.disabled=0
          WHERE pending.message_id=contribution.message_id AND pending.reply_id IS NULL AND ${permitsGroupMention('seat')}
        )
    ) WHERE id=?1 AND attempt_id=?2`).bind(message.id, attempt, message.replyTo, assistantId),
    db.prepare(`INSERT OR IGNORE INTO yigoutong_room_assistant_mentions (message_id, room_id, assistant_id)
      SELECT receipt.id, ?4, json_extract(delegation.payload, '$.senderId')
      FROM yigoutong_send_receipts receipt JOIN yigoutong_history_messages delegation ON delegation.id=?3
      WHERE receipt.id=?1 AND receipt.attempt_id=?2 AND receipt.group_continuation IS NOT NULL
    `).bind(message.id, attempt, message.replyTo, message.roomId),
    db.prepare(`UPDATE yigoutong_send_receipts SET assistant_mentions=(
      SELECT json_group_array(assistant_id) FROM yigoutong_room_assistant_mentions WHERE message_id=?1
    ) WHERE id=?1 AND attempt_id=?2 AND group_continuation IS NOT NULL`).bind(message.id, attempt)
  ]
}

export async function sendMessage(db, actor, message, fingerprint, reminder, knowledge) {
  const attempt = crypto.randomUUID()
  const now = message.createdAt
  const expires = now + MAIL_TTL_MS
  const attachments = JSON.stringify(message.attachments)
  const mentions = JSON.stringify(message.mentions)
  const route = [actor.membership_id, message.recipientId ?? null, message.roomId ?? null]
  const assistantId = message.senderId === actor.user_id ? null : message.senderId
  const knowledgeAssignments = `SELECT json_group_array(assistant_id) FROM ework_group_knowledge_tasks WHERE message_id=receipt.id`
  const addressed = "CASE WHEN assistant_mentions IS NULL THEN ?1 ELSE json_set(?1, '$.mentions', json(assistant_mentions)) END"
  const reportIds = `SELECT json_group_array(mention.reply_id)
    FROM yigoutong_room_assistant_mentions mention
    JOIN yigoutong_send_receipts report ON report.id=mention.reply_id AND report.recalled_at IS NULL
    WHERE mention.message_id=json_extract(?1, '$.replyTo') AND mention.root_message_id=receipt.group_continuation`
  const payload = `CASE WHEN group_continuation IS NULL THEN (${addressed})
    ELSE json_set((${addressed}), '$.groupContinuation', group_continuation, '$.groupReportIds', json((${reportIds}))) END`
  const results = await db.batch([
    db.prepare(`
      WITH ${audience}
      INSERT OR IGNORE INTO yigoutong_send_receipts
        (id, sender_membership_id, attempt_id, fingerprint, created_at, expires_at, reaction_room)
      SELECT ?4, actor.membership_id, ?5, ?6, ?7, ?8, coalesce(?3, '') FROM actor
      WHERE (${regularRoom('?3')} OR ${knowledge?.replyTask ? '1' : knowledge?.privateChat ? `(?11 IS NULL AND EXISTS (
        SELECT 1 FROM yigoutong_contact_assistant_rooms private_chat
        JOIN yigoutong_organization_members peer ON peer.user_id=private_chat.owner_user_id
        JOIN users target ON target.id=peer.user_id AND target.disabled=0
        JOIN yigoutong_assistant_sync profile ON profile.user_id=target.id AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
        JOIN yigoutong_organization_members requester ON requester.membership_id=private_chat.requester_membership_id
        JOIN users caller ON caller.id=requester.user_id AND caller.disabled=0
        WHERE private_chat.room_id=?3 AND ${knowledge.ownerReply
          ? 'private_chat.shared=1 AND peer.membership_id=actor.membership_id'
          : 'requester.membership_id=actor.membership_id'}
          AND ${contactAssistantEnabled} AND ${canChatWithContactAssistant('requester', 'peer')}
      ))` : '0'})
      AND (EXISTS (SELECT 1 FROM audience) OR EXISTS (
        SELECT 1 FROM yigoutong_room_assistants WHERE room_id=?3 AND owner_membership_id=actor.membership_id
      ))
      AND (?11 IS NULL OR ${reminder ? `EXISTS (
        SELECT 1 FROM yigoutong_group_reminders task
        JOIN yigoutong_room_assistants agent ON agent.room_id=task.room_id AND agent.id=task.assistant_id
        WHERE task.id=?13 AND task.room_id=?3 AND task.assistant_id=?11 AND task.owner_membership_id=actor.membership_id
          AND agent.owner_membership_id=actor.membership_id
          AND task.revision=?14 AND task.body=?16 AND task.state<>'deleted'
          AND (?15 IS NULL OR task.state='enabled' AND task.next_run=?15 AND task.next_run<=?7)
      )` : `EXISTS (
        SELECT 1 FROM yigoutong_room_assistants a
        JOIN yigoutong_room_assistant_mentions mention ON mention.room_id=a.room_id AND mention.assistant_id=a.id
        JOIN yigoutong_send_receipts source ON source.id=mention.message_id AND source.expires_at>?7 AND source.recalled_at IS NULL
        JOIN yigoutong_send_receipts root ON root.id=COALESCE(mention.root_message_id, source.group_continuation, mention.message_id)
          AND root.expires_at>?7 AND root.recalled_at IS NULL
        WHERE a.room_id=?3 AND a.id=?11 AND a.owner_membership_id=actor.membership_id AND ${permitsGroupMention('a')}
          AND mention.message_id=?12 AND mention.reply_id IS NULL
          ${knowledge?.enabled ? knowledge.replyTask ? `AND EXISTS (${authorizedHostedReply})` : `AND NOT EXISTS (
            SELECT 1 FROM ework_group_knowledge_tasks task WHERE task.message_id=mention.message_id AND task.assistant_id=a.id
          )` : ''}
          ${knowledge?.enabled && knowledge.replyTask ? '' : `AND (json_array_length(?10)=0 OR (
            mention.root_message_id IS NULL AND (
              (source.group_continuation IS NULL AND source.sender_membership_id=actor.membership_id)
              OR (source.group_continuation IS NOT NULL AND root.sender_membership_id=actor.membership_id)
            )
          ))`}
      )`})
      AND (?11 IS NOT NULL OR NOT EXISTS (
        SELECT 1 FROM json_each(?9) mention
        WHERE mention.value <> actor.user_id AND NOT EXISTS (
          SELECT 1 FROM audience WHERE audience.user_id = mention.value
          UNION ALL
          SELECT 1 FROM yigoutong_room_assistants a JOIN yigoutong_organization_members m ON m.membership_id=a.owner_membership_id
          JOIN users u ON u.id=m.user_id AND u.disabled=0
          WHERE a.room_id=?3 AND a.id=mention.value
        )
      ))
      AND NOT EXISTS (
        SELECT 1 FROM json_each(?10) expected
        WHERE NOT EXISTS (
          SELECT 1 FROM yigoutong_attachments a
          WHERE a.id = json_extract(expected.value, '$.id') AND a.owner_membership_id = actor.membership_id
          AND a.name = json_extract(expected.value, '$.name') AND a.mime = json_extract(expected.value, '$.mime')
          AND a.size = json_extract(expected.value, '$.size')
          AND a.ready = 1 AND a.message_id IS NULL AND a.expires_at > ?7
        )
      )
    `).bind(...route, message.id, attempt, fingerprint, now, expires, mentions, attachments,
      assistantId, message.replyTo ?? null, ...(reminder ? [reminder.id, reminder.revision, reminder.dueAt, message.text]
        : knowledge?.replyTask ? [knowledge.replyTask, message.text] : [])),
    ...(knowledge?.sharedRequest ? [db.prepare(`
      INSERT OR IGNORE INTO yigoutong_room_members(room_id, membership_id)
      SELECT chat.room_id, owner.membership_id FROM yigoutong_contact_assistant_rooms chat
      JOIN yigoutong_organization_members owner ON owner.user_id=chat.owner_user_id
      JOIN yigoutong_send_receipts receipt ON receipt.id=?2 AND receipt.attempt_id=?3
        AND receipt.sender_membership_id=chat.requester_membership_id
      WHERE chat.room_id=?1 AND chat.shared=1
    `).bind(message.roomId, message.id, attempt)] : []),
    ...(message.roomId && message.mentions.length ? [db.prepare(`
      INSERT OR IGNORE INTO yigoutong_room_assistant_mentions (message_id, room_id, assistant_id, root_message_id, correction)
      SELECT receipt.id, a.room_id, a.id, COALESCE(parent.root_message_id, source.group_continuation, parent.message_id),
        source.group_continuation IS NOT NULL
      FROM yigoutong_send_receipts receipt
      JOIN yigoutong_room_assistants a ON a.room_id=?3
      JOIN yigoutong_organization_members owner ON owner.membership_id=a.owner_membership_id
      JOIN users u ON u.id=owner.user_id AND u.disabled=0
      JOIN json_each(?4) mention ON mention.value=a.id
      LEFT JOIN yigoutong_room_assistant_mentions parent ON parent.room_id=?3 AND parent.assistant_id=?5 AND parent.message_id=?6
      LEFT JOIN yigoutong_send_receipts source ON source.id=parent.message_id
      WHERE receipt.id=?1 AND receipt.attempt_id=?2 AND (?5 IS NULL OR (a.id<>?5 AND parent.message_id IS NOT NULL))
        -- One correction round only, to accepted seats on this lead's original
        -- dispatch. Its replyTo still has to be the human request, so a
        -- correction cannot itself open another round.
        AND (source.group_continuation IS NULL OR (?7=1 AND ?8=1 AND EXISTS (
          SELECT 1 FROM yigoutong_history_messages trigger_message
          JOIN yigoutong_history_messages first_dispatch ON first_dispatch.id=json_extract(trigger_message.payload,'$.replyTo')
          JOIN yigoutong_room_assistant_mentions assigned ON assigned.message_id=first_dispatch.id AND assigned.assistant_id=a.id
          JOIN yigoutong_send_receipts prior ON prior.id=first_dispatch.id AND prior.recalled_at IS NULL
          WHERE trigger_message.id=source.id AND assigned.room_id=?3 AND assigned.root_message_id=source.group_continuation AND assigned.correction=0
            AND json_extract(first_dispatch.payload,'$.senderId')=?5
            AND json_extract(first_dispatch.payload,'$.replyTo')=source.group_continuation
        )))
        AND (?7=0 OR parent.root_message_id IS NULL) AND ${permitsGroupMention('a')}
    `).bind(message.id, attempt, message.roomId, mentions, assistantId, message.replyTo ?? null, message.groupAssignments?.length ? 1 : 0, knowledge?.enabled ? 1 : 0)] : []),
    ...(assistantId && message.mentions.length ? [db.prepare(`
      UPDATE yigoutong_send_receipts SET assistant_mentions=(
        SELECT json_group_array(assistant_id) FROM (
          SELECT assistant_id FROM yigoutong_room_assistant_mentions WHERE message_id=?1 ORDER BY assistant_id
        )
      ) WHERE id=?1 AND attempt_id=?2
    `).bind(message.id, attempt)] : []),
    ...(!assistantId && message.roomId && message.mentions.length ? [db.prepare(`
      UPDATE yigoutong_send_receipts SET assistant_mentions=(
        SELECT json_group_array(value) FROM (
          SELECT mention.value FROM json_each(?3) mention
          WHERE NOT EXISTS (SELECT 1 FROM yigoutong_room_assistants a WHERE a.room_id=?4 AND a.id=mention.value)
            OR EXISTS (SELECT 1 FROM yigoutong_room_assistant_mentions WHERE message_id=?1 AND assistant_id=mention.value)
          ORDER BY mention.key
        )
      ) WHERE id=?1 AND attempt_id=?2
    `).bind(message.id, attempt, mentions, message.roomId)] : []),
    ...(assistantId && !reminder ? [db.prepare(`
      UPDATE yigoutong_room_assistant_mentions SET reply_id=?1, typing_until=NULL
      WHERE room_id=?3 AND assistant_id=?4 AND message_id=?5
        AND EXISTS (SELECT 1 FROM yigoutong_send_receipts WHERE id=?1 AND attempt_id=?2)
    `).bind(message.id, attempt, message.roomId, assistantId, message.replyTo)] : []),
    ...(knowledge?.continuationClient && message.groupAssignments?.length ? [db.prepare(
      'UPDATE yigoutong_send_receipts SET group_local_synthesis=1 WHERE id=? AND attempt_id=?'
    ).bind(message.id, attempt)] : []),
    ...(knowledge?.enabled && assistantId && !reminder ? continueGroupRound(db, message, assistantId, attempt) : []),
    ...(knowledge?.enabled && message.roomId && (knowledge.questions || assistantId)
      ? enqueueGroupKnowledge(db, message, attempt, knowledge.questions) : []),
    db.prepare(`
      INSERT INTO yigoutong_mail (id, payload, created_at, expires_at)
      SELECT id, ${knowledge?.enabled && message.roomId ? `CASE WHEN EXISTS (
        SELECT 1 FROM ework_group_knowledge_tasks WHERE message_id=receipt.id
      ) THEN json_set(${payload}, '$.groupKnowledgeAssignments', json((${knowledgeAssignments}))) ELSE (${payload}) END` : payload},
        created_at, expires_at FROM yigoutong_send_receipts receipt
      WHERE id = ?2 AND attempt_id = ?3
    `).bind(JSON.stringify({ ...message, recallUntil: expires }), message.id, attempt),
    db.prepare(`
      WITH ${audience}
      INSERT INTO yigoutong_deliveries (message_id, membership_id, created_at)
      SELECT receipt.id, audience.membership_id, receipt.created_at
      FROM audience CROSS JOIN yigoutong_send_receipts receipt
      WHERE receipt.id = ?4 AND receipt.attempt_id = ?5
    `).bind(...route, message.id, attempt),
    // Automated messages have no local outbox for their owner, so include them
    // in the inbox as well as the rest of the room.
    ...(reminder || knowledge?.replyTask ? [db.prepare(`
      INSERT OR IGNORE INTO yigoutong_deliveries (message_id, membership_id, created_at)
      SELECT id, sender_membership_id, created_at FROM yigoutong_send_receipts
      WHERE id=?1 AND attempt_id=?2
    `).bind(message.id, attempt)] : []),
    db.prepare(`
      UPDATE yigoutong_attachments SET message_id = ?1, expires_at = ?2
      WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(?3))
      AND EXISTS (SELECT 1 FROM yigoutong_send_receipts WHERE id = ?1 AND attempt_id = ?4)
    `).bind(message.id, expires, attachments, attempt),
    db.prepare(`
      SELECT receipt.sender_membership_id, receipt.created_at, receipt.fingerprint, receipt.expires_at, receipt.recalled_at, receipt.assistant_mentions,
        ${knowledge?.enabled && message.roomId ? `(${knowledgeAssignments})` : 'NULL'} AS knowledge_assignments,
        EXISTS (SELECT 1 FROM yigoutong_recall_audience WHERE message_id = receipt.id
          AND membership_id = receipt.sender_membership_id) AS can_recall,
        receipt.group_continuation, json_extract(history.payload, '$.groupReportIds') AS group_report_ids
      FROM yigoutong_send_receipts receipt LEFT JOIN yigoutong_history_messages history ON history.id=receipt.id WHERE receipt.id = ?
    `).bind(message.id)
  ])
  const saved = results.at(-1).results[0]
  if (!saved || saved.sender_membership_id !== actor.membership_id) return { result: 'unavailable' }
  if (saved.fingerprint !== fingerprint) return { result: 'conflict' }
  if (saved.recalled_at !== null) return { result: 'recalled' }
  return { result: 'accepted', createdAt: saved.created_at, recallUntil: saved.can_recall ? saved.expires_at : undefined,
    groupContinuation: saved.group_continuation ?? undefined,
    groupReportIds: saved.group_report_ids === null ? undefined : JSON.parse(saved.group_report_ids),
    assistantMentions: saved.assistant_mentions === null ? undefined : JSON.parse(saved.assistant_mentions),
    knowledgeAssignments: saved.knowledge_assignments === null ? undefined : JSON.parse(saved.knowledge_assignments) }
}

export async function recallMessage(db, actor, id, now) {
  const owned = `id = ?1 AND sender_membership_id = ?2 AND expires_at > ?3
    AND EXISTS (SELECT 1 FROM yigoutong_organization_members member
      JOIN users ON users.id = member.user_id AND users.disabled = 0 WHERE member.membership_id = ?2)`
  const recalled = `SELECT id FROM yigoutong_send_receipts WHERE ${owned} AND recalled_at IS NOT NULL`
  const args = [id, actor.membership_id, now]
  const [, , , result] = await db.batch([
    db.prepare(`
      UPDATE yigoutong_send_receipts SET recalled_at = ?3, expires_at = ?4
      WHERE ${owned} AND recalled_at IS NULL
      AND EXISTS (SELECT 1 FROM yigoutong_recall_audience WHERE message_id = ?1 AND membership_id = ?2)
    `).bind(...args, now + MAIL_TTL_MS),
    db.prepare(`UPDATE yigoutong_attachments SET expires_at = 0 WHERE message_id IN (${recalled})`).bind(...args),
    db.prepare(`DELETE FROM yigoutong_mail WHERE id IN (${recalled})`).bind(...args),
    db.prepare(recalled).bind(...args)
  ])
  return result.results.length > 0
}

export async function readRecalls(db, actor, now) {
  const rows = await db.prepare(`
    SELECT receipt.id FROM yigoutong_recall_audience audience
    JOIN yigoutong_send_receipts receipt ON receipt.id = audience.message_id
    WHERE audience.membership_id = ?1 AND audience.acknowledged = 0
    AND receipt.recalled_at IS NOT NULL AND receipt.expires_at > ?2
    ORDER BY receipt.recalled_at, receipt.id LIMIT 100
  `).bind(actor.membership_id, now).all()
  return rows.results.map(row => row.id)
}

const reactionTargets = `WITH targets AS (
  SELECT receipt.id FROM json_each(?2) input
  JOIN yigoutong_send_receipts receipt ON receipt.id = input.value
  JOIN yigoutong_recall_audience audience ON audience.message_id = receipt.id AND audience.membership_id = ?1
  JOIN yigoutong_organization_members viewer ON viewer.membership_id = audience.membership_id
  JOIN users viewer_user ON viewer_user.id = viewer.user_id AND viewer_user.disabled = 0
  WHERE receipt.expires_at > ?3 AND receipt.recalled_at IS NULL AND (
    EXISTS (SELECT 1 FROM yigoutong_room_members seat
      WHERE seat.membership_id = viewer.membership_id AND seat.room_id = coalesce(
        receipt.reaction_room,
        (SELECT room_id FROM yigoutong_room_assistant_mentions WHERE reply_id = receipt.id LIMIT 1),
        (SELECT room_id FROM yigoutong_room_assistant_mentions WHERE message_id = receipt.id LIMIT 1)
      ))
    OR (receipt.reaction_room = '' AND EXISTS (
      SELECT 1 FROM yigoutong_recall_audience peer
      JOIN yigoutong_organization_members member ON member.membership_id = peer.membership_id
      JOIN users peer_user ON peer_user.id = member.user_id AND peer_user.disabled = 0
      WHERE peer.message_id = receipt.id AND peer.membership_id <> viewer.membership_id
        AND (${sharesOrganization('viewer', 'member')} OR ${hasExternalContact('viewer', 'member')})
    ))
  )
)`

const readReactionRows = `${reactionTargets}
  SELECT targets.id, reactions.emoji, reactors.user_id, ${displayNameColumn('reactor_user')} AS name FROM targets
  LEFT JOIN yigoutong_message_reactions reactions ON reactions.message_id = targets.id
  LEFT JOIN yigoutong_organization_members reactors ON reactors.membership_id = reactions.membership_id
  LEFT JOIN users reactor_user ON reactor_user.id = reactors.user_id AND reactor_user.disabled = 0
  ORDER BY targets.id, reactions.created_at, reactors.user_id, reactions.emoji`

function collectReactions(rows) {
  const messages = new Map()
  for (const row of rows.results) {
    if (!messages.has(row.id)) messages.set(row.id, { id: row.id, reactions: [] })
    if (row.name && row.emoji) messages.get(row.id).reactions.push({ emoji: row.emoji, userId: row.user_id, name: row.name })
  }
  return [...messages.values()]
}

export async function readMessageReactions(db, actor, ids, now) {
  return collectReactions(await db.prepare(readReactionRows).bind(actor.membership_id, JSON.stringify(ids), now).all())
}

export async function setMessageReaction(db, actor, id, emoji, active, now, limit) {
  const base = [actor.membership_id, JSON.stringify([id]), now]
  const mutation = active ? `
    INSERT OR IGNORE INTO yigoutong_message_reactions (message_id, membership_id, emoji, created_at)
    SELECT targets.id, ?1, ?4, ?3 FROM targets
    WHERE (SELECT count(*) FROM yigoutong_message_reactions WHERE message_id = targets.id AND membership_id = ?1) < ?5`
    : `DELETE FROM yigoutong_message_reactions WHERE membership_id = ?1 AND emoji = ?4 AND message_id IN (SELECT id FROM targets)`
  const [, state] = await db.batch([
    db.prepare(`${reactionTargets} ${mutation}`).bind(...base, emoji, ...(active ? [limit] : [])),
    db.prepare(readReactionRows).bind(...base)
  ])
  return collectReactions(state)[0]?.reactions
}

export async function readInbox(db, actor, now) {
  const rows = await db.prepare(`
    SELECT mail.payload, sender.user_id AS sender_id, ${displayNameColumn('sender_user')} AS sender_name FROM yigoutong_deliveries delivery
    JOIN yigoutong_mail mail ON mail.id = delivery.message_id AND mail.expires_at > ?2
    JOIN yigoutong_send_receipts receipt ON receipt.id = mail.id
    JOIN yigoutong_organization_members sender ON sender.membership_id = receipt.sender_membership_id
    JOIN users sender_user ON sender_user.id = sender.user_id AND sender_user.disabled = 0
    JOIN yigoutong_organization_members own ON own.membership_id = delivery.membership_id
    JOIN users own_user ON own_user.id = own.user_id AND own_user.disabled = 0
    WHERE delivery.membership_id = ?1 AND ${canReceiveMail('sender', 'own')}
      AND NOT ${accountDeletedMessage('own.user_id', 'mail.id', 'mail.payload', 'mail.created_at')}
    ORDER BY delivery.created_at, delivery.message_id LIMIT 100
  `).bind(actor.membership_id, now).all()
  return rows.results.map(row => {
    const message = JSON.parse(row.payload)
    return message.senderId === row.sender_id ? { ...message, senderName: row.sender_name } : message
  })
}

export function acknowledge(db, actor, ids, recalls) {
  const deliveries = db.prepare(`
    DELETE FROM yigoutong_deliveries WHERE membership_id = ?
    AND message_id IN (SELECT value FROM json_each(?))
  `).bind(actor.membership_id, JSON.stringify(ids))
  if (!recalls.length) return deliveries.run()
  return db.batch([deliveries, db.prepare(`
    UPDATE yigoutong_recall_audience SET acknowledged = 1 WHERE membership_id = ?
    AND message_id IN (SELECT value FROM json_each(?))
    AND EXISTS (SELECT 1 FROM yigoutong_send_receipts WHERE id = message_id AND recalled_at IS NOT NULL)
  `).bind(actor.membership_id, JSON.stringify(recalls))])
}

export async function reserveAttachment(db, actor, attachment, fingerprint, now) {
  const [, result] = await db.batch([
    db.prepare(`
      INSERT OR IGNORE INTO yigoutong_attachments
        (id, owner_membership_id, object_key, name, mime, size, fingerprint, expires_at)
      SELECT ?, member.membership_id, ?, ?, ?, ?, ?, ?
      FROM yigoutong_organization_members member JOIN users u ON u.id = member.user_id
      WHERE member.membership_id = ? AND u.disabled = 0
    `).bind(attachment.id, 'messages/' + crypto.randomUUID(), attachment.name, attachment.mime,
      attachment.size, fingerprint, now + UPLOAD_TTL_MS, actor.membership_id),
    db.prepare(`
      SELECT a.object_key, a.name, a.mime, a.size, a.fingerprint, a.ready
      FROM yigoutong_attachments a
      JOIN yigoutong_organization_members owner ON owner.membership_id = a.owner_membership_id
      JOIN users u ON u.id = owner.user_id AND u.disabled = 0
      WHERE a.id = ?1 AND a.owner_membership_id = ?2 AND (
        a.expires_at > ?3 OR EXISTS (
          SELECT 1 FROM yigoutong_send_receipts receipt
          WHERE receipt.id = a.message_id AND receipt.expires_at > ?3
        )
      )
    `).bind(attachment.id, actor.membership_id, now)
  ])
  const reserved = result.results[0]
  if (!reserved || reserved.fingerprint !== fingerprint || reserved.name !== attachment.name ||
    reserved.mime !== attachment.mime || reserved.size !== attachment.size) return null
  return reserved
}

export async function finishAttachment(db, actor, key, now) {
  const result = await db.prepare(`
    UPDATE yigoutong_attachments SET ready = 1 WHERE object_key = ? AND expires_at > ?
    AND EXISTS (
      SELECT 1 FROM yigoutong_organization_members m JOIN users u ON u.id = m.user_id AND u.disabled = 0
      WHERE m.membership_id = ?
    )
  `).bind(key, now, actor.membership_id).run()
  return result.meta.changes > 0
}

export function accessibleAttachment(db, actor, id, now) {
  return db.prepare(`
    SELECT a.object_key, a.name, a.mime, a.size FROM yigoutong_attachments a
    JOIN yigoutong_organization_members owner ON owner.membership_id = a.owner_membership_id
    JOIN users owner_user ON owner_user.id = owner.user_id AND owner_user.disabled = 0
    JOIN yigoutong_organization_members own ON own.membership_id = ?1
    JOIN users own_user ON own_user.id = own.user_id AND own_user.disabled = 0
    WHERE a.id = ?2 AND a.ready = 1 AND a.expires_at > ?3 AND (
      (a.message_id IS NULL AND a.owner_membership_id = own.membership_id)
      OR EXISTS (
        SELECT 1 FROM yigoutong_mail mail
        JOIN yigoutong_send_receipts receipt ON receipt.id = mail.id AND receipt.sender_membership_id = owner.membership_id
        WHERE mail.id = a.message_id AND mail.expires_at > ?3
          AND NOT ${accountDeletedMessage('own.user_id', 'mail.id', 'mail.payload', 'mail.created_at')} AND (
          (a.owner_membership_id = own.membership_id AND ${canReadRoomMail('own')}) OR (
            ${canReceiveMail('owner', 'own')} AND EXISTS (
              SELECT 1 FROM yigoutong_deliveries pending
              WHERE pending.message_id = mail.id AND pending.membership_id = own.membership_id
            )
          )
        )
      )
    )
  `).bind(actor.membership_id, id, now).first()
}

export async function removeExpired(db, bucket, now) {
  await db.prepare(`
    DELETE FROM yigoutong_room_assistant_departures WHERE id IN (
      SELECT id FROM yigoutong_room_assistant_departures WHERE created_at <= ? ORDER BY created_at LIMIT 1000
    )
  `).bind(now - MAIL_TTL_MS).run()
  await db.prepare(`
    DELETE FROM yigoutong_room_join_notices WHERE id IN (
      SELECT id FROM yigoutong_room_join_notices WHERE created_at <= ? ORDER BY created_at LIMIT 1000
    )
  `).bind(now - MAIL_TTL_MS).run()
  await db.prepare(`
    DELETE FROM yigoutong_send_receipts WHERE id IN (
      SELECT id FROM yigoutong_send_receipts WHERE expires_at <= ? ORDER BY expires_at LIMIT 1000
    )
  `).bind(now).run()
  await removeUnusedHistory(db, bucket, now)
  const { results: objects } = await db.prepare(`
    SELECT object_key FROM yigoutong_attachments a
    WHERE expires_at <= ? AND NOT ${hasArchivedAudience('a.message_id')} ORDER BY expires_at LIMIT 1000
  `).bind(now).all()
  if (!objects.length) return
  const keys = objects.map(row => row.object_key)
  await bucket.delete(keys)
  await db.prepare(`
    DELETE FROM yigoutong_attachments WHERE object_key IN (SELECT value FROM json_each(?)) AND expires_at <= ?
  `).bind(JSON.stringify(keys), now).run()
}
