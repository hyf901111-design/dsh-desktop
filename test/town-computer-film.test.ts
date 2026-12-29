import { expect, it, vi } from 'vitest'
import { checkFlight, framing, trimFlights } from '../src/preload/app-factory/town-computer-film'
import { recordFlight, type ComputerFlight } from '../packages/digital-efund/src/computer-flight'

const jpeg = (size: number) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' })
const photo = jpeg(256 * 1024)
const shot = (): ComputerFlight => ({
  photo, aspect: 1.45, ratio: 16 / 9, frames: Array.from({ length: 24 }, () => jpeg(64 * 1024)),
})

it('bounds pending encodes without sacrificing the final desk photo in a nested screen', async () => {
  const writes: { width: number; finish: BlobCallback }[] = []
  const scratch = {
    width: 0, height: 0,
    getContext: () => ({ drawImage() {} }),
    toBlob(finish: BlobCallback) { writes.push({ width: this.width, finish }) },
  }
  let time = 0
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => time)
  vi.stubGlobal('document', { createElement: () => scratch })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  try {
    const flight = recordFlight(16 / 9, .5)
    const canvas = { width: 1920, height: 1080 } as HTMLCanvasElement
    for (; time < 450; time += 16) flight.capture(canvas)
    expect(writes.map(w => w.width)).toEqual([512, 512])
    const result = flight.finish()
    expect(writes[2]!.width).toBe(1024)
    expect([scratch.width, scratch.height]).toEqual([1, 1])
    const first = jpeg(2048), last = jpeg(1024)
    writes[2]!.finish(photo)
    writes[1]!.finish(last)
    writes[0]!.finish(first)
    expect(await result).toMatchObject({ frames: [first, last], photo, aspect: 16 / 9 })
  } finally {
    clock.mockRestore()
    vi.unstubAllGlobals()
  }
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

it('keeps office scenery within the same stack budget and drops invalid scenery independently', () => {
  const image = new Blob([new Uint8Array(1024 * 1024)], { type: 'image/png' })
  const levels = Array.from({ length: 12 }, () => ({
    shot: { ...shot(), frames: [], park: { image, night: false } } as ComputerFlight,
  }))
  trimFlights(levels)
  expect(levels[0]!.shot.park).toBeUndefined()
  expect(levels.at(-1)!.shot.park?.image).toBe(image)
  expect(levels.reduce((n, { shot }) => n + shot.photo.size + (shot.park?.image.size ?? 0), 0)).toBeLessThanOrEqual(12 * 1024 * 1024)
  const bad = { ...shot(), park: { image: photo, night: true } }
  const safe = checkFlight({ Blob } as Window & typeof globalThis, bad)
  expect(safe?.park).toBeUndefined()
  expect(safe?.photo).toBe(photo)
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
