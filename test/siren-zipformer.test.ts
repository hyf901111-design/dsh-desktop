import { createHash } from 'node:crypto'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import * as ort from 'onnxruntime-node'
import * as data from '../src/main/state/siren-model-data'
import { loadZipformer } from '../src/main/state/zipformer-model'

const dirs: string[] = []
function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'siren-zipformer-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  vi.restoreAllMocks()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

it('reads only the expected regular file, rejecting a same-size substitution or link', async () => {
  const root = temp()
  const name = 'tokens.txt'
  const digest = createHash('sha256').update('right').digest('hex')
  const read = data.pinnedFiles(root, { [name]: { size: 5, sha256: digest } })
  writeFileSync(join(root, name), 'right')
  expect(read(name).toString()).toBe('right')
  writeFileSync(join(root, name), 'other')
  expect(() => read(name)).toThrow('Unverified')
  const next = temp()
  writeFileSync(join(root, name), 'right')
  symlinkSync(join(root, name), join(next, name))
  const ref = data.pinnedFiles(next, { [name]: { size: 5, sha256: digest } })
  expect(() => ref(name)).toThrow('Missing')
  await expect(loadZipformer(root)).rejects.toThrow('Missing')
})

// Exercise the actual transducer loop with short, deterministic tensors.
// No network, model cache or user's audio is needed.
function pipeline(ids: number[]) {
  const names = ['<blk>', '<sos/eos>', '▁点', '▁击', '▁三', '▁十', '▁，', '▁撤', '▁销', '▁。']
  const tokens = Array.from({ length: 5000 }, (_, i) =>
    (i === 4015 ? '<unk>' : names[i] ?? 'x') + ' ' + i,
  ).join('\n')
  vi.spyOn(data, 'pinnedFiles').mockReturnValue(() => Buffer.from(tokens))
  const seen: number[][] = []
  const release = vi.fn(async () => {})
  const open = vi.spyOn(data, 'modelSession')
  const session = (run: (feeds: Record<string, ort.Tensor>) => Record<string, ort.Tensor>) =>
    ({ release, run: async (feeds: Record<string, ort.Tensor>) => run(feeds) } as unknown as ort.InferenceSession)
  const width = 512
  const encoder = new Float32Array(ids.length * width)
  ids.forEach((id, i) => { encoder[i * width] = id })
  open.mockResolvedValueOnce(session(({ x, x_lens }) => {
    expect(x!.dims).toEqual([1, 20, 80])
    expect(x_lens!.data).toEqual(Int32Array.of(20))
    return {
      encoder_out: new ort.Tensor('float32', encoder, [1, ids.length, width]),
      encoder_out_lens: new ort.Tensor('int32', Int32Array.of(ids.length), [1]),
    }
  }))
  open.mockResolvedValueOnce(session(({ y }) => {
    seen.push(Array.from(y!.data as Int32Array))
    return { decoder_out: new ort.Tensor('float32', new Float32Array(width), [1, width]) }
  }))
  open.mockResolvedValueOnce(session(({ encoder_out }) => {
    const scores = new Float32Array(5000)
    scores[(encoder_out!.data as Float32Array)[0]!] = 1
    return { logit: new ort.Tensor('float32', scores, [1, 5000]) }
  }))
  return { seen, release, open }
}

it('advances past blanks, retains repeated digits and keeps a trailing correction', async () => {
  const { seen, release } = pipeline([0, 2, 0, 3, 4, 4, 6, 7, 8, 9])
  const model = await loadZipformer('test')
  expect(await model.run(new Int16Array(3200))).toBe('点击三三，撤销。')
  expect(seen).toEqual([[-1, 0], [0, 2], [2, 3], [3, 4], [4, 4], [4, 6], [6, 7], [7, 8]])
  await model.close()
  expect(release).toHaveBeenCalledTimes(3)
})

it('releases a partially opened reader if a later graph cannot be initialized', async () => {
  const { open, release } = pipeline([0])
  open.mockReset()
  open.mockResolvedValueOnce({ release } as unknown as ort.InferenceSession)
  open.mockRejectedValueOnce(Error('missing decoder'))
  await expect(loadZipformer('test')).rejects.toThrow('missing decoder')
  expect(release).toHaveBeenCalledOnce()
})

it.each([[0, 0], [6, 9], [4015, 2, 3], [2, 1, 3], Array(97).fill(2)])(
  'declines empty or unverified symbols including a possible missing negative (%#)',
  async (...ids: number[]) => {
    pipeline(ids)
    const model = await loadZipformer('test')
    expect(await model.run(new Int16Array(3200))).toBeUndefined()
    await model.close()
  },
)
