import { createHash, randomUUID } from 'node:crypto'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { UpdateInfo } from 'builder-util-runtime'

// The same version may be republished with a corrected archive. Compare the
// published checksums, not the download URL (which may have a short-lived token).
export function updatePackageId(info: UpdateInfo, currentVersion: string): string {
  // MacUpdater installs a ZIP. Our standard feed also lists the manual DMG,
  // which can change independently. Keep the original full fingerprint for
  // ambiguous multi-architecture feeds and manifests without a ZIP digest.
  const archives = process.platform === 'darwin'
    ? info.files?.filter(file => typeof file.url === 'string' && /\.zip$/i.test(file.url.split(/[?#]/, 1)[0] ?? ''))
    : undefined
  const files = archives?.length === 1 && archives[0]?.sha512 ? archives : info.files
  const hashes = files?.map(file => file.sha512).filter(Boolean).sort()
  return createHash('sha256')
    .update(JSON.stringify([process.execPath, currentVersion, info.version, hashes?.length ? hashes : info.sha512]))
    .digest('hex')
}

export function isSignatureRejection(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code
  if (code === 'ERR_UPDATER_INVALID_SIGNATURE' || String(code) === '-67050') return true
  const message = error instanceof Error ? error.message : String(error)
  return /code signature .*did not pass validation|code failed to satisfy specified code requirement|代码未能满足指定的代码要求|errSecCSReqFailed|not signed by the application owner/i.test(message)
}

// One non-sensitive marker per profile. Never trust it to enable an install.
// If persistence fails, the manager still suppresses retries for this session.
const filename = 'update-rejected-package'
export function readRejectedPackage(directory: string): string | undefined {
  try {
    const value = readFileSync(join(directory, filename), 'utf8')
    if (/^[a-f0-9]{64}$/.test(value)) return value
  } catch { /* No previous rejection. */ }
}

export function rememberRejectedPackage(directory: string, packageId: string): void {
  const path = join(directory, filename)
  const draft = path + '.' + randomUUID()
  try {
    writeFileSync(draft, packageId, { mode: 0o600, flag: 'wx' })
    renameSync(draft, path)
  } catch {
    console.warn('[updater] could not persist signature rejection')
  }
}
