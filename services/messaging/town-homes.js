import { assignLots } from '../../packages/digital-efund/tools/home-lots.mjs'
import { primaryName, readAppearance } from '../../packages/digital-efund/tools/appearance.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// Homes follow the owner's public twin, not contacts, office seats or the
// location of the avatar. The viewer must belong directly to the same org.
const eligible = `FROM yigoutong_org_assignments m
  JOIN users u ON u.id=m.user_id AND u.disabled=0
  JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id
    AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  WHERE m.organization_id=?1 AND ${contactAssistantEnabled}`

const member = 'EXISTS (SELECT 1 FROM yigoutong_org_assignments WHERE organization_id=?1 AND user_id=?2)'

// The revision and current membership set are checked again on the write,
// including automatic allocation. Two simultaneous first visits can never
// displace an admin assignment or give out the same address twice.
export function homeWrite(db, org, revision, lots, viewer = null) {
  return db.prepare(`INSERT INTO digital_town_homes(organization_id,revision,lots,updated_at)
    SELECT ?1,?3+1,?4,unixepoch() WHERE (?2 IS NULL OR ${member})
      AND EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id=?1)
      AND (?3=0 OR EXISTS (SELECT 1 FROM digital_town_homes WHERE organization_id=?1 AND revision=?3))
      AND (SELECT COUNT(*) ${eligible})=json_array_length(?4)
      AND NOT EXISTS (SELECT m.membership_id ${eligible}
        EXCEPT SELECT json_extract(value,'$[0]') FROM json_each(?4))
    ON CONFLICT(organization_id) DO UPDATE SET revision=excluded.revision,
      lots=excluded.lots,updated_at=excluded.updated_at WHERE digital_town_homes.revision=?3`)
    .bind(org,viewer,revision,JSON.stringify([...lots]))
}

export async function homePlan(db, org, viewer = null) {
  for (let i=0; i<3; i++) {
    const [groups, rows, settings] = await db.batch([
      db.prepare(`SELECT id,name FROM yigoutong_organizations WHERE id=?1
        AND (?2 IS NULL OR ${member})`).bind(org,viewer),
      db.prepare(`SELECT m.membership_id AS key,u.id,coalesce(nullif(trim(u.display_name),''),u.username) AS owner,
        json_extract(profile.payload,'$.character') AS character,
        CASE WHEN json_type(profile.payload,'$.appearance')='object' THEN json_extract(profile.payload,'$.appearance') END AS appearance
        ${eligible} AND (?2 IS NULL OR ${member}) ORDER BY m.created_at,u.id`).bind(org,viewer),
      db.prepare(`SELECT revision,lots FROM digital_town_homes WHERE organization_id=?1
        AND (?2 IS NULL OR ${member})`).bind(org,viewer)
    ])
    const organization = groups.results[0]
    if (!organization) return null
    const prior = settings.results[0]
    let revision = prior?.revision ?? 0
    const lots = assignLots(rows.results.map(r => r.key), JSON.parse(prior?.lots ?? '[]'))
    if (JSON.stringify([...lots]) !== (prior?.lots ?? '[]')) {
      if (!(await homeWrite(db,org,revision,lots,viewer).run()).meta.changes) continue
      revision++
    }
    const homes = rows.results.map(({key,id,owner,character,appearance}) => {
      const look = appearance && readAppearance(JSON.parse(appearance))
      return {lot:lots.get(key), id, owner, mine:id===viewer, name:primaryName(owner),
        character:typeof character==='string' ? character : '', ...(look && {appearance:look})}
    }).sort((a,b)=>a.lot-b.lot)
    return {organization,revision,homes,lots,keys:new Map(rows.results.map(r=>[r.id,r.key]))}
  }
  throw Error('Housing roster changed')
}

export async function townHomes(db, viewer, requested) {
  const { results: organizations } = await db.prepare(`SELECT o.id,o.name FROM yigoutong_org_assignments a
    JOIN yigoutong_organizations o ON o.id=a.organization_id WHERE a.user_id=?
    ORDER BY a.created_at,o.id`).bind(viewer).all()
  if (!requested && !organizations.length) return {organizations,homes:[]}
  const org = requested || organizations[0].id
  if (!organizations.some(o=>o.id===org)) return null
  const plan = await homePlan(db,org,viewer)
  if (!plan) return null
  const {organization,homes} = plan
  return {organizations,organization,homes}
}

// Only return revocable share identifiers to the trusted catalog, never file
// contents or storage keys. A second org of the host does not grant entry.
export async function studyShares(db, viewer, org, resident) {
  const {results} = await db.prepare(`SELECT u.id=?2 AS mine, k.id
    FROM yigoutong_org_assignments m JOIN users u ON u.id=m.user_id AND u.disabled=0
    JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND profile.kind='profile'
      AND profile.assistant_id='${primaryAssistant}'
    LEFT JOIN knowledge_shares k ON k.owner_id=u.id AND k.revoked_at IS NULL
    WHERE m.organization_id=?1 AND ${member} AND u.id=?3 AND ${contactAssistantEnabled}`)
    .bind(org,viewer,resident).all()
  if (!results.length) return null
  return {mine:!!results[0].mine, shares:results.map(r=>r.id).filter(Boolean)}
}
