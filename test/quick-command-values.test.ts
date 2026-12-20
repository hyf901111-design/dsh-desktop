import { expect, it } from 'vitest'
import { visibleValues } from '../src/preload/spreadsheet/command-values'
import { applyOperations, blankWorkbook, type Workbook } from '../src/shared/spreadsheet/workbook'

const active = 'sheet-1'
const apply = (book: Workbook, range: string, cells: unknown[][], sheetId = active) =>
  applyOperations(book, [{ op: 'write', sheetId, range, cells }])
function fixture() {
  const before = apply(blankWorkbook('book'), 'A1:C1', [[5, 2, { formula: '=A1+B1' }]])
  const row = before.sheets[active]!.cellData[0]!
  row[0]!.s = { bl: 1 }
  Object.assign(row[2]!, { v: 7, t: 2 })
  const after = apply(before, 'A1:B1', [[11, 'changed']])
  return { before, after }
}
it('patches only existing scalar values and lets the engine recalculate dependencies', () => {
  const { before, after } = fixture()
  const changes = visibleValues(before, after, active)
  expect(changes).toEqual([
    { row: 0, col: 0, before: { v: 5, t: 2, s: { bl: 1 } }, after: { v: 11, t: 2, s: { bl: 1 } } },
    { row: 0, col: 1, before: { v: 2, t: 2 }, after: { v: 'changed', t: 1 } },
  ])
  expect(after.sheets[active]!.cellData[0]![2]).toEqual({ f: '=A1+B1' })
  expect(before.sheets[active]!.cellData[0]![2]!.v).toBe(7)
  expect(visibleValues(after, structuredClone(after), active)).toBeUndefined()
})
it('does not partially patch a mixed structural, format, formula or rich-text change', () => {
  const { before, after } = fixture()
  const edit = (mutate: (book: Workbook) => void) => {
    const book = structuredClone(after)
    mutate(book)
    expect(visibleValues(before, book, active)).toBeUndefined()
  }
  edit((b) => (b.id = 'another'))
  edit((b) => (b.name = 'Renamed'))
  edit((b) => (b.styles.tint = { cl: { rgb: '#FAFAFA' } }))
  edit((b) => (b.sheets[active]!.rowCount += 1))
  edit((b) => (b.sheets[active]!.cellData[0]![0]!.s = { bl: 0 }))
  edit((b) => (b.sheets[active]!.cellData[0]![2]!.f = '=A1-B1'))
  edit((b) => (b.sheets[active]!.cellData[0]![2]!.v = 9))
  edit((b) => (b.sheets[active]!.cellData[0]![1]!.p = { body: { dataStream: 'x' } }))
  edit((b) => (b.sheets[active]!.cellData[0]![1]!.v = '=A1'))
  edit((b) => (b.sheets[active]!.cellData[0]![1]!.t = 3))
  edit((b) => delete b.sheets[active]!.cellData[0]![1])
  edit((b) => (b.sheets[active]!.cellData[0]![3] = { v: 9, t: 2 }))
  expect(visibleValues(before, after, 'other')).toBeUndefined()
})
it('rejects changes on a second sheet even with a valid active-sheet patch', () => {
  const { before } = fixture()
  const book = apply(
    applyOperations(before, [{ op: 'addSheet', sheetId: 'other', name: 'Other' }]),
    'B1',
    [[9]],
    'other',
  )
  const changed = apply(book, 'A1', [[8]])
  expect(visibleValues(book, changed, active)).toHaveLength(1)
  expect(visibleValues(book, changed, 'other')).toBeUndefined()
  expect(visibleValues(book, apply(changed, 'B1', [[7]], 'other'), active)).toBeUndefined()
})
it('bounds the amount of work on the interactive path', () => {
  const rows = (n: number, value: number) => Array.from({ length: n }, () => [value])
  const book = apply(blankWorkbook('large'), 'A1:A257', rows(257, 4))
  expect(visibleValues(book, apply(book, 'A1:A256', rows(256, 8)), active)).toHaveLength(256)
  expect(visibleValues(book, apply(book, 'A1:A257', rows(257, 8)), active)).toBeUndefined()
})
