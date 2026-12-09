import { afterEach, expect, it, vi } from 'vitest'
import { updateMessage } from '../src/preload/update-view'

const mocks = vi.hoisted(() => {
  class DebianUpdater {
    private updateAvailable?: (info: unknown) => void

    on(event: string, listener: (value: unknown) => void) {
      if (event === 'update-available') this.updateAvailable = listener
      return this
    }

    checkForUpdates = vi.fn(async () => this.updateAvailable?.({
      version: '1.8.5',
      releaseNotes: 'Release highlights',
      files: [{
        url: '../releases/v1.8.5/sherlock-linux-x64.deb',
        size: 100,
        sha512: Buffer.alloc(64).toString('base64')
      }]
    }))

    downloadUpdate = vi.fn()
    quitAndInstall = vi.fn()
  }

  return { DebianUpdater, updater: new DebianUpdater(), openExternal: vi.fn() }
})

vi.mock('electron', () => ({
  app: { isPackaged: true, getVersion: () => '1.8.4', getPath: () => '/isolated-test', isReady: () => true },
  BrowserWindow: { getAllWindows: () => [] },
  powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
  shell: { openExternal: mocks.openExternal }
}))
vi.mock('electron-updater', () => ({
  default: { autoUpdater: mocks.updater, DebUpdater: mocks.DebianUpdater }
}))
vi.mock('../src/main/update/restart-receipt', () => ({ consumeUpdateRestartReceipt: () => undefined }))
vi.mock('../src/main/update/mac-update-recovery', () => ({ repairRenamedMacDock: async () => {} }))

afterEach(() => vi.unstubAllGlobals())

it('announces a Debian update in the existing UI and only opens the installer URL on explicit download', async () => {
  vi.stubGlobal('process', { ...process, platform: 'linux', arch: 'x64' })
  const manager = await import('../src/main/update/update-manager')
  try {
    manager.startUpdateManager()
    const result = await manager.checkForUpdates()
    expect(result).toMatchObject({
      phase: 'available', availableVersion: '1.8.5', releaseNotes: 'Release highlights', manualPackage: 'deb'
    })
    expect(updateMessage(result, 'zh')).toContain('系统软件包管理器')
    expect(mocks.openExternal).not.toHaveBeenCalled()
    await manager.downloadAvailableUpdate()
    expect(mocks.openExternal).toHaveBeenCalledExactlyOnceWith('https://updates.evanarts.com/releases/v1.8.5/sherlock-linux-x64.deb')
    await manager.installDownloadedUpdate()
    expect(mocks.updater.downloadUpdate).not.toHaveBeenCalled()
    expect(mocks.updater.quitAndInstall).not.toHaveBeenCalled()
  } finally {
    await manager.stopUpdateManager()
  }
})
