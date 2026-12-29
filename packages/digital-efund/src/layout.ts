import { automaticDesks, deskIds, officeRows } from '../tools/seating.mjs'

// All coordinates are metres. Forward is local +Z for both a chair and its occupant.
export type Point = { x: number; z: number }
export type Activity = 'work' | 'meeting' | 'present' | 'coffee' | 'read' | 'call' | 'printer' | 'welcome' | 'visit'
export type Place = Point & { id: string; kind: Activity; yaw: number; door: Point; turn: number; seat: number; activity?: 'dine' | 'order' | 'pickup' | 'watch' | 'study' }
const pi = Math.PI
export const places: Place[] = []
function add(kind: Activity, id: string, x: number, z: number, yaw: number, side = 0, seat = 0) {
  // At the narrower window desks, stand diagonally into the aisle.
  // A purely sideways step lands inside a seated neighbour's clearance.
  const angle = kind === 'work' && windowColumns.includes(x) ? pi / 2 + 0.46 : pi / 2
  const turn = side * angle,
    dist = seat ? (side ? 0.715 : 0.729) : 0
  const door = { x: x + dist * Math.sin(yaw + turn), z: z + dist * Math.cos(yaw + turn) }
  const place = { id, kind, x, z, yaw, door, turn, seat }
  places.push(place)
  return place
}

// Measured relative to the doors and work chairs in the supplied walk-through.
// From the entry, the main corridor runs along +X, with moss on the right.
// Looking left from the corridor opens the island, reading nook and glass rooms.
export const halfX = 10.9,
  halfZ = 8.6,
  serviceEnd = 10.05
// The walk down the numbered lockers (01:12–01:17) and the reverse view
// from the orchids (01:36–01:39) show three distinct double banks. The two
// chairs at each aisle end turn around a T divider, alternating direction.
// Keep the middle end opposite the moss wall and the return aisle clear.
export const bays = [-0.404, 3.916, 8.476] as const
export const rearOffset = bays[2] - bays[1]
export const workEnd = halfZ + rearOffset
export const returnWall = -0.825
// The pillar separates the two aisle desks from four window desks. The
// latter continue along the return wall, beyond the orchid planter.
const windowColumns = [6.023, 7.359, 8.695, 10.031]
export const deskColumns = [1.789, 3.595, ...windowColumns]
export const deskDepth = 1.197
function officeDeskId(row: number, column: number) {
  const id = officeRows[row]?.[column]
  if (!id) throw Error(`后台布局缺少第${row + 1}排第${column + 1}个工位`)
  return id
}
for (const [row, z] of bays.entries())
  for (const side of [-1, 1]) {
    const line = 2 * row + (side > 0 ? 1 : 0)
    for (const [i, x] of deskColumns.entries()) {
      const id = officeDeskId(line, i)
      if (i === 0) {
        const facesWindow = row === 1 ? side < 0 : side > 0
        if (facesWindow) add('work', id, 1.357, z + side * 0.724, pi / 2, side, 0.502)
        else add('work', id, 1.781, z + side * 1.65, side > 0 ? pi : 0, side, 0.502)
      } else {
        const exit = i === deskColumns.length - 1 ? side : -side
        add('work', id, x, z + side * deskDepth, side > 0 ? pi : 0, exit, 0.502)
      }
    }
  }
export const wallRow = windowColumns.map((x, i) =>
  add('work', officeDeskId(bays.length * 2, i), x, 6.833 + rearOffset, 0, i === windowColumns.length - 1 ? -1 : 1, 0.502),
)
export const director = add('work', 'director', 4.414, -6.986, 0, 1, 0.502)
// Keep accessories and saved home positions keyed to the original desks.
const workSeats = new Map(places.map(p => [p.id, p]))
export const desks = deskIds.map(id => workSeats.get(id)!)
export const directorDoor = { x: 8.582, z: -5.49, width: 1.17 }
export const deskFrames = desks.map(({ x, z, yaw }) => ({
  width: windowColumns.includes(x) ? 1.31 : 1.756,
  x: x + Math.sin(yaw) * (deskDepth - 0.421),
  z: z + Math.cos(yaw) * (deskDepth - 0.421),
  yaw: yaw + pi,
}))
// Centre the table in the usable space between the window bench and
// the sliding door. Keep a single-file aisle behind both rows of chairs.
export const boardroom = { x: -7.358, z: -5.594, left: -10.78, right: -4.06, far: -8.5, near: -3.33 }
export const meetingDoor = { x: -4.98, z: -3.08 }
export const conference: Place[] = []
for (const sign of [-1, 1])
  for (const end of [-1, 1]) {
    const x = boardroom.x + end * 1.074,
      z = boardroom.z + sign * 1.097
    conference.push(add('meeting', 'm' + conference.length, x, z, sign > 0 ? pi : 0, -sign * end, 0.502))
  }
