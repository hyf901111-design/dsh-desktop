import { AdminError } from './repository.mjs'
import { readGuide } from '../messaging/town-guide.js'

const conflict = '社区知识库已在别处更新，请刷新后重新编辑。'
const unsafe = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u
function field(value, label, limit) {
  if (typeof value !== 'string') throw new AdminError('请填写' + label, 400)
  const clean = value.replace(/\r\n?/g, '\n').trim()
  if (!clean || clean.length > limit || unsafe.test(clean) || (label === '标题' && clean.includes('\n')))
    throw new AdminError(label + '不能为空、包含控制字符或超过 ' + limit + ' 字。', 400)
  return clean
}

export async function getTownGuide(repo, org) {
  if (!org) throw new AdminError('请选择组织。', 400)
  const organization = await repo.organization(org)
  return {
    ...(await readGuide(repo.db, organization.id)),
    organization: { id: organization.id, name: organization.name },
  }
}

export async function saveTownGuide(repo, org, input) {
  if (!org || input?.organizationId !== org) throw new AdminError('请核对组织。', 400)
  const { revision, entries } = input
  if (!Number.isSafeInteger(revision) || revision < 0 || !Array.isArray(entries) || entries.length > 32)
    throw new AdminError('知识库格式不正确，最多可保存 32 条。', 400)
  const titles = new Set()
  let length = 0
  const normalized = entries.map((entry) => {
    const title = field(entry?.title, '标题', 60)
    const content = field(entry?.content, '正文', 1000)
    const key = title.normalize('NFKC').toLowerCase()
    if (titles.has(key)) throw new AdminError('每条知识需要不同的标题。', 400)
    titles.add(key)
    length += title.length + content.length
    if (length > 15000 || typeof entry?.enabled !== 'boolean')
      throw new AdminError('请检查发布状态和总字数，最多可保存 15000 字。', 400)
    return { title, content, enabled: entry.enabled }
  })
  const organization = await repo.organization(org)
  const save = repo.db
    .prepare(
      `INSERT INTO digital_town_guide(organization_id,revision,entries,updated_at)
    SELECT ?1, ?2+1, ?3, unixepoch() WHERE ?2=0 OR EXISTS (
      SELECT 1 FROM digital_town_guide WHERE organization_id=?1 AND revision=?2)
    ON CONFLICT(organization_id) DO UPDATE SET revision=excluded.revision,
      entries=excluded.entries,updated_at=excluded.updated_at
    WHERE digital_town_guide.revision=?2`,
    )
    .bind(org, revision, JSON.stringify(normalized))
  const label = organization.name + ' · 社区知识库 · 启用 ' + normalized.filter((e) => e.enabled).length + ' 条'
  await repo.mutateOrganization(input, 'save-town-guide', org, label, save, conflict)
  return { revision: revision + 1, entries: normalized }
}
