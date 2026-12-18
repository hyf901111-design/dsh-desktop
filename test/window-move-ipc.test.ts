import { EventEmitter } from 'node:events'
import { type BrowserWindow, ipcMain } from 'electron'
import { expect, it, vi } from 'vitest'
import { installWindowResize, usesX11WindowFrame } from '../src/main/window-resize'

vi.mock('electron', () => ({
  ipcMain: new EventEmitter(),
  screen: { getCursorScreenPoint: () => ({ x: 1000, y: 400 }) }
}))

it('passes native integer coordinates while dragging across the screen origin', () => {
  const mainFrame = {}
  const webContents = Object.assign(new EventEmitter(), { mainFrame })
  const window = Object.assign(new EventEmitter(), {
    webContents,
    getBounds: () => ({ x: 20, y: 40, width: 800, height: 640 }),
    isFullScreen: () => false,
    setPosition: vi.fn()
  })
  const send = (gesture: unknown) => ipcMain.emit('desktop-window:resize', { sender: webContents, senderFrame: mainFrame }, gesture)
  installWindowResize(window as unknown as BrowserWindow)
  try {
    send('move')
    send({ dx: -20.5, dy: -40.25 })
    send({ dx: -23.75, dy: 10.5 })
    send(null)
    send({ dx: 5, dy: 10 })
    expect(window.setPosition.mock.calls).toEqual([[0, 0, false], [-4, 51, false]])
  } finally {
    window.emit('closed')
  }
})

it('applies the final resize delta even when the gesture ends before the first pointer poll', () => {
  const mainFrame = {}
  const webContents = Object.assign(new EventEmitter(), { mainFrame })
  const bounds = { x: 20, y: 40, width: 1380, height: 900 }
  const window = Object.assign(new EventEmitter(), {
    webContents,
    getBounds: () => bounds,
    getMinimumSize: () => [800, 640],
    isFullScreen: () => false,
    isFocused: () => true,
    setBounds: vi.fn()
  })
  const send = (gesture: unknown) => ipcMain.emit('desktop-window:resize', { sender: webContents, senderFrame: mainFrame }, gesture)
  installWindowResize(window as unknown as BrowserWindow)
  try {
    send('e')
    send({ dx: -580, dy: 35 })
    send(null)
    expect(window.setBounds).toHaveBeenCalledExactlyOnceWith({ ...bounds, width: 800 }, false)
  } finally {
    window.emit('closed')
  }
})

it('limits the resize workaround to X11 and explicitly selected XWayland', () => {
  const wayland = { DISPLAY: ':1', WAYLAND_DISPLAY: 'wayland-0', XDG_SESSION_TYPE: 'wayland' }
  expect(usesX11WindowFrame('', { DISPLAY: ':0' })).toBe(true)
  expect(usesX11WindowFrame('auto', { DISPLAY: ':0' })).toBe(true)
  expect(usesX11WindowFrame('', {})).toBe(false)
  expect(usesX11WindowFrame('auto', wayland)).toBe(false)
  expect(usesX11WindowFrame('wayland', { DISPLAY: ':0' })).toBe(false)
  expect(usesX11WindowFrame('x11', wayland)).toBe(true)
})

it('keeps X11 title dragging native and suspends edge resizing while maximized or fullscreen', () => {
  let maximized = false, fullscreen = false
  const mainFrame = {}
  const webContents = Object.assign(new EventEmitter(), { mainFrame, isDestroyed: () => false, send: vi.fn() })
  const window = Object.assign(new EventEmitter(), {
    webContents,
    getBounds: () => ({ x: 0, y: 0, width: 1380, height: 900 }),
    getMinimumSize: () => [800, 640],
    isFullScreen: () => fullscreen,
    isMaximized: () => maximized,
    isDestroyed: () => false,
    isFocused: () => true,
    setBounds: vi.fn(), setPosition: vi.fn()
  })
  const send = (gesture: unknown) => ipcMain.emit('desktop-window:resize', { sender: webContents, senderFrame: mainFrame }, gesture)
  installWindowResize(window as unknown as BrowserWindow, 'edges-only')
  try {
    webContents.emit('did-finish-load')
    send('move')
    send({ dx: 4, dy: 6 })
    expect(window.setPosition).not.toHaveBeenCalled()
    send('e')
    maximized = true
    window.emit('maximize')
    send({ dx: 40, dy: 0 })
    maximized = false
    window.emit('unmaximize')
    send({ dx: 40, dy: 0 }) // a pending pointer-up must not resize the restored window
    fullscreen = true
    window.emit('enter-full-screen')
    send('e')
    send({ dx: 40, dy: 0 })
    fullscreen = false
    window.emit('leave-full-screen')
    expect(window.setBounds).not.toHaveBeenCalled()
    expect(webContents.send.mock.calls).toEqual([true, false, true, false, true].map(value => ['desktop-window:resize-edges', value]))
    send('e')
    send({ dx: -40, dy: 0 })
    expect(window.setBounds).toHaveBeenCalledExactlyOnceWith({ x: 0, y: 0, width: 1340, height: 900 }, false)
  } finally {
    window.emit('closed')
  }
})
