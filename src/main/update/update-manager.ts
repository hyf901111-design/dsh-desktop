import { app, autoUpdater as nativeUpdater, BrowserWindow, ipcMain, powerMonitor, shell } from 'electron'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { disposeNativeMacPreparation, isNativeMacPreparationPending, prepareNativeMacInstall, resetNativeMacPreparation } from './native-install'
import { cancelUpdateRestartReceipt, consumeUpdateRestartReceipt, writeUpdateRestartReceipt } from './restart-receipt'
import { armMacRenameRecovery, repairRenamedMacDock } from './mac-update-recovery'
import electronUpdater from 'electron-updater'
import type { UpdateInfo } from 'builder-util-runtime'
import { validateLocalUpdateEnvironment, type LocalUpdateEnvironment } from './local-update-guard'
import type { LocalDownloadUpdater } from './local-download-updater'
import type { LocalCheckUpdater } from './local-check-updater'
import { readPreviewUpdateConfig } from '../../../scripts/lib/windows-preview-update.mjs'
import { WindowsPreviewProvider } from './windows-preview-provider'
import { WindowsPreviewUpdater } from './windows-preview-updater'
import { installMacUpdateTransfer, cancelMacUpdateTransfer, type MacTransferProgress } from './mac-download'
import { recordUpdateDiagnostic, updateLogCategory } from './update-diagnostics'
import { isSignatureRejection, readRejectedPackages, rememberRejectedPackage, updatePackageId } from './update-failure'
import type { UpdateStatus } from '../../shared/contracts'
import {
  getDebianDownloadUrl,
  shouldCheckAfterResume,
  supportsAutoUpdates,
  nextUpdateCheckDelay,
  UPDATE_STARTUP_DELAY_MS,
  UPDATE_STARTUP_JITTER_MS
} from './update-policy'
import {
  initialUpdateStatus,
  reduceUpdateStatus,
  type UpdateStateEvent
} from './update-state'
import {
  assertTrustedMainWindowEvent,
  type TrustedWindow
} from '../ipc-trust'

let autoUpdater: typeof electronUpdater.autoUpdater | LocalCheckUpdater | LocalDownloadUpdater = electronUpdater.autoUpdater
let updateAccess: 'production' | 'blocked' | 'check-only' | 'download-only' | 'local-test' =
  app.commandLine?.hasSwitch('sherlock-local-acceptance-origin') || app.commandLine?.hasSwitch('sherlock-local-update-feed') || app.commandLine?.hasSwitch('sherlock-local-update-download') ? 'blocked' : 'production'
const TRANSIENT_STATUS_MS = 8_000
const METADATA_TIMEOUT_MS = 30_000
const NATIVE_TIMEOUT_MS = 120_000

let status = initialUpdateStatus(app.getVersion())
let availableObserver: ((version: string) => void) | undefined
let automaticTimer: NodeJS.Timeout | undefined
let resetTimer: NodeJS.Timeout | undefined
let checkPromise: Promise<unknown> | undefined
let lastCheckedAt: number | undefined
let consecutiveFailures = 0
let failedMetadataCheck = false
type UpdateTarget = { version: string; packageId: string; releaseNotes?: string; debianDownloadUrl?: string }
let downloadedTarget: UpdateTarget | undefined
let preparedTarget: UpdateTarget | undefined
let rejectedPackages: string[] = []
let diagnosticDirectory: string | undefined
let latestTarget: UpdateTarget | undefined
let preparationPromise: Promise<UpdateStatus> | undefined
let preparationController: AbortController | undefined
let preparing = false
let refreshing = false
let stopped = false
let updateErrorEpoch = 0
let downloading = false
let installRequested = false
let installing = false
let activeInstallCleanup: (() => void) | undefined
let started = false
let handlersRegistered = false
let localDownloadUpdater: LocalDownloadUpdater | undefined
let prepareForRestart: (() => Promise<void>) | undefined
let windowsPreviewConfigured: boolean | undefined

