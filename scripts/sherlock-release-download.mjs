import { priorReleaseKey } from './release-delta-parts.mjs'
import { DESKTOP_ACTIVATION_KEY, DESKTOP_UPDATE_FEEDS, WINDOWS_PREVIEW_ASSET_KEY, WINDOWS_PREVIEW_INSTALLER, WINDOWS_PREVIEW_MANIFEST_PATH, WINDOWS_STABLE_FEED, windowsPreviewInstallerKey } from './desktop-release-channels.mjs'
import {
  desktopDownloadHtml, DOWNLOAD_PAGE, BRANDED_DOWNLOAD, WINDOWS_X64_DOWNLOAD, ARTWORK, WORDMARK,
  LINUX_X64_APPIMAGE_DOWNLOAD,
  LINUX_ARM64_APPIMAGE_DOWNLOAD
} from './ework-desktop-download-page.mjs'
import artwork from './ework-download/odyssey.webp'
import wordmark from './ework-download/wordmark.webp'

const pageImages = new Map([[ARTWORK, artwork], [WORDMARK, wordmark]])

// Serve public release objects directly from R2 so HEAD cannot poison a later Range response.
const STABLE = 'download/sherlock-mac-arm64.dmg'
const IMMUTABLE = /^releases\/v\d+\.\d+\.\d+(?:-[\w.-]+)?\/(?:sherlock-[\w.-]+\.(?:zip(?:\.blockmap)?|dmg(?:\.blockmap)?|exe(?:\.blockmap)?)|sherlock-linux-(?:x64|arm64)\.(?:AppImage|deb))$/
const RELEASE_ROUTE_HEADER = 'x-sherlock-release-route'
const NO_CACHE = 'no-store, no-cache, max-age=0, must-revalidate'
const feedKeys = Object.values(DESKTOP_UPDATE_FEEDS)
const armFeed = DESKTOP_UPDATE_FEEDS['latest-linux-arm64.yml']
const requiredFeeds = feedKeys.filter(key => key !== armFeed)

const PLATFORM_ARCHIVES = new Map([
  [WINDOWS_X64_DOWNLOAD, 'sherlock-windows-x64-setup.exe'],
  [LINUX_X64_APPIMAGE_DOWNLOAD, 'sherlock-linux-x64.AppImage'],
  [LINUX_ARM64_APPIMAGE_DOWNLOAD, 'sherlock-linux-arm64.AppImage']
])
const pageHeaders = {
  'cache-control': NO_CACHE,
  'content-type': 'text/html; charset=utf-8',
  'content-security-policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  [RELEASE_ROUTE_HEADER]: 'r2'
}

function unavailableDownload() {
  return new Response(null, { status: 503, headers: { 'cache-control': NO_CACHE, [RELEASE_ROUTE_HEADER]: 'r2' } })
}

// The published preview manifest selects the archive. Match its size and digest
// against the immutable R2 object before serving the branded download.
async function readWindowsPreviewDownload(bucket) {
  const object = await bucket.get(WINDOWS_PREVIEW_MANIFEST_PATH.slice(1))
  if (!object || object.size > 256 * 1024) return null
  const { payload, signature } = await object.json()
  const base64Of64Bytes = /^[A-Za-z0-9+/]{86}==$/
  const maxPayloadBytes = 128 * 1024
  if (typeof payload !== 'string' || payload.length > 4 * Math.ceil(maxPayloadBytes / 3) ||
      typeof signature !== 'string' || !base64Of64Bytes.test(signature)) return null
  const bytes = Uint8Array.from(atob(payload), character => character.charCodeAt(0))
  if (!bytes.length || bytes.length > maxPayloadBytes) return null
  const { channel, version, size, sha512 } = JSON.parse(new TextDecoder().decode(bytes))
  if (channel !== 'windows-x64-preview' || typeof version !== 'string' ||
      !/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/.test(version) ||
      !Number.isSafeInteger(size) || size < 1 || size > 2 ** 31 || typeof sha512 !== 'string' || !base64Of64Bytes.test(sha512)) return null
  return { version, size, sha512 }
}

function singleRange(value, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value)
  if (!match || (!match[1] && !match[2]) || size === 0) return null
  const first = match[1] ? Number(match[1]) : undefined
  const last = match[2] ? Number(match[2]) : undefined
  if ([first, last].some(n => n !== undefined && !Number.isSafeInteger(n))) return null
  if (first === undefined) {
    if (!last) return null
    const length = Math.min(last, size)
    return { offset: size - length, length }
  }
  if (first >= size || (last !== undefined && last < first)) return null
  return { offset: first, length: Math.min(last ?? size - 1, size - 1) - first + 1 }
}

