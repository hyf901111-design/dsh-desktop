import type { Monitor } from './kit'

type Point = { x: number; y: number }
export type MonitorOutline = {
  left: number
  top: number
  width: number
  height: number
  depth: number
  points: Point[]
}

function cross(a: Point, b: Point, x: number, y: number) {
  return (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)
}

// The casing is convex. Its projected hull follows the rounded front,
// back and side edges even when the camera moves past the screen.
export function projectMonitor(screen: Monitor, projection: Monitor['matrix'], w: number, h: number): MonitorOutline | undefined {
  const vertices = screen.bezel.map(p => p.clone().applyMatrix4(projection))
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const p of vertices) {
    if (!(Math.abs(p.z) <= 1)) return
    p.x = (1 + p.x) * w / 2
    p.y = (1 - p.y) * h / 2
    left = Math.min(left, p.x)
    top = Math.min(top, p.y)
    right = Math.max(right, p.x)
    bottom = Math.max(bottom, p.y)
  }
  if (right <= 0 || left >= w || bottom <= 0 || top >= h) return
  vertices.sort((a, b) => a.x - b.x || a.y - b.y)
  const points: Point[] = []
  function append(p: Point, start: number) {
    while (points.length >= start + 2 && cross(points.at(-2)!, points.at(-1)!, p.x, p.y) <= 0) points.pop()
    points.push(p)
  }
  for (const p of vertices) append(p, 0)
  const start = points.length - 1
  for (let i = vertices.length - 2; i >= 0; i--) append(vertices[i]!, start)
  points.pop()
  if (points.length < 3) return
  // Keep the glass centre in the same clip space as the avatar hit test.
  const clip = projection.clone().multiply(screen.matrix).elements
  const depth = clip[14] / clip[15]
  return { left, top, width: right - left, height: bottom - top, depth, points }
}

export function insideMonitor({ left, top, width, height, points }: MonitorOutline, x: number, y: number) {
  if (x < left || x > left + width || y < top || y > top + height) return false
  let previous = points.at(-1)!
  for (const p of points) {
    if (cross(previous, p, x, y) < 0) return false
    previous = p
  }
  return true
}

export function placeMonitor(button: HTMLButtonElement, outline?: MonitorOutline) {
  button.hidden = !outline
  if (!outline) return
  const { left, top, width, height, points } = outline
  Object.assign(button.style, {
    left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px',
  })
  if (!button.firstElementChild)
    button.innerHTML = '<svg aria-hidden="true" focusable="false"><polygon/></svg>'
  button.firstElementChild!.firstElementChild!.setAttribute(
    'points', points.map(p => (p.x - left).toFixed(3) + ',' + (p.y - top).toFixed(3)).join(' '),
  )
}