export async function initializeWindowsPreviewUpdates(): Promise<boolean> {
  windowsPreviewConfigured = false
  if (updateAccess !== 'production' || !app.isPackaged || process.platform !== 'win32' || process.arch !== 'x64') return false
  try {
    const source = await readFile(join(process.resourcesPath, 'windows-preview-update.json'), 'utf8')
    const { origin, publicKey } = readPreviewUpdateConfig(JSON.parse(source))
    const previewUpdater = new WindowsPreviewUpdater()
    previewUpdater.disableWebInstaller = true
    previewUpdater.installDirectory = dirname(app.getPath('exe'))
    previewUpdater.setFeedURL({
      provider: 'custom', updateProvider: WindowsPreviewProvider, url: origin, publicKey
    } as Parameters<typeof previewUpdater.setFeedURL>[0])
    autoUpdater = previewUpdater
    windowsPreviewConfigured = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[updater] Invalid Windows preview update configuration', updateLogCategory(error))
  }
  return windowsPreviewConfigured
}

/** Called before IPC/menu registration. An attempted local setup can never fall back to production. */
export async function initializeLocalUpdateChecks(input: LocalUpdateEnvironment, temporaryDirectory: string, localTestBuild = false): Promise<void> {
  if (!input.acceptanceOrigin && !input.feedRequested && !input.downloadRequested && updateAccess === 'production') {
    if (localTestBuild) {
      updateAccess = 'local-test'
      status = reduceUpdateStatus(status, { type: 'unsupported', message: 'local-test' })
    }
    return
  }
  updateAccess = 'blocked'
  if (started || checkPromise) throw Error('Local update setup must precede update actions.')
  if (input.downloadRequested && !input.feedRequested) throw Error('Local download requires the explicit validated feed.')
  if (!input.feedRequested && input.acceptanceOrigin) {
    // Keep the isolated IPC guard closed and mirror the local menu in About.
    if (localTestBuild) status = reduceUpdateStatus(status, { type: 'unsupported', message: 'local-test' })
    return
  }
  const paths = await validateLocalUpdateEnvironment(input, temporaryDirectory)
  const application = {
    version: app.getVersion(), name: app.getName(), isPackaged: app.isPackaged,
    whenReady: async () => { await app.whenReady() }
  }
  if (input.downloadRequested) {
    const { LocalDownloadUpdater } = await import('./local-download-updater')
    localDownloadUpdater = await LocalDownloadUpdater.create(paths, application)
    autoUpdater = localDownloadUpdater
  } else {
    const { LocalCheckUpdater } = await import('./local-check-updater')
    autoUpdater = new LocalCheckUpdater(paths, application)
  }
  configureUpdater(true)
  updateAccess = input.downloadRequested ? 'download-only' : 'check-only'
  console.info('[updater] isolated local update mode', updateAccess)
}

function assertUpdateAccess(installation = false): void {
  if (updateAccess === 'blocked') throw Error('Local update checks are disabled until isolated initialization succeeds.')
  if (installation && updateAccess === 'check-only') throw Error('隔离更新验收仅允许检查，禁止下载或安装。')
  if (installation && updateAccess !== 'production') throw Error('隔离更新验收禁止安装或退出应用。')
}

export function setUpdateRestartPreparation(prepare: () => Promise<void>): void {
  prepareForRestart = prepare
}

export function onDesktopUpdateAvailable(observer: (version: string) => void): void {
  availableObserver = observer
}

export function getUpdateStatus(): UpdateStatus {
  if (updateAccess === 'check-only' || updateAccess === 'download-only') {
    return { ...status, localUpdateMode: updateAccess }
  }
  return { ...status }
}

export function registerUpdateHandlers(getMainWindow: () => TrustedWindow | undefined): void {
  if (handlersRegistered) return
  handlersRegistered = true
  ipcMain.handle('updates:status', (event) => {
    assertTrustedMainWindowEvent(event, getMainWindow())
    return getUpdateStatus()
  })
  ipcMain.handle('updates:activity', (event) => {
    assertTrustedMainWindowEvent(event, getMainWindow())
    checkAfterActivity()
  })
  ipcMain.handle('updates:check', (event) => {
    assertTrustedMainWindowEvent(event, getMainWindow())
    return checkForUpdates(true)
  })
  ipcMain.handle('updates:download', (event) => {
    assertTrustedMainWindowEvent(event, getMainWindow())
    return downloadAvailableUpdate()
  })
  ipcMain.handle('updates:install', (event) => {
    assertTrustedMainWindowEvent(event, getMainWindow())
    return installDownloadedUpdate()
  })
}

