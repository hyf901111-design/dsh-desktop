import { distance, halfX, halfZ, workEnd, officePlan, type FloorPlan, type Point, type Place } from './layout'

// A 10 cm horizontal navigation grid. The extra cost near obstacles keeps
// paths in the open aisle, while still allowing side access to desk chairs.
const midX = Math.ceil(halfX * 10),
  midZ = Math.ceil(halfZ * 10)
const W = 2 * midX + 1,
  H = midZ + Math.ceil(workEnd * 10) + 1,
  N = W * H
const point = (i: number) => ({ x: ((i % W) - midX) / 10, z: (Math.floor(i / W) - midZ) / 10 })
const index = (x: number, z: number) => (Math.round(z * 10) + midZ) * W + Math.round(x * 10) + midX
const floor = new Float32Array(N)
const margin = 0.271
const A = new Float64Array(N),
  parent = new Int32Array(N),
  seen = new Uint8Array(N)
const price = new Float32Array(N)
const offsets = [1, -1, W, -W, 1 + W, 1 - W, -1 + W, -1 - W]
let prepared: FloorPlan | undefined

function prepare(plan: FloorPlan) {
  const { clearance, places } = plan
  for (let i = 0; i < N; i++) {
    const { x, z } = point(i)
    const gap = (floor[i] = clearance(x, z))
    let other = 8
    for (const p of places) if (!p.seat) other = Math.min(other, Math.hypot(x - p.x, z - p.z))
    price[i] = 1 + 3.8 * Math.max(0, 0.6 - gap) + 6 * Math.max(0, 0.81 - other)
  }
  prepared = plan
}

function closest(p: Point) {
  const i = index(p.x, p.z)
  if ((floor[i] ?? -Infinity) >= margin) return i
  let best = -1, gap = -Infinity
  for (const d of offsets) {
    const other = floor[i + d]
    if (other !== undefined && other > gap) {
      best = i + d
      gap = other
    }
  }
  return best
}
const blend = (a: Point, b: Point, t: number) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })
function clear(a: Point, b: Point, others: Point[], clearance: FloorPlan['clearance']) {
  const n = Math.ceil(distance(a, b) * 19)
  for (let i = 1; i < n; i++) {
    const p = blend(a, b, i / n)
    if ((floor[index(p.x, p.z)] ?? 0) < 0.303 && clearance(p.x, p.z) < margin) return false
    for (const o of others) if ((p.x - o.x) ** 2 + (p.z - o.z) ** 2 < 0.68 ** 2) return false
  }
  return true
}

// Lines of sight remove the jagged grid. Short tangent arcs let a walker
// progressively turn their head and shoulders instead of snapping at corners.
function simplify(list: Point[], others: Point[], clearance: FloorPlan['clearance']) {
  // The search always emits at least the start and end door.
  const steps = [list[0]!]
  for (let i = 0; i < list.length - 1; ) {
    let j = list.length - 1
    while (j > i + 1 && !clear(list[i]!, list[j]!, others, clearance)) j--
    steps.push(list[j]!)
    i = j
  }
  const route = [steps[0]!]
  for (let i = 1; i < steps.length - 1; i++) {
    const p = steps[i]!,
      a = steps[i - 1]!,
      b = steps[i + 1]!
    const d = Math.min(0.33, distance(p, a) * 0.45, distance(p, b) * 0.45)
    if (!d) continue
    const start = blend(p, a, d / distance(p, a)),
      end = blend(p, b, d / distance(p, b))
    const curve = []
    for (let j = 0; j <= 6; j++) {
      const t = j / 6
      curve.push(blend(blend(start, p, t), blend(p, end, t), t))
    }
    if (curve.every((k) => clearance(k.x, k.z) > 0.263)) route.push(...curve)
    else route.push(p)
  }
  route.push(steps.at(-1)!)
  return route
}

export function findPath(start: Place, finish: Place, others: Point[] = [], plan = officePlan) {
  if (prepared !== plan) prepare(plan)
  const origin = closest(start.door),
    target = closest(finish.door)
  if (origin < 0 || target < 0) return undefined
  const blocked = new Uint8Array(N)
  for (const o of others) {
    const c = index(o.x, o.z)
    for (let dx = -7; dx <= 7; dx++)
      for (let dz = -7; dz <= 7; dz++) {
        const i = c + dx + dz * W
        if (distance(point(i), o) < 0.68) blocked[i] = 1
      }
  }
  A.fill(Infinity)
  seen.fill(0)
  const heap: { i: number; key: number }[] = []
  function queue(i: number, cost: number, from: number) {
    A[i] = cost
    parent[i] = from
    const dx = Math.abs((i % W) - (target % W)),
      dz = Math.abs(Math.floor(i / W) - Math.floor(target / W))
    const key = cost + Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)
    let k = heap.length
    while (k > 0 && heap[(k - 1) >> 1]!.key > key) {
      heap[k] = heap[(k - 1) >> 1]!
      k = (k - 1) >> 1
    }
    heap[k] = { i, key }
  }
  queue(origin, 0, -1)
  while (heap.length) {
    const { i } = heap[0]!
    const last = heap.pop()!
    if (heap.length) {
      let a = 0
      while (a * 2 + 1 < heap.length) {
        let b = a * 2 + 1
        if (b + 1 < heap.length && heap[b + 1]!.key < heap[b]!.key) b++
        if (heap[b]!.key >= last.key) break
        heap[a] = heap[b]!
        a = b
      }
      heap[a] = last
    }
    if (seen[i]) continue
    seen[i] = 1
    if (i === target) {
      const line = [finish.door]
      for (let k = parent[i]!; k >= 0 && k !== origin; k = parent[k]!) line.push(point(k))
      line.push(start.door)
      return new Track(simplify(line.reverse(), others, plan.clearance))
    }
    for (let j = 0; j < offsets.length; j++) {
      const n = i + offsets[j]!
      if (n < 0 || n >= N || seen[n] || floor[n]! < margin || blocked[n]) continue
      const cost = A[i]! + price[n]! * (j > 3 ? 1.4142 : 1)
      if (cost < A[n]!) queue(n, cost, i)
    }
  }
  return undefined
}

export class Track {
  length = 0
  points: Point[]
  private chain = [0]
  constructor(points: Point[]) {
    if (!points.length) throw new RangeError('缺少通行路线')
    this.points = points
    for (let i = 1; i < points.length; i++) {
      this.length += distance(points[i]!, points[i - 1]!)
      this.chain.push(this.length)
    }
  }
  at(s: number) {
    if (s <= 0) return this.points[0]!
    if (s >= this.length) return this.points.at(-1)!
    let i = 1
    while (this.chain[i]! < s) i++
    const start = this.chain[i - 1]!
    return blend(this.points[i - 1]!, this.points[i]!, (s - start) / (this.chain[i]! - start))
  }
  heading(s: number) {
    const a = this.at(s - 0.18),
      b = this.at(s + 0.23)
    return Math.atan2(b.x - a.x, b.z - a.z)
  }
}
