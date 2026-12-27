import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'

// Run the actual generated scene offline. The synthetic directory makes
// it possible to exercise the random sample without calling a real person.
it('opens only the hovered roof, animates distinct twins and preserves map coverage on drag and resize', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const { html } = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const tab = await browser.newPage({
      offline: true,
      viewport: { width: 950, height: 790 },
      reducedMotion: 'no-preference',
    })
    const errors: string[] = []
    tab.on('pageerror', (error: Error) => errors.push(error.message))
    tab.setDefaultTimeout(15000)
    const hook = `
      document.documentElement.dataset.odysseyTheme='light'
      const agents=Array.from({length:12},(_,i)=>({
        id:'peer'+i,owner:'成员'+i,name:'成员'+i+'的数字分身',mine:i===0,
        character:['athena','zeus','poseidon','demeter','hermes','persephone'][i%6]
      }))
      window.requests=[]
      window.digitalOffice={
        request:async ({action})=>{
          requests.push(action)
          return {status:200,body:{venue:'office',agents,me:'成员0',organization:'演练',version:'a',jobs:[],changed:1}}
        },
        showPane(){}
      }
    `
    await tab.setContent(html.replace('<head>', () => '<head><script>' + hook + '</script>'))
    const home = tab.locator('#venue-home[open]')
    const map = home.locator('#community-map')
    const roof = map.locator('[data-venue=office] .venue-roof')
    const opacity = () => roof.evaluate((el: Element) => getComputedStyle(el).opacity)
    await home.waitFor()
    // Verify the shipped WebPs, not just the identical CSS boxes around them.
    // Even the last pixel of a pitched roof must fall on the permanent layer.
    const checkLayers = async () => {
      const layers = await map.locator('button[data-venue]').evaluateAll(async (buttons: HTMLButtonElement[]) => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const result = []
        for (const button of buttons) {
          const shell = button.querySelector<HTMLImageElement>('[data-preview]')!
          const roof = button.querySelector<HTMLImageElement>('.venue-roof')!
          await Promise.all([shell.decode(), roof.decode()])
          const width = (canvas.width = shell.naturalWidth)
          const height = (canvas.height = shell.naturalHeight)
          function pixels(image: HTMLImageElement) {
            ctx.clearRect(0, 0, width, height)
            ctx.drawImage(image, 0, 0)
            return ctx.getImageData(0, 0, width, height).data
          }
          const wall = pixels(shell),
            lid = pixels(roof)
          let lowerFacade = 0,
            overhang = 0,
            area = 0
          for (let i = 3; i < lid.length; i += 4) {
            if (!lid[i]) continue
            if (wall[i] !== 255) overhang++
            if (i >= 4 * width * height * 0.8) lowerFacade++
            area++
          }
          result.push({
            venue: button.dataset.venue,
            registered: width === roof.naturalWidth && height === roof.naturalHeight,
            overhang,
            lowerFacade,
            area,
          })
        }
        return result
      })
      expect(layers).toHaveLength(4)
      for (const layer of layers) {
        expect(layer.registered, layer.venue).toBe(true)
        expect(layer.overhang, layer.venue).toBe(0)
        expect(layer.lowerFacade, layer.venue).toBe(0)
        expect(layer.area, layer.venue).toBeGreaterThan(0)
      }
    }
    await checkLayers()
    await map.locator('[data-walker] canvas').first().waitFor()
    const names = await map
      .locator('[data-walker]')
      .evaluateAll((els: HTMLElement[]) => els.map((e) => e.dataset.walker))
    expect(new Set(names).size).toBe(6)
    expect(names.every((name: string) => /^成员\d+的数字分身$/.test(name))).toBe(true)
    expect(await opacity()).toBe('1')
    await roof.evaluate((el: HTMLElement) => {
      el.addEventListener('transitionrun', (event: TransitionEvent) => {
        if (event.propertyName === 'opacity') el.dataset.fade = 'true'
      })
    })
    const office = map.getByRole('button', { name: '进入数字富凯', exact: true })
    const fixed = office.locator('[data-preview]')
    const bounds = await fixed.boundingBox()
    await office.hover()
    await expect.poll(opacity).toBe('0')
    expect(await fixed.evaluate((el: Element) => getComputedStyle(el).opacity)).toBe('1')
    expect(await fixed.boundingBox()).toEqual(bounds)
    expect(await roof.evaluate((el: Element) => getComputedStyle(el).transform)).toBe('none')
    expect(await roof.getAttribute('data-fade')).toBe('true')
    expect(await home.locator('#venue-pin').innerText()).toBe('数字富凯')
    await tab.mouse.move(15, 15)
    await expect.poll(opacity).toBe('1')
    expect(await fixed.boundingBox()).toEqual(bounds)
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'dark'
    })
    await checkLayers()
    const walker = map.locator('[data-walker]').first()
    const position = () => walker.boundingBox()
    const hasPixels = await walker.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
      return pixels.data.some((v, i) => i % 4 === 3 && v > 155)
    })
    expect(hasPixels).toBe(true)
    const a = await position()
    await expect
      .poll(async () => {
        const b = await position()
        return Math.hypot(b.x - a.x, b.y - a.y)
      })
      .toBeGreaterThan(1)
    const b = await position()
    await tab.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await home.locator('#venue-pin[data-person]').waitFor()
    expect(await home.locator('#venue-pin').innerText()).toBe(names[0])
    const stopped = await position()
    await tab.waitForTimeout(320)
    expect(await position()).toEqual(stopped)
    await tab.mouse.move(15, 15)
    await expect
      .poll(async () => {
        const c = await position()
        return Math.hypot(c.x - stopped.x, c.y - stopped.y)
      })
      .toBeGreaterThan(1)
    // Press and start dragging on the roof itself, not just on empty ground.
    const footprint = await map.boundingBox()
    const site = await office.boundingBox()
    await tab.mouse.move(site.x + site.width / 2, site.y + site.height / 2)
    await tab.mouse.down()
    await tab.mouse.move(20, 30, { steps: 9 })
    await tab.mouse.up()
    expect((await map.boundingBox()).x).toBeLessThan(footprint.x - 100)
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    for (const [width, height] of [
      [340, 810],
      [1320, 520],
      [970, 790],
    ] as const) {
      await tab.setViewportSize({ width, height })
      await tab.mouse.move(width / 2, height / 2)
      await tab.mouse.wheel(0, 1200)
      for (const to of [0.01, 0.99]) {
        await tab.mouse.move(width * (1 - to), height * (1 - to))
        await tab.mouse.down()
        await tab.mouse.move(width * to, height * to, { steps: 5 })
        await tab.mouse.up()
        const field = await map.locator(':scope > img').first().boundingBox()
        expect(field.x).toBeLessThan(0)
        expect(field.y).toBeLessThan(0)
        expect(field.x + field.width).toBeGreaterThan(width)
        expect(field.y + field.height).toBeGreaterThan(height)
      }
    }
    expect(await home.isVisible()).toBe(true)
    expect(await tab.evaluate(() => (window as any).requests)).not.toContain('enter-venue')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 90000)
