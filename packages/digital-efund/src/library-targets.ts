// The 3D scene knows the positions of physical shelves, never the catalog.
// Negative slots are the upload counter and the all-files display stand.
export const information = { slot: -2, x: 3.7, z: 9.31, width: 4.32, depth: 1.93, height: 1.56 }
export const displayStand = { slot: -1, x: -1.669, z: 9.54, radius: 1.425 }
export const stacks = [
  ...[-1.435, 1.296, 4.027, 6.758].map((z, slot) => ({
    x: -6.506, z, width: 5.35, depth: 0.868, height: 1.882, slot,
  })),
  ...[-1.394, 3.356, 8.106].map((x, i) => ({
    x, z: -8.01, width: 4.75, depth: 0.983, height: 5.429, slot: i + 4,
  })),
]
