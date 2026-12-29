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
    expect(rect.width / w).toBeCloseTo(rect.scale)
    expect(rect.height / h).toBeCloseTo(rect.scale)
    expect(rect.scale).toBeCloseTo(.828)
  }
})

it('scales the glass, surroundings and gaps by the same ratio at every depth', () => {
  const viewport = { innerWidth: 1380, innerHeight: 900 }
  const stack = Array.from({ length: 9 }, (_, depth) => framing(viewport, undefined, depth))
  expect(stack[0]).toMatchObject({ x: 0, y: 0, width: 1380, height: 900, scale: 1 })
  for (let i = 1; i < stack.length; i++) {
    const prev = stack[i - 1]!, next = stack[i]!
    expect(next.width / prev.width).toBeCloseTo(.828, 8)
    expect(next.height / prev.height).toBeCloseTo(.828, 8)
    expect(next.photoWidth / prev.photoWidth).toBeCloseTo(.828, 8)
    expect(next.photoHeight / prev.photoHeight).toBeCloseTo(.828, 8)
    expect(next.photoWidth).toBeGreaterThan(prev.width)
    expect(next.photoHeight).toBeGreaterThan(prev.height)
    expect(next.x * 2 + next.width).toBeCloseTo(viewport.innerWidth)
    expect(next.y * 2 + next.height).toBeCloseTo(viewport.innerHeight)
    expect((next.x - prev.x) / prev.width).toBeCloseTo(.086, 8)
    expect((next.y - prev.y) / prev.height).toBeCloseTo(.086, 8)
  }
})
