import { framing } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'

// Keep every surrounding desk in one bounded, transparent canvas. A push
// paints only the previous glass, a pop just clears it. No live scenes or
// per-level decoded photos are retained. Use the largest first-level margins
// as the reference, then crop the outside edges in small windows.
export function computerRings(doc: Document) {
  const win = doc.defaultView!
  const room = doc.createElement('div')
  room.id = 'town-computer-room'
  const canvas = doc.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  room.append(canvas)
  const ctx = canvas.getContext('2d')
  const edges: HTMLElement[] = []
  const reference = { innerWidth: 1440, innerHeight: 900 }
  const first = framing(reference)

  function position() {
    const outer = framing(win)
    const glass = framing(win, undefined, edges.length)
    const style = doc.documentElement.style
    style.setProperty('--town-screen-x', glass.x + 'px')
    style.setProperty('--town-screen-y', glass.y + 'px')
    style.setProperty('--town-rim-y', outer.y + 'px')
    canvas.style.width = outer.width * reference.innerWidth / first.width + 'px'
    canvas.style.height = outer.height * reference.innerHeight / first.height + 'px'
    edges.forEach((edge, i) => {
      const rect = framing(win, undefined, i + 1)
      edge.style.inset = rect.y + 'px ' + rect.x + 'px'
    })
  }

  function show(level: number, shot?: ComputerFlight, image?: HTMLImageElement) {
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
      if (ctx && image?.naturalWidth) {
        ctx.beginPath()
        ctx.rect(parent.x, parent.y, parent.width, parent.height)
        ctx.clip()
        ctx.drawImage(image, (reference.innerWidth - glass.photoWidth) / 2,
          (reference.innerHeight - glass.photoHeight) / 2, glass.photoWidth, glass.photoHeight)
      }
      ctx?.restore()
      const edge = doc.createElement('div')
      edge.dataset.townMonitor = String(level)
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
    for (const key of ['--town-screen-x', '--town-screen-y', '--town-rim-y'])
      doc.documentElement.style.removeProperty(key)
  }
  return { room, show, clear }
}