conference.push(add('meeting', 'm4', boardroom.x, boardroom.z - 1.097, 0, -1.54, 0.502))
conference.push(add('meeting', 'm5', boardroom.x, boardroom.z + 1.097, pi, -1.54, 0.502))
conference.push(add('meeting', 'm6', boardroom.x - 2.243, boardroom.z, pi / 2, -1, 0.502))
conference.push(add('meeting', 'm7', boardroom.x + 2.214, boardroom.z, -pi / 2, 1.082, 0.502))
// The continuous upholstered seat under the window can accommodate
// five listeners comfortably, without adding extra chairs to the room.
export const windowBench = { x: -7.332, z: -8.118, width: 4.812, depth: 0.446 }
export const windowSeats = [-2, -1, 0, 1, 2].map((i, index) =>
  add('meeting', 'bench' + index, windowBench.x + i * 0.916, windowBench.z, 0, 0, 0.474),
)
export const meetingPlaces = [
  ...conference,
  ...windowSeats,
  add('present', 'screen', -9.95, -7.069, 1.087),
  add('present', 'south-west', -9.991, -4.081, 2.098),
  add('present', 'board', -4.68, -7.012, -1.182),
  add('present', 'south-east', -4.72, -4.341, -2.191),
]
export const inRoom = (p: Place) => p.kind === 'meeting' || p.kind === 'present'
add('coffee', 'latte', -9.435, -0.081, -pi / 2)
add('coffee', 'tea', -9.435, -1.43, -pi / 2 + 0.078)
add('read', 'sofa', -2.918, 7.151, pi, -1, 0.583).door.x = -1.997
add('read', 'armchair', -4.41, 0.418, 1.99, 1, 0.581)
add('printer', 'copy', 2.652, 7.015 + rearOffset, 0)
add('call', 'window', 9.801, -4.72, 1.578)
add('call', 'phone', -2.934, -7.112, -2.873)
add('visit', 'visitor', -7.573, 3.917, -2.745)
add('welcome', 'reception', -6.516, 2.358, -0.61)
// Standing room in reception, by the reading area and along the aisles.
// Separate from the bookable chairs and from destinations for coffee breaks.
export function standingSpots(points: readonly (readonly [number, number, number])[]): Place[] {
  return points.map(([x, z, yaw], i) => ({
    x, z, yaw, id: 'guest-' + i, kind: 'visit', seat: 0, turn: 0, door: { x, z },
  }))
}
export const visitorPlaces = standingSpots([
  [-3.23, 3.07, -1.17], [-8.97, 3.75, 1.95], [-6.02, -0.21, 0.81], [0.78, 1.49, -0.784],
  [-1.66, 3.93, -2.1], [-8.35, 2.35, 0.57], [-3, -2.67, 0.98], [-5.78, 4.015, 1],
  [-1.95, 5.67, 2.01], [5.4, 6.02, -1.46], [4.74, 1.84, 0.49], [-5.97, -1.84, 0.68],
  [8.75, -2.75, -1.5], [-3.94, 4.09, 2.1],
])
export const byId = new Map(places.map((p) => [p.id, p]))
// Leave gaps within every row. Preserve each existing agent's desk as
// the team grows, then fill the rear row, the window and the aisle seats.
export const homeDesks = automaticDesks.map((id) => {
  const desk = byId.get(id)
  if (!desk) throw Error('缺少对应工位 ' + id)
  return desk
})
const morning: Record<number, string> = { 1: 'm1', 2: 'latte', 4: 'armchair', 6: 'm2' }
export const initial = homeDesks.map((desk, i) => morning[i] ?? desk.id)
export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.z - b.z)
}
export type Block = [number, number, number, number]
const blocks: Block[] = [
  ...deskFrames.map(({ x, z, yaw, width }): Block =>
    Math.abs(Math.cos(yaw)) > 0.99 ? [x, z, width / 2 + 0.004, 0.429] : [x, z, 0.429, width / 2 + 0.004],
  ),
  [boardroom.x, boardroom.z, 1.963, 0.764],
  [windowBench.x, windowBench.z, windowBench.width / 2, windowBench.depth / 2],
  [-4.06, -5.911, 0.052, 2.606],
  [-8.21, -3.33, 2.55, 0.06],
  [-4.198, -3.33, 0.14, 0.06],
  // Two glazed side rooms and the window recess.
  [-1.77, -5.9, 0.056, 2.6],
  [-3.49, -3.33, 0.572, 0.05],
  [-1.81, -3.33, 0.064, 0.05],
  [-2.918, -8.046, 1.11, 0.39],
  [-3.838, -5.05, 0.15, 1.06],
  [0.406, -5.906, 2.176, 2.587],
  [9.607, -7.878, 1.151, 0.711],
  // The ribbed front glazing is continuous. The opening is on the return wall.
  [5.594, -3.33, 3.032, 0.066],
  [2.566, -5.948, 0.064, 2.617],
  [directorDoor.x, -4.101, 0.067, 0.794],
  [directorDoor.x, -7.311, 0.067, 1.236],
  [8.024, -6.053, 0.551, 0.072],
  [3.019, -6.413, 0.307, 1.233],
  [4.415, -6.212, 1.112, 0.47],
  [6.851, -7.827, 1.157, 0.414],
  [6.805, -6.707, 0.693, 0.308],
  [5.571, -3.695, 1.26, 0.266],
  // Tea counter, stools and the central library with corridor seating.
  [-10.316, -0.91, 0.408, 2.644],
  [-7.557, -0.527, 1.061, 1.592],
  [-1.078, 0.105, 0.34, 1.732],
  [-3.346, 1.657, 2.005, 0.452],
  [-2.905, 2.193, 1.747, 0.202],
  [-0.49, 1.604, 0.204, 0.22],
  [-0.673, 4.97, 0.131, 0.217],
  // Lobby, entry glazing, moss garden, sofa suite and support spaces.
  [-8.898, 1.681, 1.911, 0.089],
  [-10.407, 3.161, 0.361, 1.418],
  [-8.368, 4.802, 2.477, 0.046],
  [-3.39, 4.802, 2.553, 0.089],
  [-5.88, 6.74, 0.056, 1.91],
  [-3.327, 7.735, 2.53, 0.292],
  [-3.481, 7.205, 1.07, 0.399],
  [-3.536, 6.025, 1.012, 0.383],
  [-0.835, 5.333, 0.061, 0.543],
  [-0.835, 7.453, 0.061, 0.691],
  [-2.989, 8.117, 2.964, 0.547],
  [-4.78, 8.14, 1.0, 0.4],
  [returnWall, (workEnd + serviceEnd) / 2, 0.365, (workEnd - serviceEnd) / 2 + 0.06],
  // The service return stops at the lockers. Only the workstation wing
  // extends to the illuminated rear wall.
  [-5.889, workEnd, 5.064, workEnd - serviceEnd + 0.55],
  // Orchid trough, copier and storage.
  [4.538, 6.737 + rearOffset, 1.169, 0.217],
  [3.67, 8.092 + rearOffset, 1.611, 0.407],
  [1.355, 8.131 + rearOffset, 0.472, 0.355],
  [5.098, 7.832 + rearOffset, 0.159, 0.388],
  [4.93, -0.401, 0.347, 0.397],
  [3.248, 6.73 + rearOffset, 0.12, 0.126],
  [2.616, 6.23 + rearOffset, 0.12, 0.124],
  [10.227, -3.69, 0.473, 0.385],
]
const rounds: [number, number, number][] = [
  ...[...desks, ...conference].map((p) => [p.x, p.z, 0.321] as [number, number, number]),
  [-4.743, -7.987, 0.312],
  [-10.313, -7.991, 0.302],
  [-3.55, -6.211, 0.359],
  [-2.896, -5.858, 0.367],
  [-5.605, 1.57, 0.339],
  [-5.089, 2.782, 0.222],
  [-4.452, 2.826, 0.272],
  [-3.367, -0.092, 0.567],
  [-4.41, 0.418, 0.45],
  [-3.913, -0.826, 0.396],
  [-2.698, 0.599, 0.432],
  [-2.33, -0.811, 0.327],
  [-2.138, -0.201, 0.314],
  [-10.437, 3.42, 0.316],
  [-5.199, 6.437, 0.4],
  [-5.368, 5.383, 0.236],
  [-1.372, 7.098, 0.288],
  [8.987, -6.842, 0.219],
  [3.979, -5.168, 0.334],
  [4.951, -5.168, 0.334],
  [3.142, -7.978, 0.297],
]
export function clearance(x: number, z: number) {
  return obstacleDistance(x, z, blocks, rounds)
}

export function obstacleDistance(x: number, z: number, blocks: Block[], rounds: [number, number, number][]) {
  let gap = Math.min(halfX - 0.21 - Math.abs(x), halfZ + z - 0.21, workEnd - z - 0.21)
  for (const [a, b, w, d] of blocks) {
    const dx = Math.max(0, Math.abs(x - a) - w)
    if (dx >= gap) continue
    const dz = Math.max(0, Math.abs(z - b) - d)
    if (dz < gap) gap = Math.min(gap, Math.sqrt(dx * dx + dz * dz))
  }
  for (const [a, b, r] of rounds) {
    if (Math.abs(x - a) < gap + r && Math.abs(z - b) < gap + r) gap = Math.min(gap, Math.hypot(x - a, z - b) - r)
  }
  return gap
}

// All venues use metres for their world coordinates. Capacity follows each plan.
// Keep the navigation grid tied to its furniture, including hidden floors.
export const officePlan = { homeDesks, visitorPlaces, initial, places, byId, clearance }
export type FloorPlan = typeof officePlan
