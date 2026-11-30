import { Window } from 'happy-dom'
import { describe, expect, it, vi } from 'vitest'
import { runWindowControl } from '../src/main/linux-window-controls'
import { mountLinuxWindowControls } from '../src/preload/linux-window-controls'

vi.mock('electron', () => ({ ipcMain: {} }))

describe('Linux window controls', () => {
  it('enters and exits system fullscreen and uses native minimize and close', () => {
    let fullscreen = false
    const window = {
      close: vi.fn(), minimize: vi.fn(), isFullScreen: () => fullscreen,
      setFullScreen: vi.fn((enabled: boolean) => { fullscreen = enabled })
    }
    expect(runWindowControl(window, 'toggle-fullscreen')).toEqual({ fullscreen: true })
    expect(runWindowControl(window, 'toggle-fullscreen')).toEqual({ fullscreen: false })
    expect(window.setFullScreen.mock.calls).toEqual([[true], [false]])
    runWindowControl(window, 'minimize')
    runWindowControl(window, 'close')
    expect(window.minimize).toHaveBeenCalledOnce()
    expect(window.close).toHaveBeenCalledOnce()
    expect(() => runWindowControl(window, { command: 'maximize' })).toThrow('Unknown window control')
  })

  it('reuses one host, listens for state changes, and cleans up on navigation', async () => {
    const window = new Window()
    const doc = window.document as unknown as Document
    const listeners = new Set<(state: { fullscreen: boolean }) => void>()
    const invoke = vi.fn(async () => ({ fullscreen: false }))
    const bridge = {
      invoke, subscribe(listener: (state: { fullscreen: boolean }) => void) {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    }
    const dispose = mountLinuxWindowControls(doc, bridge, 'zh')
    mountLinuxWindowControls(doc, bridge, 'zh')
    const host = doc.getElementById('dsh-desktop-linux-window-controls')
    expect(doc.querySelectorAll('#dsh-desktop-linux-window-controls')).toHaveLength(1)
    expect(host).toBeTruthy()
    expect(invoke).toHaveBeenCalledWith('state')
    await Promise.resolve()
    for (const emit of listeners) emit({ fullscreen: true })
    expect(host?.dataset.fullscreen).toBe('true')
    dispose()
    expect(listeners.size).toBe(0)
    expect(doc.getElementById('dsh-desktop-linux-window-controls')).toBeNull()
    await window.happyDOM.close()
  })
})
