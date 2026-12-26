import { AdminError } from './repository.mjs'
import { officeCandidates, officeSettings } from '../messaging/digital-office.js'
import { deskIds, efundOrganization, floorCapacity, layoutId, maxFloor } from '../../packages/digital-efund/tools/seating.mjs'

function requireValue(valid, message, status = 400) {
  if (!valid) throw new AdminError(message, status)
}

async function organization(repo) {
  const ready = await repo.first(`SELECT count(*) AS tables FROM sqlite_master WHERE type='table'
    AND name IN ('digital_office_settings','yigoutong_org_assignments','yigoutong_assistant_sync')`)
  requireValue(ready.tables === 3, '请先应用账号数据库迁移 0041_digital_office.sql。', 503)
  const org = efundOrganization(await repo.rows('SELECT id, name FROM yigoutong_organizations'))
  requireValue(org, '未找到唯一的易方达组织，请先在组织管理中核对名称。', 409)
  return org
}

export async function readOffice(repo) {
  const org = await organization(repo)
  const settings = await officeSettings(repo.db, org.id)
  const valid = new Set(settings.members.filter(m => m.available).map(m => m.membershipId))
  for (const area of settings.areas) {
    area.members = area.members.filter(id => valid.has(id))
    area.seats = area.seats.filter(s => valid.has(s.memberId))
  }
  return { organization: org, ...settings }
}

function validateArea(input, settings) {
  const { id, name, mode, layout, members, seats } = input ?? {}
  requireValue(typeof name === 'string' && name.trim() && [...name.trim()].length <= 40 &&
    !/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(name), '请填写 1–40 字的办公区名称。')
  requireValue(layout === layoutId, '不支持此办公区布局。')
  const creating = id === null
  requireValue(creating ? settings.areas.length < 24 : settings.areas.some(a => a.id === id),
    creating ? '最多可配置 24 个办公区。' : '办公区不存在。')
  requireValue(!settings.areas.some(a => a.id !== id && a.name.toLowerCase() === name.trim().toLowerCase()),
    '已存在同名办公区。')
  requireValue((mode === 'all' || mode === 'selected') && Array.isArray(members) && Array.isArray(seats) &&
    (mode !== 'all' || !members.length), '请选择有效的显示范围。')
  const valid = new Set(settings.members.filter(m => m.available).map(m => m.membershipId))
  const chosen = new Set(members)
  requireValue(chosen.size === members.length && members.every(id => valid.has(id)), '成员不可用或重复，请刷新后核对。')
  const fixed = new Set(), taken = new Set(), counts = new Map()
  const pins = seats.map(({ memberId, deskId, floor } = {}) => {
    requireValue(valid.has(memberId) && (mode === 'all' || chosen.has(memberId)), '只能安排显示范围内已开放的主智能体。')
    requireValue(deskIds.includes(deskId) && Number.isInteger(floor) && floor >= 1 && floor <= maxFloor, '工位或楼层无效。')
    const key = floor + '/' + deskId
    requireValue(!fixed.has(memberId) && !taken.has(key), '每个工位和每位成员只能分配一次。')
    fixed.add(memberId)
    taken.add(key)
    counts.set(floor, (counts.get(floor) ?? 0) + 1)
    requireValue(counts.get(floor) <= floorCapacity, '每层最多安排 ' + floorCapacity + ' 位智能体。')
    return { memberId, deskId, floor }
  })
  return { id: creating ? crypto.randomUUID() : id, name: name.trim(), layout, mode, members, seats: pins }
}

export async function saveOffice(repo, input) {
  const org = await organization(repo)
  requireValue(org.id === input.organizationId, '组织已切换，请刷新后核对。', 409)
  const settings = await officeSettings(repo.db, org.id)
  const conflict = '配置或成员已变化，请刷新后重新核对。'
  requireValue(input.revision === settings.revision, conflict, 409)
  requireValue(Array.isArray(input.area?.seats) && input.area.seats.every(s => s && typeof s === 'object'), '工位数据无效。')
  const area = validateArea(input.area, settings)
  const creating = input.area.id === null
  requireValue(typeof input.activate === 'boolean' && !(creating && input.activate), '请先保存新办公区，再设为当前办公区。')
  const areas = creating ? [...settings.areas, area] : settings.areas.map(a => a.id === area.id ? area : a)
  const currentId = input.activate ? area.id : settings.currentId
  const plans = JSON.stringify(areas)
  requireValue(Buffer.byteLength(plans) <= 1024 * 1024, '办公区配置过大，请减少固定工位。')
  // Recheck live membership, profile opt-in and revision in the same D1
  // statement as the write. A stale save must never emit a successful audit.
  const keys = area.mode === 'all' ? area.seats.map(s => s.memberId) : area.members
  const statement = repo.statement(`
    INSERT INTO digital_office_settings(organization_id,revision,current_area,areas,updated_at)
    SELECT ?1, ?2 + 1, ?3, ?4, unixepoch()
    WHERE EXISTS (SELECT 1 FROM yigoutong_organizations WHERE id=?1 AND name=?5)
      AND NOT EXISTS (
        SELECT value FROM json_each(?6)
        EXCEPT SELECT membershipId FROM (${officeCandidates}) WHERE status='available'
      )
      AND (?2=0 OR EXISTS (SELECT 1 FROM digital_office_settings WHERE organization_id=?1 AND revision=?2))
    ON CONFLICT(organization_id) DO UPDATE SET revision=excluded.revision,current_area=excluded.current_area,
      areas=excluded.areas,updated_at=excluded.updated_at WHERE digital_office_settings.revision=?2`,
    org.id, settings.revision, currentId, plans, org.name, JSON.stringify(keys))
  const action = creating ? 'create-office' : input.activate && settings.currentId !== currentId ? 'activate-office' : 'update-office'
  const label = `${org.name} · ${area.name} · ${area.mode === 'all' ? '全部' : '指定 ' + area.members.length + ' 人'} · 固定 ${area.seats.length} 席`
  await repo.mutateOrganization(input, action, area.id, label, statement, conflict)
  return { id: area.id, currentId, revision: settings.revision + 1 }
}
