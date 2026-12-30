import { framing } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'

// Keep every surrounding desk in one bounded, transparent canvas. A push
// paints only the previous glass, a pop just clears it. No live scenes or
// per-level decoded photos are retained. The same fractions of the window
// are reserved for each ring at every window size.
export function computerRings(space: HTMLElement) {
  const doc = space.ownerDocument
  const win = doc.defaultView!
  const room = doc.createElement('div')
  room.id = 'town-computer-room'
  const canvas = doc.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  room.append(canvas)
  const ctx = canvas.getContext('2d')
  const edges: HTMLElement[] = []
  const reference = { innerWidth: 1440, innerHeight: 900 }
  const inset = (1 - framing(reference).scale) * 50 + '%'

  function position() {
    const glass = framing(win, undefined, edges.length)
    const style = doc.documentElement.style
    const origin = space.getBoundingClientRect()
    style.setProperty('--town-offset-x', origin.left + 'px')
    style.setProperty('--town-offset-y', origin.top + 'px')
    style.setProperty('--town-scale', String(glass.scale))
    style.setProperty('--town-screen-x', glass.x + 'px')
    style.setProperty('--town-screen-y', glass.y + 'px')
  }

  function show(level: number, shot?: ComputerFlight, image?: HTMLCanvasElement) {
    if (!edges.length) {
      const scale = Math.min(1.5, Math.max(1, win.devicePixelRatio))
      canvas.width = Math.round(reference.innerWidth * scale)
      canvas.height = Math.round(reference.innerHeight * scale)
      ctx?.setTransform(scale, 0, 0, scale, 0, 0)
      win.addEventListener('resize', position)
    }
    const glass = framing(reference, shot, level)
    if (level > edges.length) {
      const parent = framing(reference, undefined, level - 1)
      ctx?.save()
      if (ctx && image?.width) {
        ctx.beginPath()
        ctx.rect(parent.x, parent.y, parent.width, parent.height)
        ctx.clip()
        ctx.drawImage(image, (reference.innerWidth - glass.photoWidth) / 2,
          (reference.innerHeight - glass.photoHeight) / 2, glass.photoWidth, glass.photoHeight)
      }
      ctx?.restore()
      const edge = doc.createElement('div')
      edge.dataset.townMonitor = String(level)
      // Scale the whole rim so its corner radius, outline and shadow
      // shrink together with the scene instead of staying five pixels thick.
      edge.style.scale = String(parent.scale)
      edges.push(edge)
      room.append(edge)
    }
    while (edges.length > level) edges.pop()?.remove()
    ctx?.clearRect(glass.x, glass.y, glass.width, glass.height)
    position()
  }

  function clear() {
    win.removeEventListener('resize', position)
    for (const edge of edges) edge.remove()
    edges.length = 0
    canvas.width = canvas.height = 1
    for (const key of ['--town-scale', '--town-offset-x', '--town-offset-y', '--town-screen-x', '--town-screen-y'])
      doc.documentElement.style.removeProperty(key)
  }
  return { room, inset, show, clear }
}
