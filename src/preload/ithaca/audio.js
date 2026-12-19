// Tiny original Aegean motif and synthesized impacts. No audio is started
// before user input, and the tab owns the whole lifetime of its audio graph.
export function lyre() {
  let context,
    output,
    buffer,
    muted = false,
    beat = 0,
    next = 0,
    last = -100
  function wake() {
    if (muted || !window.AudioContext) return
    try {
      if (!context) {
        context = new AudioContext()
        output = context.createGain()
        output.gain.value = 0.42
        output.connect(context.destination)
        buffer = context.createBuffer(1, context.sampleRate * 0.51, context.sampleRate)
        const noise = buffer.getChannelData(0)
        for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
      }
      if (context.state === 'suspended') void context.resume().catch(() => {})
    } catch {
      muted = true
    }
  }
  function sound(hz, to, vol = 0.2, duration = 0.2, kind = 'sine', at = 0) {
    if (muted || !context || context.state !== 'running') return
    const node = context.createGain(),
      start = context.currentTime + at
    let src, frequency
    if (kind === 'noise') {
      src = context.createBufferSource()
      src.buffer = buffer
      const f = context.createBiquadFilter()
      f.type = 'lowpass'
      frequency = f.frequency
      src.connect(f)
      f.connect(node)
    } else {
      src = context.createOscillator()
      src.type = kind
      frequency = src.frequency
      src.connect(node)
    }
    node.connect(output)
    frequency.setValueAtTime(hz, start)
    frequency.exponentialRampToValueAtTime(to, start + duration)
    const l = node.gain
    l.setValueAtTime(0.0001, start)
    l.exponentialRampToValueAtTime(vol, start + 0.012)
    l.exponentialRampToValueAtTime(0.0001, start + duration)
    src.start(start)
    src.stop(start + duration + 0.01)
  }
  function chord(notes, vol = 0.16, delay = 0.081) {
    notes.forEach((n, i) => {
      sound(n, n * 0.998, vol, 0.77, 'triangle', i * delay)
      sound(n * 2, n * 2, vol * 0.3, 0.428, 'sine', i * delay + 0.021)
    })
  }
  function play(type) {
    if (type === 'select') chord([493.88, 659.25], 0.11, 0.047)
    if (type === 'swap') chord([329.63, 493.88, 622.25], 0.18)
    if (type === 'no') sound(151, 60, 0.28, 0.22, 'triangle')
    if (type === 'start') {
      chord([110, 164.81, 220, 329.63, 440], 0.24)
      sound(176, 37, 0.52, 0.6)
    }
    if (type === 'knock') {
      sound(162, 42, 0.6, 0.35)
      sound(1000, 42, 0.53, 0.32, 'noise')
      chord([440, 880], 0.2)
    }
    if (type === 'reveal') {
      sound(112, 33, 0.6, 0.6)
      sound(700, 4100, 0.29, 0.47, 'noise')
      chord([220, 330, 440, 554, 659, 880, 1108, 1318, 1760], 0.28, 0.09)
    }
    if (type === 'win') chord([220, 329.63, 440, 554.37, 659.25, 880], 0.28, 0.154)
    if (type === 'loss') chord([293.66, 220, 174.61, 164.81, 110], 0.23, 0.198)
    if (type === 'spawn') {
      sound(156, 51, 0.41, 0.318)
      sound(2240, 125, 0.23, 0.26, 'noise')
    }
    if (type === 'spell') {
      sound(3000, 76, 0.68, 0.49, 'noise')
      sound(633, 70, 0.182, 0.413, 'triangle')
    }
    if (type === 'fall') {
      sound(244, 32, 0.47, 0.52)
      sound(1368, 340, 0.38, 0.39, 'noise')
    }
    if (type === 'strike' && context && context.currentTime - last > 0.115) {
      last = context.currentTime
      sound(1450, 248, 0.14, 0.132, 'noise')
      sound(171, 79, 0.112, 0.155)
    }
  }
  function pulse(time, double) {
    if (time < next || muted) return
    const scale = [110, 110, 103.83, 110, 82.41, 82.41, 87.31, 103.83]
    const n = scale[(beat >> 2) % 8]
    if (beat % 2 === 0) sound(148, 32, 0.28, 0.305)
    if (beat % 4 === 0) sound(n, n, 0.089, 2.1, 'triangle')
    if (beat % 8 === 3 || beat % 8 === 6) sound(n * 3, n * 3, 0.057, 0.62, 'triangle')
    if (beat % 4 === 2) sound(1013, 240, 0.13, 0.184, 'noise')
    beat++
    next = time + (double ? 0.248 : 0.323)
  }
  function quiet() {
    if (context?.state === 'running') void context.suspend().catch(() => {})
  }
  function mute(silent) {
    muted = silent
    if (silent) quiet()
    else wake()
  }
  return {
    play,
    wake,
    mute,
    pulse,
    quiet,
    reset() {
      next = beat = 0
    },
    dispose() {
      if (context) void context.close().catch(() => {})
    },
  }
}
