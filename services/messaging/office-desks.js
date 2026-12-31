import { deskIds, efundOrganization, singleLevelPins, venuePlans } from '../../packages/digital-efund/tools/seating.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// Do not issue desk queries while an older account database is serving the
// directory. Ordinary presence and the fixed seating plan remain usable.
const ready = new WeakSet()
export async function hasOfficeDesks(db) {
  if (ready.has(db)) return true
  if (!await db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='digital_office_desks'").first()) return false
  ready.add(db)
  return true
}

const live = `
  FROM digital_office_desks d
  JOIN yigoutong_org_assignments m ON m.membership_id=d.membership_id AND m.user_id=d.user_id
    AND m.organization_id=d.organization_id
  JOIN users u ON u.id=d.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=d.user_id AND profile.kind='profile'
    AND profile.assistant_id='${primaryAssistant}'
  WHERE d.expires_at>unixepoch() AND ${contactAssistantEnabled}`

export const officeDesks = `
  SELECT d.user_id AS userId, d.organization_id AS org, d.area_id AS area, d.desk_id AS deskId
  ${live} AND d.organization_id IN (
    SELECT organization_id FROM yigoutong_org_assignments WHERE user_id=?1
  )`

// The normal directory anchor may fall back to an unrelated organization.
// Here the user must belong to E Fund itself and have no reservation across
// any of the direct memberships sharing this view. Never infer vacancies
// from the rendered roster: a reservation survives its owner's absence.
export function deskPlan(groups, me) {
  const org = efundOrganization(groups.map(g => ({id:g.orgId, name:g.orgName})))
  if (!org) return
  const home = groups.find(g => g.orgId === org.id)
  const reserved = new Set()
  let eligible = !!me.available && me.venue === 'office' && me.revision > 0
  for (const group of groups) {
    for (const pin of singleLevelPins(group.office.seats, venuePlans.office)) {
      reserved.add(pin.deskId)
      if (pin.memberId === group.membershipId) eligible = false
    }
  }
  return {home, reserved, eligible}
}

export function projectDesks(groups, me, self, seats, rows) {
  const plan = deskPlan(groups, me)
  if (!plan) return
  const { home, reserved, eligible } = plan
  const placed = new Set(seats.map(s => s.userId))
  for (const {deskId} of seats) reserved.add(deskId)
  let current
  for (const { userId, org, area, deskId } of rows) {
    if (org !== home.orgId || area !== home.currentId || !deskIds.includes(deskId) || reserved.has(deskId)) continue
    reserved.add(deskId)
    if (!home.present.has(userId) || placed.has(userId) || (userId === self && !eligible)) continue
    seats.push({ userId, floor:1, deskId })
    if (userId === self) current = deskId
  }
  if (eligible) return {available:deskIds.filter(id => !reserved.has(id)), ...(current && {current})}
}

// Recheck the exact memberships, organization names and plan revisions that
// were inspected above, along with the signed-in profile and visit. All of
// this runs in the same D1 transaction as the unique desk claim.
export async function changeDesk(db, userId, input, groups, me, activeAreas, myPresence) {
  const {deskId, revision, org, area, renew} = input
  const plan = deskPlan(groups, me)
  if (!plan?.eligible || plan.home.orgId !== org) return 'denied'
  if (me.revision !== revision || plan.home.currentId !== area || plan.reserved.has(deskId)) return 'stale'
  // activeAreas is ordered by organization id, independent of the UI anchor.
  const snapshot = JSON.stringify(groups.map(g => [g.orgId,g.membershipId,g.orgName,g.revision,g.currentId]))
  const args = [userId,revision,org,area,plan.home.membershipId,snapshot]
  const valid = `
    EXISTS (SELECT 1 FROM (${myPresence}) WHERE venue='office' AND available AND revision=?2)
    AND (SELECT json_group_array(json_array(orgId,membershipId,orgName,revision,currentId))
         FROM (${activeAreas}))=?6`
  const own = `user_id=?1 AND organization_id=?3 AND area_id=?4 AND membership_id=?5`
  if (renew) {
    const renewed = await db.prepare(`UPDATE digital_office_desks SET expires_at=unixepoch()+900
      WHERE ${own} AND desk_id=?7 AND expires_at>unixepoch() AND ${valid} RETURNING desk_id`)
      .bind(...args,deskId).first()
    return renewed ? 'saved' : 'stale'
  }
  const writes = []
  if (deskId === null) {
    writes.push(db.prepare(`DELETE FROM digital_office_desks
      WHERE ${own} AND ${valid}`).bind(...args))
  } else {
    // Remove only expired or revoked claims on the requested desk. A failed
    // switch must leave the user's previous desk and revision untouched.
    writes.push(db.prepare(`DELETE FROM digital_office_desks
      WHERE organization_id=?1 AND area_id=?2 AND desk_id=?3
        AND user_id NOT IN (SELECT d.user_id ${live} AND d.organization_id=?1 AND d.area_id=?2 AND d.desk_id=?3)`)
      .bind(org,area,deskId))
    writes.push(db.prepare(`INSERT INTO digital_office_desks(user_id,membership_id,organization_id,area_id,desk_id,expires_at)
      SELECT ?1,?5,?3,?4,?7,unixepoch()+900 WHERE ${valid} AND NOT EXISTS (
        SELECT 1 FROM digital_office_desks WHERE organization_id=?3 AND area_id=?4 AND desk_id=?7
      )
      ON CONFLICT(user_id) DO UPDATE SET membership_id=excluded.membership_id,organization_id=excluded.organization_id,
        area_id=excluded.area_id,desk_id=excluded.desk_id,expires_at=excluded.expires_at`).bind(...args,deskId))
  }
  // D1 batches run serially in one transaction. Only the immediately
  // preceding successful mutation advances the visit's compare-and-swap.
  writes.push(db.prepare(`UPDATE digital_office_presence SET revision=revision+1,updated_at=unixepoch()
    WHERE changes()=1 AND user_id=?1 AND revision=?2 AND venue='office'`).bind(userId,revision))
  const result = await db.batch(writes)
  return result.at(-1).meta.changes === 1 ? 'saved' : 'stale'
}
