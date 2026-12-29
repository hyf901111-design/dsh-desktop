import { expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { officeFixture } from './digital-office-fixture'

const pageShell = `<!doctype html><html data-odyssey-theme="dark"><head>
<style>body{margin:0;background:#262626;color:#eee}
header {display:flex;height:50px;align-items:center;color-scheme:dark;--af-muted:#d0d0d0}
main {width:calc(100vw - 350px);height:762px;display:flex}
aside {width:350px;position:fixed;right:0;top:0}
aside section {display:flex;height:812px}</style></head>
<body data-app-factory-chat-session="test-theater"><header></header><main></main><aside id="odyssey-right-workspace-panel">
<section data-research-conversation-panel data-research-active="true"></section></aside>
</body></html>`
const boot = `
import {mountDigitalOffice} from './src/preload/app-factory/digital-office'
window.attach=(pages)=>mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
})
`

it('projects only local media inside the installed sandbox, seats the owner and preserves the open conversation', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const f = officeFixture([], undefined, undefined, true)
  const send = f.account.messagingRequest.bind(f.account)
  f.account.messagingRequest = async (path, init) => {
    // This rehearsal has one auditorium. Multi-org choices are exercised
    // in the venue browser test with a server-confirmed organization.
    if (path === '/directory') {
      const directory = await (await send(path, init)).json()
      directory.organizations = directory.organizations.slice(0, 1)
      return Response.json(directory)
    }
    if (path !== '/digital-office/notices') return send(path, init)
    return Response.json({ items: [{
      id: 8, title: '午间放映', body: '今天在方达剧院见。', organization: '演练', publishedAt: 1800000000, updatedAt: 1800000000,
    }], before: null })
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  // Leave room under the embedded document for native Chromium toolbar
  // geometry. Otherwise a bottom-row click can land below a macOS OOPIF.
  const tab = await browser.newPage({ viewport: { width: 1320, height: 922 }, reducedMotion: 'reduce' })
  const scene = tab.frameLocator('[data-digital-office="scene"]'),
    side = tab.frameLocator('[data-digital-office="conversation"]')
  const shots = async (s: string) => {
    if (process.env.OFFICE_SHOTS)
      await tab.screenshot({
        clip: { x: 0, y: 0, width: 1320, height: 812 },
        path: resolve(process.env.OFFICE_SHOTS, 'cinema-' + s + '.png'),
      })
  }
  const errors: string[] = []
  tab.on('pageerror', (e: Error) => errors.push(e.message))
  tab.on('console', (m: any) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 151))
  })
  tab.setDefaultTimeout(18000)
  try {
    await tab.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: pageShell })
        : (errors.push('unexpected request'), r.abort()),
    )
    await tab.exposeFunction('officeRequest', async (data: object) => {
      const reply = await f.request(data)
      const agents = reply.body.agents
      if (!Array.isArray(agents)) return reply
      // Old cached floor labels must never create a second auditorium.
      const colleague = agents.find((agent) => !agent.mine)
      const people = agents.map((agent) => ({ ...agent, floor: agent === colleague ? 1 : 3 }))
      return { ...reply, body: { ...reply.body, agents: people } }
    })
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: unknown) => {
      ;(window as any).attach(pages)
    }, pages)
    const view = scene.locator('#view')
    await scene.locator('#view[data-ready]').waitFor()
    const home = scene.locator('#venue-home[open]')
    const back = scene.getByRole('button', { name: '返回小镇' })
    const enter = home.getByRole('button', { name: '进入数字富凯', exact:true })
    const log = side.getByRole('log', { name:'聊天记录' })
    await log.waitFor()
    expect(await side.locator('input,textarea,select,button').count()).toBe(0)
    const chosen = () => home.getAttribute('data-selected')
    const checkBuilding = async (name:string) => {
      const building = home.getByRole('button',{name:'进入' + name,exact:true})
      await building.hover()
      expect(await building.getAttribute('data-lit')).toBe('')
      expect(await home.locator('#venue-pin').innerText()).toBe(name)
      expect(await home.locator('button[data-lit]').count()).toBe(1)
      const roofs = await home.locator('.venue-roof').evaluateAll((images: HTMLImageElement[]) =>
        images.map(img => [img.parentElement!.hasAttribute('data-lit'), getComputedStyle(img).opacity,
          getComputedStyle(img.previousElementSibling!).opacity]))
      expect(roofs.filter(([lit]:boolean[])=>lit)).toEqual([[true,'0','1']])
      expect(roofs.filter(([lit]:boolean[])=>!lit)).toEqual(Array(3).fill([false,'1','1']))
    }
    const persisted = () => tab.evaluate(() => localStorage.getItem('ework.digital-efund.venue'))
    const current = async (title: string) => {
      await expect.poll(() => tab.locator('[data-digital-office="scene"]').getAttribute('title'), { timeout: 6000 })
        .toBe('易方达小镇 · ' + (title === '易方达小镇' ? '选择场景' : title))
      // The frame title changes before the map has decoded its tiles and
      // re-enabled keyboard input, even when reduced motion is enabled.
      if (title === '易方达小镇') await scene.locator('#venue-home[open]:not([aria-busy])').waitFor()
    }
    await home.waitFor()
    expect(await scene.locator('main').getAttribute('inert')).not.toBeNull()
    await current('易方达小镇')
    expect(await chosen()).toBe('office')
    expect(await home.locator('button[data-venue]').count()).toBe(4)
    expect(await home.getByRole('button', { name: '公告栏' }).count()).toBe(1)
    expect(await home.locator('#venue-pin').isVisible()).toBe(false)
    await home.locator('#community-map img').evaluateAll(async (images: HTMLImageElement[]) =>
      Promise.all(images.map((img) => img.decode())))
    expect(await back.isVisible()).toBe(false)
    await shots('home')
    await home.getByRole('button', { name: '公告栏' }).click()
    const notices = scene.getByRole('dialog', { name: '小镇公告栏' })
    await notices.getByText('午间放映', { exact: true }).waitFor()
    await shots('board')
    await notices.getByRole('button', { name: '返回小镇' }).click()
    await notices.waitFor({state:'hidden'})
    expect(await chosen()).toBe('office')
    expect(f.delivered).toEqual([])
    await checkBuilding('数字富凯')
    await checkBuilding('餐厅')
    await checkBuilding('图书馆')
    await shots('home-library')
    await checkBuilding('方达剧院')
    expect(await chosen()).toBe('office')
    await shots('home-theater')
    // The selector uses the current client theme even before the first
    // visit. Neither a theme change nor a preview persists a selection.
    const image = scene.locator('img[data-preview=theater]')
    // Blob URLs have the same length for day and night. Compare decoded
    // pixels so a new URL for the same image cannot satisfy the theme check.
    const artPixels = () =>
      image.evaluate(async (el: HTMLImageElement) => {
        await el.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64
        const context = canvas.getContext('2d')!
        context.drawImage(el, 0, 0, 64, 64)
        const pixels = context.getImageData(0, 0, 64, 64).data
        if (!pixels.some((value, index) => index % 4 === 3 && value > 0)) throw Error('Theater preview is blank')
        return canvas.toDataURL()
      })
    const dark = await artPixels()
    const setTheme = async (theme: string) => {
      await tab.evaluate((value: string) => {
        document.documentElement.dataset.odysseyTheme = value
      }, theme)
      await scene.locator('html[data-odyssey-theme="' + theme + '"]').waitFor()
      await side.locator('html[data-odyssey-theme="' + theme + '"]').waitFor()
      expect(await chosen()).toBe('office')
    }
    await setTheme('light')
    expect(await artPixels()).not.toBe(dark)
    await shots('home-day')
    await setTheme('dark')
    expect(await artPixels()).toBe(dark)
    expect(await persisted()).toBeNull()
    expect(await view.getAttribute('data-venue')).toBe('office')
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await expect.poll(() => home.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(false)
    // A slow first 3D frame can occupy the whole transition between Playwright
    // polls. Observe both edges in the scene before sending the pointer event.
    const transition = await home.evaluateHandle((dialog: HTMLElement) => {
      const changes: (string | null)[] = []
      const observer = new MutationObserver(records => {
        for (const record of records) changes.push(record.oldValue)
      })
      observer.observe(dialog, { attributeFilter: ['data-entering'], attributeOldValue: true })
      return { observer, changes }
    })
    await enter.click()
    await home.waitFor({state:'hidden'})
    expect(await transition.evaluate(({ observer, changes }: { observer: MutationObserver; changes: (string | null)[] }) => {
      observer.disconnect()
      return changes
    })).toEqual([null, ''])
    await transition.dispose()
    await current('数字富凯')
    const owner = scene.locator('#owner-mark')
    await owner.waitFor()
    const framed = await owner.evaluate((el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      return { x:(rect.left+rect.width/2)/innerWidth, y:rect.bottom/innerHeight }
    })
    expect(Math.abs(framed.x-.5)).toBeLessThan(.15)
    expect(Math.abs(framed.y-.45)).toBeLessThan(.16)
    await shots('owner-arrival')
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    expect(await scene.locator('main').getAttribute('inert')).toBeNull()
    await scene.locator('#speaker-avatar svg[data-figure]').waitFor()
    const original = await view.elementHandle()
    const go = async (name: string, id: string) => {
      await back.click()
      await home.waitFor()
      await home.getByRole('button',{name:'进入' + name, exact:true}).click()
      await home.waitFor({state:'hidden'})
      await scene.locator('#view[data-venue="' + id + '"]').waitFor()
      await current(name)
      expect(await view.evaluate((el: Element, prior: Element) => el === prior, original)).toBe(true)
    }
    const draft = scene.locator('#message')
    await draft.fill('离线验片草稿')
    await back.click()
    await current('易方达小镇')
    const box = await home.boundingBox()
    // Camera movement stays in the map, without changing drafts or focus.
    const ground = home.locator('#community-map')
    const footprint = await ground.boundingBox()
    await log.focus()
    await tab.mouse.move(box.x + box.width/2,box.y + box.height/2)
    await tab.mouse.wheel(0,-120)
    await expect.poll(async ()=>(await ground.boundingBox()).width).toBeGreaterThan(footprint.width)
    expect(await chosen()).toBe('office')
    expect(await log.evaluate((el: Element) => el === document.activeElement)).toBe(true)
    await tab.mouse.wheel(0,120)
    await expect.poll(async ()=>Math.abs((await ground.boundingBox()).width-footprint.width)).toBeLessThan(1)
    const drag = async (from:number,to:number) => {
      await tab.mouse.move(box.x + from*box.width,box.y+from*box.height)
      await tab.mouse.down()
      await tab.mouse.move(box.x + to*box.width,box.y+to*box.height,{steps:8})
      await tab.mouse.up()
    }
    await drag(.63,.4)
    expect((await ground.boundingBox()).x).toBeLessThan(footprint.x-50)
    expect((await ground.boundingBox()).y).toBeLessThan(footprint.y-50)
    expect(await chosen()).toBe('office')
    await drag(.4,.63)
    expect(await chosen()).toBe('office')
    await tab.keyboard.press('ArrowRight')
    expect(await chosen()).toBe('theater')
    expect(await home.locator('#venue-pin').innerText()).toBe('方达剧院')
    expect(await persisted()).toBe('office')
    expect(await side.locator('#empty .team-faces svg').count()).toBe(3)
    expect(await side.locator('#room-feed').innerText()).toBe('')
    await tab.keyboard.press('Enter')
    await current('方达剧院')
    await side.locator('#empty').getByText('直接发消息，或用 @ 指定分身').waitFor()
    expect(await side.locator('#empty .team-faces svg').count()).toBe(3)
    expect(await persisted()).toBe('theater')
    await expect.poll(()=>draft.inputValue()).toBe('')
    await draft.fill('只在剧院保留的草稿')
    expect(await view.evaluate((el: Element, prior: Element) => el === prior, original)).toBe(true)
    expect(await tab.locator('[data-digital-office=scene]').getAttribute('sandbox')).toBe('allow-scripts')
    expect(await scene.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')).toContain(
      'media-src blob:',
    )
    expect(
      await side.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'),
    ).not.toContain('media-src blob:')
    const marker = scene.locator('#owner-mark')
    await marker.waitFor()
    expect(await marker.textContent().then((text:string) => text.trim())).toBe('')
    expect(await marker.evaluate((el:HTMLElement) => getComputedStyle(el).pointerEvents)).toBe('none')
    expect(await scene.locator('#my-ticket').count()).toBe(0)
    await shots('house')
    const lamp = scene.locator('#house-light')
    expect(await lamp.getAttribute('aria-label')).toBe('关灯')
    expect(await scene.locator('#wide-now').evaluate((el:HTMLElement) => {
      const [r,g,b] = getComputedStyle(el).color.match(/\d+/g)!.map(Number)
      return b! > g! && g! > r!
    })).toBe(true)
    await lamp.click()
    expect(await lamp.getAttribute('aria-label')).toBe('开灯')
    expect(await lamp.getAttribute('aria-pressed')).toBe('true')
    await tab.waitForTimeout(1100)
    await shots('house-dark')
    const level = scene.locator('#scene-floors')
    expect(await level.count()).toBe(0)
    const face = await scene.locator('#speaker-avatar svg').getAttribute('data-figure')
    const follow = scene.getByRole('button', { name: '跟随我的分身' })
    await follow.click()
    await marker.waitFor()
    expect(await scene.locator('#speaker-avatar svg').getAttribute('data-figure')).toBe(face)
    expect(await follow.getAttribute('aria-pressed')).toBe('true')
    await expect.poll(async () => marker.evaluate((el: HTMLElement) => {
      const rect = el.getBoundingClientRect()
      return Math.abs((rect.left + rect.width / 2) / el.ownerDocument.defaultView!.innerWidth - .5)
    })).toBeLessThan(.06)
    await shots('owner-follow')
    await scene.locator('#chairs').click()
    await marker.waitFor()
    expect(await scene.locator('[data-seat]:disabled').count()).toBe(3)
    expect(await scene.locator('[data-seat]:enabled').count()).toBe(51)
    await scene.locator('[data-seat="cinema-2-4"]').click()
    await scene.locator('#view[data-walking][data-projection=overview]').waitFor()
    expect(await scene.locator('#speaker-avatar svg').getAttribute('data-figure')).toBe(face)
    expect(await follow.getAttribute('aria-pressed')).toBe('true')
    await scene.locator('#view[data-projection=inside][data-seat=cinema-2-4]').waitFor({ timeout: 60000 })
    expect(await lamp.getAttribute('aria-label')).toBe('开灯')
    await shots('seat-dark')
    await lamp.click()
    expect(await lamp.getAttribute('aria-label')).toBe('关灯')
    expect(await scene.locator('#speaker-avatar').getAttribute('aria-pressed')).toBe('false')
    expect(await draft.inputValue()).toBe('只在剧院保留的草稿')
    expect(await marker.isVisible()).toBe(false)
    expect(await scene.locator('#dock').isVisible()).toBe(false)
    // Compare the projected mark against the client sidebar asset, including
    // the ODYSSEY line. Nothing else may be drawn in the screen's safe area.
    const logo = 'data:image/svg+xml;base64,' + (await readFile('build/sherlock-logo.svg')).toString('base64')
    const expectStandby = async () => {
      await view.hover()
      expect(await scene.locator('#cinema-hint').isVisible()).toBe(false)
      const match = await tab.evaluate(
        async ([url, logo]: [string, string]) => {
          const frame = new Image(),
            mark = new Image()
          frame.src = url
          mark.src = logo
          await Promise.all([frame.decode(), mark.decode()])
          const w = frame.width,
            h = frame.height
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')!
          ctx.drawImage(frame, 0, 0)
          const pixels = ctx.getImageData(0, 0, w, h).data
          // Preserve the source viewBox, including its transparent bottom
          // margin. Threshold the linear-light antialiasing in sRGB.
          const white = (i: number) => pixels[i]! > 183
          let left = w
          for (let y = Math.round(h * 0.29); y < h * 0.67; y++) {
            for (let x = Math.round(w * 0.15); x < left; x++) if (white(4 * (y * w + x))) left = x
          }
          const width = w - 2 * left
          if (width < 0.14 * w || width > 0.24 * w) return 0
          const height = (width * mark.height) / mark.width
          ctx.clearRect(0, 0, w, h)
          ctx.drawImage(mark, (w - width) / 2, h * 0.481 - height / 2, width, height)
          const mask = ctx.getImageData(0, 0, w, h).data
          let union = 0,
            overlap = 0
          for (let y = Math.round(h * 0.29); y < h * 0.67; y++) {
            for (let x = Math.round(w * 0.15); x < w * 0.85; x++) {
              const i = 4 * (y * w + x)
              const inside = mask[i + 3]! > 128,
                lit = white(i)
              if (inside || lit) union++
              if (inside && lit) overlap++
            }
          }
          return overlap / union
        },
        ['data:image/png;base64,' + (await view.screenshot()).toString('base64'), logo],
      )
      expect(match).toBeGreaterThan(0.9)
    }
    await expectStandby()
    await shots('watch')
    await scene.getByRole('button', {name:'上台放映'}).click()
    const upload = tab.waitForEvent('filechooser')
    await scene.locator('#add-film').click()
    const chooser = await upload
    // Generate a silent clip entirely in memory. Block every external request.
    const bytes = await tab.evaluate(async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 240
      canvas.height = 135
      const pen = canvas.getContext('2d')!
      pen.fillStyle = '#fc8e44'
      pen.fillRect(0, 0, canvas.width, canvas.height)
      const stream = canvas.captureStream(15)
      const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' })
      const data: Blob[] = []
      recorder.ondataavailable = (e) => data.push(e.data)
      const stopped = new Promise<void>((res) => (recorder.onstop = () => res()))
      recorder.start()
      for (let i = 0; i < 20; i++) {
        pen.fillStyle = i % 2 ? '#319cff' : '#fc8e44'
        pen.fillRect(0, 0, 240, 135)
        await new Promise((res) => setTimeout(res, 75))
      }
      recorder.stop()
      await stopped
      stream.getTracks().forEach((t) => t.stop())
      return Array.from(new Uint8Array(await new Blob(data).arrayBuffer()))
    })
    await chooser.setFiles(
      process.env.OFFICE_FILM || { name: '验片.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) },
    )
    await scene.locator('#cinema[data-loaded]').waitFor()
    expect(await lamp.getAttribute('aria-pressed')).toBe('false')
    await lamp.click()
    expect(await lamp.getAttribute('aria-pressed')).toBe('true')
    const booth = scene.locator('#lectern-panel')
    await scene.locator('#view[data-presenter][data-projection=inside]').waitFor()
    expect(await booth.locator('#transport').isVisible()).toBe(true)
    await shots('film-desk')
    if (!process.env.OFFICE_FILM) {
      // Pause as soon as the first frame is ready. Both colours in this
      // clip are saturated. An uninitialised video texture is solid black.
      await view.press('Space')
      await scene.locator('#cinema[data-loaded]:not([data-playing])').waitFor()
      const saturated = await tab.evaluate(async (url: string) => {
        const image = new Image()
        image.src = url
        await image.decode()
        const ctx = document.createElement('canvas').getContext('2d')!
        ctx.drawImage(image, Math.floor(image.width / 2), Math.floor(image.height / 2), 1, 1, 0, 0, 1, 1)
        const [r, , b] = ctx.getImageData(0, 0, 1, 1).data
        return Math.abs(r! - b!) > 120
      }, 'data:image/png;base64,' + (await scene.locator('#confidence').screenshot()).toString('base64'))
      expect(saturated).toBe(true)
      await view.press('Space')
    }
    await shots('project')
    await scene.locator('#film-sound').click()
    await expect
      .poll(() => scene.locator('#film-sound').getAttribute('aria-label'), { timeout: 4200 })
      .toBe('取消静音')
    // The sliders must retain native adjustments without trapping the
    // play shortcut or leaving the controls permanently over the image.
    const seek = scene.locator('#film-seek')
    await seek.press('Home')
    if (await scene.locator('#cinema[data-playing]').count()) await scene.locator('#film-play').click()
    await scene.locator('#cinema:not([data-playing])').waitFor()
    const volume = scene.locator('#film-volume')
    await volume.fill('0.46')
    await volume.press('ArrowRight')
    expect(await volume.inputValue()).toBe('0.47')
    await volume.press('Space')
    await scene.locator('#cinema[data-playing]').waitFor()
    await scene.locator('#view:focus').waitFor()
    await seek.click({ position: { x: 5, y: 5 } })
    await scene.locator('#view:focus').waitFor()
    const previewSeat = scene.getByRole('button', { name: '入座预览' })
    expect(await previewSeat.innerText()).toBe('预览')
    await previewSeat.click()
    await scene.locator('#view[data-projection=inside][data-seat=cinema-2-4]').waitFor()
    expect(await booth.isVisible()).toBe(false)
    await back.click()
    await current('易方达小镇')
    expect(await chosen()).toBe('theater')
    expect(await scene.locator('#cinema[data-playing]').count()).toBe(0)
    await home.locator('button[data-venue=library]').focus()
    expect(await chosen()).toBe('library')
    await tab.keyboard.press('Escape')
    await current('方达剧院')
    expect(await scene.locator('#film-play').getAttribute('aria-label')).toBe('播放')
    expect(await view.getAttribute('data-seat')).toBe('cinema-2-4')
    await go('餐厅', 'mcdonalds')
    expect(await scene.locator('#cinema').isVisible()).toBe(false)
    await go('方达剧院', 'theater')
    expect(await scene.locator('#film-play').getAttribute('aria-label')).toBe('播放')
    expect(await view.getAttribute('data-seat')).toBe('cinema-2-4')
    await scene.locator('#watch').click()
    await scene.locator('#view[data-projection=inside]').waitFor()
    await tab.keyboard.press('Escape')
    await scene.locator('#view[data-projection=overview]').waitFor()
    await marker.waitFor()
    // The film is projected at display resolution over a lower resolution
    // depth buffer. Every interior column of a solid frame must be continuous
    // at the steep overview angle. Exceed the render target pixel budget.
    await tab.setViewportSize({ width: 2280, height: 922 })
    const swatch = await tab.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 160
      canvas.height = 90
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#00ff00'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      return canvas.toDataURL().split(',')[1]
    })
    await scene.locator('#film-input').setInputFiles({
      name: '试映.png',
      mimeType: 'image/png',
      buffer: Buffer.from(swatch, 'base64'),
    })
    await scene.locator('#cinema[data-loaded] #transport[hidden]').waitFor({ state: 'attached' })
    const coverage = await tab.evaluate(
      async (url: string) => {
        const frame = new Image()
        frame.src = url
        await frame.decode()
        const canvas = document.createElement('canvas')
        const w = (canvas.width = frame.width)
        const h = (canvas.height = frame.height)
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(frame, 0, 0)
        const data = ctx.getImageData(0, 0, w, h).data
        let solid = 0,
          total = 0
        for (let x = 0; x < w; x += 8) {
          let first = h,
            last = -1,
            count = 0
          for (let y = 0; y < h; y++) {
            const i = 4 * (y * w + x)
            if (data[i]! > 12 || data[i + 1]! < 240 || data[i + 2]! > 12) continue
            if (!count) first = y
            last = y
            count++
          }
          if (last - first < h * 0.08) continue
          total += last - first + 1
          solid += count
        }
        return total ? solid / total : 0
      },
      'data:image/png;base64,' + (await view.screenshot()).toString('base64'),
    )
    await shots('overview-frame')
    expect(coverage).toBeGreaterThan(0.995)
    await tab.setViewportSize({ width: 1320, height: 922 })
    await scene.getByRole('button', {name:'回讲台'}).click()
    await scene.locator('#view[data-presenter]').waitFor()
    if (!(await scene.locator('#film-list').isVisible())) await scene.locator('#present-media').click()
    await scene.locator('#clear-films').click()
    await scene.locator('#film-list .dismiss').click()
    // The preview can change viewpoint freely. Returning must give the
    // actual avatar its original chair and make the lectern available again.
    await scene.locator('#speaker-seat').click()
    await scene.locator('#view[data-projection=inside]').waitFor()
    await scene.locator('#chairs').click()
    await scene.locator('button[data-seat]:enabled:not([aria-pressed=true])').last().click()
    await scene.locator('#view[data-projection=inside]:not([data-seat=cinema-2-4])').waitFor()
    await scene.locator('#leave-lectern').click()
    await scene.locator('#view[data-seat=cinema-2-4][data-projection=inside]:not([data-walking])').waitFor()
    expect(await scene.locator('#leave-lectern').isVisible()).toBe(false)
    expect(await scene.locator('#present-media').innerText()).not.toBe('回讲台')
    await shots('returned-seat')
    await expectStandby()
    await go('数字富凯', 'office')
    await expect.poll(()=>draft.inputValue()).toBe('离线验片草稿')
    await back.click()
    await current('易方达小镇')
    await tab.keyboard.press('ArrowRight')
    expect(await chosen()).toBe('theater')
    // There is no second way to enter a room from the chat log.
    await log.focus()
    expect(await home.isVisible()).toBe(true)
    // Click any building directly, regardless of previous keyboard focus.
    await enter.click()
    await home.waitFor({state:'hidden'})
    await current('数字富凯')
    expect(await persisted()).toBe('office')
    expect(await draft.inputValue()).toBe('离线验片草稿')
    await side.locator('#empty').getByText('想让大家一起做什么？').waitFor()
    expect(await side.locator('#room-feed').innerText()).toBe('')
    expect(f.delivered).toHaveLength(0)
    expect(errors).toEqual([])
  } catch (err) {
    await shots('error')
    console.error(
      errors,
      await scene
        .locator('#film-error')
        .textContent({ timeout: 1300 })
        .catch(() => ''),
    )
    throw err
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 155000)
