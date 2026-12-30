import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parse, stringify } from 'yaml'
import { DESKTOP_UPDATE_FEEDS } from './desktop-release-channels.mjs'
import { priorReleaseKey } from './release-delta-parts.mjs'

const origin = 'https://updates.evanarts.com/'
const aliases = ['download/EWork-Odyssey-mac-arm64.dmg', 'download/sherlock-mac-arm64.dmg']

// Keep the installer for new users on the last verified release. Never publish
// a URL to a pending DMG in an electron-updater feed.
export function updateOnlyRecord(release, { dmgVersion, size, sha512 }) {
  const name = DESKTOP_UPDATE_FEEDS['latest-mac-notarized.yml']
  const mac = parse(release.feeds[name])
  const target = 'releases/v' + release.version + '/sherlock-mac-arm64.dmg'
  if (!Number.isSafeInteger(size) || size < 1 || !/^[a-zA-Z0-9+/]{86}==$/.test(sha512) ||
      !priorReleaseKey(target, release.version, dmgVersion) || mac.version !== release.version ||
      mac.files.length !== 2 || !mac.files[0].url.endsWith('.zip') ||
      !mac.files[1].url.endsWith('/' + target) || mac.path !== mac.files[0].url ||
      mac.sha512 !== mac.files[0].sha512) throw Error('Unexpected Mac installer or update archive')
  mac.files = [mac.files[0]]
  return { ...release, dmgVersion, dmgSize: size, dmgSha512: sha512, feeds: { ...release.feeds, [name]: stringify(mac, { lineWidth: 0 }) } }
}

export async function activeInstaller(fetchImpl = fetch) {
  let previous
  for (const route of aliases) {
    const res = await fetchImpl(new URL(route, origin), { method: 'HEAD', cache: 'no-store', redirect: 'error' })
    const headers = res.headers
    const record = {
      version: headers.get('x-sherlock-desktop-version'),
      dmgVersion: headers.get('x-sherlock-dmg-version'),
      sha512: headers.get('x-sherlock-sha512'),
      size: Number(headers.get('content-length'))
    }
    if (res.status !== 200 || headers.get('x-sherlock-release-route') !== 'r2' ||
        !headers.get('cache-control')?.includes('no-store') || !/^\d+\.\d+\.\d+$/.test(record.version) ||
        !/^\d+\.\d+\.\d+$/.test(record.dmgVersion) || !/^[a-zA-Z0-9+/]{86}==$/.test(record.sha512) ||
        !Number.isSafeInteger(record.size) || record.size <= 0 ||
        (previous && JSON.stringify(record) !== JSON.stringify(previous))) {
      throw Error('Both Mac aliases must support deferred installers and serve the same verified DMG')
    }
    previous = record
  }
  return previous
}

export async function deferredActivation(activation, current) {
  const release = JSON.parse(await readFile(activation.source, 'utf8'))
  const record = updateOnlyRecord(release, current)
  const source = path.join(path.dirname(activation.source), 'desktop-updates-only.json')
  await writeFile(source, JSON.stringify(record))
  return { ...activation, source }
}
