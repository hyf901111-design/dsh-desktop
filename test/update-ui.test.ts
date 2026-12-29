import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import type { UpdateStatus } from '../src/shared/contracts'
import { normalizeUpdateNotification } from '../src/preload/update-notification-store'
import {
  isUpdateDismissed,
  shouldShowUpdate,
  updateMessage
} from '../src/preload/update-view'

const downloading: UpdateStatus = {
  phase: 'downloading',
  currentVersion: '1.0.0',
  availableVersion: '1.1.0',
  percent: 42.2,
  manual: false
}

describe('desktop update control visibility', () => {
  it('shows update actions but keeps checks quiet until an update exists', () => {
    expect(shouldShowUpdate(downloading)).toBe(true)
    expect(
      shouldShowUpdate({ phase: 'checking', currentVersion: '1.0.0', manual: false })
    ).toBe(false)
    expect(
      shouldShowUpdate({ phase: 'checking', currentVersion: '1.0.0', manual: true })
    ).toBe(false)
  })

  it('keeps a dismissed version hidden while its download phase changes', () => {
    expect(isUpdateDismissed(downloading, '1.1.0')).toBe(true)
    expect(isUpdateDismissed({ ...downloading, availableVersion: '1.2.0' }, '1.1.0')).toBe(
      false
    )
  })

  it('formats localized progress copy', () => {
    expect(updateMessage(downloading, 'zh')).toBe('正在下载更新 42%')
    expect(updateMessage(downloading, 'en')).toBe('Downloading update 42%')
  })
})

describe('secure sidebar update wiring', () => {
  it('bundles a preload and mounts it without enabling Node in Harness', async () => {
    const [config, main, preload, sidebarControl] = await Promise.all([
      readFile('electron.vite.config.ts', 'utf8'),
      readFile('src/main/index.ts', 'utf8'),
      readFile('src/preload/index.ts', 'utf8'),
      readFile('src/preload/sidebar-update-control.ts', 'utf8')
    ])

    expect(config).toContain('preload:')
    expect(main).toContain("preload: join(import.meta.dirname, '../preload/index.cjs')")
    expect(main).toContain('nodeIntegration: false')
    expect(preload).toContain("ipcRenderer.on('updates:status-changed'")
    expect(preload).toContain("ipcRenderer.invoke('updates:download')")
    expect(preload).toContain("ipcRenderer.invoke('updates:install')")
    expect(preload).toContain('new SidebarUpdateControl(document, locale')
    expect(sidebarControl).toContain("'[data-dsh-sidebar-footer]'")
    expect(sidebarControl).toContain('width:28px')
    expect(sidebarControl).toContain('installSidebarNoticeStyles')
    expect(sidebarControl).not.toContain('data-update-confirm')
  })
})

it('explains preparation without promising an automatic restart', () => {
  const status: UpdateStatus = { currentVersion: '0.8.7', availableVersion: '0.8.8', phase: 'preparing', manual: true }
  expect(shouldShowUpdate(status)).toBe(true)
  expect(updateMessage(status, 'zh')).toContain('正在校验并解压')
  expect(updateMessage(status, 'zh')).not.toContain('自动重启')
  expect(updateMessage({ ...status, phase: 'error', message: '安装器准备超时' }, 'zh')).toBe('安装器准备超时')
})

it.each([
  ['checksum', '正在校验更新文件', 'Verifying the update file'],
  ['checking', '正在核对更新版本', 'Checking the update version'],
  ['verifying', '正在解压并验证应用签名', 'Extracting the app and verifying its signature'],
  ['confirming', '正在确认是否仍为最新版本', 'Confirming this is still the latest version']
] as const)('keeps the actual %s preparation stage through the notification bridge', (prepareStage, zh, en) => {
  const status = normalizeUpdateNotification({ ...downloading, phase: 'preparing', prepareStage, prepareStartedAt: Date.now() })!
  expect(status.prepareStartedAt).toBeTypeOf('number')
  expect(updateMessage(status, 'zh')).toContain(zh)
  expect(updateMessage(status, 'en')).toContain(en)
  expect(updateMessage(status, 'en')).not.toContain('%')
})

it('keeps timeout and signature guidance distinct without disclosing file paths', () => {
  const failure = { ...downloading, phase: 'error', message: 'file:///Users/private/app' }
  const timeout = normalizeUpdateNotification({ ...failure, errorStage: 'install', failureReason: 'timeout' })!
  expect(updateMessage(timeout, 'zh')).toContain('安装器可能仍在后台运行')
  expect(updateMessage(timeout, 'en')).toContain('keep working')
  expect(updateMessage({ ...timeout, errorStage: 'check' }, 'zh')).toContain('检查更新超时')
  expect(updateMessage({ ...timeout, errorStage: 'download' }, 'zh')).toContain('下载超时')
  const signature = normalizeUpdateNotification({ ...failure, failureReason: 'signature' })!
  expect(updateMessage(signature, 'en')).toContain('signature')
  expect(updateMessage(signature, 'zh')).not.toContain('/Users/')
  expect(normalizeUpdateNotification({ ...signature, failureReason: 'unknown' })).not.toHaveProperty('failureReason')
})