export function startUpdateManager(): void {
  if (updateAccess !== 'production') return
  if (started) return
  started = true
  stopped = false

  if (!supportsUpdates()) {
    transition({
      type: 'unsupported',
      message: 'Updates are available in installed macOS, Windows, AppImage, and Debian builds.'
    })
    return
  }

  void repairRenamedMacDock().catch(error => console.warn('[updater] Dock migration deferred', updateLogCategory(error)))
  configureUpdater()
  rejectedPackages = readRejectedPackages(app.getPath('userData'))
  try { diagnosticDirectory = app.getPath('logs') } catch { /* Diagnostics are optional. */ }
  const completed = consumeUpdateRestartReceipt(app.getPath('userData'), app.getVersion())
  if (completed) { status = completed; broadcast() }
  scheduleAutomaticCheck(UPDATE_STARTUP_DELAY_MS + Math.random() * UPDATE_STARTUP_JITTER_MS)
  powerMonitor.on('resume', checkAfterActivity)
  powerMonitor.on('unlock-screen', checkAfterActivity)
}

export async function checkForUpdates(manual = false): Promise<UpdateStatus> {
  if (updateAccess === 'local-test') return getUpdateStatus()
  assertUpdateAccess()
  if (!supportsUpdates()) {
    transition(
      {
        type: 'unsupported',
        message: 'Update checks require an installed desktop package.'
      },
      manual
    )
    if (manual) scheduleReset()
    return getUpdateStatus()
  }

  if (manual && (checkPromise || preparing || status.phase === 'downloading')) {
    status = { ...status, manual: true }
    broadcast()
  }
  if (installing || preparing || status.phase === 'downloading') return getUpdateStatus()
  if (checkPromise) {
    await checkPromise
    return getUpdateStatus()
  }
  // Check again when Squirrel has actually settled. A manual action can
  // explicitly resume waiting, but a timer should not restart the spinner.
  if (!manual && status.failureReason === 'timeout' && process.platform === 'darwin' &&
      isNativeMacPreparationPending(nativeUpdater)) {
    scheduleAutomaticCheck(nextUpdateCheckDelay(1))
    return getUpdateStatus()
  }
  // A periodic check must not briefly remove a prepared Restart action.
  if (status.phase !== 'downloaded' && (manual || status.failureReason !== 'signature')) transition({ type: 'check', manual })
  else status = { ...status, manual }
  if (automaticTimer) clearTimeout(automaticTimer)
  automaticTimer = undefined
  checkPromise = queryLatestUpdate().catch((error) => {
    if (stopped) return
    reportFailure(error, 'check')
    if (manual) scheduleReset()
  }).finally(() => {
    checkPromise = undefined
  })
  await checkPromise
  if (updateAccess === 'production' && !stopped && !installing && status.phase === 'available' && !supportsDebianDownloads()) {
    void downloadAvailableUpdate()
  } else {
    scheduleAfterAttempt()
  }
  return getUpdateStatus()
}

