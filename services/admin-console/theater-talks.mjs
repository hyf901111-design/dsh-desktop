import { AdminError } from './repository.mjs'
import { readOffice } from './digital-office.mjs'
import { areaForVenue, withOfficeMembers } from '../../packages/digital-efund/tools/seating.mjs'
import { deliverTalk, samePlan, vacant, validTalk } from '../messaging/theater-talks.js'

const pageSize = 10
const stale = '排期或剧院设置已变化，请刷新后重试。'
const conflict = '与现有演讲时间冲突，或排期已变化。请核对后重试。'
async function context(repo, params) {
  const org = params.get('organizationId'),
    area = params.get('areaId')
  if (!org || !area) throw new AdminError('请选择组织及办公区。')
  const { areas, revision, organization } = await readOffice(repo, org)
  const office = areas.find((item) => item.id === area)
  if (!office) throw new AdminError(stale, 409)
  const theater = withOfficeMembers(areaForVenue(office, 'theater'), office)
  return {
    org,
    area,
    revision,
    label: organization.name + ' · ' + office.name,
    members: theater.mode === 'all' ? null : theater.members,
  }
}

export async function listTalks(repo, params) {
  const { org, area } = await context(repo, params)
  const page = Number(params.get('page') ?? 1),
    view = params.get('view') ?? 'upcoming'
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000 || !['upcoming', 'past', 'withdrawn'].includes(view))
    throw new AdminError('无效的排期范围。')
  const where =
    `FROM digital_office_talks WHERE organization_id=? AND area_id=? AND ` +
    (view === 'withdrawn'
      ? 'withdrawn_at IS NOT NULL'
      : 'withdrawn_at IS NULL AND ends_at' + (view === 'past' ? '<=' : '>') + 'unixepoch()')
  const order = view === 'withdrawn' ? 'withdrawn_at DESC,id DESC' : view === 'past' ? 'starts_at DESC' : 'starts_at'
  const [count, rows] = await repo.db.batch([
    repo.statement('SELECT count(*) AS total ' + where, org, area),
    repo.statement(
      `SELECT id,title,speaker,starts_at AS startsAt,ends_at AS endsAt,revision,owner_member IS NOT NULL AS reserved,
      withdrawn_at AS withdrawnAt ${where} ORDER BY ${order} LIMIT ? OFFSET ?`,
      org,
      area,
      pageSize,
      (page - 1) * pageSize,
    ),
  ])
  return { page, pageSize, total: count.results[0].total, items: rows.results }
}
export async function saveTalk(repo, input, params) {
  const { org, area, revision: planRevision, label, members } = await context(repo, params)
  if (input.organizationId !== org || input.areaId !== area) throw new AdminError(stale, 409)
  const { action, id, revision, startsAt, endsAt } = input
  const creating = action === 'publish'
  const editing = action === 'edit'
  if (
    !['publish', 'edit', 'withdraw', 'restore'].includes(action) ||
    (creating
      ? id != null || revision != null
      : !Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(revision) || revision < 1)
  )
    throw new AdminError('无效的排期操作。')
  const current =
    !creating &&
    (await repo.first(
      `SELECT title,starts_at AS start,ends_at AS end,withdrawn_at AS withdrawn
      FROM digital_office_talks WHERE id=? AND revision=? AND organization_id=? AND area_id=?`,
      id,
      revision,
      org,
      area,
    ))
  if (!creating && (!current || !!current.withdrawn !== (action === 'restore'))) throw new AdminError(stale, 409)
  if ((creating || editing) && !validTalk(input)) throw new AdminError('请填写演讲主题、讲者及有效的起止时间。')
  const start = creating || editing ? startsAt : current.start
  const end = creating || editing ? endsAt : current.end
  if (action !== 'withdraw' && end <= Math.floor(Date.now() / 1000)) throw new AdminError('演讲的结束时间已过。')
  const title = creating || editing ? input.title.trim() : current.title
  const change = crypto.randomUUID()
  let statement
  if (creating) {
    statement = repo.statement(
      `INSERT INTO digital_office_talks
      (organization_id,area_id,title,speaker,starts_at,ends_at,change_id,change_kind)
      SELECT ?,?,?,?,?,?,?,'publish' WHERE ${samePlan} AND ${vacant}`,
      org,
      area,
      title,
      input.speaker.trim(),
      start,
      end,
      change,
      org,
      planRevision,
      org,
      area,
      0,
      end,
      start,
    )
  } else {
    const update = editing
      ? 'title=?,speaker=?,starts_at=?,ends_at=?'
      : action === 'restore'
        ? 'withdrawn_at=NULL'
        : 'withdrawn_at=unixepoch()'
    const args = editing ? [title, input.speaker.trim(), start, end] : []
    statement = repo.statement(
      `UPDATE digital_office_talks SET ${update},revision=revision+1,updated_at=unixepoch(),
      change_id=?,change_kind=? WHERE id=? AND revision=? AND organization_id=? AND area_id=? AND ${samePlan}
      ${action === 'withdraw' ? '' : 'AND ' + vacant}`,
      ...args,
      change,
      action,
      id,
      revision,
      org,
      area,
      org,
      planRevision,
      ...(action === 'withdraw' ? [] : [org, area, id, end, start]),
    )
  }
  await repo.mutateOrganization(
    input,
    action + '-theater-talk',
    org,
    label + ' · ' + title,
    statement,
    action === 'withdraw' ? stale : conflict,
    creating ? [deliverTalk(repo.db, change, members)] : [],
  )
  return { ok: true }
}
