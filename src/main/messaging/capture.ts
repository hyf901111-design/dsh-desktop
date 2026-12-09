import { app, BrowserWindow, clipboard, desktopCapturer, dialog, nativeImage, screen, systemPreferences, type Display } from 'electron'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MESSAGING_ATTACHMENT_LIMIT } from '../../shared/messaging'
import { packageAttachment, recordingFormat } from './attachments'
import { captureSelection, pixelCrop, recordingBarBounds, recordingMaskAreas, type CaptureSelection } from './capture-geometry'
import { recordingMaskPage, recordingPage, recordingPreviewPage, regionSelectionPage } from './capture-page'
import type { StoredAttachment } from './store'

const macScreenAccess = '请在系统设置的「隐私与安全性 → 屏幕与系统音频录制」中允许 EWork Odyssey，然后重新尝试。'

function assertScreenAccess() {
  if (process.platform !== 'darwin') return
  const status = systemPreferences.getMediaAccessStatus('screen')
  if (status === 'denied' || status === 'restricted') throw Error(macScreenAccess)
}

async function displaySource(display: Display, signal: AbortSignal) {
  assertScreenAccess()
  const thumbnailSize = {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor)
  }
  let sources: Awaited<ReturnType<typeof desktopCapturer.getSources>>
  try {
    sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize })
  } catch {
    assertScreenAccess()
    throw Error('无法读取桌面画面，请检查系统屏幕录制权限。')
  }
  signal.throwIfAborted()
  assertScreenAccess()
  const source = sources.find(item => item.display_id === String(display.id)) ??
    (screen.getAllDisplays().length === 1 && sources.length === 1 ? sources[0] : undefined)
  if (!source || source.thumbnail.isEmpty())
    throw Error('无法截取鼠标所在的显示器，请确认系统屏幕录制权限。')
  return source
}

