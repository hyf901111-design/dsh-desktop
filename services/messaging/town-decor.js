import { readFloor, readAwards, kitOf, withoutHonorWall } from '../../src/shared/town-floor.ts'
import { findItem, isHouseStyle, readLook } from '../../src/shared/town-decor.ts'
import { primaryAssistant } from './contact-assistants.js'
import { balanceOf } from './town-points.js'

// Both reads and writes identify an actual dwelling. A viewer cannot select
// another owner or turn an old personal address into a shared house.
const dwelling = `WITH dwelling(scope) AS (
  SELECT m.membership_id FROM yigoutong_org_assignments m
    JOIN digital_town_homes h ON h.organization_id=m.organization_id
    JOIN json_each(h.built_lots) p ON json_extract(p.value,'$[0]')=m.membership_id
    WHERE m.user_id=?1 AND m.organization_id=?2 AND json_extract(p.value,'$[1]')=?3
  UNION ALL
  SELECT '' FROM digital_town_private_homes WHERE owner_id=?1 AND lot=?3 AND ?2 IS NULL
    AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=?1)
)`

export function starterGrant(db, user, org, lot, style) {
  return db
    .prepare(
      `${dwelling}
    INSERT INTO digital_town_looks(owner_id,scope,starter,look,revision)
    SELECT ?1,scope,?4,json_object('style',?4),1 FROM dwelling WHERE 1
    ON CONFLICT(owner_id,scope) DO NOTHING`,
    )
    .bind(user, org ?? null, lot, style)
}

// Membership is checked in the same query as the roster. Never serialize
// a neighbour's purchases, starter, membership key or revision.
export const lookField = (
  scope,
) => `(SELECT json_object('look',json(d.look),'starter',d.starter,'version',d.revision,'floor',json(d.floor))
  FROM digital_town_looks d WHERE d.owner_id=u.id AND d.scope=${scope}) AS decor`
export const awardField = `EXISTS(SELECT 1 FROM digital_town_honor_walls w WHERE w.membership_id=m.membership_id) AS honorWall,
  (SELECT json_group_array(json_object('id',a.id,'title',a.title,'kind',a.kind,'period',a.period,'note',a.note))
  FROM digital_town_awards a WHERE a.membership_id=m.membership_id) AS awards`
export function availableAwards(row) {
  return row?.honorWall === 1 ? readAwards(JSON.parse(row.awards ?? '[]')) ?? [] : []
}
export function publicFloor(row) {
  const floor = row.decor && readFloor(JSON.parse(row.decor).floor)
  if (row.honorWall !== 1) return floor ? { floor: withoutHonorWall(floor) } : {}
  if (!floor) return { honorWall: true }
  const awards = availableAwards(row).filter((a) => floor.display.some((e) => e.grant === a.id))
  // Revocation applies immediately, even to a saved room. A client's text
  // can only be a personal note, never an organization-issued title.
  floor.display = floor.display.filter((e) => e.personal || awards.some((a) => a.id === e.grant))
  return { honorWall: true, floor, ...(awards.length && { awards }) }
}

export function publicLook(row) {
  return row.decor ? readLook(JSON.parse(row.decor).look) : undefined
}
export function closetFor(row) {
  const { version, starter } = JSON.parse(row?.decor ?? '{}')
  return { version: version ?? 0, ...(isHouseStyle(starter) && { starter }) }
}

export async function inventory(db, owner) {
  const { results } = await db
    .prepare('SELECT item FROM digital_town_purchases WHERE owner_id=? ORDER BY item')
    .bind(owner)
    .all()
  return results.map((r) => r.item).filter((sku) => findItem(sku)?.cost)
}

// Price comes from the shared catalogue. The displayed price is a ceiling
// and never authority to grant an item. Guard both statements with the same
// scope + revision and execute as a single D1 transaction.
const eligible = `${dwelling}, current AS (
  SELECT h.scope, d.starter, coalesce(d.look,'{}') AS look
  FROM dwelling h LEFT JOIN digital_town_looks d ON d.scope=h.scope AND d.owner_id=?1
  WHERE coalesce(d.revision,0)=?4 AND EXISTS (
    SELECT 1 FROM yigoutong_assistant_sync p JOIN users u ON u.id=p.user_id
      WHERE u.id=?1 AND u.disabled=0 AND p.kind='profile' AND p.assistant_id=?5
  )
)`

