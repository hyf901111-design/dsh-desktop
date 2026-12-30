import { isCinemaSeat } from '../../packages/digital-efund/tools/seating.mjs'

// Wire frames are [kind, four-byte host generation, bytes]. 1 and 2 are
// self-contained JPEGs (slide or video). 3 is a short, mono 24 kHz PCM block.
// Slow viewers skip video frames; nobody can run a queue of obsolete slides.
const validFrame = (data) => {
  if (!(data instanceof ArrayBuffer) || data.byteLength < 7 || data.byteLength > 2_097_152) return false
  const bytes = new Uint8Array(data)
  if (bytes[0] === 3) return bytes.length <= 8197 && bytes.length % 2 === 1
  if (bytes[0] !== 1 && (bytes[0] !== 2 || bytes.length > 320_000)) return false
  if (bytes[5] !== 0xff || bytes[6] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false
  // Reject excessive decoded dimensions before fanning out to viewers. Only
  // baseline/progressive JPEGs from the projection canvas are expected.
  const view = new DataView(data)
  for (let i = 7; i + 4 < Math.min(bytes.length - 2, 65536) && bytes[i] === 0xff; ) {
    const marker = bytes[i + 1],
      length = view.getUint16(i + 2)
    if (length < 2 || i + 2 + length > bytes.length - 2) return false
    if (marker === 0xc0 || marker === 0xc2) {
      if (length < 11 || bytes[i + 4] !== 8) return false
      const height = view.getUint16(i + 5),
        width = view.getUint16(i + 7)
      return width > 0 && height > 0 && width <= 2048 && height <= 2048
    }
    if (marker === 0xda) return false
    i += 2 + length
  }
  return false
}

export class Auditorium {
  seats = new Set()
  // Only manual choices override the directory. Multiple windows share one
  // avatar, and a choice lasts only while that member is in this auditorium.
  seating = new Map()
  epoch = crypto.getRandomValues(new Uint32Array(1))[0] || 1
  get size() {
    return this.seats.size
  }
  join(socket, { id, name, visible }, verify) {
    const now = Date.now()
    const seat = {
      socket,
      id,
      name,
      visible,
      verify,
      until: now + 16000,
      commands: 0,
      moves: 0,
      window: now,
      media: 0,
      bytes: 0,
      backlog: 0,
    }
    this.seats.add(seat)
    socket.addEventListener('message', (e) => this.receive(seat, e.data))
    socket.addEventListener('close', () => this.depart(seat))
    socket.addEventListener('error', () => this.depart(seat))
    this.timer ??= setInterval(() => this.sweep(), 2000)
    this.sweep()
    this.announce()
    if (this.latest && this.host) this.send(seat, this.latest)
    else if (this.host && this.size > 2) this.send(this.host, { type: 'refresh', epoch: this.epoch })
    return seat
  }
  send(seat, value) {
    if (!this.seats.has(seat) || seat.until < Date.now()) return
    try {
      seat.socket.send(value instanceof ArrayBuffer ? value : JSON.stringify(value))
    } catch {
      this.depart(seat)
    }
  }
  state(seat) {
    const host = this.host
    const mine = host === seat
    // Frames still go to every receiving socket, including a presenter's
    // second display. Only the current presenter gets the distinct audience.
    const audience = mine ? new Map() : null
    if (audience) {
      const now = Date.now()
      for (const viewer of this.seats) {
        if (viewer.id !== seat.id && viewer.until >= now) audience.set(viewer.id, viewer.name)
      }
    }
    this.send(seat, {
      type: 'stage',
      epoch: this.epoch,
      seating: [...this.seating.values()],
      mine,
      viewers: this.size - (host ? 1 : 0),
      audience: audience ? [...audience.values()] : null,
      host: host ? { id: host.id, name: host.name } : null,
      waiting: !!seat.request,
      requests: mine
        ? [...this.seats]
            .filter((s) => s.request)
            .sort((a, b) => a.request.time - b.request.time)
            .map((s) => ({ id: s.request.id, name: s.name }))
        : [],
    })
  }
  announce() {
    for (const seat of this.seats) this.state(seat)
  }
  seatsChanged(recipient, denied) {
    const update = { type: 'seating', epoch: this.epoch, seating: [...this.seating.values()], denied }
    if (recipient) this.send(recipient, update)
    else for (const peer of this.seats) this.send(peer, update)
  }
  move(viewer, msg) {
    const { id } = viewer
    const current = this.seating.get(id)
    if (!isCinemaSeat(msg.seat) || this.host?.id === id || !viewer.visible)
      return this.seatsChanged(viewer, 'unavailable')
    if (msg.op === 'seated') {
      // A late arrival cannot reclaim an old seat or undo another device's move.
      if (current?.seat !== msg.seat || !current.moving) return
      current.moving = false
    } else {
      if (++viewer.moves > 5) return this.seatsChanged(viewer, 'slow')
      if (current?.seat === msg.seat) return this.seatsChanged(viewer)
      for (const person of this.seating.values())
        if (person.seat === msg.seat) return this.seatsChanged(viewer, 'occupied')
      this.seating.set(id, { id, seat: msg.seat, moving: true })
    }
    this.seatsChanged()
  }
  clearRequests(reason) {
    for (const seat of this.seats) {
      if (seat.request) this.send(seat, { type: 'notice', reason })
      seat.request = undefined
    }
  }
  change(host) {
    this.host = host
    if (host) this.seating.delete(host.id)
    this.epoch = (this.epoch + 1) >>> 0 || 1
    this.latest = undefined
    this.clearRequests('changed')
    for (const s of this.seats) s.backlog = 0
    this.announce()
  }
  depart(seat, code = 1000) {
    if (!this.seats.delete(seat)) return
    if (![...this.seats].some(other => other.id === seat.id)) this.seating.delete(seat.id)
    try {
      seat.socket.close(code, '')
    } catch {}
    if (seat === this.host) this.change(undefined)
    else {
      if (this.size < 2) this.latest = undefined
      this.announce()
    }
    if (!this.size) {
      clearInterval(this.timer)
      this.timer = undefined
    }
  }
  sweep() {
    const now = Date.now()
    for (const seat of this.seats) {
      if (seat.until < now) {
        this.depart(seat, 4001)
        continue
      }
      if (seat.request && seat.request.time + 45000 < now) this.cancel(seat, 'expired')
    }
  }
  cancel(seat, reason) {
    seat.request = undefined
    if (reason) this.send(seat, { type: 'notice', reason })
    this.state(seat)
    if (this.host) this.state(this.host)
  }
  async check(seat) {
    if (!this.seats.has(seat)) return false
    const started = Date.now()
    try {
      const allowed = await seat.verify()
      if (!allowed) this.depart(seat, 4003)
      else if (this.seats.has(seat) && started + 16000 > Date.now()) {
        seat.visible = allowed.visible
        if (!seat.visible && this.seating.delete(seat.id)) this.seatsChanged()
        seat.until = Math.max(seat.until, started + 16000)
        return true
      }
    } catch {
      this.depart(seat, 4010)
    }
    return false
  }
  async command(seat, msg) {
    // Every ownership decision is made in this object, never on a client.
    // Re-check after awaiting D1. A simultaneous claim or an old approval
    // cannot replace an owner who has changed in the meantime.
    if (msg.epoch !== this.epoch) return this.state(seat)
    if (msg.op === 'seat' || msg.op === 'seated') return this.move(seat, msg)
    if (msg.op === 'take' && !this.host) {
      if ((await this.check(seat)) && !this.host && msg.epoch === this.epoch) this.change(seat)
      else this.state(seat)
      return
    }
    if (!this.host) return this.state(seat)
    if (seat !== this.host) {
      if (msg.op === 'ask' && !seat.request) {
        if (seat.lastRequest && Date.now() - seat.lastRequest < 4000)
          return this.send(seat, { type: 'notice', reason: 'slow' })
        seat.lastRequest = Date.now()
        seat.request = { id: crypto.randomUUID(), time: seat.lastRequest }
        this.state(this.host)
      } else if (msg.op === 'cancel' && seat.request) return this.cancel(seat)
      return this.state(seat)
    }
    if (msg.op === 'release') return this.change(undefined)
    if (msg.op === 'clear') {
      this.latest = undefined
      for (const peer of this.seats) if (peer !== seat) this.send(peer, { type: 'clear', epoch: this.epoch })
      return
    }
    if (msg.op !== 'grant' && msg.op !== 'decline') return
    const next = [...this.seats].find((s) => s.request && s.request.id === msg.id)
    if (!next) return this.state(seat)
    if (msg.op === 'decline') return this.cancel(next, 'declined')
    const [from, to] = await Promise.all([this.check(seat), this.check(next)])
    if (
      from &&
      to &&
      this.host === seat &&
      msg.epoch === this.epoch &&
      next.request?.id === msg.id &&
      next.request.time + 45000 >= Date.now() &&
      this.seats.has(next)
    ) {
      next.request = undefined
      this.change(next)
    }
  }
  receive(seat, data) {
    if (!this.seats.has(seat)) return
    const now = Date.now()
    if (seat.until < now) return this.depart(seat, 4001)
    if (now - seat.window >= 1000) {
      seat.window = now
      seat.commands = seat.media = seat.bytes = seat.moves = 0
    }
    if (typeof data === 'string') {
      if (data.length > 512 || ++seat.commands > 72) return this.depart(seat, 4008)
      let msg
      try {
        msg = JSON.parse(data)
      } catch {
        return
      }
      if (!msg || typeof msg.op !== 'string') return
      if (msg.op === 'ack') {
        if (msg.epoch === this.epoch) seat.backlog = Math.max(0, seat.backlog - 1)
        return
      }
      // Authorization heartbeats must not swallow a simultaneous control.
      if (msg.op === 'ping') {
        if (seat.ping && now - seat.ping < 2500) return
        seat.ping = now
        return this.check(seat).then((ok) => {
          if (ok) this.send(seat, { type: 'pong' })
        })
      }
      if (msg.op !== 'grant' && msg.op !== 'take') return this.command(seat, msg)
      if (seat.busy) return
      seat.busy = true
      return this.command(seat, msg).finally(() => {
        seat.busy = false
      })
    }
    if (!validFrame(data)) return this.depart(seat, 4003)
    if (new DataView(data).getUint32(1) !== this.epoch) return
    if (seat !== this.host) return this.depart(seat, 4003)
    const kind = new Uint8Array(data)[0]
    if (++seat.media > 90 || (seat.bytes += data.byteLength) > 5_000_000) return this.depart(seat, 4008)
    if (this.size < 2) return
    if (kind !== 3) this.latest = data
    for (const peer of this.seats) {
      if (peer === seat) continue
      if (kind === 2 && peer.backlog >= 3 && now - peer.lastFrame < 1000) continue
      if (kind === 2) {
        peer.backlog = now - peer.lastFrame >= 1000 ? 1 : peer.backlog + 1
        peer.lastFrame = now
      }
      this.send(peer, data)
    }
  }
}
