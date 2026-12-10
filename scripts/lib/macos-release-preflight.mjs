import path from 'node:path'
import { DESKTOP_UPDATE_FEEDS } from '../desktop-release-channels.mjs'
import { verifyZipTimestamps } from './normalize-zip-timestamps.mjs'
import { inspectReleaseDifferential } from './release-differential-preflight.mjs'

export async function verifyMacReleaseArchives(plan) {
  const archives = []
  for (const entry of plan) {
    if (entry.phase !== 'immutable') continue
    const name = path.posix.basename(entry.key)
    const match = /^sherlock-mac-(?:arm64|x64)(-legacy)?\.zip$/.exec(name)
    if (!match) continue
    try {
      await verifyZipTimestamps(entry.source)
    } catch (error) {
      throw new Error(`${name}: ZIP timestamp verification failed: ${error.message} Use the final dist-release output from prepare-macos-dual-release.mjs.`, { cause: error })
    }
    const feed = DESKTOP_UPDATE_FEEDS[match[1] ? 'latest-mac.yml' : 'latest-mac-notarized.yml']
    archives.push({ name, feed, entry })
  }
  return archives
}

export async function reportMacReleaseDifferentials(archives, plan, previousFeeds, { version, origin, fetchImpl }) {
  for (const { name, entry, feed } of archives) {
    const previous = previousFeeds.get(feed)
    const oldKey = `releases/v${previous?.version}/${name}`
    const expectedUrl = new URL(oldKey, origin).href
    const feedUrl = new URL(feed, origin)
    const oldArchive = Array.isArray(previous?.files) && previous.files.find(file =>
      typeof file?.url === 'string' && new URL(file.url, feedUrl).href === expectedUrl
    )
    if (!Number.isSafeInteger(oldArchive?.size) || oldArchive.size <= 0) {
      throw new Error(`The current feed ${feed} does not identify the previous archive for ${name}.`)
    }
    const blockmap = plan.find(asset => asset.phase === 'immutable' && asset.key === entry.key + '.blockmap')
    if (!blockmap) throw new Error(`Missing local blockmap for ${name}.`)
    const { archiveBytes, downloadBytes, reusedBytes, ranges } = await inspectReleaseDifferential({
      archive: entry.source, blockmap: blockmap.source, label: name, fetchImpl,
      previous: { url: new URL(oldKey + '.blockmap', origin), size: oldArchive.size }
    })
    console.error(`macOS differential ${name} ${previous.version} → ${version}: ${downloadBytes}/${archiveBytes} bytes (${(100 * downloadBytes / archiveBytes).toFixed(1)}%), ${reusedBytes} bytes reused, ${ranges} planned ranges.`)
  }
}
