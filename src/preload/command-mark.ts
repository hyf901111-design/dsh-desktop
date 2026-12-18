import type { ResearchVoiceState } from '../shared/research-voice'

const turn = Math.PI * 2
const clamp = (n: number) => Math.max(0, Math.min(1, n))
const fixed = (n: number) => n.toFixed(2)

// Interpolate a travelling wave through eight short quadratic arcs. The
// tapered ends stay inside the mark even on a loud syllable.
function strand(phase: number, amplitude: number, front: boolean) {
  const offset = front ? 0 : Math.PI + .42 * Math.sin(phase)
  const y = (t: number) => 16 + amplitude * (.52 + .48 * Math.sin(Math.PI*t)) *
    Math.sin(turn*t - phase + offset)
  const x = front ? 3 : 4
  let last = y(0)
  let path = 'M' + x + ' ' + fixed(last)
  for (let i=1; i<=8; i++) {
    const next = y(i/8)
    const control = 2*y((i-.5)/8) - (last+next)/2
    path += 'Q' + (x+3*i-1.5) + ' ' + fixed(control) + ' ' + (x+3*i) + ' ' + fixed(next)
    last = next
  }
  return path
}

export function createCommandButton(doc: Document, mark: string) {
  const button = doc.createElement('button')
  button.type = 'button'
  button.className = 'odyssey-quick-command'
  button.setAttribute('aria-label', 'Siren beta')
  button.setAttribute('aria-pressed', 'false')
  button.innerHTML = mark
  return button
}

export function createCommandMarkMotion(host: HTMLElement) {
  const win = host.ownerDocument.defaultView!
  const reduced = win.matchMedia('(prefers-reduced-motion:reduce)')
  const paths = Array.from(host.querySelectorAll<SVGPathElement>('svg > path'))
  const original = paths.map(path => path.getAttribute('d')!)
  let voice: ResearchVoiceState | undefined
  let level = 0, energy = 0, phase = 0, frame = 0, last = 0
  let pulseAt: number | undefined, settleAt: number | undefined, settlePhase = 0

  function reset() {
    if (frame) win.cancelAnimationFrame(frame)
    frame = last = energy = phase = 0
    pulseAt = settleAt = undefined
    paths.forEach((path,i) => {
      path.setAttribute('d',original[i]!)
      path.style.removeProperty('opacity')
    })
  }
  function schedule() {
    if (!frame && paths.length === 2) frame = win.requestAnimationFrame(draw)
  }
  function draw(now: number) {
    frame = 0
    if (!host.isConnected || reduced.matches) return reset()
    const dt = last ? Math.min(60,Math.max(0,now-last)) : 16
    last = now
    if (voice) {
      // The native meter already normalizes RMS. Attack quickly and let
      // syllables decay more slowly so pauses don't snap the lines shut.
      const target = voice === 'listening' ? level : voice === 'transcribing' ? .45 : .12
      energy += (target-energy) * (1-Math.exp(-dt/(target>energy ? 45 : 165)))
      phase = (phase + turn*dt*(.00043 + energy*.00102)) % turn
    } else if (pulseAt !== undefined) {
      const t = clamp((now-pulseAt)/680)
      if (t >= 1) return reset()
      phase = turn * (.5 - .5*Math.cos(Math.PI*t))
      energy = .42 + .52*Math.sin(Math.PI*t)
    } else if (settleAt !== undefined) {
      const t = clamp((now-settleAt)/210)
      if (t >= 1) return reset()
      phase = settlePhase * (1-t)**2
      energy += (.42-energy)*t
    } else return reset()
    const depth = .5 - .5*Math.cos(phase)
    paths.forEach((path,i) => {
      path.setAttribute('d', strand(phase,5.3+6.8*energy,i===1))
      path.style.opacity = fixed(i ? 1-.46*depth : .46+.54*depth)
    })
    schedule()
  }
  function pulse() {
    if (voice || reduced.matches) return
    pulseAt = win.performance.now()
    settleAt = undefined
    schedule()
  }
  function update(state: ResearchVoiceState | undefined, volume: number) {
    const wasActive = !!voice
    voice = state
    level = Number.isFinite(volume) ? clamp(volume) : 0
    if (reduced.matches) {
      if (frame || !state) reset()
      if (state && paths[0]) paths[0].style.opacity = fixed(.46+.45*level)
      return
    }
    if (state) {
      pulseAt = settleAt = undefined
      schedule()
    } else if (wasActive) {
      settleAt = win.performance.now()
      settlePhase = phase > Math.PI ? phase-turn : phase
      schedule()
    }
  }
  return {pulse,update,dispose:reset}
}
