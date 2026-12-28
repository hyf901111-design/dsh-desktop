import { assignLots } from '../../packages/digital-efund/tools/home-lots.mjs'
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
function residence({ id, owner, character, appearance, level }, viewer, lot, blueprint) {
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
  }
}

// A plot is movable, a blueprint is permanent. Store them together so that
// an administrative swap cannot inadvertently swap the two homes' designs.
const serialize = (lots, designs) => JSON.stringify([...lots].map(([k, lot]) => [k, lot, designs.get(k)]))

// The revision and current membership set are checked again on the write,
// including automatic allocation. Two simultaneous first visits can never
// displace an admin assignment or give out the same address twice.
export function homeWrite(db, org, revision, lots, designs, viewer = null) {
  return db
    .prepare(
      `INSERT INTO digital_town_homes(organization_id,revision,lots,updated_at)
    SELECT ?1,?3+1,?4,unixepoch() WHERE (?2 IS NULL OR ${member})
      AND EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id=?1)
      AND (?3=0 OR EXISTS (SELECT 1 FROM digital_town_homes WHERE organization_id=?1 AND revision=?3))
      AND (SELECT COUNT(*) ${eligible})=json_array_length(?4)
      AND NOT EXISTS (SELECT m.membership_id ${eligible}
        EXCEPT SELECT json_extract(value,'$[0]') FROM json_each(?4))
    ON CONFLICT(organization_id) DO UPDATE SET revision=excluded.revision,
      lots=excluded.lots,updated_at=excluded.updated_at WHERE digital_town_homes.revision=?3`,
    )
    .bind(org, viewer, revision, serialize(lots, designs))
}

export async function homePlan(db, org, viewer = null) {
  for (let i = 0; i < 3; i++) {
    const [groups, rows, settings] = await db.batch([
      db
        .prepare(
          `SELECT id,name FROM yigoutong_organizations WHERE id=?1
        AND (?2 IS NULL OR ${member})`,
        )
        .bind(org, viewer),
      db
        .prepare(
          `SELECT m.membership_id AS key,${profileFields},
        CASE WHEN ${contactAssistantEnabled} THEN 1 ELSE 0 END AS visible
        ${eligible} AND (?2 IS NULL OR ${member}) ORDER BY m.created_at,u.id`,
        )
        .bind(org, viewer),
      db
        .prepare(
          `SELECT revision,lots FROM digital_town_homes WHERE organization_id=?1
        AND (?2 IS NULL OR ${member})`,
        )
        .bind(org, viewer),
    ])
    const organization = groups.results[0]
    if (!organization) return null
    const prior = settings.results[0]
    let revision = prior?.revision ?? 0
    const previous = JSON.parse(prior?.lots ?? '[]')
    const lots = assignLots(
      rows.results.map((r) => r.key),
      previous,
    )
    const designs = assignLots(
      [...lots.keys()],
      previous.map(([key, , blueprint]) => [key, blueprint]),
    )
    if (serialize(lots, designs) !== (prior?.lots ?? '[]')) {
      if (!(await homeWrite(db, org, revision, lots, designs, viewer).run()).meta.changes) continue
      revision++
    }
    const homes = rows.results
      .filter((r) => viewer === null || r.visible || r.id === viewer)
      .map((r) =>
        viewer === null
          ? { lot: lots.get(r.key), owner: r.owner, id: r.id, private: !r.visible }
          : residence(r, viewer, lots.get(r.key), designs.get(r.key)),
      )
      .sort((a, b) => a.lot - b.lot)
    return { organization, revision, homes, lots, designs, keys: new Map(rows.results.map((r) => [r.id, r.key])) }
  }
  throw Error('Housing roster changed')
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
    // Do not pool people without an organization into a common neighbourhood.
    const own = await db
      .prepare(
        `SELECT ${profileFields} FROM users u JOIN yigoutong_assistant_sync profile
      ON profile.user_id=u.id AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
      WHERE u.id=?1 AND u.disabled=0 AND NOT EXISTS
        (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=u.id)`,
      )
      .bind(viewer)
      .first()
    return { organizations, homes: own ? [residence(own, viewer, 1, 1)] : [] }
  }
  const org = requested || organizations[0].id
  if (!organizations.some((o) => o.id === org)) return null
  const plan = await homePlan(db, org, viewer)
  if (!plan) return null
  const { organization, homes } = plan
  return { organizations, organization, homes }
}

// Only return revocable share identifiers to the trusted catalog, never file
// contents or storage keys. A second org of the host does not grant entry.
export async function studyShares(db, viewer, org, resident) {
  const { results } = await db
    .prepare(
      `SELECT u.id=?2 AS mine, k.id
    FROM users u JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND profile.kind='profile'
      AND profile.assistant_id='${primaryAssistant}'
    LEFT JOIN knowledge_shares k ON k.owner_id=u.id AND k.revoked_at IS NULL
    WHERE u.id=?3 AND u.disabled=0 AND (u.id=?2 OR (${contactAssistantEnabled}))
    AND ((?1 IS NULL AND u.id=?2 AND NOT EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE user_id=u.id))
      OR (?1 IS NOT NULL AND ${member} AND EXISTS
        (SELECT 1 FROM yigoutong_org_assignments WHERE organization_id=?1 AND user_id=u.id)))`,
    )
    .bind(org, viewer, resident)
    .all()
  if (!results.length) return null
  return { mine: !!results[0].mine, shares: results.map((r) => r.id).filter(Boolean) }
}
