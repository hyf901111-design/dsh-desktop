import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { DESKTOP_UPDATE_FEEDS, WINDOWS_STABLE_FEED } from '../scripts/desktop-release-channels.mjs'
import { preflightProductionPublication, verifyDesktopActivation } from '../scripts/publish-cloudflare-release.mjs'

const version = '1.8.5'
const previous = 'version: 1.8.4\n'
const current = 'version: 1.8.5\nreleaseNotes: 新版\n'
const mac = DESKTOP_UPDATE_FEEDS['latest-mac-notarized.yml']
const arm = DESKTOP_UPDATE_FEEDS['latest-linux-arm64.yml']
const active = [mac, DESKTOP_UPDATE_FEEDS['latest-mac.yml'], DESKTOP_UPDATE_FEEDS['latest-linux.yml']]
const inactive = [WINDOWS_STABLE_FEED, arm]
let root, activation

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'ework-publisher-client-feed-'))
  activation = { phase: 'activation', source: path.join(root, 'activation.json') }
  await writeFile(activation.source, JSON.stringify({
    version, feeds: Object.fromEntries(active.map(key => [key, current])), windowsPreview: 'sherlock-dev-windows-x64-setup.exe'
  }))
})
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

function publicEndpoints({ activated, alterClient = () => {}, activeBody = activated ? current : previous }) {
  const requests = []
  async function fetchPublic(url, options) {
    const key = url.pathname.slice(1)
    const client = url.searchParams.has('noCache')
    requests.push({ key, client, query: url.search, options })
    const response = active.includes(key)
      ? { body: activeBody, status: 200 }
      : { body: null, status: 404 }
    response.headers = {
      'cache-control': 'no-store',
      'x-sherlock-release-route': 'r2',
      'x-sherlock-desktop-version': activated ? version : '1.8.4'
    }
    if (client) alterClient(key, response)
    return new Response(response.body, response)
  }
  return { fetchPublic, requests }
}

it.each([false, true])('checks each canonical and electron-updater request (activated %s)', async activated => {
  const { fetchPublic, requests } = publicEndpoints({ activated })
  if (activated) await verifyDesktopActivation(activation, fetchPublic)
  else await preflightProductionPublication([activation], { version }, fetchPublic)
  for (const key of [...active, ...inactive]) {
    expect(requests.filter(request => request.key === key).map(request => request.client).sort()).toEqual([false, true])
  }
  for (const request of requests.filter(request => request.client)) {
    expect(request.query).toMatch(/^\?noCache=[0-9a-v]+$/)
    const headers = new Headers(request.options.headers)
    expect(headers.get('user-agent')).toBe('electron-builder')
    expect(headers.get('cache-control')).toBe('no-cache')
  }
})

it('rejects mismatched raw feed bytes before writing any release even when both versions compare older', async () => {
  const { fetchPublic } = publicEndpoints({ activated: false, alterClient(key, response) {
    if (key === mac) response.body = previous + 'path: stale.zip\n'
  } })
  await expect(preflightProductionPublication([activation], { version }, fetchPublic)).rejects.toThrow(/noCache/)
})

it('rejects the old origin serving a previous release after canonical activation', async () => {
  const { fetchPublic } = publicEndpoints({ activated: true, alterClient(key, response) {
    if (key === mac) {
      response.body = previous
      delete response.headers['x-sherlock-release-route']
    }
  } })
  await expect(verifyDesktopActivation(activation, fetchPublic)).rejects.toThrow(/noCache/)
})

it.each(inactive)('requires the intended Worker on disabled feed %s before and after activation', async target => {
  for (const activated of [false, true]) {
    const { fetchPublic } = publicEndpoints({ activated, alterClient(key, response) {
      if (key === target) delete response.headers['x-sherlock-release-route']
    } })
    const check = activated
      ? verifyDesktopActivation(activation, fetchPublic)
      : preflightProductionPublication([activation], { version }, fetchPublic)
    await expect(check).rejects.toThrow(/noCache/)
  }
})

it.each(inactive)('rejects a disabled feed %s that leaks an update only with the client query', async target => {
  const { fetchPublic } = publicEndpoints({ activated: true, alterClient(key, response) {
    if (key === target) { response.status = 200; response.body = current }
  } })
  await expect(verifyDesktopActivation(activation, fetchPublic)).rejects.toThrow(/noCache/)
})

it('compares the exact active response bytes with the prepared activation YAML', async () => {
  const { fetchPublic } = publicEndpoints({ activated: true, activeBody: current.replaceAll('\n', '\r\n') })
  await expect(verifyDesktopActivation(activation, fetchPublic)).rejects.toThrow(/does not match/)
})

it('checks activation and cache headers even when both response bodies match', async () => {
  const { fetchPublic } = publicEndpoints({ activated: true, alterClient(key, response) {
    if (key === mac) response.headers['cache-control'] = 'public'
  } })
  await expect(verifyDesktopActivation(activation, fetchPublic)).rejects.toThrow(/noCache/)
})
