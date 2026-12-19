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
    loader: { '.webp': 'dataurl', '.woff2': 'dataurl', '.mp3': 'dataurl', '.css': 'text' },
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
    await page.evaluate(() => {
      // Observe real decoded samples, not the much shorter noise buffer used for transients.
      const start = AudioBufferSourceNode.prototype.start
      let active: BaseAudioContext | undefined
      AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
        if (this.buffer && this.buffer.duration > 60 && active !== this.context) {
          const ctx = this.context
          active = ctx
          const capture = () => {
            if (active === ctx) document.body.dataset.audio = ctx.state
          }
          ctx.addEventListener('statechange', capture)
          capture()
        }
        start.apply(this, args)
      }
    })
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
    const cover = () =>
      page.locator('.illustration').evaluate((el: HTMLElement) => getComputedStyle(el).backgroundImage)
    const day = await cover()
    expect(day.startsWith('url("data:image/webp')).toBe(true)
    await page.evaluate(() => (document.documentElement.dataset.odysseyTheme = 'dark'))
    await expect.poll(() => page.locator('aside > section').getAttribute('data-scheme')).toBe('dark')
    expect((await cover()) === day).toBe(false)
    const sound = () => page.locator('body').getAttribute('data-audio')
    await click('next')
    await expect.poll(sound).toBe('running')
    await click('mute')
    await expect.poll(sound).toBe('suspended')
    await click('mute')
    await expect.poll(sound).toBe('running')
    await click('prev')
    // The opponent row stays interactive when moving up to the preview.
    // On re-entry, the edit button must work even during the reveal.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    const editBox = await action('edit').boundingBox()
    const x = editBox.x + editBox.width / 2
    const y = editBox.y + editBox.height / 2
    await page.mouse.move(x, y)
    await expect.poll(() => page.locator('.fan').evaluate((el: HTMLElement) => getComputedStyle(el).opacity)).toBe('1')
    const faction = await page.locator('.faction').boundingBox()
    await page.mouse.move(x, faction.y + faction.height / 2, { steps: 4 })
    expect(await page.locator('.faction:hover').count()).toBe(1)
    const fan = await page.locator('.fan').boundingBox()
    await page.mouse.move(x, fan.y + fan.height / 2, { steps: 12 })
    expect(await page.locator('.fan .card:hover').count()).toBe(1)
    await page.mouse.move(0, 0)
    await expect.poll(() => page.locator('.fan').evaluate((el: HTMLElement) => getComputedStyle(el).opacity)).toBe('0')
    await page.mouse.click(x, editBox.y + 3, { delay: 100 })
    expect(await page.locator('.forge').count()).toBe(1)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    expect(await page.locator('.filter small').textContent()).toBe('16 / 48')
    const equipped = page.locator('.forge > .pack:not(.pool) button')
    const candidate = page.locator('.pool [data-id="3"]')
    const first = () => equipped.first().getAttribute('data-id')
    expect(await equipped.count()).toBe(8)
    expect(await first()).toBe('1')
    const edge = await candidate.boundingBox()
    await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height - 1)
    await page.mouse.down()
    await page.mouse.up()
    expect(await candidate.getAttribute('aria-pressed')).toBe('true')
    await page.keyboard.press('Escape')
    expect(await candidate.getAttribute('aria-pressed')).toBe('false')
    await candidate.dragTo(equipped.first())
    expect(await first()).toBe('3')
    expect(await candidate.count()).toBe(0)
    await click('undo')
    expect(await first()).toBe('1')
    await equipped.nth(1).click()
    await equipped.first().click()
    expect(await first()).toBe('0')
    await click('undo')
    expect(await first()).toBe('1')
    await click('plus')
    await page.locator('.pool [data-id="16"]').click()
    expect(await page.locator('.lockNotice').count()).toBe(1)
    expect(await action('equip').count()).toBe(0)
    await click('close')
    await click('minus')
    await candidate.click()
    await candidate.click()
    expect(await page.locator('.detail .artwork').count()).toBe(1)
    await click('equip')
    await equipped.first().click()
    expect(await first()).toBe('3')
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
    const scout = async () => {
      await click('intel')
      const names = await page.locator('.panel .pack .name').allTextContents()
      await click('close')
      return names
    }
    const rival = await scout()
    expect(new Set(rival).size).toBe(8)
    await click('next')
    expect(await scout()).not.toEqual(rival)
    await click('prev')
    await click('edit')
    await click('back')
    expect(await scout()).toEqual(rival)
    await click('go')
    const notice = page.locator('.notice')
    expect(await notice.isVisible()).toBe(false)
    await page.locator('.field').click()
    expect(await notice.isVisible()).toBe(false)
    await page.keyboard.press('1')
    expect(await action('slot').getAttribute('aria-pressed')).toBe('true')
    expect(await notice.isVisible()).toBe(false)
    const field = await page.locator('.field').boundingBox()
    await page.mouse.click(field.x + field.width * 0.27, field.y + field.height * 0.63)
    await expect.poll(() => action('slot').getAttribute('data-id')).toBe('2')
    await aside.evaluate((host: HTMLElement) => (host.dataset.ithacaPanel = 'hidden'))
    await expect.poll(() => action('resume').count()).toBe(1)
    expect(await page.locator('.panel .tips').count()).toBe(0)
    await expect.poll(sound).toBe('suspended')
    await aside.evaluate((host: HTMLElement) => (host.dataset.ithacaPanel = 'active'))
    await click('resume')
    await expect.poll(sound).toBe('running')
    await page.keyboard.press('Escape')
    await click('retreat')
    await click('home')
    const next = await scout()
    expect(next.filter((name: string) => rival.includes(name)).length).toBeLessThanOrEqual(4)
    for (const [width, height] of [
      [340, 790],
      [400, 912],
      [396, 704],
      [460, 870],
      [668, 802],
      [870, 475],
    ] as const) {
      await page.setViewportSize({ width, height })
      await expect
        .poll(async () => Math.round((await stage.boundingBox()).width))
        .toBe(Math.round(Math.min(width, (height * 9) / 16)))
      const box = await stage.boundingBox()
      expect(box.width / box.height).toBeCloseTo(9 / 16, 3)
      const margins = page.locator('.frieze i')
      const regions = await margins.evaluateAll((elements: HTMLElement[]) =>
        elements.map((el) => {
          const frame = el.getBoundingClientRect()
          const style = getComputedStyle(el, '::before')
          return {
            width: frame.width,
            height: frame.height,
            inert: style.pointerEvents === 'none',
            drawn: style.backgroundImage.startsWith('url("data:image/webp') && Number(style.opacity) > 0,
          }
        }),
      )
      expect(regions).toHaveLength(4)
      for (const [i, margin] of regions.entries()) {
        expect(margin.inert && margin.drawn).toBe(true)
        expect(margin.width).toBeCloseTo(i < 2 ? box.width : box.x, 1)
        expect(margin.height).toBeCloseTo(i < 2 ? box.y : box.height, 1)
      }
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
