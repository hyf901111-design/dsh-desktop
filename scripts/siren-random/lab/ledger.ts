import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { SpreadsheetService } from '../../../src/main/spreadsheet/service'
import { SpreadsheetStore, type WorkbookRecord } from '../../../src/main/spreadsheet/store'
import { applyOperations, blankWorkbook, inspectWorkbook } from '../../../src/shared/spreadsheet/workbook'

type Cell = number | string
export type ShownBook = { revision: number; cells: Record<string, Cell>; undo: boolean; invalid: boolean }
const sheetId = 'sheet-1'
const range = 'A1:D5'
const address = /^[A-D][1-5]$/

function valid(ref: string, value: unknown): value is Cell {
  if (!address.test(ref)) return false
  if (ref[1] === '1' || ref[0] === 'A')
    return typeof value === 'string' && /^\p{Script=Han}{2,12}$/u.test(value)
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 99999
}

function workbook(cells: Record<string, Cell>) {
  const matrix = Array.from({ length: 5 }, (_, n) =>
    Array.from('ABCD', (column) => {
      const ref = column + (n + 1)
      const value = cells[ref]
      if (!valid(ref, value)) throw Error('Unexpected table cell ' + ref)
      return value
    }),
  )
  return applyOperations(blankWorkbook('siren-lab', '门店周报'), [{ op: 'write', sheetId, range, cells: matrix }])
}

// Both visible edits and voice operations use a private instance of the normal
// store. No account, session path, formula or file ever comes from a prompt.
export function ledger(initial: Record<string, Cell>, live: () => boolean, publish: (value: ShownBook) => void) {
  const template = workbook(initial)
  const folder = mkdtempSync(join(tmpdir(), 'siren-sheet-'))
  const store = new SpreadsheetStore(folder)
  const key = { owner: 'fixture', sessionId: 'test-spreadsheet' }
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    rmSync(folder, { recursive: true, force: true })
  }
  try {
    store.create(key, 0, template)
  } catch (error) {
    close()
    throw error
  }
  function snapshot(row: WorkbookRecord = store.load(key)): ShownBook {
    if (closed || !row.workbook) throw Error('Inactive workbook')
    const grid = inspectWorkbook(row.workbook, sheetId, range).cells.flat()
    const cells: Record<string, Cell> = {}
    const invalid = grid.some((item) => !valid(item.address, item.value) || !!item.formula)
    for (const item of grid) cells[item.address] = item.value as Cell
    // Rebuild only the visible values. Hidden changes (including styles or a
    // new sheet) must also fail the observation.
    const expected = invalid ? undefined : applyOperations(template, [
      { op: 'write', sheetId, range, cells: Array.from({ length: 5 }, (_, i) => grid.slice(i * 4, i * 4 + 4).map(c => c.value)) },
    ])
    return { revision: row.revision, cells, undo: !!row.lastAction, invalid: invalid || !isDeepStrictEqual(row.workbook, expected) }
  }
  function check() {
    if (closed || !live()) throw Error('Inactive workbook')
  }
  const service = new SpreadsheetService(store, {
    async flush() { check() },
    changed(_, row) {
      check()
      publish(snapshot(row))
    },
  })
  function edit(revision: number, ref: string, value: unknown) {
    check()
    const row = store.load(key)
    if (revision !== row.revision) throw Error('Stale edit')
    if (ref === 'undo' && row.lastAction) {
      return snapshot(store.undo(key, randomUUID(), { revision, actionId: row.lastAction }))
    }
    if (!valid(ref, value)) throw Error('Invalid input')
    return snapshot(store.apply(key, randomUUID(), {
      revision, operations: [{ op: 'write', sheetId, range: ref, cells: [[value]] }],
    }))
  }
  return {
    service, snapshot, close, edit,
    position() {
      check()
      return { sheetId, range: 'A1', revision: store.load(key).revision }
    },
  }
}
