import type { OfficeHit } from '../../shared/command-office'
import { address } from '../../shared/spreadsheet/workbook'
import type { SheetEngine } from './engine'

// Sheet cells are not DOM elements. Use the workbook's measured row &
// column edges and the actual viewport under the pointer (including the
// fixed panes). At a gridline, outside a cell, or in a merge, decline.
function interval(edges: ArrayLike<number>, p: number) {
  let l = 0,
    r = edges.length
  while (l < r) {
    const mid = (l + r) >>> 1
    if (edges[mid]! <= p) l = mid + 1
    else r = mid
  }
  if (l >= edges.length) return
  const start = l ? edges[l - 1]! : 0
  const end = edges[l]!
  if (p - start < 1 || end - p < 1) return
  return { start, end, index: l }
}

export function officeCell(grid: HTMLElement, engine: SheetEngine, x: number, y: number): OfficeHit | undefined {
  const doc = grid.ownerDocument
  const node = doc.elementFromPoint(x, y)
  if (
    !node?.matches('canvas') ||
    !grid.contains(node) ||
    !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  )
    return
  const box = grid.getBoundingClientRect()
  const sx = box.width / grid.clientWidth,
    sy = box.height / grid.clientHeight
  if (!(sx > 0 && sy > 0 && Number.isFinite(sx + sy))) return
  const dx = (x - box.left) / sx,
    dy = (y - box.top) / sy
  const area = engine.pointViewport(dx, dy)
  if (!area) return
  const { sheet, rows, columns, view, zoom, headerX, headerY } = area
  const ox = headerX - view.viewportScrollX,
    oy = headerY - view.viewportScrollY
  const column = interval(columns, dx / zoom - ox),
    row = interval(rows, dy / zoom - oy)
  if (!column || !row) return
  const merge = sheet.getSheet().getCellInfoInMergeData(row.index, column.index)
  if (merge.isMerged || merge.isMergedMainCell) return
  const left = (column.start + ox) * zoom,
    right = (column.end + ox) * zoom
  const top = (row.start + oy) * zoom,
    bottom = (row.end + oy) * zoom
  if (
    left < view.left - 1 ||
    top < view.top - 1 ||
    right > view.left + (view.width ?? 0) + 1 ||
    bottom > view.top + (view.height ?? 0) + 1
  )
    return
  const cx = box.left + ((left + right) / 2) * sx,
    cy = box.top + ((top + bottom) / 2) * sy
  if (doc.elementFromPoint(cx, cy) !== node) return
  return {
    unit: sheet.getSheetId(),
    key: address(row.index, column.index),
    node,
    left: box.left + left * sx,
    top: box.top + top * sy,
    width: (right - left) * sx,
    height: (bottom - top) * sy,
  }
}
