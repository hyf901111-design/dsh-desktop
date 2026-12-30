import { isHouseStyle } from '../../src/shared/town-decor.ts'
import { publicFloor, availableAwards, awardField, lookField, closetFor, publicLook, starterGrant } from './town-decor.js'
import { districtOf, districtSize, outerAddresses, validLot } from '../../packages/digital-efund/tools/home-lots.mjs'
import { primaryName, readAppearance } from '../../packages/digital-efund/tools/appearance.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// Keep every active twin's plot stable, even while the owner has hidden it.
// Public views are filtered separately and require direct co-membership.
const eligible = `FROM yigoutong_org_assignments m
  JOIN users u ON u.id=m.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id
    AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  WHERE m.organization_id=?1`

const member = 'EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE organization_id=?1 AND user_id=?2)'

const profileFields = `u.id,coalesce(nullif(trim(u.display_name),''),u.username) AS owner,
  coalesce((SELECT max(points.level) FROM digital_town_points points
    WHERE points.owner_id=u.id AND points.level>1),1) AS level,
  json_extract(profile.payload,'$.character') AS character,
  CASE WHEN json_type(profile.payload,'$.appearance')='object' THEN json_extract(profile.payload,'$.appearance') END AS appearance`
function residence(row, viewer, lot, blueprint) {
  const { id, owner, character, appearance, level } = row
  const finish = publicLook(row)
  const look = appearance && readAppearance(JSON.parse(appearance))
  return {
    lot,
    blueprint,
    level,
    id,
    owner,
    mine: id === viewer,
    name: primaryName(owner),
    character: typeof character === 'string' ? character : '',
    ...(look && { appearance: look }),
    ...(finish && { look: finish }),
    ...publicFloor(row),
  }
}

// A plot is movable, a blueprint is permanent. Store them together so that
// an administrative swap cannot inadvertently swap the two homes' designs.
const serialize = (lots, designs) => JSON.stringify([...lots].map(([k, lot]) => [k, lot, designs.get(k)]))

// Build and move share a single revision. Reads never grant a home. Every
// referenced membership is checked again inside the atomic write. A deleted
// membership cannot transfer its address to a replacement with the same name.
export function homeWrite(db, org, revision, lots, designs, viewer = null) {
  return db
    .prepare(
      `INSERT INTO digital_town_homes(organization_id,revision,lots,built_lots,updated_at)
    SELECT ?1,?3+1,'[]',?4,unixepoch() WHERE (?2 IS NULL OR ${member})
      AND EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id=?1)
      AND (?3=0 OR EXISTS (SELECT 1 FROM digital_town_homes WHERE organization_id=?1 AND revision=?3))
      AND NOT EXISTS (SELECT json_extract(value,'$[0]') FROM json_each(?4)
        EXCEPT SELECT m.membership_id ${eligible})
    ON CONFLICT(organization_id) DO UPDATE SET revision=excluded.revision,
      built_lots=excluded.built_lots,updated_at=excluded.updated_at WHERE digital_town_homes.revision=?3`,
    )
    .bind(org, viewer, revision, serialize(lots, designs))
}

