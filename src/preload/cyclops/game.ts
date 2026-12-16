import { arena, constrain, contactDistance, type Block } from './arena.ts'
import { flock, inFlock, intercept, moveFlock, type Sheep } from './flock.ts'
// Screen-independent game units. A narrow pane and a landscape pane have
// the same short side, movement speed and telegraph duration.
export type Point = { x: number; y: number }
export type Scene = 'title' | 'enter' | 'sleep' | 'wake' | 'fight' | 'won' | 'lost'
export type Cue =
  | 'step'
  | 'shoot'
  | 'wake'
  | 'warn'
  | 'crash'
  | 'hurt'
  | 'hit'
  | 'eye'
  | 'won'
  | 'lost'
  | 'charged'
  | 'roar'
type Special = 'rockfall' | 'combo'
type Attack = 'sweep' | 'slam' | 'rush' | Special
type Phase = 'chase' | 'warn' | 'rush' | 'recover' | 'stunned' | 'roar' | 'pound' | 'pursue'
type Shot = { eyeAtRelease?: Point; start: Point; end: Point; progress: number; duration: number; power: number }
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const mix = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const unit = (x: number, y: number) => {
  const length = Math.hypot(x, y) || 1
  return { x: x / length, y: y / length }
}
const offset = (p: Point, v: Point, d: number) => ({ x: p.x + v.x * d, y: p.y + v.y * d })
const toward = (a: Point, b: Point) => unit(b.x - a.x, b.y - a.y)
export const sweepRadius = 134
export const sweepAngle = 1.05
export const slamRadius = 50
export const fallRadius = 36
export const comboReach = 76
export const comboRadius = 36
export const chargeTime = 1.2
export const maxHealth = 300
export const step = 1 / 120
export const heroPace = (charging: boolean) => 158 * (charging ? 0.82 : 1)
export const entranceTime = 2.9
export const awakeningTime = 1.85
export const entranceCut = entranceTime - 0.42
export const wakeCut = 0.44
export const resultsAt = (scene: Scene, reduced: boolean) => (scene === 'won' && !reduced ? 1.9 : 0.9)

// Change the picture during the black hold. The game clock also drives
// the fade, so a resize or a suspended tab never replays the transition.
export function curtain(scene: Scene, age: number, reduced: boolean) {
  if (reduced) return 0
  const dip = (offset: number) => Math.round(8 * (1 - smooth(0.055, 0.29, Math.abs(offset)))) / 8
  switch (scene) {
    case 'enter':
      return dip(age - entranceCut)
    case 'wake':
      return Math.max(dip(age - wakeCut), dip(age - awakeningTime))
    case 'sleep':
    case 'fight':
      return dip(age)
    case 'won':
    case 'lost':
      return dip(age - resultsAt(scene, reduced))
    default:
      return 0
  }
}
export const smooth = (start: number, end: number, value: number) => {
  const p = clamp((value - start) / (end - start), 0, 1)
  return p * p * (3 - 2 * p)
}
// Six footfalls with eased acceleration and deceleration and an even mid-stride pace.
export function approach(age: number) {
  const t = clamp(age / entranceCut, 0, 1)
  const ramp = 0.16
  const d = Math.min(t, 1 - t)
  const progress = (d < ramp ? (d * d) / (2 * ramp) : d - ramp / 2) / (1 - ramp)
  return t < 0.5 ? progress : 1 - progress
}

