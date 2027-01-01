import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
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
      window.visitors=agents.slice(1)
      window.digitalOffice={
        request:async ({action,before})=>{
          requests.push(action)
          if (action==='community') return {status:200,body:{visitors:window.visitors}}
          if (action==='notices'){
            const notice={id:9,title:'小镇晚会',body:'<img src=x> 欢迎参加',organization:'演练',publishedAt:1800000000,updatedAt:1800000000}
            return {status:200,body:before===9
              ?{items:[{...notice,id:8,title:'共读书房',body:'旧公告正文'}],before:null}
              :{items:[notice],before:9}}
          }
          return {status:200,body:{venue:'office',agents,me:'成员0',organization:'演练',version:'a',jobs:[],changed:1}}
        },
        showPane(){}
      }
    `
    await tab.setContent(html.replace('<head>', () => '<head><script>' + hook + '</script>'), { timeout: 45000 })
    const home = tab.locator('#venue-home[open]')
    const map = home.locator('#community-map')
    const roof = map.locator('[data-venue=office] .venue-roof')
    const opacity = () => roof.evaluate((el: Element) => getComputedStyle(el).opacity)
    await home.waitFor()
    // Verify the shipped WebPs, not just the identical CSS boxes around them.
    // Even the last pixel of a pitched roof must fall on the permanent layer.
    const checkLayers = async () => {
      await expect.poll(() => map.locator('.venue-layer > canvas').count()).toBe(9)
      const layers = await map.locator('button[data-venue]').evaluateAll((buttons: HTMLButtonElement[]) => {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!
        const near = buttons[0]!.parentElement!.querySelector<HTMLCanvasElement>(':scope > .venue-layer > canvas')!
        const front = near.getBoundingClientRect()
        const result = []
        for (const button of buttons) {
          const shell = button.querySelector<HTMLCanvasElement>('[data-preview] > canvas')!
          const roof = button.querySelector<HTMLCanvasElement>('.venue-roof > canvas')!
          const width = (canvas.width = shell.width)
          const height = (canvas.height = shell.height)
          function pixels(layer: HTMLCanvasElement) {
            return layer.getContext('2d')!.getImageData(0, 0, width, height).data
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
          // Check the actual overlap in projected coordinates. Each
          // entrance has foreground landscaping, never on top of a roof.
          const rect = shell.getBoundingClientRect()
          const overlap = (image: HTMLCanvasElement) => {
            ctx.clearRect(0, 0, width, height)
            ctx.drawImage(near, (front.x - rect.x) * width / rect.width, (front.y - rect.y) * height / rect.height,
              front.width * width / rect.width, front.height * height / rect.height)
            ctx.globalCompositeOperation = 'destination-in'
            ctx.drawImage(image, 0, 0)
            ctx.globalCompositeOperation = 'source-over'
            const alpha = ctx.getImageData(0, 0, width, height).data
            let n = 0
            for (let i = 3; i < alpha.length; i += 4) if (alpha[i]! > 202) n++
            return n
          }
          result.push({
            venue: button.dataset.venue,
            foregroundAbove: +getComputedStyle(near.parentElement!).zIndex > +getComputedStyle(button).zIndex,
            aboveSteps: overlap(shell),
            aboveRoof: overlap(roof),
            registered: width === 1200 && height === 1000 && width === roof.width && height === roof.height &&
              near.width === 2000 && near.height === 1400,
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
        expect(layer.foregroundAbove, layer.venue).toBe(true)
        expect(layer.aboveSteps, layer.venue).toBeGreaterThan(10)
        expect(layer.aboveRoof, layer.venue).toBe(0)
        expect(layer.overhang, layer.venue).toBe(0)
        expect(layer.lowerFacade, layer.venue).toBe(0)
        expect(layer.area, layer.venue).toBeGreaterThan(0)
      }
    }
    await checkLayers()
    await map.locator('[data-walker] canvas').first().waitFor()
    const board = map.getByRole('button', { name: '公告栏' })
    const reader = tab.locator('#town-reader[open][data-ready]')
    const transform = () => map.evaluate((el: HTMLElement) => el.style.transform)
    const camera = await transform()
    const fountain = map.getByRole('button', { name: '猿力浇灌', exact: true })
    const closeup = tab.locator('#town-fountain-view[open][data-ready]')
    await fountain.hover()
    expect(await home.locator('#venue-pin').innerText()).toBe('猿力浇灌')
    const hit = await fountain.boundingBox()
    await tab.mouse.down()
    await tab.mouse.move(hit!.x + hit!.width / 2 + 23, hit!.y + hit!.height / 2)
    await tab.mouse.up()
    expect(await tab.locator('#town-fountain-view').isVisible()).toBe(false)
    const panned = await transform()
    expect(panned).not.toBe(camera)
    await fountain.click()
    await closeup.waitFor()
    expect(await closeup.getAttribute('aria-label')).toBe('猿力浇灌近景')
    expect(await transform()).not.toBe(panned)
    await tab.mouse.move(510, 427)
    await tab.mouse.down()
    await tab.mouse.move(300, 427, { steps: 4 })
    await tab.mouse.up()
    if (process.env.OFFICE_SHOTS)
      await tab.screenshot({ path: resolve(process.env.OFFICE_SHOTS, 'fountain-orbit.png') })
    await tab.keyboard.press('Escape')
    await tab.locator('#town-fountain-view').waitFor({ state:'hidden' })
    expect(await transform()).toBe(panned)
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    await fountain.focus()
    await tab.keyboard.press('Enter')
    await closeup.getByRole('button', { name: '返回小镇' }).click()
    await tab.locator('#town-fountain-view').waitFor({ state:'hidden' })
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    expect(await transform()).toBe(panned)
    expect(await tab.evaluate(() => (window as any).requests)).not.toContain('notices')
    await board.hover()
    expect(await home.locator('#venue-pin').innerText()).toBe('公告栏')
    await board.click()
    await reader.getByText('小镇晚会', { exact: true }).waitFor()
    expect(await transform()).not.toEqual(panned)
    expect(await reader.locator('.town-body').textContent()).toBe('<img src=x> 欢迎参加')
    expect(await reader.locator('img').count()).toBe(0)
    await reader.getByRole('button', { name: '往期公告' }).click()
    expect(await reader.getByRole('heading', { name: '往期公告' }).count()).toBe(1)
    await reader.getByRole('button', { name: '下一页' }).click()
    await reader.getByText('共读书房', { exact: true }).click()
    expect(await reader.locator('article').innerText()).toContain('旧公告正文')
    expect(await reader.getByRole('heading', { name: '公告栏', exact: true }).count()).toBe(1)
    await reader.getByRole('button', { name: '返回小镇' }).click()
    await tab.locator('#town-reader').waitFor({ state: 'hidden' })
    expect(await transform()).toBe(panned)
    expect(await tab.evaluate(() => (window as any).requests.filter((a: string) => a === 'notices'))).toHaveLength(2)
    await board.click()
    await tab.locator('#town-reader[open]').waitFor()
    await tab.keyboard.press('Escape')
    await tab.locator('#town-reader').waitFor({ state: 'hidden' })
    expect(await transform()).toBe(panned)
    // Leave the full face for the notice, even in a narrow split pane.
    const originalSize = tab.viewportSize()
    await board.click()
    await reader.waitFor()
    for (const [width, height] of [[550, 830], [360, 848], [610, 476], [1100, 648], [414, 290], [1100, 840], [610, 476]]) {
      await tab.setViewportSize({ width, height })
      const layout = await reader.locator('.town-frame').evaluate((el: Element) => {
        const face = el.getBoundingClientRect()
        const sheet = el.querySelector('.town-sheet')!.getBoundingClientRect()
        const article = el.querySelector('article')!
        const exit = el.closest('dialog')!.querySelector('.town-close')!.getBoundingClientRect()
        return {
          exitClear: exit.bottom + 4 <= face.top || exit.left >= face.right + 4,
          exitTop: exit.top,
          exitRight: innerWidth - exit.right,
          marginDifference: Math.abs(sheet.left - face.left - (face.right - sheet.right)),
          fraction: sheet.width / face.width,
          overflow: article.scrollWidth - article.clientWidth,
        }
      })
      expect(layout.marginDifference).toBeLessThan(1)
      expect(layout.fraction).toBeGreaterThan(0.8)
      expect(layout.overflow).toBe(0)
      expect(layout.exitClear).toBe(true)
      expect(layout.exitTop).toBeGreaterThanOrEqual(12)
      expect(layout.exitRight).toBe(layout.exitTop)
      expect(layout.exitTop).toBeLessThanOrEqual(24)
    }
    await tab.setViewportSize(originalSize)
    await reader.getByRole('button', { name: '返回小镇' }).click()
    await tab.locator('#town-reader').waitFor({ state: 'hidden' })
    await tab.mouse.move(10, 10)
    const names = await map
      .locator('[data-walker]')
      .evaluateAll((els: HTMLElement[]) => els.map((e) => e.dataset.walker))
    expect(new Set(names).size).toBe(6)
    expect(names.every((name: string) => /^成员\d+的数字分身$/.test(name))).toBe(true)
    // Restoring focus after a native dialog may briefly illuminate a roof.
    await expect.poll(opacity).toBe('1')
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
    await map.locator('.venue-layer > canvas').evaluateAll((layers: HTMLCanvasElement[]) => {
      for (const layer of layers) layer.dataset.day = ''
      document.documentElement.dataset.odysseyTheme = 'dark'
    })
    await expect.poll(() => map.locator('.venue-layer > canvas[data-day]').count()).toBe(0)
    await checkLayers()
    const walker = map.locator('[data-walker]').first()
    const position = () => walker.boundingBox()
    const hasPixels = await walker.locator('canvas').evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
      return pixels.data.some((v, i) => i % 4 === 3 && v > 155)
    })
    expect(hasPixels).toBe(true)
    // The walker can reach a lamp post while we read and resize the board.
    // Allow for the natural 1.9–5.4 second stop on either side of a hover.
    const expectMovement = async (start: { x: number; y: number }) => {
      await expect.poll(async () => {
        const point = await position()
        return Math.hypot(point.x - start.x, point.y - start.y)
      }, { timeout: 8000 }).toBeGreaterThan(1)
    }
    await expectMovement(await position())
    const b = await position()
    await tab.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
    await home.locator('#venue-pin[data-person]').waitFor()
    expect(await home.locator('#venue-pin').innerText()).toBe(names[0])
    // A WebGL readback submitted before hover can still land on the next frame.
    await tab.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const stopped = await position()
    await tab.waitForTimeout(320)
    expect(await position()).toEqual(stopped)
    await tab.mouse.move(15, 15)
    await expectMovement(stopped)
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
        const field = await map.locator(':scope > canvas.park-ground').boundingBox()
        expect(field.x).toBeLessThan(0)
        expect(field.y).toBeLessThan(0)
        expect(field.x + field.width).toBeGreaterThan(width)
        expect(field.y + field.height).toBeGreaterThan(height)
      }
    }
    // The directory can shrink independently of the preloaded room.
    // Simulate a change while the app is in the background.
    await tab.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value:true, configurable:true })
      document.dispatchEvent(new Event('visibilitychange'))
      ;(window as any).visitors = (window as any).visitors.slice(0, 1)
      Reflect.deleteProperty(document, 'hidden')
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await expect.poll(() => map.locator('[data-walker]').evaluateAll((els: HTMLElement[]) =>
      els.map(el => el.dataset.walker).sort())).toEqual(['成员0的数字分身','成员1的数字分身'])
    expect(await home.isVisible()).toBe(true)
    expect(await tab.evaluate(() => (window as any).requests)).not.toContain('enter-venue')
    expect(errors).toEqual([])
  } finally {
    await browser.close()
  }
}, 90000)

it('keeps the original park pixels registered during office flights, nested zoom and theme changes', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  // Drive the real map and camera clock without allocating a room or waiting for the roster.
  const bundle = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import {createVenueHome} from './packages/digital-efund/src/venue-home'
      import day from './packages/digital-efund/assets/venues/park-base-light.webp'
      import night from './packages/digital-efund/assets/venues/park-base-dark.webp'
      import {flightDuration} from './packages/digital-efund/src/venue-flight'
      window.reference = { day, night }
      window.flightDuration = flightDuration
      window.parks = []
      window.layersDecoded = []
      const decode = window.createImageBitmap.bind(window)
      window.createImageBitmap = async (...args) => {
        const bitmap = await decode(...args)
        if (bitmap.width === 3560) window.parks.push(bitmap)
        if (bitmap.width === 1200 || bitmap.width === 2000) window.layersDecoded.push(bitmap)
        return bitmap
      }
      const teardown = new AbortController()
      window.destroyOffice = () => teardown.abort()
      const home = createVenueHome(matchMedia('(prefers-reduced-motion: reduce)'), teardown.signal, {})
      home.connect(async () => true)
      home.show('office')
      window.home = home
    ` },
    write: false, bundle: true, format: 'iife',
    loader: { '.webp': 'dataurl', '.png': 'dataurl', '.webm': 'dataurl', '.svg': 'text', '.css': 'text' },
  })
  const browser = await pw.chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
  try {
    const tab = await browser.newPage({ offline: true, viewport: { width: 1100, height: 900 }, reducedMotion: 'no-preference' })
    const errors: string[] = []
    tab.on('pageerror', (error: Error) => errors.push(error.message))
    await tab.setContent('<iframe style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>')
    const frame = tab.frames()[1]!
    await frame.setContent('<main><canvas id="view" data-ready tabindex="0"></canvas></main>')
    await frame.addScriptTag({ content: bundle.outputFiles[0]!.text })
    for (const scale of [1, .828 ** 4]) {
      await tab.locator('iframe').evaluate((el: HTMLElement, k: number) => { el.style.transform = 'scale(' + k + ')' }, scale)
      await frame.evaluate(async (dark: boolean) => {
        const home = (window as any).home
        const map = document.getElementById('community-map')!
        const ground = map.querySelector<HTMLCanvasElement>('canvas.park-ground')!
        const sample = document.createElement('canvas')
        sample.width = sample.height = 8
        const ctx = sample.getContext('2d', { willReadFrequently: true })!
        const source = new Image()
        source.src = (window as any).reference[dark ? 'night' : 'day']
        await source.decode()
        function covered() {
          const rect = ground.getBoundingClientRect()
          return !ground.hidden && rect.left < 0 && rect.top < 0 && rect.right > innerWidth && rect.bottom > innerHeight
        }
        function pixels() {
          const full = map.getBoundingClientRect(), crop = ground.getBoundingClientRect()
          const decoded: ImageBitmap[] = (window as any).layersDecoded
          if (decoded.length < 9 || decoded.some(image => image.width > 0) ||
            map.querySelectorAll('.venue-layer > canvas').length !== 9)
            throw Error('Layer bitmap was not transferred and closed')
          if ((window as any).parks.filter((image: ImageBitmap) => image.width > 0).length !== 1)
            throw Error('Expected exactly one live park bitmap')
          if (ground.width * ground.height >= source.naturalWidth * source.naturalHeight / 2 ||
            Math.abs(crop.width / full.width * source.naturalWidth - ground.width) > .1 ||
            Math.abs(crop.height / full.height * source.naturalHeight - ground.height) > .1)
            throw Error('Unexpected map crop density')
          const left = Math.round((crop.left - full.left) / full.width * source.naturalWidth)
          const top = Math.round((crop.top - full.top) / full.height * source.naturalHeight)
          for (const x of [0, ground.width - 8]) for (const y of [0, ground.height - 8]) {
            ctx.drawImage(source, left + x, top + y, 8, 8, 0, 0, 8, 8)
            const ref = ctx.getImageData(0, 0, 8, 8).data
            const patch = ground.getContext('2d')!.getImageData(x, y, 8, 8).data
            if (!ref.every((v,i) => v === patch[i])) throw Error('Map crop changed the source pixels')
          }
        }
        await home.decodeMap()
        const office = map.querySelector<HTMLButtonElement>('button[data-venue=office]')!
        office.focus({ preventScroll: true })
        document.documentElement.dataset.odysseyTheme = dark ? 'dark' : 'light'
        await Promise.resolve()
        if (!covered()) throw Error('Blank map during a theme change')
        await home.decodeMap()
        if (document.activeElement !== office) throw Error('Theme change stole office focus')
        pixels()
        for (const returning of [false, true]) {
          if (returning) {
            home.show('office', true)
            await home.decodeMap()
          } else {
            office.click()
            await Promise.resolve()
          }
          const layers = Array.from(map.querySelectorAll<HTMLCanvasElement>('.venue-layer > canvas'))
          const dialog = document.getElementById('venue-home')!
          const duration = (window as any).flightDuration[returning ? 'return' : 'enter']
          if (!returning && duration > 750) throw Error('Entry exceeds the post-render time budget')
          // A slow initial render must never advance the dissolve or
          // suppress the one real frame required before the clock starts.
          const first = home.arrival(performance.now() + 1500)
          if (!first || first.covered || (!returning && dialog.style.opacity !== '1'))
            throw Error('Flight started before the first presentation')
          home.presented()
          const start = Math.ceil(performance.now())
          for (let i = 0; i <= 100; i++) {
            const arrival = home.arrival(start + duration * i / 100)
            await Promise.resolve()
            if (i < 100 && !arrival) throw Error('Missing office flight')
            if (arrival && arrival.covered !== (!returning && dialog.style.opacity === '1'))
              throw Error('Skipped a visible room frame')
            if (i === 100 && arrival) throw Error('Flight did not finish on time')
            if (!returning && i === 0 && (window as any).parks.some((image: ImageBitmap) => image.width > 0))
              throw Error('The initial office crop covers the entire flight but retained its source')
            if (!returning && i === 35 && map.querySelector('[data-venue=mcdonalds] .venue-layer > canvas'))
              throw Error('Offscreen restaurant was retained until the map faded')
            if ((returning || i < 39) && !covered()) throw Error('Map edge exposed at step ' + i)
          }
          if (!returning && layers.some(layer => layer.isConnected || layer.width !== 1 || layer.height !== 1))
            throw Error('Layer buffer retained in the office')
          if (!returning && (ground.width !== 1 || ground.height !== 1)) throw Error('Map buffer retained in the office')
          if (!returning && (window as any).parks.some((image: ImageBitmap) => image.width > 0))
            throw Error('Park bitmap was not closed on entry')
        }
        pixels()
      }, scale < 1)
    }
    // Even after a lost 2D surface the facade remains in its registered
    // slot, and a real pointer click still reaches the office underneath.
    await tab.locator('iframe').evaluate((el: HTMLElement) => { el.style.transform = 'none' })
    const office = frame.locator('#community-map button[data-venue=office]')
    await office.locator('[data-preview] > canvas').dispatchEvent('contextlost')
    await office.locator('[data-preview] > img').waitFor()
    expect(await office.locator('[data-preview] > img').evaluate((image: HTMLImageElement) =>
      [image.naturalWidth, image.naturalHeight])).toEqual([1200, 1000])
    await office.click()
    await frame.locator('#venue-home[data-entering]').waitFor()
    const start = await frame.evaluate(() => {
      const { home } = window as any
      home.presented()
      const now = performance.now()
      home.arrival(now + 75)
      return now
    })
    // Resize after the full bitmap has already been closed. A theme
    // replacement must cover this new aspect ratio through the dissolve.
    await tab.setViewportSize({ width: 1480, height: 720 })
    await frame.waitForFunction(() => !!document.getElementById('community-map')!.style.scale)
    await frame.evaluate(async (now: number) => {
      const { home, destroyOffice } = window as any
      const map = document.getElementById('community-map')!
      const covered = () => {
        const r = map.querySelector('.park-ground')!.getBoundingClientRect()
        if (r.left > 0 || r.top > 0 || r.right < innerWidth || r.bottom < innerHeight)
          throw Error('Exposed map edge during resize or theme change')
      }
      covered()
      document.documentElement.dataset.odysseyTheme = 'light'
      await Promise.resolve()
      await home.decodeMap()
      home.arrival(now + (window as any).flightDuration.enter * .24)
      await Promise.resolve()
      covered()
      home.arrival(now + (window as any).flightDuration.enter + 10)
      home.show('office', true)
      await home.decodeMap()
      home.presented()
      home.arrival(performance.now() + (window as any).flightDuration.return + 10)
      await Promise.resolve()
      if (map.style.scale || map.querySelectorAll('.venue-layer > canvas').length !== 9)
        throw Error('The updated map was not restored on return')
      covered()
      home.close()
      home.close()
      if (map.querySelector('.venue-layer > *')) throw Error('Map layers were retained after closing')
      destroyOffice()
      home.show('office')
      home.close()
    }, start)
    expect(await frame.locator('#venue-home').count()).toBe(0)
    expect(errors).toEqual([])
  } finally { await browser.close() }
}, 20000)
