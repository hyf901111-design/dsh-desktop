import { primaryShortcutModifier } from '../../shared/keyboard-shortcuts'
import type { FactoryBoardItem } from './board'
import {connectorInBounds} from './board-connections'

type Point = { x: number; y: number }
export type SelectionMode = 'replace' | 'add' | 'toggle'

export function boardSelectionMode(event: Pick<PointerEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>, platform?: string): SelectionMode {
  return primaryShortcutModifier(event, platform) ? 'toggle' : event.shiftKey ? 'add' : 'replace'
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

/** Frame order is independent of object selection, including in older saved boards. */
export function framesBelowContent(items: FactoryBoardItem[]): FactoryBoardItem[] {
  const frames = items.filter(item => item.kind === 'frame')
  return frames.every((frame, index) => items[index] === frame)
    ? items : [...frames, ...items.filter(item => item.kind !== 'frame')]
}

/** Raise selected foreground objects, with the item picked last in front. */
export function raiseBoardItems(items: FactoryBoardItem[], selected: ReadonlySet<string>, last?: string) {
  if (!selected.size) return items
  const front: FactoryBoardItem[] = [], back: FactoryBoardItem[] = []
  let picked: FactoryBoardItem | undefined
  for (const item of items) {
    if (item.kind === 'frame' || !selected.has(item.id)) back.push(item)
    else if (item.id === last) picked = item
    else front.push(item)
  }
  if (picked) front.push(picked)
  return front.every((item, index) => item === items[back.length + index]) ? items : back.concat(front)
}

export function boardMarqueeBounds(start: Point, end: Point) {
  return { x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(start.x - end.x), height: Math.abs(start.y - end.y) }
}

export function itemsInBoardMarquee(items: FactoryBoardItem[], bounds: ReturnType<typeof boardMarqueeBounds>, startingFrame?: string) {
  const right = bounds.x + bounds.width, bottom = bounds.y + bounds.height
  return items.filter(item => {
    if(item.kind==='connector') return connectorInBounds(item,bounds)
    const endX = item.x + item.width, endY = item.y + item.height
    // An enclosing frame is workspace when selecting its contents. Crossing
    // its edge from outside still selects it, like any other object.
    if (item.kind === 'frame' && (item.id === startingFrame ||
        (item.x < bounds.x && item.y < bounds.y && endX > right && endY > bottom))) return false
    return item.x <= right && endX >= bounds.x && item.y <= bottom && endY >= bounds.y
  }).map(item => item.id)
}
