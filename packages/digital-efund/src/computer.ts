import { recordFlight, type ComputerFlight } from './computer-flight'
import type { Tour } from './camera'
import { desktop } from './desktop'
import css from './computer.css?raw'

export type OfficeStop = { desk: string; view: ReturnType<Tour['bookmark']> }
export type HomeStop = { lot: number; org?: string; focused?: boolean }
export type Stop = { id: string; index: number } & (OfficeStop | HomeStop)
export type Computer = ReturnType<typeof createComputer>

// The sandbox can animate the camera, but the signed-in workspace is owned
// by the host. Authorize the handoff at the original click, before the flight.
export function createComputer(signal: AbortSignal) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const root = document.documentElement
  const shield = document.createElement('dialog')
  shield.id = 'computer-flight'
  shield.setAttribute('aria-label', '正在打开 EWork Odyssey')
  document.body.append(shield)
  let flight: { stop: Stop; recorder: ReturnType<typeof recordFlight>; exit(): void; enter(shot?: ComputerFlight): void; sent: boolean } | undefined
  let timer = 0
  const dismiss = () => {
    if (!flight) return
    const { exit } = flight
    flight = undefined
    window.clearTimeout(timer)
    shield.close()
    delete root.dataset.computer
    exit()
  }
  shield.oncancel = (e) => {
    e.preventDefault()
    if (!flight?.sent) dismiss()
  }
  window.addEventListener(
    'keydown',
    (e) => {
      if (!flight) return
      e.stopImmediatePropagation()
      if (e.key === 'Escape' && !e.isComposing && !flight.sent) {
        e.preventDefault()
        dismiss()
      }
    },
    { signal, capture: true },
  )
  for (const name of ['odyssey:office-session', 'odyssey:computer-cancel', 'odyssey:town-market'])
    window.addEventListener(name, dismiss, { signal })
  signal.addEventListener(
    'abort',
    () => {
      window.clearTimeout(timer)
      shield.remove()
      style.remove()
      delete root.dataset.computer
    },
    { once: true },
  )
  return {
    get current() {
      return flight?.stop
    },
    get ready() {
      return !!flight?.sent
    },
    open(event: MouseEvent, stop: Stop, ratio: number, exit: () => void) {
      if (flight) return false
      const enter = desktop?.computer?.(event, stop, ratio)
      if (!enter) return false
      flight = { stop, enter, exit, recorder: recordFlight(ratio), sent: false }
      root.dataset.computer = 'lot' in stop ? 'home' : 'office'
      shield.showModal()
      return true
    },
    capture(canvas: HTMLCanvasElement) {
      if (!flight || flight.sent || ('desk' in flight.stop) !== (canvas.id === 'view')) return
      flight.recorder.capture(canvas)
    },
    arrived() {
      if (!flight || flight.sent) return
      flight.sent = true
      timer = window.setTimeout(dismiss, 8000)
      const active = flight
      void active.recorder.finish().catch(() => undefined).then(shot => {
        if (active === flight && !signal.aborted) active.enter(shot)
      })
    },
    dismiss,
  }
}