export async function installDownloadedUpdate(): Promise<void> {
  if (updateAccess === 'local-test') return
  assertUpdateAccess(true)
  if (supportsDebianDownloads() || status.phase !== 'downloaded' || !preparedTarget || preparedTarget.version !== status.availableVersion || installing || installRequested) return
  const target = preparedTarget.version
  const epoch = updateErrorEpoch
  const assertCurrent = () => {
    if (stopped) throw Error('应用正在退出，已取消更新重启。')
    if (epoch !== updateErrorEpoch) throw Error(status.message || '更新安装器状态已变化，请重试。')
  }
  installRequested = true
  installing = true
  let cancelRecovery: (() => void) | undefined
  const cleanupInstall = () => {
    const cancel = cancelRecovery
    cancelRecovery = undefined
    cancel?.()
    cancelUpdateRestartReceipt(app.getPath('userData'))
  }
  activeInstallCleanup = cleanupInstall
  try {
    if (!prepareForRestart) throw Error('研究状态保存入口尚未就绪，应用尚未退出。')
    transition({ type: 'install', stage: 'saving' }, true)
    await prepareForRestart()
    assertCurrent()
    cancelRecovery = process.platform === 'darwin' ? await armMacRenameRecovery(target) : undefined
    assertCurrent()
    writeUpdateRestartReceipt(app.getPath('userData'), app.getVersion(), target)
    transition({ type: 'install', stage: 'restarting' }, true)
    // The native installer is already ready: no download, network check or
    // extraction belongs on the explicit restart path.
    if (process.platform === 'darwin') nativeUpdater.quitAndInstall()
    else autoUpdater.quitAndInstall(process.platform === 'win32', true)
  } catch (error) {
    if (activeInstallCleanup === cleanupInstall) activeInstallCleanup = undefined
    // Recovery may finish arming after an earlier error cleared the global
    // cleanup handle. The attempt still owns that late-created guard.
    cleanupInstall()
    installing = false
    if (!stopped && epoch === updateErrorEpoch) reportFailure(error, 'install')
  } finally { installRequested = false }
}

function cancelPendingInstall(): void {
  const cleanup = activeInstallCleanup
  activeInstallCleanup = undefined
  cleanup?.()
}

export async function downloadAvailableUpdate(): Promise<UpdateStatus> {
  if (updateAccess === 'local-test') return getUpdateStatus()
  assertUpdateAccess()
  if (updateAccess === 'check-only') throw Error('隔离更新验收仅允许检查，禁止下载或安装。')
  if (updateAccess === 'download-only') {
    if (downloading || status.phase !== 'available') return getUpdateStatus()
    downloading = true
    try {
      // Isolated download checks may never prepare a native installer or quit.
      const latest = await checkForUpdates(true)
      if (latest.phase === 'available') await autoUpdater.downloadUpdate()
    } catch {
      // Actual AppUpdater download errors already drive the production event reducer.
      // Shutdown cancellation intentionally creates no artificial renderer phase.
    } finally { downloading = false }
    return getUpdateStatus()
  }
  if (preparationPromise) return preparationPromise
  if (status.phase !== 'available' || !latestTarget || rejectedPackages.includes(latestTarget.packageId)) return getUpdateStatus()
  if (supportsDebianDownloads()) {
    if (latestTarget?.version === status.availableVersion && latestTarget?.debianDownloadUrl) {
      await shell.openExternal(latestTarget.debianDownloadUrl)
    }
    return getUpdateStatus()
  }
  preparationPromise = prepareAvailableUpdate(latestTarget)
  try { return await preparationPromise } finally {
    preparationPromise = undefined
    scheduleAfterAttempt()
  }
}

function updateTarget(info: UpdateInfo): UpdateTarget {
  const notes = Array.isArray(info.releaseNotes)
    ? info.releaseNotes.find(note => note?.version === info.version)?.note
    : info.releaseNotes
  const releaseNotes = typeof notes === 'string' ? notes.slice(0, 16_000).trim() : ''
  return { version: info.version, packageId: updatePackageId(info, app.getVersion()), ...(releaseNotes ? { releaseNotes } : {}) }
}

// Bound both freshness checks as well as the initial poll. The SDK coalesces
// concurrent calls, and can still emit its result after the caller timed out.
async function queryLatestUpdate(): Promise<UpdateTarget | undefined> {
  refreshing = true
  latestTarget = undefined
  let timer: NodeJS.Timeout | undefined
  try {
    await Promise.race([
      autoUpdater.checkForUpdates(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('检查更新超时，请稍后重试。')), METADATA_TIMEOUT_MS)
      })
    ])
    return latestTarget
  } finally {
    clearTimeout(timer)
    refreshing = false
  }
}

