import { seedOf, type Identity } from './identity'
import { meetingCue, type Task } from './collaboration'
import { OfficeLife } from './life'
import { officePlan } from './layout'
import { theaterPlan } from './theater-plan'
import { libraryPlan } from './library-plan'
import { restaurantPlan } from './restaurant-plan'
import type { Venue } from './venue-switch'

const rooms = {office:officePlan, theater:theaterPlan, library:libraryPlan, mcdonalds:restaurantPlan}

// Chat keeps the complete roster. Bound only the rendered figures, independently
// for actual seats and standing positions. Always keep the local owner in view.
export function visiblePeople(people: Identity[], venue: Venue) {
  const plan = rooms[venue]
  const seats: Identity[] = [], visitors: Identity[] = []
  for (const p of people) {
    const group = p.visiting ? visitors : seats
    const limit = p.visiting ? plan.visitorPlaces.length : plan.homeDesks.length
    if (group.length < limit) group.push(p)
    else if (p.mine && limit) group[limit - 1] = p
  }
  if (people.length === seats.length + visitors.length) return people
  const visible = new Set([...seats, ...visitors])
  return people.filter(p => visible.has(p))
}

// Retain movement on visited floors while switching views. Only the visible
// floor needs meshes. Simulate one hidden floor at a time in short steps,
// apart from ambient breaks, which can wait until the floor is visible.
type Floor = { people: Identity[]; life: OfficeLife; at: number }
export class Floors {
  private floors = new Map<string, Floor>()
  private behind: Floor[] = []
  private index = 0
  private now = 0
  visible = new OfficeLife([])
  constructor(private plan = officePlan) {}
  assign(people: Identity[], selected: string, busy: Set<string>, job?: Task) {
    const key = JSON.stringify(people.map((p) => [p.id, p.deskId, p.visiting]))
    let floor = this.floors.get(key)
    if (!floor) {
      // A previous venue can still be attached while a new one loads.
      let visitor = 0
      const assignments = people.map(p => {
        if (p.visiting) return this.plan.visitorPlaces[visitor++]
        return p.deskId && this.plan.byId.get(p.deskId)?.kind === 'work' ? p.deskId : undefined
      })
      const life = new OfficeLife(people.map(p => seedOf(p.id)), this.plan, assignments)
      floor = { people, life, at: this.now }
    }
    this.floors.delete(key)
    // Meetings are the only reason to animate unmounted floors.
    if (!job) this.floors.clear()
    this.floors.set(key, floor)
    if (this.floors.size > 8) this.floors.delete(this.floors.keys().next().value!)
    this.visible = floor.life
    this.behind = []
    for (const entry of this.floors.values()) {
      const { life, people: members } = entry
      life.direct(meetingCue(job, members))
      life.workers.forEach((w, i) => {
        const member = members[i]!
        w.focus = member.id === selected
        w.busy = busy.has(member.id)
      })
      if (entry !== floor && life.meeting && life.meeting.phase !== 'complete') {
        entry.at = this.now
        this.behind.push(entry)
      }
    }
  }
  advance(dt: number) {
    this.now += dt
    this.visible.advance(dt)
    if (!this.behind.length || !dt) return
    const floor = this.behind[this.index++ % this.behind.length]!
    if (floor.life.meeting?.phase === 'complete') {
      this.behind = this.behind.filter((f) => f !== floor)
      return
    }
    while (this.now - floor.at > 1e-6) {
      const step = Math.min(0.12, this.now - floor.at)
      floor.life.advance(step)
      floor.at += step
    }
  }
}
