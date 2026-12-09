import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { registerAppFactoryAssets } from '../src/main/app-factory-assets'

it('restores original file bytes after a main process restart and a different Harness port, scoped to the active owner', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const dir = await mkdtemp(join(tmpdir(), 'odyssey-factory-assets-'))
  const browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  const code = await build({ entryPoints: ['src/preload/app-factory/native-asset-storage.ts'], bundle: true, write: false, format: 'iife', globalName: 'nativeAssets' })
  const mainFrame = { processId: 20, routingId: 1 }
  const mainWindow = { webContents: { mainFrame }, isDestroyed: () => false }
  const event = { sender: mainWindow.webContents, senderFrame: mainFrame }
  const id = '712b57c1-613e-4ba3-9fb9-aa8dd2682a61'
  let owner = 'test-owner'
  function startMain() {
    const handlers = new Map<string, (...args: any[]) => unknown>()
    const ipc = { handle(channel: string, fn: (...args: any[]) => unknown) { handlers.set(channel, fn) } }
    registerAppFactoryAssets(ipc as any, () => mainWindow as any, dir, () => owner)
    return handlers
  }
  let handlers = startMain()
  async function client(port: number) {
    const page = await browser.newPage()
    await page.route('http://127.0.0.1:' + port + '/**', (route: any) => route.fulfill({ contentType: 'text/html', body: '<body></body>' }))
    await page.exposeFunction('bridge', async (channel: string, values: any[]) => {
      if (channel === 'app-factory:asset-write') values[3] = Uint8Array.from(values[3])
      const result = await handlers.get(channel)!(event, ...values) as { mime: string; bytes: Uint8Array } | undefined
      return result && { mime: result.mime, bytes: Array.from(result.bytes) }
    })
    await page.goto('http://127.0.0.1:' + port)
    await page.addScriptTag({ content: code.outputFiles[0]!.text })
    await page.evaluate((key: string) => {
      const scope = window as any
      scope.storage = scope.nativeAssets.createNativeFactoryAssetStorage({
        async invoke(channel: string, ...args: any[]) {
          if (args[3] instanceof Uint8Array) args[3] = Array.from(args[3])
          const result = await scope.bridge(channel, args)
          return result && { mime: result.mime, bytes: Uint8Array.from(result.bytes) }
        }
      }, () => key)
    }, owner)
    return page
  }
  try {
    const first = await client(11181)
    await first.evaluate(async (id: string) => (window as any).storage.write(id, new Blob([new Uint8Array([0, 20, 255, 90])], { type: 'application/octet-stream' })), id)
    await first.close()
    handlers = startMain()
    const second = await client(11182)
    const file = await second.evaluate(async (id: string) => {
      const blob = await (window as any).storage.read(id)
      return { mime: blob.type, bytes: Array.from(new Uint8Array(await blob.arrayBuffer())) }
    }, id)
    expect(file).toEqual({ mime: 'application/octet-stream', bytes: [0, 20, 255, 90] })
    owner = 'other-owner'
    await expect(second.evaluate((id: string) => (window as any).storage.read(id), id)).rejects.toThrow('账户已变化')
    const third = await client(11183)
    expect(await third.evaluate((id: string) => (window as any).storage.read(id), id)).toBeUndefined()
    await expect(handlers.get('app-factory:asset-read')!(event, owner, '../outside')).rejects.toThrow('标识无效')
    expect(() => handlers.get('app-factory:asset-read')!({ ...event, senderFrame: { ...mainFrame, routingId: 2 } }, owner, id)).toThrow('main')
  } finally {
    await browser.close()
    await rm(dir, { recursive: true, force: true })
  }
})
