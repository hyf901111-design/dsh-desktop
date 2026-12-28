import { playback, noticeMediaResponse } from '../../packages/digital-efund/tools/notice-media.mjs'
import {
  arrange, areaForVenue, efundOrganization, emptyArea, floorCapacity, isVenue, venuePlans, withOfficeMembers,
} from '../../packages/digital-efund/tools/seating.mjs'
import { primaryName, readAppearance, readVoice } from '../../packages/digital-efund/tools/appearance.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// Do not return profile text, memory, tools or the model to either caller.
export const officeCandidates = `
  SELECT u.id, m.membership_id AS membershipId, u.username, u.display_name AS displayName,
    CASE WHEN u.disabled THEN 'disabled' WHEN profile.payload IS NULL THEN 'missing'
      WHEN NOT (${contactAssistantEnabled}) THEN 'closed' ELSE 'available' END AS status,
    CASE WHEN u.disabled=0 AND ${contactAssistantEnabled} THEN coalesce(p.venue,'office') END AS presenceVenue,
    json_extract(profile.payload,'$.character') AS character,
    CASE WHEN u.disabled=0 AND ${contactAssistantEnabled} AND json_type(profile.payload,'$.appearance')='object'
      THEN json_extract(profile.payload,'$.appearance') END AS appearanceJson
  FROM yigoutong_org_assignments m JOIN users u ON u.id=m.user_id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id
    AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  LEFT JOIN digital_office_presence p ON p.user_id=u.id
  WHERE m.organization_id=?1`

const plans = row => row?.areas ? JSON.parse(row.areas) : [{ ...emptyArea('main', '主办公区'), mode: 'all' }]

export async function officeSettings(db, orgId) {
  const [settings, candidates] = await db.batch([
    db.prepare(`SELECT revision, current_area AS currentId, areas, updated_at AS updatedAt
      FROM digital_office_settings WHERE organization_id=?`).bind(orgId),
    db.prepare(officeCandidates + ' ORDER BY u.id').bind(orgId)
  ])
  const row = settings.results[0]
  const members = candidates.results.map(({appearanceJson, ...m}) => {
    const appearance = appearanceJson && readAppearance(JSON.parse(appearanceJson))
    return {...m, available: m.status === 'available', name: primaryName(m.displayName || m.username),
      ...(appearance && {appearance})}
  })
  const areas = plans(row)
  return { revision: row?.revision ?? 0, currentId: row?.currentId ?? 'main', updatedAt: row?.updatedAt, areas, members }
}

export { isVenue }

// Read through the signed-in user's current memberships in this query.
// Neither seat assignments nor an organization selected by a frame grant access.
export async function townNotices(db, userId, before) {
  const limit = 8
  const { results } = await db.prepare(`SELECT n.id, n.title, n.body, n.published_at AS publishedAt,
      n.updated_at AS updatedAt, o.name AS organization,
      n.revision, n.media
    FROM yigoutong_org_assignments m
    JOIN yigoutong_organizations o ON o.id=m.organization_id
    JOIN digital_office_notices n ON n.organization_id=o.id
    WHERE m.user_id=? AND n.withdrawn_at IS NULL AND n.id<?
    ORDER BY n.id DESC LIMIT ?`).bind(userId, before, limit + 1).all()
  const items = results.slice(0, limit).map(({revision, media, ...item}) =>
    media ? {...item, media:playback({revision, media})} : item)
  return { items, before: results.length > limit ? items[limit - 1].id : null }
}

// Poll just the latest poster reference while the map is visible. Never
// return all eight images in a page, or an obsolete revision after an edit.
export async function townPoster(db, userId, bucket, ref) {
  const scope = `FROM digital_office_notices n JOIN yigoutong_org_assignments m ON m.organization_id=n.organization_id
    WHERE m.user_id=? AND n.withdrawn_at IS NULL`
  if (!ref) {
    const row = await db.prepare(`SELECT n.id, n.media, n.revision ${scope} ORDER BY n.id DESC LIMIT 1`).bind(userId).first()
    return row?.media ? {id:row.id, media:playback(row)} : { id: null }
  }
  const row = await db.prepare(`SELECT n.media ${scope} AND n.id=? AND n.revision=? AND n.media IS NOT NULL`)
    .bind(userId, ref[0], ref[1]).first()
  return noticeMediaResponse(bucket, row, ref[2])
}

// Fetch the signed-in account's assignments, never an organization supplied
// by the scene. Keep membership ids and configuration revisions server-side.
const activeAreas = `
  SELECT mine.organization_id AS orgId, mine.membership_id AS membershipId,
    coalesce(s.revision,0) AS revision, coalesce(s.current_area,'main') AS currentId, s.areas
  FROM yigoutong_org_assignments mine
  LEFT JOIN digital_office_settings s ON s.organization_id=mine.organization_id
  WHERE mine.user_id=?1 ORDER BY mine.organization_id`
const publicProfile = `profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'`
const myPresence = `
  SELECT coalesce(p.venue,'office') AS venue, coalesce(p.revision,0) AS revision,
    (${contactAssistantEnabled}) AS available
  FROM users u LEFT JOIN digital_office_presence p ON p.user_id=u.id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
  WHERE u.id=?1 AND u.disabled=0`
