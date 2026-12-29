import { byId, distance, inRoom, meetingDoor, windowSeats, type Place } from './layout'
import type { Worker } from './life'

export type Directive = {
  id: string
  revision?: number
  attending: number[]
  voices: number[]
  stage: 'discussion' | 'work' | 'done' | 'stopped'
}
export type MeetingPhase = 'gathering' | 'meeting' | 'returning' | 'working' | 'complete'
export type FloorProgress = {
  id: string
  revision?: number
  phase: MeetingPhase
  present: number[]
  seated: number[]
  total: number
  speaker?: number
}
// The first two arrivals can start while the rest of the floor is en route.
export const waitingForCompany = (present: number, total: number) => present < Math.min(2, total)
const audience = (w: Worker) => w.place.activity === 'watch'
const present = (w: Worker) => !w.journey && (inRoom(w.place) || audience(w))
const settled = (w: Worker) => !w.journey && (w.place === w.desk || audience(w))
type Move = (person: Worker, to: Place) => boolean
// Fill far seats first. The two standing positions on the door side
// block the window aisle, then the exit. Vacate them in reverse order.
const entrance = meetingDoor
const chairs = ['m0', 'm2', 'm4', 'm6', 'm5', 'm1', 'm3', 'm7'].map((id) => byId.get(id)!)
const speaker = byId.get('screen')!
const standing = ['south-west', 'board', 'south-east'].map((id) => byId.get(id)!)
const seats = [...windowSeats, ...chairs, speaker, ...standing]
// When meeting with just a few people, avoid lining up along one side.
// Include people still walking to a chair so a second arrival can take
// the opposite side. Keep full-room aisle and bench priorities intact.
function facingSeats(group: Worker[], vacant: Place[]) {
  if (group.length > 4) return vacant
  const reserved = group.map((w) => w.destination).filter(inRoom)
  const balance = reserved.reduce((sum, seat) => sum + Math.round(Math.cos(seat.yaw)), 0)
  if (!balance) return vacant
  const opposite = vacant.filter(
    (seat) => seat.kind === 'meeting' && Math.cos(seat.yaw) * Math.sign(balance) < -0.9,
  )
  if (!opposite.length) return vacant
  const first = reserved[0]
  if (first && reserved.length === 1) opposite.sort((a, b) => Math.abs(a.x - first.x) - Math.abs(b.x - first.x))
  return [...opposite, ...vacant.filter((p) => !opposite.includes(p))]
}

