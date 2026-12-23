// 16 kHz PCM16 -> the 80-bin log-mel features expected by SenseVoice.
// All work, including windowing and inference, stays in the decoder worker.
const size = 512,
  frame = 400,
  hop = 160,
  bins = 80
const window = Float32Array.from(
  { length: frame },
  (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (frame - 1)),
)
const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / size))
const sin = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / size))
const reversed = Uint16Array.from({ length: size }, (_, i) => {
  let index = 0
  for (let bit = 1; bit < size; bit *= 2) index = index * 2 + (i & bit ? 1 : 0)
  return index
})
const mel = (hz: number) => Math.log1p(hz / 700)
const bands = Array.from({ length: bins }, (_, b) => {
  const weights: { k: number; scale: number }[] = []
  const width = (mel(8000) - mel(20)) / (bins + 1)
  for (let k = 1; k < size / 2; k++) {
    const scale = 1 - Math.abs((mel((16000 * k) / size) - mel(20)) / width - (b + 1))
    if (scale > 0) weights.push({ k, scale })
  }
  return weights
})

// Compute just the positive-frequency power spectrum. Input is loaded
// in bit-reversed order so every butterfly stage can operate in place.
function power(re: Float64Array, im: Float64Array) {
  for (let step = 1; step < size; step *= 2) {
    const stride = size / (2 * step)
    for (let lo = 0; lo < size; lo += step * 2) {
      for (let j = 0; j < step; j++) {
        const a = lo + j,
          b = a + step,
          c = cos[j * stride]!,
          s = sin[j * stride]!
        const x = re[b]! * c - im[b]! * s,
          y = re[b]! * s + im[b]! * c
        re[b] = re[a]! - x
        im[b] = im[a]! - y
        re[a] = re[a]! + x
        im[a] = im[a]! + y
      }
    }
  }
  for (let i = 0; i < size / 2; i++) re[i] = re[i]! ** 2 + im[i]! ** 2
}

export function senseFeatures(pcm: Int16Array, negMean: Float32Array, invStd: Float32Array) {
  const frames = 1 + Math.floor((pcm.length - frame) / hop)
  if (frames < 1 || frames > 800 || negMean.length !== 560 || invStd.length !== 560)
    throw Error('Invalid Mandarin ASR input')
  const features = new Float32Array(frames * bins)
  const re = new Float64Array(size),
    im = new Float64Array(size)
  for (let f = 0; f < frames; f++) {
    const at = f * hop
    let mean = 0
    for (let i = 0; i < frame; i++) mean += pcm[at + i]!
    mean /= frame
    re.fill(0)
    im.fill(0)
    let previous = pcm[at]! - mean
    for (let i = 0; i < frame; i++) {
      const sample = pcm[at + i]! - mean
      re[reversed[i]!] = (sample - 0.97 * previous) * window[i]!
      previous = sample
    }
    power(re, im)
    for (let b = 0; b < bins; b++) {
      let energy = 0
      for (const { k, scale } of bands[b]!) energy += scale * re[k]!
      features[f * bins + b] = Math.log(Math.max(energy, 2 ** -23))
    }
  }
  // Seven frames of context every 60 ms, repeating the edge frames.
  const length = Math.ceil(frames / 6)
  const data = new Float32Array(length * 560)
  for (let t = 0; t < length; t++) {
    for (let j = 0; j < 7; j++) {
      const index = Math.min(frames - 1, Math.max(0, 6 * t + j - 3)) * bins
      for (let k = 0; k < bins; k++) {
        const pos = j * bins + k
        data[560 * t + pos] = (features[index + k]! + negMean[pos]!) * invStd[pos]!
      }
    }
  }
  return { data, length }
}
