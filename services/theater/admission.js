// The application chooses a venue, never a room key. Bind both ends to a
// current session, a specific organization membership and its active theater.
export async function admit(db, key) {
  const row = await db
    .prepare(
      `
    SELECT m.membership_id AS member, p.revision AS presence, coalesce(s.revision,0) AS revision,
           coalesce(nullif(trim(u.display_name),''),u.username) AS name
    FROM sessions a JOIN users u ON u.id=a.user_id AND u.disabled=0
    JOIN yigoutong_org_assignments m ON m.user_id=u.id AND m.organization_id=?1
    JOIN digital_office_presence p ON p.user_id=u.id AND p.venue='theater'
    LEFT JOIN digital_office_settings s ON s.organization_id=m.organization_id
    WHERE a.hash=?2 AND a.expires_at>unixepoch() AND u.id=?3 AND coalesce(s.current_area,'main')=?4
  `,
    )
    .bind(key.org, key.session, key.id, key.area)
    .first()
  if (!row) return
  return {
    id: key.id,
    name: [...row.name].slice(0, 48).join(''),
    member: row.member,
    presence: row.presence,
    revision: row.revision,
  }
}