export class Meeting {
  private next = 0
  private gathered = 0
  private leave = 0
  private utterance = 0
  private heard = new Set<number>()
  private turn?: Worker
  private group: Worker[]
  private inPerson: Worker[]
  // The room has 17 places. Additional participants join from their desks.
  private connected = (w: Worker) => this.inPerson.includes(w) ? present(w) : settled(w)
  private outside: Worker[]
  phase: MeetingPhase
  constructor(
    private people: Worker[],
    public directive: Directive,
    now: number,
  ) {
    this.group = people.filter((w) => directive.attending.includes(w.index))
    this.inPerson = this.group.slice(0, seats.length)
    this.outside = people.filter((w) => !this.inPerson.includes(w))
    this.phase = directive.stage === 'discussion' ? 'gathering' : 'returning'
    this.next = now + 0.22
  }
  // Rebind the turn and timers to the same roster on the new floor. Each
  // floor has its own simulation clock, and heard replies must not replay.
  inVenue(people: Worker[], clockOffset: number) {
    const next = new Meeting(people, this.directive, 0)
    next.phase = this.phase
    next.next = this.next + clockOffset
    next.gathered = this.gathered + clockOffset
    next.leave = this.leave + clockOffset
    next.utterance = this.utterance + clockOffset
    next.heard = new Set(this.heard)
    next.turn = this.turn && people[this.turn.index]
    return next
  }
  private gather(move: Move) {
    // A newly joined colleague on a refreshed floor was not a recipient.
    // Clear their seat without attributing any speech to them.
    for (const w of this.outside) if (!w.journey && w.place !== w.desk && move(w, w.desk)) return true
    const available = this.inPerson.filter((w) => !w.journey && !inRoom(w.place))
    if (!available.length) return false
    const reserved = new Set(this.people.map((w) => w.destination))
    // Fill window seats from the far end so nobody has to pass a seated
    // colleague's knees. The presenter and the table remain clear.
    const extra = Math.min(windowSeats.length, Math.max(0, this.inPerson.length - chairs.length - 1))
    const first = Math.floor((windowSeats.length - extra) / 2)
    const order = [
      ...(this.inPerson.length > chairs.length ? [speaker] : []),
      ...windowSeats.slice(first, first + extra),
      ...chairs,
      ...standing,
    ]
    // A colleague still finishing an errand is not available yet. Keep
    // the aisle to the bench clear for them as well, even on a new round.
    const vacant = facingSeats(
      this.inPerson,
      order.filter((p) => !reserved.has(p)),
    )
    const options = vacant.filter((p) =>
      p.id === 'south-east' ? vacant.length === 1 : p.id !== 'board' || vacant.length <= 2,
    )
    if (!options.length) return false
    available.sort((a, b) => distance(a.place, entrance) - distance(b.place, entrance))
    for (const worker of available) {
      if (move(worker, options[0]!)) return true
    }
    // A first-choice seat can be temporarily blocked by a passing colleague.
    for (const p of options.slice(1, 3)) if (move(available[0]!, p)) return true
    return false
  }
  private disperse(move: Move) {
    const pending = this.people.filter((w) => !w.journey && w.place !== w.desk)
    pending.sort((a, b) => seats.indexOf(b.place) - seats.indexOf(a.place))
    for (const worker of pending) if (move(worker, worker.desk)) return true
    return false
  }
  private respond(now: number) {
    if (this.turn && now < this.utterance && this.directive.voices.includes(this.turn.index)) return
    this.turn = undefined
    if (this.phase === 'gathering' && waitingForCompany(this.group.filter(this.connected).length, this.group.length))
      return
    for (const i of this.directive.voices) {
      const worker = this.people[i]
      if (!worker || !this.group.includes(worker) || !this.connected(worker) || this.heard.has(i)) continue
      this.heard.add(i)
      this.turn = worker
      // Replies often arrive as a batch. Give each real speaker time for a
      // complete gesture, using shorter turns only while catching up.
      const backlog = this.directive.voices.filter((index) => !this.heard.has(index)).length
      this.utterance = now + (backlog >= 4 ? 1.56 + 0.54 * worker.energy : 2.08 + 0.83 * worker.energy)
      break
    }
  }
  get speaker() {
    return this.turn
  }
  progress(): FloorProgress {
    return {
      id: this.directive.id,
      revision: this.directive.revision,
      phase: this.phase,
      total: this.group.length,
      present: this.group.filter(this.connected).map((w) => w.index),
      seated: this.group.filter(settled).map((w) => w.index),
      speaker: this.turn?.index,
    }
  }
  update(now: number, move: Move) {
    if (this.phase === 'complete') return
    const stage = this.directive.stage
    if (this.phase === 'gathering' || this.phase === 'meeting') {
      this.respond(now)
      if (this.phase === 'gathering' && this.group.every(this.connected)) {
        this.phase = 'meeting'
        this.gathered = now
      }
      if (
        stage === 'stopped' ||
        (stage !== 'discussion' && this.phase === 'meeting' && now - this.gathered >= 5.4 && !this.turn)
      ) {
        this.phase = 'returning'
        this.turn = undefined
        this.next = now + 0.27
      }
    }
    if (this.phase === 'returning' && this.people.every(settled)) {
      this.phase = 'working'
      this.leave = now + 6
    }
    if (this.phase === 'working' && (stage === 'done' || stage === 'stopped') && now >= this.leave) {
      this.phase = 'complete'
      for (const w of this.people) w.countdown = Math.max(w.countdown, 78 + w.energy * 135)
    }
    if (this.people.some(audience)) return
    if (now < this.next || (this.phase !== 'gathering' && this.phase !== 'returning')) return
    const moved = this.phase === 'gathering' ? this.gather(move) : this.disperse(move)
    this.next = now + (moved ? 0.52 : 0.34)
  }
}
