import { plan } from './community'
import { streetYaw } from './hills-survey'
import { streetEnds, laneWidth, boulevardSidewalk, type StreetEnds } from './hills-junctions'
import { parkSurroundings } from './hills-trails'
import { areaRiver, southRiver } from './hills-river'
import { marketForecourt } from './hills-market-garden'
import * as T from 'three'
import {
  type Point,
  type Plot,
  distance,
  groundHeight,
  hillside,
  plotFor,
  siteBoundary,
  residentialAreas,
  workshopSite,
  avenueCount,
  firstCrossing,
} from './hills-plan'
import {
  entrance,
  promenade,
  greenways,
  canopyLimit,
  valley,
  throughWoods,
  townPoint,
  inOrchard,
  type Lens,
} from './hills-overview'
import { Avenue, type Builder, streetFinishes } from './hills-kit'
import { cypress, garden, gardenFromAbove, jacaranda, lantern, palm, shell } from './hills-villas'
import { homeDesign, houseZ } from './home-design'
import { PI, sides, random, TAU } from './kit'
import type { Resident } from './resident'

const { sin, cos, abs, min, max } = Math
const grass = 0x96b66b,
  stone = 0xd7cbb3,
  walk = 0xc7b99c
const pavement = 0x929188
const streetCrown = 0.103
const boulevardCrown = 0.096
const paint = 0xcac8ac

// Section in metres, from centre line to verge. Use the same kerb, asphalt
// and paving on every street, including the cut ends and rounded corners.
// A broad road needs more samples across its width to follow the riverbank.
type Band = [number, number, number]
function paving(width: number, crown: number, edge: number, rim: number, sidewalk = 1.13) {
  const half: Band[] = []
  const n = Math.ceil(width / 2.2)
  for (let i = 0; i <= n; i++) {
    const t = i / n
    half.push([t * width, crown + (edge - crown) * t, pavement])
  }
  half.push([width + 0.05, rim, stone], [width + 0.177, rim - 0.001, walk], [width + sidewalk, rim - 0.002, walk])
  // Each strip takes its colour from its left boundary.
  const left = half.slice(1).map<Band>(([w, y], j) => [-w, y, half[j]![2]])
  return { section: [...left.reverse(), ...half], end: half }
}

type River = ReturnType<typeof southRiver>
const gardenWalks = greenways.map(throughWoods)

function terrainBuffer(night: boolean, level: typeof groundHeight) {
  const positions: number[] = [],
    colors: number[] = [],
    faces: number[] = []
  const tint = new T.Color()
  function push(x: number, z: number, dy: number, color: number, light = 1, lawn = 0, verge = 0) {
    positions.push(x, level(x, z) + dy, z)
    tint
      .setHex(color)
      .multiplyScalar(light * (night && (color === pavement || color === stone || color === walk) ? 0.71 : 1))
    colors.push(tint.r * (1 - 0.247 * lawn + 0.316 * verge), tint.g, tint.b * (1 - 0.115 * lawn - 0.163 * verge))
  }
  function quad(start: number, step: number) {
    faces.push(start, start + step, start + 1, start + 1, start + step, start + step + 1)
  }
  function finish(indices = faces) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    return geometry
  }
  return { positions, faces, push, quad, finish }
}

// A sealed, continuous surface, including out past the last row of plots.
// Sample the exact slope changes so the drives and the verges don't flicker.
type LocalStreets = (typeof residentialAreas)[number] &
  ReturnType<typeof parkSurroundings> &
  ReturnType<typeof areaRiver>

// A return through a computer starts in a cutaway. Terrain only receives
// shadows, so we need the part under the camera, not the distant valley.
const roomRadius = 72

