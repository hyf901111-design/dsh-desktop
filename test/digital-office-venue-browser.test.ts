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
<body data-app-factory-chat-session="session-00000000-0000-0000-0000-000000000001"><header></header><main></main><aside id="odyssey-right-workspace-panel">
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
  const presence = { venue:'theater', revision:0, allowed:['office','theater'] }
  const layouts = {
    office: { layout:'efund-v1', seats:[{userId:'reader',floor:2,deskId:'director'},{userId:'u0',floor:1,deskId:'d32'}] },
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
    let archiveReads=0
    await tab.exposeFunction('officeRequest', async (data: {action:string}) => {
      if (data.action === 'archive') {
        archiveReads++
        return {status:200,body:{archive:[{title:'未标记场景的历史', updatedAt:Date.now(),
          lines:[{label:'我',text:'旧记录 <b>只读</b>'}]}]}}
      }
      const reply=await f.request(data)
      if (data.action==='attach' || data.action==='refresh') reply.body.hasLegacy=true
      return reply
    })
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: unknown) => {
      ;(window as any).attach(pages)
    }, pages)
    const view = scene.locator('#view')
    await scene.locator('#view[data-ready]').waitFor()
    const home = scene.locator('#venue-home[open]')
    const legacy=tab.getByRole('button',{name:'旧版记录'})
    await legacy.waitFor()
    expect(archiveReads).toBe(0)
    await legacy.click()
    const dialog=tab.getByRole('dialog',{name:'旧版记录'})
    await dialog.locator('summary').click()
    await dialog.locator('dd').waitFor()
    expect(await dialog.locator('dd').innerText()).toBe('旧记录 <b>只读</b>')
    expect(await dialog.locator('textarea,input,dd b').count()).toBe(0)
    expect(await dialog.getByRole('button').allTextContents()).toEqual(['关闭'])
    if (process.env.OFFICE_PRESENCE_CAPTURE) await tab.screenshot({path:resolve(process.env.OFFICE_PRESENCE_CAPTURE,'archive.png')})
    await dialog.getByRole('button',{name:'关闭'}).click()
    expect(archiveReads).toBe(1)
    const back = tab.getByRole('button', {name:'返回大厅', exact:true})
    const original = await view.elementHandle()
    const enter = async (id: keyof typeof layouts) => {
      await home.waitFor()
      expect(await back.isVisible()).toBe(false)
      const before = [...moves]
      await home.getByRole('button', { name:venuePlans[id].name, exact:true }).click()
      expect(moves).toEqual(before)
      const preview = home.locator('#venue-strip img[data-selected]')
      if (id === 'mcdonalds') await preview.press('Space')
      else await preview.click()
      await home.waitFor({state:'hidden'})
      await back.waitFor()
      expect(await legacy.isVisible()).toBe(false)
      await scene.locator('#view[data-venue="' + id + '"]').waitFor()
      expect(await view.evaluate((el: Element, prior: Element) => el === prior, original)).toBe(true)
    }
    const go = async (id: keyof typeof layouts) => {
      const before = [...moves]
      await back.click()
      await home.waitFor()
      expect(moves).toEqual(before)
      await enter(id)
    }
    for (const [id, plan] of Object.entries(venuePlans)) {
      expect(await home.locator('#venue-options [data-venue="' + id + '"]').innerText()).toBe(plan.name)
    }
    expect(await tab.locator('.od-venue-button,.od-presence-button,.od-venue-list,.im-office-voice').count()).toBe(0)
    expect(moves).toEqual([])
    // The last displayed room is preloaded, but the account is elsewhere.
    await enter('office')
    expect(moves).toEqual(['office'])
    await scene.locator('#who').filter({ hasText: '演练用户' }).waitFor()
    await scene.locator('#recipient').click()
    const floors = scene.locator('#quick-area select')
    expect(await floors.inputValue()).toBe('2')
    await floors.selectOption('1')
    await go('office')
    await scene.locator('#recipient').click()
    expect(await floors.inputValue()).toBe('2')
    await scene.locator('#quick-picker').getByRole('combobox', { name: '搜索主智能体' }).press('Escape')
    expect(moves).toEqual(['office'])
    await side.getByRole('log',{name:'聊天记录'}).waitFor()
    expect(await side.locator('button,input,textarea,select,[contenteditable]').count()).toBe(0)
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
      await picker.getByRole('combobox', { name: '搜索主智能体' }).press('Escape')
      await picker.waitFor({state:'hidden'})
    }
    await check(['@broadcast','u0'],['2 位','D03'],['u1'])
    await go('mcdonalds')
    await check(['u1'],['2F · 窗6'],['u0','@broadcast'])
    expect(await scene.locator('#recipient').getAttribute('aria-label')).toBe('选择主智能体')
    // A managed venue that is not open to this twin remains viewable.
    expect(moves).toEqual(['office'])
    await go('theater')
    await check(['@broadcast','u3'],['2 位','6排9座'],['u1','u0'])
    expect(moves).toEqual(['office','theater'])
    await go('office')
    await check(['@broadcast','u0'],['2 位','D03'],['u1','u3'])
    expect(moves).toEqual(['office','theater','office'])
    expect(visits.filter((id,i) => id !== visits[i-1])).toEqual(['office','mcdonalds','theater','office'])
    // The location changed remotely. Re-entering the same room must read
    // the newest revision before moving, even without a scene rebuild.
    presence.revision++
    presence.venue = 'theater'
    await go('office')
    expect(moves).toEqual(['office','theater','office','office'])
    const teamDraft = scene.locator('#message')
    await teamDraft.fill('测试保留的草稿')
    layouts.theater.seats = layouts.theater.seats.filter(s => s.userId === 'reader')
    presence.allowed = ['office']
    await go('theater')
    const hint = scene.locator('#cinema-status')
    const guide = scene.locator('#cinema-guide')
    expect(await scene.locator('#composer').isVisible()).toBe(false)
    expect(await guide.isVisible()).toBe(true)
    expect(await guide.innerText()).toContain('演讲台')
    expect(await side.locator('#empty').innerText()).toBe('暂无聊天记录')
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
    await go('office')
    await scene.locator('#composer').waitFor()
    await teamDraft.waitFor()
    expect(await teamDraft.inputValue()).toBe('测试保留的草稿')
    expect(await guide.isVisible()).toBe(false)
    presence.allowed = ['office']
    await go('theater')
    await scene.locator('#chairs').click()
    await hint.waitFor()
    expect(await hint.innerText()).toBe('「方达剧院」暂未开放给你的分身，请联系管理员。')
    expect(await side.locator('body').innerText()).toBe('暂无聊天记录')
    expect(moves).toEqual(['office','theater','office','office'])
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
