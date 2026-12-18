import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('keeps the coffer on the same floor while unlocking, then reveals only a confirmed credit', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
      import { chestMarkup, mountChest } from './src/preload/cyclops/chest'
      document.body.innerHTML = chestMarkup
      const node = document.querySelector('.loot')
      window.cues = []
      const request = async input => {
        if (input.tap === 3) return new Promise(resolve => {
          window.confirmReward = () => resolve({ state: 'opened', percent: 30, restored: 31, restoredPercent: 8.25, nextAt: 18000 })
        })
        return { state: 'chest', taps: input.tap || 0, id: 'run' }
      }
      window.box = mountChest(node, request, cue => window.cues.push(cue), matchMedia('(prefers-reduced-motion: reduce)'))
      window.box.restore()
    `
    },
    bundle: true,
    write: false
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const page = await browser.newPage()
    for (const reducedMotion of ['no-preference', 'reduce'] as const) {
      await page.emulateMedia({ reducedMotion })
      await page.addScriptTag({ content: bundle.outputFiles[0]!.text })
      const button = page.getByRole('button', { name: "Open the Cyclops' chest" })
      await button.waitFor({ state: 'visible' })
      const state = () =>
        page.evaluate(() => {
          const c = document.querySelector('canvas')!.getContext('2d')!
          const pixels = c.getImageData(0, 0, 168, 88).data
          const values = new Set<number>()
          // Only compare rock pixels. The light reflected on the floor changes.
          const left = Array.from(c.getImageData(1, 58, 10, 8).data)
          for (let i = 0; i < pixels.length; i += 4) {
            values.add(pixels[i]!)
          }
          return { values: [...values].sort(), left, sprite: c.canvas.toDataURL() }
        })
      const first = await state()
      expect(first.values).toEqual([0, 255])
      await page.evaluate(() => {
        const canvas = document.querySelector('canvas')!
        canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height)
        canvas.dispatchEvent(new Event('contextrestored'))
      })
      expect((await state()).sprite).toEqual(first.sprite)
      if (reducedMotion === 'no-preference') {
        // A cold audio device can return the first frame with a stale timestamp.
        const knocks = await page.evaluate(() => {
          const raf = window.requestAnimationFrame
          const frames: string[] = []
          const queue: FrameRequestCallback[] = []
          window.requestAnimationFrame = (cb) => queue.push(cb)
          try {
            document.querySelector('button')!.click()
            for (const delay of [332, 32, 16, 0]) {
              queue.shift()?.(performance.now() - delay)
              frames.push(document.querySelector('canvas')!.toDataURL())
            }
          } finally {
            window.requestAnimationFrame = raf
            for (const cb of queue) raf(cb)
          }
          return new Set(frames).size
        })
        expect(knocks).toBeGreaterThan(1)
      } else await button.click()
      await expect.poll(async () => (await state()).sprite).not.toBe(first.sprite)
      await button.click()
      await button.click()
      await page.waitForFunction(() => !!(window as any).confirmReward)
      expect(await page.locator('.loot').innerText()).toContain('Opening')
      expect(await button.isDisabled()).toBe(true)
      await page.evaluate(() => (window as any).confirmReward())
      await page.getByText('+8.25%').waitFor({ state: 'visible', timeout: 2200 })
      expect(await page.locator('.loot').innerText()).not.toMatch(/AFP|30%/)
      await expect.poll(async () => (await state()).sprite).not.toBe(first.sprite)
      const end = await state()
      expect(end.values).toEqual([0, 255])
      expect(end.left).toEqual(first.left)
      expect(await page.evaluate(() => (window as any).cues)).toEqual(['sealOne', 'sealTwo', 'sealThree', 'treasure'])
      await page.evaluate(() => (window as any).box.reset())
      expect(await page.locator('canvas').count()).toBe(0)
    }
  } finally {
    await browser.close()
  }
}, 15000)
