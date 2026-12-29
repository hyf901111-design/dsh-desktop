import { seatOrder, venuePlans } from '../tools/seating.mjs'
import {
  boardroom,
  conference,
  meetingPlaces,
  windowBench,
  obstacleDistance, standingSpots,
  type Block,
  type Place,
  type FloorPlan,
} from './layout'

const pi = Math.PI
const blocks: Block[] = [
  // Open kitchen, order counter, café, wall at the end of the bar.
  [3.46, -6.01, 7.31, 2.5],
  [10.22, 2.79, 0.55, 5.54],
  [6.46, 7.65, 1.12, 0.415],
  [6.3, 2.74, 0.31, 3.44],
  // The event table and the upholstered window seat are reserved for
  // discussion. Their open aisle connects directly to the dining room.
  [boardroom.x, boardroom.z, 1.963, 0.764],
  [windowBench.x, windowBench.z, windowBench.width / 2, windowBench.depth / 2],
  [-8.33, -3.37, 2.46, 0.15],
  [-10.31, 2.55, 0.46, 5.71],
  // Front windows and the two leaves of the entrance.
  [-5.27, 8.53, 5.57, 0.115],
  [7.06, 8.53, 3.82, 0.115],
  [0.36, 9.08, 0.09, 0.59],
  [3.18, 9.08, 0.09, 0.59],
  [7.2, 11.75, 2.85, 1.14],
  [-10.37, 11.25, 0.44, 1.75],
]
const rounds: [number, number, number][] = conference.map((p) => [p.x, p.z, 0.321])
const places: Place[] = [...meetingPlaces]
const furniture: Place[] = []
// The chair centre, plate and table edge all use the same orientation.
// Entrances point into aisles, including the open ends of the booths.
function seat(id: string, x: number, z: number, yaw: number, side: number, distance = 0.75) {
  const turn = (side * pi) / 2
  const door = { x: x + Math.sin(yaw + turn) * distance, z: z + Math.cos(yaw + turn) * distance }
  const p: Place = { id, kind: 'work', x, z, yaw, door, turn, seat: 0.502, activity: 'dine' }
  places.push(p)
  if (!id.startsWith('booth')) {
    furniture.push(p)
    rounds.push([x, z, 0.32])
  }
  return p
}
function stop(id: string, x: number, z: number, yaw: number, kind: Place['kind'], activity?: Place['activity']) {
  places.push({ id, kind, x, z, yaw, turn: 0, seat: 0, door: { x, z }, activity })
}
export const booths = [-0.81, 2.38, 5.57]
for (const [i, z] of booths.entries()) {
  blocks.push([-8.85, z, 0.858, 0.464])
  for (const side of [-1, 1]) {
    blocks.push([-8.85, z + side * 0.966, 1.035, 0.365])
    seat('booth' + i + (side < 0 ? 'a' : 'b'), -8.65, z + side * 0.956, side < 0 ? 0 : pi, -side, 1.305)
  }
}
export const bistro: [number, number][] = [
  [-4.58, 0.31],
  [-1.28, 0.31],
  [-4.58, 5.06],
  [-1.28, 5.06],
  [4.795, 0.97],
  [4.795, 4.89],
  [7.821, 0.97],
  [7.821, 4.89],
]
for (const [i, [x, z]] of bistro.entries()) {
  const round = i === 0 || i === 3
  if (round) rounds.push([x, z, 0.575])
  else blocks.push([x, z, 0.604, 0.431])
  const side = i < 4 ? (i % 2 ? 1 : -1) : i < 6 ? -1 : 1
  for (const sign of [-1, 1]) {
    const id = 'table' + i + (sign < 0 ? 'a' : 'b')
    seat(id, x, z + sign * (round ? 0.985 : 0.883), sign < 0 ? 0 : pi, -sign * side)
  }
}
export const rail = [-1.177, 0.51, 2.197, 3.884, 5.571, 7.258]
for (const [i, z] of rail.entries()) seat('rail' + i, 9.256, z, pi / 2, i === 5 ? 1 : -1)
export const kiosks = [0.53, 1.913, 3.296]
for (const [i, x] of kiosks.entries()) {
  blocks.push([x, 1.21, 0.334, 0.243])
  stop('order' + i, x, 1.923, pi, 'printer', 'order')
}
export const terrace: [number, number][] = [
  [-7.64, 10.933],
  [-3.36, 10.933],
]
for (const [x, z] of terrace) {
  rounds.push([x, z, 0.63], [x - 0.96, z, 0.33], [x + 0.96, z, 0.33])
}
stop('espresso', -2.19, -2.854, pi, 'coffee', 'pickup')
stop('latte', -0.945, -2.854, pi, 'coffee', 'pickup')
stop('pickup', 1.985, -2.88, pi, 'welcome', 'pickup')
stop('register', 4.03, -2.88, pi, 'visit', 'pickup')
stop('drink', 7.985, -2.878, pi, 'coffee', 'pickup')
stop('patio', -0.735, 11.72, -0.39, 'call')
stop('entrance', 4.045, 9.79, 0.67, 'call')
stop('queue', 2.994, -1.488, 3.45, 'visit', 'pickup')

export const restaurantChairs = furniture
const byId = new Map(places.map((p) => [p.id, p]))
const homeDesks = seatOrder(venuePlans.mcdonalds).map(id => byId.get(id)!)
const arrival: Record<number, string> = {
  1: 'm0',
  2: 'order1',
  5: 'pickup',
  7: 'm2',
  9: 'espresso',
  13: 'order0',
  15: 'queue',
}
export const restaurantPlan: FloorPlan = {
  homeDesks,
  visitorPlaces: standingSpots([
    [1.8, 7.6, -.8], [-3, 7.3, .85], [6, -1.9, 2.36], [-4.1, -2.5, 2.2],
    [1.7, 5.1, -.75], [-2.9, 2.6, 2.55], [3.5, 7.4, -1.5], [.6, -1.9, 3.1],
  ]),
  places,
  byId,
  initial: homeDesks.map((place, i) => arrival[i] ?? place.id),
  clearance(x, z) {
    return obstacleDistance(x, z, blocks, rounds)
  },
}
