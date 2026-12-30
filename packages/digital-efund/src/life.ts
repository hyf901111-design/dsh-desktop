import { distance, inRoom, officePlan, windowSeats, type Place, type Point } from './layout'
import { landing, presenter, theaterPlan, type AudienceSeat } from './theater-plan'
import { findPath, type Track } from './routes'
import { Meeting, type Directive } from './meeting'
import { Steps, shortAngle } from './stride'

export function ramp(a: number, b: number, n: number) {
  const f = Math.max(0, Math.min(1, (n - a) / (b - a)))
  return f * f * (3 - 2 * f)
}
const turn = (start: number, finish: number, t: number) =>
  start + Math.atan2(Math.sin(finish - start), Math.cos(finish - start)) * t
const stand = (p: Place, heading: number) =>
  (p.seat ? 1.76 : 0.38) + (0.51 * Math.abs(shortAngle(p.yaw + p.turn - heading))) / Math.PI

export type Pose = Point & {
  yaw: number
  seat: number
  progress: number
  chair: number
  step: number
  walk: number
  place: Place
  effort: number
  approach?: number
  stride?: Steps
  pivot?: { angle: number; t: number }
}
function settle(p: Place, t: number, angle: number): Pose {
  const pivot = { angle: shortAngle(p.yaw + p.turn - angle), t: Math.min(1, t / (p.seat ? 0.293 : 1)) }
  const face = angle + pivot.angle * ramp(0, 1, pivot.t)
  const swivel = 1 - ramp(0.65, 1, t)
  // Move the feet into place first. The seat takes the weight slightly
  // before the torso settles, and the chair swivels only once seated.
  const sitting = p.seat ? ramp(0.382, 0.735, t) : 0
  const amount = ramp(0.236, 0.734, t)
  return {
    place: p,
    x: p.door.x + (p.x - p.door.x) * amount,
    z: p.door.z + (p.z - p.door.z) * amount,
    yaw: turn(face, p.yaw, 1 - swivel),
    seat: sitting,
    chair: p.yaw + p.turn * ramp(0, 0.24, t) * swivel,
    progress: 0,
    walk: 0,
    approach: t,
    pivot,
    step: p.seat ? Math.sin(Math.PI * ramp(0.203, 0.825, t)) : 0,
    effort: ramp(p.seat ? 0.715 : 0.44, 1, t),
  }
}

class Journey {
  time = 0
  duration: number
  departure: number
  stride: number
  first: number
  steps: Steps
  accel: number
  last: number
  arrival: number
  // Keep the first steps and the turn at the microphone or seat at real speed.
  // Once the lens has moved ahead of the walker it can cover the long aisle
  // faster. Both ends of the time warp have zero excess speed and acceleration.
  private ride?: { elapsed: number; start: number; span: number; extra: number }
  rideWithCamera(seconds: number) {
    if (this.ride || (this.from !== presenter && this.to !== presenter)) return
    const remaining = this.duration - this.time
    if (seconds >= remaining) return
    this.ride = { elapsed: 0, start: this.time, span: seconds, extra: remaining - seconds }
  }
  advance(dt: number) {
    if (!this.ride) this.time += dt
    else {
      const r = this.ride
      r.elapsed += dt
      const t = Math.min(1, r.elapsed / r.span)
      this.time = r.start + r.elapsed + r.extra * t ** 3 * (10 - 15 * t + 6 * t * t)
    }
  }
  constructor(
    readonly from: Place,
    readonly to: Place,
    readonly route: Track,
    readonly speed: number,
    person: Worker,
  ) {
    this.steps = new Steps(route, person.energy, person.index % 2 ? -1 : 1)
    this.first = this.steps.facing(0)
    this.last = this.steps.facing(route.length)
    this.departure = stand(from, this.first) * (1.16 - 0.264 * person.energy)
    this.arrival = stand(to, this.last) * (1.18 - 0.232 * person.energy)
    this.accel = Math.min(0.64 - 0.104 * person.energy, (route.length / speed) * 0.78)
    this.stride = route.length / speed + this.accel
    this.duration = this.departure + this.stride + this.arrival
  }
  sample(delay = 0): Pose {
    const age = this.time + delay
    if (age < this.departure) return settle(this.from, 1 - age / this.departure, this.first)
    const t = age - this.departure
    if (t >= this.stride) return settle(this.to, Math.min(1, (t - this.stride) / this.arrival), this.last)
    const a = this.accel,
      until = this.stride - t
    // Integrate a smooth step in velocity; no instantaneous start or halt.
    const ease = (n: number) => a * (n / a) ** 3 * (1 - (0.5 * n) / a)
    const s = t < a ? ease(t) : until < a ? this.stride - a - ease(until) : t - a / 2
    const progress = s * this.speed
    return {
      ...this.route.at(progress),
      yaw: this.steps.facing(progress),
      stride: this.steps,
      seat: 0,
      progress,
      walk: ramp(0, a, Math.min(t, until)),
      step: 0,
      place: this.from,
      chair: this.from.yaw,
      effort: 0,
    }
  }
}

