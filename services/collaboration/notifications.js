import { liveUser, notificationsPage, flushOutbox } from './repository.js'
import { json, errorResponse, fail } from './validation.js'

// The desktop already revalidates every 10 s. Only wake a sleeping object
// if a connection has not passed a session check for three heartbeats.
const silentMs = 30_000

export class ResearchNotifications {
  constructor(ctx, env) {
    this.ctx = ctx
    this.env = env
  }
  async fetch(request) {
    try {
      if (new URL(request.url).pathname === '/connect') {
        const { user } = JSON.parse(
          request.headers.get('x-collaboration-context')
        )
        await liveUser(this.env, user)
        const pair = new WebSocketPair()
        this.ctx.acceptWebSocket(pair[1])
        pair[1].serializeAttachment({ user, checkedAt: Date.now() })
        pair[1].send(
          JSON.stringify({
            type: 'welcome',
            scope: 'notifications',
            ...(await notificationsPage(this.env, user.id))
          })
        )
        await this.scheduleCheck()
        this.ctx.waitUntil(flushOutbox(this.env).catch(() => {}))
        return new Response(null, { status: 101, webSocket: pair[0] })
      }
      const { userId, notification } = await request.json()
      for (const socket of this.ctx.getWebSockets()) {
        const { user } = socket.deserializeAttachment()
        try {
          await liveUser(this.env, user)
          if (user.id === userId)
            socket.send(JSON.stringify({ type: 'notification', notification }))
        } catch {
          try {
            socket.close(4003, 'LOGIN_REQUIRED')
          } catch {}
        }
      }
      return json({ ok: true })
    } catch (e) {
      return errorResponse(e)
    }
  }
  async webSocketMessage(socket, data) {
    try {
      const { user } = socket.deserializeAttachment()
      await liveUser(this.env, user)
      if (typeof data !== 'string' || data.length > 1024)
        fail('INVALID_MESSAGE')
      const message = JSON.parse(data)
      if (message.type !== 'ping') fail('UNKNOWN_MESSAGE')
      socket.serializeAttachment({ user, checkedAt: Date.now() })
      socket.send(JSON.stringify({ type: 'pong' }))
      await this.scheduleCheck()
    } catch (e) {
      socket.send(
        JSON.stringify({ type: 'error', ...(await errorResponse(e).json()) })
      )
      if (e.status === 401) socket.close(4003, 'LOGIN_REQUIRED')
    }
  }
  webSocketClose() {}
  webSocketError() {}
  async scheduleCheck() {
    const scheduled = await this.ctx.storage.getAlarm()
    const now = Date.now()
    if (scheduled !== null && scheduled > now + silentMs / 2) return

    // Each device has its own login. A newer connection must never move a
    // silent sibling's deadline. Attachments survive hibernation.
    let next = Infinity
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== 1) continue
      const { checkedAt = 0 } = socket.deserializeAttachment()
      next = Math.min(next, checkedAt + silentMs)
    }
    if (next === Infinity || (scheduled !== null && next <= scheduled)) return
    await this.ctx.storage.setAlarm(Math.max(now + 1000, next))
  }
  async alarm() {
    for (const socket of this.ctx.getWebSockets()) {
      if (socket.readyState !== 1) continue
      const { user, checkedAt = 0 } = socket.deserializeAttachment()
      if (Date.now() - checkedAt < silentMs) continue
      try {
        await liveUser(this.env, user)
        socket.serializeAttachment({ user, checkedAt: Date.now() })
      } catch {
        try {
          socket.close(4003, 'LOGIN_REQUIRED')
        } catch {}
      }
    }
    await this.scheduleCheck()
  }
}
