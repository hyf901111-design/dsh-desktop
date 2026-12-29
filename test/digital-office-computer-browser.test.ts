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
const pane = document.querySelector('main')
pane.className = 'pI_x6G_centerCol'
const home = document.createElement('div')
home.className = 'wSkVaW_root'
home.dataset.odysseyPage = 'home'
home.innerHTML = '<button id="launch-town">易方达小镇</button><textarea></textarea>'
let office, pages
function open() {
  office?.dispose()
  document.body.dataset.workspaceSurface = 'app-factory'
  pane.replaceChildren()
  office = mountDigitalOffice(pane,pages,()=>true,window.officeRequest,undefined,
    { topbar:rail, mount:()=>({theme(){},dispose(){}}) },undefined,undefined,computers)
}
const computers = mountTownComputers(document, ()=>'reader', async () => open())
home.querySelector('button').onclick = open
rail.addEventListener('sherlock:sidebar-show-home',event=>{
  event.preventDefault()
  office.dispose()
  office = undefined
  delete document.body.dataset.workspaceSurface
  pane.replaceChildren(home)
})
window.attach=value=>{ pages=value; open() }
`

it('hands assigned office and home computers to the signed-in workspace and restores one level at a time', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const host = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    loader: { '.css': 'text' },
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
  fixture.account.messagingRequest = async (path, init) => {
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
      digitalOffice: { id: 'main', name: '测试办公区', organizationId: 'same', layout: 'efund-v1', presence, seats },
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
    const frames = tab.frames().length
    const map = scene.locator('#venue-home[open]:not([aria-busy])')
    const exit = tab.locator('#town-computer-exit')
    const launch = tab.locator('#launch-town')
    const depth = () => tab.locator('html').getAttribute('data-town-depth')
    await map.locator('button[data-venue=office]').click()
    await map.waitFor({ state: 'hidden' })
    const desk = scene.locator('main button[data-desk=d7]').last()
    await desk.waitFor()
    expect(await scene.locator('main button[data-desk=d2]').count()).toBe(0)
    const peer = scene.locator('main button[data-desk=d32]').first()
    await peer.evaluate((element: HTMLButtonElement) => element.click())
    expect(await scene.locator('html').getAttribute('data-computer')).toBeNull()
    await peer.press('Enter')
    await launch.waitFor()
    expect(await exit.textContent()).toContain('小岚')
    expect(await exit.textContent()).not.toContain('private context')
    expect(tab.frames().length).toBe(1)
    expect(await depth()).toBe('1')
    await exit.click()
    await desk.waitFor()
    expect(await depth()).toBeNull()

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
    await tab.mouse.down()
    await tab.mouse.up()
    await launch.waitFor()
    expect(await exit.textContent()).toContain('演练用户')
    await tab.locator('main textarea').fill('保留工作区草稿')
    await launch.click()
    await map.waitFor()
    await map.locator('#town-hills').press('Enter')
    const mine = scene.locator('#hills-view[open][data-ready] [data-mine]')
    await mine.click()
    const screens = scene.locator('#hills-view button[data-computer]')
    await screens.first().waitFor()
    expect(await screens.count()).toBe(4)
    await screens.last().click()
    await launch.waitFor()
    expect(await depth()).toBe('2')
    expect(await tab.locator('main textarea').inputValue()).toBe('保留工作区草稿')
    expect(tab.frames().length).toBe(1)
    await tab.evaluate(() => {
      document.documentElement.dataset.odysseyTheme = 'light'
    })
    await launch.click()
    await scene.locator('html[data-odyssey-theme=light] #town-hills canvas[data-ready]').first().waitFor()
    expect(tab.frames().length).toBe(frames)
    await exit.click()
    await screens.first().waitFor()
    expect(await depth()).toBe('1')
    expect(await screens.count()).toBe(4)
    await exit.click()
    await desk.waitFor()
    expect(await depth()).toBeNull()
    expect(await exit.count()).toBe(0)
    expect(tab.frames().length).toBe(frames)
    expect(fixture.delivered).toEqual([])
    expect(errors).toEqual([])
  } finally {
    fixture.service.dispose()
    await browser.close()
  }
}, 120000)
