import { existsSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { POST_UPDATE_INTRO_VERSION } from '../shared/post-update-intro'
import { bundledPluginProfileVersion } from './bundled-plugin-profile'
import { compareVersions } from './integrations/manifest'

function markerPaths(userData: string) {
  const path = join(userData, 'post-update-intro-' + POST_UPDATE_INTRO_VERSION)
  return { pending: path + '.pending', shown: path + '.shown' }
}

/** Keep the first run pending until the new or upgraded profile reaches the main interface. */
export function preparePostUpdateIntro(userData: string, version: string): void {
  if (version !== POST_UPDATE_INTRO_VERSION) return
  const { pending, shown } = markerPaths(userData)
  if (existsSync(shown) || existsSync(pending)) return

  const previous = bundledPluginProfileVersion(userData)
  if (previous !== undefined && (!/^\d+\.\d+\.\d+$/u.test(previous) || compareVersions(previous, version) >= 0)) return
  writeFileSync(pending, '', { flag: 'wx', mode: 0o600, flush: true })
}

/** Consume the prompt when the main interface is ready, even if the user dismisses it immediately. */
export function claimPostUpdateIntro(userData: string, version: string): boolean {
  if (version !== POST_UPDATE_INTRO_VERSION) return false
  const { pending, shown } = markerPaths(userData)
  if (existsSync(shown) || !existsSync(pending)) return false
  renameSync(pending, shown)
  return true
}
