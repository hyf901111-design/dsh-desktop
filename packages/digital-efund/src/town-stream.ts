import { pathCurve } from '../tools/park-curve.mjs'

// Keep the baked park and the close view of the south entrance on the same survey.
export const creek = [
  [-151, -48],
  [-121, -39],
  [-95, -24],
  [-72, -14],
  [-52, -16],
  [-39, -10],
  [-34, -3],
  [-32, 4],
  [-32.44, 12],
  [-30.95, 22],
  [-27.31, 31.92],
  // Follow the library promenade before widening again at the south bridge.
  [-15.4, 36.25],
  [-7.3, 35.35],
  [2.9, 35.23],
  [13.67, 32.2],
  [23.4, 35.5],
  [36, 32],
  [43.7, 24],
  [45.6, 11],
  [41.4, -5],
  [43, -18],
  [56, -27],
  [75, -26],
  [112, -40],
  [139, -46],
  [162, -52],
] as const
export const riverWidth = (t: number) =>
  3.21 + 0.5 * Math.sin(47 * t) + 0.37 * Math.sin(92 * t) + 0.68 * Math.cos(28 * t)
export const southBridge = { x: 2.93, z: 35.17, turn: 0.161, length: 11 }
export const footbridges = [
  { x: -32, z: 4, turn: 1.745, length: 11 },
  southBridge,
  { x: 41.4, z: -5, turn: 1.73, length: 12 },
]

// One set of cross sections for both street cameras and the baked park.
// The smooth banks follow the spline normal, including through the bends.
export const watercourse = pathCurve(creek)
export const riverStations = Array.from({ length: 941 }, (_, i) => {
  const t = i / 940
  const p = watercourse.getPointAt(t)
  const n = watercourse.getTangentAt(t)
  return { x: p.x, z: p.z, dx: n.z, dz: -n.x, r: riverWidth(t) }
})
