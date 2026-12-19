// Linked band and suspended badge inspired by https://reactbits.dev/components/lanyard.
// Positions are in stage pixels, with the top centre as the origin. The
// badge's x/y are offsets from its rest position. Time is in seconds.
const links = 8
const maxStep = 1 / 240
const restTilt = 4 * Math.PI / 180

type Point = { x: number; y: number }

class Ribbon {
  readonly nodes = Array.from({ length: links + 1 }, () => ({ x: 0, y: 0, vx: 0, vy: 0 }))
  readonly deflection = { x: 0, y: 0 }
  resting = true

  constructor(private readonly stiffness: number, private readonly weight: number) {}

  // A tensioned string with pinned ends. Neighbour forces propagate changes
  // along the band. Integrate velocities first, before moving any of the nodes.
  advance(anchor: number, hook: Point, dt: number, reset: boolean) {
    const dx = hook.x - anchor
    const span = Math.hypot(dx, hook.y)
    const sag = this.weight * (span - .72 * Math.abs(hook.y))
    // The two halves of the folded loop bow out a little under vertical load.
    const bow = Math.sign(anchor) * .055 * hook.y ** 2 / (span + 1)
    const k = this.stiffness
    const load = 8 * k / (links * links)
    const nodes = this.nodes
    nodes[0]!.x = anchor
    nodes[links]!.x = hook.x
    nodes[links]!.y = hook.y
    for (let i = 1; !reset && dt > 0 && i < links; i++) {
      const a = nodes[i - 1]!, b = nodes[i]!, c = nodes[i + 1]!
      b.vx += (k * (a.x + c.x - 2 * b.x) + load * bow - 12 * b.vx) * dt
      b.vy += (k * (a.y + c.y - 2 * b.y) + load * sag - 12 * b.vy) * dt
    }
    this.resting = true
    for (let i = 1; i < links; i++) {
      const node = nodes[i]!, t = i / links
      const x = anchor + dx * t, y = hook.y * t
      const envelope = 4 * t * (1 - t)
      const restX = x + envelope * bow, restY = y + envelope * sag
      if (reset) {
        node.x = restX
        node.y = restY
        node.vx = node.vy = 0
        continue
      }
      node.x += node.vx * dt
      node.y += node.vy * dt
      // A captured pointer can cross the entire window in one event. Limit
      // slack, never the pointer, so a contracting band cannot turn inside out.
      const distance = Math.hypot(node.x - x, node.y - y)
      const slack = (.24 * span + 4) * envelope
      if (distance > slack) {
        const ratio = slack / distance
        node.x = x + (node.x - x) * ratio
        node.y = y + (node.y - y) * ratio
        node.vx *= ratio
        node.vy *= ratio
      }
      const motion = Math.abs(node.x - restX) + Math.abs(node.y - restY) + .05 * (Math.abs(node.vx) + Math.abs(node.vy))
      if (motion > .2) this.resting = false
    }
    // The displacement from equilibrium feeds back into the clasp and card.
    const middle = nodes[links / 2]!
    this.deflection.x = middle.x - (anchor + dx / 2 + bow)
    this.deflection.y = middle.y - (hook.y / 2 + sag)
  }
}

export class Lanyard {
  readonly front = new Ribbon(2070, .146)
  readonly back = new Ribbon(1620, .182)
  readonly hook = { x: 0, y: 0 }
  width = 0
  pivot = 0
  card = 0
  x = 0
  y = 0
  vx = 0
  vy = 0
  twist = 0
  spin = 0
  swivel = 0
  private swivelSpeed = 0

  get rotation() { return restTilt + this.twist * Math.PI / 180 }

  reset() {
    this.x = this.y = this.vx = this.vy = this.twist = this.spin = 0
    this.updateBand(0, true)
  }

  private swing(dt: number) {
    const length = Math.max(1, this.pivot + .32 * this.card)
    const y = this.y + length
    const distance = Math.hypot(this.x, y) || 1
    const radialSpeed = (this.x * this.vx + y * this.vy) / distance
    const gravity = 54 * length
    const extension = distance - length
    // Tension is zero when slack. A softer spring at full extension and
    // quadratic air resistance keep large throws within comfortable speeds.
    const spring = 31 * extension + 70 * length * Math.tanh(extension / (.55 * length))
    const pull = Math.max(0, gravity + spring + 3.5 * radialSpeed) / distance
    const drag = 4 + .0011 * Math.hypot(this.vx, this.vy)
    const lift = gravity - pull * y
    const { deflection } = this.front
    this.vx += (Math.sin(restTilt) * lift - pull * this.x - drag * this.vx + 4 * deflection.x) * dt
    this.vy += (lift - drag * this.vy + 4 * deflection.y) * dt
    this.x += this.vx * dt
    this.y += this.vy * dt

    // The eyelet pulls on the top edge, so the body turns after the clasp.
    const target = -17 * Math.atan2(this.x, Math.max(this.pivot * .6, y))
    this.spin += (130 * (target - this.twist) - 9 * this.spin) * dt
    this.twist += this.spin * dt
  }

  private updateBand(dt: number, reset = false) {
    const anchor = .028 * this.width
    const y = this.pivot + this.y
    // Let the buckle lag the pull slightly. A mechanical stop keeps it
    // above the face even if the pointer goes past the top attachment.
    const dx = anchor - this.x + (reset ? 0 : this.front.deflection.x)
    const dy = y - .36 * Math.abs(this.x) - (reset ? 0 : this.front.deflection.y)
    const pull = Math.atan2(dx, Math.max(.28 * this.card, dy))
    const target = Math.max(this.rotation - 1, Math.min(this.rotation + 1, pull))
    if (reset) {
      this.swivel = target
      this.swivelSpeed = 0
    } else {
      this.swivelSpeed += (1050 * (target - this.swivel) - 50 * this.swivelSpeed) * dt
      this.swivel += this.swivelSpeed * dt
    }
    const radius = .215 * this.card
    this.hook.x = this.x + radius * Math.sin(this.swivel)
    this.hook.y = y - radius * Math.cos(this.swivel)
    this.front.advance(anchor, this.hook, dt, reset)
    this.back.advance(-.035 * this.width, this.hook, dt, reset)
  }

  advance(seconds: number, held: boolean, reduced = false) {
    const count = Math.max(1, Math.ceil(seconds / maxStep))
    const dt = seconds / count
    for (let i = 0; i < count; i++) {
      if (!held) this.swing(dt)
      this.updateBand(dt, reduced)
    }
  }

  get bandStill() {
    return this.front.resting && this.back.resting && Math.abs(this.swivelSpeed) < .01
  }

  get resting() {
    return this.bandStill && Math.abs(this.x) + Math.abs(this.y) + .1 * (Math.abs(this.vx) + Math.abs(this.vy)) +
      1.8 * Math.abs(this.twist) + .16 * Math.abs(this.spin) < .38
  }
}
