import { authenticate } from '../accounts/auth.js'
import { contactAssistantEnabled, primaryAssistant } from '../messaging/contact-assistants.js'
import { areaForVenue, withOfficeMembers } from '../../packages/digital-efund/tools/seating.mjs'
import { Auditorium } from './auditorium.js'

const error = (status, code) => Response.json({ error: { code } }, { status, headers: { 'cache-control': 'no-store' } })
const valid = (value) => typeof value === 'string' && /^[\w-]{1,128}$/.test(value)

// The application chooses a venue, never a room key. Bind both ends to a
// current session, a specific organization membership and its active theater.
async function admit(db, key) {
  const row = await db
    .prepare(
      `
    SELECT m.membership_id AS member, p.revision AS presence, s.areas,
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
  if (row.areas != null) {
    const office = JSON.parse(row.areas).find((value) => value.id === key.area)
    if (!office) return
    const theater = withOfficeMembers(areaForVenue(office, 'theater'), office)
    if (theater.mode !== 'all' && !theater.members.includes(row.member)) return
  }
  return { id: key.id, name: row.name.slice(0, 48), member: row.member, presence: row.presence }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/v1/theater/live' || url.search) return error(404, 'NOT_FOUND')
    if (request.method === 'HEAD')
      return new Response(null, {
        status: 204,
        headers: { 'cache-control': 'no-store', 'x-ework-theater': '1' },
      })
    if (request.method !== 'GET') return error(405, 'METHOD_NOT_ALLOWED')
    try {
      const user = await authenticate(request, env)
      if (!user) return error(401, 'LOGIN_REQUIRED')
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return error(426, 'WEBSOCKET_REQUIRED')
      if (!env.THEATER_JOINS || !(await env.THEATER_JOINS.limit({ key: user.id })).success) return error(429, 'BUSY')
      const org = request.headers.get('x-ework-organization')
      const area = request.headers.get('x-ework-area')
      if (!valid(org) || !valid(area)) return error(403, 'THEATER_UNAVAILABLE')
      const id = env.STAGES.idFromName(JSON.stringify([org, area]))
      // No client-controlled identity, display name or WebSocket ticket.
      return env.STAGES.get(id).fetch('https://stage.internal/join', {
        headers: {
          Upgrade: 'websocket',
          'x-seat': JSON.stringify({ id: user.id, session: user.session_hash, org, area }),
        },
      })
    } catch {
      return error(503, 'THEATER_UNAVAILABLE')
    }
  },
}

// The room is intentionally transient. There is no object storage, recording,
// chat entry or Durable Object storage. A restarted room begins with a blank screen.
export class TheaterStage {
  constructor(ctx, env) {
    this.env = env
    this.stage = new Auditorium()
  }
  async fetch(request) {
    const key = JSON.parse(request.headers.get('x-seat'))
    const grant = () => admit(this.env.ACCOUNTS_DB, key)
    const seat = await grant()
    if (!seat) return error(403, 'THEATER_UNAVAILABLE')
    if (this.stage.size >= 96) return error(429, 'THEATER_FULL')
    const [client, server] = Object.values(new WebSocketPair())
    server.binaryType = 'arraybuffer'
    server.accept()
    this.stage.join(server, seat, async () => {
      const next = await grant()
      return !!next && next.member === seat.member && next.presence === seat.presence
    })
    return new Response(null, { status: 101, webSocket: client })
  }
}
