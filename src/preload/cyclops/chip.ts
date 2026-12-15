// A four-voice chip score. Render whole bars once so the audio clock can
// loop them without layout, frame rate or timer jitter affecting the beat.
import type { Cue } from './game'

export const sampleRate = 22050
export type Track = 'cave' | 'sleep' | 'battle'
type Voice = 'pulse' | 'square' | 'triangle' | 'noise'
const hz = (key: number) => 440 * 2 ** ((key - 69) / 12)

function note(
  pcm: Float32Array,
  voice: Voice,
  start: number,
  duration: number,
  from: number,
  level: number,
  to = from
) {
  const offset = Math.round(start * sampleRate),
    length = Math.round(duration * sampleRate)
  let phase = 0,
    noise = 0x41af
  const duty = voice === 'pulse' ? 0.25 : 0.5
  for (let i = 0; i < length && offset + i < pcm.length; i++) {
    const t = i / length
    phase += (from + (to - from) * t) / sampleRate
    if (phase >= 1) {
      phase -= 1
      noise = (noise >> 1) | (((noise ^ (noise >> 1)) & 1) << 14)
    }
    // Stepped triangle bass, short pulse lead and a shift-register noise channel.
    const value =
      voice === 'triangle'
        ? Math.round(15 * Math.abs(2 * phase - 1)) / 7.5 - 1
        : voice === 'noise'
          ? noise & 1
            ? 1
            : -1
          : (phase < duty ? 1 : -1) - (2 * duty - 1)
    const attack = Math.min(1, i / 64),
      release = Math.min(1, (length - 1 - i) / 120)
    const envelope = voice === 'noise' ? (1 - t) ** 4 : 1 - 0.67 * t
    pcm[offset + i]! += value * attack * release * envelope * level
  }
}

// Original melody in D minor. Zeroes leave space between phrases.
const chords = [
  [38, 3, 7],
  [34, 4, 7],
  [31, 3, 7],
  [33, 4, 7],
  [38, 3, 7],
  [36, 4, 7],
  [34, 4, 7],
  [33, 4, 7]
] as const
const refrain = [
  [69, 0, 72, 74, 0, 69, 65, 0],
  [65, 67, 69, 0, 70, 0, 65, 0],
  [67, 0, 70, 74, 72, 70, 67, 0],
  [64, 0, 69, 0, 73, 0, 76, 0],
  [77, 0, 76, 74, 0, 69, 72, 0],
  [76, 0, 72, 67, 0, 64, 67, 0],
  [70, 69, 65, 0, 62, 0, 65, 0],
  [64, 0, 61, 64, 69, 0, 73, 0]
]
export function score(track: Track) {
  const battle = track === 'battle',
    quiet = track === 'sleep'
  const eighth = 30 / (battle ? 142 : quiet ? 64 : 82)
  const pcm = new Float32Array(Math.round(chords.length * 8 * eighth * sampleRate))
  for (const [bar, [root, third, fifth]] of chords.entries()) {
    const arp = [0, fifth, 12, third, 7, third, 12, fifth]
    for (const [i, pitch] of refrain[bar]!.entries()) {
      const time = (bar * 8 + i) * eighth
      if (pitch && (battle || (quiet ? i === 0 || i === 4 : i % 2 === 0 || i === 3))) {
        note(
          pcm,
          'pulse',
          time,
          eighth * (battle ? 0.78 : 1.52),
          hz(pitch - (quiet ? 12 : 0)),
          battle ? 0.04 : quiet ? 0.016 : 0.026
        )
      }
      if (battle || i % 2 === 0) {
        note(pcm, 'square', time, eighth * 0.48, hz(root + 24 + arp[i]!), battle ? 0.018 : quiet ? 0.006 : 0.011)
      }
      if (battle || i % 4 === 0) {
        const bass = hz(root + (i === 4 ? fifth : i % 2 ? 12 : 0))
        note(pcm, 'triangle', time, eighth * (battle ? 0.92 : 3.42), bass, battle ? 0.13 : quiet ? 0.057 : 0.085)
      }
      if (battle) {
        if (i % 4 === 0 || i === 5) note(pcm, 'triangle', time, 0.095, 158, 0.105, 38)
        note(pcm, 'noise', time, i % 4 === 2 ? 0.145 : 0.046, i % 4 === 2 ? 4200 : 9400, i % 4 === 2 ? 0.055 : 0.023)
      }
    }
  }
  return pcm
}

export type ChestCue = 'sealOne' | 'sealTwo' | 'sealThree' | 'treasure'
const tones: Record<Cue | ChestCue, number[]> = {
  sealOne: [294, 440],
  sealTwo: [370, 554, 740],
  sealThree: [440, 659, 880, 1109],
  treasure: [587, 740, 880, 1175, 880, 1175, 1480, 1760, 1480, 1175],
  step: [82],
  shoot: [880, 523],
  hit: [165, 98],
  eye: [587, 880, 1175],
  charged: [440, 659],
  crash: [110, 73, 49],
  warn: [330, 330],
  hurt: [392, 247, 147],
  wake: [73, 98, 123, 55],
  roar: [65, 87, 98, 98, 87, 73, 55],
  won: [294, 370, 440, 587, 740, 880, 1175],
  lost: [294, 220, 175, 165, 147]
}
export function effect(key: Cue | ChestCue) {
  const ending = key === 'won' || key === 'lost' || key === 'treasure'
  const low = key === 'wake' || key === 'crash' || key === 'hit' || key === 'step'
  const interval =
    key === 'treasure'
      ? 0.096
      : key === 'roar'
        ? 0.16
        : key === 'wake'
          ? 0.19
          : ending
            ? 0.145
            : key === 'step'
              ? 0.045
              : 0.072
  const notes = tones[key]
  const pcm = new Float32Array(Math.ceil((notes.length + (ending ? 2 : 0.35)) * interval * sampleRate))
  if (key.startsWith('seal')) {
    note(pcm, 'triangle', 0, 0.125, 154, 0.16, 42)
    note(pcm, 'noise', 0, 0.096, 3400, 0.075, 500)
  }
  notes.forEach((freq, i) => {
    if (key === 'treasure') note(pcm, 'pulse', i * interval + 0.04, 0.15, freq * 0.75, 0.028)
    if (key === 'roar') {
      // A single rough swell following the lift of the jaw.
      const next = notes[i + 1] ?? 38
      const volume = 0.5 + 0.5 * Math.sin((i * Math.PI) / (notes.length - 1))
      note(pcm, 'triangle', i * interval, interval, freq, 0.16 * volume, next)
      note(pcm, 'pulse', i * interval, interval, freq * 1.97, 0.065 * volume, next * 1.97)
      note(pcm, 'noise', i * interval, interval * 1.3, 980, 0.09 * volume, 540)
      return
    }
    const length = interval * (ending && i === notes.length - 1 ? 2.9 : 0.95)
    const time = i * interval
    note(
      pcm,
      low ? 'triangle' : 'square',
      time,
      length,
      freq,
      low ? 0.17 : 0.062,
      low || key === 'shoot' ? freq * 0.58 : freq
    )
    if (low || key === 'shoot' || key === 'hurt')
      note(pcm, 'noise', time, length * 1.28, key === 'shoot' ? 7000 : 2350, 0.065)
    if (ending) note(pcm, 'triangle', time, length, freq / 2, 0.115)
  })
  return pcm
}
