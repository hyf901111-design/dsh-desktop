import { changeDesk, hasOfficeDesks, officeDesks, projectDesks } from './office-desks.js'
import { playback, noticeMediaResponse } from '../../packages/digital-efund/tools/notice-media.mjs'
import {
  arrange, areaForVenue, efundOrganization, emptyArea, legacyRoomLimit, isVenue, seatOrder, venuePlans,
} from '../../packages/digital-efund/tools/seating.mjs'
import { primaryName, readAppearance, readVoice } from '../../packages/digital-efund/tools/appearance.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// A theater visit belongs to exactly one membership. Old unbound visits
// can be resolved only when the account has a single possible organization.
const theaterMember = `CASE WHEN p.venue='theater' THEN coalesce(
  p.theater_member, p.theater_legacy_member,
  (SELECT min(a.membership_id) FROM yigoutong_org_assignments a WHERE a.user_id=p.user_id HAVING count(*)=1)
) END`

// Do not return profile text, memory, tools or the model to either caller.
export const officeCandidates = `
  SELECT u.id, m.membership_id AS membershipId, u.username, u.display_name AS displayName,
    CASE WHEN u.disabled THEN 'disabled' WHEN profile.payload IS NULL THEN 'missing'
      WHEN NOT (${contactAssistantEnabled}) THEN 'closed' ELSE 'available' END AS status,
    CASE WHEN u.disabled=0 AND ${contactAssistantEnabled}
      AND (p.venue<>'theater' OR ${theaterMember}=m.membership_id) THEN p.venue END AS presenceVenue,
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
  SELECT mine.organization_id AS orgId, mine.membership_id AS membershipId, o.name AS orgName,
    coalesce(s.revision,0) AS revision, coalesce(s.current_area,'main') AS currentId, s.areas
  FROM yigoutong_org_assignments mine
  JOIN yigoutong_organizations o ON o.id=mine.organization_id
  LEFT JOIN digital_office_settings s ON s.organization_id=mine.organization_id
  WHERE mine.user_id=?1 ORDER BY mine.organization_id`
const publicProfile = `profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'`
const myPresence = `
  SELECT coalesce(p.venue,'office') AS venue, coalesce(p.revision,0) AS revision, ${theaterMember} AS theaterMember,
    (${contactAssistantEnabled}) AS available
  FROM users u LEFT JOIN digital_office_presence p ON p.user_id=u.id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
  WHERE u.id=?1 AND u.disabled=0`
const peers = `
  SELECT m.organization_id AS orgId, m.membership_id AS membershipId, u.id, 1 AS available,
    p.venue AS venue, ${theaterMember} AS theaterMember, json_extract(profile.payload,'$.voice') AS voice
  FROM yigoutong_org_assignments mine
  JOIN yigoutong_org_assignments m ON m.organization_id=mine.organization_id
  JOIN users u ON u.id=m.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND ${publicProfile}
  LEFT JOIN digital_office_presence p ON p.user_id=u.id
  WHERE mine.user_id=?1
    AND ${contactAssistantEnabled} ORDER BY m.organization_id,u.id`

function activeOffice(row) {
  const office = plans(row).find(a => a.id === row.currentId)
  if (!office) throw Error('Missing active office')
  // An administrator can place an idle assistant, never connect its owner.
  // The latest batch within this membership wins until the user chooses a
  // scene. Other reservations, attendance and theater access stay untouched.
  const defaults = new Map(office.seats.map(pin => [pin.memberId, {venue:'office',revision:0}]))
  for (const venue of Object.keys(venuePlans)) {
    for (const pin of areaForVenue(office,venue).seats) {
      if (pin.joined > (defaults.get(pin.memberId)?.revision ?? 0))
        defaults.set(pin.memberId,{venue,revision:pin.joined})
    }
  }
  return { ...row, office, members: [], present: new Set(), defaults }
}