function showPreparation(target: UpdateTarget, stage: NonNullable<UpdateStatus['prepareStage']>): void {
  const sameAttempt = status.phase === 'preparing' && status.availableVersion === target.version
  if (sameAttempt && status.prepareStage === stage) return
  const startedAt = sameAttempt ? status.prepareStartedAt : Date.now()
  transition({ type: 'prepare', ...target, stage, startedAt })
}

function showSignatureFailure(target: UpdateTarget): void {
  preparedTarget = undefined
  if (!rejectedPackages.includes(target.packageId)) {
    rejectedPackages = rememberRejectedPackage(app.getPath('userData'), target.packageId, rejectedPackages)
  }
  transition({
    type: 'error', errorStage: 'install', failureReason: 'signature', version: target.version,
    message: '更新包签名与当前应用不匹配，已停止本次更新。'
  })
}

function reportFailure(error: unknown, errorStage: NonNullable<UpdateStatus['errorStage']>): void {
  // Squirrel errors can arrive after a wait timed out, while the next version
  // is being checked. Attribute them to the archive actually handed to it.
  const target = errorStage === 'download' ? latestTarget : downloadedTarget
  if (updateAccess === 'production' && target && isSignatureRejection(error)) {
    showSignatureFailure(target)
    return
  }
  const message = errorMessage(error)
  const timeout = /timed?\s*out|ETIMEDOUT|超时/i.test(message)
  transition({ type: 'error', errorStage, message, ...(timeout ? { failureReason: 'timeout' } : {}) })
}

async function prepareAvailableUpdate(target: UpdateTarget): Promise<UpdateStatus> {
  preparing = true
  const controller = new AbortController()
  const epoch = updateErrorEpoch
  const assertCurrent = () => {
    controller.signal.throwIfAborted()
    if (epoch !== updateErrorEpoch) throw Error(status.message || '更新准备失败，请重试。')
  }
  preparationController = controller
  let errorStage: NonNullable<UpdateStatus['errorStage']> = 'download'
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      assertCurrent()
      if (rejectedPackages.includes(target.packageId)) {
        showSignatureFailure(target)
        return getUpdateStatus()
      }
      if (downloadedTarget?.packageId !== target.packageId) {
        preparedTarget = undefined
        // A timed-out wait may still own a running Squirrel command. Do not
        // replace its feed or let its late completion prepare a different ZIP.
        errorStage = 'install'
        if (process.platform === 'darwin') {
          if (downloadedTarget && isNativeMacPreparationPending(nativeUpdater)) showPreparation(downloadedTarget, 'verifying')
          await resetNativeMacPreparation(nativeUpdater, NATIVE_TIMEOUT_MS, controller.signal)
        }
        assertCurrent()
        errorStage = 'download'
        downloading = true
        if (status.phase !== 'available' || status.availableVersion !== target.version) transition({ type: 'available', ...target })
        transition({ type: 'progress', percent: 0 })
        try { await autoUpdater.downloadUpdate() } finally { downloading = false }
      }
      assertCurrent()
      if (downloadedTarget?.packageId !== target.packageId) throw Error('更新文件版本不匹配，请重新下载。')
      showPreparation(target, 'checking')
      errorStage = 'check'
      const before = await queryLatestUpdate()
      assertCurrent()
      if (!before) { transition({ type: 'not-available' }); return getUpdateStatus() }
      if (before.packageId !== target.packageId) { target = before; continue }
      errorStage = 'install'
      if (preparedTarget?.packageId !== target.packageId) {
        if (process.platform === 'darwin') {
          showPreparation(target, 'verifying')
          await prepareNativeMacInstall(nativeUpdater, NATIVE_TIMEOUT_MS, controller.signal)
        }
        assertCurrent()
        preparedTarget = target
      }
      errorStage = 'check'
      showPreparation(target, 'confirming')
      const after = await queryLatestUpdate()
      assertCurrent()
      if (!after) { preparedTarget = undefined; transition({ type: 'not-available' }); return getUpdateStatus() }
      if (after.packageId !== target.packageId) { target = after; continue }
      transition({ type: 'downloaded', ...after })
      return getUpdateStatus()
    }
    throw Error('更新版本连续变化，请稍后重试。')
  } catch (error) {
    if (!controller.signal.aborted && !stopped && epoch === updateErrorEpoch) reportFailure(error, errorStage)
    return getUpdateStatus()
  } finally {
    preparing = false
    if (preparationController === controller) preparationController = undefined
  }
}

