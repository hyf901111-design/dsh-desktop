import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, it } from 'vitest'
import worker from '../scripts/sherlock-stable-download-worker.mjs'

const origin = 'https://updates.evanarts.com'
const page = '/download/ework-odyssey'
const mac = '/download/EWork-Odyssey-mac-arm64.dmg'
const windows = page + '-windows-x64-setup.exe'
const linux = page + '-linux-x64.AppImage'
const debian = page + '-linux-x64.deb'
const linuxArm = page + '-linux-arm64.AppImage'
const debianArm = page + '-linux-arm64.deb'
const previewKey = version => 'preview/windows/releases/v' + version + '/sherlock-dev-windows-x64-setup.exe'
const sha = content => createHash('sha512').update(content).digest('base64')

function fixture() {
  const state = { desktop: '1.9.1', preview: '1.9.1', stableWindows: false, arm64: false, previewError: false }
  const data = new Map()
  function addDesktop(version) {
    for (const [filename, label] of [
      ['sherlock-mac-arm64.dmg', 'mac'],
      ['sherlock-linux-x64.AppImage', 'linux'],
      ['sherlock-linux-x64.deb', 'debian'],
      ['sherlock-linux-arm64.AppImage', 'arm image'],
      ['sherlock-linux-arm64.deb', 'arm debian'],
      ['sherlock-windows-x64-setup.exe', 'windows stable']
    ]) data.set('releases/v' + version + '/' + filename, label + ' ' + version)
    data.set(previewKey(version), 'windows preview ' + version)
  }
  for (const version of ['1.9.1', '1.9.2', '1.9.3']) addDesktop(version)
  const bucket = {
    async head(key) {
      const body = data.get(key)
      if (!body) return null
      return { size: body.length, etag: sha(body), httpEtag: '"' + sha(body) + '"',
        customMetadata: { sha512: sha(body) }, uploaded: new Date(),
        writeHttpMetadata(headers) { headers.set('content-disposition', 'attachment; filename="old"') } }
    },
    async get(key, options) {
      if (key === 'channels/desktop-stable.json') {
        const feeds = ['latest/latest-linux.yml', 'latest/latest-mac.yml', 'notarized/latest/latest-mac.yml']
        if (state.arm64) feeds.push('latest/latest-linux-arm64.yml')
        if (state.stableWindows) feeds.push('latest/latest.yml')
        return { json: async () => ({ schemaVersion: 1, version: state.desktop, dmgVersion: state.dmgVersion,
          dmgSha512: state.dmgSha512 ?? sha('mac 1.9.1'), dmgSize: 9,
          ...(state.stableWindows ? {} : { windowsPreview: 'sherlock-dev-windows-x64-setup.exe' }),
          feeds: Object.fromEntries(feeds.map(feed => [feed, 'version: ' + state.desktop])) }) }
      }
      if (key === 'preview/windows/manifest.json') {
        const body = data.get(previewKey(state.preview))
        const input = { channel: 'windows-x64-preview', version: state.preview, size: body.length,
          sha512: state.previewError ? sha('different') : sha(body) }
        const payload = Buffer.from(JSON.stringify(input)).toString('base64')
        return { size: 400, json: async () => ({ payload, signature: Buffer.alloc(64).toString('base64') }) }
      }
      const body = data.get(key)
      if (!body) return null
      const slice = options?.range
      return { body: slice ? body.slice(slice.offset, slice.offset + slice.length) : body }
    }
  }
  return { state, get: (url, init) => worker.fetch(new Request(origin + url, init), { SHERLOCK_RELEASES: bucket }) }
}

it('serves one shared download page with fixed EWork-branded links', async () => {
  const { get } = fixture()
  for (const url of [page, page + '/?from=readme']) {
    const response = await get(url)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('text/html; charset=utf-8')
    const html = await response.text()
    for (const path of [mac, windows, linux]) expect(html).toContain('href="' + path + '"')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'none'; img-src 'self'")
    expect(html).toContain('Apple Silicon')
    expect(html).toContain('开发预览版')
    expect(html).not.toContain('<script')
    expect(html).not.toMatch(/1\.9\.1|\/releases\/v|sherlock-/)
  }
  expect((await get(page, { method: 'HEAD' })).body).toBeNull()
  expect((await get(windows, { method: 'POST' })).status).toBe(405)
  expect((await get(page + '-other.exe')).status).toBe(404)
  const config = await readFile('config/sherlock-stable-download-worker.toml', 'utf8')
  expect(config).toContain('pattern = "updates.evanarts.com/download/ework-odyssey*"')
})

it('tracks package availability and Windows channel in both languages', async () => {
  const { get, state } = fixture()
  state.arm64 = true
  const html = await (await get(page + '/?lang=en&from=readme')).text()
  expect(html).toContain('<html lang="en">')
  expect(html).toContain('Dev preview')
  expect(html).toContain('x64 / ARM64')
  expect(html).toContain('?lang=en&amp;guide=1')
  for (const path of [mac, windows, linux, linuxArm]) {
    expect(html).toContain('href="' + path + '" download')
  }
  expect(html).not.toContain('.deb')
  const guide = await (await get(page + '?lang=en&guide=1')).text()
  expect(guide).toContain('open the AppImage manually')
  expect(guide).not.toContain('.deb')
  expect(guide).toContain('uname -m')
  expect(guide).toContain('aarch64')
  expect(guide).toContain('href="' + page + '?lang=en"')
  expect(guide).toContain('href="' + page + '?guide=1"')
  state.stableWindows = true
  state.arm64 = false
  for (const query of ['', '?guide=1', '?lang=en', '?lang=en&guide=1']) {
    expect(await (await get(page + query)).text()).not.toMatch(/开发预览版|Dev preview|ARM64|aarch64/)
  }
})

