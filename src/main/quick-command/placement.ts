import type { Display, Rectangle } from 'electron'

export const rowHeight = 36, closeSize = 20, overlap = 5

// Electron window and screen coordinates are already in device-independent
// pixels. Center horizontally on the display, even if the dock is on one side.
export function commandBounds(display: Pick<Display, 'bounds'|'workArea'>, pointer?: {x:number; y:number}) {
  const { bounds, workArea } = display
  const width = Math.min(240, workArea.width - 2*overlap)
  const center = bounds.x + Math.round((bounds.width - width)/2)
  const x = Math.max(workArea.x+overlap, Math.min(center, workArea.x+workArea.width-width-overlap))
  const y = workArea.y + 14
  // Do not slide the capsule or its close button under a pointer parked
  // on a toolbar. This is an opening position, never a mouse-move handler.
  if (pointer && overCommand({x,y,width,height:rowHeight},pointer,true)) {
    const gap = 20
    const left = pointer.x - gap - width
    const right = pointer.x + gap
    const roomLeft = left >= workArea.x + overlap
    const roomRight = right + width <= workArea.x + workArea.width - overlap
    if (roomLeft || roomRight)
      return {x:roomLeft && (!roomRight || x-left <= right-x) ? left : right,y,width}
    if (pointer.y+gap+rowHeight <= workArea.y+workArea.height) return {x,y:pointer.y+gap,width}
  }
  return { x, y, width }
}

export function overCommand(rect: Rectangle, point: {x:number; y:number}, includeClose: boolean) {
  const dx = point.x - rect.x, dy = point.y - rect.y
  if (dx >= 0 && dy >= 0 && dx < rect.width && dy < rect.height) return true
  return includeClose && dx >= -overlap && dy >= -overlap &&
    dx < closeSize-overlap && dy < closeSize-overlap
}
