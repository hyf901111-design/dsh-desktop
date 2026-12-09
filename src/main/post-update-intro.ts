import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { POST_UPDATE_INTRO_VERSION } from '../shared/post-update-intro'
import { bundledPluginProfileVersion } from './bundled-plugin-profile'
import { compareVersions } from './integrations/manifest'
import { isFreshDesktopProfile } from './state/launch-root'

const firstInstallMarker = 'first-install-intro'
const updateMarker = 'post-update-intro-' + POST_UPDATE_INTRO_VERSION

function markerPaths(userData: string, marker: string) {
  const path = join(userData, marker)
  return { pending: path + '.pending', shown: path + '.shown' }
}

/** Keep an eligible introduction pending until the profile reaches the main interface. */
export function preparePostUpdateIntro(userData: string, version: string): void {
  const firstInstall = isFreshDesktopProfile(userData)
  if (!firstInstall && version !== POST_UPDATE_INTRO_VERSION) return
  const { pending, shown } = markerPaths(userData, firstInstall ? firstInstallMarker : updateMarker)
  if (existsSync(shown) || existsSync(pending)) return

  if (!firstInstall) {
    const previous = bundledPluginProfileVersion(userData)
    if (!previous || !/^\d+\.\d+\.\d+$/u.test(previous) || compareVersions(previous, version) >= 0) return
  }
  mkdirSync(userData, { recursive: true, mode: 0o700 })
  writeFileSync(pending, '', { flag: 'wx', mode: 0o600, flush: true })
}

/** Consume the prompt when the main interface is ready, even if the user dismisses it immediately. */
export function claimPostUpdateIntro(userData: string, version: string): boolean {
  const claim = (marker: string) => {
    const { pending, shown } = markerPaths(userData, marker)
    if (existsSync(shown) || !existsSync(pending)) return false
    renameSync(pending, shown)
    return true
  }
  return claim(firstInstallMarker) || (version === POST_UPDATE_INTRO_VERSION && claim(updateMarker))
}
