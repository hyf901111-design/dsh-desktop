import { shortcuts } from './visit'
import { clamp, type Tour } from './camera'

export function bind(
  canvas: HTMLCanvasElement,
  tour: Tour,
  togglePause: () => void,
  pick: (x: number, y: number, select: boolean, tap?: PointerEvent) => boolean,
  signal: AbortSignal,
) {
  type Pt = { x: number; y: number }
  const fingers = new Map<number, Pt>()
  let pan = false,
    tap: Pt | null = null,
    dragged = false
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (fingers.size >= 2 || e.button > 2) return
      canvas.setPointerCapture(e.pointerId)
      if (!fingers.size) pan = e.button !== 0 || e.shiftKey
      tap = fingers.size || pan ? null : { x: e.clientX, y: e.clientY }
      dragged = false
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      canvas.focus({ preventScroll: true })
    },
    { signal },
  )
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const last = fingers.get(e.pointerId)
      if (!last) {
        if (e.pointerType === 'mouse') canvas.style.cursor = pick(e.clientX, e.clientY, false) ? 'pointer' : 'grab'
        return
      }
      if (tap && !dragged && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 5) return
      dragged = true
      canvas.style.cursor = 'grabbing'
      pick(-1, -1, false)
      const next = { x: e.clientX, y: e.clientY }
      const dx = next.x - last.x,
        dy = next.y - last.y
      fingers.set(e.pointerId, next)
      if (fingers.size === 2) {
        const other = [...fingers.values()].find((v) => v !== next)!
        const before = Math.hypot(last.x - other.x, last.y - other.y),
          now = Math.hypot(next.x - other.x, next.y - other.y)
        if (!tour.following) tour.pan(dx * 0.5, dy * 0.5)
        if (Math.min(before, now) > 22) {
          const angle =
            Math.atan2(next.y - other.y, next.x - other.x) - Math.atan2(last.y - other.y, last.x - other.x)
          tour.zoom(now / before, (next.x + other.x) * 0.5, (next.y + other.y) * 0.5, 0)
          tour.orbit(Math.atan2(Math.sin(angle), Math.cos(angle)))
        }
      } else if (pan) tour.pan(dx, dy)
      else tour.orbit(-dx * 0.0067, dy * 0.0055)
    },
    { signal },
  )
  canvas.addEventListener('pointerleave', () => pick(-1, -1, false), { signal })
  const release = (event: PointerEvent) => {
    if (!fingers.delete(event.pointerId)) return
    canvas.style.cursor = ''
    if (
      tap &&
      !dragged &&
      event.type === 'pointerup' &&
      !fingers.size &&
      Math.hypot(tap.x - event.clientX, tap.y - event.clientY) < 6
    )
      pick(tap.x, tap.y, true, event)
    tap = null
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(name, release, { signal })
  window.addEventListener('blur', () => fingers.clear(), { signal })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), { signal })
  canvas.addEventListener(
    'dblclick',
    (e) => {
      if (!tour.visit.anchored && !pick(e.clientX, e.clientY, false)) tour.go('all')
    },
    { signal },
  )
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      pick(-1, -1, false)
      const delta = clamp(e.deltaY * (e.deltaMode ? 24 : 1), -256, 256)
      tour.zoom(Math.exp(-delta * (e.ctrlKey ? 0.008 : 0.00188)), e.clientX, e.clientY, 87)
    },
    { signal, passive: false },
  )
  window.addEventListener('keyup', (e) => tour.visit.key(e.key.toLowerCase(), false), { signal })
  window.addEventListener('blur', () => tour.visit.stop(), { signal })
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.defaultPrevented || tour.visit.anchored ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement && e.target.closest('input,textarea,button,dialog,[contenteditable]'))
      )
        return
      const key = e.key.toLowerCase()
      if (/[1-9]/.test(key) && key.length === 1) {
        tour.see(shortcuts[Number(key) - 1])
        e.preventDefault()
        return
      }
      if (tour.visit.active && ['w', 'a', 's', 'd'].includes(key)) {
        tour.visit.key(key, true)
        if (!e.repeat) tour.orbit(0)
        e.preventDefault()
        return
      }
      switch (key) {
        case 'f':
          if (tour.visit.active) tour.back()
          else tour.see('welcome')
          break
        case '0':
          tour.go('all')
          break
        case 'arrowleft':
          tour.orbit(-0.16, 0, 120)
          break
        case 'arrowright':
          tour.orbit(0.16, 0, 120)
          break
        case 'arrowup':
          tour.orbit(0, 0.072, 120)
          break
        case 'arrowdown':
          tour.orbit(0, -0.072, 120)
          break
        case '+':
        case '=':
          tour.zoom(1.23)
          break
        case '-':
        case '_':
          tour.zoom(1 / 1.23)
          break
        case ' ':
          if (!e.repeat) togglePause()
          break
        case 'escape':
          tour.back()
          break
        case 'home':
          tour.go('all')
          break
        default:
          return
      }
      e.preventDefault()
    },
    { signal },
  )
}
