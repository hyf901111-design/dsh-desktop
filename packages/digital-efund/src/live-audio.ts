// Same 24 kHz mono stream for the on-screen movie and the opt-in reading.
// Only samples from the selected player may enter this stream.
export const theaterSampleRate = 24000
export function theaterAudio(epoch: number, samples: Float32Array) {
  const bytes = new ArrayBuffer(5 + samples.length * 2)
  const view = new DataView(bytes)
  view.setUint8(0, 3)
  view.setUint32(1, epoch)
  for (let i = 0; i < samples.length; i++)
    view.setInt16(5 + i * 2, Math.max(-1, Math.min(1, samples[i]!)) * 32767, true)
  return bytes
}
