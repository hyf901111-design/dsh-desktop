import { setTimeout as wait } from 'node:timers/promises'

// Match feed.cpp's linear interpolation, lead-in and post-roll. The file
// clock has no device, listener, window, microphone or transcript access.
const rate = 44100
const blockMs = 100
const blockBytes = (rate / 10) * 4
const leadMs = 480
const tailMs = 130
const now = () => performance.timeOrigin + performance.now()

type Viewport = { x: number; y: number; width: number; height: number }

// macOS can adjust the Dock's reserved area without changing the hidden
// content. Never use this exception for a visible or microphone run.
export function unchangedFileViewport(hiddenFile: boolean, metrics: readonly string[], start: Viewport, current: Viewport) {
  return hiddenFile && metrics.length === 1 && metrics[0] === 'workArea'
    && start.x === current.x && start.y === current.y
    && start.width === current.width && start.height === current.height
}

export function resample(raw: Buffer) {
  if (!raw.length || raw.length > 640000 || raw.length % 2) throw Error('Invalid signed 16-bit PCM')
  const n = raw.length / 2
  const prefix = Math.round(rate * leadMs / 1000)
  const count = Math.round(n * rate / 16000)
  const samples = new Float32Array(prefix + count + Math.round(rate * tailMs / 1000))
  for (let i = 0; i < count; i++) {
    const x = i * 16000 / rate
    const j = Math.floor(x)
    const a = raw.readInt16LE(2 * j)
    const b = raw.readInt16LE(2 * Math.min(j + 1, n - 1))
    samples[prefix + i] = (a + (b - a) * (x - j)) / 32768
  }
  return Buffer.from(samples.buffer)
}

export class FileClock {
  private readonly epoch = now()
  private tick = 0
  private timeout?: NodeJS.Timeout
  private error?: Error
  private playing = false
  private pending?: { offset: number, sound: Buffer }
  private maxLag = 0

  // Submit a few blocks in advance, within the silent lead-in. Native
  // callbacks measure actual delivery independently of this producer.
  constructor(private send: (frame: Buffer, delay: number) => void, private timing: () => number) {
    this.schedule()
  }

  private schedule() {
    const target = this.epoch + (this.tick + 1) * blockMs
    this.timeout = setTimeout(() => {
      try {
        const frame = Buffer.alloc(blockBytes)
        const clip = this.pending
        const offset = this.tick * blockBytes
        if (clip && offset >= clip.offset) {
          clip.sound.copy(frame, 0, offset - clip.offset)
          if (offset + blockBytes >= clip.offset + clip.sound.length) this.pending = undefined
        }
        const delay = target - now()
        if (delay < 0) throw Error('PCM queue ran dry before frame ' + this.tick)
        this.send(frame, delay)
        this.tick++
        this.schedule()
      } catch (e) {
        this.error = e instanceof Error ? e : Error('PCM delivery failed')
        this.stop()
      }
    }, Math.max(0, target - now() - 320))
  }

  stop() {
    clearTimeout(this.timeout)
    this.timeout = this.pending = undefined
  }

  verify() {
    if (this.error) throw this.error
    if (!this.timeout) throw Error('PCM clock stopped')
    this.maxLag = Math.max(this.maxLag, this.timing())
    if (!Number.isFinite(this.maxLag) || this.maxLag > 42)
      throw Error('Invalid PCM frame timing: ' + this.maxLag)
  }

  async play(raw: Buffer) {
    this.verify()
    if (this.playing || this.pending) throw Error('Overlapping diagnostic clips')
    const sound = resample(raw)
    const samples = Math.round((now() - this.epoch) * rate / 1000)
    if (samples * 4 + leadMs * rate / 1000 * 4 < this.tick * blockBytes) throw Error('Late PCM start')
    this.pending = { offset: samples * 4, sound }
    this.playing = true
    const begin = this.epoch + samples * 1000 / rate
    const expected = sound.length * 1000 / (4 * rate)
    // Every clip ends with 700 ms of silence before the post-roll.
    await wait(Math.max(0, begin + expected - now()))
    const elapsed = now() - begin
    this.verify()
    if (this.pending || Math.abs(elapsed - expected) > 42) throw Error('PCM delivery incomplete')
    this.playing = false
    return { start: begin + leadMs, rate, duration: raw.length / 32, device: 'file',
      elapsed, expected, maxLag: this.maxLag, ok: true }
  }
}
