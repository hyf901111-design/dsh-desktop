import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('follows the workspace palette on the stage and chest, including paused play during the reward cooldown', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
        import { mountCyclopsTabs } from './src/preload/cyclops'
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
    const palette = (dark: boolean) =>
      page.evaluate(async (dark) => {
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
    await page.getByText('+17 AFP').waitFor()
    await page.getByText(/Play anytime\. Win after .* for another chest\./).waitFor()
    const opened = await palette(false)
    expect(opened.chest).toBeGreaterThan(0.5)
    expect(opened.overlay).toBe(light.background)
    await button('Enter Cave').click()
    await button('Skip').click()
    await page.getByText('The giant sleeps').waitFor()
    await button('Pause').click()
    const paused = await palette(false)
    const night = await palette(true)
    expect(paused.scene).toBe('sleep')
    expect(night.scene).toBe(paused.scene)
    expect(paused.stage! + night.stage!).toBeCloseTo(1)
    expect(await palette(false)).toEqual(paused)
    await page.locator('footer').getByRole('button', { name: 'Resume' }).click()
    await page.getByText('The giant sleeps').waitFor()
  } finally {
    await browser.close()
  }
}, 15000)
