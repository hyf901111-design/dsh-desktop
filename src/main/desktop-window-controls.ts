import { execFileSync } from 'node:child_process'
import { ipcMain, type BrowserWindow } from 'electron'
import { registerTrustedMainWindowHandler } from './ipc-trust'
import { WINDOW_CONTROL_CHANNEL, WINDOW_CONTROL_STATE_CHANNEL, type WindowControlState } from '../shared/window-controls'

type ControlledWindow = Pick<BrowserWindow, 'isFullScreen' | 'setFullScreen' | 'close' | 'minimize'>

export function applyLinuxX11TitleBarHint(window: BrowserWindow, python: string, helper: string): void {
  if (!process.env.DISPLAY) return
  const handle = window.getNativeWindowHandle()
  if (handle.length < 4) return
  const xid = handle.readUInt32LE(0)
  if (!xid || (handle.length >= 8 && handle.readUInt32LE(4) !== 0)) return
  try {
    // Submit the hint while the window is still hidden, before it is decorated.
    execFileSync(python, ['-I', '-B', helper, String(xid), String(process.pid)], { timeout: 750, stdio: 'ignore' })
  } catch (error) {
    console.warn('[desktop] unable to set the Linux X11 title bar hint', error)
  }
}

function windowState(window: ControlledWindow): WindowControlState {
  return { fullscreen: window.isFullScreen() }
}

export function runWindowControl(window: ControlledWindow, control: unknown): WindowControlState {
  switch (control) {
    case 'close': {
      const state = windowState(window)
      window.close()
      return state
    }
    case 'minimize':
      window.minimize()
      break
    case 'toggle-fullscreen':
      window.setFullScreen(!window.isFullScreen())
      break
    case 'state':
      break
    default:
      throw Error('Unknown window control')
  }
  return windowState(window)
}

export function installDesktopWindowControls(window: BrowserWindow): void {
  ipcMain.removeHandler(WINDOW_CONTROL_CHANNEL)
  registerTrustedMainWindowHandler(ipcMain, WINDOW_CONTROL_CHANNEL, () => window, (_event, control: unknown) =>
    runWindowControl(window, control))

  const publishState = (fullscreen: boolean) => {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(WINDOW_CONTROL_STATE_CHANNEL, { fullscreen } satisfies WindowControlState)
    }
  }
  window.on('enter-full-screen', () => publishState(true))
  window.on('leave-full-screen', () => publishState(false))
  window.once('closed', () => ipcMain.removeHandler(WINDOW_CONTROL_CHANNEL))
}
