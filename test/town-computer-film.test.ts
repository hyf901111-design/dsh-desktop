import { afterEach, expect, it, vi } from 'vitest'
import { checkFlight, framing, releaseDeskPhoto, showDeskPhoto, trimFlights } from '../src/preload/app-factory/town-computer-film'
import { recordFlight, type ComputerFlight } from '../packages/digital-efund/src/computer-flight'

const jpeg = (size: number) => new Blob([new Uint8Array(size)], { type: 'image/jpeg' })
const photo = jpeg(256 * 1024)
const shot = (): ComputerFlight => ({
  photo, aspect: 1.45, ratio: 16 / 9, frames: Array.from({ length: 24 }, () => jpeg(64 * 1024)),
})

it('transfers the full-size desk once and releases both the surface and any late decode', async () => {
  const transferFromImageBitmap = vi.fn()
  const first = { width: 2048, height: 1336, close: vi.fn() }
  const late = { ...first, close: vi.fn() }
  const createImageBitmap = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(late)
  const surface = {
    ownerDocument: { defaultView: { createImageBitmap } },
    getContext: () => ({ transferFromImageBitmap }),
  } as unknown as HTMLCanvasElement
  expect(await showDeskPhoto(surface, photo, () => true)).toBe(true)
  expect([surface.width, surface.height]).toEqual([2048, 1336])
  expect(transferFromImageBitmap).toHaveBeenCalledWith(first)
  expect(first.close).toHaveBeenCalledOnce()
  let playing = true
  const inFlight = showDeskPhoto(surface, photo, () => playing)
  playing = false
  releaseDeskPhoto(surface)
  expect(await inFlight).toBe(false)
  expect(late.close).toHaveBeenCalledOnce()
  expect(transferFromImageBitmap).toHaveBeenCalledTimes(2)
  expect(transferFromImageBitmap).toHaveBeenLastCalledWith(null)
  expect([surface.width, surface.height]).toEqual([1, 1])
})

function canvasCapture(reduced = false) {
  const writes: { width: number; height: number; quality: number; finish: BlobCallback }[] = []
  const scratch = {
    width: 0, height: 0,
    getContext: () => ({ drawImage() {} }),
    toBlob(finish: BlobCallback, _type: string, quality: number) {
      writes.push({ width: this.width, height: this.height, quality, finish })
    },
  }
  vi.stubGlobal('document', { createElement: () => scratch })
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }))
  vi.stubGlobal('requestAnimationFrame', vi.fn())
  return { writes, scratch, clock: vi.spyOn(performance, 'now') }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('encodes only idle snapshots, closing queued bitmaps as soon as the live screen arrives', async () => {
  const { writes, clock } = canvasCapture()
  const first = { close: vi.fn() }, next = { close: vi.fn() }
  const snapshot = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(next)
  const jobs: (() => void)[] = []
  const cancel = vi.fn()
  vi.stubGlobal('createImageBitmap', snapshot)
  vi.stubGlobal('requestIdleCallback', (job: () => void) => jobs.push(job))
  vi.stubGlobal('cancelIdleCallback', cancel)
  const flight = recordFlight(16 / 9, .5)
  const canvas = { width: 1920, height: 1080 } as HTMLCanvasElement
  for (const time of [0, 20, 40]) {
    clock.mockReturnValue(time)
    flight.capture(canvas)
    await Promise.resolve()
    await Promise.resolve()
  }
  expect(snapshot).toHaveBeenCalledTimes(2)
  expect(snapshot).toHaveBeenCalledWith(canvas, { resizeWidth: 512, resizeHeight: 288 })
  expect(writes).toHaveLength(0)
  jobs[0]!()
  expect(first.close).toHaveBeenCalledOnce()
  const preview = jpeg(1024)
  writes[0]!.finish(preview)
  const result = flight.finish()
  expect(cancel).toHaveBeenCalledExactlyOnceWith(2)
  expect(requestAnimationFrame).toHaveBeenCalledOnce()
  expect(next.close).toHaveBeenCalledOnce()
  expect(writes.map(w => w.width)).toEqual([512, 1024])
  writes[1]!.finish(photo)
  expect(await result).toMatchObject({ photo, frames: [preview] })
})

