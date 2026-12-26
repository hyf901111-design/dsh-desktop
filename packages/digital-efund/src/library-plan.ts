import { venuePlans } from '../tools/seating.mjs'
import {
  boardroom, conference, meetingPlaces, obstacleDistance, windowBench,
  type Block, type FloorPlan, type Place,
} from './layout'

// All dimensions and aisle coordinates are shared by the model, the hit
// targets, the path planner and the administration floor plan.
export const studyTables = [
  { x: 2.41, z: -2.91, width: 5.86, depth: 1.57 },
  { x: 2.41, z: 3.06, width: 5.86, depth: 1.57 },
]
export const windowRail = { x: 10.086, z: 0.12, width: 1.066, depth: 12.07 }
export const information = { x: 3.7, z: 9.31, width: 4.32, depth: 1.93, height: 1.56 }
export const displayStand = { x: -1.669, z: 9.54, radius: 1.425 }
export const stacks = [
  ...[-1.435, 1.296, 4.027, 6.758].map((z, category) => ({
    x: -6.506, z, width: 5.35, depth: 0.868, height: 1.882, category,
  })),
  ...[-1.394, 3.356, 8.106].map((x, i) => ({
    x, z: -8.01, width: 4.75, depth: 0.983, height: 5.429, category: i + 4,
  })),
]
export const shelfTones = [0x346d64, 0xaa532f, 0x3e607f, 0xa6783d, 0x445475, 0x436d55, 0x92533b]
const blocks: Block[] = [
  ...[...studyTables, windowRail, information, ...stacks].map(({ x, z, width, depth }): Block =>
    [x, z, width / 2, depth / 2]),
  [boardroom.x, boardroom.z, 1.963, 0.764],
  [windowBench.x, windowBench.z, windowBench.width / 2, windowBench.depth / 2],
  [-10.535, 2.3, 0.264, 10.71], // window mullions and reveal
  [-8.287, 11.795, 1.957, 0.496], // reading nook
  [6.27, -7.29, 0.425, 0.37], // rolling shelf ladder
  [-7.422, 10.246, 0.968, 0.394],
]
const rounds: [number, number, number][] = [
  ...conference.map((p): [number, number, number] => [p.x, p.z, 0.321]),
  [displayStand.x, displayStand.z, displayStand.radius],
  [-9.616, 8.796, 0.482], [-5.34, 11.934, 0.444], [9.815, 7.462, 0.421],
  [9.106, 10.449, 0.785], [7.619, 10.187, 0.45], [9.009, 11.934, 0.456],
]
const pi = Math.PI
// The catalogue numbering follows physical rows left-to-right, then six
// seats along the glazed wall. Readers step out to the side of their chairs.
export const readingSeats = venuePlans.library.deskIds.map((id, i): Place => {
  const table = studyTables[Math.floor(i / 6)]
  const n = i % 6
  const yaw = table ? (n < 3 ? 0 : pi) : pi / 2
  const x = table ? table.x + (n % 3 - 1) * 1.913 : 9.034
  const z = table ? table.z + (n < 3 ? -1.291 : 1.291) : windowRail.z + (n - 2.5) * 1.96
  const turn = (pi / 2) * (table ? (n < 3 ? -1 : 1) : n < 3 ? 1 : -1)
  const door = { x: x + 0.854 * Math.sin(yaw + turn), z: z + 0.854 * Math.cos(yaw + turn) }
  rounds.push([x, z, 0.343])
  return { id, kind: 'work', activity: 'study', x, z, yaw, door, turn, seat: 0.494 }
})
export const readingNook: Place = {
  id: 'reading-nook', kind: 'read', x: -8.438, z: 11.696, yaw: pi,
  seat: 0.557, turn: pi / 2, door: {x: -9.493, z: 11.027},
}
const browsing = stacks.slice(0, 4).map((bank, i): Place => {
  const x = bank.x + (i % 2 ? 1.09 : -1.09)
  const z = bank.z + 1.024
  return { id: 'shelf-' + i, kind: 'read', yaw: pi, x, z, seat: 0, turn: 0, door: {x,z} }
})
const places = [...meetingPlaces, ...readingSeats, readingNook, ...browsing]
const byId = new Map(places.map(p => [p.id, p]))
export const libraryPlan: FloorPlan = {
  places, byId,
  homeDesks: venuePlans.library.automaticDesks.map(id => byId.get(id)!),
  initial: [...venuePlans.library.automaticDesks],
  clearance(x, z) { return obstacleDistance(x, z, blocks, rounds) },
}
