import { loadModel } from './mandarin-model'
import { loadZipformer } from './zipformer-model'

// Select once at process start. A failed integrity check can fall back
// to the independently verified older model. Never retry a rejected
// utterance on another recognizer or vote between two local results.
async function prepare(directory: string, alternate?: string) {
  if (alternate) {
    try {
      return { model: await loadZipformer(alternate), ready: 'ready-x-asr' }
    } catch {
      // Incomplete or stale optional installation. No audio has been read.
    }
  }
  return { model: await loadModel(directory), ready: 'ready' }
}

// The bundled Node executable owns the native runtime. Terminating an
// in-process worker while an ONNX callback is pending can abort Electron.
async function start() {
  const directory = process.argv[2]
  if (!directory || !process.send) return
  process.once('disconnect', () => process.exit(0))
  const { model, ready } = await prepare(directory, process.argv[3])
  process.on('message', async (request: { id: number; samples: string }) => {
    try {
      const bytes = Buffer.from(request.samples, 'base64')
      const samples = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2)
      const words = await model.run(samples)
      if (process.connected) process.send?.({ id: request.id, words })
    } catch {
      // No recording, recognizer output, runtime paths or errors in logs.
      if (process.connected) process.send?.({ id: request.id })
    }
  })
  if (process.connected) process.send(ready)
}
void start().catch(() => process.exit(1))
