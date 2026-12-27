import { app, dialog, powerMonitor, safeStorage, shell, type BrowserWindow, type IpcMain } from 'electron'
import { lstat, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { MESSAGING_CHANGED, MESSAGING_REQUEST } from '../../shared/messaging'
import type { AccountService } from '../account-service'
import { registerTrustedMainWindowHandler } from '../ipc-trust'
import { MessagingCapture } from './capture'
import { MessagingCloud } from './cloud'
import { MessagingService, type MessagingIncomingNotice } from './service'
import { MessagingNativePreview } from './native-preview'
import { attachmentName } from './attachments'
import type { StoredAttachment } from './store'

export function registerMessaging(options: {
  ipcMain: IpcMain
  account: AccountService
  root: string
  getWindow: () => BrowserWindow | undefined
  athena?: import('./athena').AthenaService
  legacyVoice?(accountId: string): import('../../shared/twin-voice').TwinVoice | undefined
  assistantMemories: import('../memory/assistant-memories').AssistantMemories
  received(notice: MessagingIncomingNotice): void
  receivedAnnouncement?(accountId: string, talk: import('../../shared/theater-talks').TalkAnnouncement): void
  unreadChanged?(count: number): void
  readKnowledgeAttachment(id: string, signal: AbortSignal): Promise<StoredAttachment>
}) {
  const { ipcMain, account, root, getWindow } = options
  const changed = () => {
    const window = getWindow()
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed())
      window.webContents.send(MESSAGING_CHANGED)
  }
  const capture = new MessagingCapture(getWindow, changed)
  const openDirectories = new Set<string>()
  const cleanOpenFiles = () => {
    for (const directory of openDirectories) {
      openDirectories.delete(directory)
      void rm(directory, { recursive: true, force: true }).catch(() => {})
    }
  }
  const requireWindow = () => {
    const window = getWindow()
    if (!window || window.isDestroyed()) throw Error('客户端窗口已关闭。')
    return window
  }
  async function withLocalCopy(name: string, bytes: Uint8Array, ensureCurrent: () => void, action: (path: string) => void | Promise<void>) {
    const directory = await mkdtemp(join(tmpdir(), 'ework-messaging-open-'))
    openDirectories.add(directory)
    try {
      ensureCurrent()
      const path = join(directory, name)
      await writeFile(path, bytes, { mode: 0o600, flag: 'wx' })
      ensureCurrent()
      await action(path)
    } catch (error) {
      openDirectories.delete(directory)
      await rm(directory, { recursive: true, force: true }).catch(() => {})
      throw error
    }
  }
  const completeAssistantText = async (prompt: string, signal: AbortSignal) => {
    const model = await account.factoryAiModel(signal)
    return (await account.completeFactoryAi(prompt, model, signal)).text
  }
  const service = new MessagingService({
    root,
    account,
    athena: options.athena,
    legacyVoice: options.legacyVoice,
    assistantMemories: options.assistantMemories,
    interpretBrief: completeAssistantText,
    twin: { complete: completeAssistantText, encryption: safeStorage },
    received: options.received,
    receivedAnnouncement: options.receivedAnnouncement,
    readKnowledgeAttachment: options.readKnowledgeAttachment,
    cloud: new MessagingCloud((route, init, signal) => account.messagingRequest(route, init, signal)),
    changed,
    unreadChanged(count) {
      options.unreadChanged?.(count)
      if (process.platform !== 'darwin' && process.platform !== 'linux') return
      try { app.setBadgeCount(count) }
      catch (error) { console.warn('[messaging] unable to update system badge', error) }
    },
    aiDraftReady(conversationId) {
      const window = getWindow()
      if (window && !window.isDestroyed() && !window.webContents.isDestroyed())
        window.webContents.send('messaging:ai-draft-ready', { conversationId })
    },
    foreground() {
      const window = getWindow()
      return !!window && !window.isDestroyed() && window.isFocused()
    },
    async chooseFiles() {
      const result = await dialog.showOpenDialog(requireWindow(), { title: '添加附件', properties: ['openFile', 'multiSelections'] })
      return result.canceled ? [] : result.filePaths
    },
    async saveFile(name, bytes, ensureCurrent) {
      const result = await dialog.showSaveDialog(requireWindow(), { title: '保存附件', defaultPath: name })
      ensureCurrent()
      if (result.canceled || !result.filePath) return null
      await writeFile(result.filePath, bytes, { mode: 0o600 })
      return result.filePath
    },
    async openFile(name, bytes, ensureCurrent) {
      await withLocalCopy(name, bytes, ensureCurrent, async path => {
        if (await shell.openPath(path)) throw Error('无法通过本机应用打开附件。')
      })
    },
    async revealFile(file, path, ensureCurrent) {
      if (path && (await lstat(path).catch(() => null))?.isFile()) {
        ensureCurrent()
        shell.showItemInFolder(path)
        return
      }
      await withLocalCopy(attachmentName(file.attachment.name), file.bytes, ensureCurrent, target => shell.showItemInFolder(target))
    },
    capture: (kind, signal) => capture.capture(kind, signal),
    recordingActive: () => capture.recordingActive,
    stopRecording: () => capture.stopRecording(),
    recordingPreviewAvailable: () => capture.recordingPreviewAvailable,
    showRecordingPreview: () => capture.showRecordingPreview()
  })
  const preview = new MessagingNativePreview(id => service.previewAttachment(id))
  const unsubscribe = account.subscribeSessionChanged(() => {
    preview.reset()
    cleanOpenFiles()
  })
  const onWindowFocus = (_event: Electron.Event, window: BrowserWindow) => {
    if (window === getWindow()) service.checkNow()
  }
  const onResume = () => service.checkNow()
  app.on('browser-window-focus', onWindowFocus)
  powerMonitor.on('resume', onResume)
  registerTrustedMainWindowHandler(ipcMain, MESSAGING_REQUEST, getWindow, (_event, request: unknown) =>
    service.request(request))
  return Object.assign(() => {
    ipcMain.removeHandler(MESSAGING_REQUEST)
    app.off('browser-window-focus', onWindowFocus)
    powerMonitor.off('resume', onResume)
    service.stop()
    unsubscribe()
    preview.reset()
    cleanOpenFiles()
  }, { service, preview })
}
