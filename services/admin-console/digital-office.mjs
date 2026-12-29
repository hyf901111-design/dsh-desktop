import { AdminError } from './repository.mjs'
import { officeCandidates, officeSettings } from '../messaging/digital-office.js'
import { areaForVenue, efundOrganization, isVenue, singleLevelPins, venuePlans } from '../../packages/digital-efund/tools/seating.mjs'

function requireValue(valid, message, status = 400) {
  if (!valid) throw new AdminError(message, status)
}

async function officeContext(repo, organizationId) {
  const ready = await repo.first(`SELECT count(*) AS tables FROM sqlite_master WHERE type='table'
    AND name IN ('digital_office_settings','digital_office_presence','yigoutong_org_assignments','yigoutong_assistant_sync')`)
  requireValue(ready.tables === 4, '请先应用易方达小镇数据库迁移 0041 和 0042。', 503)
  const organizations = await repo.rows('SELECT id, name FROM yigoutong_organizations ORDER BY name COLLATE NOCASE, id')
  requireValue(organizations.length, '请先在组织管理中创建组织。', 409)
  const organization = organizationId == null ? efundOrganization(organizations) ?? organizations[0]
    : organizations.find(org => org.id === organizationId)
  requireValue(organization, '组织已变化，请刷新后重新选择。', 409)
  return { organization, organizations }
}

function trimScenes(area, valid, flatten = false) {
  if (!area.scenes) return
  for (const [venue,scene] of Object.entries(area.scenes)) {
    scene.members = scene.members.filter(id => valid.has(id))
    scene.seats = scene.seats.filter(seat => valid.has(seat.memberId))
    if (flatten && venuePlans[venue]) scene.seats = singleLevelPins(scene.seats,venuePlans[venue])
  }
}

export async function readOffice(repo, organizationId) {
  const context = await officeContext(repo, organizationId)
  const settings = await officeSettings(repo.db, context.organization.id)
  const valid = new Set(settings.members.filter(m => m.available).map(m => m.membershipId))
  for (const area of settings.areas) {
    area.members = area.members.filter(id => valid.has(id))
    area.seats = area.seats.filter(s => valid.has(s.memberId))
    area.seats = singleLevelPins(area.seats,venuePlans.office)
    trimScenes(area,valid,true)
  }
  return { ...context, ...settings }
}

function validateArea(input, settings, venue) {
  const { id, name, mode, layout, members, seats } = input ?? {}
  requireValue(typeof name === 'string' && name.trim() && [...name.trim()].length <= 40 &&
    !/[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(name), '请填写 1–40 字的办公区名称。')
  const plan = venuePlans[venue]
  requireValue(layout === plan.layout, '不支持此场景布局。')
  const parent = settings.areas.find(a => a.id === id)
  if (venue !== 'office') requireValue(parent && parent.name === name, '请先在「' + venuePlans.office.name + '」中保存办公区名称。')
  const creating = id === null
  requireValue(creating ? settings.areas.length < 24 : settings.areas.some(a => a.id === id),
    creating ? '最多可配置 24 个办公区。' : '办公区不存在。')
  requireValue(!settings.areas.some(a => a.id !== id && a.name.toLowerCase() === name.trim().toLowerCase()),
    '已存在同名办公区。')
  const inherit = venue !== 'office' && mode === 'inherit'
  requireValue((inherit || mode === 'all' || mode === 'selected') && Array.isArray(members) && Array.isArray(seats) &&
    (mode === 'selected' || !members.length), '座位配置格式无效。')
  const valid = new Set(settings.members.filter(m => m.available).map(m => m.membershipId))
  const chosen = new Set(members)
  requireValue(chosen.size === members.length && members.every(id => valid.has(id)), '成员不可用或重复，请刷新后核对。')
  const fixed = new Set(), taken = new Set()
  const previous = new Map((parent ? areaForVenue(parent,venue).seats : []).map(pin=>[pin.memberId,pin]))
  const pins = seats.map(({ memberId, deskId, floor, join } = {}) => {
    requireValue(valid.has(memberId), '只能固定本组织已开放的主智能体。')
    requireValue(floor === 1, plan.name + '只有一层，请刷新后重新选择座位。')
    requireValue(plan.deskIds.includes(deskId), '所选位置无效。')
    requireValue(!fixed.has(memberId) && !taken.has(deskId), '每个位置和每位成员只能分配一次。')
    fixed.add(memberId)
    taken.add(deskId)
    // Only a new batch assignment can establish a default scene. Manual
    // moves and older editors must not change it or supply a revision.
    const prior = previous.get(memberId)
    const joined = !prior && join === true ? settings.revision + 1 : prior?.joined
    return { memberId, deskId, floor, ...(joined ? {joined} : {}) }
  })
  return { id: creating ? crypto.randomUUID() : id, name: name.trim(), layout, mode, members, seats: pins }
}

export async function saveOffice(repo, input, organizationId) {
  const { organization: org } = await officeContext(repo, organizationId)
  requireValue(org.id === input.organizationId, '组织已切换，请刷新后核对。', 409)
  const settings = await officeSettings(repo.db, org.id)
  const conflict = '配置或成员已变化，请刷新后重新核对。'
  requireValue(input.revision === settings.revision, conflict, 409)
  requireValue(Array.isArray(input.area?.seats) && input.area.seats.every(s => s && typeof s === 'object'), '工位数据无效。')
  const venue = input.venue ?? 'office'
  requireValue(isVenue(venue), '场景无效。')
  requireValue(venue === 'office' || !input.activate, '请在「' + venuePlans.office.name + '」中切换当前办公区。')
  const area = validateArea(input.area, settings, venue)
  const creating = input.area.id === null
  requireValue(typeof input.activate === 'boolean' && !(creating && input.activate), '请先保存新办公区，再设为当前办公区。')
  const areas = creating ? [...settings.areas, area] : settings.areas.map(saved => {
    if (saved.id !== area.id) return saved
    if (venue !== 'office') {
      const {layout,mode,members,seats} = area
      return {...saved, scenes:{...saved.scenes,[venue]:{layout,mode,members,seats}}}
    }
    // Preserve server-side projections even if an older editor submitted
    // the office without them. Only remove pins for unavailable members.
    if (saved.scenes) {
      area.scenes = saved.scenes
      trimScenes(area,new Set(settings.members.filter(m=>m.available).map(m=>m.membershipId)))
    }
    return area
  })
  const currentId = input.activate ? area.id : settings.currentId
  const plans = JSON.stringify(areas)
  requireValue(Buffer.byteLength(plans) <= 1024 * 1024, '办公区配置过大，请减少固定工位。')
  // Recheck live membership, profile opt-in and revision in the same D1
  // statement as the write. A stale save must never emit a successful audit.
  const keys = [...area.members, ...area.seats.map(s => s.memberId)]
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
  const label = [org.name, area.name, venuePlans[venue].name, '固定 ' + area.seats.length + ' 席'].join(' · ')
  await repo.mutateOrganization(input, action, area.id, label, statement, conflict)
  return { id: area.id, currentId, revision: settings.revision + 1 }
}
