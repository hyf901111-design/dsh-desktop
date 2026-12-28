// The 3D scene knows the positions of physical shelves, never the catalog.
// Negative slots are the upload counter and the all-files display stand.
export const information = { slot: -2, x: 3.7, z: 9.31, width: 4.32, depth: 1.93, height: 1.56 }
export const uploadTray = { x: -1.485, z: 0.337, y: 1.098 }
export const displayStand = { slot: -1, x: -1.669, z: 9.54, radius: 1.425 }

// The centre line and normal of the physical ledger on the information desk.
// Its ink lives in the trusted desktop. Sharing only the geometry lets both
// sides track the very same page without exposing a file name to the room.
export const ledger = { x: information.x, y: 1.46, z: information.z + 0.025,
  height: 1.258, pitch: 1.086, distance: 2.028, ratio: 1.54 }
export function ledgerSize(w: number, h: number) {
  const width = Math.max(1, w), height = Math.max(1, h)
  const single = width < 512 || (width < 635 && height > width * 0.91)
  const ratio = single ? Math.max(0.56, Math.min(1.37, width / height * 1.12))
    : Math.max(1.28, Math.min(1.68, width / height * 1.1))
  const pixels = Math.max(1, Math.min(height * (single ? 0.89 : 0.792), width * (single ? 0.914 : 0.854) / ratio, 690))
  return { width: pixels * ratio, height: pixels, ratio, single }
}
export const stacks = [
  ...[-1.435, 1.296, 4.027, 6.758].map((z, slot) => ({
    x: -6.506, z, width: 5.35, depth: 0.868, height: 1.882, slot,
  })),
  ...[-1.394, 3.356, 8.106].map((x, i) => ({
    x, z: -8.01, width: 4.75, depth: 0.983, height: 5.429, slot: i + 4,
  })),
]
