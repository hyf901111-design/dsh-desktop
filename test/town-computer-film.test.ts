import { expect, it } from 'vitest'
import { checkFlight, framing, trimFlights } from '../src/preload/app-factory/town-computer-film'
import type { ComputerFlight } from '../packages/digital-efund/src/computer-flight'

const jpeg = (size: number) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' })
const photo = jpeg(256 * 1024)
const shot = (): ComputerFlight => ({
  photo, aspect: 1.45, ratio: 16 / 9, frames: Array.from({ length: 24 }, () => jpeg(64 * 1024)),
})

it('bounds the whole stack, favouring recent flights and keeping the endpoints of older ones', () => {
  const levels: { shot?: ComputerFlight }[] = Array.from({ length: 9 }, () => ({ shot: shot() }))
  const older = levels[2]!.shot!.frames
  trimFlights(levels)
  expect(levels.at(-1)!.shot!.frames).toHaveLength(24)
  expect(levels[0]!.shot!.photo).toBe(photo)
  const reduced = levels[2]!.shot!.frames
  expect(reduced.length).toBeLessThan(older.length)
  expect(reduced[0]).toBe(older[0])
  expect(reduced.at(-1)).toBe(older.at(-1))
  const used = levels.flatMap(({ shot }) => shot ? [shot.photo, ...shot.frames] : [])
  expect(used.reduce((n, blob) => n + blob.size, 0)).toBeLessThanOrEqual(12 * 1024 * 1024)
})

it('keeps the monitor in view when resizing and degrades safely for a bad photo', () => {
  const win = { innerWidth: 1200, innerHeight: 800, Blob } as Window & typeof globalThis
  const flight = shot()
  expect(checkFlight(win, flight)).toBe(flight)
  expect(checkFlight(win, { ...flight, photo: new Blob() })).toBeUndefined()
  for (const [w, h] of [[1000, 670], [1440, 900], [2220, 1000]] as const) {
    const rect = framing({ innerWidth: w, innerHeight: h } as Window, flight)
    expect(rect.photoWidth).toBeGreaterThanOrEqual(w)
    expect(rect.photoHeight).toBeGreaterThanOrEqual(h)
    expect(rect.width).toBeGreaterThanOrEqual(920)
    expect(rect.height).toBeGreaterThanOrEqual(580)
  }
})
