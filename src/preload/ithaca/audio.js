import instruments from './ensemble.mp3?inline'
import cues from './ensemble.json'
import { scoreBar } from './score.js'
import { cards } from './cards.js'

// The bank contains individual recorded notes and percussion, not music
// loops. Its cue offsets are in seconds, independent of the audio device.
export function lyre() {
  let context, samples, music, effects, hall, noise, timer, output
  let muted = false,
    stopped = true,
    disposed = false
  let scene = 'home',
    next = 0,
    bar = 0,
    level = 0
  const cooldown = new Map()
  const clock = () => context.currentTime

  function graph() {
    const ctx = new AudioContext()
    context = ctx
    const mix = ctx.createDynamicsCompressor()
    mix.threshold.value = -11
    mix.ratio.value = 5
    mix.knee.value = 8
    mix.attack.value = 0.003
    mix.release.value = 0.19
    mix.connect(ctx.destination)
    const bus = (gain) => {
      const node = ctx.createGain()
      node.gain.value = gain
      node.connect(mix)
      return node
    }
    output = mix
    effects = bus(0.59)
    hall = ctx.createConvolver()
    // Early reflections followed by a short, diffuse tail. One shared
    // reverb for all the players, with percussion mostly dry.
    const ir = ctx.createBuffer(2, Math.ceil(ctx.sampleRate * 1.4), ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const data = ir.getChannelData(c)
      for (let i = 0; i < data.length; i++) {
        const t = i / ctx.sampleRate
        data[i] = t < 0.022 ? 0 : (Math.random() * 2 - 1) * Math.exp(-4.1 * t)
      }
    }
    hall.buffer = ir
    hall.connect(bus(0.15))
    effects.connect(hall)
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const air = noise.getChannelData(0)
    for (let i = 0; i < air.length; i++) air[i] = Math.random() * 2 - 1
    const raw = atob(instruments.slice(instruments.indexOf(',') + 1))
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0))
    ctx
      .decodeAudioData(bytes.buffer)
      .then((buffer) => {
        if (disposed) return
        samples = buffer
        schedule()
      })
      .catch(() => {}) // The synthetic transients remain available if decoding fails.
    conductor()
  }

  function conductor() {
    if (!context) return
    const t = clock()
    if (music) {
      const old = music
      old.gain.cancelScheduledValues(t)
      old.gain.setTargetAtTime(0, t, 0.05)
      setTimeout(() => old.disconnect(), 430)
    }
    music = context.createGain()
    music.gain.setValueAtTime(0, t)
    music.gain.linearRampToValueAtTime(scene === 'home' ? 0.58 : 0.445, t + 0.34)
    music.connect(hall)
    music.connect(output)
    next = t + 0.025
    bar = 0
    schedule()
  }

  function score(track, opponent = level) {
    if (track === scene && level === opponent && track !== 'march') return
    scene = track
    level = opponent
    conductor()
  }

  function schedule() {
    if (disposed || muted || stopped || !samples || !music || scene === 'rest' || context.state !== 'running') return
    if (next < clock() - 0.06) next = clock() + 0.018
    if (next - clock() > 0.215) return
    const at = next
    next += scoreBar(scene, bar++, level, (name, pitch, delay, len, gain, pan) => {
      note(name, pitch, len, gain, pan, at + delay, music)
    })
  }

  function wake() {
    if (disposed || muted || !window.AudioContext) return
    try {
      if (!context) graph()
      stopped = false
      if (context.state !== 'running')
        void context
          .resume()
          .then(schedule)
          .catch(() => {})
      if (!timer) timer = setInterval(schedule, 90)
      schedule()
    } catch {
      quiet()
    }
  }
  function quiet() {
    stopped = true
    clearInterval(timer)
    timer = null
    if (context && context.state !== 'closed') void context.suspend().catch(() => {})
  }
  function connect(source, pan, target) {
    if (!pan) {
      source.connect(target)
      return
    }
    const p = context.createStereoPanner()
    p.pan.value = Math.max(-1, Math.min(1, pan))
    source.connect(p)
    p.connect(target)
  }
  function note(name, pitch, len, gain, pan, t, target = effects) {
    if (!samples) return
    const list = cues[name]
    const [root, offset, span, trim] = list.reduce((a, b) => (Math.abs(b[0] - pitch) < Math.abs(a[0] - pitch) ? b : a))
    const rate = 2 ** ((pitch - root) / 12)
    const src = context.createBufferSource()
    src.buffer = samples
    src.playbackRate.value = rate
    const sustain = ['cello', 'violin', 'flute', 'horn', 'trumpet'].includes(name)
    const start = Math.max(t, clock()),
      end = start + Math.min(span / rate, len + (sustain ? 0.124 : 0.055))
    const env = context.createGain()
    const amp = Math.min(trim, 2.6) * gain
    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(amp, start + (sustain ? 0.034 : 0.003))
    env.gain.setValueAtTime(amp, Math.max(start + 0.049, end - Math.min((end - start) * 0.42, sustain ? 0.18 : 0.064)))
    env.gain.linearRampToValueAtTime(0, end)
    src.connect(env)
    connect(env, pan, target)
    src.start(start, offset)
    src.stop(end)
  }

  function sweep(hz, to, vol, duration, kind, pan, at = 0, peak = 0.006) {
    const t = clock() + at
    let src, frequency
    const env = context.createGain()
    if (kind === 'wind' || kind === 'noise') {
      src = context.createBufferSource()
      src.buffer = noise
      src.loop = true
      const filter = context.createBiquadFilter()
      filter.type = kind === 'wind' ? 'bandpass' : 'lowpass'
      filter.Q.value = kind === 'wind' ? 2.3 : 0.68
      frequency = filter.frequency
      src.connect(filter)
      filter.connect(env)
    } else {
      src = context.createOscillator()
      src.type = kind
      frequency = src.frequency
      src.connect(env)
    }
    frequency.setValueAtTime(hz, t)
    frequency.exponentialRampToValueAtTime(to, t + duration)
    env.gain.setValueAtTime(0.00001, t)
    env.gain.linearRampToValueAtTime(vol, t + peak)
    env.gain.exponentialRampToValueAtTime(0.00001, t + duration)
    connect(env, pan, effects)
    src.start(t)
    src.stop(t + duration + 0.003)
  }

  function play(type, event = {}, step = 0) {
    if (!context || disposed || stopped || muted) return
    const t = clock(),
      id = event.id,
      c = cards[id]
    const pan = (event.x || 0) * 0.082
    const vary = () => Math.random() * 2 - 1
    const allow = (key, gap) => {
      if ((cooldown.get(key) ?? -10) + gap > t) return false
      cooldown.set(key, t)
      return true
    }
    const sample = (name, gain, pitch = 0, at = 0, len = 4) => note(name, pitch, len, gain, pan, t + at)
    const air = (a, b, g, d, at = 0, peak = 0.006) => sweep(a, b, g, d, 'wind', pan, at, peak)
    const thump = (vol, at = 0) => sweep(132, 33, vol, 0.4, 'sine', pan, at)
    const pluck = (pitch, gain = 0.48, at = 0) => sample('lyre', gain, pitch, at, 1.15)
    if (type === 'select' || type === 'swap' || type === 'deal') {
      if (!allow('paper', 0.049)) return
      air(6030, 910, 0.176, 0.18)
      air(1200, 5480, 0.129, 0.081, 0.033)
      sample('stick', 0.18, 10 + vary(), 0.019, 0.066)
      if (type !== 'deal') pluck(type === 'select' ? 69 : 62, 0.37, 0.014)
      if (type === 'swap') {
        pluck(69, 0.37, 0.088)
        pluck(74, 0.42, 0.147)
      }
    } else if (type === 'no') {
      sample('rim', 0.52, -3)
      sweep(178, 90, 0.12, 0.18, 'triangle', pan)
    } else if (type === 'start') {
      thump(0.31)
      sample('gong', 0.34)
      sample('crash', 0.26, -4, 0.1)
      sample('brass', 0.43, 50)
      sample('brass', 0.34, 57, 0.15)
      sample('horn', 0.41, 62, 0.32, 0.762)
    } else if (type === 'knock') {
      sample('skin', 0.78, step * 2)
      sample('anvil2', 0.37, -12 + step * 3, 0.04)
      pluck([62, 69][step - 1] || 62, 0.42, 0.07)
      thump(0.2)
    } else if (type === 'reveal') {
      sample('gong', 0.54, 5)
      air(370, 5700, 0.3, 0.68, 0, 0.224)
      sample('crash', 0.36, 4, 0.205)
      ;[50, 57, 62, 66, 69, 74, 78, 81].forEach((n, i) => pluck(n, 0.54, 0.09 + i * 0.076))
      sample('violin', 0.38, 74, 0.59, 1.21)
    } else if (type === 'win' || type === 'loss') {
      const won = type === 'win'
      sample(won ? 'crash' : 'gong', 0.58, won ? 0 : -5)
      const phrase = won ? [57, 62, 62, 66, 69, 74] : [62, 57, 53, 52, 50]
      phrase.forEach((n, i) => {
        const delay = won ? [0, 0.17, 0.39, 0.56, 0.74, 1.09][i] : i * 0.294
        const d = i === phrase.length - 1 ? 1.68 : won ? 0.246 : 0.356
        sample(won ? 'trumpet' : 'cello', 0.48, n, delay, d)
        sample(won ? 'horn' : 'bass', 0.53, n - 12, delay, d)
        if (won) pluck(n, 0.43, delay + 0.05)
      })
    } else if (type === 'spawn' && allow('spawn', 0.094)) {
      air(2150, 271, 0.16, 0.35)
      sample('skin2', 0.51, 3 + vary())
      sample('rim', 0.26, -1, 0.089)
      if (id === 2 || c?.type === 'building') thump(0.21, 0.121)
      else if (id === 5) sample('stick', 0.31, 2, 0.138)
      else if (event.side === 1) pluck(57 + (id % 2) * 5, 0.32)
    } else if (type === 'strike' && allow('weapon', 0.057)) {
      if (c?.shot || id < 0) {
        if (c?.shot === 'arrow' || c?.shot === 'spear' || id < 0) {
          air(5100, 1220, 0.115, 0.24)
          sweep(560 + vary() * 38, 252, 0.054, 0.112, 'triangle', pan)
          sample('stick', 0.204, 10 + vary())
          if (event.volley) for (const a of [0.087, 0.174]) air(6200, 1110, 0.114, 0.23, a)
        } else if (c?.shot === 'song' || c?.shot === 'hex' || c?.heal) pluck(72 + vary() * 0.24, 0.25)
        else air(2100, 322, 0.193, 0.27)
      } else {
        air(470, 3070, 0.23, 0.19, 0, 0.048)
        if (id === 2 || id === 32) thump(0.193, 0.019)
      }
    } else if (type === 'impact' && event.damage + event.block >= 3 && allow(event.block ? 'clang' : 'hit', 0.079)) {
      if (event.block) {
        sample('anvil', 0.31, -9 + vary() * 2)
        sample('tenor', 0.32, 2)
      } else {
        const fort = id < 0 || c?.type === 'building'
        sample(fort ? 'rim' : 'skin', fort ? 0.47 : 0.27, vary() * 3 + (fort ? -3 : 6), 0, 0.193)
        if (fort || event.damage >= 160) thump(0.105)
        else if (event.damage > 70) sample('anvil2', 0.13, vary() * 3 - 4, 0, 0.139)
      }
    } else if (type === 'spell') {
      if ([10, 41].includes(id)) {
        sweep(10200, 930, 0.68, 0.25, 'noise', pan)
        air(2800, 180, 0.52, 0.72, 0.054)
        sample('drum', 0.91, -3, 0.045)
        sample('gong', 0.53, -7, 0.08)
        thump(0.3, 0.054)
      } else if (id === 12) {
        for (let i = 0; i < 6; i++) {
          air(6000 - i * 177, 1620, 0.19, 0.21, 0.045 * i)
          sample('stick', 0.28, 4 + vary() * 4, 0.098 + i * 0.045, 0.112)
        }
      } else if (c?.friendly || id === 27) {
        ;[62, 69, 74, 76].forEach((n, i) => pluck(n, 0.445, i * 0.074))
        sample('cym', 0.29, 3)
      } else {
        air(217, 2340, 0.48, 0.82, 0, 0.246)
        air(2022, 161, 0.46, 0.92, 0.236)
        sample('crash', 0.56, -8)
        thump(0.246)
      }
    } else if (type === 'fall' && (id < 0 || allow('fall', 0.19))) {
      if (id < 0) {
        sample('drum', 0.82, -4)
        sample('gong', 0.53, -5)
        sweep(1200, 122, 0.5, 0.91, 'noise', pan)
        for (let i = 0; i < 9; i++)
          sample(i % 2 ? 'rim' : 'stick', 0.275 - i * 0.017, vary() * 5 - 4, 0.091 + i * 0.061, 0.25)
        thump(0.34)
      } else air(990, 230, 0.19, 0.283)
    } else if (type === 'hex' && allow(type, 0.24)) pluck(81, 0.42)
  }
  return {
    play,
    score,
    wake,
    quiet,
    resume() {
      if (context) wake()
    },
    mute(silent) {
      muted = silent
      if (muted) quiet()
      else wake()
    },
    dispose() {
      disposed = true
      clearInterval(timer)
      if (context) void context.close().catch(() => {})
    },
  }
}
