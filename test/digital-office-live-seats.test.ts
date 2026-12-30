import { expect, it, vi } from 'vitest'
import { LiveSeats } from '../packages/digital-efund/src/live-seats'

const seat = 'cinema-2-4'
const a = { id: 'a', seat, moving: true }
const b = { id: 'b', seat: 'cinema-1-1', moving: false }

it('preserves an in-flight choice across unrelated updates and sends one arrival, without an account ID', () => {
  const send = vi.fn(), message = vi.fn()
  const seats = new LiveSeats(send, message)
  seats.join({ epoch: 1, seating: [] })
  seats.choose(a.id, seat)
  expect(seats.current).toEqual([a])
  seats.update({ epoch: 1, seating: [b] })
  expect(seats.current).toEqual([b, a])
  seats.update({ epoch: 1, seating: [b,a] })
  seats.join({ epoch: 2, seating: [a], host: b })
  seats.update({ epoch: 1, seating: [] }, 'occupied')
  expect(seats.current).toEqual([a])
  seats.arrived(seat)
  seats.arrived(seat)
  expect(send.mock.calls).toEqual([[{ op: 'seat', seat, epoch: 1 }], [{ op: 'seated', seat, epoch: 2 }]])
  expect(message).not.toHaveBeenCalled()
})

it('accepts the winner of a race and never reclaims their seat or the lectern', () => {
  const send = vi.fn(), message = vi.fn()
  const seats = new LiveSeats(send, message)
  seats.join({ epoch: 1, seating: [b] })
  seats.choose(b.id, seat)
  seats.update({ epoch: 1, seating: [b, a] }, 'occupied')
  expect(seats.current).toEqual([b, a])
  expect(message).toHaveBeenCalledWith(expect.stringContaining('选走'))
  seats.arrived(seat)
  seats.join({ epoch: 2, seating: [a], host: b })
  seats.choose(b.id, seat)
  expect(send).toHaveBeenCalledTimes(1)
})

it('only restores an available seat after a transient disconnect in the same auditorium', () => {
  const send = vi.fn()
  const seats = new LiveSeats(send, vi.fn())
  seats.join({ epoch: 1, seating: [a,b] })
  seats.reset(a.id)
  seats.reset(a.id)
  seats.join({ epoch: 2, seating: [b] })
  expect(send).toHaveBeenCalledWith({ op: 'seat', epoch: 2, seat })
  seats.reset(a.id)
  seats.join({ epoch: 3, seating: [{ ...a, id: 'c' }] })
  expect(seats.current).toEqual([{ ...a, id: 'c' }])
  seats.join({ epoch: 3, seating: [a,b] })
  seats.reset()
  seats.join({ epoch: 4, seating: [] })
  expect(seats.current).toEqual([])
  expect(send).toHaveBeenCalledTimes(1)
})

it('keeps compatibility with earlier servers and honors a choice made during the first connection', () => {
  const send = vi.fn()
  const seats = new LiveSeats(send, vi.fn())
  seats.join({ epoch: 1 })
  seats.choose(a.id, seat)
  expect(seats.current).toBeUndefined()
  expect(send).not.toHaveBeenCalled()
  seats.reset()
  seats.choose(a.id, seat)
  seats.join({ epoch: 2, seating: [] })
  expect(seats.current).toEqual([a])
  expect(send).toHaveBeenCalledWith({ op: 'seat', epoch: 2, seat })
})