export function stopUpdateManager(): Promise<void> {
  stopped = true
  if (updateAccess === 'production' && process.platform === 'darwin') cancelMacUpdateTransfer(autoUpdater)
  preparationController?.abort(Error('Update manager stopped.'))
  if (process.platform === 'darwin') disposeNativeMacPreparation(nativeUpdater)
  if (automaticTimer) clearTimeout(automaticTimer)
  if (resetTimer) clearTimeout(resetTimer)
  automaticTimer = undefined
  resetTimer = undefined
  if (started && app.isReady()) {
    powerMonitor.removeListener('resume', checkAfterActivity)
    powerMonitor.removeListener('unlock-screen', checkAfterActivity)
  }
  return localDownloadUpdater?.dispose().catch(error => console.warn('[updater] isolated cache cleanup refused', updateLogCategory(error))) ?? Promise.resolve()
}

function configureUpdater(localCheckOnly = false): void {
  if (!localCheckOnly && updateAccess === 'production' && process.platform === 'darwin') {
    installMacUpdateTransfer(autoUpdater, {
      nativeUpdater,
      onChecksum: () => {
        if (!stopped && downloading && latestTarget) showPreparation(latestTarget, 'checksum')
      }
    })
  }
  if (!localCheckOnly) autoUpdater.autoDownload = false
  // Do not hand an archive to Squirrel before the final freshness check.
  if (!localCheckOnly) autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false
  // State transitions are already logged by broadcast(). Do not duplicate
  // third-party verbose messages, especially those containing signed URLs.
  autoUpdater.logger = {
    info: () => {},
    warn: (message: unknown) => console.warn('[updater]', updateLogCategory(message)),
    error: (message: unknown) => console.error('[updater]', updateLogCategory(message)),
    debug: () => {}
  }

  autoUpdater.on('checking-for-update', () => {
    if (refreshing && !preparing && !installing && status.phase !== 'downloaded' && status.failureReason !== 'signature') {
      transition({ type: 'check', manual: status.manual })
    }
  })
  autoUpdater.on('update-available', (info) => {
    if (!refreshing || stopped) return
    const target = updateTarget(info)
    if (supportsDebianDownloads()) {
      const debianDownloadUrl = getDebianDownloadUrl(info.version, info.files, process.arch)
      if (!debianDownloadUrl) {
        latestTarget = undefined
        transition({ type: 'not-available' })
        scheduleReset()
        return
      }
      latestTarget = { ...target, debianDownloadUrl }
      transition({ type: 'available', ...target, manualPackage: 'deb' })
      return
    }
    latestTarget = target
    if (preparing || installing) return
    if (rejectedPackages.includes(target.packageId)) {
      if (status.failureReason !== 'signature' || status.availableVersion !== target.version) showSignatureFailure(target)
      return
    }
    transition({ type: preparedTarget?.packageId === target.packageId ? 'downloaded' : 'available', ...target })
  })
  autoUpdater.on('download-progress', (progress) => {
    if (stopped) return
    const transfer = progress as Partial<MacTransferProgress>
    transition({ type: 'progress', percent: progress.percent, transferredBytes: progress.transferred, totalBytes: progress.total, bytesPerSecond: progress.bytesPerSecond,
      downloadKind: transfer.downloadKind, archiveBytes: transfer.archiveBytes, reusedBytes: transfer.reusedBytes, resumedBytes: transfer.resumedBytes, fallbackReason: transfer.fallbackReason })
  })
  autoUpdater.on('update-not-available', () => {
    if (!refreshing || stopped) return
    latestTarget = undefined
    if (preparing || installing) return
    transition({ type: 'not-available' })
    scheduleReset()
  })
  autoUpdater.on('update-downloaded', (info) => {
    if (stopped || !downloading) return
    const target = updateTarget(info)
    downloadedTarget = target
    if (updateAccess === 'production') showPreparation(target, 'checking')
    else transition({ type: 'downloaded', ...target })
  })
  autoUpdater.on('error', (error, detail) => {
    if (stopped) return
    if (!refreshing && detail?.startsWith('Cannot check for updates:')) return
    updateErrorEpoch++
    if (!refreshing && !downloading) {
      preparedTarget = undefined
      if (process.platform === 'darwin') disposeNativeMacPreparation(nativeUpdater, error)
    }
    if (installing) cancelPendingInstall()
    installing = false
    reportFailure(error, refreshing ? 'check' : downloading ? 'download' : 'install')
    if (status.manual && refreshing && !preparing) scheduleReset()
  })
}

