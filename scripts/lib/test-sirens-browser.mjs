// Run with node --experimental-strip-types scripts/test-cyclops-chest.mjs --sirens-browser.
// The test owns the clock and database. No production account or remote endpoint is used.
import assert from 'node:assert/strict'
import { build } from 'vite'
import { join } from 'node:path'
import { readFile, mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export async function playSirens(claim, crossing) {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const dir = process.env.SHERLOCK_TEST_EVIDENCE_DIR
  if (dir) await mkdir(dir, { recursive: true })
  const result = await build({
    configFile: false, logLevel: 'error',
    plugins: [{
      name: 'inspect-test-voyage',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/sirens/index.ts'))
          return code.replace('score: () =>', 'inspect: api => window.voyage = api, score: () =>')
      }
    }],
    build: {
      write: false,
      lib: { entry: 'src/preload/sirens/index.ts', formats: ['iife'], name: 'Sirens' }
    }
  })
  const output = Array.isArray(result) ? result[0].output : result.output
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--mute-audio']
  })
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 760 }, reducedMotion: 'reduce' })
    const errors = [], taps = []
    let course, interrupted = false, workers = 0
    page.on('worker', () => workers++)
    page.on('pageerror', e => errors.push(e.message))
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
    await page.exposeFunction('chestRequest', async input => {
      const reply = await claim(input)
      if (input.op === 'start') {
        assert.equal(reply.course, 3)
        course = crossing(reply.seed, false, reply.course)
      }
      if (input.op === 'tap') {
        taps.push(input.tap)
        // The final credit went through, but its first response never arrived.
        if (input.tap === 3 && !interrupted) {
          interrupted = true
          return { error: { code: 'OFFLINE' } }
        }
      }
      return reply
    })
    const shot = async name => { if (dir) await page.screenshot({ path: join(dir, name + '.png') }) }
    const font = async file => 'url(data:font/woff2;base64,' + (await readFile('build/fonts/cyclops/' + file + '.woff2')).toString('base64') + ')'
    await page.setContent('<style>@font-face{font-family:"Cave Pixel";src:' + await font('pixelify-sans') +
      '}@font-face{font-family:"Cave Blackletter";src:' + await font('jacquard-12') +
      '}</style><body data-ds-dark-theme><div data-sirens-panel="active" style="position:absolute;inset:0"></div>')
    await page.addScriptTag({ content: output.find(chunk => chunk.isEntry).code })
    await page.evaluate(async () => {
      window.dispose = Sirens.mountSirensTabs(document, window.chestRequest)
      window.panel = document.querySelector('[data-sirens-panel]')
      window.panel.dispatchEvent(new Event('odyssey:sirens-mount', { bubbles: true }))
      await document.fonts.ready
    })
    assert.deepEqual(errors, [])
    assert.equal(await page.locator('#game').count(), 1)
    assert.equal(await page.locator('#theme, [aria-label="Switch palette"]').count(), 0)
    await shot('sirens-menu')
    async function theme(value) {
      await page.evaluate(t => document.documentElement.dataset.odysseyTheme = t, value)
      await page.locator(value === 'light' ? '#game.light' : '#game:not(.light)').waitFor()
    }
    await theme('light')
    await theme('dark')
    await page.locator('#go').click()
    for (const chapter of ['The Ship', 'The Wax', 'The Oath']) {
      await page.getByRole('heading', { name: chapter, exact: true }).waitFor()
      assert.deepEqual(await page.locator('nav button:visible').allInnerTexts(), ['Skip'])
      await page.locator('#story').waitFor()
      await page.waitForFunction(() => {
        const frame = window.panel.firstElementChild.shadowRoot.querySelector('#story')
        return frame.getContext('2d').getImageData(0, 0, 360, 640).data.some(v => v > 0)
      })
      await shot(chapter.replace(' ', '-'))
      if (chapter === 'The Oath') {
        await theme('light')
        await shot('The-Oath-light')
        await theme('dark')
      }
    }
    // Only freeze after the three automatic pages, before the first helm tick.
    await page.evaluate(() => window.voyage.freeze())
    await page.getByRole('button', { name: 'Skip' }).click()
    await page.locator('#game[mode=play]').waitFor()
    assert(await page.locator('#art canvas').first().evaluate(el => el.matches(':focus')))
    await page.evaluate(() => { window.panel.dataset.sirensPanel = 'hidden' })
    await page.locator('#game[mode=pause]').waitFor()
    await page.evaluate(() => { window.panel.dataset.sirensPanel = 'active' })
    await page.locator('#go').click()
    await page.evaluate(({ ticks, events }) => {
      let axis = 0, i = 0
      const game = window.voyage
      for (let t = 0; t < ticks; t++) {
        if (events[i]?.[0] === t) axis = events[i++][1]
        game.tick(1 / 120, axis)
      }
      game.tick(1.2)
      game.paint()
    }, course)
    const chest = page.locator('#chest')
    const wait = snippet => page.waitForFunction(text => window.panel.firstElementChild.shadowRoot.querySelector('#game').textContent.includes(text), snippet)
    await wait('0 / 3')
    await shot('sirens-chest')
    const back = page.getByRole('button', { name: 'Back to Title' })
    await chest.click()
    await wait('1 / 3')
    for (let visit = 0; visit < 2; visit++) {
      await back.click()
      await page.locator('#game[mode=home]').waitFor()
      await page.getByRole('button', { name: 'Open Chest' }).click()
      await wait('1 / 3')
      assert.equal(taps.length, 1)
    }
    for (const hint of ['2 / 3', 'Tap to retry']) {
      await chest.click()
      await wait(hint)
      await page.evaluate(() => { window.voyage.tick(0.4) })
    }
    // Exercise the normal animation path on retry. The credit and unit must be
    // readable immediately, even before the lid finishes moving.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await chest.click()
    await page.waitForFunction(() => !!window.panel.firstElementChild.shadowRoot.querySelector('.loot.opened'))
    const receiptFits = async () => {
      assert.equal(await page.locator('aside h2').innerText(), 'Chest Reward')
      const result = await page.locator('.loot.opened div').evaluate(receipt => {
        const panel = receipt.closest('aside').getBoundingClientRect()
        return Array.from(receipt.children, line => {
          const rect = line.getBoundingClientRect()
          const style = getComputedStyle(line)
          return rect.height > 0 && rect.top >= panel.top && rect.bottom <= panel.bottom &&
            rect.left >= panel.left && rect.right <= panel.right && Number(style.opacity) >= 0.8 &&
            style.animationName === 'none'
        })
      })
      assert.deepEqual(result, [true, true, true], JSON.stringify(page.viewportSize()))
    }
    await receiptFits()
    await page.evaluate(() => { window.voyage.tick(1.5); window.voyage.paint() })
    await wait('5-hour quota restored')
    assert.equal(await page.locator('.loot.opened strong').innerText(), '+20%')
    await wait('Play anytime. Win after')
    await shot('sirens-receipt')
    const pixel = () => chest.locator('canvas').evaluate(c => c.getContext('2d').getImageData(0, 0, 1, 1).data[0])
    const dark = await pixel()
    await theme('light')
    assert.equal(await pixel(), 255 - dark)
    assert.equal(await page.locator('.loot.opened strong').innerText(), '+20%')
    await shot('sirens-receipt-light')
    const viewport = page.viewportSize()
    for (const [width, height] of [[300, 400], [844, 390], [320, 568]]) {
      await page.setViewportSize({ width, height })
      await receiptFits()
      const bounds = await back.boundingBox()
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width && bounds.y + bounds.height <= height)
      await shot('sirens-receipt-' + width)
    }
    await page.setViewportSize(viewport)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await theme('dark')
    await back.click()
    await page.locator('#game[mode=home]').waitFor()
    await wait('Shared chest')
    assert(!await page.locator('aside').isVisible())
    assert.equal(await page.locator('#go').innerText(), 'Set Sail')
    assert.deepEqual(taps, [1, 2, 3, 3])
    assert(workers > 0)
    await page.evaluate(() => {
      window.panel.dispatchEvent(new Event('odyssey:sirens-dispose'))
      window.panel.dispatchEvent(new Event('odyssey:sirens-mount', { bubbles: true }))
    })
    await wait('Shared chest')
    await page.evaluate(() => window.dispose())
    assert.equal(await page.locator('#game').count(), 0)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
