import { afterEach, expect, it, vi } from 'vitest'
import { checkFlight, coverScene, framing, releaseDeskPhoto, showDeskPhoto, trimFlights } from '../src/preload/app-factory/town-computer-film'
import { glassFill, recordFlight, type ComputerFlight } from '../packages/digital-efund/src/computer-flight'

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

it('records the casing relative to the glass even when the viewport is wider than the monitor', async () => {
  const { writes } = canvasCapture(true)
  const flight = recordFlight(4 / 3)
  flight.capture({ width: 960, height: 540 } as HTMLCanvasElement)
  const w = glassFill * .75, h = glassFill
  const done = flight.finish({ left: .5 - .53 * w, top: .5 - .55 * h, width: 1.06 * w, height: 1.14 * h })
  writes[0]!.finish(photo)
  const bezel = (await done)?.bezel
  expect(bezel?.width).toBeCloseTo(1.06, 6)
  expect(bezel?.height).toBeCloseTo(1.14, 6)
  expect(bezel?.dx).toBeCloseTo(0, 6)
  expect(bezel?.dy).toBeCloseTo(.02, 6)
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

it('rejects untrusted offsets while retaining a usable picture', () => {
  const win = { innerWidth: 1200, innerHeight: 800, Blob } as Window & typeof globalThis
  const flight = shot()
  expect(checkFlight(win, flight)).toBe(flight)
  expect(checkFlight(win, { ...flight, photo: new Blob() })).toBeUndefined()
  for (const dx of [NaN, Infinity, 1, -.1]) {
    expect(checkFlight(win, { ...flight, bezel: { width: 1.08, height: 1.13, dx, dy: 0 } })?.bezel).toBeUndefined()
  }
})

it('centers the whole casing, allowing a thicker chin, across stage sizes and nested computers', () => {
  for (const [w, h] of [[720, 580], [1001, 720], [1380, 900], [2220, 1000], [1440, 1520]] as const) {
    const stage = { width: w - 90, height: h - 64 }
    for (const bezel of [
      { width: 1.182/1.121, height: .699/.631, dx: 0, dy: .008/.631 },
      { width: 1.04, height: 1.13, dx: .002, dy: .038 },
      { width: 1.08, height: 1.16, dx: 0, dy: .004 },
    ]) {
      const view = { ...shot(), bezel }
      const win = { innerWidth: w, innerHeight: h }
      let parent: ReturnType<typeof framing> | undefined
      for (let i = 0; i < 7; i++) {
        const glass = framing(win, view, parent, stage)
        const bounds: {width:number; height:number} = parent ?? stage
        expect(glass.scale).toBeLessThan(.81)
        expect(glass.width / w).toBeCloseTo(glass.height / h, 8)
        expect(glass.cx + glass.width * bezel.dx).toBeCloseTo(parent?.cx ?? w/2, 8)
        expect(glass.cy + glass.height * bezel.dy).toBeCloseTo(parent?.cy ?? h/2, 8)
        expect(glass.width * bezel.width).toBeLessThan(bounds.width * .98)
        expect(glass.height * bezel.height).toBeLessThan(bounds.height * .98)
        expect(glass.photoWidth).toBeGreaterThan(bounds.width)
        expect(glass.photoHeight).toBeGreaterThan(bounds.height)
        if (!parent) {
          expect(glass.height * bezel.height).toBeLessThanOrEqual(stage.height - 30)
          expect(glass.width * bezel.width).toBeLessThanOrEqual(stage.width - 30)
        }
        parent = glass
      }
    }
  }
})

it('covers the entire parent during a delayed return without distorting the camera', () => {
  const outer = { left: 80, top: 54, width: 1290, height: 836 }
  expect(coverScene(outer, outer)).toEqual(outer)
  for (const box of [
    { left: 360, top: 100, width: 680, height: 500 },
    { left: -32, top: 34, width: 1440, height: 600 },
    { left: 200, top: 10, width: 540, height: 920 },
  ]) {
    const cover = coverScene(outer, box)
    expect(cover.width / cover.height).toBeCloseTo(box.width / box.height)
    expect(cover.left).toBeLessThanOrEqual(outer.left)
    expect(cover.top).toBeLessThanOrEqual(outer.top)
    expect(cover.left + cover.width).toBeGreaterThanOrEqual(outer.left + outer.width)
    expect(cover.top + cover.height).toBeGreaterThanOrEqual(outer.top + outer.height)
  }
})
