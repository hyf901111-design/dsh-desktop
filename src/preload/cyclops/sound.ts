import type { Cue, Scene } from './game'
import { effect, sampleRate, score, type Track, type ChestCue } from './chip'

// Raise the battle loop a whole tone without jumping back to the downbeat.
const rageRate = 2 ** (2 / 12)
export class CaveSound {
  private context?: AudioContext
  private muted = false
  private suspended = false
  private music?: { track: Track; source: AudioBufferSourceNode; gain: GainNode }
  private buffers = new Map<Track | Cue | ChestCue, AudioBuffer>()
  get on() {
    return !!this.context
  }
  // Only create the audio context from a user gesture. Remember a manual
  // mute across retries, even when the game returns to the cave entrance.
  start() {
    if (this.muted || this.context || typeof AudioContext === 'undefined') return
    try {
      this.context = new AudioContext()
    } catch {
      return
    }
  }
  toggle() {
    this.muted = this.on
    if (this.muted) this.close()
    else this.start()
  }
  private buffer(ctx: AudioContext, key: Cue | ChestCue | Track) {
    const cached = this.buffers.get(key)
    if (cached) return cached
    const data = key === 'battle' || key === 'sleep' || key === 'cave' ? score(key) : effect(key)
    const clip = ctx.createBuffer(1, data.length, sampleRate)
    clip.getChannelData(0).set(data)
    this.buffers.set(key, clip)
    return clip
  }
  sync(scene: Scene, rage: boolean, paused: boolean) {
    const ctx = this.context
    if (!ctx) return
    if (paused !== this.suspended) {
      this.suspended = paused
      void (paused ? ctx.suspend() : ctx.resume()).catch(() => {})
    }
    if (paused) return
    // Let the awakening and result jingles play on their own.
    const track =
      scene === 'fight'
        ? 'battle'
        : scene === 'sleep'
          ? 'sleep'
          : scene === 'title' || scene === 'enter'
            ? 'cave'
            : undefined
    const rate = track === 'battle' && rage ? rageRate : 1
    if (this.music?.track === track) {
      this.music?.source.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.12)
      return
    }
    if (this.music) {
      const { source, gain } = this.music
      gain.gain.cancelAndHoldAtTime(ctx.currentTime)
      gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.08)
      source.stop(ctx.currentTime + 0.09)
      this.music = undefined
    }
    if (!track) return
    const source = ctx.createBufferSource(),
      gain = ctx.createGain()
    source.buffer = this.buffer(ctx, track)
    source.loop = true
    source.playbackRate.value = rate
    gain.gain.setValueAtTime(0, ctx.currentTime)
    gain.gain.linearRampToValueAtTime(1, ctx.currentTime + 0.16)
    source.connect(gain).connect(ctx.destination)
    source.start()
    this.music = { track, source, gain }
  }
  play(key: Cue | ChestCue) {
    const ctx = this.context
    if (!ctx || this.suspended) return
    const source = ctx.createBufferSource()
    source.buffer = this.buffer(ctx, key)
    source.connect(ctx.destination)
    source.start()
  }
  close() {
    void this.context?.close().catch(() => {})
    this.context = undefined
    this.music = undefined
    this.suspended = false
    this.buffers.clear()
  }
}
