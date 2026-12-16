import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('keeps the palette, live crosshair and awakening framing correct across pause and resize', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { mountCyclopsTabs } from './src/preload/cyclops'
        import { CaveGame } from './src/preload/cyclops/game'
        const tick = CaveGame.prototype.tick
        CaveGame.prototype.tick = function(...args) {
          tick.apply(this, args)
          window.combat = { x: this.hero.x, charging: this.charging, shots: this.shots, dx: args[1] }
        }
        mountCyclopsTabs(document, undefined, async ({op, tap}) => {
          if (op === 'start') return { state: 'cooldown', nextAt: 18000 }
          if (tap === 3) return { state: 'opened', percent: 10, restored: 17, nextAt: 18000 }
          return { state: 'chest', id: 'run', taps: tap || 0, nextAt: 18000 }
        })`
    },
    bundle: true,
    write: false,
    loader: { '.png': 'dataurl', '.css': 'text' }
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage({ reducedMotion: 'reduce' })
    page.setDefaultTimeout(4000)
    await page.setContent('<div data-cyclops-panel="active" style="width:340px;height:690px"></div>')
    await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    const field = page.locator('.field canvas')
    const cursor = () => field.evaluate((c: HTMLCanvasElement) => getComputedStyle(c).cursor)
    const palette = (dark: boolean) =>
      page.evaluate(async (dark: boolean) => {
        document.body.toggleAttribute('data-ds-dark-theme', dark)
        await Promise.resolve()
        const section = document.querySelector('section')!
        const ui = section.shadowRoot!
        function white(selector: string) {
          const c = ui.querySelector<HTMLCanvasElement>(selector)
          if (!c) return null
          const { data } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
          let sum = 0
          for (let i = 0; i < data.length; i += 4) sum += data[i]!
          return sum / (255 * c.width * c.height)
        }
        return {
          background: getComputedStyle(section).backgroundColor,
          overlay: getComputedStyle(ui.querySelector('aside')!).backgroundColor,
          stage: white('.field canvas'),
          chest: white('.loot canvas'),
          scene: section.dataset.scene
        }
      }, dark)
    await button('Enter Cave').waitFor()
    expect(await cursor()).toBe('pointer')
    const chest = button("Open the Cyclops' chest")
    await chest.click()
    const light = await palette(false)
    expect(light.background).toBe('rgb(255, 255, 255)')
    expect(light.overlay).toBe(light.background)
    expect(light.stage).toBeGreaterThan(0.5)
    expect(light.chest).toBeGreaterThan(0.5)
    const dark = await palette(true)
    expect(dark.background).toBe('rgb(8, 8, 8)')
    expect(dark.chest! + light.chest!).toBeCloseTo(1)
    expect(dark.stage).toBeLessThan(0.5)
    await page.getByText('Tap the chest · 1 / 3').waitFor()
    await chest.click()
    await chest.click()
    await page.getByText('10%', { exact: true }).waitFor({ timeout: 2200 })
    expect(await page.locator('.loot').innerText()).not.toContain('AFP')
    await page.getByText(/Play anytime\. Win after .* for another chest\./).waitFor()
    const opened = await palette(false)
    expect(opened.chest).toBeGreaterThan(0.5)
    expect(opened.overlay).toBe(light.background)
    await button('Enter Cave').click()
    await button('Skip').click()
    await page.getByText('The giant sleeps').waitFor()
    expect(await cursor()).toMatch(/12 12, crosshair$/)
    await button('Pause').click()
    expect(await cursor()).toBe('pointer')
    const paused = await palette(false)
    const night = await palette(true)
    expect(paused.scene).toBe('sleep')
    expect(night.scene).toBe(paused.scene)
    expect(paused.stage! + night.stage!).toBeCloseTo(1)
    expect(await palette(false)).toEqual(paused)
    await page.locator('footer').getByRole('button', { name: 'Resume' }).click()
    await page.getByText('The giant sleeps').waitFor()
    await palette(true)
    const box = (await field.boundingBox())!
    await page.mouse.move(box.x + box.width * 0.65, box.y + box.height * 0.28)
    await page.mouse.down()
    expect(await cursor()).toMatch(/12 12, crosshair$/)
    await page.mouse.up()
    await page.getByText('Who goes there?').waitFor()
    await button('Pause').click()
    await palette(false)
    // Both boots near the bottom of the awakening plate must survive live panel resizes.
    for (const [width, height] of [[444, 890], [270, 805], [870, 510]] as const) {
      await page.locator('[data-cyclops-panel]').evaluate(
        (el: HTMLElement, size: { width: number; height: number }) => {
          el.style.width = size.width + 'px'
          el.style.height = size.height + 'px'
        },
        { width, height }
      )
      await expect.poll(() =>
        field.evaluate((c: HTMLCanvasElement) => {
          if (Math.abs(c.width / c.height - c.clientWidth / c.clientHeight) > 0.01) return false
          // Sample the dark part of each boot in the 350 × 628 still.
          const k = c.height / 628
          return [-46, 9].every((x) => {
            const { data } = c.getContext('2d')!.getImageData(c.width / 2 + x * k, 609 * k, 12 * k, 6 * k)
            const darkPixels = data.filter((v, i) => i % 4 === 0 && v < 128).length
            return darkPixels > (data.length / 4) / 3
          })
        })
      ).toBe(true)
    }
    await page.locator('footer').getByRole('button', { name: 'Resume' }).click()
    await page.locator('section[data-scene="fight"]').waitFor()
    expect(await cursor()).toMatch(/12 12, crosshair$/)
    // Pointer capture ends outside a narrow game pane quite often. Releasing
    // there cancels the shot, but must not require another keydown to move.
    const state = () => page.evaluate(() =>
      (window as typeof window & { combat: { x: number; dx: number; charging: boolean; shots: number } }).combat
    )
    const area = (await field.boundingBox())!
    await page.keyboard.down('d')
    await page.mouse.move(area.x + 100, area.y + 100)
    await page.mouse.down()
    await expect.poll(state).toMatchObject({ charging: true, dx: 1 })
    await page.mouse.move(area.x + area.width + 5, area.y + 100)
    await page.mouse.up()
    await expect.poll(state).toMatchObject({ charging: false, dx: 1, shots: 1 })
    const atRelease = (await state()).x
    await expect.poll(async () => (await state()).x).toBeGreaterThan(atRelease + 4)
    await page.keyboard.up('d')
    await expect.poll(state).toMatchObject({ dx: 0 })
  } finally {
    await browser.close()
  }
}, 15000)