const peers = `
  SELECT m.organization_id AS orgId, m.membership_id AS membershipId, u.id, 1 AS available,
    coalesce(p.venue,'office') AS venue, json_extract(profile.payload,'$.voice') AS voice
  FROM yigoutong_org_assignments mine
  JOIN yigoutong_org_assignments m ON m.organization_id=mine.organization_id
  JOIN users u ON u.id=m.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
  LEFT JOIN digital_office_presence p ON p.user_id=u.id
  WHERE mine.user_id=?1 AND (?2 IS NULL OR m.organization_id IN (SELECT value FROM json_each(?2)))
    AND ${contactAssistantEnabled} ORDER BY m.organization_id,u.id`

function activeOffice(row) {
  const office = plans(row).find(a => a.id === row.currentId)
  if (!office) throw Error('Missing active office')
  return { ...row, office, members: [], present: new Set() }
}

// These are independent office plans. Only a viewer's own memberships can
// match them. An organization name or a request parameter never grants access.
export function officeOrganizations(env) {
  return [env.DIGITAL_FUKAI_ORGANIZATION_ID, env.DIGITAL_PRIVATE_OFFICE_ORGANIZATION_ID].filter(Boolean)
}

function admits(group, venue, officeIds) {
  if (venue === 'office' && !officeIds.includes(group.orgId)) return false
  const area = withOfficeMembers(areaForVenue(group.office, venue), group.office)
  return area.mode === 'all' || area.members.includes(group.membershipId)
}

// Resolve the pair in one read. Two independent grants (or an existing
// contact room) must never substitute for a shared, active venue grant.
export async function officeSpeaker(db, self, owner, venue, officeIds) {
  if (self === owner) return
  const { results } = await db.prepare(`
    SELECT mine.*, peer.membership_id AS peerId, me.revision AS myLocation,
      coalesce(p.revision,0) AS peerLocation, profile.revision AS profileRevision,
      coalesce(nullif(trim(u.display_name),''),u.username) AS speakerName,
      json_extract(profile.payload,'$.persona','$.model','$.skillIds','$.instructionSkills') AS settings
    FROM (${activeAreas}) mine
    JOIN (${myPresence}) me ON me.available AND me.venue=?3
    JOIN yigoutong_org_assignments peer ON peer.organization_id=mine.orgId AND peer.user_id=?2
    JOIN users u ON u.id=peer.user_id AND u.disabled=0
    JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
    LEFT JOIN digital_office_presence p ON p.user_id=u.id
    WHERE coalesce(p.venue,'office')=?3 AND ${contactAssistantEnabled}
    ORDER BY mine.orgId`).bind(self,owner,venue).all()
  for (const row of results) {
    const area = activeOffice(row)
    if (!admits(area, venue, officeIds) ||
        !admits({...area,membershipId:row.peerId}, venue, officeIds)) continue
    const [persona, model, skillIds, instructionSkills] = JSON.parse(row.settings)
    return {
      name: primaryName(row.speakerName), profile: { persona, model, skillIds, instructionSkills },
      revision: JSON.stringify([row.orgId,row.revision,row.membershipId,row.peerId,
        row.myLocation,row.peerLocation,row.profileRevision,row.speakerName]),
    }
  }
}

// A change is a preference, not a grant. Check both the profile and the
// membership that allowed this venue in the same statement as the write.
export async function setOfficePresence(db, userId, venue, revision, officeIds) {
  const { results } = await db.prepare(activeAreas).bind(userId).all()
  const grants = results.map(activeOffice).filter(group => admits(group, venue, officeIds))
    .map(({ membershipId, revision }) => ({ membershipId, revision }))
  if (!grants.length && (results.length || venue === 'office')) return 'denied'
  const changed = await db.prepare(`
    INSERT INTO digital_office_presence(user_id,venue,revision,updated_at)
    SELECT u.id,?2,?3+1,unixepoch() FROM users u
    JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
    WHERE u.id=?1 AND u.disabled=0 AND ${contactAssistantEnabled}
      AND ((?4='[]' AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=u.id))
        OR EXISTS (SELECT 1 FROM json_each(?4) g JOIN yigoutong_org_assignments m
          ON m.membership_id=json_extract(g.value,'$.membershipId') AND m.user_id=u.id
          LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
          WHERE coalesce(s.revision,0)=json_extract(g.value,'$.revision')))
      AND (?3=0 OR EXISTS (SELECT 1 FROM digital_office_presence WHERE user_id=u.id AND revision=?3))
    ON CONFLICT(user_id) DO UPDATE SET venue=excluded.venue,revision=excluded.revision,updated_at=excluded.updated_at
      WHERE digital_office_presence.revision=?3
    RETURNING revision`).bind(userId, venue, revision, JSON.stringify(grants)).first()
  if (changed) return 'saved'
  const me = await db.prepare(myPresence).bind(userId).first()
  return me?.available ? 'stale' : 'denied'
}

