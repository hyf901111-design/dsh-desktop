import { arrange, areaForVenue, efundOrganization, emptyArea, isVenue } from '../../packages/digital-efund/tools/seating.mjs'
import { primaryName, readAppearance, readVoice } from '../../packages/digital-efund/tools/appearance.mjs'
import { contactAssistantEnabled, primaryAssistant } from './contact-assistants.js'

// Do not return profile text, memory, tools or the model to either caller.
export const officeCandidates = `
  SELECT u.id, m.membership_id AS membershipId, u.username, u.display_name AS displayName,
    CASE WHEN u.disabled THEN 'disabled' WHEN profile.payload IS NULL THEN 'missing'
      WHEN NOT (${contactAssistantEnabled}) THEN 'closed' ELSE 'available' END AS status,
    json_extract(profile.payload,'$.character') AS character,
    CASE WHEN u.disabled=0 AND ${contactAssistantEnabled} THEN json_extract(profile.payload,'$.voice') END AS voice,
    CASE WHEN u.disabled=0 AND ${contactAssistantEnabled} AND json_type(profile.payload,'$.appearance')='object'
      THEN json_extract(profile.payload,'$.appearance') END AS appearanceJson
  FROM yigoutong_org_assignments m JOIN users u ON u.id=m.user_id
  LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id
    AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
  WHERE m.organization_id=?1`

export async function officeSettings(db, orgId, includeVoices = false) {
  const [settings, candidates] = await db.batch([
    db.prepare(`SELECT revision, current_area AS currentId, areas, updated_at AS updatedAt
      FROM digital_office_settings WHERE organization_id=?`).bind(orgId),
    db.prepare(officeCandidates + ' ORDER BY u.id').bind(orgId)
  ])
  const row = settings.results[0]
  const members = candidates.results.map(({appearanceJson, voice, ...m}) => {
    const appearance = appearanceJson && readAppearance(JSON.parse(appearanceJson))
    return {...m, available: m.status === 'available', name: primaryName(m.displayName || m.username),
      ...(appearance && {appearance}), ...(includeVoices && readVoice(voice) && {voice})}
  })
  const areas = row ? JSON.parse(row.areas) : [{ ...emptyArea('main', '主办公区'), mode: 'all' }]
  return { revision: row?.revision ?? 0, currentId: row?.currentId ?? 'main', updatedAt: row?.updatedAt, areas, members }
}

// Only the dedicated office request receives seating. Normal messaging and
// private assistant-contact permissions are independent of office visibility.
export { isVenue }
export async function applyOfficeDirectory(db, directory, venue = 'office') {
  const org = efundOrganization(directory.organizations ?? (directory.organization ? [directory.organization] : []))
  if (!org) return
  const { areas, currentId, members } = await officeSettings(db, org.id, true)
  const office = areas.find(a => a.id === currentId)
  const area = areaForVenue(office, venue)
  const contacts = new Set((directory.contactAssistants ?? []).filter(a => !a.unavailable).map(a => a.ownerId))
  const seats = arrange(area, members, office)
    .filter(s => s.userId === directory.self.id || contacts.has(s.userId))
    .map(({ userId, floor, deskId }) => ({ userId, floor, deskId }))
  const visible = new Set(seats.map(s => s.userId))
  const voices = new Map(members.filter(m => m.voice).map(m => [m.id, m.voice]))
  if (directory.contactAssistants) directory.contactAssistants = directory.contactAssistants
    .filter(a => visible.has(a.ownerId))
    .map(a => voices.has(a.ownerId) ? { ...a, voice: voices.get(a.ownerId) } : a)
  directory.digitalOffice = { id: area.id, name: area.name, organizationId: org.id, layout: area.layout, seats }
}