function countryside(
  night: boolean,
  river: River | undefined,
  residents: Plot[],
  roads: StreetEnds,
  local?: LocalStreets,
  room?: Point,
) {
  const mains = local?.avenues ?? avenueCount
  const lots: Point[] = local ? residents : [...residents, workshopSite, firstCrossing]
  const frontages = residents.map((p) => p.gate)
  if (!local) frontages.push(firstCrossing)
  const { positions, faces, push, quad, finish } = terrainBuffer(night, local?.level ?? groundHeight)
  const xs = [-1200, -510, -310, ...Array.from({ length: 153 }, (_, i) => -228 + 3 * i), 310, 510, 1200, -35, 35]
  const zs = [-1200, -500, -280, ...Array.from({ length: 133 }, (_, i) => -198 + 3 * i), 280, 500, 1200, -19]
  xs.sort((a, b) => a - b)
  zs.sort((a, b) => a - b)
  // Preserve one extra quad outside each edge for vertex normals. Advance
  // the seed even over skipped vertices so lawn and flowers stay identical.
  function extent(axis: number[], center: number) {
    if (!room) return [0, axis.length - 1] as const
    const start = axis.findIndex((value) => value >= center - roomRadius)
    const end = axis.findIndex((value) => value > center + roomRadius)
    return [max(0, start - 2), end < 0 ? axis.length - 1 : min(axis.length - 1, end + 1)] as const
  }
  const [left, right] = extent(xs, room?.x ?? 0)
  const [top, bottom] = extent(zs, room?.z ?? 0)
  const stride = right - left + 1
  const rng = random(224)
  for (const [j, z] of zs.entries()) {
    const rowLots = lots.filter((p) => abs(z - p.z) < 19)
    const rowFronts = frontages.filter((p) => abs(z - p.z) < 11)
    for (const [i, x] of xs.entries()) {
      const variation = rng()
      if (i < left || i > right || j < top || j > bottom) continue
      if (i > left && j > top) quad(positions.length / 3 - 1 - stride, stride)
      const light = 0.87 + 0.107 * cos(z * 0.16 + x * 0.13) + 0.065 * sin(x * 0.4 - z * 0.11) + 0.083 * variation
      // Join adjoining gardens with soft patches of grass. Do not paint
      // road markings, curbs or empty lots onto the overview.
      let radius = 19 * 19
      for (const p of rowLots) {
        const dx = x - p.x,
          dz = z - p.z
        if (abs(dx) < 19) radius = min(radius, dx * dx + dz * dz)
      }
      const garden = 1 - T.MathUtils.smoothstep(radius, 55, 361)
      let front = 0
      for (const p of rowFronts) {
        const dx = x - p.x,
          dz = z - p.z
        if (abs(dx) < 20) front = max(front, 1 - T.MathUtils.smoothstep((dx * dx) / 400 + (dz * dz) / 121, 0, 1))
      }
      const color = abs(x) + abs(z) > 260 ? (night ? 0x2f4f4c : 0x719666) : night ? 0x344b3f : grass
      push(x, z, 0, color, light * (1 - 0.169 * garden + 0.129 * front), garden, front)
    }
  }

  // Retain all crossing segments (even with both ends outside), plus their
  // neighbours for smooth normals. Use original indices for curves and flares.
  function ribbon(points: Point[], radius: number) {
    if (!room) return [0, points.length - 1] as const
    const r = roomRadius + radius
    let start = points.length,
      end = -1
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!,
        b = points[i]!
      if (
        max(a.x, b.x) < room.x - r || min(a.x, b.x) > room.x + r ||
        max(a.z, b.z) < room.z - r || min(a.z, b.z) > room.z + r
      ) continue
      start = min(start, max(0, i - 2))
      end = min(points.length - 1, i + 1)
    }
    return [start, end] as const
  }

  // Use one ribbon per route. Curb stones, concrete strips and the driving
  // surface share vertices all the way around the bend.
  function strip(points: Point[], segments: [number, number, number][], flare = 0) {
    const bands = segments.length * 2 - 2
    const [start, end] = ribbon(points, max(...segments.map(([w]) => abs(w))) * (1 + flare))
    for (let i = start; i <= end; i++) {
      const p = points[i]!
      const a = points[i - 1] ?? p
      const b = points[i + 1] ?? p
      const cross = (1 + flare * Math.min(1, i / 37) ** 2) / (distance(a, b) || 1)
      const dx = (b.z - a.z) * cross,
        dz = (a.x - b.x) * cross
      for (let j = 1; j < segments.length; j++) {
        const [w0, y0, c] = segments[j - 1]!
        const [w1, y1] = segments[j]!
        if (i > start) quad(positions.length / 3 - bands, bands)
        push(p.x + w0 * dx, p.z + w0 * dz, y0, c)
        push(p.x + w1 * dx, p.z + w1 * dz, y1, c)
      }
    }
  }
  function roundedEnd(end: Point, prev: Point, steps: [number, number, number][]) {
    const angle = Math.atan2(end.z - prev.z, end.x - prev.x)
    for (let i = 1; i < steps.length; i++) {
      const [a, inner, color] = steps[i - 1]!,
        [b, outer] = steps[i]!
      for (let n = 0; n <= 16; n++) {
        const theta = angle + PI * (n / 16 - 0.5)
        if (n) quad(positions.length / 3 - 2, 2)
        push(end.x + a * cos(theta), end.z + a * sin(theta), inner, color)
        push(end.x + b * cos(theta), end.z + b * sin(theta), outer, color)
      }
    }
  }
  const streetsStart = faces.length
  if (local) {
    for (const { points, radius: r } of local.walks) {
      // Preserve the surveyed outside edge. Keep the road above every
      // joining pavement and below the river, even where two roads meet.
      const sidewalk = boulevardSidewalk(r)
      const road = paving(r + 0.28 - sidewalk, boulevardCrown, 0.091, 0.063, sidewalk)
      roundedEnd(points[0]!, points[1]!, road.end)
      roundedEnd(points.at(-1)!, points.at(-2)!, road.end)
      strip(points, road.section)
    }
  }
  for (const [i, points] of roads.paths.entries()) {
    // Asphalt always covers intersecting sidewalks. Keep the same section on
    // the southern streets, including the short links between adjacent rows.
    const lift = i < mains ? i * 0.001 : 0.005
    const road = paving(laneWidth(i >= mains), streetCrown + lift, 0.097 + lift, 0.076 + lift)
    strip(points, road.section)
  }
  for (const { inside, outside, base } of roads.corners) {
    const start = positions.length / 3
    push(base.x, base.z, 0.101, pavement)
    for (const [i, p] of inside.entries()) {
      const edge = outside[i]!
      const j = positions.length / 3
      if (i) {
        faces.push(start, j - 3, j)
        quad(j - 2, 3)
      }
      push(p.x, p.z, 0.105, pavement)
      push(p.x, p.z, 0.087, walk)
      push(edge.x, edge.z, 0.084, walk)
    }
  }
  for (const p of roads.courts) {
    const apron = paving(p.radius - 0.94, 0.114, 0.108, 0.086, 0.94)
    for (const sign of sides) roundedEnd(p, { x: p.x - sign, z: p.z }, apron.end)
  }
  if (river) {
    // The orchard walks widen as they merge with the two park paths.
    for (const path of gardenWalks)
      strip(
        path,
        [
          [-2.45, 0.093, stone],
          [-2.23, 0.098, walk],
          [0, 0.094, walk],
          [2.23, 0.098, stone],
          [2.45, 0.093, stone],
        ],
        1.57,
      )
  }
  const water = local ?? river
  if (water) {
    const border: [number, number][] = [
      [-1.11, night ? 0x293c2e : 0x89ae66],
      [-1.025, night ? 0x625836 : 0xd8bd82],
      [-1, night ? 0x1b495c : 0x72c4b1],
      [-0.84, night ? 0x1b4160 : 0x4db5ba],
      [-0.52, night ? 0x17365d : 0x4ba5b1],
      [0.52, night ? 0x17365d : 0x469fac],
      [0.84, night ? 0x1b4160 : 0x4db5ba],
      [1, night ? 0x1b495c : 0x72c4b1],
      [1.025, night ? 0x625836 : 0xd8bd82],
      [1.11, night ? 0x293c2e : 0x89ae66],
    ]
    const [start, end] = ribbon(
      water.rows.map((row) => row.point),
      max(...water.rows.map((row) => row.half)) * 1.11,
    )
    for (let i = start; i <= end; i++) {
      const { left, right } = water.rows[i]!
      for (const [j, [v, col]] of border.entries()) {
        if (i > start && j) quad(positions.length / 3 - 1 - border.length, border.length)
        const t = (1 + v) / 2
        push(left.x + (right.x - left.x) * t, left.z + (right.z - left.z) * t, 0.129, col)
      }
    }
  }
  if (river) {
    const crossing: [number, number, number][] = [
      [-2.59, 0.088, stone],
      [0, 0.092, walk],
      [2.59, 0.088, stone],
    ]
    strip(river.farWalk, crossing)
    strip(river.drive, [
      [-2.03, 0.081, stone],
      [-1.78, 0.083, 0xf2cf94],
      [1.78, 0.083, stone],
      [2.03, 0.081, stone],
    ])
  }
  const streetsEnd = faces.length
  if (river) {
    strip(river.walk.slice(2), [
      [-1.78, 0.078, stone],
      [-1.47, 0.08, 0xf2cf94],
      [1.47, 0.08, stone],
      [1.78, 0.078, stone],
    ])
    strip(
      Array.from({ length: 21 }, (_, i) => {
        const t = i / 20
        return { x: workshopSite.x + 0.36 * t, z: workshopSite.z - (4.49 + 4.04 * t) }
      }),
      [
        [-1.25, 0.091, walk],
        [-1.079, 0.093, stone],
        [1.079, 0.093, walk],
        [1.25, 0.091, walk],
      ],
    )
  }
  const approachEnd = faces.length
  // Staggered dashes of grass and flower petals soften the broad meadows.
  // Keep the small triangles in the terrain buffer, below every road surface.
  for (let i = 0; i < 16200; i++) {
    const x = rng() * 435 - 212,
      z = rng() * 375 - 190
    const w = 0.048 + rng() * 0.193
    const color = night ? (rng() < 0.5 ? 0x3d574b : 0x5d806a) : rng() < 0.5 ? 0x779451 : 0x9dbd78
    if (room && (abs(x - room.x) > roomRadius + 1 || abs(z - room.z) > roomRadius + 1)) continue
    const n = positions.length / 3
    push(x - w, z, 0.016, color)
    push(x + w, z - 0.06, 0.017, color)
    push(x + 0.015, z + w * 0.715, 0.021, color)
    faces.push(n, n + 2, n + 1)
  }
  // In the overview the baked grass already contains the town's trees,
  // lamp posts and paths. Draw only contact shadows and the approach
  // to the market over it. Never wash the park out with a second lawn.
  const geometry = finish()
  geometry.addGroup(0, streetsStart, 0)
  geometry.addGroup(streetsEnd, approachEnd - streetsEnd, 1)
  return geometry
}

