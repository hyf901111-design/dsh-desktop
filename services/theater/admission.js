import { contactAssistantEnabled, primaryAssistant } from '../messaging/contact-assistants.js'

// The application chooses a venue, never a room key. Bind both ends to a
// current session, a specific organization membership and its active theater.
export async function admit(db, key, joining = false) {
  const row = await db.prepare(`
    SELECT m.membership_id AS member, p.revision AS presence, coalesce(s.revision,0) AS revision,
           p.theater_member AS chosen, coalesce(p.theater_legacy_member,
             (SELECT min(a.membership_id) FROM yigoutong_org_assignments a WHERE a.user_id=p.user_id HAVING count(*)=1)
           ) AS previous,
           (${contactAssistantEnabled}) AS visible,
           coalesce(nullif(trim(u.display_name),''),u.username) AS name
    FROM sessions a JOIN users u ON u.id=a.user_id AND u.disabled=0
    JOIN yigoutong_org_assignments m ON m.user_id=u.id AND m.organization_id=?1
    JOIN digital_office_presence p ON p.user_id=u.id AND p.venue='theater'
    LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
    LEFT JOIN yigoutong_assistant_sync profile ON profile.user_id=u.id
      AND profile.kind='profile' AND profile.assistant_id='${primaryAssistant}'
    WHERE a.hash=?2 AND a.expires_at>unixepoch() AND u.id=?3 AND coalesce(s.current_area,'main')=?4
      AND (p.theater_member IS NULL OR p.theater_member=m.membership_id)
  `).bind(key.org, key.session, key.id, key.area).first()
  if (!row) return
  if (!row.chosen && row.previous !== row.member) {
    // Older multi-organization clients send no room on their presence POST.
    // Only the first authenticated join can change the legacy binding. A
    // heartbeat, schedule read or delayed old connection cannot move it back.
    if (!joining) return
    const changed = await db.prepare(`UPDATE digital_office_presence
      SET theater_legacy_member=?1, revision=revision+1, updated_at=unixepoch()
      WHERE user_id=?2 AND venue='theater' AND revision=?3 AND theater_member IS NULL
        AND EXISTS (SELECT 1 FROM yigoutong_org_assignments m JOIN sessions a ON a.user_id=m.user_id
          JOIN users u ON u.id=m.user_id AND u.disabled=0
          LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
          WHERE m.user_id=?2 AND m.membership_id=?1 AND a.hash=?4 AND a.expires_at>unixepoch()
            AND coalesce(s.current_area,'main')=?5)
      RETURNING revision`).bind(row.member, key.id, row.presence, key.session, key.area).first()
    if (!changed) return
    row.presence = changed.revision
  }
  return {
    id: key.id,
    visible: !!row.visible,
    name: [...row.name].slice(0, 48).join(''),
    member: row.member,
    presence: row.presence,
    revision: row.revision,
  }
}
