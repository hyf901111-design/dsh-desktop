import { AdminError } from './repository.mjs'
import { preparePlaylist, publishWithFiles } from './notice-files.mjs'
import { playback } from '../../packages/digital-efund/tools/notice-media.mjs'

const pageSize = 10

export async function listTownNotices(repo, params) {
  const org = await repo.organization(params.get('organizationId'))
  const page = Number(params.get('page') ?? 1)
  if (!Number.isSafeInteger(page) || page < 1 || page > 100000) throw new AdminError('无效的页码')
  const [count, items] = await repo.db.batch([
    repo.statement('SELECT COUNT(*) AS total FROM digital_office_notices WHERE organization_id=?', org.id),
    repo.statement(`SELECT id, title, body, revision, published_at AS publishedAt, updated_at AS updatedAt,
      withdrawn_at AS withdrawnAt, media FROM digital_office_notices
      WHERE organization_id=? ORDER BY id DESC LIMIT ? OFFSET ?`, org.id, pageSize, (page - 1) * pageSize),
  ])
  return { page, pageSize, total: count.results[0].total, items: items.results.map(row => ({...row, media: playback(row)})) }
}

function content(input, hasMedia) {
  const title = typeof input.title === 'string' ? input.title.trim() : ''
  // A poster-only notice still has a readable description on older clients.
  const body = (typeof input.body === 'string' ? input.body.replace(/\r\n?/g, '\n').trim() : '') || (hasMedia ? title : '')
  if (!title || [...title].length > 60 || /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(title))
    throw new AdminError('请填写 1–60 字的单行标题。')
  if (!body || [...body].length > 4000 || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(body.replace(/[\n\t]/g, '')))
    throw new AdminError('请填写 1–4000 字的正文。')
  return { title, body }
}

export async function saveTownNotice(repo, input, organizationId, bucket, files = []) {
  if (input.organizationId !== organizationId) throw new AdminError('组织已切换，请重新核对。', 409)
  const org = await repo.organization(organizationId)
  const { action, id, revision } = input
  const conflict = '公告或组织已变化，请刷新后重新核对。'
  let statement, label, playlist
  if (action === 'publish') {
    if (id != null || revision != null) throw new AdminError('新公告不能带有历史编号。')
    playlist = await preparePlaylist(null, input.media, files)
    const { title, body } = content(input, playlist.value)
    label = title
    statement = repo.statement(`INSERT INTO digital_office_notices(organization_id, title, body, media)
      SELECT id, ?, ?, ? FROM yigoutong_organizations WHERE id=? AND name=?`, title, body, playlist.value, org.id, org.name)
  } else {
    if (!['edit', 'withdraw', 'restore'].includes(action) || !Number.isSafeInteger(id) || id < 1 ||
        !Number.isSafeInteger(revision) || revision < 1) throw new AdminError('无效的公告操作。')
    const current = await repo.first('SELECT title, media, revision FROM digital_office_notices WHERE id=? AND organization_id=?', id, org.id)
    if (!current || current.revision !== revision) throw new AdminError(conflict, 409)
    label = current.title
    const values = []
    let update = action === 'restore' ? 'withdrawn_at=NULL' : 'withdrawn_at=unixepoch()'
    if (action === 'edit') {
      playlist = await preparePlaylist(current.media, input.media, files)
      const { title, body } = content(input, playlist.value)
      label = title
      update = 'title=?, body=?, media=?'
      values.push(title, body, playlist.value)
    }
    statement = repo.statement(`UPDATE digital_office_notices SET ${update}, revision=revision+1, updated_at=unixepoch()
      WHERE id=? AND organization_id=? AND revision=? AND withdrawn_at IS ${action === 'restore' ? 'NOT ' : ''}NULL`,
      ...values, id, org.id, revision)
  }
  const commit = () => repo.mutateOrganization(input, action + '-town-notice', org.id, org.name + ' · ' + label, statement, conflict)
  if (playlist) await publishWithFiles(bucket, playlist, commit)
  else await commit()
  return { ok: true }
}
