import { dailyUploads, homeLevels, uploadPoints } from '../../src/shared/town-points.ts'
import { primaryAssistant } from './contact-assistants.js'

// Shanghai civil days. D1 evaluates the date, the allowance and the insert in
// one statement; two concurrent clients cannot both take the last place.
const midnight = '(unixepoch() + 28800) / 86400 * 86400 - 28800'

export function earnUploads(db, owner, receipts) {
  return db
    .prepare(
      `INSERT INTO digital_town_points(owner_id,receipt,delta)
    SELECT ?1, value, ?3 FROM json_each(?2) fresh
    WHERE NOT EXISTS (SELECT 1 FROM digital_town_points seen WHERE seen.owner_id=?1 AND seen.receipt=fresh.value)
    ORDER BY fresh.key
    LIMIT max(0, ?4 - (SELECT count(*) FROM digital_town_points
      WHERE owner_id=?1 AND delta>0 AND created_at>=${midnight}))
    ON CONFLICT(owner_id,receipt) DO NOTHING`,
    )
    .bind(owner, JSON.stringify([...new Set(receipts)]), uploadPoints, dailyUploads)
}

// Upload credits, level upgrades and furniture purchases share one balance.
export const balanceOf = (owner) => `((SELECT coalesce(sum(delta),0) FROM digital_town_points WHERE owner_id=${owner})
  - (SELECT coalesce(sum(cost),0) FROM digital_town_purchases WHERE owner_id=${owner}))`

export async function wallet(db, owner) {
  return db
    .prepare(
      `SELECT coalesce(sum(delta),0) - (SELECT coalesce(sum(cost),0) FROM digital_town_purchases WHERE owner_id=?1) AS balance, coalesce(max(level),1) level,
    count(*) FILTER(WHERE delta>0 AND created_at>=${midnight}) today
    FROM digital_town_points WHERE owner_id=?1`,
    )
    .bind(owner)
    .first()
}

export async function townTransaction(db, owner, upload, data, { requireRequest, json, authError }) {
  requireRequest(Object.keys(data).length === 1)
  if (upload) {
    const { receipts } = data
    requireRequest(
      Array.isArray(receipts) &&
        receipts.length > 0 &&
        receipts.length <= 64 &&
        receipts.every((r) => typeof r === 'string' && /^[0-9a-f]{64}$/.test(r)),
    )
    const result = await earnUploads(db, owner, receipts).run()
    return json({ credited: result.meta.changes * uploadPoints })
  }
  const { level } = data
  requireRequest(level === 2 || level === 3)
  // Only the signed-in owner can build, and only one level at a time.
  // The debit IS the new level: no wallet update can succeed on its own.
  const cost = homeLevels[level - 1].cost
  const result = await db
    .prepare(
      `INSERT INTO digital_town_points(owner_id,receipt,delta,level)
    SELECT ?1,'build:' || cast(?2 as integer),-?3,?2 WHERE
      EXISTS (SELECT 1 FROM yigoutong_assistant_sync WHERE user_id=?1 AND kind='profile' AND assistant_id=?4)
      AND (EXISTS (SELECT 1 FROM yigoutong_org_assignments m
        JOIN digital_town_homes h ON h.organization_id=m.organization_id
        JOIN json_each(h.built_lots) choice ON json_extract(choice.value,'$[0]')=m.membership_id
        WHERE m.user_id=?1) OR (EXISTS (SELECT 1 FROM digital_town_private_homes WHERE owner_id=?1)
        AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=?1)))
      AND (SELECT coalesce(max(level),1) FROM digital_town_points WHERE owner_id=?1)=?2-1
      AND ${balanceOf('?1')}>=?3
    ON CONFLICT(owner_id,receipt) DO NOTHING`,
    )
    .bind(owner, level, cost, primaryAssistant)
    .run()
  const next = await wallet(db, owner)
  if (!result.meta.changes && next.level !== level) return authError('TOWN_UPGRADE_NOT_AVAILABLE', 409)
  return json({ wallet: next, spent: result.meta.changes ? cost : 0 })
}
