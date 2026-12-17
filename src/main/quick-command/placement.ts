import type { Display, Rectangle } from 'electron'

export const rowHeight = 36, closeSize = 20, overlap = 5

// Electron window and screen coordinates are already in device-independent
// pixels. Center horizontally on the display, even if the dock is on one side.
export function commandBounds(display: Pick<Display, 'bounds'|'workArea'>) {
  const { bounds, workArea } = display
  const width = Math.min(240, workArea.width - 2*overlap)
  const center = bounds.x + Math.round((bounds.width - width)/2)
  const x = Math.max(workArea.x+overlap, Math.min(center, workArea.x+workArea.width-width-overlap))
  return { x, y:workArea.y + 14, width }
}

export function overCommand(rect: Rectangle, point: {x:number; y:number}, includeClose: boolean) {
  const dx = point.x - rect.x, dy = point.y - rect.y
  if (dx >= 0 && dy >= 0 && dx < rect.width && dy < rect.height) return true
  return includeClose && dx >= -overlap && dy >= -overlap &&
    dx < closeSize-overlap && dy < closeSize-overlap
}