// Resolve the pair in one read. Two independent grants (or an existing
// contact room) must never substitute for a shared, active venue grant.
export async function officeSpeaker(db, self, owner, venue, theaterOrg) {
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
    WHERE (p.venue IS NULL OR p.venue=?3) AND ${contactAssistantEnabled}
      AND (?3<>'theater' OR (me.theaterMember=mine.membershipId AND (p.venue IS NULL OR ${theaterMember}=peer.membership_id)
        AND (mine.orgId=?4 OR (?4 IS NULL AND NOT EXISTS (
          SELECT 1 FROM yigoutong_org_assignments alt WHERE alt.user_id=?1 AND alt.organization_id<>mine.orgId)))))
    ORDER BY mine.orgId`).bind(self,owner,venue,theaterOrg ?? null).all()
  for (const row of results) {
    if (!row.peerLocation && activeOffice(row).defaults.get(row.peerId)?.venue !== venue) continue
    const [persona, model, skillIds, instructionSkills] = JSON.parse(row.settings)
    return {
      name: primaryName(row.speakerName), profile: { persona, model, skillIds, instructionSkills },
      revision: JSON.stringify([row.orgId,row.revision,row.membershipId,row.peerId,
        row.myLocation,row.peerLocation,row.profileRevision,row.speakerName]),
    }
  }
}

// Entering a scene is independent of seating and of the owner's choice
// to make their assistant visible. Only enabled profiles populate peers.
export async function setOfficePresence(db, userId, venue, revision, theaterOrg) {
  const changed = await db.prepare(`
    INSERT INTO digital_office_presence(user_id,venue,revision,updated_at,theater_member)
    SELECT u.id,?2,?3+1,unixepoch(),
      CASE WHEN ?2='theater' THEN (
        SELECT min(m.membership_id) FROM yigoutong_org_assignments m
        WHERE m.user_id=u.id AND (?4 IS NULL OR m.organization_id=?4) HAVING count(*)=1
      ) END
    FROM users u WHERE u.id=?1 AND u.disabled=0
      AND (?4 IS NULL OR (?2='theater' AND EXISTS (
        SELECT 1 FROM yigoutong_org_assignments m WHERE m.user_id=u.id AND m.organization_id=?4)))
      AND (?3=0 OR EXISTS (SELECT 1 FROM digital_office_presence WHERE user_id=u.id AND revision=?3))
    ON CONFLICT(user_id) DO UPDATE SET venue=excluded.venue,revision=excluded.revision,updated_at=excluded.updated_at,
      theater_member=excluded.theater_member,theater_legacy_member=NULL
      WHERE digital_office_presence.revision=?3
    RETURNING revision`).bind(userId, venue, revision, theaterOrg ?? null).first()
  if (changed) return 'saved'
  const me = await db.prepare(myPresence).bind(userId).first()
  return me && me.revision !== revision ? 'stale' : 'denied'
}

export async function setOfficeDesk(db, userId, input) {
  if (!await hasOfficeDesks(db)) return 'unavailable'
  const [mine, areas] = await db.batch([
    db.prepare(myPresence).bind(userId),
    db.prepare(activeAreas).bind(userId),
  ])
  const me = mine.results[0]
  if (!me) return 'denied'
  return changeDesk(db, userId, input, areas.results.map(activeOffice), me, activeAreas, myPresence)
}

// Prefer reservations across the viewer's direct memberships. Never assign
// the same person twice or put a new desk in a second, synthetic room.
export function combineSeats(candidates, venue) {
  const homes = seatOrder(venuePlans[venue])
  const occupied = new Set(), placed = new Map()
  function place(userId, deskId) {
    if (!homes.includes(deskId) || occupied.has(deskId) || placed.has(userId)) return
    occupied.add(deskId)
    placed.set(userId, { userId, floor:1, deskId })
  }
  for (const seat of candidates) if (seat.fixed) place(seat.userId,seat.deskId)
  if (venue !== 'office') {
    for (const seat of candidates) if (!seat.fixed) place(seat.userId,seat.deskId)
    const free = homes.filter(id => !occupied.has(id))
    for (const { userId } of candidates) {
      if (!free.length) break
      if (!placed.has(userId)) place(userId,free.shift())
    }
  }
  return [...placed.values()]
}

// 2.1.1 and earlier reject a room containing more than 17 poses. Project a
// single compatible view that always includes the local user if present.
// This is only a visual limit. Never write these positions to the seat plan.
export function legacyVenueSeats(office, venue, self) {
  const { seats, visitors = [] } = office
  const poses = [...seats]
  const taken = new Set(seats.map(s => s.deskId))
  const free = seatOrder(venuePlans[venue]).filter(id => !taken.has(id))
  for (const userId of visitors) {
    if (!free.length) break
    poses.push({ userId, floor:1, deskId:free.shift() })
  }
  const shown = poses.slice(0, legacyRoomLimit)
  if (!shown.some(s => s.userId === self)) {
    const mine = poses.find(s => s.userId === self)
    // A full house has no spare seat. The last temporary pose stays local.
    if (mine || visitors.includes(self))
      shown[shown.length - 1] = mine ?? { ...shown.at(-1), userId:self }
  }
  office.seats = shown
  delete office.visitors
  delete office.presence.flex
}

// A membership is never transitive. Preserve independently fixed positions
// in directly shared organisations. Visiting does not allocate a workstation.
export async function applyOfficeDirectory(db, directory, venue = 'office', theaterOrg) {
  const self = directory.self.id
  const desks = venue === 'office' && await hasOfficeDesks(db)
  const [mine, areas, people, leases] = await db.batch([
    db.prepare(myPresence).bind(self),
    db.prepare(activeAreas).bind(self),
    db.prepare(peers).bind(self),
    ...(desks ? [db.prepare(officeDesks).bind(self)] : []),
  ])
  const me = mine.results[0]
  if (!me) throw Error('Inactive account')
  const orgs = directory.organizations ?? (directory.organization ? [directory.organization] : [])
  const anchor = efundOrganization(orgs) ?? orgs[0]
  const groups = new Map(areas.results.map(row => [row.orgId, activeOffice(row)]))
  if (orgs.length !== groups.size || !orgs.every(org => groups.get(org.id)?.orgName === org.name)) throw Error('Organization changed')
  if (theaterOrg != null && (venue !== 'theater' || !groups.has(theaterOrg))) return false
  const selected = venue === 'theater' ? theaterOrg ?? (groups.size === 1 ? anchor.id : undefined) : undefined
  const currentRoom = venue === 'theater' && [...groups.values()].find(group => group.membershipId === me.theaterMember)
  const contacts = new Map(directory.contacts.map(c => [c.id, c.organizationIds ?? (orgs.length === 1 ? [anchor.id] : [])]))
  const assistants = new Set(directory.contactAssistants?.filter(a => !a.unavailable).map(a => a.ownerId))
  const voices = new Map()
  for (const person of people.results) {
    const group = groups.get(person.orgId)
    if (venue === 'theater') {
      // A 2.1.1 multi-org request doesn't say which auditorium is on screen.
      // Never guess from an earlier connection or expose the union of rooms.
      if (person.id !== self && (!selected || (person.venue != null && person.membershipId !== person.theaterMember))) continue
      if (selected ? selected !== person.orgId : person.orgId !== anchor?.id) continue
    }
    group.members.push(person)
    // No automatic seat for unassigned members. A user's actual choice
    // always supersedes the default placement, even if they hold other seats.
    if (person.venue == null) {
      const initial = person.id === self ? 'office' : group.defaults.get(person.membershipId)?.venue
      if (initial !== venue) continue
    } else if (person.venue !== venue) continue
    if (person.id !== self && (!assistants.has(person.id) || !contacts.get(person.id)?.includes(person.orgId))) continue
    group.present.add(person.id)
    if (readVoice(person.voice)) voices.set(person.id, person.voice)
  }
  const ordered = [...groups.values()].sort((a, b) => Number(b.orgId === anchor?.id) - Number(a.orgId === anchor?.id))
  const office = ordered[0]?.office ?? emptyArea('private', '个人空间')
  const allowed = Object.keys(venuePlans)
  const candidates = ordered.flatMap(group =>
    arrange(areaForVenue(group.office, venue), group.members.filter(m => group.present.has(m.id))))
  const alone = !ordered.length && me.available && me.venue === venue
  if (alone && venue !== 'office')
    candidates.push({ userId: self, floor: 1, deskId: venuePlans[venue].automaticDesks[0], fixed: false })
  const seats = combineSeats(candidates, venue)
  const flex = leases && projectDesks(ordered, me, self, seats, leases.results)
  const visible = new Set(seats.map(s => s.userId))
  const visitors = []
  const present = new Set(ordered.flatMap(group => [...group.present]))
  if (alone) present.add(self)
  for (const id of present) {
    if (visible.has(id)) continue
    visible.add(id)
    visitors.push(id)
  }
  directory.contacts = directory.contacts.filter(c => visible.has(c.id))
  directory.externalContacts = []
  delete directory.personalContacts
  directory.rooms = []
  if (directory.contactAssistants) directory.contactAssistants = directory.contactAssistants
    .filter(a => visible.has(a.ownerId) && !a.unavailable)
    .map(a => voices.has(a.ownerId) ? { ...a, voice: voices.get(a.ownerId) } : a)
  directory.digitalOffice = {
    id: office.id, name: office.name, organizationId: anchor?.id ?? null, layout: venuePlans[venue].layout, seats,
    ...(visitors.length > 0 && { visitors }),
    ...(selected && { theaterOrg: selected }),
    presence: { venue: me.venue, revision: me.revision, allowed,
      ...(flex && { flex }),
      ...(currentRoom && { theaterOrg: currentRoom.orgId }),
      ...(ordered.length>1 && { theaters:ordered.map(group=>({
        org:group.orgId, name:orgs.find(o=>o.id===group.orgId).name, area:group.office.id
      })) }) },
  }
  return true
}
