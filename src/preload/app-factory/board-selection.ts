import type { FactoryBoardItem } from './board'

type Point = { x: number; y: number }
export type SelectionMode = 'replace' | 'add' | 'toggle'

export function boardSelectionMode(event: PointerEvent): SelectionMode {
  return event.metaKey || event.ctrlKey ? 'toggle' : event.shiftKey ? 'add' : 'replace'
}

export function selectBoardItems(previous: ReadonlySet<string>, ids: string[], mode: SelectionMode) {
  if (mode === 'replace') return new Set(ids)
  const next = new Set(previous)
  for (const id of ids) {
    if (mode === 'toggle' && previous.has(id)) next.delete(id)
    else next.add(id)
  }
  return next
}

export function boardMarqueeBounds(start: Point, end: Point) {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
}

export function itemsInBoardMarquee(items: FactoryBoardItem[], bounds: ReturnType<typeof boardMarqueeBounds>, startingFrame?: string) {
  const right = bounds.x + bounds.width, bottom = bounds.y + bounds.height
  return items.filter(item => {
    const endX = item.x + item.width, endY = item.y + item.height
    // An enclosing frame is workspace when selecting its contents. Crossing
    // its edge from outside still selects it, like any other object.
    if (item.kind === 'frame' && (item.id === startingFrame ||
        (item.x < bounds.x && item.y < bounds.y && endX > right && endY > bottom))) return false
    return item.x <= right && endX >= bounds.x && item.y <= bottom && endY >= bounds.y
  }).map(item => item.id)
}
