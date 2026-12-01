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
      mountPostUpdateIntro(document, () => Promise.resolve(++window.claimCount === 1))
    ` },
    bundle: true,
    write: false,
    loader: { '.css': 'text', '.svg': 'dataurl', '.webp': 'dataurl' }
  })
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ viewport: { width: 1380, height: 900 } })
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
    await page.waitForFunction(() => (document.querySelector('.ework-post-update-intro img') as HTMLImageElement)?.naturalWidth === 584)
    const startingImage = await intro.locator('picture img').evaluate((node: HTMLImageElement) => node.currentSrc)
    expect(startingImage).toMatch(/^data:image\/webp/)
    expect((await intro.boundingBox())?.width).toBe(608)
    const button = intro.getByRole('button', { name: '开始使用' })
    expect((await button.boundingBox())?.width).toBe(560)
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if (evidence) {
      await mkdir(evidence, { recursive: true })
      await page.screenshot({ path: join(evidence, 'update-intro-light.png') })
    }
    await page.evaluate(() => document.body.setAttribute('data-ds-dark-theme', ''))
    await page.waitForFunction((previous: string) => (document.querySelector('.ework-post-update-intro img') as HTMLImageElement).currentSrc !== previous, startingImage)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expect.poll(async () => (await intro.locator('picture img').evaluate((node: HTMLImageElement) => node.currentSrc)).length).toBeLessThan(160_000)
    if (evidence) await page.screenshot({ path: join(evidence, 'update-intro-dark.png') })
    await button.click()
    await intro.waitFor({ state: 'detached' })
    await page.evaluate(() => document.body.append(document.createElement('div')))
    expect(await page.evaluate(() => (window as unknown as { claimCount: number }).claimCount)).toBe(1)
  } finally {
    await browser.close()
  }
}, 20_000)
