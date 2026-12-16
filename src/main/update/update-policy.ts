import { posix } from 'node:path'
import type { UpdateInfo } from 'builder-util-runtime'

export const UPDATE_STARTUP_DELAY_MS = 15_000
export const UPDATE_STARTUP_JITTER_MS = 15_000
export const UPDATE_CHECK_INTERVAL_MS = 15 * 60_000
export const UPDATE_ACTIVITY_INTERVAL_MS = 5 * 60_000
const RETRY_INTERVALS_MS = [60_000, 3 * 60_000, 10 * 60_000]

export function nextUpdateCheckDelay(failures: number): number {
  return RETRY_INTERVALS_MS[failures - 1] ?? UPDATE_CHECK_INTERVAL_MS
}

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

export function getDebianDownloadUrl(
  version: string,
  files: UpdateInfo['files'] | undefined,
  arch: string
): string | undefined {
  if ((arch !== 'x64' && arch !== 'arm64') || !/^\d+\.\d+\.\d+$/.test(version)) return
  const key = `releases/v${version}/sherlock-linux-${arch}.deb`
  const match = files?.find(file => file?.url === '../' + key)
  if (!match || !Number.isSafeInteger(match.size) || (match.size ?? 0) <= 0 || !/^[A-Za-z0-9+/]{86}==$/.test(match.sha512)) return
  return 'https://updates.evanarts.com/' + key
}

export function shouldCheckAfterResume(lastCheckedAt: number, now = Date.now(), failed = false): boolean {
  return now < lastCheckedAt || now - lastCheckedAt >= (failed ? 15_000 : UPDATE_ACTIVITY_INTERVAL_MS)
}
