import { screen } from './theater-plan'

// Keep the horizon level and off-axis. Side seats retain parallax, including
// in the middle of a slide where the closest edge of the screen can change.
export function seatLens({x, y, z}: {x: number; y: number; z: number}, aspect: number, zoom = 1) {
  const yaw = Math.atan2(x - screen.x, z - screen.z) * 0.68
  const s = Math.sin(yaw), c = Math.cos(yaw)
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity
  for (const side of [-0.5, 0.5]) {
    const dx = screen.x + side * screen.width - x
    const depth = (z - screen.z) * c - dx * s
    const u = (dx * c + (z - screen.z) * s) / depth
    left = Math.min(left, u)
    right = Math.max(right, u)
    bottom = Math.min(bottom, (screen.y - screen.height / 2 - y) / depth)
    top = Math.max(top, (screen.y + screen.height / 2 - y) / depth)
  }
  const slope = Math.max((right - left) * 0.568 / aspect, (top - bottom) * 0.683, 0.701 / aspect, 0.396) * zoom
  return { yaw, slope, shiftX: (left + right) / (2 * slope * aspect), shiftY: (top + bottom) / (2 * slope) - 0.038 }
}
