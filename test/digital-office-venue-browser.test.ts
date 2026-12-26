import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { venuePlans } from '../packages/digital-efund/tools/seating.mjs'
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
import {openTheaterBook} from './src/preload/app-factory/theater-render'
const collection = {
  async list(){return {items:[{id:'note',title:'演讲提纲',group:'笔记',kind:'notes',updatedAt:Date.now()}]}},
  async read(){return {kind:'document',blocks:[{label:'开场',text:'欢迎来到方达剧院。'}]}}
}
window.attach=(pages)=>mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},{collection:()=>collection,open:openTheaterBook})
`

it('changes the managed roster and home positions with the live venue, leaving the WebGL canvas in place', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: boot, resolveDir: process.cwd() },
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const f = officeFixture([], undefined, undefined, true)
  const transport = f.account.messagingRequest.bind(f.account)
  const visits: string[] = [], moves: string[] = []
  const presence = { venue:'office', revision:0, allowed:['office','theater'] }
  const layouts = {
    office: { layout:'efund-v1', seats:[{userId:'reader',floor:1,deskId:'director'},{userId:'u0',floor:1,deskId:'d32'}] },
    mcdonalds: { layout:'mcdonalds-v1', seats:[{userId:'u1',floor:2,deskId:'rail5'}] },
    theater: { layout:'theater-v1', seats:[{userId:'reader',floor:1,deskId:'cinema-2-2'},{userId:'u3',floor:1,deskId:'cinema-5-8'}] }
  }
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/presence') {
      expect(init.method).toBe('POST')
      const body = JSON.parse(String(init.body))
      expect(Object.keys(body).sort()).toEqual(['revision','venue'])
      expect(presence.allowed).toContain(body.venue)
      if (body.revision !== presence.revision)
        return Response.json({ error:{ code:'OFFICE_PRESENCE_CHANGED' } },{status:409})
      moves.push(body.venue)
      presence.venue = body.venue
      presence.revision++
      return Response.json({venue:presence.venue, revision:presence.revision})
    }
    const response = await transport(path,init)
    if (path !== '/directory') return response
    const headers = new Headers(init.headers)
    expect(headers.get('x-ework-digital-office')).toBe('1')
    const venue = (headers.get('x-ework-digital-venue') ?? 'office') as keyof typeof layouts
    visits.push(venue)
    return Response.json({...await response.json(),digitalOffice:{
      id:'main',name:'测试办公区',organizationId:'same',layout:layouts[venue].layout,presence,
      seats: layouts[venue].seats.filter(s=>s.userId!=='reader'||presence.venue===venue),
    }})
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
  const errors: string[] = []
  tab.on('pageerror', (e: Error) => errors.push(e.message))
  tab.on('console', (m: any) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 151))
  })
  tab.setDefaultTimeout(30000)
  try {
    await tab.route('**/*', (r: any) =>
      r.request().url() === 'http://localhost/'
        ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: pageShell })
        : (errors.push('unexpected request'), r.abort()),
    )
    await tab.exposeFunction('officeRequest', (data: object) => f.request(data))
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: unknown) => {
      ;(window as any).attach(pages)
    }, pages)
    const view = scene.locator('#view')
    await scene.locator('#view[data-ready]').waitFor()
    const home = scene.locator('#venue-home[open]')
    const hasHome = await home.count() > 0
    if (hasHome) {
      for (const [id, plan] of Object.entries(venuePlans)) {
        expect(await home.locator('#venue-options [data-venue="' + id + '"]').innerText()).toBe(plan.name)
      }
      await home.getByRole('button', { name:venuePlans.office.name, exact:true }).click()
      await home.locator('#enter-venue').click()
      await home.waitFor({state:'hidden'})
    }
    await scene.locator('#who').filter({ hasText: '演练用户' }).waitFor()
    const original = await view.elementHandle()
    const venue = tab.locator('.od-venue-button')
    const go = async (legacyName: string, id: keyof typeof layouts) => {
      const name = hasHome ? venuePlans[id].name : legacyName
      if (hasHome && id === 'mcdonalds') {
        await tab.getByRole('button', { name:'返回场景首页' }).click()
        await home.getByRole('button', { name, exact:true }).click()
        // Highlighting a card is a preview. Only entry changes the active roster.
        expect(visits.at(-1)).toBe('office')
        await home.locator('#enter-venue').click()
        await home.waitFor({state:'hidden'})
      } else {
        await venue.click()
        await tab.getByRole('menuitemradio', { name, exact: true }).press('Enter')
      }
      await scene.locator('#view[data-venue="' + id + '"]').waitFor()
      await side.locator('html[data-odyssey-venue="' + id + '"]').waitFor()
      expect(await view.evaluate((el: Element, prior: Element) => el === prior, original)).toBe(true)
    }
    const check = async (visible: string[], labels: string[], hidden: string[]) => {
      const trigger = scene.locator('#recipient')
      const picker = scene.locator('#quick-picker')
      await trigger.click()
      await picker.waitFor()
      for (const [i,id] of visible.entries()) {
        const row = picker.locator('[data-peer="'+id+'"]')
        await row.waitFor()
        expect(await row.innerText()).toContain(labels[i])
      }
      for (const id of hidden) expect(await picker.locator('[data-peer="'+id+'"]').count()).toBe(0)
      await picker.getByRole('combobox').press('Escape')
      await picker.waitFor({state:'hidden'})
    }
    await check(['@broadcast','u0'],['2 位','D03'],['u1'])
    await go('麦当劳','mcdonalds')
    await check(['u1'],['2F · 窗6'],['u0','@broadcast'])
    expect(await scene.locator('#recipient').getAttribute('aria-label')).toBe('选择主智能体')
    const location = tab.locator('.od-presence-button')
    expect(await location.innerText()).toContain('数字富凯')
    expect(moves).toEqual([])
    await location.click()
    const placement = tab.getByRole('menu',{name:'选择分身所在场景'})
    expect(await placement.getByRole('menuitemradio',{name:'餐厅'}).isDisabled()).toBe(true)
    expect(await placement.getByRole('menuitemradio',{name:'数字富凯'}).getAttribute('aria-checked')).toBe('true')
    if (process.env.OFFICE_PRESENCE_CAPTURE)
      await tab.screenshot({path:resolve(process.env.OFFICE_PRESENCE_CAPTURE,'presence-menu.png'),clip:{x:0,y:0,width:610,height:290}})
    await placement.getByRole('menuitemradio',{name:'方达剧院'}).click()
    await expect.poll(()=>location.innerText()).toContain('方达剧院')
    expect(await view.getAttribute('data-venue')).toBe('mcdonalds')
    expect(moves).toEqual(['theater'])
    await go('方达剧院','theater')
    await check(['@broadcast','u3'],['2 位','6排9座'],['u1','u0'])
    expect(await scene.locator('#recipient').getAttribute('aria-label')).toContain('切换对话对象')
    await go('办公室','office')
    await check(['u0'],['D03'],['u1','u3','@broadcast'])
    expect(await location.innerText()).toContain('方达剧院')
    // A second device changed the account. A stale click must not overwrite it.
    presence.revision++
    presence.venue = 'office'
    await location.click()
    await placement.getByRole('menuitemradio',{name:'数字富凯'}).press('Enter')
    await tab.locator('.od-presence-note').filter({hasText:'其他设备'}).waitFor()
    await expect.poll(()=>location.innerText()).toContain('数字富凯')
    expect(moves).toEqual(['theater'])
    await check(['@broadcast','u0'],['2 位','D03'],['u1','u3'])
    expect(visits.filter((id,i) => id !== visits[i-1])).toEqual(['office','mcdonalds','theater','office'])
    // Visiting a show must never move the owner's avatar or suggest
    // signing in again when it is in a different scene.
    await go('方达剧院','theater')
    const hint = scene.locator('#cinema-status')
    await scene.locator('#watch').click()
    await hint.waitFor()
    expect(await hint.innerText()).toContain('顶部「分身」')
    expect(await hint.innerText()).toContain('方达剧院')
    await scene.locator('#chairs').click()
    expect(await hint.innerText()).toContain('顶部「分身」')
    // A visitor can present in an empty theater. No one has disconnected,
    // and merely looking at a movie or a seating plan must not move anyone.
    await go('办公室','office')
    layouts.theater.seats = layouts.theater.seats.filter(s => s.userId === 'reader')
    const teamDraft = side.locator('#opinion')
    await teamDraft.fill('测试保留的草稿')
    await go('方达剧院','theater')
    const guide = scene.locator('#cinema-guide')
    const empty = side.locator('#room-feed .room-empty')
    expect(await scene.locator('#composer').isVisible()).toBe(false)
    expect(await guide.isVisible()).toBe(true)
    expect(await guide.innerText()).toContain('演讲台')
    await expect.poll(()=>empty.innerText()).toContain('定位图标')
    expect(await empty.innerText()).toContain('方达剧院')
    expect(await side.locator('[data-room="retry"]').count()).toBe(0)
    expect(await side.locator('#feedback').isVisible()).toBe(false)
    if (process.env.OFFICE_PRESENCE_CAPTURE)
      await tab.screenshot({path:resolve(process.env.OFFICE_PRESENCE_CAPTURE,'empty-theater.png')})
    await scene.locator('#present-media').click()
    await scene.locator('#film-list').waitFor()
    expect(await guide.isVisible()).toBe(false)
    await scene.locator('#film-list .projection-item').filter({hasText:'演讲提纲'}).click()
    const deck = scene.locator('#page-deck')
    await deck.waitFor()
    expect(await guide.isVisible()).toBe(false)
    expect(await deck.evaluate((el: HTMLElement) => innerHeight - el.getBoundingClientRect().bottom)).toBeLessThan(22)
    await deck.getByRole('button',{name:'结束放映'}).click()
    await guide.waitFor()
    await go('办公室','office')
    await scene.locator('#composer').waitFor()
    await teamDraft.waitFor()
    expect(await teamDraft.inputValue()).toBe('测试保留的草稿')
    expect(await guide.isVisible()).toBe(false)
    presence.allowed = ['office']
    await go('方达剧院','theater')
    await scene.locator('#chairs').click()
    await hint.waitFor()
    expect(await hint.innerText()).toContain('未开放')
    expect(await hint.innerText()).not.toContain('登录')
    await expect.poll(()=>empty.innerText()).toContain('未开放')
    expect(await empty.innerText()).not.toContain('定位图标')
    expect(await side.locator('[data-room="retry"]').count()).toBe(0)
    expect(await location.innerText()).toContain('数字富凯')
    expect(moves).toEqual(['theater'])
    expect(f.delivered).toEqual([])
    expect(errors).toEqual([])
  } catch (error) {
    console.error({visits, errors, scene:await scene.locator('#view').getAttribute('data-venue',{timeout:2000}).catch(()=>null)})
    throw error
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 155000)
