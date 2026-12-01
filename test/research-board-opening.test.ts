import { expect, it, vi } from 'vitest'
import { savedBoardHasNodes } from '../src/preload/research-board-opening'

it('distinguishes untouched, cleared, legacy and loaded boards without creating workspaces', () => {
  const read = vi.fn((_key: string): string | null => null)
  const local = vi.fn((_key: string): string | null => null)
  const win = {
    dshDesktop: { researchCanvasStorage: { getItem: read } },
    localStorage: { getItem: local }
  } as unknown as Window
  expect(savedBoardHasNodes('new', undefined, false, win)).toBe(false)
  read.mockImplementation((key) => (key.includes('artifacts') ? ' [ ] ' : '[]'))
  expect(savedBoardHasNodes('cleared', undefined, false, win)).toBe(false)
  read.mockReturnValue(null)
  local.mockImplementation((key) =>
    key.endsWith(':archive') && key.includes('files') ? '[{"id":"file"}]' : null
  )
  expect(savedBoardHasNodes('archive', undefined, false, win)).toBe(true)
  read.mockClear()
  expect(savedBoardHasNodes('opened', { files: [], artifacts: [] }, false, win)).toBe(false)
  expect(savedBoardHasNodes('occupied', { artifacts: [{}] }, false, win)).toBe(true)
  expect(savedBoardHasNodes('shared', undefined, true, win)).toBe(false)
  expect(savedBoardHasNodes('shared', { files: [{}] }, true, win)).toBe(true)
  expect(read).not.toHaveBeenCalled()
})

it('uses the compact desktop presence reply and checks legacy local storage only for an unregistered key', () => {
  const getItem = vi.fn(() => {
    throw Error('The card contents must not cross IPC for an opening hint')
  })
  const hasNodes = vi.fn((_key: string): boolean | null => false),
    legacy = vi.fn((_key: string): string | null => null)
  const win = {
    dshDesktop: { researchCanvasStorage: { getItem, hasNodes } },
    localStorage: { getItem: legacy }
  } as unknown as Window
  expect(savedBoardHasNodes('local', undefined, false, win)).toBe(false)
  expect(legacy).not.toHaveBeenCalled()
  hasNodes.mockImplementation((key) => (key.includes('artifacts') ? null : false))
  legacy.mockReturnValue('[{"id":"legacy-card"}]')
  expect(savedBoardHasNodes('local', undefined, false, win)).toBe(true)
  expect(getItem).not.toHaveBeenCalled()
})
