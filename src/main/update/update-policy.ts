import { posix } from 'node:path'

export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1_000
export const UPDATE_STARTUP_DELAY_MS = 15_000
export const UPDATE_STARTUP_JITTER_MS = 15_000

export function supportsAutoUpdates(
  isPackaged: boolean,
  platform: NodeJS.Platform,
  appImage?: { file?: string; directory?: string; executable: string }
): boolean {
  if (!isPackaged) return false
  if (platform === 'darwin' || platform === 'win32') return true
  if (platform !== 'linux' || !appImage?.file || !appImage.directory) return false
  // A Debian installation can inherit APPIMAGE from an unrelated launcher.
  return posix.isAbsolute(appImage.file) && posix.isAbsolute(appImage.directory) &&
    posix.dirname(appImage.executable) === posix.normalize(appImage.directory).replace(/\/$/, '')
}

export function shouldCheckAfterResume(lastCheckedAt: number, now = Date.now()): boolean {
  return now - lastCheckedAt >= UPDATE_CHECK_INTERVAL_MS
}