export async function decorateHome(db, user, data, { requireRequest, json, authError }) {
  const { org, lot, sku, version, price } = data
  const item = findItem(sku)
  requireRequest(
    item &&
      (org === undefined || (typeof org === 'string' && /^[\w-]{1,128}$/.test(org))) &&
      Number.isSafeInteger(lot) &&
      lot > 0 &&
      Number.isSafeInteger(version) &&
      version >= 0 &&
      (price === 0 || price === item.cost) &&
      Object.keys(data).every((k) => ['org', 'lot', 'sku', 'version', 'price'].includes(k)),
  )
  const args = [user, org ?? null, lot, version, primaryAssistant, sku, item.slot === 'style' ? sku : null]
  // The first style of a legacy home is free, just like a new build. The
  // starter stays attached to that home; paid unlocks belong to the account.
  const charge = db
    .prepare(
      `${eligible}
    INSERT INTO digital_town_purchases(owner_id,item,cost)
    SELECT ?1,?6,?8 FROM current
    WHERE ?8>0 AND (?7 IS NULL OR (starter IS NOT NULL AND starter<>?7))
      AND ${balanceOf('?1')} >= ?8
    ON CONFLICT(owner_id,item) DO NOTHING`,
    )
    .bind(...args, price)
  const patch = item.slot === 'furniture' ? '{}' : JSON.stringify({ [item.slot]: item.cost ? sku : null })
  const equip = db
    .prepare(
      `${eligible}
    INSERT INTO digital_town_looks(owner_id,scope,starter,look,revision)
    SELECT ?1,scope,coalesce(starter,?7),json_patch(look,?8),?4+1 FROM current
    WHERE ?9=0 OR (?7 IS NOT NULL AND (starter IS NULL OR starter=?7))
      OR EXISTS (SELECT 1 FROM digital_town_purchases WHERE owner_id=?1 AND item=?6)
    ON CONFLICT(owner_id,scope) DO UPDATE SET
      starter=excluded.starter,look=excluded.look,revision=excluded.revision`,
    )
    .bind(...args, patch, item.cost)
  const [purchase, change] = await db.batch([charge, equip])
  if (!change.meta.changes) return authError('TOWN_DECOR_UNAVAILABLE', 409)
  return json({ sku, spent: purchase.meta.changes ? item.cost : 0 })
}

export async function furnishHome(db, user, data, { requireRequest, json, authError }) {
  const { org, lot, version } = data
  const floor = data.floor === null ? null : readFloor(data.floor)
  requireRequest(
    floor !== undefined &&
      (org === undefined || (typeof org === 'string' && /^[\w-]{1,128}$/.test(org))) &&
      Number.isSafeInteger(lot) &&
      lot > 0 &&
      Number.isSafeInteger(version) &&
      version >= 0 &&
      Object.keys(data).every((k) => ['org', 'lot', 'version', 'floor'].includes(k)),
  )
  const sets = [...new Set((floor?.pieces ?? []).map((p) => kitOf(p.kind)).filter(Boolean))]
  const statement = db
    .prepare(
      `${eligible}
    INSERT INTO digital_town_looks(owner_id,scope,starter,look,revision,floor)
      SELECT ?1,c.scope,c.starter,c.look,?4+1,?6 FROM current c
      WHERE (
        NOT EXISTS(SELECT 1 FROM json_each(?6,'$.pieces') p WHERE json_extract(p.value,'$.kind')='cabinet')
        OR EXISTS(SELECT 1 FROM digital_town_honor_walls w WHERE w.membership_id=c.scope AND ?2 IS NOT NULL)
      ) AND NOT EXISTS (
        SELECT 1 FROM json_each(?6,'$.display') e
        WHERE json_extract(e.value,'$.grant') IS NOT NULL AND NOT EXISTS(
          SELECT 1 FROM digital_town_awards a
          WHERE a.id=json_extract(e.value,'$.grant') AND a.membership_id=c.scope
        )
      ) AND NOT EXISTS (
        SELECT value FROM json_each(?7) EXCEPT SELECT item FROM digital_town_purchases WHERE owner_id=?1
      )
      ON CONFLICT(owner_id,scope) DO UPDATE SET floor=excluded.floor,revision=excluded.revision`,
    )
    .bind(user, org ?? null, lot, version, primaryAssistant, floor ? JSON.stringify(floor) : null, JSON.stringify(sets))
  const result = await statement.run()
  if (!result.meta.changes) return authError('TOWN_FLOOR_UNAVAILABLE', 409)
  return json({ version: version + 1 })
}
