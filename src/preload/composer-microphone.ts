type MicrophoneCapture = { stop(flush: boolean): void }

export async function captureComposerMicrophone(
  signal: AbortSignal,
  onAudio: (pcm: Uint8Array, level: number) => void,
  onLost: () => void,
  samplesPerChunk: 3200 | 512 = 3200
): Promise<MicrophoneCapture> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false })
  let context: AudioContext | undefined
  let stopped = false
  let chunk = new Uint8Array(samplesPerChunk * 2)
  let pcm = new DataView(chunk.buffer)
  let used = 0, peak = 0

  const flush = () => {
    if (used) onAudio(used === chunk.length ? chunk : chunk.slice(0, used), peak)
    chunk = new Uint8Array(samplesPerChunk * 2)
    pcm = new DataView(chunk.buffer)
    used = peak = 0
  }
  const stop = (sendPending: boolean) => {
    if (stopped) return
    stopped = true
    signal.removeEventListener('abort', abort)
    if (sendPending) flush()
    for (const track of stream.getTracks()) track.stop()
    if (context && context.state !== 'closed') void context.close().catch(() => undefined)
  }
  const abort = () => stop(false)
  try {
    signal.throwIfAborted()
    signal.addEventListener('abort', abort, { once: true })
    for (const track of stream.getAudioTracks()) track.addEventListener('ended', () => {
      if (!stopped) { stop(false); onLost() }
    })
    context = new AudioContext({ sampleRate: 16_000 })
    const microphone = context.createMediaStreamSource(stream)
    const processor = context.createScriptProcessor(512, 1, 1)
    processor.onaudioprocess = ({ inputBuffer }) => {
      if (stopped) return
      for (const sample of inputBuffer.getChannelData(0)) {
        const normal = Math.min(1, Math.max(-1, sample))
        pcm.setInt16(used, Math.round(normal * (normal < 0 ? 32_768 : 32_767)), true)
        used += 2
        peak = Math.max(peak, Math.abs(normal))
        if (used === chunk.length) flush()
      }
    }
    // The processor's output is silent. Connecting it keeps input callbacks active.
    microphone.connect(processor).connect(context.destination)
    await context.resume()
    signal.throwIfAborted()
    return { stop }
  } catch (error) {
    stop(false)
    throw error
  }
}