export async function serveReleaseDownload(request, bucket) {
  const url = new URL(request.url)
  const requestedKey = url.pathname.slice(1)
  const downloadPage = requestedKey === DOWNLOAD_PAGE || requestedKey === DOWNLOAD_PAGE + '/'
  const image = pageImages.get(requestedKey)
  const platformArchive = PLATFORM_ARCHIVES.get(requestedKey)
  const stableDownload = Boolean(platformArchive) || requestedKey === BRANDED_DOWNLOAD || requestedKey === STABLE
  const updateFeed = feedKeys.includes(requestedKey)
  const previewManifest = url.pathname === WINDOWS_PREVIEW_MANIFEST_PATH
  const immutable = IMMUTABLE.test(requestedKey) || WINDOWS_PREVIEW_ASSET_KEY.test(requestedKey)
  if (url.hostname !== 'updates.evanarts.com' || (!downloadPage && !image && !stableDownload && !updateFeed && !previewManifest && !immutable)) {
    return new Response('Not found', { status: 404 })
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  if (image) {
    return new Response(request.method === 'HEAD' ? null : image, { headers: {
      'content-type': 'image/webp',
      'content-length': String(image.byteLength),
      'cache-control': 'public, max-age=86400',
      'x-content-type-options': 'nosniff'
    } })
  }
  if (downloadPage) {
    const active = await bucket.get(DESKTOP_ACTIVATION_KEY)
    const release = await active?.json()
    const ua = request.headers.get('user-agent') || ''
    const html = desktopDownloadHtml(Boolean(release?.feeds?.[armFeed]), {
      preview: release?.windowsPreview === WINDOWS_PREVIEW_INSTALLER,
      en: url.searchParams.get('lang') === 'en',
      showGuide: url.searchParams.get('guide') === '1',
      platform: /Windows NT/i.test(ua) ? 'windows' : /Linux/i.test(ua) && !/Android/i.test(ua) ? 'linux' : 'mac'
    })
    const headers = new Headers(pageHeaders)
    headers.set('content-length', String(new TextEncoder().encode(html).length))
    return new Response(request.method === 'HEAD' ? null : html, { headers })
  }
  let key = stableDownload ? STABLE : requestedKey
  let platformVersion, previewInstaller, dmgVersion, pinnedDmg
  if (stableDownload || updateFeed) {
    const active = await bucket.get(DESKTOP_ACTIVATION_KEY)
    if (active) {
      const release = await active.json()
      const manualWindows = release?.windowsPreview === WINDOWS_PREVIEW_INSTALLER
      const required = manualWindows ? requiredFeeds.filter(feed => feed !== WINDOWS_STABLE_FEED) : requiredFeeds
      if ((manualWindows && Object.hasOwn(release.feeds ?? {}, WINDOWS_STABLE_FEED)) ||
          release?.schemaVersion !== 1 || typeof release.version !== 'string' ||
          !/^\d+\.\d+\.\d+$/.test(release.version) ||
          !required.every(feed => typeof release.feeds?.[feed] === 'string' && release.feeds[feed])) {
        return new Response(null, { status: 503, headers: { 'cache-control': NO_CACHE } })
      }
      if (updateFeed) {
        const yaml = release.feeds[requestedKey]
        const headers = new Headers({
          'cache-control': NO_CACHE,
          [RELEASE_ROUTE_HEADER]: 'r2',
          'x-sherlock-desktop-version': release.version
        })
        if (!yaml) return new Response(null, { status: 404, headers })
        headers.set('content-type', 'application/yaml')
        headers.set('content-length', String(new TextEncoder().encode(yaml).length))
        return new Response(request.method === 'HEAD' ? null : yaml, { headers })
      }
      if (platformArchive) {
        if (requestedKey === LINUX_ARM64_APPIMAGE_DOWNLOAD && !release.feeds[armFeed]) {
          return new Response(null, { status: 404, headers: { 'cache-control': NO_CACHE, [RELEASE_ROUTE_HEADER]: 'r2' } })
        }
        platformVersion = release.version
        key = `releases/v${platformVersion}/${platformArchive}`
        if (requestedKey === WINDOWS_X64_DOWNLOAD && manualWindows) {
          try {
            previewInstaller = await readWindowsPreviewDownload(bucket)
          } catch {
            return unavailableDownload()
          }
          if (!previewInstaller) return unavailableDownload()
          platformVersion = previewInstaller.version
          key = windowsPreviewInstallerKey(platformVersion)
        }
      } else {
        platformVersion = release.version
        dmgVersion = release.dmgVersion ?? release.version
        key = `releases/v${platformVersion}/sherlock-mac-arm64.dmg`
        if (release.dmgVersion !== undefined) {
          key = priorReleaseKey(key, platformVersion, dmgVersion)
          if (!key || !Number.isSafeInteger(release.dmgSize) || !/^[a-zA-Z0-9+/]{86}==$/.test(release.dmgSha512)) {
            return unavailableDownload()
          }
          pinnedDmg = { size: release.dmgSize, sha512: release.dmgSha512 }
        }
      }
    } else if (platformArchive) {
      return new Response('Not found', { status: 404, headers: { 'cache-control': NO_CACHE, [RELEASE_ROUTE_HEADER]: 'r2' } })
    }
  }
  const info = await bucket.head(key)
  if (!info) return new Response('Not found', {
    status: 404, headers: { 'cache-control': NO_CACHE, [RELEASE_ROUTE_HEADER]: 'r2' }
  })
  const headers = new Headers({ [RELEASE_ROUTE_HEADER]: 'r2' })
  info.writeHttpMetadata(headers)
  headers.set('etag', info.httpEtag)
  const sha512 = info.customMetadata?.sha512
  if (pinnedDmg && (info.size !== pinnedDmg.size || sha512 !== pinnedDmg.sha512)) return unavailableDownload()
  if (previewInstaller && (info.size !== previewInstaller.size || sha512 !== previewInstaller.sha512)) return unavailableDownload()
  if (sha512) headers.set('x-sherlock-sha512', sha512)
  if (info.checksums?.md5) {
    const md5 = Array.from(new Uint8Array(info.checksums.md5), byte => byte.toString(16).padStart(2, '0')).join('')
    headers.set('x-sherlock-md5', md5)
  }
  headers.set('last-modified', info.uploaded.toUTCString())
  headers.set('accept-ranges', 'bytes')
  headers.set('cache-control', stableDownload || updateFeed || previewManifest ? NO_CACHE : 'public, max-age=31536000, immutable')
  if (previewManifest) headers.set('content-type', 'application/json')
  if (dmgVersion) {
    headers.set('x-sherlock-desktop-version', platformVersion)
    headers.set('x-sherlock-dmg-version', dmgVersion)
  }
  if (requestedKey === BRANDED_DOWNLOAD) {
    headers.set('content-disposition', 'attachment; filename="EWork-Odyssey-mac-arm64.dmg"')
  } else if (platformArchive) {
    headers.set('content-disposition', `attachment; filename="${requestedKey.slice('download/'.length)}"`)
    headers.set('x-sherlock-desktop-version', platformVersion)
  }
  const ifNoneMatch = request.headers.get('if-none-match')
  if (ifNoneMatch?.split(',').some(tag => tag.trim() === '*' || tag.trim().replace(/^W\//, '') === info.httpEtag)) {
    return new Response(null, { status: 304, headers })
  }
  headers.set('content-length', String(info.size))
  if (request.method === 'HEAD') return new Response(null, { headers })
  let range
  const rawRange = request.headers.get('range')
  const ifRange = request.headers.get('if-range')
  const validatorMatches = !ifRange || ifRange === info.httpEtag || (
    Number.isFinite(Date.parse(ifRange)) && Math.floor(info.uploaded.getTime() / 1000) <= Math.floor(Date.parse(ifRange) / 1000)
  )
  if (rawRange && validatorMatches) {
    range = singleRange(rawRange, info.size)
    if (!range) return new Response(null, { status: 416, headers: {
      'content-range': `bytes */${info.size}`, 'cache-control': NO_CACHE, 'accept-ranges': 'bytes'
    } })
  }
  const object = await bucket.get(key, { onlyIf: { etagMatches: info.etag }, ...(range ? { range } : {}) })
  // A mutable alias changed between HEAD and GET: never splice different versions together.
  if (!object || !('body' in object)) return new Response(null, { status: 412, headers: { 'cache-control': NO_CACHE } })
  if (range) {
    headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${info.size}`)
    headers.set('content-length', String(range.length))
  }
  return new Response(object.body, { status: range ? 206 : 200, headers })
}
