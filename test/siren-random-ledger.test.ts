import { expect, it, vi } from 'vitest'
import { ledger } from '../scripts/siren-random/lab/ledger'
import { ClientCapabilityService } from '../src/main/state/client-capability-service'
import { createWorkHost } from '../src/main/quick-command/workspace-host'
import { WorkspaceRunner } from '../src/main/quick-command/workspace'

vi.mock('electron', () => ({ dialog: {}, nativeImage: {} }))

function sample() {
  return Object.fromEntries([
    ['门店', '库存', '计划', '订单'],
    ['滨江', 80, 45, 26],
    ['西湖', 64, 31, 48],
    ['南山', 71, 52, 43],
    ['黄山', 55, 36, 62],
  ].flatMap((row, r) => row.map((cell, i) => ['ABCD'[i]! + (r + 1), cell] as const)))
}

it('persists visible manual edits and undo only within the current synthetic table', () => {
  let live = true
  const initial = sample()
  const book = ledger(initial, () => live, vi.fn())
  try {
    const start = book.snapshot()
    expect(start).toMatchObject({ invalid: false, cells: initial, undo: false })
    const change = book.edit(start.revision, 'C3', 735)
    expect(change).toMatchObject({ invalid: false, cells: { ...initial, C3: 735 }, undo: true })
    expect(() => book.edit(start.revision, 'C4', 77)).toThrow()
    expect(() => book.edit(change.revision, 'A2', '=2+2')).toThrow()
    expect(() => book.edit(change.revision, 'B3', 'text')).toThrow()
    expect(() => book.edit(change.revision, 'E4', 191)).toThrow()
    const undo = book.edit(change.revision, 'undo', null)
    expect(undo.cells).toEqual(initial)
    live = false
    expect(() => book.edit(undo.revision, 'B5', 20)).toThrow()
  } finally {
    book.close()
  }
  expect(() => book.position()).toThrow()
})

it('publishes cells from the saved receipt of the real runner, with no model or user documents', async () => {
  const initial = sample()
  const publish = vi.fn()
  const model = vi.fn(async (): Promise<never> => { throw Error('No planning backend') })
  const book = ledger(initial, () => true, publish)
  const client = new ClientCapabilityService({
    owner: () => 'fixture', canRead: () => true, canWrite: () => true, scheduled: () => false,
    canvasAvailable: () => false, canvas: vi.fn(), window: vi.fn(), send: vi.fn(), spreadsheet: book.service,
  })
  try {
    client.bind({ sessionId: 'test-spreadsheet', mode: 'spreadsheet', active: true })
    const host = createWorkHost({ capabilities: client, model, undoPresentation: vi.fn() })
    const runner = new WorkspaceRunner({ ...host, editor: async () => book.position(), create: model })
    const run = (text: string, local = text) =>
      runner.run({ text, local, binding: runner.current() }, new AbortController().signal, vi.fn())
    await run('把西湖的库存改成七十二', '把西湖的库存改成72')
    expect(book.snapshot()).toMatchObject({ invalid: false, cells: { ...initial, B3: 72 } })
    expect(publish).toHaveBeenCalledWith(book.snapshot())
    await run('撤销上一步')
    expect(book.snapshot().cells).toEqual(initial)
    expect(model).not.toHaveBeenCalled()
  } finally {
    client.dispose()
    book.close()
  }
})
