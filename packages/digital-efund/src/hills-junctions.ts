import { distance, yardDepth, yardWidth, type Plot, type Point } from './hills-plan'

type Avenue = { points: Point[]; radius: number }
type Bank = { point: Point; half: number }
type Survey = { paths: Point[][]; plots: Plot[]; avenues: number }
export const streetRadius = 3.31

// Project onto the centreline, not its individual samples. On a shallow
// approach the closest station can otherwise sit on the wrong side of a bend.
function avenueAt(p: Point, walks: Avenue[]) {
  let gap = Infinity
  let axis = p,
    width = 0
  for (const { points, radius } of walks) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!
      const x = b.x - a.x,
        z = b.z - a.z
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * x + (p.z - a.z) * z) / (x * x + z * z || 1)))
      const q = { x: a.x + x * t, z: a.z + z * t }
      const signed = distance(p, q) - radius
      if (signed < gap) {
        gap = signed
        axis = q
        width = radius
      }
    }
  }
  return { axis, gap, width }
}

export function plotGap(p: Point, plot: Plot) {
  const x = p.x - plot.x,
    z = p.z - plot.z
  const c = Math.cos(plot.yaw),
    s = Math.sin(plot.yaw)
  return Math.hypot(
    Math.max(0, Math.abs(x * c - z * s) - yardWidth / 2),
    Math.max(0, Math.abs(z * c + x * s) - yardDepth / 2),
  )
}

function direction(a: Point, b: Point) {
  const d = distance(a, b) || 1
  return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }
}
function along(a: Point, u: Point, d: number) {
  return { x: a.x + u.x * d, z: a.z + u.z * d }
}
function mix(a: Point, b: Point, t: number) {
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
}

// Streets are surveyed through the last front door. Adapt only the public
// right of way at each end. Never change a parcel, a gate or its address.
export function streetEnds(survey: Survey, walks: Avenue[], banks: Bank[]) {
  const { plots, avenues } = survey
  const courts: (Point & { radius: number })[] = []
  const entries: { index: number; side: number }[] = []
  const clear = (p: Point) => {
    let radius = Infinity
    for (const plot of plots) radius = Math.min(radius, plotGap(p, plot) - 0.36)
    for (const row of banks) radius = Math.min(radius, distance(p, row.point) - row.half * 1.11 - 0.6)
    return radius
  }

  // Work outwards in both directions. Skip internal T and L junctions.
  function finish(points: Point[], index: number, side: number) {
    const p = points.at(-1)!
    if (survey.paths.some((path, j) => j !== index && path.some((q) => distance(q, p) < 2.5))) return
    const { axis, gap } = avenueAt(p, walks)
    if (gap <= 0) {
      while (points.length > 2 && avenueAt(points.at(-1)!, walks).gap < -2.65) points.pop()
      entries.push({ index, side })
      return
    }
    const outward = direction(points.at(-2)!, p)
    const normal = direction(p, axis)
    const dot = normal.x * outward.x + normal.z * outward.z
    // An oblique lane near a boulevard turns in to meet the traffic at
    // right angles. Keep the last bend clear of both the river and gardens.
    if (gap < 15 && dot >= 0) {
      let j = points.length - 1
      while (j > 1 && distance(p, points[j]!) < 8.6) j--
      const start = points[j]!
      const lead = along(start, direction(points[j - 1]!, start), distance(start, p) * 0.87)
      const forward = { x: outward.x - dot * normal.x, z: outward.z - dot * normal.z }
      const aim = along(p, forward, Math.min(2.25, gap * 0.5))
      const end = along(aim, normal, gap + 3.35)
      const length = Math.ceil((distance(start, p) + gap + 3.1) / 0.36)
      const approach: Point[] = []
      for (let i = 1; i <= length; i++) {
        const t = i / length
        const a = mix(start, lead, t),
          b = mix(lead, aim, t),
          c = mix(aim, end, t)
        approach.push(mix(mix(a, b, t), mix(b, c, t), t))
      }
      if (approach.every((q) => clear(q) >= streetRadius)) {
        points.splice(j + 1, points.length, ...approach)
        entries.push({ index, side })
        return
      }
    }

    // A planted turning head is sized by the *edges* of the nearest plots,
    // even if the development is empty. Keep its island past the final drive.
    let center = p,
      radius = clear(p)
    for (let d = 0.5; d <= 4; d += 0.5) {
      const q = along(p, outward, d)
      const available = clear(q)
      if (available < streetRadius) break
      if (available > radius || available >= 5.8) {
        center = q
        radius = available
      }
      if (available >= 5.8) break
    }
    if (center !== p) points.push(center)
    courts.push({ ...center, radius: Math.min(radius, 5.8) })
  }

  const paths = survey.paths.map((route, i) => {
    if (i >= avenues) return route
    const points = route.slice().reverse()
    finish(points, i, 1)
    points.reverse()
    finish(points, i, -1)
    return points
  })
  const nearCourt = (p: Point, margin: number) => courts.some((q) => distance(p, q) < q.radius + margin)
  const corners = curbReturns(paths, entries, walks, avenues, plots)
  return { paths, courts, entries, nearCourt, corners }
}
export type StreetEnds = ReturnType<typeof streetEnds>

