import { DESKTOP_ACTIVATION_KEY, DESKTOP_UPDATE_FEEDS, WINDOWS_PREVIEW_ASSET_KEY, WINDOWS_PREVIEW_INSTALLER, WINDOWS_PREVIEW_MANIFEST_PATH, WINDOWS_STABLE_FEED } from './desktop-release-channels.mjs'

// Serve public release objects directly from R2 so HEAD cannot poison a later Range response.
const STABLE = 'download/sherlock-mac-arm64.dmg'
const BRANDED_DOWNLOAD = 'download/EWork-Odyssey-mac-arm64.dmg'
const IMMUTABLE = /^releases\/v\d+\.\d+\.\d+(?:-[\w.-]+)?\/(?:sherlock-[\w.-]+\.(?:zip(?:\.blockmap)?|dmg(?:\.blockmap)?|exe(?:\.blockmap)?)|sherlock-linux-(?:x64|arm64)\.(?:AppImage|deb))$/
const RELEASE_ROUTE_HEADER = 'x-sherlock-release-route'
const NO_CACHE = 'no-store, no-cache, max-age=0, must-revalidate'
const feedKeys = Object.values(DESKTOP_UPDATE_FEEDS)
const requiredFeeds = feedKeys.filter(key => key !== DESKTOP_UPDATE_FEEDS['latest-linux-arm64.yml'])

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
  const stableDownload = requestedKey === BRANDED_DOWNLOAD || requestedKey === STABLE
  const updateFeed = feedKeys.includes(requestedKey)
  const previewManifest = url.pathname === WINDOWS_PREVIEW_MANIFEST_PATH
  const immutable = IMMUTABLE.test(requestedKey) || WINDOWS_PREVIEW_ASSET_KEY.test(requestedKey)
  if (url.hostname !== 'updates.evanarts.com' || (!stableDownload && !updateFeed && !previewManifest && !immutable)) {
    return new Response('Not found', { status: 404 })
  }
  if (!['GET', 'HEAD'].includes(request.method)) {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }
  let key = stableDownload ? STABLE : requestedKey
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
      key = `releases/v${release.version}/sherlock-mac-arm64.dmg`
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
  if (sha512) headers.set('x-sherlock-sha512', sha512)
  if (info.checksums?.md5) {
    const md5 = Array.from(new Uint8Array(info.checksums.md5), byte => byte.toString(16).padStart(2, '0')).join('')
    headers.set('x-sherlock-md5', md5)
  }
  headers.set('last-modified', info.uploaded.toUTCString())
  headers.set('accept-ranges', 'bytes')
  headers.set('cache-control', stableDownload || updateFeed || previewManifest ? NO_CACHE : 'public, max-age=31536000, immutable')
  if (previewManifest) headers.set('content-type', 'application/json')
  if (requestedKey === BRANDED_DOWNLOAD) {
    headers.set('content-disposition', 'attachment; filename="EWork-Odyssey-mac-arm64.dmg"')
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
