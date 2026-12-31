import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PostUpdateIntro } from '../shared/post-update-intro'
import { bundledPluginProfileVersion } from './bundled-plugin-profile'
import { compareVersions } from './integrations/manifest'
import { isFreshDesktopProfile } from './state/launch-root'

const firstInstallMarker = 'first-install-intro'
// Key the announcement by feature so skipping a release still shows it once.
const firstCyclopsRelease = '2.0.0'
const cyclopsMarker = 'post-update-intro-cyclops-' + firstCyclopsRelease
// Newest first. Keep a separate receipt for each edition of the tour so
// installed users see the new map once, even across a skipped release.
const townReleases = ['2.1.7', '2.1.6', '2.1.5', '2.1.4', '2.1.3', '2.1.2', '2.1.1', '2.1.0']
const townMarker = (release: string) => 'post-update-intro-town-' + release

function markerPaths(userData: string, marker: string) {
  const path = join(userData, marker)
  return { pending: path + '.pending', shown: path + '.shown' }
}

/** Keep an eligible introduction pending until the profile reaches the main interface. */
export function preparePostUpdateIntro(userData: string, version: string): void {
  let marker = firstInstallMarker
  const fresh = isFreshDesktopProfile(userData)
  const previous = fresh ? undefined : bundledPluginProfileVersion(userData)
  // A missing plugin receipt also occurs on installations interrupted before setup.
  if (!previous && townReleases.includes(version)) {
    marker = townMarker(version)
  } else if (!fresh) {
    if (!previous || !/^\d+\.\d+\.\d+$/u.test(previous) || !/^\d+\.\d+\.\d+$/u.test(version)) return
    const crossed = (release: string) => compareVersions(previous, release) < 0 && compareVersions(version, release) >= 0
    const latest = townReleases.find(crossed)
    if (latest) marker = townMarker(latest)
    else if (crossed(firstCyclopsRelease)) marker = cyclopsMarker
    else return
  }
  for (const release of townReleases) {
    const newer = townMarker(release)
    if (marker === newer) break
    if (existsSync(markerPaths(userData, newer).shown)) return
  }
  const { pending, shown } = markerPaths(userData, marker)
  if (existsSync(shown) || existsSync(pending)) return
  mkdirSync(userData, { recursive: true, mode: 0o700 })
  writeFileSync(pending, '', { flag: 'wx', mode: 0o600, flush: true })
}

/** Consume the prompt when the main interface is ready, even if the user dismisses it immediately. */
export function claimPostUpdateIntro(userData: string): PostUpdateIntro | false {
  const claim = (marker: string) => {
    const { pending, shown } = markerPaths(userData, marker)
    if (existsSync(shown) || !existsSync(pending)) return false
    renameSync(pending, shown)
    return true
  }
  // Consume every pending edition, including interrupted earlier starts.
  const town = townReleases.map(release => claim(townMarker(release)))
  if (town.includes(true)) {
    claim(cyclopsMarker)
    claim(firstInstallMarker)
    return 'town'
  }
  if (claim(cyclopsMarker)) {
    // A first install that never reached the shell must not queue a second prompt.
    claim(firstInstallMarker)
    return 'cyclops'
  }
  return claim(firstInstallMarker) && 'app-factory'
}
