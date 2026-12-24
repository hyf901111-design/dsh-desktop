// Optional k2 X-ASR zh-en, non-streaming punctuation INT8 (2026-06-03).
// Keep this inside the short-lived reader process. Only the compact
// second opinion leaves the process, never logits or raw audio.
import * as ort from 'onnxruntime-node'
import { zipformerFeatures } from './mandarin-fbank'
import { modelSession, pinnedFiles } from './siren-model-data'
import spec from './siren-zipformer.json'

const width = 512
const vocabulary = 5000
const blank = 0
const unknown = 4015

function bestToken(logit: ort.Tensor) {
  if (logit.type !== 'float32' || logit.size !== vocabulary) throw Error('Invalid transducer logits')
  const scores = logit.data as Float32Array
  let best = 0
  for (let i = 1; i < scores.length; i++) if (scores[i]! > scores[best]!) best = i
  return best
}

export async function loadZipformer(directory: string) {
  const read = pinnedFiles(directory, spec.files)
  const symbols = read('tokens.txt').toString('utf8').trimEnd().split('\n').map((entry, index) => {
    const split = entry.lastIndexOf(' ')
    if (split < 1 || entry.slice(split + 1) !== String(index)) throw Error('Invalid transducer tokens')
    return entry.slice(0, split)
  })
  if (symbols.length !== vocabulary || symbols[blank] !== '<blk>' || symbols[unknown] !== '<unk>')
    throw Error('Unexpected transducer vocabulary')

  // The encoder runs once per utterance. Small per-frame calls use one
  // thread to avoid spinning up additional pools during live recognition.
  const sessions: ort.InferenceSession[] = []
  const close = async () => {
    await Promise.all(sessions.splice(0).map(session => session.release()))
  }
  async function open(name: Exclude<keyof typeof spec.files, 'tokens.txt'>, threads: number) {
    const session = await modelSession(read(name), threads)
    sessions.push(session)
    return session
  }
  let encoder: ort.InferenceSession, decoder: ort.InferenceSession, joiner: ort.InferenceSession
  try {
    encoder = await open('encoder-epoch-99-avg-1.int8.onnx', 4)
    decoder = await open('decoder-epoch-99-avg-1.onnx', 1)
    joiner = await open('joiner-epoch-99-avg-1.int8.onnx', 1)
  } catch (error) {
    await close()
    throw error
  }

  async function context(first: number, second: number) {
    const y = new ort.Tensor('int32', Int32Array.of(first, second), [1, 2])
    const { decoder_out } = await decoder.run({ y })
    if (!decoder_out || decoder_out.type !== 'float32' || decoder_out.size !== width)
      throw Error('Invalid transducer context')
    return decoder_out
  }

  // One symbol per frame at most. A blank advances acoustic time without
  // consuming context. Repeated symbols may be intentional, e.g. 三三.
  async function decode(frames: Float32Array, count: number) {
    let previous = blank
    let state = await context(-1, blank)
    const words: string[] = []
    try {
      for (let t = 0; t < count; t++) {
        const slice = frames.subarray(t * width, (t + 1) * width)
        const acoustic = new ort.Tensor('float32', slice, [1, width])
        const { logit } = await joiner.run({ encoder_out: acoustic, decoder_out: state })
        if (!logit) throw Error('Missing transducer output')
        let token: number
        try {
          token = bestToken(logit)
        } finally {
          logit.dispose()
        }
        if (token === blank) continue
        // A missing piece must not drop a negation, digit or correction.
        if (token === unknown || token === 1 || words.length >= 96) return
        words.push(symbols[token]!)
        if (t + 1 < count) {
          const next = await context(previous, token)
          state.dispose()
          state = next
          previous = token
        }
      }
    } finally {
      state.dispose()
    }
    const text = words.join('').replace(/▁/gu, ' ').trim()
      .replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han}|[，。？！、])/gu, '')
      .replace(/([，。？！、]) +(?=\p{Script=Han})/gu,'$1')
    if (text.length <= 96 && !/[<>]/u.test(text) && /[\p{L}\d]/u.test(text)) return text
  }

  return {
    close,
    async run(pcm: Int16Array) {
      const { data, length } = zipformerFeatures(pcm)
      const x = new ort.Tensor('float32', data, [1, length, 80])
      const x_lens = new ort.Tensor('int32', Int32Array.of(length), [1])
      const { encoder_out, encoder_out_lens } = await encoder.run({ x, x_lens })
      try {
        if (encoder_out?.type !== 'float32' || encoder_out_lens?.type !== 'int32' ||
            encoder_out_lens.size !== 1 || encoder_out.dims.length !== 3 ||
            encoder_out.dims[0] !== 1 || encoder_out.dims[2] !== width)
          throw Error('Invalid transducer output')
        const count = (encoder_out_lens.data as Int32Array)[0]!
        if (count < 1 || count > encoder_out.dims[1]!) throw Error('Invalid transducer length')
        return await decode(encoder_out.data as Float32Array, count)
      } finally {
        encoder_out?.dispose()
        encoder_out_lens?.dispose()
      }
    },
  }
}
