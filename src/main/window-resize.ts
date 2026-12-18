import { ipcMain, screen, type BrowserWindow } from 'electron'
import { resizeWindowBounds, type ResizeEdge } from '../shared/window-resize'

// Wayland compositors own window placement and cannot use screen-coordinate resizing.
export function usesX11WindowFrame(ozonePlatform: string, env: NodeJS.ProcessEnv): boolean {
  if (ozonePlatform && ozonePlatform !== 'auto') return ozonePlatform === 'x11'
  return Boolean(env.DISPLAY && !env.WAYLAND_DISPLAY && env.XDG_SESSION_TYPE !== 'wayland')
}

/** Move by screen coordinates and apply the final edge displacement even between resize polls. */
export function installWindowResize(window: BrowserWindow, mode: 'move-and-resize' | 'edges-only' = 'move-and-resize') {
  const edgesOnly = mode === 'edges-only'
  let timer: ReturnType<typeof setInterval> | undefined
  let moveOrigin: {x: number; y: number} | undefined
  let resize: ((dx: number, dy: number) => void) | undefined
  const stop = () => { if (timer) clearInterval(timer); timer = undefined; moveOrigin = undefined; resize = undefined }
  const channel = 'desktop-window:resize'
  const listener = (event: Electron.IpcMainEvent, gesture: unknown) => {
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return
    if (edgesOnly && (gesture === 'move' || window.isMaximized() || window.isFullScreen())) return stop()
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
  if (edgesOnly) {
    const syncEdges = () => {
      if (window.isDestroyed() || window.webContents.isDestroyed()) return
      const enabled = !window.isMaximized() && !window.isFullScreen()
      if (!enabled) stop()
      window.webContents.send('desktop-window:resize-edges', enabled)
    }
    window.webContents.on('did-finish-load', syncEdges)
    window.on('maximize', syncEdges)
    window.on('unmaximize', syncEdges)
    window.on('enter-full-screen', syncEdges)
    window.on('leave-full-screen', syncEdges)
  }
  ipcMain.on(channel, listener)
  window.on('blur', stop)
  window.webContents.on('did-start-navigation', stop)
  window.once('closed', () => { stop(); ipcMain.removeListener(channel, listener) })
}
