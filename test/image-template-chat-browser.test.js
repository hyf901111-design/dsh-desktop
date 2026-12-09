import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { expect, it } from 'vitest'

it('updates editable layers on the visible template as tool results arrive while the chat turn is still running', async () => {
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
    browser = await playwright.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    const page = await browser.newPage({ viewport: { width: 1450, height: 950 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const url = new URL('fixture', server.resolvedUrls.local[0]).href
    await page.route(url, route => route.fulfill({ contentType: 'text/html;charset=utf-8', body: `
      <link rel="stylesheet" href="/src/preload/workspace-agent-activity.css">
      <style>body{margin:0}.pI_x6G_centerCol{width:calc(100vw - 300px);height:100vh}form{position:fixed;right:0;bottom:0;z-index:2147483647}</style>
      <div class="pI_x6G_centerCol"><div style="display:contents"><div class="wSkVaW_root"></div></div></div>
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

    const titleIndex = initial.findIndex(layer => layer.kind === 'text' && layer.text === '主动有章法')
    expect(titleIndex).toBeGreaterThan(-1)
    const titleId = initial[titleIndex].id
    const title = page.locator(`[data-canvas-text-id="${titleId}"]`)
    const before = await title.elementHandle()
    await page.evaluate(() => {
      window.liveFlashes = []
      document.querySelector('.if-raster-artwork').addEventListener('animationstart', event => {
        const node = event.target.closest('[data-live-layer-highlight]')
        if (node) window.liveFlashes.push(node.dataset.liveLayerHighlight)
      })
    })
    const flashes = () => page.evaluate(() => window.liveFlashes)
    const surface = page.locator('body > [data-workspace-surface=image-factory]:not([hidden])')
    const wave = surface.locator(':scope > [data-workspace-wave-layer] > canvas[data-dw-skip]')
    expect(await wave.count()).toBe(0)
    await page.evaluate(key => {
      window.testImage.beginTurn()
      const resident = document.querySelector('.wSkVaW_root')
      resident.dataset.eworkWorkspaceAgent = 'image-factory'
      resident.dataset.eworkWorkspaceAgentPhase = 'active'
      window.testImage.applyLayers([{ key, patch: { text: '黑客松主题 初稿' } }])
    }, titleIndex + 1)
    await expect.poll(() => title.textContent(), { timeout: 4500 }).toBe('黑客松主题 初稿')
    await wave.waitFor({ state: 'visible', timeout: 5000 })
    expect(await wave.evaluate(canvas => ({
      webgl: Boolean(canvas.getContext('webgl2')), hitTest: getComputedStyle(canvas).pointerEvents,
    }))).toEqual({ webgl: true, hitTest: 'none' })
    await expect.poll(async () => (await stored())[titleIndex].text).toBe('黑客松主题 初稿')
    await expect.poll(flashes).toContain(titleId)
    expect(new Set(await flashes())).toEqual(new Set([titleId]))
    expect((await stored()).filter(layer => layer.kind !== 'text')).toEqual(initial.filter(layer => layer.kind !== 'text'))

    await page.evaluate(() => window.testImage.generateBackground())
    await expect.poll(() => page.evaluate(() => window.testImage.status().attachmentReads)).toBe(1)
    const sustained = await wave.evaluate(canvas => new Promise(resolve => {
      const gl = canvas.getContext('webgl2')
      const pixel = new Uint8Array(4)
      const colors = new Set()
      const midX = Math.floor(canvas.width / 2)
      const midY = Math.floor(canvas.height / 2)
      const sides = [[midX, canvas.height - 2], [canvas.width - 2, midY], [midX, 1], [1, midY]]
      const start = performance.now()
      let interrupted = false
      let blueOnly = true
      let peakOpacity = 0
      let nextSample = start + 4500
      const observe = now => {
        if (!canvas.isConnected || getComputedStyle(canvas).display === 'none') interrupted = true
        if (now >= nextSample) {
          sides.forEach(([x, y], index) => {
            gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
            if (pixel[3] <= 12) return
            if (index === 0) colors.add(pixel.slice(0, 3).join(','))
            blueOnly &&= pixel[2] > pixel[1] && pixel[1] >= pixel[0]
            peakOpacity = Math.max(peakOpacity, pixel[3] / 255)
          })
          nextSample = now + 100
        }
        if (now - start >= 5300) resolve({ interrupted, flowing: colors.size > 1, blueOnly, peakOpacity })
        else requestAnimationFrame(observe)
      }
      requestAnimationFrame(observe)
    }))
    expect(sustained).toMatchObject({ interrupted: false, flowing: true, blueOnly: true })
    expect(sustained.peakOpacity).toBeLessThan(.52)
    await page.evaluate(() => {
      const layers = window.testImage.submitted().context.targetLayers
      window.testImage.applyLayers(layers.filter(layer => layer.kind !== 'image').map(({ kind, key }) => ({
        key, patch: kind === 'text' ? { text: '黑客松主题 ' + key } : kind === 'shape' ? { color: '#116650' } : { asset: 'logo-blue' },
      })))
    })
    await expect.poll(async () => (await stored()).filter(layer => layer.kind === 'text')
      .every(layer => layer.text.startsWith('黑客松主题 ')), { timeout: 10000 }).toBe(true)
    expect((await stored()).find(layer => layer.kind === 'image')).toEqual(initial.find(layer => layer.kind === 'image'))
    await page.evaluate(() => window.testImage.releaseImage())
    await expect.poll(async () => (await stored()).find(layer => layer.kind === 'image').assetId, { timeout: 6000 }).toBe(context.id)
    expect(await page.evaluate(() => window.testImage.status().running)).toBe(true)
    const edited = await stored()
    expect(edited.map(layer => layer.id)).toEqual(initial.map(layer => layer.id))
    expect(new Set(edited.map(layer => layer.kind))).toEqual(new Set(['image', 'text', 'shape', 'brand']))
    expect(edited.filter(layer => layer.kind === 'shape').every(layer => layer.color === '#116650')).toBe(true)
    expect(edited.filter(layer => layer.kind === 'brand').every(layer => layer.asset === 'logo-blue')).toBe(true)
    expect(edited.find(layer => layer.kind === 'image').assetId).toBe(context.id)
    const pixel = await page.locator('.if-image-layer').evaluate(async img => {
      await img.decode()
      const sample = document.createElement('canvas').getContext('2d')
      sample.drawImage(img, 0, 0, 1, 1)
      return [...sample.getImageData(0, 0, 1, 1).data]
    })
    expect(pixel).toEqual([17, 119, 85, 255])
    await expect.poll(async () => (await flashes()).filter(id => id === titleId).length).toBeGreaterThanOrEqual(2)
    for (const kind of ['shape', 'brand', 'image']) {
      const ids = new Set(initial.filter(layer => layer.kind === kind).map(layer => layer.id))
      await expect.poll(async () => (await flashes()).some(id => ids.has(id))).toBe(true)
    }
    const writesBeforeFinish = await page.evaluate(() => window.testImage.status().writes)
    await page.evaluate(() => {
      document.addEventListener('sherlock:image-factory-settled', () => { window.imageJobSettled = true }, { once: true })
      window.testImage.finishTurn()
      document.querySelector('.wSkVaW_root').dataset.eworkWorkspaceAgentPhase = 'settling'
    })
    await expect.poll(() => surface.getAttribute('data-workspace-distortion-wave')).toBe('leaving')
    await expect.poll(() => page.evaluate(() => window.imageJobSettled), { timeout: 5000 }).toBe(true)
    await wave.waitFor({ state: 'detached', timeout: 6500 })
    await page.evaluate(() => {
      const resident = document.querySelector('.wSkVaW_root')
      delete resident.dataset.eworkWorkspaceAgent
      delete resident.dataset.eworkWorkspaceAgentPhase
    })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await surface.evaluate(element => { element.dataset.eworkDemoAgent = 'active' })
    await expect.poll(() => surface.getAttribute('data-workspace-distortion-wave')).toBe('static')
    expect(await wave.count()).toBe(0)
    await surface.evaluate(element => { element.dataset.eworkDemoAgent = 'settling' })
    await expect.poll(() => surface.getAttribute('data-workspace-distortion-wave')).toBeNull()
    await surface.evaluate(element => { delete element.dataset.eworkDemoAgent })
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    expect(await stored()).toEqual(edited)
    expect(await page.evaluate(() => window.testImage.status())).toEqual({ running: false, writes: writesBeforeFinish, attachmentReads: 1 })
    expect(await title.evaluate((node, original) => node === original, before)).toBe(true)
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Meta+z')
    await expect.poll(stored).toEqual(initial)
    await page.keyboard.press('Meta+Shift+z')
    await expect.poll(stored).toEqual(edited)
    expect(errors).toEqual([])
  } finally {
    await browser?.close()
    await server.close()
    await rm(cache, { recursive: true, force: true })
  }
}, 60000)