// Taller pines and broad crowns carry the silhouette of the park through
// gaps between the last homes. Stagger trunks so there is no tree wall.
// The valley and park share five-lobed broadleaf crowns, poplars, and
// three tiers of pine branches. Neighbouring trees form a grove, rather
// than one marker at each vacant address.
function gardenTree(k: Builder, h: number, kind: number, r: () => number) {
  const cool = k.night
  const leaf = cool
    ? [0x253f37, 0x34503d, 0x405a3b, 0x294941, 0x32553f]
    : [0x528353, 0x5b9058, 0x82a355, 0x477964, 0x70a052]
  const color = r() < 0.051 ? (cool ? 0x74563a : 0xf1a34e) : leaf[Math.floor(r() * leaf.length)]!
  k.shade(0, 0.104, 0, h * 0.79, h * 0.64)
  k.post(0, h * 0.27, 0, h * 0.045, h * 0.54, 0x745341)
  if (kind > 0.8) {
    for (let j = 0; j < 3; j++) {
      const radius = h * (0.263 - 0.04 * j)
      k.shape(
        'pine',
        0,
        h * (0.473 + 0.185 * j),
        0,
        radius,
        h * 0.52,
        radius,
        (cool ? [0x12313a, 0x174036, 0x2c544c] : [0x245c53, 0x347967, 0x519672])[j]!,
      )
    }
  } else {
    const radius = kind > 0.66 ? 0.16 : 0.29,
      height = kind > 0.66 ? 0.403 : 0.28
    const tint = new T.Color(color)
    for (let i = 0; i < 5; i++) {
      const a = i * 2.4,
        d = i === 4 ? 0 : h * radius * 0.48
      const size = (i === 4 ? 0.86 : 0.65 + r() * 0.13) * h
      const y = h * ((kind > 0.66 ? 0.56 : 0.58) + (i === 4 ? 0.19 : 0.06 * r()))
      const branch = k.at(sin(a) * d, y, cos(a) * d, a, 1, 0, r() * 0.31)
      branch.shape(
        i % 2 ? 'ball' : 'crown',
        0,
        0,
        0,
        size * radius,
        size * height,
        size * radius,
        tint
          .clone()
          .multiplyScalar(i === 4 ? 1.22 : i % 2 ? 0.99 : 0.8)
          .getHex(),
      )
    }
  }
  if (r() < 0.24) k.orb(0.16 * h, 0.097 * h, 0.12 * h, 0.16 * h, 0.15 * h, 0.16 * h, color)
}

// Leave space not only for the roots, but for the silhouette seen from
// the oblique street camera. The same viewpoint is used at every zoom.
function siteClearance(plots: Plot[]) {
  const level = plots[0]?.level ?? groundHeight
  const siteEdges = plots.map((p) => {
    const points = siteBoundary(p).map((v) => townPoint(v))
    return points.map((a, i) => [a, points[(i + 1) % points.length]!] as const)
  })
  return function clearOfSites(x: number, z: number, height: number, radius: number) {
    const base = townPoint({ x, z, y: level(x, z) })
    const r = radius * valley.scale
    const top = base.y - height * valley.scale
    for (const edges of siteEdges) {
      if (Math.abs(base.x - edges[0]![0].x) > r + 17 * valley.scale) continue
      let upper = Infinity,
        lower = -Infinity
      for (const [a, b] of edges) {
        if (max(a.x, b.x) < base.x - r || min(a.x, b.x) > base.x + r) continue
        const dx = b.x - a.x
        const at = (edge: number) => (dx === 0 ? a.y : a.y + (b.y - a.y) * max(0, min(1, (edge - a.x) / dx)))
        const y1 = at(base.x - r),
          y2 = dx === 0 ? b.y : at(base.x + r)
        upper = min(upper, y1, y2)
        lower = max(lower, y1, y2)
      }
      if (top <= lower && base.y + r * 0.5 >= upper) return false
    }
    return true
  }
}
const clearOfSites = siteClearance(hillside.plots)
function nearSample(p: Point, path: readonly Point[], radius: number, step = 1) {
  for (let i = 0; i < path.length; i += step) {
    const q = path[i]!
    if (abs(p.x - q.x) < radius && abs(p.z - q.z) < radius && distance(p, q) < radius) return true
  }
  return false
}