export async function homePlan(db, org, viewer = null) {
  const [groups, rows, settings] = await db.batch([
    db
      .prepare(
        `SELECT id,name FROM yigoutong_organizations WHERE id=?1
          AND (?2 IS NULL OR ${member})`,
      )
      .bind(org, viewer),
    db
      .prepare(
        `SELECT m.membership_id AS key,${profileFields},${lookField('m.membership_id')},${awardField},
          CASE WHEN ${contactAssistantEnabled} THEN 1 ELSE 0 END AS visible
          ${eligible} AND (?2 IS NULL OR ${member}) ORDER BY m.created_at,u.id`,
      )
      .bind(org, viewer),
    db
      .prepare(
        `SELECT revision,built_lots FROM digital_town_homes WHERE organization_id=?1
          AND (?2 IS NULL OR ${member})`,
      )
      .bind(org, viewer),
  ])
  const organization = groups.results[0]
  if (!organization) return null
  const prior = settings.results[0]
  const keys = new Map(rows.results.map((r) => [r.id, r.key]))
  const active = new Set(keys.values())
  const choices = JSON.parse(prior?.built_lots ?? '[]').filter(([key]) => active.has(key))
  const lots = new Map(choices.map(([key, lot]) => [key, lot]))
  const designs = new Map(choices.map(([key, , blueprint]) => [key, blueprint]))
  const homes = rows.results
    .filter((r) => lots.has(r.key) && (viewer === null || r.visible || r.id === viewer))
    .map((r) =>
      viewer === null
        ? { lot: lots.get(r.key), owner: r.owner, id: r.id, private: !r.visible }
        : residence(r, viewer, lots.get(r.key), designs.get(r.key)),
    )
    .sort((a, b) => a.lot - b.lot)
  const closet = viewer && lots.has(keys.get(viewer)) ? closetFor(rows.results.find((r) => r.id === viewer)) : undefined
  const awards = closet ? availableAwards(rows.results.find((r) => r.id === viewer)) : []
  return { organization, awards, revision: prior?.revision ?? 0, homes, lots, designs, keys, closet }
}

// Outer homes do not consume a street plot or cause another 120 addresses
// to appear. Keep established pages available when someone moves away.
function streetPages(lots) {
  let n = 0,
    pages = 1
  for (const lot of lots.values()) {
    const page = districtOf(lot)
    if (page < 0) continue
    n++
    pages = Math.max(pages, page + 1)
  }
  return Math.max(pages, Math.floor(n / districtSize) + 1)
}
function available(lots) {
  const occupied = new Set(lots.values())
  const streets = Array.from({ length: streetPages(lots) * districtSize }, (_, i) => i + 1)
  return streets.concat(outerAddresses).filter((lot) => !occupied.has(lot))
}

const personal = `FROM users u JOIN yigoutong_assistant_sync profile
  ON profile.user_id=u.id AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  WHERE u.id=?1 AND u.disabled=0 AND NOT EXISTS
    (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=u.id)`

export async function buildHome(db, user, data, { requireRequest, json, authError }) {
  const { org, lot, style } = data
  requireRequest(
    Number.isSafeInteger(lot) &&
      lot > 0 &&
      (org === undefined || (typeof org === 'string' && /^[\w-]{1,128}$/.test(org))) &&
      (style === undefined || isHouseStyle(style)) &&
      Object.keys(data).every((field) => field === 'org' || field === 'lot' || field === 'style'),
  )
  const commit = async (statement) => {
    if (style === undefined) return statement.run()
    // The grant selects only a built address belonging to this membership.
    const [result] = await db.batch([statement, starterGrant(db, user, org, lot, style)])
    return result
  }
  const conflict = () => authError('TOWN_LOT_CHANGED', 409)
  const denied = () => authError('FORBIDDEN', 403)
  if (!org) {
    requireRequest(validLot(lot, 1))
    const result = await commit(
      db
        .prepare(
          `INSERT INTO digital_town_private_homes(owner_id,lot)
        SELECT u.id,?2 ${personal} ON CONFLICT(owner_id) DO NOTHING`,
        )
        .bind(user, lot),
    )
    if (result.meta.changes) return json({ lot })
    const prior = await db
      .prepare(`SELECT (SELECT lot FROM digital_town_private_homes WHERE owner_id=?1) AS lot ${personal}`)
      .bind(user)
      .first()
    if (!prior) return denied()
    return prior.lot === lot ? json({ lot }) : conflict()
  }
  for (let attempt = 0; attempt < 4; attempt++) {
    const plan = await homePlan(db, org, user)
    const key = plan?.keys.get(user)
    if (!key) return denied()
    const { lots, designs, revision } = plan
    if (lots.has(key)) return lots.get(key) === lot ? json({ lot }) : conflict()
    requireRequest(validLot(lot, streetPages(lots)))
    if ([...lots.values()].includes(lot)) return conflict()
    const used = new Set(designs.values())
    let blueprint = lot
    while (used.has(blueprint)) blueprint++
    lots.set(key, lot)
    designs.set(key, blueprint)
    const result = await commit(homeWrite(db, org, revision, lots, designs, user))
    if (result.meta.changes) return json({ lot })
    // A concurrent builder or administrator may have changed a different
    // lot. Retry only the requested address against a fresh roster.
  }
  return conflict()
}

