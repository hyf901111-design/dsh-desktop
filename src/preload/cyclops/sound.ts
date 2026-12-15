import type { Cue } from './game'

// Short chip sounds, synthesized only after the player opts in.
const notes: Record<Cue, number[]> = {
  step: [76],
  shoot: [780, 440],
  hit: [160, 104],
  eye: [540, 820, 1080],
  charged: [500, 690],
  crash: [95, 64, 40],
  warn: [165, 165],
  hurt: [310, 170, 95],
  wake: [63, 74, 54, 42],
  won: [294, 370, 440, 587, 740],
  lost: [247, 196, 147, 98]
}
export class CaveSound {
  private context?: AudioContext
  get on() {
    return !!this.context
  }
  toggle() {
    if (this.context) this.close()
    else if (typeof AudioContext !== 'undefined') {
      this.context = new AudioContext()
      this.play('charged')
    }
  }
  play(key: Cue) {
    const ctx = this.context
    if (!ctx) return
    const length = key === 'wake' ? 0.22 : key === 'won' || key === 'lost' ? 0.15 : key === 'step' ? 0.05 : 0.075
    notes[key].forEach((freq, i) => {
      const oscillator = ctx.createOscillator(),
        gain = ctx.createGain(),
        start = ctx.currentTime + i * length
      oscillator.type = freq > 300 ? 'square' : 'triangle'
      oscillator.frequency.value = freq
      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.linearRampToValueAtTime(freq > 300 ? 0.025 : 0.11, start + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length * 1.35)
      oscillator.connect(gain).connect(ctx.destination)
      oscillator.start(start)
      oscillator.stop(start + length * 1.4)
    })
  }
  close() {
    void this.context?.close()
    this.context = undefined
  }
}