// For each planting candidate only test the road samples whose clearance
// extends into its row. The final distance and boundary test are unchanged.
function roadside(river: River) {
  const rows = new Map<number, { p: Point; r: number }[]>()
  function add(p: Point, r: number) {
    const entry = { p, r }
    for (let i = Math.floor((p.z - r) / 8); i <= Math.floor((p.z + r) / 8); i++) {
      let row = rows.get(i)
      if (!row) rows.set(i, (row = []))
      row.push(entry)
    }
  }
  for (const path of gardenWalks) path.forEach((p, i) => add(p, 4.1 + min(1, i / 37) ** 2 * 4.45))
  for (const path of hillside.paths) for (const p of path) add(p, 5.6)
  for (const p of river.walk) add(p, 3.9)
  for (const p of river.farWalk) add(p, 5.2)
  return (p: Point) => {
    const row = rows.get(Math.floor(p.z / 8))
    return (
      row?.some(({ p: q, r }) => abs(q.x - p.x) < r && distance(q, p) < r) ||
      river.nearDiner(p, 3.8) ||
      river.wet(p, 3.5)
    )
  }
}

// The broad public walks are quiet, planted boulevards at street level.
// Keep the centre clear where another trail, a bridge or a driveway joins.
function avenueGardens(k: Builder, local: LocalStreets, roads: StreetEnds, clear: ReturnType<typeof siteClearance>) {
  const { level, walks } = local
  const { paths } = roads
  // Repeat the market crossing at each real entrance. The crossing
  // follows the slope of the feeder and sits beyond the main road's kerb.
  for (const { index, side } of roads.entries) {
    const feeder = paths[index]!
    const start = side > 0 ? 0 : feeder.length - 1
    for (let i = start; feeder[i + side]; i += side) {
      const p = feeder[i]!,
        next = feeder[i + side]!
      if (local.reserved(p, 2.25)) continue
      if (paths.some((path, j) => j !== index && nearSample(p, path, 4.75))) break
      const bearing = Math.atan2(next.x - p.x, next.z - p.z)
      for (let stripe = -3; stripe <= 3; stripe++) {
        const x = p.x + stripe * 0.53 * cos(bearing)
        const z = p.z - stripe * 0.53 * sin(bearing)
        const grade = level(x - sin(bearing), z - cos(bearing)) - level(x + sin(bearing), z + cos(bearing))
        k.at(x, level(x, z) + streetCrown + 0.013, z, bearing, 1, Math.atan2(grade, 2)).box(
          0,
          0,
          0,
          0.255,
          0.012,
          1.56,
          paint,
        )
      }
      break
    }
  }
  for (const walk of walks) {
    const { points, radius } = walk
    let length = 0,
      markings = 0,
      section = 0
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i]!,
        a = points[i - 1]!
      const step = distance(a, p)
      length += step
      markings += step
      const island = length >= 18
      const dash = markings >= 5.64
      if (!island && !dash) continue
      if (island) length = 0
      if (dash) markings = 0
      if (
        Math.abs(p.x) > 212 ||
        Math.abs(p.z) > 212 ||
        distance(p, points.at(-1)!) < 5 ||
        walks.some((w) => w !== walk && nearSample(p, w.points, w.radius + 5)) ||
        paths.some((path) => nearSample(p, path, 9)) ||
        local.rows.some((row) => Math.abs(p.z - row.point.z) < row.half + 19 && distance(p, row.point) < row.half + 19)
      )
        continue
      const direction = Math.atan2(p.x - a.x, p.z - a.z)
      // Follow both grades along the divided carriageway. Place dashes on
      // the surface, so they don't disappear or float on a banked bend.
      if (dash && radius > 5.65) {
        for (const s of sides) {
          const offset = radius * 0.51 * s
          const x = p.x + offset * cos(direction)
          const z = p.z - offset * sin(direction)
          const slope = level(x - sin(direction), z - cos(direction)) - level(x + sin(direction), z + cos(direction))
          k.at(x, level(x, z) + boulevardCrown + 0.012, z, direction, 1, Math.atan2(slope, 2)).box(
            0,
            0,
            0,
            0.105,
            0.012,
            1.47,
            paint,
          )
        }
      }
      if (!island || !clear(p.x, p.z, 4.9, 1.8) || distance(p, points.at(-1)!) < 12) continue
      const at = k.at(
        p.x,
        level(p.x, p.z) + 0.115,
        p.z,
        direction,
        1,
        Math.atan2(level(a.x, a.z) - level(p.x, p.z), distance(a, p)),
      )
      const bed = min(2.51, radius * 0.3)
      at.box(0, 0, 0, bed + 0.35, 0.32, 7.7, stone)
      at.box(0, 0.17, 0, bed, 0.066, 7.39, 0x697e45)
      for (const s of sides) {
        for (let i = 0; i < 4; i++)
          at.orb(0.16 * s, 0.49, s * (1 + i * 0.705), bed * 0.44, 0.57 - i * 0.027, 0.8, i % 2 ? 0x59834a : 0x719254)
        at.box(0, 0.207, 3.7 * s, bed, 0.09, 0.155, 0xbba280)
      }
      if (section++ % 2) {
        cypress(at, 4.14)
        at.light(0.48, 0.22, 1.13, 4, 6, 0xffda9f)
      } else {
        lantern(at, 4.05)
        at.light(0, 0.34, 0, 13.2, 10.2, 0xffc879)
      }
    }
  }
}

