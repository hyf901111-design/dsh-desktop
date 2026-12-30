import { authenticate } from '../accounts/auth.js'
import { admit } from './admission.js'
import { Auditorium } from './auditorium.js'

const error = (status, code) => Response.json({ error: { code } }, { status, headers: { 'cache-control': 'no-store' } })
const valid = (value) => typeof value === 'string' && /^[\w-]{1,128}$/.test(value)

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/v1/theater/live' || url.search) return error(404, 'NOT_FOUND')
    if (request.method === 'HEAD')
      return new Response(null, {
        status: 204,
        headers: { 'cache-control': 'no-store', 'x-ework-theater': '1', 'x-ework-theater-seating': '1' },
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
    if (this.stage.size >= 96) return error(429, 'THEATER_FULL')
    const seat = await admit(this.env.ACCOUNTS_DB, key, true)
    if (!seat) return error(403, 'THEATER_UNAVAILABLE')
    if (this.stage.size >= 96) return error(429, 'THEATER_FULL')
    const [client, server] = Object.values(new WebSocketPair())
    server.binaryType = 'arraybuffer'
    server.accept()
    this.stage.join(server, seat, async () => {
      const next = await grant()
      if (next?.member === seat.member && next.presence === seat.presence) return next
    })
    return new Response(null, { status: 101, webSocket: client })
  }
}