// Points on the original 168px animation cells. Use the same pivot for
// rendering and collisions, including frames where the giant bends down.
const pupils = [
  [99, 43],
  [109, 49],
  [108, 49],
  [93, 54],
  [97, 56],
  [76, 35],
  [102, 29],
  [92, 75]
] as const
export const giantSize = 148
export class CaveGame {
  scene: Scene = 'title'
  age = 0
  ambient = 0
  padX = 0
  padY = 0
  time = 0
  width = 360
  height = 600
  hero = { x: 120, y: 486 }
  boss = { x: 180, y: 172 }
  aim = { x: 208, y: 130 }
  moving = false
  private stride = 0
  left = false
  flip = false
  lives = 3
  hp = maxHealth
  immune = 0
  stunLock = 0
  charge = 0
  charging = false
  cooldown = 0
  shots = 0
  hits = 0
  eyes = 0
  phase: Phase = 'chase'
  attack: Attack = 'sweep'
  drops: Point[] = []
  private nextSpecial: Special = 'rockfall'
  private followUp = false
  private basicsLeft = 0
  timer = 0
  duration = 0
  from = { x: 0, y: 0 }
  target = { x: 0, y: 0 }
  shake = 0
  arena = arena(this.width, this.height)
  rocks: Block[] = []
  sheep: Sheep[] = []
  shot?: Shot
  effects: (Point & { life: number; text: string; impact: boolean })[] = []
  readonly hard: boolean
  private cue: (c: Cue) => void
  private random: () => number
  constructor(hard = false, cue: (c: Cue) => void = () => {}, random = Math.random) {
    this.hard = hard
    this.cue = cue
    this.random = random
  }