export class Worker {
  place: Place
  readonly desk: Place
  pose: Pose
  journey?: Journey
  countdown: number
  energy: number
  speed: number
  phase: number
  lastFrame = 0
  greetAt = -Infinity
  greetYaw?: number
  emphasis = 0
  tabletBlend = 0
  talking = false
  speechStart = 0
  listenerStart = 0
  attention = -1
  listeningAngle = 0
  gazeOffset = 0
  readonly gesture: number
  readonly handedness: number
  conversing = false
  busy = false
  focus = false
  constructor(
    readonly index: number,
    seed: number,
    plan = officePlan,
    assigned?: string | Place,
  ) {
    const desk = typeof assigned === 'string' ? plan.byId.get(assigned) : assigned
    const home = desk?.kind === 'work' || desk?.kind === 'visit' ? desk : plan.homeDesks[index]
    if (!home) throw Error('当前场景的座位不足')
    this.desk = home
    this.place = assigned ? home : plan.byId.get(plan.initial[index] ?? '') ?? home
    this.pose = settle(this.place, 1, this.place.yaw)
    this.energy = (seed % 227) / 227
    this.gesture = (seed >>> 6) % 4
    this.handedness = (seed >>> 8) % 4 === 1 ? 1 : -1
    this.phase = 0.67 * index + this.energy * 6
    this.speed = 0.981 + 0.187 * this.energy
    this.countdown =
      this.place.activity === 'order'
        ? 13 + this.energy * 12
        : this.place.activity === 'pickup'
          ? 26 + this.energy * 21
          : this.place.kind === 'work'
            ? 92 + ((index * 41) % 145) + this.energy * 56
            : this.place.kind === 'welcome'
              ? 270 + this.energy * 120
              : 26 + ((index * 21) % 51) + this.energy * 36
  }
  get destination() {
    return this.journey?.to ?? this.place
  }
}

