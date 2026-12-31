import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { officeFixture } from './digital-office-fixture'
import { shell } from './digital-office-library-fixture'

// The desktop owns the client. Reaching Home must dispose the old scene,
// and the normal app launcher must be able to create a fresh one at any depth.
const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { mountTownComputers } from './src/preload/app-factory/town-computer'
const rail = document.querySelector('header')
rail.dataset.dshSidebarRoot = ''
const center = document.querySelector('main')
center.className = 'pI_x6G_centerCol'
center.dataset.pane = 'conversation'
const root = document.createElement('div')
root.id = 'root'
root.style.background = '#30343a'
const frame = document.createElement('div')
frame.dataset.dshFrame = ''
rail.before(root)
root.append(frame)
frame.append(rail, center)
// Like WorkspaceSurfaceHost, the town lives outside the transformed root.
const pane = document.createElement('section')
pane.dataset.workspaceSurface = 'app-factory'
pane.style.cssText = 'display:flex;position:fixed;top:48px;left:0;width:calc(100vw - 340px);height:750px'
document.body.append(pane)
const home = document.createElement('div')
window.flights = 0
window.approaches = 0
new MutationObserver(() => {
  const photo = document.querySelector('#town-computer-approach canvas')
  if (photo && !photo.dataset.moving && photo.getAnimations().length) {
    photo.dataset.moving = 'true'
    window.approaches++
  }
}).observe(document.body, {subtree:true, childList:true})
// Count an actual preview replacing the larger desk photo, not the presence
// of the shared canvas, which also provides the reduced-motion still.
const transfer = ImageBitmapRenderingContext.prototype.transferFromImageBitmap
ImageBitmapRenderingContext.prototype.transferFromImageBitmap = function (frame) {
  const film = this.canvas
  if (frame && frame.width <= 1024 && film.parentElement?.id === 'town-computer-film' &&
      film.getAnimations().length && !film.dataset.playing) {
    film.dataset.playing = 'true'
    window.flights++
  }
  return transfer.call(this, frame)
}
home.className = 'wSkVaW_root'
home.dataset.odysseyPage = 'home'
home.innerHTML = '<button id="launch-town"><svg width="20" height="20"><circle cx="10" cy="10" r="8"/></svg><span>易方达小镇</span></button><textarea></textarea>'
let office, pages
function open() {
  if (document.documentElement.hasAttribute('data-town-pulling') &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches)
    window.earlyPull = !!document.querySelector('#town-computer-film canvas')?.getAnimations().length
  const previous = pane.querySelector('iframe[data-digital-office=scene]')
  office?.dispose()
  document.body.dataset.workspaceSurface = 'app-factory'
  center.replaceChildren()
  pane.style.display = 'flex'
  const opening = document.createElement('div')
  opening.dataset.townOpening = ''
  pane.replaceChildren(opening)
  office = mountDigitalOffice(pane,pages,()=>true,window.officeRequest,undefined,
    { topbar:rail, mount:()=>({theme(){},dispose(){}}) },undefined,undefined,computers)
  if (window.emptyFrame && document.body.moveBefore)
    window.reusedEmpty = window.emptyFrame === pane.querySelector('iframe[data-digital-office=scene]')
  if (previous && document.body.moveBefore) {
    window.reusedFrame = previous === pane.querySelector('iframe[data-digital-office=scene]')
  }
  if (pane.querySelector('[data-digital-office=scene]')?.style.opacity === '0')
    throw Error('Do not throttle the first map paint or return flight')
}
const computers = mountTownComputers(document, ()=>'reader', async () => open())
window.sharedPages = () => computers.installedPages === pages
window.urls = new Set()
const allocate = URL.createObjectURL.bind(URL)
const revoke = URL.revokeObjectURL.bind(URL)
URL.createObjectURL = blob => {
  const url = allocate(blob)
  window.urls.add(url)
  return url
}
URL.revokeObjectURL = url => {
  window.urls.delete(url)
  revoke(url)
}
home.querySelector('button').onclick = open
rail.addEventListener('sherlock:sidebar-show-home',event=>{
  event.preventDefault()
  const old = [...document.querySelectorAll('iframe[data-digital-office]')]
  office.dispose()
  window.emptyFrame = old.find(el => el.isConnected)
  window.disposed = old.length > 0 && old.every(el => el.isConnected ?
    el.parentElement.hidden && el.srcdoc === '' && !el.dataset.digitalOffice : !el.hasAttribute('srcdoc'))
  office = undefined
  delete document.body.dataset.workspaceSurface
  pane.replaceChildren()
  pane.style.display = 'none'
  center.append(home)
})
window.attach=value=>{ pages=value; open() }
`

it.each([
  { flex: false, name: 'hands assigned office and home computers to the signed-in workspace and restores one level at a time' },
  { flex: true, name: 'lets a visitor use a free office desk, return to it and release it' },
])('$name', async ({ flex }) => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const host = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text', '.svg': 'dataurl' },
    define: { 'process.env.NODE_ENV': '"production"' },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const fixture = officeFixture([], undefined, undefined, true)
  const read = fixture.account.messagingRequest.bind(fixture.account)
  const organization = { id: 'same', name: '易方达' }
  const pieces = [
    { kind: 'bench', x: 9, y: 0, turn: 0 },
    { kind: 'desk', x: 10, y: 5, turn: 0 },
  ]
  const homes = [
    {
      id: 'reader',
      owner: '演练用户',
      lot: 1,
      character: 'athena',
      level: 1,
      look: { style: 'bauhaus' },
      floor: { pieces, display: [] },
    },
  ]
  const presence = { venue: 'office', revision: 0, allowed: ['office'] }
  const seats = ['reader', 'u0', 'u1', 'u3'].map((userId, i) => ({
    userId,
    floor: 1,
    deskId: ['d7', 'd32', 'd1', 'd8'][i],
  }))
  const moves: (string | null)[] = []
  let current: string | undefined
  const free = ['d7', 'd21', 'd29']
  fixture.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/desk') {
      const command = JSON.parse(String(init.body))
      const { deskId } = command
      expect(command).toEqual({ org: 'same', area: 'main', deskId, revision: presence.revision })
      moves.push(deskId)
      if (deskId === 'd29') return Response.json({ error: '该工位已被占用' }, { status: 409 })
      current = deskId ?? undefined
      presence.revision++
      return Response.json({ ok: true })
    }
    if (path.startsWith('/digital-office/homes')) {
      if (path.includes('mine=') || path.includes('resident=')) return Response.json({ mine: true, shares: [] })
      return Response.json({ organization, organizations: [organization], homes })
    }
    if (path === '/digital-office/presence') {
      presence.venue = JSON.parse(String(init.body)).venue
      return Response.json({ venue: presence.venue, revision: ++presence.revision })
    }
    if (path === '/digital-office/notices?screen=1') return Response.json({ id: null })
    const response = await read(path, init)
    if (path !== '/directory' || !new Headers(init.headers).has('x-ework-digital-office')) return response
    return Response.json({
      ...(await response.json()),
      digitalOffice: {
        id: 'main', name: '测试办公区', organizationId: 'same', layout: 'efund-v1',
        seats: flex ? [...seats.slice(1), ...(current ? [{ ...seats[0], deskId: current }] : [])] : seats,
        ...(flex && !current && { visitors: ['reader'] }),
        presence: flex && presence.revision
          ? { ...presence, flex: { current, available: free.filter(desk => desk !== current) } }
          : presence,
      },
    })
  }
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--enable-unsafe-swiftshader'],
  })
  const tab = await browser.newPage({ viewport: { width: 1380, height: 920 }, reducedMotion: 'reduce' })
  tab.setDefaultTimeout(25000)
  const scene = tab.frameLocator('[data-digital-office="scene"]')
  const errors: string[] = []
  tab.on('pageerror', (e: Error) => errors.push(e.message))
  try {
    await tab.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html;charset=utf-8', body: shell })
        : r.abort(),
    )
    await tab.exposeFunction('officeRequest', (data: { action: string }) => fixture.request(data))
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: host.outputFiles[0]!.text })
    await tab.evaluate((p: unknown) => (window as any).attach(p), pages)
    await scene.locator('#town-hills canvas[data-ready]').first().waitFor()
    const source = await tab.locator('iframe[data-digital-office=scene]').evaluate((el: HTMLIFrameElement) =>
      ({ size: el.srcdoc.length, embedded: el.srcdoc.includes('data:video/webm;base64,') }))
    expect(source.embedded).toBe(false)
    expect(source.size).toBeLessThan(pages.html.length / 2)
    const roomPixels = () => scene.locator('#view').evaluate((el: HTMLCanvasElement) => el.width * el.height)
    expect(await roomPixels()).toBeLessThan(100000)
    const frames = tab.frames().length
    const map = scene.locator('#venue-home[open]:not([aria-busy])')
    const exit = tab.locator('#town-computer-exit')
    const town = tab.locator('#town-computer-map')
    const launch = tab.locator('#launch-town')
    async function expectMapPresented() {
      await tab.locator('[data-town-opening]').waitFor({state:'detached', timeout:8000})
      const frame = tab.locator('iframe[data-digital-office=scene]')
      expect(await frame.evaluate((el: Element) => getComputedStyle(el).opacity)).toBe('1')
      expect(await scene.locator('#view[data-ready]').count()).toBe(1)
      expect(await scene.locator('#community-map').evaluate((map: HTMLElement) => {
        const layers = map.querySelectorAll<HTMLCanvasElement>('.venue-layer > canvas')
        const park = map.querySelector<HTMLCanvasElement>('.park-ground')!
        return layers.length === 9 && [...layers].every(layer => layer.width > 1 && layer.height > 1) &&
          !park.hidden && park.width > 1 && park.getContext('2d')!.getImageData(park.width >> 1, park.height >> 1, 1, 1).data.subarray(0, 3).some(Boolean)
      })).toBe(true)
    }
    await expectMapPresented()
    const depth = () => tab.locator('html').getAttribute('data-town-depth')
    const scale = () => scene.locator('html').evaluate(() => (window as any).digitalOffice.screenScale)
    expect(await scale()).toBe(1)
    await map.locator('button[data-venue=office]').click()
    await map.waitFor({ state: 'hidden' })
    if (flex) {
      const seat = (id: string) => scene.locator('#office-flex-desks button[data-desk=' + id + ']')
      const work = (id: string) => scene.locator('#office-computers button[data-desk=' + id + ']').first()
      const use = scene.locator('#office-use-desk')
      const leave = scene.locator('#office-leave-desk')
      const capture = async (name: string) => {
        if (process.env.OFFICE_CAPTURE) await tab.screenshot({path:resolve(process.env.OFFICE_CAPTURE, name+'.png')})
      }
      await seat('d7').waitFor()
      await scene.locator('#view[data-projection]:not([data-projection=moving])').waitFor()
      expect(await seat('d32').count()).toBe(0)
      expect(await work('d7').count()).toBe(0)
      await seat('d7').evaluate((button: HTMLButtonElement) => button.click())
      const forged = await scene.locator('#view').evaluate(async () => {
        const api = (window as any).digitalOffice
        const snapshot = await api.request({ action: 'status' })
        const reply = await api.request({
          action: 'set-desk', deskId: 'd7', fromVenue: 'office', version: snapshot.body.version,
        })
        return reply.status
      })
      expect(forged).toBe(409)
      expect(moves).toEqual([])
      const chair = await seat('d7').boundingBox()
      const x = chair.x + chair.width / 2, y = chair.y + chair.height / 2
      await tab.mouse.move(x,y)
      await capture('flex-hover')
      expect(await seat('d7').getAttribute('data-lit')).toBe('')
      await tab.mouse.click(x,y)
      await use.waitFor({timeout:7000})
      await work('d7').waitFor()
      expect(moves).toEqual(['d7'])
      await capture('flex-seated')
      await use.click()
      await exit.waitFor()
      expect(await depth()).toBe('1')
      expect(moves).toEqual(['d7'])
      await capture('flex-computer')
      await exit.click()
      await leave.waitFor()
      await work('d7').waitFor()
      await seat('d29').press('Enter')
      await expect.poll(() => moves.length).toBe(2)
      await leave.waitFor()
      expect(current).toBe('d7')
      await seat('d21').press('Enter')
      await work('d21').waitFor()
      await leave.click()
      await seat('d21').waitFor()
      await capture('flex-left')
      expect(await work('d21').count()).toBe(0)
      expect(moves).toEqual(['d7','d29','d21',null])
      await seat('d21').press('Enter')
      await work('d21').waitFor()
      await scene.locator('#town-back').click()
      await map.waitFor()
      await expect.poll(() => moves.slice(-2)).toEqual(['d21',null])
      await map.locator('button[data-venue=office]').click()
      await map.waitFor({state:'hidden'})
      await seat('d7').press('Enter')
      await work('d7').waitFor()
      await work('d7').press('Enter')
      await launch.waitFor()
      await town.click()
      await map.waitFor()
      await expect.poll(() => moves.slice(-2)).toEqual(['d7',null])
      expect(errors).toEqual([])
      return
    }
    expect(await scene.locator('#office-flex-desks button').count()).toBe(0)
    const desk = scene.locator('main button[data-desk=d7]').last()
    await desk.waitFor()
    expect(await roomPixels()).toBeGreaterThan(500000)
    expect(await scene.locator('main button[data-desk=d2]').count()).toBe(0)
    const peer = scene.locator('main button[data-desk=d32]').first()
    await peer.evaluate((element: HTMLButtonElement) => element.click())
    expect(await scene.locator('html').getAttribute('data-computer')).toBeNull()
    await peer.press('Enter')
    await launch.waitFor()
    expect((await exit.textContent())!.trim()).toBe('返回上一层')
    expect((await town.textContent())!.trim()).toBe('返回小镇')
    expect(await exit.getAttribute('title')).toContain('小岚')
    expect(await exit.getAttribute('title')).not.toContain('private context')
    // DOM removal is synchronous. A cross-process frame can send its
    // detach event after the workspace has already become interactive.
    expect(await tab.locator('iframe[data-digital-office]').count()).toBe(0)
    // A blank sandbox expires even if the user stays in the desktop.
    await expect.poll(() => tab.frames().length, { timeout: 7000 }).toBe(1)
    expect(await depth()).toBe('1')
    expect(await tab.evaluate(() => (window as any).disposed && (window as any).sharedPages())).toBe(true)
    await exit.click()
    await desk.waitFor()
    expect(await depth()).toBeNull()

    const film = tab.locator('#town-computer-film')
    await film.waitFor({ state: 'detached' })
    expect(await tab.evaluate(() => (window as any).flights)).toBe(0)
    expect(await tab.evaluate(() => (window as any).sharedPages())).toBe(false)
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    const rings = tab.locator('#town-computer-room [data-town-monitor]')
    const rim = async () => tab.locator('#town-computer-room canvas').evaluate((canvas: HTMLCanvasElement) => {
      const ctx = canvas.getContext('2d')!
      // Sample across the first desk, excluding the glass, to catch a
      // later level accidentally painting over its parent's environment.
      return Array.from(ctx.getImageData(Math.round(canvas.width * .1), 0, 20, canvas.height).data)
        .reduce((a, b) => (a * 31 + b) >>> 0, 0)
    })
    let first: number
    let outer: { x: number; y: number; width: number; height: number }
    async function checkMonitor(place: string, count: number) {
      await tab.locator('html:not([data-town-zoom]) #town-computer-room canvas').waitFor()
      expect(await tab.locator('#town-computer-approach').count()).toBe(0)
      expect(await tab.evaluate(() => (window as any).approaches)).toBe(count)
      expect(await rings.count()).toBe(count)
      const bounds = (await tab.locator('#root').boundingBox())!
      const glass = (await rings.last().boundingBox())!
      for (const key of ['x', 'y', 'width', 'height'] as const)
        expect(Math.abs(glass[key] - bounds[key])).toBeLessThan(.05)
      const scale = bounds.width / 1380
      const stage = (await tab.locator('#town-computer-stage').boundingBox())!
      const container = count === 1 ? stage : outer!
      const bezel = await rings.last().evaluate((edge: HTMLElement) => JSON.parse(edge.dataset.bezel!))
      expect(bezel.height).toBeGreaterThan(1.02)
      const left = glass.x + glass.width * (.5 + bezel.dx - bezel.width/2) - container.x
      const top = glass.y + glass.height * (.5 + bezel.dy - bezel.height/2) - container.y
      expect(left).toBeGreaterThan(12)
      expect(top).toBeGreaterThan(12)
      expect(left * 2 + glass.width * bezel.width).toBeCloseTo(container.width, 1)
      expect(top * 2 + glass.height * bezel.height).toBeCloseTo(container.height, 1)
      expect(scale).toBeLessThan(.81)
      expect(await tab.locator('#root').evaluate((el: HTMLElement) => getComputedStyle(el).clipPath)).toContain('round')
      expect(bounds.height / 920).toBeCloseTo(scale, 5)
      expect(await rings.last().evaluate((el: HTMLElement) => parseFloat(getComputedStyle(el).borderRadius))).toBeGreaterThan(6)
      const back = (await exit.boundingBox())!
      expect((await exit.textContent())!.trim()).toBe('返回上一层')
      const direct = (await town.boundingBox())!
      expect(direct.x).toBeGreaterThan(back.x + back.width)
      expect(direct.y).toEqual(back.y)
      expect(direct.height).toEqual(back.height)
      const bar = (await tab.locator('#town-computer-topbar').boundingBox())!
      expect(bar.height).toBe(44)
      expect(back.x).toBeGreaterThanOrEqual(bar.x)
      expect(back.x + back.width).toBeLessThanOrEqual(bar.x + bar.width)
      expect(back.y).toBeGreaterThanOrEqual(bar.y)
      expect(back.y + back.height).toBeLessThanOrEqual(bar.y + bar.height)
      expect(back.y + back.height).toBeLessThan((await rings.first().boundingBox())!.y)
      const layout = await tab.locator('#root').evaluate((root: HTMLElement) => ({
        width: root.clientWidth, height: root.clientHeight,
        sizes: Array.from(root.querySelectorAll('svg, span, textarea'), el => {
          const box = el.getBoundingClientRect()
          const width = el instanceof HTMLElement ? el.offsetWidth : el.clientWidth
          const height = el instanceof HTMLElement ? el.offsetHeight : el.clientHeight
          return [box.width / width, box.height / height]
        }),
      }))
      expect([layout.width, layout.height]).toEqual([1380, 920])
      expect(layout.sizes).toHaveLength(3)
      for (const [x, y] of layout.sizes) {
        expect(x).toBeCloseTo(scale, 1)
        expect(y).toBeCloseTo(scale, 1)
      }
      expect(bounds.x).toBeGreaterThan(40)
      expect(bounds.y).toBeGreaterThan(40)
      expect(bounds.width).toBeGreaterThan(825)
      expect(bounds.height).toBeGreaterThan(550)
      if (count === 1) {
        first = await rim()
        expect(first).not.toBe(0)
        outer = glass
      } else {
        expect(await rim()).toBe(first)
        expect(await rings.first().boundingBox()).toEqual(outer)
        expect(bounds.width).toBeLessThan(outer.width)
        expect(bounds.height).toBeLessThan(outer.height)
      }
      if (process.env.OFFICE_CAPTURE)
        await tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, place + '-computer.png') })
    }
    async function leave(place: string, number: number) {
      await exit.click()
      await tab.waitForFunction((n: number) => (window as any).flights === n, number)
      expect(await tab.evaluate(() => (window as any).earlyPull)).toBe(true)
      if (process.env.OFFICE_CAPTURE) {
        await tab.waitForTimeout(420)
        await tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, place + '-flight.png') })
      }
      await film.waitFor({ state: 'detached' })
      if (process.env.OFFICE_CAPTURE)
        await tab.screenshot({ path: resolve(process.env.OFFICE_CAPTURE, place + '-back.png') })
    }

    // The real canvas receives pointer input, including drags starting on glass.
    const moveToScreen = async () => {
      const rect = (await desk.boundingBox())!
      await tab.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return rect
    }
    const rect = await moveToScreen()
    await tab.mouse.down()
    await tab.mouse.move(rect.x + 22, rect.y + rect.height / 2, { steps: 3 })
    await moveToScreen()
    await tab.mouse.up()
    expect(await scene.locator('#computer-flight[open]').count()).toBe(0)
    await moveToScreen()
    await scene.locator('button[data-desk=d7][data-lit]').first().waitFor()
    const outline = (selector: string) => scene.locator(selector).first().locator('svg polygon')
      .evaluate((polygon: SVGPolygonElement) => {
        const points = polygon.points
        const box = polygon.getBBox()
        const corners = [[box.x + .1, box.y + .1], [box.x + box.width - .1, box.y + .1],
          [box.x + .1, box.y + box.height - .1], [box.x + box.width - .1, box.y + box.height - .1]]
        return points.length >= 4 && getComputedStyle(polygon).stroke === 'rgb(209, 248, 255)' &&
          polygon.isPointInFill(new DOMPoint(box.x + box.width / 2, box.y + box.height / 2)) &&
          corners.some(([x, y]) => !polygon.isPointInFill(new DOMPoint(x, y)))
      })
    expect(await outline('button[data-desk=d7][data-lit]')).toBe(true)
    const hint = (el: HTMLButtonElement) => getComputedStyle(el, '::after').content
    const lit = scene.locator('button[data-desk=d7][data-lit]').first()
    expect(await lit.evaluate(hint)).toBe('"观察屏幕"')
    expect(await lit.getAttribute('aria-label')).toContain('观察屏幕')
    if (process.env.OFFICE_CAPTURE)
      await tab.screenshot({path: resolve(process.env.OFFICE_CAPTURE, 'office-hover.png')})
    await tab.mouse.down()
    await tab.mouse.up()
    await launch.waitFor()
    expect(await exit.getAttribute('title')).toContain('演练用户')
    await checkMonitor('office', 1)
    await tab.locator('main textarea').fill('保留工作区草稿')
    await launch.click()
    await expectMapPresented()
    await map.waitFor()
    expect(await tab.evaluate(() => !('moveBefore' in document.body) || (window as any).reusedEmpty)).toBe(true)
    const surface = tab.locator('body > [data-workspace-surface]')
    const pane = (await surface.boundingBox())!
    expect(pane.width).toBeCloseTo(1040 * outer!.width / 1380, 1)
    expect(pane.height).toBeCloseTo(750 * outer!.width / 1380, 1)
    expect(await scale()).toBeCloseTo(outer!.width / 1380)
    expect(await surface.evaluate((el: HTMLElement) => [el.clientWidth, el.clientHeight])).toEqual([1040, 750])
    await map.locator('#town-hills').press('Enter')
    // The sandbox returns local DOMRects. Drive the pointer in the host
    // viewport to exercise Chromium's actual transformed hit testing.
    const scenePoint = async (target: ReturnType<typeof scene.locator>) => {
      const [frame, point] = await Promise.all([
        tab.locator('[data-digital-office="scene"]').boundingBox(),
        target.evaluate((el: HTMLElement) => {
          const r = el.getBoundingClientRect()
          return [(r.left + r.width / 2) / innerWidth, (r.top + r.height / 2) / innerHeight]
        }),
      ])
      return { x: frame!.x + point[0] * frame!.width, y: frame!.y + point[1] * frame!.height }
    }
    const mine = scene.locator('#hills-view[open][data-ready] [data-mine]')
    await mine.waitFor()
    const entrance = await scenePoint(mine)
    await tab.mouse.click(entrance.x, entrance.y)
    const screens = scene.locator('#hills-view button[data-computer]')
    await screens.first().waitFor()
    expect(await roomPixels()).toBeLessThan(100000)
    expect(await scene.locator('#community-map').isVisible()).toBe(false)
    expect(await screens.count()).toBe(4)
    const laptop = await scenePoint(screens.last())
    await tab.mouse.move(laptop.x, laptop.y)
    expect(await outline('#hills-view button[data-computer]:hover')).toBe(true)
    expect(await screens.last().evaluate(hint)).toBe('"观察屏幕"')
    await tab.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
    await expect.poll(() => screens.last().evaluate(hint)).toBe('"Observe screen"')
    expect((await exit.textContent())!.trim()).toBe('Back one level')
    expect((await town.textContent())!.trim()).toBe('Back to town')
    await tab.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'zh' })
    await expect.poll(() => screens.last().evaluate(hint)).toBe('"观察屏幕"')
    if (process.env.OFFICE_CAPTURE)
      await tab.screenshot({path: resolve(process.env.OFFICE_CAPTURE, 'home-hover.png')})
    await tab.mouse.click(laptop.x, laptop.y)
    await launch.waitFor()
    await checkMonitor('home', 2)
    const screen = tab.locator('#root')
    const ratio = (await screen.boundingBox())!.width / 1380
    await tab.setViewportSize({ width: 1010, height: 660 })
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const resized = (await screen.boundingBox())!
    expect(resized.width / 1010).toBeCloseTo(resized.height / 660, 5)
    expect(resized.width).toBeGreaterThan(590)
    const resizedGlass = (await rings.last().boundingBox())!
    expect(resizedGlass.y).toBeCloseTo(resized.y, 1)
    expect(resizedGlass.x).toBeCloseTo(resized.x, 1)
    await tab.setViewportSize({ width: 1380, height: 920 })
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    expect(await depth()).toBe('2')
    expect(await exit.getAttribute('title')).toContain('第 2 层')
    expect(await tab.locator('main textarea').inputValue()).toBe('保留工作区草稿')
    expect(await tab.locator('iframe[data-digital-office]').count()).toBe(0)
    if (await tab.evaluate(() => 'moveBefore' in document.body)) {
      await expect.poll(() => tab.frames().length).toBe(2)
      const blank = tab.frames().find((f: { parentFrame(): unknown }) => f.parentFrame())!
      await expect.poll(() => blank.evaluate(() => !('digitalOffice' in window) &&
        document.body?.childElementCount === 0 && document.scripts.length === 0)).toBe(true)
    } else expect(tab.frames().length).toBe(1)
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await launch.click()
    await scene.locator('html[data-odyssey-theme=light] #town-hills canvas[data-ready]').first().waitFor()
    expect(await scale()).toBeCloseTo(ratio)
    expect(tab.frames().length).toBe(frames)
    await leave('home', 1)
    expect(await tab.evaluate(() => (window as any).sharedPages())).toBe(true)
    expect(await rings.count()).toBe(1)
    expect(await rings.first().boundingBox()).toEqual(outer!)
    expect(await rim()).toBe(first!)
    await screens.first().waitFor()
    expect(await depth()).toBe('1')
    expect(await scale()).toBeCloseTo(outer!.width / 1380)
    expect(await screens.count()).toBe(4)
    // A direct home return uses only the house renderer. Leaving the
    // house must still initialise the map and the public venue normally.
    const world = scene.locator('canvas#view')
    expect(await world.getAttribute('data-ready')).toBeNull()
    await scene.locator('#hills-view').press('Escape')
    await scene.locator('canvas#view[data-ready]').waitFor({ state: 'attached' })
    await scene.locator('#hills-view').press('Escape')
    await scene.locator('#hills-view[open]').waitFor({ state: 'detached' })
    const office = await scenePoint(map.locator('button[data-venue=office]'))
    await tab.mouse.click(office.x, office.y)
    await map.waitFor({ state: 'hidden' })
    await desk.waitFor()
    await leave('office', 2)
    expect(await tab.evaluate(() => !('moveBefore' in document.body) || (window as any).reusedFrame)).toBe(true)
    expect(await tab.evaluate(() => (window as any).sharedPages())).toBe(false)
    expect(await tab.evaluate(() => (window as any).urls.size)).toBe(0)
    expect(await tab.evaluate(() => document.documentElement.style.getPropertyValue('--town-scale'))).toBe('')
    expect(await tab.evaluate(() => document.documentElement.style.getPropertyValue('--town-rim'))).toBe('')
    await desk.waitFor()
    await map.waitFor({ state: 'hidden' })
    expect(await depth()).toBeNull()
    expect(await scale()).toBe(1)
    const backdrop = await scene.locator('html').evaluate(async () => {
      const stop = await (window as any).digitalOffice.returnStop
      return stop.park?.image?.type
    })
    expect(backdrop).toBe('image/png')
    expect(await exit.count()).toBe(0)
    expect(tab.frames().length).toBe(frames)
    expect(fixture.delivered).toEqual([])
    // Jump out of two computers in one navigation, without replaying
    // the house or office stop. The map must receive an unscaled viewport.
    await tab.emulateMedia({ reducedMotion: 'reduce' })
    await desk.press('Enter')
    await launch.click()
    await expectMapPresented()
    await map.locator('button[data-venue=office]').press('Enter')
    await map.waitFor({ state: 'hidden' })
    await desk.press('Enter')
    await launch.waitFor()
    expect(await depth()).toBe('2')
    await town.click()
    await map.waitFor()
    await expectMapPresented()
    expect(await depth()).toBeNull()
    expect(await scale()).toBe(1)
    expect(await scene.locator('html').evaluate(() => (window as any).digitalOffice.returning)).toBeUndefined()
    expect(await tab.locator('#town-computer-bezel, #town-computer-film').count()).toBe(0)
    expect(await tab.evaluate(() => (window as any).sharedPages())).toBe(false)
    // A cached page must keep its renderer. Permanent departure drops
    // the context even if a detached frame is still reachable from JS.
    expect(await scene.locator('canvas#view').evaluate((canvas: HTMLCanvasElement) => {
      const gl = canvas.getContext('webgl2')!
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
      const retained = !gl.isContextLost()
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }))
      return [retained, gl.isContextLost()]
    })).toEqual([true, true])
    expect(errors).toEqual([])
  } finally {
    fixture.service.dispose()
    await browser.close()
  }
}, 120000)