function landscape(
  b: Builder,
  beyond: Builder,
  groves: Point[],
  lens: Lens,
  occupied: Set<Plot>,
  river: River | undefined,
  limit: ReturnType<typeof canopyLimit>,
  roads: StreetEnds,
  local?: LocalStreets,
) {
  const level = local?.level ?? groundHeight
  const { paths, nearCourt } = roads
  const { plots } = local ?? hillside
  const clear = local ? siteClearance(local.plots) : clearOfSites
  const r = random(local ? -local.area.page * 353 : 527)
  const trees: Point[] = []
  const lamps: Point[] = []
  for (const p of roads.courts) {
    // Keep a low, lit centre clear of the turning lane and house sightlines.
    const r = p.radius * 0.19
    const island = beyond.at(p.x, level(p.x, p.z) + 0.108, p.z)
    island.shape('disc', 0, 0.094, 0, r + 0.18, 0.205, r + 0.18, stone)
    island.shape('disc', 0, 0.198, 0, r, 0.026, r, 0x538359)
    for (let i = 0; i < 6; i++) {
      const a = (i * PI) / 3
      island.orb(r * cos(a) * 0.59, 0.38, r * sin(a) * 0.59, 0.49, 0.52, 0.49, i % 2 ? 0x568554 : 0x65984f)
    }
    lantern(island, 3.35)
    island.light(0, 0.35, 0, 7.15, 7.15, 0xffdfab)
  }
  for (const [index, route] of paths.entries()) {
    // Median studs and pairs of short curb cuts at the mouths of the lanes.
    let next = 0
    for (let i = 1; i < route.length; i++) {
      const p = route[i]!,
        a = route[i - 1]!
      next += distance(a, p)
      if (next < 5.64 || abs(p.x) > 245) continue
      next = 0
      if (nearCourt(p, 1.8) || paths.some((path, k) => k !== index && nearSample(p, path, 6.32))) continue
      if (local ? local.reserved(p, 5) : distance(p, firstCrossing) < 5.5) continue
      const y = level(p.x, p.z)
      const angle = Math.atan2(p.x - a.x, p.z - a.z)
      const slope = Math.atan2(level(a.x, a.z) - y, distance(a, p))
      beyond.at(p.x, y + streetCrown + 0.013, p.z, angle, 1, slope).box(0, 0, 0, 0.095, 0.012, 1.26, paint)
    }
    let spent = 0
    for (const [i, p] of route.entries()) {
      if (!i || abs(p.x) > 243) continue
      const a = route[i - 1]!
      const delta = distance(a, p)
      spent += delta
      if (spent < 16.5 + r() * 2.1) continue
      spent = 0
      const j = (i + index) % 2 === 0 ? 1 : -1
      const x = p.x + ((j * (p.z - a.z)) / delta) * 3.97,
        z = p.z - ((j * (p.x - a.x)) / delta) * 3.97
      if (nearCourt({ x, z }, 1.15) || roads.corners.some((c) => c.outside.some((q) => distance(q, { x, z }) < 1.4)))
        continue
      if (!local && (promenade.some((t) => distance({ x, z }, t) < 4) || distance({ x, z }, workshopSite) < 10.6))
        continue
      if (local && (local.reserved({ x, z }, 1) || !clear(x, z, 3.7, 0.51))) continue
      if (plots.some((lot) => distance({ x, z }, lot.gate) < 3.35 || distance({ x, z }, lot) < 8.15)) continue
      if (paths.some((path, k) => k !== index && nearSample({ x, z }, path, 4.1))) continue
      const side = beyond.at(x, level(x, z) + 0.009, z)
      lamps.push({ x, z })
      lantern(side, 3.7)
      side.light(0, 0.4, 0, 6.68, 6.45)
      if (r() > 0.5) side.orb(0.5, 0.31, 0, 0.87, 0.56, 0.68, 0x488251)
    }
  }

  if (local) {
    avenueGardens(beyond, local, roads, clear)
    // A loose woodland edge frames each street. Test projected crowns,
    // not just trunk positions, against every future front garden.
    const plant = (x: number, z: number, h: number, kind: number) => {
      const spot = { x, z }
      if (
        nearCourt(spot, h * 0.43) ||
        local.reserved(spot, h * 0.4) ||
        plots.some((p) => distance(p, spot) < 9.6) ||
        lamps.some((p) => distance(p, spot) < 3.9) ||
        trees.some((p) => distance(p, spot) < 4.75) ||
        paths.some((path) => nearSample(spot, path, 6, 4))
      )
        return
      const height = limit(x, z, h)
      if (height < 1.65 || !clear(x, z, height * 1.13, height * 0.37)) return
      const bed = b.at(x, level(x, z), z)
      trees.push(spot)
      if (kind < 0.12) jacaranda(bed, height, true)
      else if (kind < 0.21) cypress(bed, height)
      else gardenTree(bed, height, kind, r)
    }
    for (let i = 0; i < 1270; i++) {
      const t = i < 540 ? 103 : 198
      plant((r() * 2 - 1) * t, (r() * 2 - 1) * t, 3.1 + 4.9 * r(), r())
    }
    for (const p of local.plots) {
      const spot = { x: p.x + cos(p.yaw) * 7.95 + sin(p.yaw) * 6.82, z: p.z - sin(p.yaw) * 7.95 + cos(p.yaw) * 6.82 }
      if (
        nearCourt(spot, 1.25) ||
        roads.corners.some((c) => c.outside.some((q) => distance(q, spot) < 0.97)) ||
        local.reserved(spot, 1.25) ||
        !clear(spot.x, spot.z, 1.3, 0.71) ||
        lamps.some((a) => distance(a, spot) < 2.9) ||
        paths.some((path) => nearSample(spot, path, 4.31, 3))
      )
        continue
      const patch = b.at(spot.x, level(spot.x, spot.z), spot.z, p.yaw)
      patch.orb(0, 0.38, 0, 1.018, 0.84, 1.02, 0x507447)
      patch.orb(-0.17, 0.74, 0.28, 0.38, 0.25, 0.29, r() < 0.5 ? 0xfbceb2 : 0xf6d775)
    }
    return
  }
  if (!river) return
  // Pools of light along the occupied footways. Keep them clear of
  // driveways, intersections and the approaches to the public buildings.
  for (const lot of hillside.plots) {
    if (lot.lot % 2) continue
    const x = lot.gate.x - 3.95 * sin(lot.yaw) + 4.62 * cos(lot.yaw)
    const z = lot.gate.z - 3.95 * cos(lot.yaw) - 4.62 * sin(lot.yaw)
    const at = { x, z }
    if (
      nearCourt(at, 1) ||
      lamps.some((p) => distance(p, at) < 12.9) ||
      distance(at, firstCrossing) < 4.7 ||
      distance(at, workshopSite) < 10.6 ||
      hillside.paths.slice(avenueCount).some((path) => nearSample(at, path, 4.37))
    )
      continue
    lamps.push(at)
    const light = (occupied.has(lot) && lot.lot % 4 !== 0 ? b : beyond).at(x, groundHeight(x, z), z, lot.yaw)
    lantern(light, 3.61)
    light.light(0, 0.23, 0.54, 7.51, 7.39, 0xffdb9d)
    for (let i = 0; i < 3; i++) light.orb(0.5 * i - 0.6, 0.281, -0.41, 0.385, 0.372, 0.31, 0x588357)
  }
  // Keep planting in the greenways and outside the surveyed ground,
  // including the future yards of residents who have not moved in yet.
  // Keep the survey and each crown on independent seeds. A moved house
  // may clear its own sight line, without reshuffling the rest of the park.
  const isRoad = roadside(river)
  const position = random(527)
  for (let i = 0; i < 2770; i++) {
    const x = position() * 474 - 228,
      z = position() * 397 - 193
    if (
      nearSample({ x, z }, lamps, 3.9) ||
      (abs(x) < 12 && abs(z) < 8) ||
      distance({ x, z }, entrance) < 8.4 ||
      distance({ x, z }, workshopSite) < 10.6 ||
      isRoad({ x, z }) ||
      nearSample({ x, z }, hillside.plots, 9.79) ||
      nearSample({ x, z }, trees, 3.89)
    )
      continue
    const r = random(2009 + i * 80747)
    trees.push({ x, z })
    const yaw = r() * TAU
    const choice = r()
    const height = 2.65 + r() * 3.9
    // Carry small stands of trees through the zoom, including the two
    // ends of the orchard paths and the open green. Leave the
    // outer ring to the park's own trees and keep the river clear.
    const grove = sin(x * 0.103 + z * 0.12) + 0.65 * cos(x * 0.22 - z * 0.04)
    const edge = min(1, max(0, (abs(x) - 83) / 57, (abs(z) - 58) / 42))
    const parkTree = inOrchard(x, z, lens)
    const lawn = abs(x) < 30 && abs(z) < 17
    const natural = (lawn ? 6.04 : 7.33) + edge * 3.44 + r() * 3.37
    const crown = limit(x, z, natural)
    const lasting =
      crown >= 4.1 &&
      parkTree &&
      (lawn || choice < 0.39 + 0.22 * grove) &&
      !groves.some((p) => distance({ x, z }, p) < 7.3) &&
      !hillside.plots.some((lot) => distance({ x, z }, lot) < 10.6)
    const tall = lasting || (edge > 0.12 && choice < 0.27 + 0.12 * grove)
    const size = lasting ? crown : tall ? natural : height
    if (!clearOfSites(x, z, size * 1.15, max(2.1, size * 0.39))) continue
    const tree = (lasting ? b : beyond).at(x, groundHeight(x, z), z, yaw)
    if (tall) {
      if (lasting) groves.push({ x, z })
      gardenTree(tree, lasting ? crown : natural, r(), r)
    } else if (choice < 0.124) palm(tree, height, r() * TAU)
    else if (choice < 0.27) jacaranda(tree, height, r() > 0.62)
    else if (choice < 0.53) cypress(tree, height * 0.804)
    else {
      tree.post(0, height * 0.26, 0, 0.18, height * 0.52, 0x71573f)
      tree.orb(0, height * 0.635, 0, height * 0.426, height * 0.477, height * 0.41, choice < 0.75 ? 0x508349 : 0x527640)
      tree.orb(0.54, height * 0.519, 1.18, height * 0.24, height * 0.221, height * 0.308, 0x7b9c50)
      tree.shade(0, 0.035, 0, height * 1.23, height * 0.814)
    }
    if (r() < 0.36) {
      for (let j = 0; j < 4; j++)
        tree.orb(j * 0.43 - 1.35, 0.345 + r() * 0.18, 1.207, 0.54, 0.64, 0.64, j % 2 ? 0x427850 : 0x809451)
      for (let j = 0; j < 6; j++)
        tree.orb(j * 0.25 - 1.168, 0.89 + r() * 0.21, 1.385, 0.13, 0.177, 0.14, j % 2 ? 0xffb288 : 0xf6eb9a)
    }
  }
  // Public groves around the footbridge, meadow and the two orchard walks.
  // They are landmarks in both views, even before the first home is built.
  const pockets = [
    [7, 76, 7.8],
    [7, 66, 5.4],
    [53, 84, 6.41],
    [67, 41, 6.6],
    [67, 32, 4.4],
    [65, 7, 7.35],
    [60, -10, 6.7],
    [42, 15, 5.6],
    [28, -3, 7.6],
    [14, -13, 4.9],
    [-15, -12, 6.4],
    [-5, -16, 4.5],
    [-22, 4, 7.35],
    [-41, 44, 5.3],
    [-53, 46, 7.7],
    [-56, 31, 5.45],
    [-57, 22, 4.24],
    [-61, 6, 4.3],
    [-87, -12, 6.4],
    [-24, -37, 7],
  ] as const
  const canopy = random(294)
  for (const [x, z, h] of pockets) {
    const at = { x, z }
    if (
      !inOrchard(x, z, lens) ||
      isRoad(at) ||
      limit(x, z, h) < h ||
      trees.some((p) => distance(at, p) < 4.15) ||
      !clearOfSites(x, z, h * 1.15, max(1.8, h * 0.4))
    )
      continue
    groves.push(at)
    const bed = b.at(x, groundHeight(x, z), z, canopy() * TAU)
    gardenTree(bed, h, canopy(), canopy)
    bed.orb(0.63, 0.38, 0.66, 0.75, 0.49, 0.71, 0x58805a)
    if (h > 6.5) {
      bed.post(-1.16, 0.54, 0.37, 0.1, 1.08, 0x494943)
      bed.shape('post', -1.16, 1.05, 0.37, 0.132, 0.32, 0.132, b.night ? 0xffe1aa : 0xe2dcca, 'light')
      bed.light(-1.16, 0.17, 0.37, 7.6, 6.9, 0xffdc9a)
    }
  }
  // Follow the inside and outside verges with interrupted runs of
  // Californian fan palms, blue flowering trees and trimmed shrubs.
  for (const route of hillside.paths.slice(0, avenueCount)) {
    let total = 0
    for (const [i, p] of route.entries()) {
      if (!i) continue
      const prev = route[i - 1]!
      const length = distance(p, prev)
      total += length
      if (total < 9.6) continue
      total = 0
      const side = i % 2 === 0 ? 1 : -1
      const x = p.x + (side * 4.7 * (p.z - prev.z)) / length,
        z = p.z - (side * 4.7 * (p.x - prev.x)) / length
      if (
        nearCourt({ x, z }, 2.6) ||
        distance({ x, z }, workshopSite) < 10.6 ||
        promenade.some((t) => distance({ x, z }, t) < 4.3) ||
        hillside.plots.some((lot) => distance(lot, { x, z }) < 8.95 || distance(lot.gate, { x, z }) < 6.11) ||
        hillside.paths.slice(avenueCount).some((path) => nearSample({ x, z }, path, 5.1))
      )
        continue
      if (!clearOfSites(x, z, 8.7, 2.12)) continue
      const tree = beyond.at(x, groundHeight(x, z), z, Math.atan2(p.x - prev.x, p.z - prev.z))
      if (r() > 0.288) palm(tree, r() * 2.5 + 5.51, r() * TAU)
      else jacaranda(tree, 3.87, true)
      for (let j = -3; j <= 3; j++) tree.orb(0, 0.392, j * 0.556, 0.668, 0.429 + r() * 0.324, 0.69, 0x508450)
    }
  }
  for (const walk of greenways) {
    for (const i of [6, 18, 33]) {
      const p = walk[i]!,
        v = walk[i + 1]!
      const angle = Math.atan2(v.x - p.x, v.z - p.z)
      const sign = i === 18 ? -1 : 1
      const shift = sign * (3.1 + 4.2 * (i / 37) ** 2)
      const x = p.x + shift * cos(angle),
        z = p.z - shift * sin(angle)
      const side = beyond.at(x, groundHeight(x, z) + 0.035, z, angle)
      lantern(side, 4.35)
      side.light(-sign * 1.4, 0.28, 0, 10.32, 10.35, 0xffdf9c)
      for (const j of [-1, 1]) side.orb(0.4 * sign, 0.52, j * 1.06, 0.86, 0.61, 0.77, 0x416243)
    }
  }
  for (const i of [25, 34]) {
    const p = river.walk[i]!,
      next = river.walk[i + 1]!
    const sign = i % 3 === 1 ? -1 : 1
    const angle = Math.atan2(next.x - p.x, next.z - p.z)
    const side = (i > 29 ? beyond : b).at(p.x, groundHeight(p.x, p.z), p.z, angle).at(2.32 * sign, 0.08, 0)
    lantern(side, 3.27)
    side.light(-sign, 0.03, 0, 6.95, 7.36, 0xffde92)
    cypress(side.at(1.55 * sign, 0, -1.4), 3.91)
    for (let j = 1; j <= 3; j++) side.orb(0.55 * sign, 0.41, j * 0.68, 0.67, 0.72, 0.67, 0x51794d)
  }
  // Match the south path with a planted pedestrian crossing beside the market.
  const crossing = b.at(firstCrossing.x + 0.78, 0.077, firstCrossing.z, -0.083)
  // A small paved apron at the end of the walk, below the road surface.
  crossing.shape('disc', 0, -0.052, 2.51, 2.36, 0.043, 2.38, walk)
  crossing.shape('disc', 0, -0.034, 2.51, 2.08, 0.021, 2.1, stone)
  const stripes = beyond.at(firstCrossing.x + 0.78, 0.118, firstCrossing.z, -0.083)
  for (let i = -3; i <= 3; i++) stripes.box(0, 0, i * 0.57, 3.67, 0.012, 0.308, 0xe8e1ce)
  for (const side of sides) {
    const verge = crossing.at(side * 3.26, 0, 4.519)
    lantern(verge, 3.14)
    verge.light(0, 0.046, 0, 7.66, 7.6, 0xffdd98)
    for (let i = 0; i <= 10; i++) {
      const a = i / 10
      const green = crossing.at(1.2 * a + side * (3.78 + 1.47 * sin(a * PI)), 0.092, 5.07 + a * 7.33)
      green.orb(0, 0.275, 0, 0.714, 0.49 + 0.13 * sin(a * 4), 0.64, i % 3 ? 0x527949 : 0x60873a)
      if (i % 3 === 1) green.orb(0.15, 0.733, 0.12, 0.18, 0.143, 0.19, i % 2 ? 0xffe6af : 0xf9a19b)
    }
    const row = b.at(entrance.x, 0.04, entrance.z, entrance.yaw).at(side < 0 ? -4.43 : 5.42, 0, 0.41)
    palm(row, 4.26 + side * 0.25, 0.77)
    row.light(0, 0.137, 0, 4.27, 5.32, 0xffdfa9)
    for (let i = 0; i < 4; i++) row.orb(0.061, 0.318, i * 0.88 - 0.95, 0.67, 0.492, 0.63, 0x689151)
  }
  const yard = b.at(workshopSite.x, 0, workshopSite.z, workshopSite.yaw)
  marketForecourt(yard)
}