export const boulevardSidewalk = (radius: number) => Math.min(1.63, 0.84 + radius * 0.078)
export const laneWidth = (connector: boolean) => (connector ? 1.63 : 2.18)
type Arm = { dir: Point; width: number; sidewalk: number }
type Corner = { inside: Point[]; outside: Point[]; base: Point }

function curbReturns(
  paths: Point[][],
  entries: { index: number; side: number }[],
  walks: Avenue[],
  avenues: number,
  plots: Plot[],
) {
  const corners: Corner[] = []
  // The kerb on each arm has a different offset. Join the two tangent
  // lines with a short quadratic return, then offset it for the footway.
  function corner(p: Point, a: Arm, b: Arm) {
    const u = a.dir,
      v = b.dir
    const cross = u.x * v.z - u.z * v.x
    const dot = u.x * v.x + u.z * v.z
    if (cross < 0.35 || dot > 0.77) return
    const edge = (w: number, d: number) => along(along(p, u, (d + w * dot) / cross), { x: -u.z, z: u.x }, w)
    const bend = edge(a.width - 0.09, b.width - 0.09)
    const outer = edge(a.width + a.sidewalk, b.width + b.sidewalk)
    const radius = Math.min(4.3, (3.12 * (1 + dot)) / cross)
    const curve = (start: Point, control: Point, end: Point) =>
      Array.from({ length: 11 }, (_, i) => {
        const t = i / 10
        return mix(mix(start, control, t), mix(control, end, t), t)
      })
    function tangent(dir: Point) {
      const run = (outer.x - bend.x) * dir.x + (outer.z - bend.z) * dir.z
      return along(outer, dir, Math.max(0.3, radius - run))
    }
    const outside = curve(tangent(u), outer, tangent(v))
    if (plots.some((plot) => outside.some((q) => plotGap(q, plot) < 0.12))) return
    const inside = curve(along(bend, u, radius), bend, along(bend, v, radius))
    corners.push({ inside, outside, base: edge(a.width - 0.65, b.width - 0.65) })
  }

  // The shared spline knots are stable through zoom and level changes.
  // Sample the approach several metres from the intersection to suppress
  // jitter from short segments. Stop short of a new, invented fourth arm.
  const nodes = new Map<string, { p: Point; routes: [number, number][] }>()
  paths.forEach((path, index) =>
    path.forEach((p, i) => {
      const key = Math.round(p.x * 100) + '/' + Math.round(p.z * 100)
      let node = nodes.get(key)
      if (!node) nodes.set(key, (node = { p, routes: [] }))
      node.routes.push([index, i])
    }),
  )
  function arm(index: number, start: number, side: number): Arm | undefined {
    const path = paths[index]!
    const q = path[start]!
    let j = start
    while (path[j + side] && distance(q, path[j]!) < 3.8) j += side
    if (distance(q, path[j]!) < 2.3) return
    return { dir: direction(q, path[j]!), width: laneWidth(index >= avenues), sidewalk: 1.13 }
  }
  for (const { p, routes } of nodes.values()) {
    if (routes.length < 2) continue
    const arms: Arm[] = []
    for (const [index, i] of routes)
      for (const sign of [-1, 1]) {
        const branch = arm(index, i, sign)
        if (branch) arms.push(branch)
      }
    arms.sort((a, b) => Math.atan2(a.dir.z, a.dir.x) - Math.atan2(b.dir.z, b.dir.x))
    arms.forEach((a, i) => corner(p, a, arms[(i + 1) % arms.length]!))
  }
  // For broad roads use their near kerb as the intersection datum.
  for (const { index, side } of entries) {
    const route = paths[index]!
    const start = side > 0 ? 0 : route.length - 1
    for (let i = start; route[i + side]; i += side) {
      const p = route[i]!
      const { axis, gap, width } = avenueAt(p, walks)
      const sidewalk = boulevardSidewalk(width)
      const remaining = gap + sidewalk - 0.28
      if (remaining < 0) continue
      const inward = direction(p, axis)
      const branch = arm(index, i, side)
      if (!branch) break
      const curb = along(p, inward, remaining)
      corner(curb, { dir: { x: -inward.z, z: inward.x }, width: 0, sidewalk }, branch)
      corner(curb, branch, { dir: { x: inward.z, z: -inward.x }, width: 0, sidewalk })
      break
    }
  }
  return corners
}
