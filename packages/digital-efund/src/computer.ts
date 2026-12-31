import { recordFlight, type ComputerFlight, type ParkPhoto } from './computer-flight'
import type { MonitorOutline } from './monitor-outline'
import type { Tour } from './camera'
import { desktop } from './desktop'
import { deskLabel } from '../tools/seating.mjs'
import css from './computer.css?raw'

export type OfficeStop = { desk: string; view: ReturnType<Tour['bookmark']>; park?: ParkPhoto }
export type HomeStop = { lot: number; org?: string; focused?: boolean; studioAgent?: string }
export type Stop = { id: string; index: number } & (OfficeStop | HomeStop)
export type Computer = ReturnType<typeof createComputer>

// With reduced motion the desk JPEG and the scenery PNG can finish on
// consecutive tasks. Share the final encode's time budget with the scenery.
async function readBackdrop(snapshot: Promise<ParkPhoto | undefined>) {
  let timer: number | undefined
  try {
    return await Promise.race([
      snapshot,
      new Promise<undefined>(resolve => { timer = window.setTimeout(() => resolve(undefined), 16) }),
    ])
  } finally {
    window.clearTimeout(timer)
  }
}

function english() {
  const root = document.documentElement
  return /^en(?:-|$)/i.test(root.dataset.odysseyLocale || root.lang)
}

export function labelComputer(button: HTMLButtonElement, owner = button.dataset.screenOwner) {
  const en = english()
  const desk = button.dataset.desk
  if (owner !== undefined && owner !== button.dataset.screenOwner) button.dataset.screenOwner = owner
  // The projected label already acts as a tooltip. A native title would
  // show up a second time over the monitor on a stationary pointer.
  const action = en ? 'Observe screen' : '观察屏幕'
  button.dataset.screenAction = action
  const name = owner && owner + (en ? '’s computer' : '的电脑')
  const seat = desk && (en && desk === 'director' ? 'Private office' : deskLabel(desk))
  button.setAttribute('aria-label', [action, name, seat].filter(Boolean).join(' · '))
}

// The sandbox can animate the camera, but the signed-in workspace is owned
// by the host. Authorize the handoff at the original click, before the flight.
export function createComputer(signal: AbortSignal) {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)
  const root = document.documentElement
  const shield = document.createElement('dialog')
  shield.id = 'computer-flight'
  function localize() {
    shield.setAttribute('aria-label', english() ? 'Opening EWork Odyssey' : '正在打开 EWork Odyssey')
    for (const button of document.querySelectorAll<HTMLButtonElement>('#office-computers button, #hills-view button[data-computer]'))
      labelComputer(button)
  }
  localize()
  const locale = new MutationObserver(localize)
  locale.observe(root, { attributes: true, attributeFilter: ['lang', 'data-odyssey-locale'] })
  document.body.append(shield)
  let flight: { stop: Stop; recorder: ReturnType<typeof recordFlight>; exit(): void; enter(shot?: ComputerFlight): void; sent: boolean; park?: Promise<ParkPhoto | undefined> } | undefined
  let timer = 0
  const dismiss = () => {
    if (!flight) return
    const { exit } = flight
    flight.recorder.release()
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
      flight?.recorder.release()
      flight = undefined
      locale.disconnect()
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
      flight = { stop, enter, exit, recorder: recordFlight(ratio, desktop?.screenScale), sent: false }
      root.dataset.computer = 'lot' in stop ? 'home' : 'office'
      shield.showModal()
      return true
    },
    capture(canvas: HTMLCanvasElement) {
      if (!flight || flight.sent || ('desk' in flight.stop) !== (canvas.id === 'view')) return
      flight.recorder.capture(canvas)
    },
    rememberPark(snapshot: Promise<ParkPhoto | undefined>) {
      const pending = snapshot.catch(() => undefined)
      if (flight && !flight.sent) flight.park = pending
    },
    arrived(outline?: MonitorOutline) {
      if (!flight || flight.sent) return
      flight.sent = true
      timer = window.setTimeout(dismiss, 8000)
      const active = flight
      const background = active.park && readBackdrop(active.park)
      void Promise.all([active.recorder.finish(outline).catch(() => undefined), background]).then(([shot, park]) => {
        if (active !== flight || signal.aborted) return
        if (shot && park) shot.park = park
        active.enter(shot)
      })
    },
    dismiss,
  }
}