export const terrace = (p: Plot) => {
  const level = p.level ?? groundHeight
  const y = level(p.x, p.z)
  // The highest of the four corners determines the grade of this specific plot.
  let top = y
  for (const a of sides)
    for (const b of sides) {
      top = max(
        top,
        level(p.x + 6.1 * (a * cos(p.yaw) + b * sin(p.yaw)), p.z + 6.1 * (b * cos(p.yaw) - a * sin(p.yaw))),
      )
    }
  return top + 0.125
}

export function pathsToDoors(k: Builder, p: Plot) {
  const run = distance(p, p.gate) - 6 - 3
  const rise = (p.level ?? groundHeight)(p.gate.x, p.gate.z) + 0.079 - terrace(p)
  k.light(0, rise + 0.128, 6 + run, 5.1, 4.36, 0xffce91)
  const count = max(3, Math.ceil(abs(rise) / 0.19), Math.ceil(run / 0.66))
  for (let i = 0; i < count; i++) {
    const z = 5.988 + (run * (i + 0.5)) / count
    const y = ((i + 1) * rise) / count
    k.box(0, y - 0.45, z, 1.77, 0.921, run / count + 0.01, 0xb5a48d)
    k.box(0, y + 0.024, z, 1.79, 0.061, run / count - 0.024, stone)
  }
}

