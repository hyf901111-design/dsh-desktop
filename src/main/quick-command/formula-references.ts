import { address, parseRange, type Range } from '../../shared/spreadsheet/workbook'

type Field = { formula?: unknown }
type Source = { sheetId: string; name: string; samples: { range: string; cells: unknown[][] }[] }
type Formula = { sheet: string; row: number; col: number; expression: string; proposed: boolean }
type Update = { sheetId: string; range: string; cells: unknown[][] }
type Reference = { sheet: string; range: Range }

// Inspect only A1 references in the revision already admitted by the
// workspace. No formula is executed. A quoted text argument is not a
// dependency, and a range must not be expanded into millions of cells.
function* references(node: Formula, sheets: Map<string, string>): Generator<Reference> {
  const expr = node.expression.replace(/"(?:[^"]|"")*"/gu, '""')
  const ref =
    /(?<![\p{L}\d_.])(?:(?:'((?:[^']|'')+)'|([\p{L}\d_.]+))!)?(\$?[a-z]{1,3}\$?[1-9]\d{0,6}(?:\s*:\s*\$?[a-z]{1,3}\$?[1-9]\d{0,6})?|\$?[a-z]{1,3}\s*:\s*\$?[a-z]{1,3}|\$?[1-9]\d{0,6}\s*:\s*\$?[1-9]\d{0,6})(?![\p{L}\d_.!]|[ \t]*\()/giu
  for (const m of expr.matchAll(ref)) {
    const tab = m[1]?.replaceAll("''", "'") ?? m[2]
    const sheet = tab ? sheets.get(tab.toLowerCase()) : node.sheet
    if (!sheet) continue
    const area = m[3]!.replace(/[$\s]/gu, '')
    const [a, b] = area.split(':')
    if (/^[a-z]+:/iu.test(area)) {
      const box = parseRange(a + '1:' + b + '1')
      yield { sheet, range: { ...box, r1: Infinity } }
    } else if (/^\d+:/u.test(area)) {
      const box = parseRange('A' + a + ':A' + b)
      yield { sheet, range: { ...box, c1: Infinity } }
    } else yield { sheet, range: parseRange(area) }
  }
}

export function checkFormulaReferences(sources: Source[], updates: Update[]) {
  const names = new Map(sources.map((source) => [source.name.toLowerCase(), source.sheetId]))
  const pending = new Map<string, Formula>()
  function scan(sheet: string, grid: Pick<Update, 'range' | 'cells'>, proposed: boolean) {
    const { r0, c0 } = parseRange(grid.range)
    grid.cells.forEach((values, i) =>
      values.forEach((item, j) => {
        const expression = (item as Field | null)?.formula
        const row = r0 + i,
          col = c0 + j,
          key = sheet + ':' + address(row, col)
        if (typeof expression === 'string') pending.set(key, { sheet, row, col, expression, proposed })
        else if (proposed) pending.delete(key)
      }),
    )
  }
  for (const source of sources) for (const grid of source.samples) scan(source.sheetId, grid, false)
  for (const update of updates) scan(update.sheetId, update, true)

  const active = new Set<Formula>(),
    done = new Set<Formula>()
  let checks = 0
  function visit(cell: Formula) {
    if (done.has(cell)) return
    if (active.has(cell)) throw Error('公式会循环引用 ' + address(cell.row, cell.col) + '，未修改工作表')
    if (active.size >= 256) throw Error('公式的依赖层数过多，请分段计算')
    active.add(cell)
    for (const { sheet, range } of references(cell, names)) {
      for (const other of pending.values()) {
        if (++checks > 2_000_000) throw Error('公式的引用范围过大，请缩小范围')
        if (
          other.sheet === sheet &&
          other.row >= range.r0 &&
          other.row <= range.r1 &&
          other.col >= range.c0 &&
          other.col <= range.c1
        )
          visit(other)
      }
    }
    active.delete(cell)
    done.add(cell)
  }
  for (const item of pending.values()) if (item.proposed) visit(item)
}
