import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { senseFeatures } from '../src/main/state/mandarin-fbank'
import { maxChoiceBytes, SirenReader } from '../src/main/state/siren-reader'

const means = new Float32Array(560)
const scale = new Float32Array(560).fill(1)
const live = new AbortController().signal

describe('Siren local features', () => {
  it('handles the first and last frames without adding silence or NaNs', () => {
    const clip = new Int16Array(400).fill(417)
    const { data, length } = senseFeatures(clip, means, scale)
    expect(length).toBe(1)
    expect(data.length).toBe(560)
    expect(data.every((x) => x === Math.fround(Math.log(2 ** -23)))).toBe(true)
    expect(() => senseFeatures(clip.subarray(1), means, scale)).toThrow()
    expect(() => senseFeatures(new Int16Array(132000), means, scale)).toThrow()
  })
  it('preserves the dominant mel band and applies normalization for each position', () => {
    const clip = Int16Array.from({ length: 16000 }, (_, i) => Math.round(12000 * Math.sin((2 * Math.PI * i) / 16)))
    const { data, length } = senseFeatures(clip, means, scale)
    expect(length).toBe(17)
    const peak = data.indexOf(Math.max(...data.subarray(0, 80)))
    expect(peak).toBeCloseTo(27, 0)
    const offsets = Float32Array.from(means, (_, i) => i / 560)
    const more = senseFeatures(clip, offsets, new Float32Array(560).fill(2))
    expect(more.data.every((val, i) => val === Math.fround((data[i]! + offsets[i % 560]!) * 2))).toBe(true)
  })
})

describe('Siren isolated reader', () => {
  const folders: string[] = []
  const readers: SirenReader[] = []
  function create(source: string, files = true) {
    const dir = mkdtempSync(join(tmpdir(), 'siren-reader-'))
    folders.push(dir)
    const entry = join(dir, 'reader.cjs')
    writeFileSync(entry, source)
    if (files) for (const file of ['model.int8.onnx', 'tokens.txt']) writeFileSync(join(dir, file), 'placeholder')
    const reader = new SirenReader(entry, process.execPath, dir)
    readers.push(reader)
    reader.prepare()
    return reader
  }
  afterEach(() => {
    for (const item of readers.splice(0)) item.dispose()
    for (const dir of folders.splice(0)) rmSync(dir, { recursive: true, force: true })
  })
  it('never requires a decoder at startup and declines incomplete, oversized or stale audio', async () => {
    const absent = create('process.exit(1)', false)
    expect(await absent.decode(Buffer.alloc(8000), live)).toBeUndefined()
    const reader = create(`
      process.on('message', ({id,samples})=>{
        const pcm=Buffer.from(samples,'base64')
        process.send({id:id-1,words:'stale'})
        process.send({id,words:[pcm.length,pcm[0],pcm.at(-1)].join(',')})
      })
      process.send('ready')
    `)
    reader.prepare()
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    for (const n of [0, 6300, 8301, maxChoiceBytes + 2])
      expect(await reader.decode(Buffer.alloc(n), live)).toBeUndefined()
    expect(await reader.decode(Buffer.alloc(8000), AbortSignal.abort())).toBeUndefined()
    const block = Buffer.alloc(10000, 32)
    const audio = block.subarray(23, 8023)
    audio[0] = 7
    audio[7999] = 80
    expect(await reader.decode(audio, live)).toBe('8000,7,80')
    reader.dispose()
    expect(reader.ready).toBe(false)
  })
  it('retires a hung child after abort without letting more audio queue up', async () => {
    const reader = create("process.on('message',()=>{});process.send('ready')")
    await vi.waitFor(() => expect(reader.ready).toBe(true))
    const cancel = new AbortController()
    const pending = reader.decode(Buffer.alloc(8000), cancel.signal)
    cancel.abort()
    expect(await pending).toBeUndefined()
    expect(await reader.decode(Buffer.alloc(8000), live)).toBeUndefined()
    expect(reader.ready).toBe(false)
    await vi.waitFor(() => expect(!!Reflect.get(reader, 'child')).toBe(false))
  })
  it.each(['process.exit(1)', 'process.send({id,words:"late"})'])(
    'drops a dying or stopped decoder without failing the capture (%s)',
    async (response) => {
      const reader = create("process.on('message',({id})=>{" + response + "});process.send('ready')")
      await vi.waitFor(() => expect(reader.ready).toBe(true))
      const job = reader.decode(Buffer.alloc(8000), live)
      if (response.includes('send')) reader.dispose()
      expect(await job).toBeUndefined()
      expect(reader.ready).toBe(false)
    },
  )
})
