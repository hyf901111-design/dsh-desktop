// 16 kHz PCM16 -> model-specific 80-bin log-mel features.
// All work, including windowing and inference, stays in the decoder worker.
const size = 512,
  frame = 400,
  hop = 160,
  bins = 80
const hamming = Float32Array.from(
  { length: frame },
  (_, i) => 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (frame - 1)),
)
// The transducer uses normalized samples. Fold the PCM scale into
// the window after mean subtraction and the linear pre-emphasis.
const povey = Float32Array.from(
  { length: frame },
  (_, i) => (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1))) ** 0.85 / 32768,
)
const cos = Float64Array.from({ length: size / 2 }, (_, i) => Math.cos((-2 * Math.PI * i) / size))
const sin = Float64Array.from({ length: size / 2 }, (_, i) => Math.sin((-2 * Math.PI * i) / size))
const reversed = Uint16Array.from({ length: size }, (_, i) => {
  let index = 0
  for (let bit = 1; bit < size; bit *= 2) index = index * 2 + (i & bit ? 1 : 0)
  return index
})
const mel = (hz: number) => Math.log1p(hz / 700)
const filterBank = (high: number) => Array.from({ length: bins }, (_, b) => {
  const weights: { k: number; scale: number }[] = []
  const width = (mel(high) - mel(20)) / (bins + 1)
  for (let k = 1; k < size / 2; k++) {
    const scale = 1 - Math.abs((mel((16000 * k) / size) - mel(20)) / width - (b + 1))
    if (scale > 0) weights.push({ k, scale })
  }
  return weights
})
const senseBands = filterBank(8000)
const zipformerBands = filterBank(7600)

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

function logMel(pcm: Int16Array, frames: number, window: Float32Array, bands: typeof senseBands) {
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
  return features
}

// With snip_edges=false, the first frame is centred at half a hop.
// Reflect the samples about the edges, including both end samples.
export function zipformerFeatures(pcm: Int16Array) {
  if (pcm.length < 3200 || pcm.length > 128000) throw Error('Invalid transducer input')
  const length = Math.floor((pcm.length + hop / 2) / hop)
  const edge = (frame - hop) / 2
  const extended = new Int16Array(length * hop + 2 * edge)
  extended.set(pcm, edge)
  for (let i = 0; i < edge; i++) extended[edge - 1 - i] = pcm[i]!
  const right = pcm.length + edge
  for (let i = 0; i < extended.length - right; i++) extended[right + i] = pcm[pcm.length - 1 - i]!
  return { data: logMel(extended, length, povey, zipformerBands), length }
}

export function senseFeatures(pcm: Int16Array, negMean: Float32Array, invStd: Float32Array) {
  const frames = 1 + Math.floor((pcm.length - frame) / hop)
  if (frames < 1 || frames > 800 || negMean.length !== 560 || invStd.length !== 560)
    throw Error('Invalid Mandarin ASR input')
  const features = logMel(pcm, frames, hamming, senseBands)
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