// Merge independent floor plans without moving an unconflicted fixed desk.
// Preserve the primary plan on ties and never claim a reserved scene position.
export function combineSeats(candidates, venue) {
  const occupied = new Set(), counts = new Map(), placed = new Map()
  const free = (floor, id) => !occupied.has(floor + '/' + id) && (counts.get(floor) ?? 0) < floorCapacity
  function place(userId, floor, deskId) {
    occupied.add(floor + '/' + deskId)
    counts.set(floor, (counts.get(floor) ?? 0) + 1)
    placed.set(userId, { userId, floor, deskId })
  }
  for (const fixed of [true, false]) {
    for (const seat of candidates) {
      const { userId, floor, deskId } = seat
      if (seat.fixed === fixed && !placed.has(userId) && free(floor, deskId)) place(userId, floor, deskId)
    }
  }
  let floor = 1
  for (const { userId } of candidates) {
    if (placed.has(userId)) continue
    while (counts.get(floor) >= floorCapacity) floor++
    place(userId, floor, venuePlans[venue].automaticDesks.find(id => free(floor, id)))
  }
  return [...placed.values()]
}

// Intersect the chat directory with current shared assignments, the current
// area's allowlist and the owner's single account-wide scene. External contacts,
// private chats and shared rooms are not organization memberships.
export async function applyOfficeDirectory(db, directory, venue = 'office', officeIds) {
  const self = directory.self.id
  const fukai = venue === 'office'
  // Keep all of the viewer's grants for the venue switcher, but fetch peer
  // profiles only from shared organizations that can populate this scene.
  const [mine, areas, people] = await db.batch([
    db.prepare(myPresence).bind(self),
    db.prepare(activeAreas).bind(self),
    db.prepare(peers).bind(self, fukai ? JSON.stringify(officeIds) : null),
  ])
  const me = mine.results[0]
  if (!me) throw Error('Inactive account')
  const orgs = directory.organizations ?? (directory.organization ? [directory.organization] : [])
  const eligible = fukai ? orgs.filter(o => officeIds.includes(o.id)) : orgs
  const anchor = efundOrganization(eligible) ?? eligible[0] ?? efundOrganization(orgs) ?? orgs[0]
  const groups = new Map(areas.results.map(row => [row.orgId, activeOffice(row)]))
  if (orgs.length !== groups.size || !orgs.every(org => groups.has(org.id))) throw Error('Organization changed')
  const contacts = new Map(directory.contacts.map(c => [c.id, c.organizationIds ?? (orgs.length === 1 ? [anchor.id] : [])]))
  const assistants = new Set(directory.contactAssistants?.filter(a => !a.unavailable).map(a => a.ownerId))
  const voices = new Map()
  for (const person of people.results) {
    if (fukai && !officeIds.includes(person.orgId)) continue
    const group = groups.get(person.orgId)
    group.members.push(person)
    if (person.venue !== venue) continue
    if (person.id !== self && (!assistants.has(person.id) || !contacts.get(person.id)?.includes(person.orgId))) continue
    group.present.add(person.id)
    if (readVoice(person.voice)) voices.set(person.id, person.voice)
  }
  const ordered = [...groups.values()].sort((a, b) => Number(b.orgId === anchor?.id) - Number(a.orgId === anchor?.id))
  const plansForVenue = fukai ? ordered.filter(group => officeIds.includes(group.orgId)) : ordered
  const office = plansForVenue[0]?.office ?? emptyArea('private', fukai ? venuePlans.office.name : '个人空间')
  const allowed = me.available ? Object.keys(venuePlans).filter(id =>
    ordered.length ? ordered.some(g => admits(g, id, officeIds)) : id !== 'office') : []
  const candidates = plansForVenue.flatMap(group =>
    arrange(areaForVenue(group.office, venue), group.members, group.office).filter(seat => group.present.has(seat.userId)))
  if (!fukai && !ordered.length && me.available && me.venue === venue)
    candidates.push({ userId: self, floor: 1, deskId: venuePlans[venue].automaticDesks[0], fixed: false })
  const seats = combineSeats(candidates, venue)
  const visible = new Set(seats.map(s => s.userId))
  directory.contacts = directory.contacts.filter(c => visible.has(c.id))
  if (fukai && eligible.length) {
    directory.organization = anchor
    if (directory.self.organizationIds) directory.self.organizationIds = eligible.map(o => o.id)
    if (eligible.length === 1) {
      delete directory.organizations
      for (const contact of directory.contacts) delete contact.organizationIds
    } else {
      directory.organizations = eligible
      for (const contact of directory.contacts) contact.organizationIds = contact.organizationIds.filter(id => officeIds.includes(id))
    }
  }
  directory.externalContacts = []
  delete directory.personalContacts
  directory.rooms = []
  if (directory.contactAssistants) directory.contactAssistants = directory.contactAssistants
    .filter(a => visible.has(a.ownerId) && !a.unavailable)
    .map(a => voices.has(a.ownerId) ? { ...a, voice: voices.get(a.ownerId) } : a)
  directory.digitalOffice = {
    id: office.id, name: office.name, organizationId: anchor?.id ?? null, layout: venuePlans[venue].layout, seats,
    presence: { venue: me.venue, revision: me.revision, allowed },
  }
}
