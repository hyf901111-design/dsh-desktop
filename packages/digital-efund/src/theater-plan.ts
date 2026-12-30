import { seatOrder, venuePlans } from '../tools/seating.mjs'
import { obstacleDistance, standingSpots, type Block, type FloorPlan, type Place } from './layout'

// The auditorium faces -Z. Each row has a level cross aisle in front of
// its seats. Only the two longitudinal aisles climb between those landings.
export const stageX = -2.34
// The desk stays against the wall. Its two displays hang in front of it.
// Frames, pick targets and the reading lens all share the same glass centres.
export const receptionX = 8.27
export const programSign = { y: 5.72, z: -5.63, width: 2.244, height: 1.309, distance: 2.1 } as const
export const programScreens = [
  { kind: 'program', x: receptionX - 1.24, name: '演讲排期' },
  { kind: 'program', x: receptionX + 1.24, name: '演讲预告' },
] as const
export type ProgramScreen = (typeof programScreens)[number]
// One pavilion in theatre metres. The map, roof, walkways, overview camera
// and ground shadow all use this centre through the screen's middle seat.
export const pavilion = {
  x: stageX,
  z: 1.6,
  base: 16.58,
  apron: .886, // Extra pavement in town metres, outside the scaled plinth.
  glass: 15.67,
  eave: 17.95,
  // The flat lip clears the 10.034 m proscenium and its acoustic baffle.
  crown: 10.46,
  slope: 0,
  panels: 44,
  rise: 1.03,
  viewArc: 4.04,
} as const
export const canopyAt = (depth: number) => pavilion.crown - depth * Math.tan(pavilion.slope)
export const screen = { x: stageX, z: -7.25, width: 12.32, height: 6.93, y: 5.54 }
// Audience left, on the top step. The controls and their ray target share
// this transform in the overview and from every seat.
export const lectern = { x: screen.x - screen.width / 2 - 0.12, y: 0.45, z: -5.833, yaw: 0.5, width: 1.92, depth: 0.82 }
export const glass = { y: 1.473, z: 0.03, width: 1.71, height: 0.61, pitch: -0.285 }
export const rostrum = { start: -3.99, tread: 0.318, rise: 0.15, bend: 0.53 }
const sin = Math.sin(lectern.yaw), cos = Math.cos(lectern.yaw)
const mark = { x: lectern.x - sin * 0.916, z: lectern.z - cos * 0.916 }
// The speaker is a standing position, deliberately outside the seating plan.
export const presenter: Place = {
  ...mark, door: mark, id: 'cinema-lectern', kind: 'present', yaw: lectern.yaw, turn: 0, seat: 0,
}
export const firstZ = -0.46,
  rowPitch = 2.07,
  rise = 0.432
export const rows = 6,
  columns = 9,
  aisleX = 3.73
export const levelAt = (row: number) => row * rise
export const rowZ = (row: number) => firstZ + row * rowPitch
export const rowEdge = (row: number) => rowZ(row) - 1.376
export const aisleStart = (row: number) => rowZ(row) - 0.814
// Stations along a row are measured from the centre line of the screen.
// Apply the same bend to the risers, seat anchors and walking surface.
const curvature = 0.034
export const bow = (dx: number) => -curvature * dx * dx
export const tangent = (dx: number) => Math.atan(2 * curvature * dx)
export function floorHeight(x: number, worldZ: number) {
  const arc = bow(x - stageX)
  if (worldZ < rostrum.start + rostrum.tread) {
    const depth = rostrum.start + rostrum.bend * arc - worldZ
    return rostrum.rise * Math.min(3, Math.max(0, 1 + depth / rostrum.tread))
  }
  const z = worldZ - arc
  const row = Math.min(rows - 1, Math.max(0, Math.floor((z - firstZ + 0.814) / rowPitch)))
  const t = Math.min(1, Math.max(0, (z - rowZ(row) - 0.402) / (rowPitch - 1.216)))
  return levelAt(Math.min(rows - 1, row + t))
}
export type CinemaSeat = Place & { row: number; column: number }
export type AudienceSeat = { id: string; seat: string; moving: boolean }
export const seatName = (seat: CinemaSeat) => `${seat.row + 1} 排 ${seat.column + 1} 座`
const chairX = [-6.25, -5.04, -2.42, -1.21, 0, 1.21, 2.42, 5.04, 6.25]
export const auditorium: CinemaSeat[] = []
const blocks: Block[] = []
for (let row = 0; row < rows; row++) {
  const z = rowZ(row)
  const offset = row % 2 ? 0.105 : 0
  chairX.forEach((dx, column) => {
    const x = stageX + dx + offset
    const shift = bow(x - stageX)
    const yaw = Math.PI + tangent(x - stageX)
    auditorium.push({
      id: 'cinema-' + row + '-' + column,
      row,
      column,
      kind: 'work',
      activity: 'watch',
      x,
      z: z + shift,
      yaw,
      door: { x, z: aisleStart(row) + shift },
      turn: Math.PI - yaw,
      seat: 0.503,
    })
  })
  // Do not allow diagonal shortcuts through the backs of the recliners.
  for (const [x, width] of [
    [-5.645, 1.164],
    [0, 2.96],
    [5.645, 1.164],
  ] as const)
    blocks.push([stageX + x + offset, z, width, 0.466])
}
// The last row continues into the upper concourse without a step.
export const bowlEdge = 8.11
export const rearAisle = 11.74
export const centralSeat = auditorium[2 * columns + 4]!
export const landing: Place = {
  id: 'cinema-entry',
  kind: 'work',
  activity: 'watch',
  x: stageX + aisleX,
  z: aisleStart(2) + bow(aisleX),
  door: { x: stageX + aisleX, z: aisleStart(2) + bow(aisleX) },
  yaw: -1.94,
  turn: 0,
  seat: 0,
}
// The middle seat is available for a live choice, never a directory assignment.
const byId = new Map<string, Place>(auditorium.map(p => [p.id, p]))
const initial = seatOrder(venuePlans.theater)
export const theaterPlan: FloorPlan = {
  homeDesks: initial.map(id => byId.get(id)!),
  // Leave the entry landing (row 2) and the sight line to the stage clear.
  visitorPlaces: standingSpots([5, 4, 3].flatMap(row => [-aisleX, aisleX].map(dx =>
    [stageX + dx, aisleStart(row) + bow(dx), Math.PI + tangent(dx)] as const))),
  places: auditorium, initial, byId,
  clearance(x, z) {
    const dx = x - stageX
    const depth = z - bow(dx)
    const chairs = obstacleDistance(x, depth, blocks, [])
    if (z > -3.52) return Math.min(chairs, 10.862 - depth, 7.285 - Math.abs(dx))
    const a = x - lectern.x, b = z - lectern.z
    const across = Math.max(0, Math.abs(a * cos - b * sin) - 0.81)
    const along = Math.max(0, Math.abs(a * sin + b * cos) - 0.338)
    return Math.min(chairs, z + (Math.abs(dx) > 6.16 ? 7.035 : 7.225),
      7.53 - Math.abs(dx), Math.hypot(across, along))
  },
}
