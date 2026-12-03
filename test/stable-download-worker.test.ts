import { readFile } from 'node:fs/promises'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { DESKTOP_UPDATE_FEEDS } from '../scripts/desktop-release-channels.mjs'
import worker, { STABLE_DOWNLOAD_CACHE_CONTROL } from '../scripts/sherlock-stable-download-worker.mjs'

describe('Sherlock stable download Worker', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('serves the macOS and Linux feeds while keeping an unsigned preview out of Windows Update', async () => {
    const release = {
      schemaVersion: 1, version: '1.8.5', windowsPreview: 'sherlock-dev-windows-x64-setup.exe',
      feeds: Object.fromEntries(['latest/latest-mac.yml','notarized/latest/latest-mac.yml','latest/latest-linux.yml']
        .map(key => [key, 'version: 1.8.5']))
    }
    const bucket = { get: async () => ({json: async () => release}) }
    const open = (key: string) => worker.fetch(new Request('https://updates.evanarts.com/' + key), { SHERLOCK_RELEASES: bucket })
    expect((await open('latest/latest.yml')).status).toBe(404)
    expect(await (await open('latest/latest-linux.yml')).text()).toBe('version: 1.8.5')
    release.feeds['latest/latest.yml'] = 'unsigned'
    expect((await open('latest/latest.yml')).status).toBe(503)
  })

  it('serves the signed Windows preview manifest independently of desktop activation', async () => {
    const manifest = '{"payload":"signed","signature":"example"}'
    const bucket = {
      head: vi.fn(async (key: string) => key === 'preview/windows/manifest.json' &&
        ({ size: manifest.length, httpEtag: '"preview"', uploaded: new Date(), writeHttpMetadata() {} })),
      get: vi.fn(async () => ({ body: manifest }))
    }
    const get = (path: string) => worker.fetch(new Request('https://updates.evanarts.com' + path), { SHERLOCK_RELEASES: bucket })
    const response = await get('/preview/windows/manifest.json?noCache=42')
    expect(response.headers.get('cache-control')).toBe(STABLE_DOWNLOAD_CACHE_CONTROL)
    expect(response.headers.get('content-type')).toBe('application/json')
    await expect(response.text()).resolves.toBe(manifest)
    expect(bucket.get).toHaveBeenCalledExactlyOnceWith('preview/windows/manifest.json', { onlyIf: { etagMatches: undefined } })
    expect((await get('/preview/windows/manifest.json.bak')).status).toBe(404)
  })

  it('serves a distinct immutable Windows preview installer and its blockmap with single ranges', async () => {
    const installer = 'sherlock-dev-windows-x64-setup.exe'
    const preview = `preview/windows/releases/v1.8.6/${installer}`
    const stable = `releases/v1.8.6/${installer}`
    const assets = new Map([[preview, 'new'], [`${preview}.blockmap`, 'map'], [stable, 'old']])
    const bucket = {
      head: async (key: string) => assets.has(key) && (
        { size: 3, httpEtag: '"preview"', uploaded: new Date(), writeHttpMetadata() {} }),
      get: async (key: string, options: { range?: { offset: number, length: number } }) => {
        const data = assets.get(key)!
        const range = options.range
        return { body: range ? data.slice(range.offset, range.offset + range.length) : data }
      }
    }
    const get = (key: string, headers?: HeadersInit) => worker.fetch(
      new Request(`https://updates.evanarts.com/${key}`, { headers }), { SHERLOCK_RELEASES: bucket }
    )
    const range = await get(preview, { range: 'bytes=0-1' })
    expect(range.status).toBe(206)
    expect(range.headers.get('content-range')).toBe('bytes 0-1/3')
    expect(range.headers.get('cache-control')).toContain('immutable')
    expect(await range.text()).toBe('ne')
    expect(await (await get(`${preview}.blockmap`)).text()).toBe('map')
    expect(await (await get(stable)).text()).toBe('old')
    expect((await get(preview.replace(installer, 'other.exe'))).status).toBe(404)
  })

  it('preserves the origin response while forcing the mutable DMG alias to bypass browser caches', async () => {
    const originResponse = new Response('x', {
      status: 206,
      statusText: 'Partial Content',
      headers: {
        'accept-ranges': 'bytes',
        'cache-control': 'max-age=14400, must-revalidate',
        'content-range': 'bytes 0-0/326629177',
        etag: '"release-etag"'
      }
    })
    const fetchOrigin = vi.fn(async () => originResponse)
    vi.stubGlobal('fetch', fetchOrigin)
    const request = new Request(
      'https://updates.evanarts.com/download/sherlock-mac-arm64.dmg',
      { headers: { range: 'bytes=0-0' } }
    )

    const response = await worker.fetch(request)

    expect(fetchOrigin).toHaveBeenCalledWith(request)
    expect(response.status).toBe(206)
    expect(response.statusText).toBe('Partial Content')
    expect(response.headers.get('accept-ranges')).toBe('bytes')
    expect(response.headers.get('content-range')).toBe('bytes 0-0/326629177')
    expect(response.headers.get('etag')).toBe('"release-etag"')
    expect(response.headers.get('cache-control')).toBe(STABLE_DOWNLOAD_CACHE_CONTROL)
    await expect(response.text()).resolves.toBe('x')
  })

  it('routes cache-busted updater requests and download aliases through the release Worker', async () => {
    const config = await readFile('config/sherlock-stable-download-worker.toml', 'utf8')
    const patterns = Array.from(config.matchAll(/^pattern = "([^"]+)"$/gm), match => match[1])
    const mutablePaths = [
      ...Object.values(DESKTOP_UPDATE_FEEDS),
      'preview/windows/manifest.json',
      'download/sherlock-mac-arm64.dmg',
      'download/EWork-Odyssey-mac-arm64.dmg'
    ]

    expect(config).toContain('name = "sherlock-stable-download"')
    expect(config).toContain('zone_id = "6f467b786713bdf33ed46e8a89d780d9"')
    expect(config).toContain('workers_dev = false')
    expect(patterns).toContain('updates.evanarts.com/releases/*')
    expect(patterns).toContain('updates.evanarts.com/preview/windows/releases/*')
    for (const path of mutablePaths) {
      expect(patterns).toContain(`updates.evanarts.com/${path}*`)
    }
  })

  it('serves the legacy feeds until one activation switches the three platforms together', async () => {
    const mac = 'latest/latest-mac.yml'
    const stableDmg = 'download/sherlock-mac-arm64.dmg'
    const feeds = [mac, 'notarized/latest/latest-mac.yml', 'latest/latest.yml', 'latest/latest-linux.yml']
    let active: { json(): Promise<unknown> } | null = null
    const bodyByKey = new Map([
      [mac, 'version: 1.8.4\n'],
      [stableDmg, 'old dmg'],
      ['releases/v1.8.5/sherlock-mac-arm64.dmg', 'new dmg']
    ])
    const bucket = {
      async head(key: string) {
        const body = bodyByKey.get(key)
        return body && { size: body.length, httpEtag: '"example"', uploaded: new Date(), writeHttpMetadata() {} }
      },
      async get(key: string) {
        if (key === 'channels/desktop-stable.json') return active
        return bodyByKey.has(key) ? { body: bodyByKey.get(key) } : null
      }
    }
    const get = (key: string) => worker.fetch(new Request('https://updates.evanarts.com/' + key), { SHERLOCK_RELEASES: bucket })
    await expect((await get(mac)).text()).resolves.toBe('version: 1.8.4\n')
    expect((await get('latest/latest.yml')).status).toBe(404)
    expect((await get('latest/latest-linux.yml')).status).toBe(404)
    await expect((await get(stableDmg)).text()).resolves.toBe('old dmg')
    active = { json: async () => ({
      schemaVersion: 1, version: '1.8.5', feeds: Object.fromEntries(feeds.map(key => [key, 'version: 1.8.5\n']))
    }) }
    for (const key of feeds) {
      const response = await get(key)
      expect(response.headers.get('x-sherlock-desktop-version')).toBe('1.8.5')
      expect(response.headers.get('cache-control')).toContain('no-store')
      await expect(response.text()).resolves.toBe('version: 1.8.5\n')
    }
    await expect((await get(stableDmg)).text()).resolves.toBe('new dmg')
    await expect((await get(mac + '?noCache=abc123')).text()).resolves.toBe('version: 1.8.5\n')
    await expect((await get(stableDmg + '?noCache=abc123')).text()).resolves.toBe('new dmg')
    expect((await get(mac + '.bak?noCache=abc123')).status).toBe(404)
    active = null
    await expect((await get(mac)).text()).resolves.toBe('version: 1.8.4\n')
    expect((await get('latest/latest.yml')).status).toBe(404)
  })
})
