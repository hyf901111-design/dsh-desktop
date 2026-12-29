import { AdminError } from './repository.mjs'
import { readHonor } from '../../src/shared/town-floor.ts'

const members = `SELECT m.membership_id AS key,u.username,coalesce(nullif(trim(u.display_name),''),u.username) AS owner,
  EXISTS(SELECT 1 FROM digital_town_honor_walls w WHERE w.membership_id=m.membership_id) AS honorWall
  FROM yigoutong_org_assignments m JOIN users u ON u.id=m.user_id
  WHERE m.organization_id=?1 AND u.disabled=0`

export async function readAwards(repo, org) {
  if (!org) throw new AdminError('请选择组织。', 400)
  const people = await repo.rows(members + ' ORDER BY owner,u.username', org)
  const awards = await repo.rows(
    `SELECT id, title, period, kind,note, a.membership_id AS key
    FROM digital_town_awards a JOIN yigoutong_org_assignments m ON m.membership_id=a.membership_id
    WHERE m.organization_id=? ORDER BY period DESC, a.created_at DESC, a.id`,
    org,
  )
  return { organizationId: org, people: people.map((p) => ({ ...p, honorWall: p.honorWall === 1 })), awards }
}

export async function assignAward(repo, org, input) {
  if (!org || input.organizationId !== org || typeof input.key !== 'string')
    throw new AdminError('请核对组织和获奖人。', 400)
  const { key, action } = input
  const revoke = action === 'revoke'
  const wall = action === 'enable-wall' || action === 'disable-wall'
  if (!wall && !revoke && action !== 'grant') throw new AdminError('请选择荣誉管理操作。', 400)
  const member = await repo.first(members + ' AND m.membership_id=?2', org, key)
  if (!member) throw new AdminError('成员信息已变化。', 409)
  const label = member.owner + ' (' + member.username + ')'
  if (wall) {
    const enabled = action === 'enable-wall'
    const statement = repo.statement(
      enabled
        ? `INSERT INTO digital_town_honor_walls(membership_id)
           SELECT ?2 WHERE EXISTS(${members} AND m.membership_id=?2)
           ON CONFLICT(membership_id) DO NOTHING`
        : `DELETE FROM digital_town_honor_walls
           WHERE membership_id=?2 AND EXISTS(${members} AND m.membership_id=?2)`,
      org,
      key,
    )
    await repo.mutateOrganization(
      input,
      enabled ? 'enable-town-honor-wall' : 'disable-town-honor-wall',
      org,
      label + ' · 住宅荣誉墙',
      statement,
      '荣誉墙状态或组织成员已变化，请刷新后重试。',
    )
    return { honorWall: enabled }
  }
  const id = revoke ? input.id : crypto.randomUUID()
  if (typeof id !== 'string') throw new AdminError('请选择荣誉。', 400)
  const honor = revoke
    ? await repo.first('SELECT title,period FROM digital_town_awards WHERE membership_id=? AND id=?', key, id)
    : readHonor(input.honor)
  if (!honor) throw new AdminError('请核对荣誉信息及授予时间。', 400)
  const statement = revoke
    ? repo.statement(
        `DELETE FROM digital_town_awards WHERE id=?3 AND membership_id=?2 AND EXISTS(${members} AND m.membership_id=?2)`,
        org,
        key,
        id,
      )
    : repo.statement(
        `INSERT INTO digital_town_awards(id,membership_id,title,period,kind,note)
      SELECT ?3,?2,?4,?5,?6,?7 WHERE EXISTS(${members} AND m.membership_id=?2)
        AND (SELECT count(*) FROM digital_town_awards WHERE membership_id=?2)<256
      ON CONFLICT(membership_id,period,title) DO NOTHING`,
        org,
        key,
        id,
        honor.title,
        honor.period,
        honor.kind,
        honor.note,
      )
  await repo.mutateOrganization(
    input,
    revoke ? 'revoke-town-award' : 'grant-town-award',
    org,
    label + ' · ' + honor.period + ' · ' + honor.title,
    statement,
    '记录已存在或成员信息已变化，请刷新后重试。',
  )
  return { id }
}
