import type { FactoryBoardItem } from './board'

export type BoardPoint = { x: number; y: number }
type Bounds = BoardPoint & { width: number; height: number }
type Side = 'left' | 'right' | 'top' | 'bottom'
export type ConnectorEnd = BoardPoint & { anchor?: { itemId: string; side: Side; fraction: number } }
export type BoardConnector = Bounds & {
  id: string
  kind: 'connector'
  style: 'straight' | 'elbow'
  start: ConnectorEnd
  end: ConnectorEnd
}

const sides: Side[] = ['left', 'right', 'top', 'bottom']
const portClearance = 18
const copyOffset = 16
const horizontal = (side: Side) => side === 'left' || side === 'right'
const direction = (side: Side) => side === 'left' || side === 'top' ? -1 : 1

function port(item: Bounds, side: Side, fraction: number): BoardPoint {
  if (horizontal(side)) {
    return { x: side === 'right' ? item.x + item.width : item.x, y: item.y + item.height * fraction }
  }
  return { x: item.x + item.width * fraction, y: side === 'bottom' ? item.y + item.height : item.y }
}

export function snapConnectorEnd(point: BoardPoint, items: FactoryBoardItem[], tolerance: number): ConnectorEnd {
  let best = point as ConnectorEnd
  let bestDistance = Infinity
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]!
    if (item.kind === 'connector' || item.kind === 'arrow' || item.kind === 'pen') continue
    const inside = point.x >= item.x && point.x <= item.x + item.width &&
      point.y >= item.y && point.y <= item.y + item.height

    let nearest: ConnectorEnd | undefined
    let nearestDistance = Infinity
    for (const side of sides) {
      const alongEdge = horizontal(side)
        ? (point.y - item.y) / Math.max(item.height, 1)
        : (point.x - item.x) / Math.max(item.width, 1)
      const fraction = Math.max(0, Math.min(1, alongEdge))
      const position = port(item, side, fraction)
      const distance = Math.hypot(point.x - position.x, point.y - position.y)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearest = { ...position, anchor: { itemId: item.id, side, fraction } }
      }
    }
    if (!nearest) continue
    // A control under the pointer takes priority. A frame's interior stays available for drawing.
    if (inside && item.kind !== 'frame') return nearest
    if (nearestDistance <= tolerance && nearestDistance < bestDistance) {
      best = nearest
      bestDistance = nearestDistance
    }
  }
  return best
}

function outsidePort(point: ConnectorEnd): BoardPoint {
  if (!point.anchor) return point
  const { side } = point.anchor
  const offset = portClearance * direction(side)
  return horizontal(side) ? { x: point.x + offset, y: point.y } : { x: point.x, y: point.y + offset }
}

export function connectorRoute({ style, start, end }: Pick<BoardConnector, 'style' | 'start' | 'end'>): BoardPoint[] {
  if (style === 'straight') return [start, end]
  const startSide = start.anchor?.side
  const endSide = end.anchor?.side
  const verticalGap = Math.abs(end.y - start.y) > Math.abs(end.x - start.x)
  const startsAcross = startSide ? horizontal(startSide) : endSide ? horizontal(endSide) : !verticalGap
  const endsAcross = endSide ? horizontal(endSide) : startsAcross
  if (startsAcross !== endsAcross) {
    const bend = startsAcross ? { x: end.x, y: start.y } : { x: start.x, y: end.y }
    const awayFromStart = startsAcross ? bend.x - start.x : bend.y - start.y
    const awayFromEnd = endsAcross ? bend.x - end.x : bend.y - end.y
    if ((!startSide || awayFromStart * direction(startSide) >= 0) &&
        (!endSide || awayFromEnd * direction(endSide) >= 0)) {
      return [start, bend, end]
    }
    // Approach each bound edge from outside if a direct turn would cross through a control.
    const first = outsidePort(start)
    const last = outsidePort(end)
    return [start, first, startsAcross ? { x: first.x, y: last.y } : { x: last.x, y: first.y }, last, end]
  }

  const from = startsAcross ? start.x : start.y
  const to = startsAcross ? end.x : end.y
  // Two ports facing away from each other need a path around their endpoints.
  if (startSide && endSide && startSide !== endSide && (to - from) * direction(startSide) < 0) {
    const first = outsidePort(start)
    const last = outsidePort(end)
    if (startsAcross) {
      const lane = Math.min(start.y, end.y) - 24
      return [start, first, { x: first.x, y: lane }, { x: last.x, y: lane }, last, end]
    }
    const lane = Math.min(start.x, end.x) - 24
    return [start, first, { x: lane, y: first.y }, { x: lane, y: last.y }, last, end]
  }

  let bend = (from + to) / 2
  if (startSide && startSide === endSide) {
    bend = direction(startSide) > 0 ? Math.max(from, to) + portClearance : Math.min(from, to) - portClearance
  }
  return startsAcross
    ? [start, { x: bend, y: start.y }, { x: bend, y: end.y }, end]
    : [start, { x: start.x, y: bend }, { x: end.x, y: bend }, end]
}

