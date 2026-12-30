import type { Kit } from './kit'
import { gold, ink, stack, teal } from './props'

// All seats on a run share one plank, apron and set of supports. The station
// coordinates are also used for the camera and hit targets, in roster order.
const pitch = 2.39
type Table = { x: number; z: number; yaw: number; kind: 'run' | 'drafting' | 'trestle'; seats: number }
const run = (x: number, z: number, yaw: number, seats: 2 | 3): Table => ({ x, z, yaw, kind: 'run', seats })
const solo = (x: number, z: number, yaw: number, kind: 'drafting' | 'trestle'): Table => ({ x, z, yaw, kind, seats: 1 })
const layouts: Table[][] = [
  [],
  [solo(0.12, 0.38, -1.015, 'drafting')],
  [run(-0.08, 0.29, -0.126, 2)],
  [run(-1.36, -0.11, -0.127, 2), solo(2.465, 0.689, 0.878, 'drafting')],
  [run(0.24, -1.07, 0.075, 2), solo(-1.813, 1.584, -0.795, 'trestle'), solo(1.388, 1.477, -1.071, 'drafting')],
  [run(-0.05, -1.126, -0.032, 3), solo(-1.725, 1.42, -1.105, 'drafting'), solo(1.551, 1.825, 0.898, 'trestle')],
  [run(0, -1.208, 0.026, 3), solo(-2.636, 1.68, -0.976, 'drafting'), run(1.29, 1.651, -0.137, 2)],
]

export function studioPlan(count: number) {
  const tables = layouts[count]!
  const positions = tables.flatMap(({ x, z, yaw, seats, kind }) =>
    Array.from({ length: seats }, (_, i) => {
      const delta = pitch * (i - (seats - 1) / 2)
      const onLeft = seats > 1 ? i < seats - 1 : yaw < 0
      return { x: x + delta * Math.cos(yaw), z: z - delta * Math.sin(yaw), yaw, side: onLeft ? 1 : -1, kind }
    }))
  const width = count < 2 ? 6.38 : count === 2 ? 7.47 : count === 4 ? 8.05 : 9.1
  const depth = count < 2 ? 4.75 : count <= 3 ? 5.27 : count === 4 ? 6.59 : 7.1
  return { width, depth, tables, positions }
}

export function sharedTable(k: Kit, table: Table) {
  const s = k.surfaces
  const desk = k.at(table.x, 0.009, table.z, table.yaw).at(0, 0, -0.307)
  const length = pitch * table.seats
  const half = length / 2
  const enamel = table.seats === 3 ? teal : 0x36536a
  const veneer = table.seats === 3 ? 0xf3d3a0 : 0xd59c6f
  desk.shadow(0, 0.022, 0, length + 0.42, 1.77)
  desk.slab(0, 0.751, 0, length, 0.118, 1.018, 0.088, veneer, s.wood)
  desk.box(0, 0.681, 0.43, length - 0.23, 0.052, 0.075, enamel)
  desk.box(0, 0.618, -0.329, length - 0.36, 0.156, 0.085, enamel)
  desk.box(0, 0.811, -0.433, length - 0.19, 0.005, 0.057, ink, s.metal)
  for (const side of [-1, 1]) {
    const foot = desk.at(side * (half - 0.19), 0, 0)
    for (const end of [-1, 1]) {
      foot.box(0, 0.365, end * 0.375, 0.097, 0.69, 0.102, enamel)
      foot.box(0, 0.064, end * 0.375, 0.099, 0.118, 0.104, gold, s.metal)
    }
    foot.box(0, 0.078, 0, 0.095, 0.067, 0.745, enamel)
  }
  // Flat-file storage under the uninterrupted counter, between keyboards.
  for (let i = 1; i < table.seats; i++) {
    const bay = desk.at(i * pitch - half, 0, 0.022)
    bay.box(0, 0.347, 0, 0.552, 0.684, 0.728, enamel)
    if (i === 1) {
      for (let j = 0; j < 4; j++) {
        bay.box(0, 0.14 + 0.149 * j, 0.373, 0.503, 0.131, 0.021, enamel, s.paint, 1.35)
        bay.box(0, 0.16 + 0.149 * j, 0.391, 0.161, 0.02, 0.019, gold, s.metal)
      }
    } else {
      for (let j = 0; j < 2; j++) {
        bay.box(0, 0.204 + j * 0.295, 0.37, 0.492, 0.261, 0.017, ink)
        stack(bay.at(0, 0.076 + j * 0.295, 0.324, 0.117 * j), 3 + j)
      }
    }
  }
}
