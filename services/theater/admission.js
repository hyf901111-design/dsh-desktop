import { contactAssistantEnabled, primaryAssistant } from '../messaging/contact-assistants.js'
import { areaForVenue, withOfficeMembers } from '../../packages/digital-efund/tools/seating.mjs'

// The application chooses a venue, never a room key. Bind both ends to a
// current session, a specific organization membership and its active theater.
export async function admit(db, key) {
  const row = await db
    .prepare(
      `
    SELECT m.membership_id AS member, p.revision AS presence, s.areas, coalesce(s.revision,0) AS revision,
           coalesce(nullif(trim(u.display_name),''),u.username) AS name
    FROM sessions a JOIN users u ON u.id=a.user_id AND u.disabled=0
    JOIN yigoutong_org_assignments m ON m.user_id=u.id AND m.organization_id=?1
    JOIN digital_office_presence p ON p.user_id=u.id AND p.venue='theater'
    JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id AND profile.kind='profile'
      AND profile.assistant_id=?2 AND ${contactAssistantEnabled}
    LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
    WHERE a.hash=?3 AND a.expires_at>unixepoch() AND u.id=?4 AND coalesce(s.current_area,'main')=?5
  `,
    )
    .bind(key.org, primaryAssistant, key.session, key.id, key.area)
    .first()
  if (!row) return
  let theater
  if (row.areas != null) {
    const office = JSON.parse(row.areas).find((value) => value.id === key.area)
    if (!office) return
    theater = withOfficeMembers(areaForVenue(office, 'theater'), office)
    if (theater.mode !== 'all' && !theater.members.includes(row.member)) return
  }
  return {
    id: key.id,
    name: [...row.name].slice(0, 48).join(''),
    member: row.member,
    presence: row.presence,
    revision: row.revision,
    members: !theater || theater.mode === 'all' ? null : theater.members,
  }
}