  get atGate() {
    return this.scene === 'title' || this.scene === 'enter'
  }
  get active() {
    return this.scene === 'fight' || this.scene === 'sleep'
  }
  get stage() {
    return this.hp <= maxHealth / 3 ? 3 : this.hp <= (2 * maxHealth) / 3 ? 2 : 1
  }
  get rage() {
    return this.stage === 3
  }
  get progress() {
    return 1 - this.timer / (this.duration || 1)
  }
  get strideFrame() {
    return Math.floor(this.stride)
  }
  get roarLift() {
    return this.phase === 'roar' ? smooth(0.04, 0.34, this.progress) * (1 - smooth(0.75, 1, this.progress)) : 0
  }
  get frame() {
    if (this.scene === 'won') return 7
    if (this.phase === 'roar' || this.phase === 'stunned') return 6
    if (this.phase === 'pound' || (this.phase === 'warn' && this.attack === 'combo'))
      return this.progress < 0.15 ? 0 : this.progress < 0.9 ? 3 : 5
    if (this.attack === 'rockfall') {
      if (this.phase === 'warn') return this.progress < 0.38 ? 4 : 0
      if (this.phase === 'recover') return 0
    }
    if (this.phase === 'warn') return this.attack === 'rush' ? 1 : 3
    if (this.phase === 'recover') {
      if (this.progress > 0.62) return 0
      if (this.attack === 'combo') return this.target.y < this.boss.y + 25 ? 5 : 4
      return this.attack === 'sweep' ? 5 : 4
    }
    return [1, 0, 2, 0][Math.floor(this.time * (this.phase === 'rush' ? 14 : this.phase === 'pursue' ? 11 : 7)) % 4]!
  }
  get eye() {
    const [x, y] = pupils[this.frame]!
    return {
      x: this.boss.x + ((x - 84) * (this.flip ? -1 : 1) * giantSize) / 168,
      y: this.boss.y + ((y - 84 - Math.round(this.roarLift * 6)) * giantSize) / 168
    }
  }
  get viewWidth() {
    return this.width + 2 * this.padX
  }
  get viewHeight() {
    return this.height + 2 * this.padY
  }
  viewPoint(x: number, y: number) {
    return { x: clamp(x, 0, 1) * this.viewWidth - this.padX, y: clamp(y, 0, 1) * this.viewHeight - this.padY }
  }
  get sleeper() {
    const w = this.viewWidth,
      h = this.viewHeight
    const size = Math.min(w * 1.16, h * 0.71)
    const x = (w - size) * (w > size ? 0.63 : 1) - this.padX
    const y = Math.max(0, (h * 0.57 - size * 0.91) * 0.76) - this.padY
    return { size, x, y }
  }
  resize(w: number, h: number) {
    if (w <= 0 || h <= 0) return
    const before = this.scene === 'sleep' && this.shot ? this.sleeper : null
    const ratio = clamp(w / h, 0.48, 1.9)
    const width = Math.max(360, 422 * Math.sqrt(ratio), 360 * ratio),
      height = width / ratio
    const sx = width / this.width,
      sy = height / this.height
    for (const p of [
      this.hero,
      this.aim,
      this.boss,
      this.from,
      this.target,
      ...this.drops,
      ...this.rocks,
      ...this.sheep,
      ...this.sheep.map((s) => s.target),
      ...this.effects,
      ...(this.shot ? [this.shot.start, this.shot.end] : []),
      ...(this.shot?.eyeAtRelease ? [this.shot.eyeAtRelease] : [])
    ]) {
      p.x *= sx
      p.y *= sy
    }
    // Preserve the combat simulation at extreme aspect ratios. Paint the
    // margins as part of the cave and use the same inset for mouse coordinates.
    const scale = Math.min(w / width, h / height)
    this.padX = Math.max(0, (w / scale - width) / 2)
    this.padY = Math.max(0, (h / scale - height) / 2)
    this.width = width
    this.height = height
    this.arena = arena(width, height)
    if (this.scene === 'sleep' || this.scene === 'enter' || this.scene === 'title' || this.scene === 'wake') {
      this.hero = this.viewPoint(0.33, 0.81)
      if (before && this.shot) {
        // A shot in flight stays on the same part of the sleeping figure
        // even when the new composition moves it to one side.
        const after = this.sleeper
        const end = this.shot.end
        end.x = after.x + ((end.x / sx - before.x) * after.size) / before.size
        end.y = after.y + ((end.y / sy - before.y) * after.size) / before.size
        this.shot.start = { ...this.hero }
      }
      return
    }
    this.limitBoss(this.boss)
    if (this.attack === 'rush') {
      this.limitBoss(this.target)
      if (this.phase === 'rush' || this.phase === 'warn') this.limitBoss(this.from)
    } else if (this.attack === 'combo' && (this.phase === 'warn' || this.phase === 'recover')) {
      this.lockSmash(this.target)
    }
    this.constrainHero()
  }
  private setScene(scene: Scene) {
    this.scene = scene
    this.age = 0
    this.cancel()
  }
  enter(skip: boolean) {
    if (this.scene === 'title' || this.scene === 'enter') this.setScene(skip ? 'sleep' : 'enter')
  }
  cancel() {
    this.charging = false
    this.charge = 0
    this.moving = false
  }
  pull() {
    // Remember a held press during recovery so the next charge starts without another click.
    if (!this.active || this.charging) return
    this.charging = true
  }
  release() {
    if (!this.charging || !this.active) return
    if (this.cooldown > 0 || this.shot) {
      this.charging = false
      return
    }
    this.shot = {
      start: { ...this.hero },
      end: { ...this.aim },
      eyeAtRelease: distance(this.aim, this.eye) <= 12 ? { ...this.boss } : undefined,
      progress: 0,
      duration: 0.075 + distance(this.hero, this.aim) / 2400,
      power: this.charge
    }
    this.shots++
    // Quick taps are useful when moving, but sustained accurate charges should win on damage.
    this.cooldown = 0.86 - this.charge * 0.62
    this.charging = false
    this.charge = 0
    this.cue('shoot')
  }
  private effect(p: Point, text = '', impact = false) {
    this.effects.push({ ...p, text, impact, life: 0.55 })
  }
  private land({ end: p, power, eyeAtRelease }: Shot) {
    const damage = 5 + Math.round(power * 5)
    if (this.scene === 'sleep') {
      const s = this.sleeper,
        x = (p.x - s.x) / s.size,
        y = (p.y - s.y) / s.size
      if (Math.hypot((x - 0.66) / 0.35, (y - 0.46) / 0.35) > 1) {
        this.effect(p, '·')
        return
      }
      this.hits++
      this.hp -= damage
      this.setScene('wake')
      this.cue('wake')
      return
    }
    // A change of animation cell alone should never turn a direct eye hit into a miss.
    const eye = distance(p, this.eye) <= 12 || (!!eyeAtRelease && distance(eyeAtRelease, this.boss) <= 18)
    const body = Math.hypot((p.x - this.boss.x) / 48, (p.y - this.boss.y) / 61) <= 1 || distance(p, this.eye) < 23
    if (!eye && !body) {
      this.effect(p, '·')
      return
    }
    this.hits++
    const previousStage = this.stage
    this.hp = Math.max(0, this.hp - damage * (eye ? 3 : 1))
    this.effect(eye ? this.eye : p, '−' + damage * (eye ? 3 : 1), eye)
    if (eye) this.eyes++
    if (this.hp === 0) {
      this.finish(true)
      return
    }
    if (this.stage !== previousStage) {
      // Replace the pending strike. Let the player move and keep dealing
      // damage during the roar, without cancelling the new move on its first frame.
      this.nextSpecial = this.rage ? 'combo' : 'rockfall'
      this.basicsLeft = 0
      this.drops = []
      this.stunLock = 3.2
      this.setPhase('roar', 1.2)
      this.cue('roar')
      return
    }
    this.cue(eye ? 'eye' : 'hit')
    // Once dislodged, the stones keep falling even on an eye hit.
    if (eye && this.stunLock <= 0 && !(this.attack === 'rockfall' && this.phase === 'warn')) {
      this.stunLock = 3.8
      this.setPhase('stunned', 0.46)
    }
  }
  private finish(win: boolean) {
    this.setScene(win ? 'won' : 'lost')
    this.shot = undefined
    this.shake = 0
    this.immune = 0
    this.cue(win ? 'won' : 'lost')
  }
  private hurt() {
    if (this.immune > 0) return
    this.lives--
    this.immune = 1.6
    this.shake = 0.2
    this.cue('hurt')
    if (!this.lives) this.finish(false)
  }
  private limitBoss(p: Point) {
    p.x = clamp(p.x, 70, this.width - 70)
    p.y = clamp(p.y, 74, this.height - 70)
  }
  private constrainHero(previous?: Point) {
    constrain(this.hero, this.width, this.height, this.arena.blocks, this.rocks, this.boss, previous)
  }
  private setPhase(phase: Phase, duration: number) {
    this.phase = phase
    this.timer = this.duration = duration
  }
  private startFight() {
    this.setScene('fight')
    this.cooldown = 0
    this.hero = { x: this.width * 0.36, y: this.height * 0.8 }
    this.boss = { x: this.width * 0.5, y: this.height * 0.28 }
    this.sheep = flock(this.width, this.height)
    this.rocks = [0.23, 0.77].map((x, i) => ({
      x: (x + (this.random() - 0.5) * 0.09) * this.width,
      y: (0.4 + i * 0.21 + this.random() * 0.08) * this.height,
      radius: 14 + this.random() * 5
    }))
    this.setPhase('chase', 1.3)
  }
  private lockSmash(p: Point) {
    this.from = { ...this.boss }
    // Resizing can compress the locked point into the giant. Preserve the
    // direction without using the player's new position to aim a second time.
    const dir = p.x === this.from.x && p.y === this.from.y ? { x: 0, y: 1 } : toward(this.from, p)
    const edge = 1 / contactDistance(dir, { x: 0, y: 0 })
    this.target = offset(this.from, dir, clamp(distance(this.from, p), edge + 5, comboReach))
  }
  private dislodge() {
    // The impact fixes the landing sites. Two smaller outcrops fall on
    // the inside of the room so even corner positions have an escape.
    const { x, y } = this.hero
    const jitter = () => 36 * (this.random() - 0.5)
    this.target = { x, y }
    this.drops = [
      { x, y },
      { x: x + (x < this.width / 2 ? 112 : -112), y: y + jitter() },
      { x: x + jitter(), y: y + (y < this.height / 2 ? 112 : -112) }
    ]
    this.effect({ x: this.boss.x + (this.flip ? -7 : 7), y: this.boss.y + 61 }, '', true)
    this.shake = 0.16
    this.cue('crash')
    this.setPhase('warn', this.hard ? 1.12 : 1.32)
  }
  private warn(d: number, move: Point) {
    this.from = { ...this.boss }
    this.drops = []
    if (this.stage > 1 && this.basicsLeft === 0) {
      this.attack = this.nextSpecial
      this.followUp = false
      if (this.attack === 'rockfall') {
        this.setPhase('pound', 0.76)
        this.cue('warn')
      } else this.setPhase('pursue', 2.35)
      this.nextSpecial = this.rage && this.attack === 'rockfall' ? 'combo' : 'rockfall'
      this.basicsLeft = this.rage || this.random() < 0.55 ? 1 : 2
      return
    }
    if (this.basicsLeft) this.basicsLeft--
    const a = this.random()
    const rush = d > 172 || (d > 121 && a < 0.32 && this.attack !== 'rush')
    this.attack = rush ? 'rush' : a < (this.attack === 'slam' ? 0.34 : 0.65) ? 'slam' : 'sweep'
    // Lead slightly, then lock the warning in place. Never retarget mid-swing.
    const predicted = offset(this.hero, move, this.random() * 18)
    const dir = toward(this.from, predicted)
    this.target = rush ? offset(this.from, dir, Math.min(d + 65, 370)) : predicted
    if (rush) this.limitBoss(this.target)
    this.setPhase(
      'warn',
      ({ slam: 1.08, sweep: 1.22, rush: 1.08 }[this.attack] + this.random() * 0.12) *
        (this.rage ? 0.92 : 1) *
        (this.hard ? 0.84 : 1)
    )
    this.cue('warn')
  }
  get angle() {
    return Math.atan2(this.target.y - this.from.y, this.target.x - this.from.x)
  }
  inSweep(p: Point) {
    const da = Math.atan2(p.y - this.from.y, p.x - this.from.x) - this.angle
    return distance(this.from, p) <= sweepRadius && Math.cos(da) >= Math.cos(sweepAngle)
  }
  inStrike(p: Point, boss = this.boss) {
    switch (this.attack) {
      case 'rockfall':
        return this.drops.some((center) => distance(center, p) <= fallRadius)
      case 'combo':
        return distance(this.target, p) <= comboRadius
      case 'sweep':
        return this.inSweep(p)
      case 'slam':
        return distance(p, this.target) <= slamRadius
      case 'rush':
        return contactDistance(p, boss) <= 1
    }
  }
  private act(dt: number, move: Point) {
    const b = this.boss,
      p = this.hero,
      d = distance(b, p)
    this.timer = Math.max(0, this.timer - dt)
    switch (this.phase) {
      case 'roar':
        if (!this.timer) this.warn(d, move)
        break
      case 'pound':
        if (!this.timer) this.dislodge()
        break
      case 'pursue': {
        if (Math.abs(p.x - b.x) > 12) this.flip = p.x < b.x
        // Take real steps between blows. Outrunning the pursuit cancels
        // the swing instead of letting it hit from the other end of the room.
        if (d <= comboReach + 10) {
          this.flip = p.x < b.x
          this.lockSmash(p)
          this.setPhase('warn', (this.followUp ? 0.86 : 0.98) * (this.hard ? 0.88 : 1))
          this.cue('warn')
        } else if (!this.timer) {
          this.followUp = false
          this.setPhase('chase', 0.45)
        } else {
          const pace = (this.hard ? 223 : 193) * (0.6 + 0.4 * smooth(0, 0.2, this.duration - this.timer))
          Object.assign(b, offset(b, toward(b, p), Math.min(d - comboReach, dt * pace)))
          this.limitBoss(b)
        }
        break
      }
      case 'chase': {
        if (Math.abs(p.x - b.x) > 12) this.flip = p.x < b.x
        if (d > 74) Object.assign(b, offset(b, toward(b, p), dt * (this.hard ? 82 : 63) * (this.rage ? 1.3 : 1)))
        this.limitBoss(b)
        if (!this.timer || d < 105) this.warn(d, move)
        break
      }
      case 'warn':
        if (this.timer) break
        if (this.attack === 'rush') {
          this.setPhase('rush', distance(this.target, b) / 510)
          break
        }
        this.cue('crash')
        this.shake = 0.13
        if (this.attack === 'rockfall') {
          for (const center of this.drops) this.effect(center, '', true)
        } else this.effect(this.target, '', true)
        if (this.inStrike(p)) this.hurt()
        this.setPhase('recover', this.attack === 'combo' && !this.followUp ? 0.46 : 1.02)
        break
      case 'rush': {
        const next = mix(this.from, this.target, this.progress)
        // Stop at contact, before the boss can cross the player or pin them
        // through a wall. Check the hit before applying any separation.
        const hit = this.inStrike(p, next)
        if (hit) this.hurt()
        else Object.assign(b, next)
        if (hit || !this.timer) {
          this.shake = 0.12
          this.cue('crash')
          this.setPhase('recover', 1.04)
        }
        break
      }
      case 'stunned':
      case 'recover':
        if (!this.timer && this.phase === 'recover' && this.attack === 'combo' && !this.followUp) {
          this.followUp = true
          this.setPhase('pursue', 1.24)
          break
        }
        if (!this.timer)
          this.setPhase('chase', (0.65 + this.random() * 0.95) * (this.rage ? 0.62 : 1) * (this.hard ? 0.84 : 1))
    }
    this.rocks = this.rocks.filter((r) => {
      if (distance(r, b) > r.radius + 30) return true
      this.effect(r, '', true)
      return false
    })
  }
  tick(dt: number, dx = 0, dy = 0) {
    const previousAge = this.age
    this.age += dt
    this.ambient += dt
    this.shake = Math.max(0, this.shake - dt)
    if (this.scene === 'enter') {
      if (Math.floor(approach(this.age) * 6 + 0.15) > Math.floor(approach(previousAge) * 6 + 0.15)) this.cue('step')
      // Accept the first press as soon as the sleeping scene and its hint appear.
      if (this.age >= entranceCut) this.setScene('sleep')
      return
    }
    if (this.scene === 'wake') {
      if (this.age >= awakeningTime) this.startFight()
      return
    }
    if (!this.active) return
    this.immune = Math.max(0, this.immune - dt)
    this.stunLock = Math.max(0, this.stunLock - dt)
    this.cooldown = Math.max(0, this.cooldown - dt)
    for (const f of this.effects) f.life -= dt
    if (this.effects.length) this.effects = this.effects.filter((f) => f.life > 0)
    const move = unit(dx, dy)
    if (this.scene === 'fight') {
      this.time += dt
      const { x, y } = this.hero
      moveFlock(this, dt, this.random)
      const pace = heroPace(this.charging) * (inFlock(this, move) ? 0.6 : 1)
      Object.assign(this.hero, offset(this.hero, move, dt * pace))
      this.constrainHero({ x, y })
      // Measure displacement after collisions. Holding a direction into a wall
      // must not trigger footsteps, and drawing slows the gait along with movement.
      const mx = this.hero.x - x,
        my = this.hero.y - y
      const travel = Math.hypot(mx, my)
      this.moving = travel > 0.0001
      if (this.moving) {
        const back =
          (this.charging || this.shot) && mx * (this.aim.x - this.hero.x) + my * (this.aim.y - this.hero.y) < 0
        // Eight cels per cycle, each spanning seven logical pixels.
        this.stride = (this.stride + 8 + (back ? -travel : travel) / 7) % 8
      }
      this.act(dt, move)
    }
    this.left = this.charging || this.shot ? this.aim.x < this.hero.x : dx ? dx < 0 : this.left
    if (this.charging && !this.shot && !this.cooldown && this.charge < 1) {
      this.charge = Math.min(1, this.charge + dt / chargeTime)
      if (this.charge === 1) this.cue('charged')
    }
    if (this.shot) {
      const { start, end, progress, duration } = this.shot
      this.shot.progress = Math.min(1, progress + dt / duration)
      if (this.scene === 'fight') {
        const contact = intercept(this, mix(start, end, progress), mix(start, end, this.shot.progress))
        if (contact) {
          this.effect(contact, '!')
          this.shot = undefined
          return
        }
      }
      if (this.shot.progress >= 1) {
        const shot = this.shot
        this.shot = undefined
        this.land(shot)
      }
    }
  }
}
