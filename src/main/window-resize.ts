import { ipcMain, screen, type BrowserWindow } from 'electron'
import { resizeWindowBounds, type ResizeEdge } from '../shared/window-resize'

/** Move by screen coordinates and apply the final edge displacement even between resize polls. */
export function installWindowResize(window: BrowserWindow) {
  let timer: ReturnType<typeof setInterval> | undefined
  let moveOrigin: {x: number; y: number} | undefined
  let resize: ((dx: number, dy: number) => void) | undefined
  const stop = () => { if (timer) clearInterval(timer); timer = undefined; moveOrigin = undefined; resize = undefined }
  const channel = 'desktop-window:resize'
  const listener = (event: Electron.IpcMainEvent, gesture: unknown) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return
    if (gesture && typeof gesture === 'object' && 'dx' in gesture && 'dy' in gesture) {
      const {dx, dy} = gesture
      if (window.isFullScreen() || typeof dx !== 'number' || typeof dy !== 'number' ||
          !(Math.abs(dx) < 100_000 && Math.abs(dy) < 100_000)) return
      if (moveOrigin) {
        // Electron rejects -0 as a native integer. Adding zero normalizes a rounded negative fraction.
        const x = Math.round(moveOrigin.x + dx) + 0
        const y = Math.round(moveOrigin.y + dy) + 0
        window.setPosition(x, y, false)
      }
      resize?.(dx, dy)
      return
    }
    stop()
    if (window.isFullScreen()) return
    if (gesture === 'move') { moveOrigin = window.getBounds(); return }
    if (typeof gesture !== 'string' || !/^(n|s|e|w|ne|nw|se|sw)$/.test(gesture)) return
    const origin = screen.getCursorScreenPoint(), bounds = window.getBounds()
    const [minWidth = 800, minHeight = 640] = window.getMinimumSize()
    let last = bounds
    resize = (dx, dy) => {
      const next = resizeWindowBounds(bounds, gesture as ResizeEdge, dx, dy, minWidth, minHeight)
      if (Object.keys(next).some(key => next[key as keyof typeof next] !== last[key as keyof typeof last])) {
        window.setBounds(next, false)
        last = next
      }
    }
    timer = setInterval(() => {
      if (window.isDestroyed() || !window.isFocused()) { stop(); return }
      const point = screen.getCursorScreenPoint()
      resize?.(point.x - origin.x, point.y - origin.y)
    }, 16)
  }
  ipcMain.on(channel, listener)
  window.on('blur', stop)
  window.webContents.on('did-start-navigation', stop)
  window.once('closed', () => { stop(); ipcMain.removeListener(channel, listener) })
}
