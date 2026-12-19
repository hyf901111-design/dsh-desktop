import path from 'node:path'
import { stat } from 'node:fs/promises'
import { DESKTOP_UPDATE_FEEDS } from '../desktop-release-channels.mjs'
import { runMacZipTask } from './mac-zip-runtime.mjs'
import { inspectReleaseDifferential } from './release-differential-preflight.mjs'

export async function verifyMacReleaseArchives(plan) {
  const archives = []
  for (const entry of plan) {
    if (entry.phase !== 'immutable') continue
    const name = path.posix.basename(entry.key)
    const match = /^sherlock-mac-(?:arm64|x64)(-legacy)?(?:-r[1-9]\d*)?\.zip$/.exec(name)
    if (!match) continue
    try {
      await runMacZipTask('verify', entry.source)
    } catch (error) {
      throw new Error(`${name}: ZIP timestamp or compression verification failed: ${error.message} Use the final dist-release output from prepare-macos-dual-release.mjs.`, { cause: error })
    }
    const feed = DESKTOP_UPDATE_FEEDS[match[1] ? 'latest-mac.yml' : 'latest-mac-notarized.yml']
    archives.push({ name: name.replace(/-r[1-9]\d*\.zip$/, '.zip'), feed, entry })
  }
  return archives
}

export async function reportMacReleaseDifferentials(archives, plan, previousFeeds, { version, origin, fetchImpl }) {
  for (const { name, entry, feed } of archives) {
    const previous = previousFeeds.get(feed)
    // The URL in the active feed selects the exact ZIP, including packaging revisions.
    const base = new URL('releases/v' + previous?.version + '/' + name.slice(0, -4), origin).href
    const feedUrl = new URL(feed, origin)
    const matches = (Array.isArray(previous?.files) ? previous.files : []).filter(file => {
      if (typeof file?.url !== 'string') return false
      const href = new URL(file.url, feedUrl).href
      return href.startsWith(base) && /^(?:-r[1-9]\d*)?\.zip$/.test(href.slice(base.length))
    })
    const [oldArchive] = matches
    if (matches.length !== 1 || !Number.isSafeInteger(oldArchive?.size) || oldArchive.size <= 0) {
      throw new Error(`The current feed ${feed} does not identify the previous archive for ${name}.`)
    }
    const blockmap = plan.find(asset => asset.phase === 'immutable' && asset.key === entry.key + '.blockmap')
    if (!blockmap) throw new Error(`Missing local blockmap for ${name}.`)
    const previousUrl = new URL(oldArchive.url, feedUrl)
    const { archiveBytes, downloadBytes, reusedBytes, ranges } = await inspectReleaseDifferential({
      archive: entry.source, blockmap: blockmap.source, label: name, fetchImpl,
      previous: { url: new URL(previousUrl.href + '.blockmap'), size: oldArchive.size }
    })
    const total = downloadBytes + (await stat(blockmap.source)).size
    console.error(`macOS differential ${name} ${previous.version} → ${version}: ${downloadBytes}/${archiveBytes} bytes (${(100 * downloadBytes / archiveBytes).toFixed(1)}%), ${reusedBytes} bytes reused, ${ranges} planned ranges, ${total} bytes with target blockmap, baseline ${previousUrl.pathname}.`)
  }
}
