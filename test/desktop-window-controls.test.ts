import { EventEmitter } from 'node:events'
import type { BrowserWindow } from 'electron'
import { Window } from 'happy-dom'
import { describe, expect, it, vi } from 'vitest'
import { installDesktopWindowControls, runWindowControl } from '../src/main/desktop-window-controls'
import { mountDesktopWindowControls } from '../src/preload/desktop-window-controls'
import { WINDOW_CONTROL_STATE_CHANNEL } from '../src/shared/window-controls'

vi.mock('electron', () => ({ ipcMain: { handle: vi.fn(), removeHandler: vi.fn() } }))

describe('Desktop window controls', () => {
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

  it('publishes the completed native transition even if the fullscreen query still has the previous state', () => {
    const send = vi.fn()
    const nativeWindow = Object.assign(new EventEmitter(), {
      isDestroyed: () => false,
      isFullScreen: vi.fn().mockReturnValueOnce(false).mockReturnValue(true),
      webContents: { isDestroyed: () => false, send }
    })
    installDesktopWindowControls(nativeWindow as unknown as BrowserWindow)
    nativeWindow.emit('enter-full-screen')
    nativeWindow.emit('leave-full-screen')
    expect(send.mock.calls).toEqual([
      [WINDOW_CONTROL_STATE_CHANNEL, { fullscreen: true }],
      [WINDOW_CONTROL_STATE_CHANNEL, { fullscreen: false }]
    ])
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
    const dispose = mountDesktopWindowControls(doc, bridge, 'zh')
    mountDesktopWindowControls(doc, bridge, 'zh')
    const host = doc.getElementById('dsh-desktop-window-controls')
    expect(doc.querySelectorAll('#dsh-desktop-window-controls')).toHaveLength(1)
    expect(host).toBeTruthy()
    expect(invoke).toHaveBeenCalledWith('state')
    await Promise.resolve()
    for (const emit of listeners) emit({ fullscreen: true })
    expect(host?.dataset.fullscreen).toBe('true')
    dispose()
    expect(listeners.size).toBe(0)
    expect(doc.getElementById('dsh-desktop-window-controls')).toBeNull()
    await window.happyDOM.close()
  })
})