function transition(event: UpdateStateEvent, manualOverride?: boolean): void {
  if (event.type !== 'reset' && resetTimer) {
    clearTimeout(resetTimer)
    resetTimer = undefined
  }

  status = reduceUpdateStatus(status, event)
  if (manualOverride !== undefined) status.manual = manualOverride

  broadcast()
}

function broadcast(): void {
  if (diagnosticDirectory && started && app.isReady()) recordUpdateDiagnostic(diagnosticDirectory, status)
  console.info('[updater] status', status.phase, status.installStage ?? status.percent ?? '')
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('updates:status-changed', getUpdateStatus())
  }
  if (updateAccess === 'production' && status.phase === 'available' && status.availableVersion)
    availableObserver?.(status.availableVersion)
}

function scheduleReset(): void {
  if (!status.manual) return
  if (resetTimer) clearTimeout(resetTimer)
  resetTimer = setTimeout(() => transition({ type: 'reset' }), TRANSIENT_STATUS_MS)
}

function checkAfterActivity(): void {
  // Keep startup jitter, isolated previews and in-flight operations intact.
  if (!started || stopped || lastCheckedAt === undefined || checkPromise || preparationPromise || installing) return
  if (shouldCheckAfterResume(lastCheckedAt, Date.now(), failedMetadataCheck)) void checkForUpdates()
}

// Count the outcome once, even when electron-updater both emits an error and
// rejects its promise. A download includes two freshness checks of its own.
function scheduleAfterAttempt(): void {
  if (!started || stopped || updateAccess !== 'production') return
  lastCheckedAt = Date.now()
  // Only a metadata failure gets a short foreground cooldown. Frequent app
  // switches must not start another large transfer every few seconds.
  failedMetadataCheck = status.phase === 'error' && status.errorStage === 'check'
  consecutiveFailures = status.phase === 'error' && status.failureReason !== 'signature' ? consecutiveFailures + 1 : 0
  scheduleAutomaticCheck(nextUpdateCheckDelay(consecutiveFailures))
}

function scheduleAutomaticCheck(delay: number): void {
  if (automaticTimer) clearTimeout(automaticTimer)
  automaticTimer = setTimeout(() => {
    automaticTimer = undefined
    if (stopped) return
    // A timer firing during restart must not strand a client if restart fails.
    if (installing || preparing || checkPromise || status.phase === 'downloading') {
      scheduleAutomaticCheck(nextUpdateCheckDelay(1))
      return
    }
    void checkForUpdates()
  }, delay)
}

function supportsDebianDownloads(): boolean {
  return updateAccess === 'production' && app.isPackaged && process.platform === 'linux' &&
    (process.arch === 'x64' || process.arch === 'arm64') && autoUpdater instanceof electronUpdater.DebUpdater
}

function supportsUpdates(): boolean {
  if (windowsPreviewConfigured === false && updateAccess === 'production') return false
  return supportsDebianDownloads() || supportsAutoUpdates(app.isPackaged, process.platform, {
    file: process.env.APPIMAGE,
    directory: process.env.APPDIR,
    executable: process.execPath
  })
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