export function makeConnector(id: string, style: BoardConnector['style'], start: ConnectorEnd, end: ConnectorEnd): BoardConnector {
  const route = connectorRoute({ style, start, end })
  const xs = route.map(point => point.x)
  const ys = route.map(point => point.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return {
    id, kind: 'connector', style, start, end, x, y,
    width: Math.max(1, Math.max(...xs) - x),
    height: Math.max(1, Math.max(...ys) - y)
  }
}

/** Keep absolute fallbacks current so deleting a control can detach a port without moving its endpoint. */
export function resolveBoardConnections(items: FactoryBoardItem[]): FactoryBoardItem[] {
  if (!items.some(item => item.kind === 'connector')) return items
  const owners = new Map(items.map(item => [item.id, item]))
  function resolve(end: ConnectorEnd): ConnectorEnd {
    if (!end.anchor) return end
    const owner = owners.get(end.anchor.itemId)
    if (!owner || owner.kind === 'connector') return { x: end.x, y: end.y }
    const position = port(owner, end.anchor.side, end.anchor.fraction)
    return position.x === end.x && position.y === end.y ? end : { ...end, ...position }
  }
  return items.map(item => {
    if (item.kind !== 'connector') return item
    const start = resolve(item.start)
    const end = resolve(item.end)
    return start === item.start && end === item.end ? item : makeConnector(item.id, item.style, start, end)
  })
}

export function moveBoardItems(items: FactoryBoardItem[], ids: ReadonlySet<string>, dx: number, dy: number): FactoryBoardItem[] {
  return resolveBoardConnections(items.map(item => {
    if (!ids.has(item.id)) return item
    if (item.kind !== 'connector') return { ...item, x: item.x + dx, y: item.y + dy }
    const movingWithControl = [item.start, item.end].some(point => point.anchor && ids.has(point.anchor.itemId))
    const move = (point: ConnectorEnd) => movingWithControl && point.anchor ? point : { x: point.x + dx, y: point.y + dy }
    return makeConnector(item.id, item.style, move(item.start), move(item.end))
  }))
}

export function copyBoardItems(items: FactoryBoardItem[], selected: ReadonlySet<string>, newId: () => string): FactoryBoardItem[] {
  const sources = items.filter(item => selected.has(item.id))
  const ids = new Map(sources.map(item => [item.id, newId()]))
  function copyEnd(point: ConnectorEnd): ConnectorEnd {
    const copy = { x: point.x + copyOffset, y: point.y + copyOffset }
    const owner = point.anchor && ids.get(point.anchor.itemId)
    return point.anchor && owner ? { ...copy, anchor: { ...point.anchor, itemId: owner } } : copy
  }
  return sources.map(item => {
    const id = ids.get(item.id)!
    return item.kind === 'connector'
      ? makeConnector(id, item.style, copyEnd(item.start), copyEnd(item.end))
      : { ...item, id, x: item.x + copyOffset, y: item.y + copyOffset }
  })
}

/** Clip the actual line segments. Empty space between an elbow's segments stays usable canvas. */
export function connectorInBounds(item: BoardConnector, box: Bounds): boolean {
  const route = connectorRoute(item)
  for (let i = 1; i < route.length; i++) {
    const start = route[i - 1]!
    const end = route[i]!
    let entry = 0
    let exit = 1
    for (const [origin, delta, min, max] of [
      [start.x, end.x - start.x, box.x, box.x + box.width],
      [start.y, end.y - start.y, box.y, box.y + box.height]
    ] as const) {
      if (!delta) {
        if (origin < min || origin > max) {
          exit = -1
          break
        }
        continue
      }
      const first = (min - origin) / delta
      const last = (max - origin) / delta
      entry = Math.max(entry, Math.min(first, last))
      exit = Math.min(exit, Math.max(first, last))
    }
    if (entry <= exit) return true
  }
  return false
}
