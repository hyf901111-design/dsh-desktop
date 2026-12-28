import { districtSize, outerLots, type OuterLot } from '../tools/home-lots.mjs'

export type Point = { x: number; z: number }
export type Plot = Point & { lot: number; band: number; yaw: number; gate: Point }
const { sin, cos, PI, atan2, hypot } = Math
export function distance(a: Point, b: Point) {
  return hypot(a.x - b.x, a.z - b.z)
}
export const groundHeight = (x: number, z: number) =>
  Math.max(0, -z - 19) * 0.075 + Math.max(0, Math.abs(x) - 35) * 0.032

// Reserve a park clearing next to the actual trail for each neighbourhood.
// These small-scale footprints are not buildable addresses themselves.
export const outerScale = 0.5
const footprints = new Map<number, Plot>(
  outerLots.map(({ lot, x, z, gateX, gateZ, turn }) => [
    lot,
    {
      lot,
      band: -1,
      yaw: turn,
      x: x / outerScale,
      z: z / outerScale,
      gate: { x: gateX / outerScale, z: gateZ / outerScale },
    },
  ]),
)

// Sample the street surface so both the lawn and the hover survey track
// its slope, including turns and the shallow hillside terraces.
export const siteGrid = [0, 0.028, 0.23, 0.5, 0.77, 0.972, 1]
export const siteRise = 0.057
export function sitePoint(plot: Plot, u: number, v: number) {
  const across = (u - 0.5) * 11.96
  const along = v * 11.39 - 5.35
  const x = plot.x + across * cos(plot.yaw) + along * sin(plot.yaw)
  const z = plot.z - across * sin(plot.yaw) + along * cos(plot.yaw)
  return { x, z, y: (plot.band < 0 ? 0 : groundHeight(x, z)) + siteRise }
}

export function siteBoundary(plot: Plot) {
  const vertices = []
  for (const [u, v, du, dv] of [
    [0, 0, 1, 0],
    [1, 0, 0, 1],
    [1, 1, -1, 0],
    [0, 1, 0, -1],
  ] as const) {
    const a = sitePoint(plot, u, v)
    const b = sitePoint(plot, u + du, v + dv)
    vertices.push(a)
    // Only at a change of grade does the terrain need intermediate
    // vertices to match its edge. Most parcels have four straight sides.
    if (Math.abs(sitePoint(plot, u + du / 2, v + dv / 2).y - (a.y + b.y) / 2) < 1e-6) continue
    for (const t of siteGrid.slice(1, -1)) vertices.push(sitePoint(plot, u + du * t, v + dv * t))
  }
  return vertices
}

// Survey in metres. Frontages on each side are independently staggered. A
// break in a row is a real junction, a public garden, or the gate square.
// Numbering and setbacks never depend on who currently occupies the block.
const streets = [
  {
    ends: [-47, 182],
    left: [-32, -16, -1, 47, 63, 79, 95, 111, 127, 143, 159, 175],
    right: [-32, -16, 0, 15, 30, 46, 61, 91, 107, 123, 155, 171],
  },
  {
    ends: [-93, 164],
    left: [-83, -67, -38, -22, -6, 10, 26, 42, 58, 89, 105, 121, 153],
    right: [-68, -52, -36, 52, 90, 106, 138, 154],
  },
  {
    ends: [-132, 134],
    left: [-115, -98, -57, -41, 49, 79, 95, 111],
    right: [-115, -99, -55, -39, -4, 12, 28, 44, 60, 76, 92, 109, 125],
  },
  {
    ends: [-157, 119],
    left: [-145, -111, -95, -60, -44, -4, 11, 26, 42, 58, 74, 90, 106],
    right: [-130, -114, -83, -67, -51, -35, -5, 11, 27, 43, 59, 95, 111],
  },
  {
    ends: [-175, 94],
    left: [-165, -133, -117, -84, -68, -52, -13, 3, 19, 35, 51, 67],
    right: [-166, -150, -134, -118, -102, -86, -70, -54, -38, -22, -6, 10, 26, 42, 58, 74],
  },
] as const

function street(i: number, x: number) {
  const z =
    [57.9, 18.42, -22.2, -62.64, -103.27][i]! +
    3.82 * sin(x / 34 - 0.2 - 0.252 * i) +
    1.98 * sin(x / 26 + i * 0.39) +
    0.85 * cos(x / 17 - 0.26 * i)
  return { x, z }
}