export function district(homes: Resident[], night: boolean, page = 0, roomLot?: number) {
  const area = residentialAreas[-page - 1]
  const local = area && { ...area, ...parkSurroundings(area), ...areaRiver(area) }
  const finishes = streetFinishes()
  const avenue = new Avenue(night, finishes)

  const meadows = new Avenue(night, finishes)
  const gardens = new Avenue(night, finishes)
  if (!local) {
    // At town scale the crossing, the promenade and the market entrance
    // read as a single forecourt. Use stone and lawn without traffic markings.
    const square = gardens.at(firstCrossing.x - 3.53, 0, firstCrossing.z - 0.01, -0.127)
    square.shape('disc', 0, 0.035, 0, 11.67, 0.049, 4.14, 0xb6b38a)
    square.shape('disc', 0.14, 0.049, 0, 10.83, 0.036, 3.49, night ? 0x9e9677 : 0xcdc397)
    for (const s of sides) {
      const side = square.at(8.4 * s, 0.012, 0.42)
      side.shape('disc', 0, 0.106, 0, 2.039, 0.18, 1.42, stone)
      side.orb(0, 0.546, 0, 1.65, 0.77, 1.17, 0x598348)
      side.orb(0.751, 0.72, 0, 0.785, 0.866, 0.784, 0x77a153)
      side.light(-s * 1.49, 0.212, 0, 8.1, 7.4, 0xffd799)
    }
  }
  const parcels = homes.map((home) => {
    const plot = plotFor(home.lot)
    const design = homeDesign(home.id, home.blueprint ?? home.lot, home.level, home.look)
    const y = terrace(plot)
    // Only the owner can start construction. Keep the yard separate
    // from roof cutaways so opening a finished room retains its garden.
    const yard = meadows.at(plot.x, y, plot.z, plot.yaw, home.mine ? home.lot : 0)
    pathsToDoors(yard, plot)
    garden(yard, design)
    if (!local) gardenFromAbove(gardens.at(plot.x, y, plot.z, plot.yaw), design)
    shell(avenue.at(plot.x, y, plot.z, plot.yaw, home.lot).at(0, 0.14, houseZ), design)
    const center = new T.Vector3(plot.x + sin(plot.yaw) * houseZ, y + 0.14, plot.z + cos(plot.yaw) * houseZ)
    return { home, plot, design, center }
  })
  const groves: Point[] = []
  const occupied = new Set(parcels.map(({ plot }) => plot))
  const lens = local?.lens ?? valley
  const limit = canopyLimit((local ?? hillside).plots)
  const river = local ? undefined : southRiver(lens)
  const roads = streetEnds(
    local ?? { ...hillside, avenues: avenueCount },
    local?.walks ?? [],
    local?.rows ?? river!.rows,
  )
  const room = roomLot === undefined ? undefined : plotFor(roomLot)
  const terrain = countryside.bind(null, night, river, [...occupied], roads, local)
  const land = new T.Mesh(terrain(room), new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }))
  const shade = groundShadow(night)
  const overlay = new T.Mesh(land.geometry, [shade, land.material])
  land.receiveShadow = overlay.receiveShadow = true
  overlay.visible = false
  // An extreme window shape or a wide reading lens can expose more ground.
  // Check the whole frustum before rendering and expand once, in place.
  let ensureTerrain: ((camera?: T.Camera) => void) | undefined
  if (room) {
    // Keep the road survey only in this one-shot closure. A full street
    // and the parked overview have no use for the generator afterwards.
    const expand = terrain
    const corner = new T.Vector3()
    const covers = (camera: T.Camera) => {
      camera.updateMatrixWorld()
      for (const x of sides) for (const y of sides) for (const z of sides) {
        corner.set(x, y, z).unproject(camera)
        if (abs(corner.x - room.x) > roomRadius || abs(corner.z - room.z) > roomRadius) return false
      }
      return true
    }
    ensureTerrain = (camera) => {
      if (camera && covers(camera)) return
      const patch = land.geometry
      land.geometry = overlay.geometry = expand()
      patch.dispose()
      ensureTerrain = undefined
    }
  }
  const stream = local ?? river
  stream?.decorate(meadows.at())
  landscape(avenue.at(), meadows.at(), groves, lens, occupied, river, limit, roads, local)
  const beyond = meadows.finish()
  const overhead = gardens.finish()
  overhead.visible = false
  const root = avenue.finish()
  root.add(land, overlay, beyond, overhead)
  return {
    root,
    lens,
    get ensureTerrain() {
      return ensureTerrain
    },
    level: local?.level ?? groundHeight,
    setOverview(far: boolean) {
      if (far) ensureTerrain?.()
      overlay.visible = far
      land.visible = !far
      beyond.visible = !far
      overhead.visible = far
    },
    parcels,
    finishes,
    roof: (lot = 0) => avenue.cutaway(lot),
    hideYard: (lot = 0) => meadows.cutaway(lot),
    dispose() {
      ensureTerrain = undefined
      gardens.dispose()
      beyond.removeFromParent()
      meadows.dispose()
      shade.dispose()
      land.material.dispose()
      avenue.dispose()
      finishes.dispose()
    },
  }
}
export type Parcel = ReturnType<typeof district>['parcels'][number]