// The whole trip, including standing up and taking a seat, is reserved before
// departure. Crossing agents wait at their activity or pick a different seat.
export class OfficeLife {
  readonly workers: Worker[]
  time = 0
  private seed = 5123
  private nextBreak = 0
  meeting?: Meeting
  direct(directive?: Directive) {
    if (!directive?.attending.length) {
      this.meeting = undefined
    } else if (
      this.meeting?.directive.id === directive.id &&
      this.meeting.directive.revision === directive.revision
    ) {
      this.meeting.directive = directive
    } else if (directive.stage === 'work' || directive.stage === 'discussion') {
      this.meeting = new Meeting(this.workers, directive, this.time)
    }
  }
  viewer?: Worker
  private viewerId?: string
  // The local owner enters on the landing. Only that worker can request a
  // seat. A refresh of the same roster must not reset a trip in progress.
  enterTheater(index: number, id?: string) {
    if (this.plan !== theaterPlan || this.viewer || index < 0) return
    const owner = this.workers[index]
    if (!owner) return
    this.viewer = owner
    this.viewerId = id
    owner.place = landing
    owner.pose = settle(landing, 1, landing.yaw)
  }
  // A roster refresh rebuilds the cast, sometimes in a different order.
  // Keep only the same user's view, and never evict a newly assigned viewer.
  continueView(previous: OfficeLife) {
    const before = previous.viewer, owner = this.viewer
    if (!before || !owner || !this.viewerId || previous.viewerId !== this.viewerId) return false
    if (this.workers.some(w => w !== owner && w.destination === before.destination)) return false
    owner.place = before.place
    owner.pose = before.pose
    owner.journey = before.journey
    // A cached floor can keep ticking during a meeting. Only one floor may
    // advance this journey or retain a local presenter after the handoff.
    previous.settleAt(before, landing)
    return true
  }
  takeStage() {
    const owner = this.viewer
    if (!owner || owner.journey || this.plan !== theaterPlan) return false
    return owner.place === presenter || this.tryTo(owner, presenter)
  }
  // Late arrivals see the current speaker without replaying a walk.
  observeStage(index: number, walk = false) {
    if (this.plan !== theaterPlan) return
    const actor = this.workers[index]
    for (const w of this.workers) {
      if (w !== actor && w !== this.viewer && w.destination === presenter) {
        const free = (place: Place) => !this.workers.some(other => other !== w && other.destination === place)
        const seat = free(w.desk) ? w.desk : this.plan.places.find(free)
        if (seat) this.settleAt(w, seat)
      }
    }
    if (actor && actor !== this.viewer && actor.destination !== presenter) {
      if (walk && !actor.journey && this.tryTo(actor, presenter)) return
      this.settleAt(actor, presenter)
    }
  }
  leaveStage(seat?: Place) {
    const owner = this.viewer
    if (this.plan !== theaterPlan || !owner || owner.destination !== presenter) return
    const free = seat && !this.workers.some(w => w !== owner && w.destination === seat)
    this.settleAt(owner, free ? seat : landing)
  }
  // Resolve the whole auditorium before moving anyone. The directory can
  // reshuffle when a colleague arrives. A live choice wins over a newly
  // assigned default, and both viewers resolve displaced defaults by ID.
  observeSeats(ids: string[], seating: AudienceSeat[], host: string | undefined, walk: boolean) {
    if (this.plan !== theaterPlan || ids.length !== this.workers.length) return
    const choices = new Map(seating.map(p => [p.id, p]))
    // The lectern has its own handoff and camera choreography.
    const audience = this.workers.filter(w => ids[w.index] !== host)
      .sort((a, b) => ids[a.index]! < ids[b.index]! ? -1 : 1)
    const targets = new Map<Worker, Place>(), taken = new Set<Place>()
    const reserve = (w: Worker, place?: Place) => {
      if (!place || targets.has(w) || taken.has(place)) return
      taken.add(place)
      targets.set(w, place)
    }
    for (const w of audience) {
      const choice = choices.get(ids[w.index]!)
      if (choice) reserve(w, this.plan.byId.get(choice.seat))
    }
    for (const w of audience) if (w.desk.kind !== 'visit') reserve(w, w.desk)
    const vacant = (p: Place) => !taken.has(p)
    for (const w of audience) {
      if (targets.has(w)) continue
      const spot = w.desk.kind === 'visit' ? this.plan.visitorPlaces.find(vacant) : undefined
      reserve(w, spot ?? this.plan.homeDesks.find(vacant) ?? this.plan.places.find(vacant)
        ?? this.plan.visitorPlaces.find(vacant))
    }
    for (const [w, place] of targets) {
      const moving = choices.get(ids[w.index]!)?.moving
      if (w.destination === place && (!w.journey || moving)) continue
      if (walk && moving && w !== this.viewer && !w.journey && this.tryTo(w, place)) continue
      this.settleAt(w, place)
    }
  }
  private settleAt(actor: Worker, place: Place) {
    actor.journey = undefined
    actor.place = place
    actor.pose = settle(place, 1, place.yaw)
  }
  takeSeat(seat: Place) {
    const owner = this.viewer
    if (!owner || owner.journey || this.plan.byId.get(seat.id) !== seat || !seat.seat) return false
    return owner.place === seat || this.tryTo(owner, seat)
  }
  // Only the office and restaurant share discussion seats. Each theater
  // spectator joins from their chosen seat, never a conference coordinate.
  continueMeeting(previous: OfficeLife) {
    const prior = previous.meeting
    if (!prior || previous === this || previous.workers.length !== this.workers.length) return
    if (prior.phase === 'complete' && !this.meeting) return
    const active = this.meeting?.directive
    if (active && (active.id !== prior.directive.id || active.revision !== prior.directive.revision)) return
    const next = prior.inVenue(this.workers, this.time - previous.time)
    this.meeting = next
    if (this.plan === theaterPlan) return
    if (previous.plan === theaterPlan) {
      // Rejoin the old table, including anyone who was still on their way.
      if (
        next.phase === 'meeting' &&
        this.workers.some((w) => next.directive.attending.includes(w.index) && (w.journey || !inRoom(w.place)))
      ) next.phase = 'gathering'
      if (
        (next.phase === 'working' || next.phase === 'complete') &&
        this.workers.some((w) => w.journey || w.place !== w.desk)
      ) next.phase = 'returning'
      return
    }
    this.workers.forEach((worker, i) => {
      const before = previous.workers[i]!
      const seated = !before.journey && inRoom(before.place) && prior.directive.attending.includes(i)
      worker.journey = undefined
      worker.place = seated ? before.place : worker.desk
      worker.pose = settle(worker.place, 1, worker.place.yaw)
      worker.countdown = before.countdown
      worker.talking = before.talking
      worker.speechStart = before.speechStart
      worker.emphasis = before.emphasis
      worker.attention = before.attention
      worker.listenerStart = before.listenerStart
      worker.listeningAngle = before.listeningAngle
      worker.lastFrame = before.lastFrame
      worker.conversing = false
    })
  }
  private chance() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  constructor(seeds: number[], private plan = officePlan, assignments?: (string | Place | undefined)[]) {
    this.workers = seeds.map((seed, i) => new Worker(i, seed, plan, assignments?.[i]))
  }
  private tryTo(actor: Worker, p: Place, called = false) {
    const others = this.workers.filter((w) => w !== actor)
    if (others.some((w) => w.place === p || w.destination === p)) return false
    const idle = others
      .map((w) => w.destination)
      .filter((place) => distance(actor.place.door, place) > 0.7 && distance(p.door, place) > 0.7)
    const route = findPath(actor.place, p, idle, this.plan)
    if (!route) return false
    const speed = this.plan === theaterPlan ? 1.355 : actor.speed * (called ? 1.114 : 1)
    const trip = new Journey(actor.place, p, route, speed, actor)
    let end = trip.duration - trip.time
    for (const other of others) if (other.journey) end = Math.max(end, other.journey.duration - other.journey.time)
    for (let t = 0; t < end + 0.105; t += 0.102) {
      const next = trip.sample(t)
      for (const w of others) {
        const q = w.journey ? w.journey.sample(t) : w.pose
        if ((q.x - next.x) ** 2 + (q.z - next.z) ** 2 < 0.665 ** 2) return false
      }
    }
    actor.journey = trip
    actor.pose = trip.sample()
    return true
  }
  private choose(w: Worker) {
    const moving = this.workers.filter((a) => a.journey).length
    if (!w.busy && (moving >= 1 || this.time < this.nextBreak)) return false
    const depart = (place: Place) => {
      if (!this.tryTo(w, place)) return false
      this.nextBreak = this.time + (w.journey?.duration ?? 8) + 9 + this.chance() * 19
      return true
    }
    // Short errands normally finish back at the owner's own computer.
    if (w.place !== w.desk) return depart(w.desk)
    if (w.busy) return false
    const used = new Set(this.workers.flatMap((a) => [a.place.id, a.destination.id]))
    const count = (name: Place['kind']) => this.workers.filter((a) => a.destination.kind === name).length
    if (this.workers.filter(a => a.destination !== a.desk).length >= Math.max(1, Math.ceil(this.workers.length / 4))) return false
    const meetings = count('meeting')
    const weights: Record<Place['kind'], number> = {
      work: 0,
      meeting: meetings === 1 ? 0.65 : meetings === 0 && this.workers.length > 3 ? 0.13 : 0,
      present: meetings >= 1 ? 0.28 : 0,
      coffee: count('coffee') ? 0.34 : 1.69,
      read: count('read') ? 0.35 : 1,
      call: 0.62,
      printer: 1.52,
      welcome: this.workers.length >= 4 ? 1.65 : 0,
      visit: count('welcome') ? 2.4 : 0.12,
    }
    const options = this.plan.places
      .filter(
        (p) =>
          p.id !== 'board' &&
          p.id !== 'south-east' &&
          !windowSeats.includes(p) &&
          !used.has(p.id) &&
          weights[p.kind] > 0,
      )
      .map((p) => ({ p, rank: this.chance() ** (1 / weights[p.kind]) }))
      .sort((a, b) => b.rank - a.rank)
    for (const { p } of options.slice(0, 5)) if (depart(p)) return true
    return false
  }
  advance(dt: number) {
    this.time += dt
    let waiting: Worker | undefined
    for (const worker of this.workers) {
      const trip = worker.journey
      if (trip) {
        trip.advance(dt)
        worker.pose = trip.sample()
        if (trip.time >= trip.duration) {
          worker.place = trip.to
          worker.journey = undefined
          const seconds = {
            work: 362,
            meeting: 104,
            present: 88,
            coffee: 47,
            read: 79,
            printer: 17,
            welcome: 290,
            visit: 31,
            call: 47,
          }
          const stay = worker.place.activity === 'pickup' ? 32 : seconds[worker.place.kind]
          worker.countdown = stay * (0.71 + this.chance() * 0.75)
        }
        continue
      }
      if (this.plan === theaterPlan || (this.meeting && this.meeting.phase !== 'complete')) continue
      if (worker.busy && worker.place === worker.desk) continue
      worker.countdown -= dt
      if (worker.busy) worker.countdown = Math.min(worker.countdown, 1.25)
      if (worker.countdown >= 0) continue
      // A reserved aisle must not send a waiting desk back to the end of
      // the queue on every retry. Return trips still have first priority.
      if (this.plan === officePlan && worker.place === worker.desk) {
        if (!waiting || worker.countdown < waiting.countdown) waiting = worker
      } else if (!this.choose(worker)) worker.countdown = 2.8 + this.chance() * 4.5
    }
    if (waiting && this.time >= this.nextBreak && !this.workers.some(w => w.journey) && !this.choose(waiting))
      waiting.countdown = 2.8 + this.chance() * 4.5
    const atCounter =
      this.workers.some((w) => !w.journey && w.place.kind === 'visit') &&
      this.workers.some((w) => !w.journey && w.place.kind === 'welcome')
    for (const w of this.workers) w.conversing = atCounter
    this.meeting?.update(this.time, (w, p) => this.tryTo(w, p, true))
  }
  speaker() {
    if (this.meeting && this.meeting.phase !== 'complete') return this.meeting.speaker
    const members = this.workers.filter(
      (w) => !w.journey && (w.place.kind === 'meeting' || w.place.kind === 'present'),
    )
    return members.length > 1 ? members[Math.floor(this.time / 4.65) % members.length] : undefined
  }
}
