import { BrowserWindow, desktopCapturer, nativeImage, screen, systemPreferences, type Display } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import { packageAttachment } from './attachments'
import { screenshotCrop } from './capture-geometry'
import { recordingPage, screenshotPage } from './capture-page'
import type { StoredAttachment } from './store'

const macScreenAccess = '请在系统设置的「隐私与安全性 → 屏幕与系统音频录制」中允许 EWork Odyssey，然后重新尝试。'

function assertScreenAccess() {
  if (process.platform !== 'darwin') return
  const status = systemPreferences.getMediaAccessStatus('screen')
  if (status === 'denied' || status === 'restricted') throw Error(macScreenAccess)
}

async function displaySource(display: Display, still: boolean, signal: AbortSignal) {
  assertScreenAccess()
  const thumb = still
    ? {
        width: Math.round(display.size.width * display.scaleFactor),
        height: Math.round(display.size.height * display.scaleFactor)
      }
    : { width: 0, height: 0 }
  let sources: Awaited<ReturnType<typeof desktopCapturer.getSources>>
  try {
    sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: thumb })
  } catch {
    assertScreenAccess()
    throw Error('无法读取桌面画面，请检查系统屏幕录制权限。')
  }
  signal.throwIfAborted()
  assertScreenAccess()
  const source = sources.find(item => item.display_id === String(display.id)) ??
    (screen.getAllDisplays().length === 1 && sources.length === 1 ? sources[0] : undefined)
  if (!source || (still && source.thumbnail.isEmpty()))
    throw Error('无法截取鼠标所在的显示器，请确认系统屏幕录制权限。')
  return source
}

function captureWindow(bounds: Electron.Rectangle, focus = true) {
  const overlay = new BrowserWindow({
    ...bounds,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    enableLargerThanScreen: true,
    skipTaskbar: true,
    focusable: focus,
    hasShadow: false,
    backgroundColor: '#171d2b',
    webPreferences: {
      partition: `messaging-capture-${randomUUID()}`,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
      backgroundThrottling: false
    }
  })
  const wc = overlay.webContents
  wc.setZoomFactor(1)
  wc.setWindowOpenHandler(() => ({ action: 'deny' }))
  wc.on('will-navigate', event => event.preventDefault())
  wc.on('will-redirect', event => event.preventDefault())
  wc.session.setPermissionCheckHandler(() => false)
  wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
  overlay.setAlwaysOnTop(true, 'screen-saver')
  overlay.setBounds(bounds)
  return overlay
}

async function withCaptureWindow<T>(window: BrowserWindow, signal: AbortSignal, run: () => Promise<T>) {
  const session = window.webContents.session
  const abort = () => {
    if (!window.isDestroyed()) window.destroy()
  }
  signal.addEventListener('abort', abort, { once: true })
  try {
    signal.throwIfAborted()
    const closed = new Promise<null>(resolve => {
      window.once('closed', () => resolve(null))
    })
    return await Promise.race([run(), closed])
  } finally {
    signal.removeEventListener('abort', abort)
    session.setDisplayMediaRequestHandler(null)
    if (!window.isDestroyed()) window.destroy()
  }
}

const captureName = (name: string, extension: string) =>
  `${name}-${new Date().toISOString().replace(/:/g, '-').slice(0, 19)}.${extension}`

export class MessagingCapture {
  private busy = false

  async capture(kind: 'screenshot' | 'recording', signal: AbortSignal): Promise<StoredAttachment | null> {
    if (this.busy) throw Error('请先完成当前截图或录屏。')
    this.busy = true
    try {
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      const source = await displaySource(display, kind === 'screenshot', signal)
      return kind === 'screenshot' ? await this.screenshot(display, source, signal) : await this.recording(display, source, signal)
    } finally {
      this.busy = false
    }
  }

  private async screenshot(display: Display, source: Electron.DesktopCapturerSource, signal: AbortSignal) {
    const screenBytes = source.thumbnail.toPNG({ scaleFactor: display.scaleFactor })
    const image = nativeImage.createFromBuffer(screenBytes)
    if (image.isEmpty()) throw Error('无法读取所选显示器的图像。')
    const overlay = captureWindow(display.bounds)
    const rectangle = await withCaptureWindow(overlay, signal, async () => {
      const wc = overlay.webContents
      await wc.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(screenshotPage)}`)
      await wc.executeJavaScript(`window.setScreenshot("data:image/png;base64,${screenBytes.toString('base64')}")`)
      overlay.show()
      return wc.executeJavaScript('window.messagingResult')
    })
    signal.throwIfAborted()
    if (!rectangle) return null
    const crop = image.crop(screenshotCrop(rectangle, image.getSize()))
    let bytes = crop.toPNG()
    let extension = 'png'
    if (bytes.byteLength > MESSAGING_ATTACHMENT_LIMIT) {
      bytes = crop.toJPEG(94)
      extension = 'jpg'
    }
    return packageAttachment(captureName('截图', extension), bytes)
  }

  private async recording(display: Display, source: Electron.DesktopCapturerSource, signal: AbortSignal) {
    const directory = await mkdtemp(join(tmpdir(), 'ework-recording-'))
    try {
      const page = join(directory, 'record.html')
      await writeFile(page, recordingPage, { mode: 0o600 })
      signal.throwIfAborted()
      const { x, y, width, height } = display.workArea
      const barWidth = Math.min(300, width)
      const overlay = captureWindow({ x: x + Math.round((width - barWidth) / 2), y: y + height - 62, width: barWidth, height: 48 })
      overlay.setContentProtection(true)
      const result = await withCaptureWindow(overlay, signal, async (): Promise<{ error?: string; data?: Uint8Array } | null> => {
        const wc = overlay.webContents
        wc.session.setPermissionRequestHandler((sender, permission, callback, details) => {
          // Electron 43 reports desktop streams as legacy media requests without mic/camera types.
          const legacyDisplay = permission === 'media' && 'mediaTypes' in details && details.mediaTypes?.length === 0
          callback(!signal.aborted && sender === wc && details.isMainFrame && (permission === 'display-capture' || legacyDisplay))
        })
        wc.session.setDisplayMediaRequestHandler((request, respond) => {
          const approved = !signal.aborted && request.frame === wc.mainFrame &&
            request.videoRequested && !request.audioRequested && request.userGesture
          respond(approved ? { video: source } : {})
        })
        await overlay.loadFile(page)
        overlay.show()
        await wc.executeJavaScript('window.startRecording()', true)
        return wc.executeJavaScript('window.messagingResult')
      })
      signal.throwIfAborted()
      if (!result) return null
      if (result.error) throw Error(result.error)
      if (!(result.data instanceof Uint8Array)) throw Error('录屏返回了无效文件。')
      return packageAttachment(captureName('录屏', 'webm'), result.data)
    } finally {
      await rm(directory, { recursive: true, force: true }).catch(() => {})
    }
  }
}
