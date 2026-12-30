import type { AudienceSeat } from './theater-plan'

type Snapshot = {
  epoch: number
  seating?: AudienceSeat[]
  host?: { id: string } | null
}

// Keep one local walk responsive while the room confirms the choice. Never
// send a member ID, coordinates, or camera state over the wire.
export class LiveSeats {
  private room?: Snapshot
  private request?: AudienceSeat
  private arrival?: string
  private resume?: AudienceSeat
  current?: AudienceSeat[]
  constructor(private send: (packet: object) => void, private message: (text: string) => void) {}

  choose(id: string, seat: string) {
    if (!this.room) {
      this.resume = { id, seat, moving: true }
      return
    }
    if (!this.room.seating || this.room.host?.id === id) return
    this.request = { id, seat, moving: true }
    this.current = [...(this.current ?? []).filter(p => p.id !== id), this.request]
    this.arrival = seat
    this.send({ op: 'seat', epoch: this.room.epoch, seat })
  }

  arrived(seat: string) {
    if (this.arrival !== seat || !this.room) return
    this.arrival = undefined
    this.send({ op: 'seated', epoch: this.room.epoch, seat })
  }

  join(next: Snapshot) {
    if (this.room?.epoch !== next.epoch) {
      this.request = undefined
      if (!next.seating?.some(p => p.seat === this.arrival && p.moving)) this.arrival = undefined
    }
    this.room = next
    const resume = this.resume
    this.resume = undefined
    if (resume && next.seating && !next.seating.some(p => p.id === resume.id || p.seat === resume.seat))
      this.choose(resume.id, resume.seat)
    this.update(next)
  }

  update({ epoch, seating }: Snapshot, denied?: string) {
    if (!this.room || this.room.epoch !== epoch || !seating) return
    const request = this.request
    if (denied) {
      this.request = undefined
      this.arrival = undefined
      this.message(denied === 'occupied' ? '这个座位刚被选走了，请换一个。' : '换座未成功，请稍后重试。')
    } else if (request) {
      if (seating.some(p => p.id === request.id && p.seat === request.seat)) this.request = undefined
      else if (!seating.some(p => p.seat === request.seat))
        seating = [...seating.filter(p => p.id !== request.id), request]
    }
    this.current = seating
  }

  reset(reconnectId?: string) {
    // Only a transient failure of this same link may restore a seat. Leaving
    // for the map or switching organization always drops the old selection.
    this.resume = reconnectId
      ? this.request ?? this.current?.find(p => p.id === reconnectId) ?? this.resume
      : undefined
    this.room = undefined
    this.current = undefined
    this.request = undefined
    this.arrival = undefined
  }
}
