import { depth, place, plan, project } from './community'
import { emergence, fountainTitle, jet } from './fountain'
import { fountainFlight, type MapView, type StreetFrame } from './town-camera'
import { townCloseButton } from './town-board'

// The small map shares its silhouette with the baked sculpture. Only the
// glints move here. The detailed view uses the real water and the park lens.
export function createTownFountain(
  map: HTMLElement,
  near: HTMLElement,
  reduced: MediaQueryList,
  signal: AbortSignal,
  view: () => MapView,
  showStreet: (frame?: StreetFrame, time?: number) => void,
) {
  const { x, z, turn } = plan.fountain
  const at = project(x, z, 1.67)
  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'town-fountain'
  button.setAttribute('aria-label', fountainTitle)
  button.setAttribute('aria-haspopup', 'dialog')
  button.style.width = (6.48 / plan.width) * 100 + '%'
  button.style.zIndex = String(depth(project(x, z, 0.2).y))
  place(button, at.x, at.y)
  const path = Array.from({ length: 25 }, (_, i) => {
    const p = jet(emergence + (1 - emergence) * (i / 24))
    const q = project(x + p.z * Math.sin(turn), z + p.z * Math.cos(turn), p.y)
    return (i ? 'L' : 'M') + (q.x - at.x).toFixed(3) + ',' + (q.y - at.y).toFixed(3)
  }).join('')
  button.innerHTML = '<svg viewBox="-3.24 -3.24 6.48 6.48" aria-hidden="true"><path d="' + path + '"/></svg>'
  map.insertBefore(button, near)
  const modal = document.createElement('dialog')
  modal.id = 'town-fountain-view'
  modal.setAttribute('aria-label', fountainTitle + '近景')
  const close = townCloseButton()
  modal.append(close)
  document.body.append(modal)
  let phase = 0,
    frame = 0,
    leaving = false,
    last = 0,
    time = 0,
    orbit = 0
  let drag: { id: number; start: number; yaw: number } | undefined
  function pose() {
    if (!modal.open || !view().unit) return
    const shot = fountainFlight(phase, view(), orbit)
    showStreet(shot, time)
    modal.style.setProperty('--approach', String(shot.approach))
    modal.toggleAttribute('data-ready', phase === 1 && !leaving)
  }
  function reset() {
    cancelAnimationFrame(frame)
    if (!modal.open) return
    drag = undefined
    phase = orbit = time = 0
    showStreet()
    modal.close()
  }
  function tick(now: number) {
    frame = 0
    if (!modal.open || document.hidden) return
    const dt = Math.min(64, Math.max(0, now - last))
    if (phase === 1 && !leaving && dt < 32 && !reduced.matches) {
      frame = requestAnimationFrame(tick)
      return
    }
    last = now
    if (!reduced.matches) time += dt / 1000
    phase = reduced.matches ? Number(!leaving) : Math.max(0, Math.min(1, phase + dt / (leaving ? -890 : 1190)))
    if (!phase && leaving) return reset()
    pose()
    if (!reduced.matches) frame = requestAnimationFrame(tick)
  }
  function run() {
    cancelAnimationFrame(frame)
    last = performance.now()
    tick(last)
  }
  function retreat() {
    if (leaving || !modal.open) return
    leaving = true
    drag = undefined
    run()
  }
  close.onclick = retreat
  modal.oncancel = (e) => {
    e.preventDefault()
    retreat()
  }
  modal.onpointerdown = (e) => {
    if (e.target !== modal || !e.isPrimary || e.button || phase < 1 || leaving) return
    modal.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, start: e.clientX, yaw: orbit }
  }
  modal.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return
    orbit = Math.min(0.86, Math.max(-0.64, drag.yaw + ((drag.start - e.clientX) * 2.6) / view().w))
    if (reduced.matches) pose()
  }
  modal.onpointerup =
    modal.onpointercancel =
    modal.onlostpointercapture =
      () => {
        drag = undefined
      }
  document.addEventListener('visibilitychange', run, { signal })
  reduced.addEventListener('change', run, { signal })
  window.addEventListener('odyssey:office-session', reset, { signal })
  signal.addEventListener(
    'abort',
    () => {
      reset()
      modal.remove()
    },
    { once: true },
  )
  return {
    button,
    pose,
    hide: reset,
    get active() {
      return modal.open
    },
    open() {
      if (modal.open || signal.aborted) return
      leaving = false
      modal.showModal()
      modal.focus({ preventScroll: true })
      run()
    },
  }
}
