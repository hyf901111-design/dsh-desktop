import { stacks } from './library-targets'

// Facings on the two shelves either side of the optical axis. Both the
// physical boards and the desktop's book covers use these dimensions.
export const aisleShelf = {base: .175, step: .423, face: .434, bay: 1.292}
export const wallShelf = {base: .675, step: .471, face: .422}
export const shelfDistance = 1.32

export function shelfEye(slot: number, reverse = false) {
  const bank = stacks[slot]!
  const wall = slot >= 4
  const board = wall ? wallShelf : aisleShelf
  // Stand inside the aisle. Only the free-standing cases have two faces.
  const sign = !wall && reverse ? -1 : 1
  return {
    x: bank.x + (wall ? 0 : sign * aisleShelf.bay / 2),
    y: board.base + (wall ? 3 : 2) * board.step,
    z: bank.z + sign * (board.face + shelfDistance),
    pitch: 0, yaw: sign > 0 ? 0 : Math.PI,
  }
}

export function shelfLayout(slot: number, width: number, height: number) {
  const pitch = slot >= 4 ? wallShelf.step : aisleShelf.step
  const row = Math.max(1, Math.min(height / 3.33, width / 1.72, 306))
  const columns = Math.min(4, Math.max(1, Math.floor((width - 24) / (.713 * row))))
  const fov = Math.atan(Math.max(1, height) * pitch / (2 * row * shelfDistance)) * 360 / Math.PI
  return { row, columns, fov, perspective: shelfDistance / pitch * row }
}
