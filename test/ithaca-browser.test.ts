import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('keeps the game inside the panel, follows the client, and isolates deck and chest changes', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const bundle = await build({
    bundle: true,
    write: false,
    minify: true,
    loader: { '.webp': 'dataurl', '.woff2': 'dataurl', '.css': 'text' },
    stdin: {
      resolveDir: process.cwd(),
      contents: `
      import {mountIthacaTabs} from './src/preload/ithaca/index'
      const profiles = new Map()
      profiles.set('b',JSON.stringify({progress:{xp:110,earned:[]},victories:[1,0,0]}))
      window.stopGame = mountIthacaTabs(document, update => {
        const profile = document.body.dataset.account
        if(update){
          if(profile !== update.profile || update.data !== (profiles.get(profile)??null))throw Error('stale save')
          profiles.set(profile, update.next)
        }
        return { profile, data: profiles.get(profile)??null }
      })
    `,
    },
  })
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 340, height: 790 }, reducedMotion: 'reduce' })
    const errors: string[] = []
    page.on('pageerror', (e: Error) => errors.push(e.message))
    page.on('console', (m: { type(): string; text(): string }) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    page.setDefaultTimeout(4500)
    await page.route('**/*', (route: any) => route.abort())
    await page.setContent(
      '<!doctype html><html data-odyssey-theme="light"><body data-account="a"><aside data-ithaca-panel="active" style="position:fixed;inset:0"></aside></body></html>',
    )
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const aside = page.locator('aside')
    const action = (a: string) => page.locator('[data-do="' + a + '"]').first()
    const click = (a: string) => action(a).click()
    const change = (profile: string) =>
      page.evaluate((p: string) => {
        document.body.dataset.account = p
        document.dispatchEvent(new Event('sherlock:knowledge-account-changed'))
      }, profile)
    const lifecycle = (event: string) =>
      aside.evaluate((host: HTMLElement, name: string) => {
        host.dispatchEvent(new Event('odyssey:ithaca-' + name, { bubbles: true }))
      }, event)
    const stage = page.locator('.stage')
    await lifecycle('mount')
    await expect.poll(() => page.locator('.lobby h1').count()).toBe(1)
    await page.evaluate(() => document.fonts.ready)
    expect(
      await page.evaluate(() =>
        Array.from(document.fonts).some((f) => f.family.includes('Ithaca Display') && f.status === 'loaded'),
      ),
    ).toBe(true)
    expect(await page.locator('aside > section').getAttribute('data-scheme')).toBe('light')
    await page.evaluate(() => (document.documentElement.dataset.odysseyTheme = 'dark'))
    await expect.poll(() => page.locator('aside > section').getAttribute('data-scheme')).toBe('dark')
    await click('edit')
    expect(await page.locator('.filter small').textContent()).toBe('16 / 48')
    await click('plus')
    await page.locator('.pool [data-id="16"]').click()
    expect(await page.locator('.lockNotice').count()).toBe(1)
    expect(await action('which').count()).toBe(0)
    await click('close')
    await click('minus')
    await page.locator('.pool [data-id="3"]').click()
    await click('which')
    await click('replace')
    await click('save')
    await lifecycle('dispose')
    expect(await stage.count()).toBe(0)
    await lifecycle('mount')
    expect(await action('info').getAttribute('data-id')).toBe('3')
    await change('b')
    expect(await action('info').getAttribute('data-id')).toBe('1')
    await click('rank')
    await click('knock')
    await click('knock')
    await lifecycle('dispose')
    await lifecycle('mount')
    await click('rank')
    for (let i = 0; i < 3; i++) await click('knock')
    expect(await page.locator('.unlocked .card').count()).toBe(2)
    await click('newCards')
    expect(await page.locator('.filter small').textContent()).toBe('18 / 48')
    await change('a')
    expect(await action('info').getAttribute('data-id')).toBe('3')
    await click('rank')
    expect(await action('knock').count()).toBe(0)
    await click('close')
    await click('go')
    await page.keyboard.press('1')
    const field = await page.locator('.field').boundingBox()
    await page.mouse.click(field.x + field.width * 0.27, field.y + field.height * 0.63)
    await expect.poll(() => action('slot').getAttribute('data-id')).toBe('2')
    await aside.evaluate((host: HTMLElement) => (host.dataset.ithacaPanel = 'hidden'))
    await expect.poll(() => action('resume').count()).toBe(1)
    await aside.evaluate((host: HTMLElement) => (host.dataset.ithacaPanel = 'active'))
    await click('resume')
    await page.keyboard.press('Escape')
    await click('retreat')
    await click('home')
    for (const [width, height] of [
      [340, 790],
      [668, 802],
      [870, 475],
    ] as const) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(async () => Math.round((await stage.boundingBox()).width))
        .toBe(Math.round(Math.min(width, (height * 9) / 16)))
      const box = await stage.boundingBox()
      expect(box.width / box.height).toBeCloseTo(9 / 16, 3)
      expect(
        await stage.evaluate((root: HTMLElement) => {
          const rect = root.getBoundingClientRect()
          return Array.from(root.querySelectorAll('button')).every((btn) => {
            const b = btn.getBoundingClientRect()
            return (
              b.top >= rect.top - 0.5 &&
              b.bottom <= rect.bottom + 0.5 &&
              b.left >= rect.left - 0.5 &&
              b.right <= rect.right + 0.5
            )
          })
        }),
      ).toBe(true)
    }
    await lifecycle('dispose')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 30000)
