import type { Cell, Workbook } from '../../shared/spreadsheet/workbook'

// Compare two persisted JSON revisions, not the editor's working copy.
// Structural edits, formulas, rich text, styles and changes to any other
// sheet still go through a complete installation. A false negative is safe.
function sameExcept(a: object, b: object, omit: string) {
  const { [omit]: _, ...old } = a as Record<string, unknown>
  const { [omit]: __, ...next } = b as Record<string, unknown>
  return JSON.stringify(old) === JSON.stringify(next)
}
const literal = (cell: Cell) =>
  !cell.f &&
  !cell.p &&
  !cell.si &&
  ((typeof cell.v === 'number' && Number.isFinite(cell.v) && cell.t === 2) ||
    (typeof cell.v === 'string' && cell.t === 1 && cell.v.length > 0 && !cell.v.startsWith('=')))
export function visibleValues(old: Workbook, next: Workbook, active: string) {
  if (old.id !== next.id || !old.sheets[active] || !sameExcept(old, next, 'sheets')) return
  if (Object.keys(old.sheets).length !== Object.keys(next.sheets).length) return
  const changes: { row: number; col: number; before: Cell; after: Cell }[] = []
  let count = 0
  for (const [id, previous] of Object.entries(old.sheets)) {
    const current = next.sheets[id]
    if (!current || !sameExcept(previous, current, 'cellData')) return
    const rows = Object.keys(previous.cellData)
    if (rows.length > 20000 || rows.length !== Object.keys(current.cellData).length) return
    for (const index of rows) {
      const row = Number(index)
      const a = previous.cellData[row]!,
        b = current.cellData[row]
      if (!b || Object.keys(a).length !== Object.keys(b).length) return
      for (const key of Object.keys(a)) {
        const col = Number(key)
        const before = a[col]!,
          after = b[col]
        if (!after || ++count > 20000) return
        if (before === after) continue
        if (before.v === after.v && before.t === after.t) {
          if (
            before.v !== undefined &&
            before.t !== undefined &&
            Object.keys(before).length === 2 &&
            Object.keys(after).length === 2
          )
            continue
          if (JSON.stringify(before) === JSON.stringify(after)) continue
          return
        }
        // Writes invalidate derived values in the persisted workbook.
        // Leave unchanged formulas to Univer's own dependency graph.
        const { v: _oldValue, t: _oldType, ...left } = before,
          { v, t, ...right } = after
        if (JSON.stringify(left) !== JSON.stringify(right)) return
        if (before.f && v === undefined && t === undefined) continue
        if (id !== active || !literal(before) || !literal(after) || changes.length >= 256) return
        changes.push({ row, col, before, after })
      }
    }
  }
  return changes.length ? changes : undefined
}
