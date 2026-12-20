import type { BrowserWindow, Point, Rectangle, WebPreferences } from 'electron'
import { briefReply, type ReplyNotice, type ReplySink } from './reply'

export function replyBounds(area: Rectangle, pointer: Point): Rectangle {
  const width = Math.min(560, area.width),
    height = Math.min(92, area.height)
  const x = area.x + Math.round((area.width - width) / 2)
  const offset = Math.max(0, area.height - height)
  const aboveEdge = Math.min(offset, Math.max(32, Math.round(area.height * 0.115)))
  const y = area.y + offset - aboveEdge
  const near = pointer.x >= x && pointer.x <= x + width && pointer.y >= y - 15 && pointer.y < y + height + 15
  // Only sample on a new notice. Never chase the pointer while it moves.
  return { x, y: near ? Math.max(area.y, y - height - 24) : y, width, height }
}

// Independent of the capsule: no layout changes to the editor, no active
// window, no intercepting scroll, no new Electron IPC method in the client.
export function createReplyOverlay(
  Surface: typeof BrowserWindow,
  panel: BrowserWindow,
  host: BrowserWindow,
  webPreferences: WebPreferences,
  html: string,
  placement: () => Rectangle,
) {
  let overlay: BrowserWindow | undefined,
    ready = false,
    pending: ReplyNotice | undefined,
    closed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const clear = () => {
    pending = undefined
    clearTimeout(timer)
    if (overlay && !overlay.isDestroyed()) {
      if (overlay.isVisible()) overlay.hide()
      if (ready && !overlay.webContents.isDestroyed()) overlay.webContents.send('quick-command:reply', '')
    }
  }
  function close() {
    if (closed) return
    closed = true
    host.off('blur', clear)
    host.off('hide', clear)
    host.off('minimize', clear)
    panel.off('blur', clear)
    clearTimeout(timer)
    pending = undefined
    if (overlay && !overlay.isDestroyed()) overlay.destroy()
    overlay = undefined
  }
  function draw() {
    if (!pending || !ready || !overlay || overlay.isDestroyed() || overlay.webContents.isDestroyed()) return
    if (
      host.isDestroyed() ||
      panel.isDestroyed() ||
      !panel.isVisible() ||
      (pending.client && !host.isFocused() && !panel.isFocused())
    )
      return clear()
    const bounds = placement()
    const text = briefReply(pending, bounds.width)
    if (!text) return clear()
    overlay.setBounds(bounds, false)
    overlay.webContents.send('quick-command:reply', text)
    if (!overlay.isVisible()) overlay.showInactive()
  }
  const notify: ReplySink = (notice) => {
    if (closed) return
    if (!notice) return clear()
    pending = notice
    clearTimeout(timer)
    timer = setTimeout(
      clear,
      notice.progress ? 7000 : Math.min(5200, 1550 + Array.from(briefReply(notice)).length * 84),
    )
    // A display being removed or a GPU process going away must never
    // convert an acknowledged document operation into an error or a retry.
    try {
      draw()
    } catch {
      close()
    }
  }
  // Preload once, without delaying the panel or the first command.
  try {
    overlay = new Surface({
      ...placement(),
      parent: panel,
      show: false,
      title: 'Siren beta',
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      roundedCorners: false,
      focusable: false,
      acceptFirstMouse: false,
      movable: false,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      ...(process.platform === 'darwin' ? { type: 'panel' as const, enableLargerThanScreen: true } : {}),
      webPreferences,
    })
    overlay.setIgnoreMouseEvents(true)
    overlay.setAlwaysOnTop(true, 'floating')
    overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    overlay.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    overlay.webContents.on('will-navigate', (event) => event.preventDefault())
    overlay.webContents.once('render-process-gone', close)
    overlay.once('closed', close)
    host.on('blur', clear)
    host.on('hide', clear)
    host.on('minimize', clear)
    panel.on('blur', clear)
    void overlay
      .loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
      .then(() => {
        if (!closed) {
          ready = true
          draw()
        }
      })
      .catch(close)
  } catch {
    close()
  }
  return { notify, close, clear }
}