it('releases an asynchronous GPU snapshot resolved after cancellation', async () => {
  const { writes } = canvasCapture()
  const bitmap = { close: vi.fn() }
  const idle = vi.fn()
  vi.stubGlobal('createImageBitmap', () => Promise.resolve(bitmap))
  vi.stubGlobal('requestIdleCallback', idle)
  const flight = recordFlight(16 / 9)
  flight.capture({ width: 960, height: 540 } as HTMLCanvasElement)
  await Promise.resolve()
  flight.release()
  await Promise.resolve()
  expect(bitmap.close).toHaveBeenCalledOnce()
  expect(idle).not.toHaveBeenCalled()
  expect(writes).toHaveLength(0)
})

it('bounds pending encodes without sacrificing the final desk photo in a nested screen', async () => {
  const { scratch, writes, clock } = canvasCapture()
  const flight = recordFlight(16 / 9, .5)
  const canvas = { width: 1920, height: 1080 } as HTMLCanvasElement
  for (let time = 0; time < 450; time += 16) {
    clock.mockReturnValue(time)
    flight.capture(canvas)
    await Promise.resolve()
  }
  expect(writes.map(w => w.width)).toEqual([512, 512])
  const result = flight.finish()
  expect(writes[2]!.width).toBe(1024)
  expect([scratch.width, scratch.height]).toEqual([1, 1])
  const first = jpeg(2048), last = jpeg(1024)
  writes[2]!.finish(photo)
  writes[1]!.finish(last)
  writes[0]!.finish(first)
  expect(await result).toMatchObject({ frames: [first, last], photo, aspect: 16 / 9 })
})

it('captures the landing once at full detail and hands it off without waiting for a stalled preview', async () => {
  const { writes, clock } = canvasCapture()
  const flight = recordFlight(16 / 9)
  const canvas = { width: 2560, height: 1440 } as HTMLCanvasElement
  clock.mockReturnValue(0)
  flight.capture(canvas)
  await Promise.resolve()
  clock.mockReturnValue(20)
  flight.capture(canvas)
  await Promise.resolve()
  const first = jpeg(2048)
  writes[0]!.finish(first)
  clock.mockReturnValue(40)
  flight.capture(canvas)
  const done = flight.finish()
  await Promise.resolve()
  expect(writes.map(w => [w.width, w.height, w.quality])).toEqual([
    [1024, 576, .81], [1024, 576, .81], [2048, 1152, .93],
  ])
  writes[2]!.finish(photo)
  const delivered = await done
  expect(delivered).toMatchObject({ photo, frames: [first], aspect: 16 / 9 })
  writes[1]!.finish(jpeg(512))
  expect(delivered?.frames).toEqual([first])
})

it('drops a queued preview when the scene is dismissed before presentation', async () => {
  const { scratch, writes } = canvasCapture()
  const flight = recordFlight(16 / 9)
  flight.capture({ width: 1280, height: 720 } as HTMLCanvasElement)
  flight.release()
  await Promise.resolve()
  expect(writes).toHaveLength(0)
  expect([scratch.width, scratch.height]).toEqual([1, 1])
})

it('keeps the original dimensions of a small screen with reduced motion', async () => {
  const { writes } = canvasCapture(true)
  const flight = recordFlight(16 / 9)
  flight.capture({ width: 960, height: 540 } as HTMLCanvasElement)
  await Promise.resolve()
  const done = flight.finish()
  expect(writes).toHaveLength(1)
  expect(writes[0]).toMatchObject({ width: 960, height: 540, quality: .93 })
  writes[0]!.finish(photo)
  expect(await done).toMatchObject({ photo, frames: [] })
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
