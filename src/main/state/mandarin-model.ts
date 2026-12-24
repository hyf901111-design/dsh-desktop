// Optional SenseVoice (WSYue-ASR, sherpa-onnx INT8 export 2025-09-09).
// Constants and input shapes belong to this exact release. See the
// benchmark document for provenance. Weights are not part of the app.
import * as ort from 'onnxruntime-node'
import { senseFeatures } from './mandarin-fbank'
import { modelSession, pinnedFiles } from './siren-model-data'
import spec from './siren-model.json'
function statistics(bytes: Buffer, key: string) {
  const tail = bytes.subarray(-65536)
  const start = tail.indexOf(Buffer.from(key + '\x12'))
  if (start < 0) throw Error('Missing ASR data')
  const offset = start + key.length + 1
  // The two normalization vectors in this pinned export are length-
  // delimited protobuf fields with two-byte lengths.
  const n = (tail[offset]! & 127) + (tail[offset + 1]! << 7)
  const values = Float32Array.from(
    tail
      .toString('ascii', offset + 2, offset + 2 + n)
      .split(',')
      .map(Number),
  )
  if (values.length !== 560 || !values.every(Number.isFinite)) throw Error('Invalid ASR coefficients')
  return values
}
export async function loadModel(directory: string) {
  const read = pinnedFiles(directory, spec.files)
  const tokens = read('tokens.txt')
    .toString('utf8')
    .trimEnd()
    .split('\n')
    .map((s) => s.slice(0, s.lastIndexOf(' ')))
  const bytes = read('model.int8.onnx')
  const means = statistics(bytes, 'neg_mean'),
    scale = statistics(bytes, 'inv_stddev')
  const session = await modelSession(bytes)
  const arg = (n: number) => new ort.Tensor('int32', Int32Array.of(n), [1])
  return {
    close: () => session.release(),
    async run(pcm: Int16Array) {
      const { data, length } = senseFeatures(pcm, means, scale)
      const { logits } = await session.run({
        x: new ort.Tensor('float32', data, [1, length, 560]),
        x_length: arg(length),
        language: arg(3),
        text_norm: arg(15),
      })
      if (
        !logits ||
        logits.dims.length !== 3 ||
        logits.dims[0] !== 1 ||
        logits.type !== 'float32' ||
        logits.dims[2] !== tokens.length
      )
        throw Error('Invalid ASR output')
      const scores = logits.data as Float32Array
      const output: string[] = []
      let last = -1
      for (let start = 0; start < scores.length; start += tokens.length) {
        let best = 0
        for (let i = 1; i < tokens.length; i++) if (scores[start + i]! > scores[start + best]!) best = i
        if (best && best !== last) output.push(tokens[best]!)
        last = best
      }
      logits.dispose()
      // Four leading labels describe language, emotion, event and
      // text normalization. Non-speech cannot corroborate a command.
      if (output[2] !== '<|Speech|>' || output[3] !== '<|woitn|>') return
      const words = output.slice(4).join('').replace(/▁/gu, ' ').trim()
      return words.length <= 96 && !/[<>]/u.test(words) ? words : undefined
    },
  }
}
