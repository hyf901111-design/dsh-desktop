// @vitest-environment happy-dom

import { expect, it, vi } from 'vitest'
import { mountHistoryIndexProgress } from '../src/preload/history-index-progress'

it('shows the index percentage immediately before the workspace add button and clears it after indexing', async () => {
  document.body.innerHTML = '<aside data-dsh-sidebar-root><div><button data-sidebar-add-workspace></button></div></aside>'
  const channel = 'history:index-progress'
  const listeners = new Map<string, (event: unknown, value: unknown) => void>()
  let resolveSnapshot: (value: unknown) => void = () => {}
  const ipc = {
    invoke: vi.fn(() => new Promise(resolve => { resolveSnapshot = resolve })),
    on: vi.fn((name, callback) => listeners.set(name, callback)),
    removeListener: vi.fn((name) => listeners.delete(name))
  }
  const dispose = mountHistoryIndexProgress(document, ipc as unknown as Parameters<typeof mountHistoryIndexProgress>[1])
  const emit = (value: unknown) => listeners.get(channel)?.({}, value)
  const ring = () => document.querySelector<HTMLElement>('.ework-history-index-progress')
  const add = () => document.querySelector('[data-sidebar-add-workspace]')
  try {
    expect(ring()).toBeNull()
    emit(37)
    resolveSnapshot(null)
    await Promise.resolve()
    expect(ring()?.title).toBe('正在索引会话 37%')
    expect(ring()?.getAttribute('aria-valuenow')).toBe('37')
    expect(ring()?.nextElementSibling).toBe(add())
    document.querySelector('aside')!.innerHTML = '<div><button data-sidebar-add-workspace></button></div>'
    await vi.waitFor(() => expect(ring()?.nextElementSibling).toBe(add()))
    emit(61)
    expect(ring()?.title).toBe('正在索引会话 61%')
    emit(null)
    expect(ring()).toBeNull()
  } finally {
    dispose()
    document.body.innerHTML = ''
  }
})