const paths: Point[][] = []
const plots: Plot[] = []
for (const [i, row] of streets.entries()) {
  const [a, b] = row.ends
  paths.push(Array.from({ length: (b - a) * 2 + 1 }, (_, j) => street(i, a + j / 2)))
  for (const side of [-1, 1]) {
    for (const x of side > 0 ? row.left : row.right) {
      const gate = street(i, x)
      const yaw =
        atan2(street(i, x - 1).z - street(i, x + 1).z, 2) + (side > 0 ? PI : 0) + 0.031 * sin(0.42 * x + 0.27 * i)
      const setBack = 11.387 + 0.241 * cos(x * 0.817 + side * 0.88)
      const p = { x: x - setBack * sin(yaw), z: gate.z - setBack * cos(yaw) }
      const u = p.x * cos(0.41) - p.z * sin(0.41),
        v = p.x * sin(0.41) + p.z * cos(0.41)
      const band = Math.abs(u) < 89 && Math.abs(v) < 92 ? 0 : Math.abs(u) < 121 && Math.abs(v) < 120 ? 1 : 2
      plots.push({ ...p, gate, lot: 0, yaw, band })
    }
  }
}
export const avenueCount = streets.length
// Short cross streets end at the far curb. Offset T junctions avoid long
// uninterrupted sight lines and leave space for front gardens at corners.
for (const [row, from, to, bend] of [
  [0, -46, -53, -0.09],
  [0, 76, 74, -1.92],
  [0, 139, 137, 0.84],
  [1, 122, 126, 1.59],
  [1, -83, -72, -3.15],
  [1, 74, 64, 0.67],
  [1, 36, 35, -1.9],
  [2, -130, -128, 0.87],
  [2, -72, -76, -1.44],
  [2, -19, -21, 1.69],
  [3, -147, -148, 1.58],
  [3, -99, -102, -1.35],
  [3, -21, -29, 1.54],
  [3, 79, 88, -0.66],
] as const) {
  const a = street(row, from),
    b = street(row + 1, to)
  paths.push(
    Array.from({ length: 81 }, (_, i) => {
      const t = i / 80
      return { x: from + (to - from) * t + bend * sin(PI * t), z: a.z + (b.z - a.z) * t }
    }),
  )
}

export const firstCrossing = street(0, 26.57)
export const workshopSite = { x: 13.52, z: street(0, 14).z + 10.64, yaw: -PI - 0.095 }
plots.sort((a, b) => a.band - b.band || distance(a, firstCrossing) - distance(b, firstCrossing))
plots.forEach((p, i) => {
  p.lot = i + 1
})
export const hillside = { paths, plots }
// A town-scale footprint is a whole residential area. Only the local
// survey below supplies selectable frontages, never the town footprint.
export const townFootprint = (area: OuterLot) => footprints.get(area.lot)!

function surveyArea(area: OuterLot) {
  const seed = -area.page
  const avenues = seed % 3 === 0 ? 3 : 2
  const each = area.lots.length / (2 * avenues)
  const phase = seed * 2.396
  const length = each * 8.85 + 12
  const paths: Point[][] = []
  const homes: Plot[] = []
  const offset = (row: number) => 3.4 * sin(phase + row * 1.3)
  function lane(row: number, x: number) {
    const shift = 3.1 * sin(x / 26 + phase) + 1.36 * cos(x / 18 - row * 0.61 + seed)
    return { x, z: (row - (avenues - 1) / 2) * 42 + shift }
  }
  for (let i = 0; i < avenues; i++) {
    const start = -length + offset(i)
    paths.push(Array.from({ length: 281 }, (_, j) => lane(i, start + (2 * length * j) / 280)))
    for (const side of [-1, 1]) {
      for (let j = 0; j < each; j++) {
        const rank = j - each / 2 + 0.5
        const x = offset(i) + rank * 17.42 + Math.sign(rank) * 6.3 + 0.67 * sin(2 * j + phase + side)
        const gate = lane(i, x)
        const yaw = atan2(lane(i, x - 1).z - lane(i, x + 1).z, 2) + (side > 0 ? PI : 0) + 0.028 * cos(x + phase)
        const setback = 11.39 + 0.23 * cos(x * 1.5 + side)
        homes.push({ x: x - sin(yaw) * setback, z: gate.z - cos(yaw) * setback, yaw, gate, lot: 0, band: 0 })
      }
    }
  }
  // A gently offset cross street connects both halves. The same samples
  // drive the road mesh, clearance checks and the administrator's plan.
  const junctions = Array.from({ length: avenues }, (_, i) => lane(i, offset(i)))
  for (let i = 1; i < avenues; i++) {
    const a = junctions[i - 1]!,
      b = junctions[i]!
    paths.push(
      Array.from({ length: 91 }, (_, j) => {
        const t = j / 90
        return { x: a.x + (b.x - a.x) * t + sin(PI * t) * cos(phase) * 0.8, z: a.z + (b.z - a.z) * t }
      }),
    )
  }
  // Addresses grow from the centre out. They are stable under moves,
  // upgrades and changes to the organisation's visible member list.
  homes.sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z))
  homes.forEach((plot, i) => {
    plot.lot = area.lots[i]!
  })
  return { paths, plots: homes, avenues, area }
}
export const residentialAreas = outerLots.map(surveyArea)
const streetLots = new Map(residentialAreas.flatMap((plan) => plan.plots.map((p) => [p.lot, p] as const)))
export function plotFor(lot: number) {
  return streetLots.get(lot) ?? plots[(lot - 1) % districtSize]!
}
