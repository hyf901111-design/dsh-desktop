import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createComputer } from '../packages/digital-efund/src/computer'

const { enter, finish } = vi.hoisted(() => ({
  enter: vi.fn(),
  finish: vi.fn(),
}))

vi.mock('../packages/digital-efund/src/desktop', () => ({ desktop: { computer: () => enter } }))
vi.mock('../packages/digital-efund/src/computer-flight', () => ({
  recordFlight: () => ({ finish, release() {} }),
}))

const photo = new Blob(['desk'], { type: 'image/jpeg' })
const park = { image: new Blob(['outside'], { type: 'image/png' }), night: false }
const shot = () => ({ photo, frames: [], aspect: 1.5, ratio: 16 / 9 })
const stop = { id: 'mine', index: 0, desk: 'd7' }

beforeEach(() => {
  vi.useFakeTimers()
  enter.mockReset()
  finish.mockReset()
  vi.stubGlobal('window', { addEventListener() {}, setTimeout, clearTimeout })
  vi.stubGlobal('document', {
    head: { append() {} }, body: { append() {} }, documentElement: { dataset: {}, lang: 'zh' },
    querySelectorAll: () => [],
    createElement: () => ({ setAttribute() {}, showModal() {}, close() {}, remove() {} }),
  })
  vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function visit(snapshot) {
  const owner = new AbortController()
  const computer = createComputer(owner.signal)
  expect(computer.open({}, stop, 16 / 9, () => {})).toBe(true)
  computer.rememberPark(snapshot)
  computer.arrived()
  return { owner, computer }
}

it('retains the office background if the GPU finishes reading it during the final desk encode', async () => {
  let complete
  finish.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
  const { owner } = visit(Promise.resolve(park))
  await vi.advanceTimersByTimeAsync(12)
  expect(enter).not.toHaveBeenCalled()
  complete(shot())
  await vi.advanceTimersByTimeAsync(0)
  expect(enter).toHaveBeenCalledExactlyOnceWith({ ...shot(), park })
  owner.abort()
})

it('does not start a second wait for scenery when the final desk encode spans a frame', async () => {
  finish.mockReturnValueOnce(new Promise(resolve => setTimeout(() => resolve(shot()), 20)))
  const { owner } = visit(new Promise(() => {}))
  await vi.advanceTimersByTimeAsync(20)
  expect(enter).toHaveBeenCalledExactlyOnceWith(shot())
  owner.abort()
})

it('continues entering a computer if the optional background fails or never resolves', async () => {
  finish.mockImplementation(async () => shot())
  const failed = visit(Promise.reject(new Error('lost context')))
  await vi.advanceTimersByTimeAsync(0)
  expect(enter).toHaveBeenCalledExactlyOnceWith(shot())
  failed.owner.abort()
  enter.mockClear()
  const stuck = visit(new Promise(() => {}))
  await vi.advanceTimersByTimeAsync(32)
  expect(enter).toHaveBeenCalledExactlyOnceWith(shot())
  stuck.owner.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('does not deliver a late office photo after the scene closes', async () => {
  finish.mockImplementation(async () => shot())
  const { owner } = visit(Promise.resolve(park))
  owner.abort()
  await vi.advanceTimersByTimeAsync(150)
  expect(enter).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('includes a late PNG once even if the camera reports arrival twice', async () => {
  finish.mockImplementation(async () => shot())
  const { owner, computer } = visit(new Promise(resolve => setTimeout(() => resolve(park), 12)))
  computer.arrived()
  await vi.advanceTimersByTimeAsync(12)
  expect(enter).toHaveBeenCalledExactlyOnceWith({ ...shot(), park })
  owner.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('does not attach a very late photo to a delivered desk or the next visit', async () => {
  finish.mockImplementation(async () => shot())
  const { owner, computer } = visit(new Promise(resolve => setTimeout(() => resolve(park), 60)))
  await vi.advanceTimersByTimeAsync(32)
  expect(enter).toHaveBeenCalledExactlyOnceWith(shot())
  computer.dismiss()
  expect(computer.open({}, { ...stop, desk: 'd2' }, 16 / 9, () => {})).toBe(true)
  await vi.advanceTimersByTimeAsync(40)
  computer.arrived()
  await vi.advanceTimersByTimeAsync(0)
  expect(enter.mock.calls).toEqual([[shot()], [shot()]])
  owner.abort()
  expect(vi.getTimerCount()).toBe(0)
})

it('discards the optional photo when the scene closes while the PNG is pending', async () => {
  finish.mockImplementation(async () => shot())
  const { owner } = visit(new Promise(resolve => setTimeout(() => resolve(park), 12)))
  await vi.advanceTimersByTimeAsync(1)
  owner.abort()
  await vi.advanceTimersByTimeAsync(100)
  expect(enter).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})
