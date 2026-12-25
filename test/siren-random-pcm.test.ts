import { afterEach, expect, it, vi } from 'vitest'
import { FileClock, resample, unchangedFileViewport } from '../scripts/siren-random/lab/pcm-clock'

vi.mock('node:timers/promises', () => ({
  setTimeout: (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
}))

afterEach(() => { vi.useRealTimers() })

it('only ignores a reserved-area change in a hidden file run with identical content bounds', () => {
  const rect = { x: 0, y: 37, width: 1728, height: 1026 }
  const area = ['workArea']
  expect(unchangedFileViewport(true, area, rect, { ...rect })).toBe(true)
  expect(unchangedFileViewport(false, area, rect, rect)).toBe(false)
  for (const metrics of [[], ['scaleFactor'], ['bounds'], ['rotation'], ['workArea', 'bounds']])
    expect(unchangedFileViewport(true, metrics, rect, rect)).toBe(false)
  for (const [key, value] of Object.entries(rect))
    expect(unchangedFileViewport(true, area, rect, { ...rect, [key]: value + 1 })).toBe(false)
})

it('preserves PCM endpoints, duration, lead-in and post-roll and rejects malformed clips', () => {
  const raw=Buffer.alloc(32000)
  raw.writeInt16LE(-32768,0)
  raw.writeInt16LE(16384,31998)
  const f=resample(raw)
  const start=44100*48/100
  expect(f.length).toBe(44100*161/100*4)
  expect(f.subarray(0,start*4).every(b=>b===0)).toBe(true)
  expect(f.readFloatLE(start*4)).toBe(-1)
  expect(f.readFloatLE((start+1)*4)).toBeCloseTo(-1+16000/44100)
  expect(f.readFloatLE((start+44100-1)*4)).toBe(0.5)
  expect(f.subarray((start+44100)*4).every(b=>b===0)).toBe(true)
  for (const n of [0,1,3,640002]) expect(()=>resample(Buffer.alloc(n))).toThrow()
})

it('delivers mono audio in real-time blocks without admitting another clip or a listener identity',async()=>{
  vi.useFakeTimers()
  const frames: Buffer[]=[]
  const clock=new FileClock((b,ms)=>{setTimeout(()=>frames.push(b),ms)},()=>0)
  const raw=Buffer.alloc(32000,18)
  const result=clock.play(raw)
  await expect(clock.play(raw)).rejects.toThrow(/Overlapping/)
  await vi.advanceTimersByTimeAsync(1485)
  await expect(clock.play(raw)).rejects.toThrow(/Overlapping/)
  await vi.advanceTimersByTimeAsync(465)
  expect(frames.length).toBe(19)
  expect(frames.every(f=>f.length===4410*4)).toBe(true)
  const joined=Buffer.concat(frames)
  const ref=resample(raw)
  expect(joined.subarray(0,ref.length).equals(ref)).toBe(true)
  expect(await result).toMatchObject({duration:1000,device:'file',expected:1610,elapsed:1610,ok:true})
  expect(await result).not.toHaveProperty('listener')
  clock.stop()
  await vi.advanceTimersByTimeAsync(2500)
  expect(frames.slice(19).every(frame=>frame.every(s=>s===0))).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
  expect(()=>clock.verify()).toThrow(/stopped/)
})

it('invalidates a trial when the native stream is lost',async()=>{
  vi.useFakeTimers()
  const clock=new FileClock(()=>{throw Error('missing session')},()=>0)
  await vi.advanceTimersByTimeAsync(120)
  expect(()=>clock.verify()).toThrow(/missing session/)
  await expect(clock.play(Buffer.alloc(10))).rejects.toThrow(/missing session/)
  expect(vi.getTimerCount()).toBe(0)
})

it('rejects a delayed native callback even if the producer met every deadline',async()=>{
  vi.useFakeTimers()
  let lag=1
  const clock=new FileClock(()=>{},()=>lag)
  try {
    const result=expect(clock.play(Buffer.alloc(3200))).rejects.toThrow(/timing/)
    await vi.advanceTimersByTimeAsync(315)
    lag=43
    await vi.advanceTimersByTimeAsync(500)
    await result
  } finally {
    clock.stop()
  }
})