export async function townHomes(db, viewer, requested) {
  const { results: organizations } = await db
    .prepare(
      `SELECT o.id,o.name FROM yigoutong_org_assignments a
    JOIN yigoutong_organizations o ON o.id=a.organization_id WHERE a.user_id=?
    ORDER BY a.created_at,o.id`,
    )
    .bind(viewer)
    .all()
  if (!requested && !organizations.length) {
    const own = await db
      .prepare(
        `SELECT ${profileFields}, ${lookField("''")}, (SELECT lot FROM digital_town_private_homes WHERE owner_id=?1) AS lot ${personal}`,
      )
      .bind(viewer)
      .first()
    return {
      organizations,
      ...(own?.lot && { closet: closetFor(own) }),
      homes: own?.lot ? [residence(own, viewer, own.lot, own.lot)] : [],
      vacantLots: own && !own.lot ? available(new Map()) : [],
    }
  }
  const org = requested || organizations[0].id
  if (!organizations.some((o) => o.id === org)) return null
  const plan = await homePlan(db, org, viewer)
  if (!plan) return null
  const { organization, homes, lots, keys } = plan
  const key = keys.get(viewer)
  return {
    organizations,
    organization,
    homes,
    ...(plan.closet && { closet: plan.closet }),
    ...(plan.awards.length && { awards: plan.awards }),
    vacantLots: key && !lots.has(key) ? available(lots) : [],
  }
}

// The same membership (not merely an account id) must still own a built home.
const builtMember = `EXISTS (
  SELECT 1 FROM digital_town_homes h
  JOIN yigoutong_org_assignments a ON a.organization_id=h.organization_id
  JOIN json_each(h.built_lots) choice ON json_extract(choice.value,'$[0]')=a.membership_id
  WHERE a.user_id=u.id AND h.organization_id=?1)`

const residentProfile = `FROM users u JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND profile.kind='profile'
      AND profile.assistant_id='${primaryAssistant}'`
const canVisit = `WHERE u.id=?3 AND u.disabled=0 AND (u.id=?2 OR (${contactAssistantEnabled}))
    AND ((?1 IS NULL AND u.id=?2 AND EXISTS (SELECT 1 FROM digital_town_private_homes WHERE owner_id=u.id) AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=u.id))
      OR (?1 IS NOT NULL AND ${member} AND ${builtMember}))`

// Check the same membership, plot and visibility as the study in the query
// itself. An authorized empty room has a single null row. A hidden home has none.
export async function homeStudio(db, viewer, org, resident) {
  const { results } = await db
    .prepare(
      `SELECT child.assistant_id AS id, json_extract(child.payload,'$.name') AS name,
        json_extract(child.payload,'$.character') AS character
      ${residentProfile}
      LEFT JOIN yigoutong_assistant_sync child ON child.user_id=u.id AND child.kind='profile'
        AND child.assistant_id<>'${primaryAssistant}' AND child.payload IS NOT NULL
      ${canVisit}
      ORDER BY child.assistant_id`,
    )
    .bind(org, viewer, resident)
    .all()
  if (!results.length) return null
  return { resident, agents: results.filter(row => row.id !== null) }
}

// Only return revocable share identifiers to the trusted catalog, never file
// contents or storage keys. A second org of the host does not grant entry.
export async function studyShares(db, viewer, org, resident) {
  const { results } = await db
    .prepare(
      `SELECT u.id=?2 AS mine, k.id
    ${residentProfile}
    LEFT JOIN knowledge_shares k ON k.owner_id=u.id AND k.revoked_at IS NULL
    ${canVisit}`,
    )
    .bind(org, viewer, resident)
    .all()
  if (!results.length) return null
  return { mine: !!results[0].mine, shares: results.map((r) => r.id).filter(Boolean) }
}
