import { expect, it } from 'vitest'
import { distance, voyage } from '../src/preload/sirens/course.js'
import { voiceAt } from '../src/preload/sirens/siren-voice.js'

it('lets both banks sing through the crossing, including the wake of the first reef', () => {
  const boat = voyage(29)
  const [first, next] = boat.events.filter(e => e.kind === 'song')
  const at = (ahead, e = first) => voiceAt({ d: distance(first.at) - ahead, x: 0 }, e)
  expect(at(48).gain).toBe(0)
  expect(at(25).gain).toBeLessThan(at(12).gain)
  expect(at(12).gain).toBeLessThan(at(0).gain)
  expect(at(-10).gain).toBeLessThan(at(0).gain)
  expect(at(-22).gain).toBeGreaterThan(0)
  expect(at(-41).gain).toBe(0)
  expect(at(-15).cutoff).toBeLessThan(at(15).cutoff)
  expect(at(-22, next).gain).toBeGreaterThan(0)
  expect(at(-22).pan * at(-22, next).pan).toBeLessThan(0)
})

it('pans with the relative bearing and gets louder when steered closer', () => {
  for (const side of [-1, 1]) {
    const singer = { at: 15, x: side * 6 }
    const from = x => voiceAt({ d: distance(singer.at), x }, singer)
    expect(from(0).pan * side).toBeGreaterThan(.75)
    expect(from(3 * side).gain).toBeGreaterThan(from(-3 * side).gain)
    expect(from(singer.x).pan).toBe(0)
    expect(from(7 * side).pan * side).toBeLessThan(0)
  }
})