it('highlights the desktop OS without replacing the other choices', async () => {
  const { get } = fixture()
  for (const [ua, expected] of [
    ['Macintosh', 'href="' + mac + '"'], ['Windows NT 10.0', 'href="' + windows + '"'],
    ['X11; Linux x86_64', '<summary'], ['Linux; Android 16', 'href="' + mac + '"']
  ]) {
    const html = await (await get(page, { headers: { 'User-Agent': ua } })).text()
    expect(html.match(/<[^>]+class="platform primary"[^>]*>/g)).toHaveLength(1)
    expect(html.match(/<[^>]+class="platform primary"[^>]*>/)[0]).toContain(expected)
    expect(html.match(/class="platform(?: primary)?"/g)).toHaveLength(3)
  }
})

it('serves existing 1.9.1 bytes with branded download names, then follows the activated versions', async () => {
  const { state, get } = fixture()
  for (const [url, archive, label] of [
    [mac, '/releases/v1.9.1/sherlock-mac-arm64.dmg', 'mac'],
    [windows, '/' + previewKey('1.9.1'), 'windows preview'],
    [linux, '/releases/v1.9.1/sherlock-linux-x64.AppImage', 'linux']
  ]) {
    const old = await get(archive, { method: 'HEAD' })
    const head = await get(url + '?from=copy', { method: 'HEAD' })
    expect(head.status).toBe(200)
    expect(head.headers.get('etag')).toBe(old.headers.get('etag'))
    expect(head.headers.get('content-disposition')).toBe('attachment; filename="' + url.split('/').pop() + '"')
    expect(head.headers.get('cache-control')).toContain('no-store')
    const range = await get(url, { headers: { Range: 'bytes=0-2' } })
    expect(range.status).toBe(206)
    expect(await range.text()).toBe(label.slice(0, 3))
  }
  state.desktop = '1.9.2'
  state.preview = '1.9.3'
  expect(await (await get(linux)).text()).toBe('linux 1.9.2')
  for (const retired of [debian, debianArm]) expect((await get(retired)).status).toBe(404)
  expect(await (await get('/releases/v1.9.1/sherlock-linux-x64.deb')).text()).toBe('debian 1.9.1')
  expect(await (await get(windows)).text()).toBe('windows preview 1.9.3')
  expect(await (await get('/' + previewKey('1.9.1'))).text()).toBe('windows preview 1.9.1')
  expect(await (await get('/releases/v1.9.1/sherlock-linux-x64.AppImage')).text()).toBe('linux 1.9.1')
  expect((await get('/latest/latest.yml')).status).toBe(404)
  state.previewError = true
  expect((await get(windows)).status).toBe(503)
  state.stableWindows = true
  expect(await (await get(windows)).text()).toBe('windows stable 1.9.2')
})

it('exposes ARM64 only when its update feed is active and keeps x64 independent', async () => {
  const { get, state } = fixture()
  for (const active of [false, true, false]) {
    state.arm64 = active
    const html = await (await get(page)).text()
    expect((await get(page, { method: 'HEAD' })).headers.get('content-length')).toBe(String(Buffer.byteLength(html)))
    expect(html.includes(linuxArm)).toBe(active)
    expect(html).not.toContain('.deb')
    const response = await get(linuxArm + '?source=test', { headers: { Range: 'bytes=0-2' } })
    expect(response.status).toBe(active ? 206 : 404)
    expect(response.headers.get('cache-control')).toContain('no-store')
    if (active) {
      expect(await response.text()).toBe('arm')
      expect(response.headers.get('content-disposition')).toContain(linuxArm.split('/').pop())
      expect(await (await get(linuxArm)).text()).toBe('arm image ' + state.desktop)
    }
    expect(await (await get(linux)).text()).toBe('linux ' + state.desktop)
  }
})

it('serves the previous DMG on both Mac aliases while clients and Linux downloads advance', async () => {
  const { state, get } = fixture()
  state.desktop = '1.9.2'
  state.dmgVersion = '1.9.1'
  for (const url of [mac, '/download/sherlock-mac-arm64.dmg']) {
    const result = await get(url)
    expect(result.headers.get('x-sherlock-dmg-version')).toBe('1.9.1')
    expect(result.headers.get('x-sherlock-desktop-version')).toBe('1.9.2')
    expect(result.headers.get('cache-control')).toContain('no-store')
    expect(await result.text()).toBe('mac 1.9.1')
  }
  expect(await (await get('/latest/latest-mac.yml')).text()).toBe('version: 1.9.2')
  expect(await (await get(linux)).text()).toBe('linux 1.9.2')
  expect((await get(mac, { headers: { range: 'bytes=0-2' } })).status).toBe(206)
  state.dmgSha512 = sha('corrupt')
  expect((await get(mac)).status).toBe(503)
  delete state.dmgSha512
  state.dmgVersion = '1.9.3'
  expect((await get(mac)).status).toBe(503)
  state.dmgVersion = '../1.9.1'
  expect((await get(mac)).status).toBe(503)
  delete state.dmgVersion
  expect(await (await get(mac)).text()).toBe('mac 1.9.2')
})
