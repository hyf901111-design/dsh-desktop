import { framing, type DeskPhoto, type Glass } from './town-computer-film'
import type { ComputerFlight } from '../../../packages/digital-efund/src/computer-flight'

// The photographed casing has an asymmetric chin. Clip the foreground
// around a rounded opening, including where a sibling workspace covers #root.
function opening(win: Window, glass: Glass) {
  const { cx, cy, width, height, radius: r } = glass
  const x = cx - width / 2, y = cy - height / 2, right = x + width, bottom = y + height
  const arc = 'A' + r + ' ' + r + ' 0 0 1 '
  return `path(evenodd, "M0 0H${win.innerWidth}V${win.innerHeight}H0Z` +
    `M${x + r} ${y}H${right - r}${arc}${right} ${y + r}V${bottom - r}${arc}${right - r} ${bottom}` +
    `H${x + r}${arc}${x} ${bottom - r}V${y + r}${arc}${x + r} ${y}Z")`
}

// One bounded backing store, in coordinates relative to the first glass.
// Nested frames scale with that glass, so a resize needs no JPEG re-decode.
export function computerRings(space: HTMLElement) {
  const doc = space.ownerDocument
  const win = doc.defaultView!
  const room = doc.createElement('div')
  room.id = 'town-computer-room'
  const canvas = doc.createElement('canvas')
  canvas.setAttribute('aria-hidden', 'true')
  room.append(canvas)
  const ctx = canvas.getContext('2d')
  const edges: { edge: HTMLElement; shot?: DeskPhoto; glass: Glass }[] = []
  const at = (level: number) => edges[level - 1]?.glass
  const preview = (shot?: DeskPhoto) =>
    framing(win, shot, at(edges.length), space.parentElement!.getBoundingClientRect())

  function position() {
    if (!edges.length || !win.innerWidth || !win.innerHeight) return
    const stage = space.parentElement!.getBoundingClientRect()
    const origin = space.getBoundingClientRect()
    if (!stage.width || !stage.height) return
    for (const [i, item] of edges.entries()) {
      const g = item.glass = framing(win, item.shot, at(i), stage)
      Object.assign(item.edge.style, { left: g.cx - g.width / 2 + 'px', top: g.cy - g.height / 2 + 'px',
        width: g.width + 'px', height: g.height + 'px', borderRadius: g.radius + 'px',
        fontSize: (at(i)?.scale ?? 1) + 'px' })
    }
    const first = edges[0]!.glass
    // Reserve a little more than the photographed surround in each direction.
    const width = first.width / .66, height = first.height / .66
    const sx = canvas.width / width, sy = canvas.height / height
    Object.assign(canvas.style, { left: first.cx + 'px', top: first.cy + 'px',
      width: width + 'px', height: height + 'px' })
    ctx?.setTransform(sx, 0, 0, sy, canvas.width / 2 - first.cx * sx, canvas.height / 2 - first.cy * sy)
    const glass = edges.at(-1)!.glass
    room.style.clipPath = opening(win, glass)
    const style = doc.documentElement.style
    style.setProperty('--town-offset-x', origin.left + glass.cx - win.innerWidth / 2 + 'px')
    style.setProperty('--town-offset-y', origin.top + glass.cy - win.innerHeight / 2 + 'px')
    style.setProperty('--town-scale', String(glass.scale))
    style.setProperty('--town-screen-x', (win.innerWidth - glass.width) / 2 + 'px')
    style.setProperty('--town-screen-y', (win.innerHeight - glass.height) / 2 + 'px')
  }

  function show(level: number, shot?: ComputerFlight, image?: HTMLCanvasElement) {
    if (!edges.length) {
      const scale = Math.min(1.5, Math.max(1, win.devicePixelRatio))
      canvas.width = Math.round(1440 * scale)
      canvas.height = Math.round(900 * scale)
      win.addEventListener('resize', position)
    }
    const push = level > edges.length
    if (push) {
      const edge = doc.createElement('div')
      edge.dataset.townMonitor = String(level)
      if (shot?.bezel) edge.dataset.bezel = JSON.stringify(shot.bezel)
      // Keep geometry only. The film history owns the compressed images.
      const geometry = shot && { aspect: shot.aspect, ratio: shot.ratio, bezel: shot.bezel }
      edges.push({ edge, shot: geometry, glass: preview(geometry) })
      room.append(edge)
    }
    while (edges.length > level) edges.pop()?.edge.remove()
    position()
    const glass = edges.at(-1)!.glass
    if (push && ctx && image?.width) {
      const parent = at(level - 1)
      ctx.save()
      if (parent) {
        ctx.beginPath()
        ctx.roundRect(parent.cx - parent.width / 2, parent.cy - parent.height / 2,
          parent.width, parent.height, parent.radius)
        ctx.clip()
      }
      ctx.drawImage(image, glass.cx - glass.photoWidth / 2, glass.cy - glass.photoHeight / 2,
        glass.photoWidth, glass.photoHeight)
      ctx.restore()
    }
    ctx?.clearRect(glass.cx - glass.width / 2, glass.cy - glass.height / 2, glass.width, glass.height)
  }

  function clear() {
    win.removeEventListener('resize', position)
    for (const { edge } of edges) edge.remove()
    edges.length = 0
    canvas.width = canvas.height = 1
    for (const key of ['--town-scale', '--town-offset-x', '--town-offset-y', '--town-screen-x', '--town-screen-y'])
      doc.documentElement.style.removeProperty(key)
  }
  return { room, at, preview, show, clear }
}
