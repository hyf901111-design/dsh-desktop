import plan from '../assets/venues/community.json'
import { pavilion } from './theater-plan'

type Venue = keyof typeof plan.sites
type Point = [number, number]
type Walk = [number[][], number]

export function atVenue(name: Venue, right: number, forward: number): Point {
  const { x, z, scale, turn } = plan.sites[name]
  const cos = Math.cos(turn) * scale
  const sin = Math.sin(turn) * scale
  return [x + right * cos + forward * sin, z - right * sin + forward * cos]
}

// A short walk from the south bridge serves the riverfront restaurant.
// Both the village panorama and the residential camera use this junction.
export const dinerJunction: Point = [4.28, 43.12]
export function dinerWalk(): Point[] {
  return [
    atVenue('mcdonalds', 1.77, 10.65),
    [-3.49, 49.88],
    [-1.13, 50.18],
    [1.69, 49.33],
    [2.83, 45.96],
    dinerJunction,
  ]
}

// Approach the front steps in the building's local coordinates. The public
// end of each path stays on the promenade as the footprint or setback changes.
export function entranceWalks(): Walk[] {
  return [
    [[atVenue('office', 1.76, 12.1), [-16.34, 1.5]], 2.92],
    [[atVenue('theater', 0, pavilion.base), [20.02, -3.57]], 3.04],
    [[atVenue('library', 0, 12.16), [-15.55, 29.2]], 2.74],
    [dinerWalk(), 1.79],
  ]
}

// The unbuilt sites are part of the common lawn. Reserve the full rotated
// footprint, including space for the crowns of trees planted beside it.
export function inExpansion(x: number, z: number, radius = 0) {
  return plan.expansion.some((plot) => {
    const c = Math.cos(plot.turn)
    const s = Math.sin(plot.turn)
    const dx = x - plot.x
    const dz = z - plot.z
    return Math.abs(dx * c - dz * s) <= plot.width / 2 + radius && Math.abs(dx * s + dz * c) <= plot.depth / 2 + radius
  })
}

// Shared promenade survey for the town renderer and the admin location picker.
export function townWalks(): Walk[] {
  const { north, west, east, south, bank, porch, grove, bend } = plan.paths
  return [
    [north, 3.15],
    [west, 3.18],
    [east, 3.62],
    [south, 3.32],
    [bank, 2.26],
    [porch, 2.62],
    [grove, 2.12],
    [bend, 2.53],
    [[north[0]!, [-3.6, -34], [0.4, -40], [0.24, -46], [-4.4, -56], [-2, -74], [7, -88], [10, -110], [21, -140]], 2.95],
    [
      [
        [-3.58, -32],
        [-9, -30.51],
        [-24.43, -27.4],
        [-32, -26.4],
        [-35.77, -20.12],
        [-35.9, -10],
        [-34.7, -5.72],
        [-32.24, -1],
        [-27, 2.6],
      ],
      1.9,
    ],
    [[[-3.58, -32], [9.58, -31.1], [17.65, -31.32], [24.05, -29.49], grove[0]!], 2.04],
    [[west[0]!, [-32, 4], [-38, 5.14], [-46, 4.65], [-58, 0.42], [-68, 8], [-93, 15], [-116, 10], [-155, 4]], 2.96],
    [[east.at(-1)!, bend[0]!], 2.66],
    [[[-24.28, 2.78], [-25.3, 7.22], [-25.56, 15], [-26, 22.4], bank[0]!], 2.38],
    [
      [
        [-22.76, 2.36],
        [-22.59, -0.02],
        atVenue('office', -6.5, 13.7),
      ],
      2.27,
    ],
    [
      [
        [27.3, -2.5],
        [35, -4.3],
        [41.4, -5],
        [48.3, -6.26],
        [56, -9.2],
        [76, -17],
        [89, -16],
        [114, -29],
        [139, -24],
      ],
      2.52,
    ],
    ...entranceWalks(),
    [[porch.at(-1)!, bend.at(-1)!], 2.6],
    [[bank.at(-1)!, south.at(-1)!, [2.62, 23.4], porch[0]!], 2.17],
    [
      [
        south.at(-1)!,
        [2.33, 29.41],
        [2.9, 33.8],
        [3.81, 40.6],
        dinerJunction,
        [8.26, 49],
        [5.6, 56],
        [-6, 67],
        [-19, 91],
        [-12, 111],
        [-8, 140],
      ],
      2.97,
    ],
    [
      [
        [7.8, 47.45],
        [23, 45.12],
        [37, 45.5],
        [46, 37.52],
        [55.13, 15.26],
        [55.04, 6.66],
        [53, -8.21],
        [62, -16.86],
      ],
      1.65,
    ],
    [
      [
        [-48, 4.27],
        [-48.61, 22.53],
        [-44.62, 31.75],
        [-38.24, 40.51],
        [-23.9, 46.06],
        [-8.53, 46.3],
        [6.91, 45.6],
      ],
      1.7,
    ],
    [
      [
        [-2.52, -52],
        [-18.8, -44.06],
        [-32, -40.33],
        [-54.38, -35],
        [-65, -42],
        [-78, -65],
        [-95, -67],
        [-125, -80],
        [-140, -105],
      ],
      1.62,
    ],
    [
      [
        [0.08, -43.8],
        [14, -47.42],
        [22, -51.72],
        [39, -47.24],
        [54.8, -52.64],
        [69, -49.4],
        [90, -42],
        [112, -40],
        [139, -35],
      ],
      1.72,
    ],
  ]
}
