import { byId, distance, inRoom, meetingDoor, type Place } from './layout'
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
type Move = (person: Worker, to: Place) => boolean
// Fill the far seats first. A standing spot by the display narrows the
// northern aisle, so it is filled last and vacated first.
const entrance = meetingDoor
const order = ['m0', 'm2', 'm4', 'm6', 'm5', 'm1', 'm3', 'm7', 'screen', 'south-west', 'south-east', 'board']
const seats = order.map((id) => byId.get(id)!)
export class Meeting {
  private next = 0
  private gathered = 0
  private leave = 0
  private utterance = 0
  private heard = new Set<number>()
  private turn?: Worker
  private group: Worker[]
  private outside: Worker[]
  phase: MeetingPhase
  constructor(
    private people: Worker[],
    public directive: Directive,
    now: number,
  ) {
    this.group = people.filter((w) => directive.attending.includes(w.index))
    this.outside = people.filter((w) => !this.group.includes(w))
    this.phase = directive.stage === 'discussion' ? 'gathering' : 'returning'
    this.next = now + 0.22
  }
  private gather(move: Move) {
    // A newly joined colleague on a refreshed floor was not a recipient.
    // Clear their seat without attributing any speech to them.
    for (const w of this.outside) if (!w.journey && w.place !== w.desk && move(w, w.desk)) return true
    const available = this.group.filter((w) => !w.journey && !inRoom(w.place))
    if (!available.length) return false
    const reserved = new Set(this.people.map((w) => w.destination))
    const options = seats.filter((p) => !reserved.has(p) && (p.id !== 'board' || available.length === 1))
    if (this.group.length > 8 && options.includes(seats[8]))
      options.unshift(...options.splice(options.indexOf(seats[8]), 1))
    if (!options.length) return false
    available.sort((a, b) => distance(a.place, entrance) - distance(b.place, entrance))
    for (const worker of available) {
      if (move(worker, options[0])) return true
    }
    // A first-choice seat can be temporarily blocked by a passing colleague.
    for (const p of options.slice(1, 3)) if (p.id !== 'board' && move(available[0], p)) return true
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
    for (const i of this.directive.voices) {
      const worker = this.people[i]
      if (!worker || !this.group.includes(worker) || worker.journey || !inRoom(worker.place) || this.heard.has(i))
        continue
      this.heard.add(i)
      this.turn = worker
      this.utterance = now + 2.08 + 0.83 * worker.energy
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
      present: this.group.filter((w) => !w.journey && inRoom(w.place)).map((w) => w.index),
      seated: this.group.filter((w) => !w.journey && w.place === w.desk).map((w) => w.index),
      speaker: this.turn?.index,
    }
  }
  update(now: number, move: Move) {
    if (this.phase === 'complete') return
    const stage = this.directive.stage
    if (this.phase === 'gathering' || this.phase === 'meeting') {
      this.respond(now)
      if (this.phase === 'gathering' && this.group.every((w) => !w.journey && inRoom(w.place))) {
        this.phase = 'meeting'
        this.gathered = now
      }
      if (
        stage === 'stopped' ||
        (stage !== 'discussion' &&
          this.phase === 'meeting' &&
          now - this.gathered >= 5.4 &&
          (!this.turn || now - this.gathered > 10.2))
      ) {
        this.phase = 'returning'
        this.turn = undefined
        this.next = now + 0.27
      }
    }
    if (this.phase === 'returning' && this.people.every((w) => !w.journey && w.place === w.desk)) {
      this.phase = 'working'
      this.leave = now + 6
    }
    if (this.phase === 'working' && (stage === 'done' || stage === 'stopped') && now >= this.leave) {
      this.phase = 'complete'
      for (const w of this.people) w.countdown = Math.max(w.countdown, 78 + w.energy * 135)
    }
    if (now < this.next || (this.phase !== 'gathering' && this.phase !== 'returning')) return
    const moved = this.phase === 'gathering' ? this.gather(move) : this.disperse(move)
    this.next = now + (moved ? 0.52 : 0.34)
  }
}
