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
      mountPostUpdateIntro(document, () => Promise.resolve(++window.claimCount === 1 ? 'app-factory' : false), point => {
        window.watchOrigins.push(point)
      }, () => { window.played = true })
    ` },
    bundle: true,
    write: false,
    loader: { '.css': 'text', '.svg': 'dataurl', '.webp': 'dataurl', '.png': 'dataurl' }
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
    await page.evaluate(() => {
      document.documentElement.dataset.odysseyLocale = 'en'
      document.dispatchEvent(new CustomEvent('sherlock:replay-post-update-intro', { detail: 'cyclops' }))
    })
    const replay = page.getByRole('dialog', { name: 'Cave of the Cyclops' })
    await replay.getByRole('button', { name: 'Play now' }).click()
    await replay.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'played'))).toBe(true)
  } finally {
    await browser.close()
  }
}, 20_000)

it('plays a silent game preview only after startup and launches the game only on request', async () => {
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import { mountPostUpdateIntro } from './src/preload/post-update-intro'
      window.actions = []
      mountPostUpdateIntro(document, async () => 'cyclops',
        () => window.actions.push('factory'), () => window.actions.push('game'))
    ` },
    bundle: true,
    write: false,
    loader: { '.css': 'text', '.svg': 'dataurl', '.webp': 'dataurl', '.png': 'dataurl' }
  })
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 720 } })
    page.setDefaultTimeout(4000)
    const errors: string[] = []
    page.on('pageerror', (error: Error) => errors.push(error.message))
    await page.setContent('<aside data-dsh-sidebar-root></aside><dialog id="startup" open>启动中</dialog>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const dialog = page.getByRole('dialog', { name: '独眼巨人之窟' })
    expect(await dialog.count()).toBe(0)
    await page.locator('#startup').evaluate((node: HTMLDialogElement) => node.close())
    await dialog.waitFor()
    expect((await dialog.boundingBox())?.width).toBe(608)
    expect(await dialog.innerText()).toContain('每 5 小时限开一次')
    const preview = dialog.locator('canvas')
    const sample = () => preview.evaluate((node: HTMLCanvasElement) => {
      const { data } = node.getContext('2d')!.getImageData(0, 0, node.width, node.height)
      let total = 0
      for (let i = 0; i < data.length; i += 32) total += data[i]!
      return total / (255 * data.length / 32)
    })
    await expect.poll(sample).toBeGreaterThan(0.5)
    const first = await sample()
    await expect.poll(sample).not.toBe(first)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect.poll(sample).toBeGreaterThan(0.5)
    const still = await sample()
    await page.waitForTimeout(120)
    expect(await sample()).toBe(still)
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await expect.poll(sample).toBeCloseTo(1 - still)
    expect(await page.evaluate(() => Reflect.get(window, 'actions'))).toEqual([])
    await dialog.getByRole('button', { name: '我知道了' }).click()
    await dialog.waitFor({ state: 'detached' })
    await page.evaluate(() => document.body.append(document.createElement('aside')))
    await page.waitForTimeout(80)
    expect(await dialog.count()).toBe(0)
    expect(await page.evaluate(() => Reflect.get(window, 'actions'))).toEqual([])
    await page.evaluate(() => document.dispatchEvent(new CustomEvent('sherlock:replay-post-update-intro', { detail: 'cyclops' })))
    await dialog.getByRole('button', { name: '立即试玩' }).click()
    await dialog.waitFor({ state: 'detached' })
    expect(await page.evaluate(() => Reflect.get(window, 'actions'))).toEqual(['game'])
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 15_000)
