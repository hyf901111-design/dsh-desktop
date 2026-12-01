import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { expect, it } from 'vitest'

it('edits the layers of the visible gallery template from an ordinary untagged chat turn', async () => {
  const cache = await mkdtemp(resolve(tmpdir(), 'image-template-native-'))
  const server = await createServer({
    configFile: false, root: process.cwd(), cacheDir: cache, logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, hmr: false }, esbuild: { jsx: 'automatic' },
    optimizeDeps: { entries: ['test/fixtures/image-template-chat.js'] },
  })
  const playwright = process.env.PLAYWRIGHT_MODULE_PATH
    ? await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href) : await import('playwright')
  let browser
  try {
    await server.listen()
    browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const url = new URL('fixture', server.resolvedUrls.local[0]).href
    await page.route(url, route => route.fulfill({ contentType: 'text/html;charset=utf-8', body: `
      <style>body{margin:0}form{position:fixed;right:0;bottom:0;z-index:2147483647}</style>
      <form><textarea name="prompt" aria-label="右侧对话"></textarea><button>发送修改请求</button></form>
      <script type="module" src="/test/fixtures/image-template-chat.js"></script>` }))
    await page.route('**/fonts/image-factory/*', route => route.fulfill({
      path: resolve('build/fonts/image-factory', basename(new URL(route.request().url()).pathname)),
    }))
    await page.route('**/sherlock/image-factory/**', route => route.fulfill({ json: { syncTitle: true } }))
    await page.goto(url)
    await page.waitForFunction(() => Boolean(window.testImage), undefined, { timeout: 15000 }).catch(error => {
      throw Error([error.message, ...errors].join('\n'))
    })
    // Keyboard activation is independent of the gallery's animated duplicate rows.
    await page.locator('[data-repeat="false"] [data-gallery-template="efund-active-prism"] .if-gallery-art').first().press('Enter')
    const stored = () => page.evaluate(() => window.testImage.stored())
    await expect.poll(async () => (await stored())?.length ?? 0, { timeout: 12000 }).toBeGreaterThan(5)
    const initial = await stored()
    const prompt = '换成金科黑客松大赛的主题'
    await page.getByRole('textbox', { name: '右侧对话' }).fill(prompt)
    await page.getByRole('button', { name: '发送修改请求' }).click()
    await expect.poll(() => page.evaluate(() => window.testImage.submissionError || !!window.testImage.submitted()?.context), {
      timeout: 18000,
    }).toBe(true)
    const { context, imageCount } = await page.evaluate(() => window.testImage.submitted())
    expect(context).toMatchObject({ text: prompt, operation: 'layer', wholeCanvas: true, canvasPreview: true, internalReference: true })
    expect(imageCount).toBe(2)
    expect(context.targetLayers.map(layer => layer.kind)).toEqual(initial.map(layer => layer.kind))
    expect(context.targetLayers.some(layer => layer.description.includes('主动有章法'))).toBe(true)

    await page.evaluate(() => window.testImage.complete())
    await expect.poll(async () => (await stored()).filter(layer => layer.kind === 'text')
      .every(layer => layer.text.startsWith('黑客松主题 ')), { timeout: 10000 }).toBe(true)
    const edited = await stored()
    expect(edited.map(layer => layer.id)).toEqual(initial.map(layer => layer.id))
    expect(new Set(edited.map(layer => layer.kind))).toEqual(new Set(['image', 'text', 'shape', 'brand']))
    expect(edited.filter(layer => layer.kind === 'shape').every(layer => layer.color === '#116650')).toBe(true)
    expect(edited.filter(layer => layer.kind === 'brand').every(layer => layer.asset === 'logo-blue')).toBe(true)
    expect(edited.find(layer => layer.kind === 'image').assetId).toBe(context.id)
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
    await server.close()
    await rm(cache, { recursive: true, force: true })
  }
}, 60000)