export function groundShadow(night: boolean) {
  return new T.ShadowMaterial({
    color: 0x182219,
    opacity: night ? 0.26 : 0.36,
    side: T.DoubleSide,
    depthWrite: false,
  })
}

export function districtLights(night: boolean, span: number, focus: T.Vector3) {
  const sky = new T.HemisphereLight(night ? 0x98b8ed : 0xfff8f0, night ? 0x737087 : 0xd9cba9, night ? 1.36 : 1.87)
  const sun = new T.DirectionalLight(night ? 0x9fbeff : 0xffe6bc, night ? 0.974 : 2.17)
  const fill = new T.DirectionalLight(night ? 0x93bfff : 0xf2faff, night ? 0.486 : 0.726)
  fill.position.set(10, 14, -5)
  // Express the park sun in the same basis as the surveyed streets.
  const lightDirection = new T.Vector3(81 / 153, 1, -54 / 153).applyAxisAngle(
    new T.Vector3(0, 1, 0),
    streetYaw - plan.yaw,
  )
  const spot = lightDirection.clone().multiplyScalar(span)
  sun.target.position.copy(focus)
  sun.position.copy(focus).add(spot)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {
    left: -span / 2,
    right: span / 2,
    top: span / 2,
    bottom: -span / 2,
    near: 0.1,
    far: span * 3,
  })
  sun.shadow.normalBias = 0.042
  sun.shadow.bias = -0.00023
  sun.shadow.mapSize.setScalar(2048)
  const root = new T.Group()
  root.add(sky, sun, sun.target, fill)
  return {
    root,
    sun,
    lightDirection,
    sky,
    fill,
    dispose() {
      sun.shadow.dispose()
      root.removeFromParent()
    },
  }
}
