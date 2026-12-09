import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

it('waits for the client shell and active startup dialog, then shows the update intro once', async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountPostUpdateIntro } from './src/preload/post-update-intro'
      window.claimCount = 0
      window.watchOrigins = []
      mountPostUpdateIntro(document, () => Promise.resolve(++window.claimCount === 1), point => {
        window.watchOrigins.push(point)
      })
    ` },
    bundle: true,
    write: false,
    loader: { '.css': 'text', '.svg': 'dataurl', '.webp': 'dataurl' }
  })
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1380, height: 900 }, deviceScaleFactor: 2 })
    await page.setContent('<html lang="zh-CN"><body><dialog id="waiting" open>等待</dialog></body></html>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    await page.evaluate(() => {
      const shell = document.createElement('aside')
      shell.dataset.dshSidebarRoot = ''
      document.body.append(shell)
    })
    const intro = page.getByRole('dialog', { name: '打造专属应用' })
    expect(await intro.count()).toBe(0)
    await page.locator('#waiting').evaluate((dialog: HTMLDialogElement) => dialog.close())
    await intro.waitFor()
    expect(await intro.getByText('新功能上线').isVisible()).toBe(true)
    const scene = intro.locator('.ework-post-update-intro__scene')
    const cue = intro.locator('.ework-post-update-intro__tooltip')
    await expect.poll(() => scene.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(2760)
    const startingImage = await scene.evaluate((node: HTMLImageElement) => node.currentSrc)
    expect(startingImage).toMatch(/^data:image\/webp/)
    expect((await intro.boundingBox())?.width).toBe(608)
    const acknowledge = intro.getByRole('button', { name: '我知道了' })
    const watch = intro.getByRole('button', { name: '观看演示' })
    const left = (await acknowledge.boundingBox())!
    const right = (await watch.boundingBox())!
    expect(left.y).toBe(right.y)
    expect(left.width).toBe(right.width)
    expect(left.height).toBe(right.height)
    expect(right.x).toBeGreaterThan(left.x + left.width)
    const seek = (milliseconds: number) => intro.evaluate((dialog: HTMLDialogElement, time: number) => {
      for (const animation of dialog.getAnimations({ subtree: true })) {
        animation.pause()
        animation.currentTime = time
      }
    }, milliseconds)
    const cueOpacity = () => cue.evaluate((node: HTMLElement) => getComputedStyle(node).opacity)
    const cameraPosition = () => scene.evaluate((node: HTMLImageElement) => getComputedStyle(node).transform)
    await seek(0)
    expect(await cueOpacity()).toBe('0')
    const cameraStart = await cameraPosition()
    await seek(3900)
    expect(await cameraPosition()).not.toBe(cameraStart)
    expect(await cueOpacity()).toBe('1')
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: join(evidence, 'update-intro-light.png') })
    }
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await expect.poll(() => scene.evaluate(async (node: HTMLImageElement, previous: string) => {
      await node.decode()
      return { dark: node.currentSrc !== previous, width: node.naturalWidth }
    }, startingImage)).toEqual({ dark: true, width: 2760 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await intro.evaluate((node: HTMLDialogElement) => node.getAnimations({ subtree: true }).length)).toBe(0)
    expect(await cueOpacity()).toBe('1')
    if (evidence) await page.screenshot({ path: join(evidence, 'update-intro-dark.png') })
    await acknowledge.click()
    await intro.waitFor({ state: 'detached' })
    await page.evaluate(() => document.body.append(document.createElement('div')))
    await page.evaluate(() => {
      const settings = document.createElement('section')
      settings.id = 'settings'
      const replay = document.createElement('button')
      replay.textContent = '重看介绍'
      settings.append(replay)
      document.body.append(settings)
      // The native Settings panel dismisses itself on a bubbling document Escape.
      document.addEventListener('keydown', function closeSettings(event) {
        if (event.key !== 'Escape') return
        settings.remove()
        document.removeEventListener('keydown', closeSettings)
      })
      replay.focus()
      for (let i = 0; i < 2; i++) document.dispatchEvent(new Event('sherlock:replay-post-update-intro'))
    })
    await intro.waitFor()
    expect(await intro.count()).toBe(1)
    await page.keyboard.press('Escape')
    await intro.waitFor({state:'detached'})
    expect(await page.locator('#settings').count()).toBe(1)
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('重看介绍')
    await page.keyboard.press('Escape')
    expect(await page.locator('#settings').count()).toBe(0)
    expect(await page.evaluate(() => Reflect.get(window, 'watchOrigins'))).toEqual([])
    await page.evaluate(() => document.dispatchEvent(new Event('sherlock:replay-post-update-intro')))
    await watch.waitFor()
    const bounds = (await watch.boundingBox())!
    await watch.click()
    await intro.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'watchOrigins'))).toEqual([
      { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
    ])
    expect(await page.evaluate(() => (window as unknown as { claimCount: number }).claimCount)).toBe(1)
  } finally {
    await browser.close()
  }
}, 20_000)