function captureWindow(bounds: Electron.Rectangle, { transparent = false, preview = false, parent }: {
  transparent?: boolean
  preview?: boolean
  parent?: BrowserWindow
} = {}) {
  // A native material blurs the parent window behind this separate web view.
  const previewMaterial = preview && process.platform === 'darwin'
  const transparentSurface = transparent || previewMaterial
  const overlay = new BrowserWindow({
    ...bounds,
    parent,
    useContentSize: true,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    fullscreenable: false,
    enableLargerThanScreen: true,
    skipTaskbar: true,
    focusable: !transparent,
    transparent: transparentSurface,
    hasShadow: false,
    backgroundColor: transparentSurface ? '#00000000' : preview ? '#282828' : '#171d2b',
    ...(previewMaterial ? { vibrancy: 'menu' as const, visualEffectState: 'active' as const, roundedCorners: true } : {}),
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
  if (!parent) {
    overlay.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    overlay.setAlwaysOnTop(true, 'screen-saver')
  }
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
  private copiedRecordingDirectory?: string
  private stopCurrentRecording?: () => Promise<void>
  private previewWindow?: BrowserWindow

  constructor(private readonly getWindow: () => BrowserWindow | undefined, private readonly changed = () => {}) {}

  get recordingActive() { return !!this.stopCurrentRecording }
  get recordingPreviewAvailable() { return !!this.previewWindow && !this.previewWindow.isDestroyed() }

  showRecordingPreview() {
    const preview = this.previewWindow
    if (!preview || preview.isDestroyed()) return
    const owner = preview.getParentWindow()
    if (owner && !owner.isDestroyed()) {
      if (owner.isMinimized()) owner.restore()
      if (!owner.isVisible()) owner.show()
    }
    if (process.platform === 'darwin') app.focus({ steal: true })
    preview.show()
    preview.focus()
  }

  async stopRecording() {
    await this.stopCurrentRecording?.()
  }

  async capture(kind: 'screenshot' | 'recording', signal: AbortSignal): Promise<StoredAttachment | null> {
    if (this.busy) throw Error('请先完成当前截图或录屏。')
    this.busy = true
    const cancelled = new AbortController()
    const captureSignal = AbortSignal.any([signal, cancelled.signal])
    const masks: BrowserWindow[] = []
    const closeMasks = () => {
      for (const mask of masks.splice(0)) if (!mask.isDestroyed()) mask.destroy()
    }
    try {
      const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
      const source = await displaySource(display, captureSignal)
      const screenBytes = source.thumbnail.toPNG({ scaleFactor: display.scaleFactor })
      const selection = await this.selectRegion(display, kind, screenBytes, captureSignal, async selection => {
        const areas = screen.getAllDisplays().flatMap(monitor =>
          recordingMaskAreas(monitor.bounds, monitor.id === display.id ? selection : undefined))
        const loads = areas.map(({ bounds, edge }) => {
          const mask = captureWindow(bounds, { transparent: true })
          masks.push(mask)
          mask.webContents.on('context-menu', () => cancelled.abort())
          const html = recordingMaskPage(edge)
          return mask.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(html)}`)
        })
        await Promise.all(loads)
        captureSignal.throwIfAborted()
        for (const mask of masks) mask.showInactive()
      })
      if (!selection) return null
      if (kind === 'screenshot') return this.screenshot(screenBytes, selection)
      const recorded = await this.recording(display, source, selection, captureSignal)
      closeMasks()
      return recorded && await this.previewRecording(display, recorded, signal)
    } catch (error) {
      if (cancelled.signal.aborted && !signal.aborted) return null
      throw error
    } finally {
      closeMasks()
      this.busy = false
    }
  }

  private async selectRegion(display: Display, kind: 'screenshot' | 'recording', screenBytes: Buffer, signal: AbortSignal,
    onRecordingSelection: (selection: CaptureSelection) => Promise<void>) {
    const overlay = captureWindow(display.bounds)
    const rectangle = await withCaptureWindow(overlay, signal, async () => {
      const wc = overlay.webContents
      await wc.loadURL(`data:text/html;charset=UTF-8,${encodeURIComponent(regionSelectionPage(kind))}`)
      await wc.executeJavaScript(`window.setScreenshot("data:image/png;base64,${screenBytes.toString('base64')}")`)
      overlay.show()
      const rectangle = await wc.executeJavaScript('window.messagingResult')
      if (!rectangle) return null
      const selection = captureSelection(rectangle)
      if (kind === 'recording') await onRecordingSelection(selection)
      return selection
    })
    signal.throwIfAborted()
    return rectangle
  }

  private screenshot(screenBytes: Buffer, selection: CaptureSelection) {
    const image = nativeImage.createFromBuffer(screenBytes)
    if (image.isEmpty()) throw Error('无法读取所选显示器的图像。')
    const crop = image.crop(pixelCrop(selection, image.getSize()))
    let bytes = crop.toPNG()
    let extension = 'png'
    if (bytes.byteLength > MESSAGING_ATTACHMENT_LIMIT) {
      bytes = crop.toJPEG(94)
      extension = 'jpg'
    }
    return packageAttachment(captureName('截图', extension), bytes)
  }

  private async recording(display: Display, source: Electron.DesktopCapturerSource, selection: CaptureSelection, signal: AbortSignal) {
    const directory = await mkdtemp(join(tmpdir(), 'ework-recording-'))
    try {
      const page = join(directory, 'record.html')
      await writeFile(page, recordingPage, { mode: 0o600 })
      signal.throwIfAborted()
      const bounds = recordingBarBounds(display.bounds, display.workArea, selection)
      const overlay = captureWindow(bounds)
      overlay.setAlwaysOnTop(true, 'screen-saver', 1)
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
        this.stopCurrentRecording = async () => {
          if (!overlay.isDestroyed()) await wc.executeJavaScript('window.stopRecording()')
        }
        this.changed()
        overlay.show()
        overlay.setBounds(bounds)
        overlay.moveTop()
        await wc.executeJavaScript(`void window.startRecording(${JSON.stringify(selection)})`, true)
        return wc.executeJavaScript('window.messagingResult')
      })
      signal.throwIfAborted()
      if (!result) return null
      if (result.error) throw Error(result.error)
      if (!(result.data instanceof Uint8Array)) throw Error('录屏返回了无效文件。')
      const { extension } = recordingFormat(result.data)
      return packageAttachment(captureName('录屏', extension), result.data)
    } finally {
      if (this.stopCurrentRecording) {
        this.stopCurrentRecording = undefined
        this.changed()
      }
      await rm(directory, { recursive: true, force: true }).catch(() => {})
    }
  }

  private async copyRecording(recorded: StoredAttachment, signal: AbortSignal) {
    const directory = await mkdtemp(join(tmpdir(), 'ework-recording-clipboard-'))
    try {
      const path = join(directory, recorded.attachment.name)
      await writeFile(path, recorded.bytes, { mode: 0o600, flag: 'wx' })
      signal.throwIfAborted()
      if (process.platform === 'win32') {
        clipboard.writeBuffer('FileNameW', Buffer.from(path + '\0', 'utf16le'))
      } else {
        const url = pathToFileURL(path).href
        const format = process.platform === 'darwin' ? 'public.file-url' : 'text/uri-list'
        clipboard.writeBuffer(format, Buffer.from(url + (format === 'text/uri-list' ? '\r\n' : '')))
      }
    } catch (error) {
      await rm(directory, { recursive: true, force: true }).catch(() => {})
      throw error
    }
    const previous = this.copiedRecordingDirectory
    this.copiedRecordingDirectory = directory
    if (previous) await rm(previous, { recursive: true, force: true }).catch(() => {})
  }

  private async previewRecording(display: Display, recorded: StoredAttachment, signal: AbortSignal) {
    const { extension, filterName } = recordingFormat(recorded.bytes)
    const directory = await mkdtemp(join(tmpdir(), 'ework-recording-preview-'))
    try {
      const page = join(directory, 'preview.html')
      await Promise.all([
        writeFile(page, recordingPreviewPage(extension), { mode: 0o600 }),
        writeFile(join(directory, `recording.${extension}`), recorded.bytes, { mode: 0o600 })
      ])
      signal.throwIfAborted()
      const window = this.getWindow()
      const owner = window && !window.isDestroyed() ? window : undefined
      const ownerBounds = owner?.getBounds()
      const area = ownerBounds ? screen.getDisplayMatching(ownerBounds).workArea : display.workArea
      const width = Math.min(area.width, 620)
      const height = Math.min(area.height, 440)
      const centered = ownerBounds ?? area
      const x = Math.max(area.x, Math.min(area.x + area.width - width, centered.x + Math.round((centered.width - width) / 2)))
      const y = Math.max(area.y, Math.min(area.y + area.height - height, centered.y + Math.round((centered.height - height) / 2)))
      const overlay = captureWindow({ x, y, width, height }, { parent: owner, preview: true })
      if (!owner) overlay.setAlwaysOnTop(true, 'modal-panel')
      return await withCaptureWindow(overlay, signal, async () => {
        const wc = overlay.webContents
        await overlay.loadFile(page)
        signal.throwIfAborted()
        this.previewWindow = overlay
        this.changed()
        this.showRecordingPreview()
        while (!signal.aborted && !overlay.isDestroyed()) {
          const action: 'copy' | 'save' | 'insert' | null = await wc.executeJavaScript('window.nextRecordingAction()')
          signal.throwIfAborted()
          if (action === 'insert') return recorded
          if (action !== 'copy' && action !== 'save') return null
          let result = ''
          let failed = false
          try {
            if (action === 'copy') {
              await this.copyRecording(recorded, signal)
              result = '已复制视频'
            } else {
              const file = await dialog.showSaveDialog(overlay, {
                title: '下载录屏', defaultPath: recorded.attachment.name, filters: [{ name: filterName, extensions: [extension] }]
              })
              signal.throwIfAborted()
              if (file.filePath && !file.canceled) {
                await writeFile(file.filePath, recorded.bytes, { mode: 0o600 })
                result = '已下载视频'
              }
            }
          } catch {
            failed = true
            result = action === 'copy' ? '暂时无法复制视频，请重试。' : '暂时无法下载录屏，请重试。'
          }
          if (!overlay.isDestroyed() && !signal.aborted)
            await wc.executeJavaScript(`window.recordingActionResult(${JSON.stringify(result)}, ${failed})`)
        }
        return null
      })
    } finally {
      if (this.previewWindow) {
        this.previewWindow = undefined
        this.changed()
      }
      await rm(directory, { recursive: true, force: true }).catch(() => {})
    }
  }
}
