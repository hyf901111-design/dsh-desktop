import { expect, it } from 'vitest'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { venuePlans } from '../packages/digital-efund/tools/seating.mjs'
import { officeFixture } from './digital-office-fixture'
import { boot as libraryBoot, shell as libraryShell } from './digital-office-library-fixture'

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
    loader: { '.css': 'text' },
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
  let auditorium = '易方达'
  const presence = { venue:'theater', theaterOrg: undefined as string | undefined, revision:0, allowed:['office','theater'], theaters:[
    {org:'same',area:'main'}, {org:'second',area:'other'}
  ] }
  const layouts = {
    office: { layout:'efund-v1', seats:[{userId:'u0',floor:1,deskId:'d32'}] },
    mcdonalds: { layout:'mcdonalds-v1', seats:[{userId:'u1',floor:1,deskId:'rail5'}] },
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
      presence.theaterOrg = new Headers(init.headers).get('x-ework-organization') ?? undefined
      expect(presence.theaterOrg).toBe(body.venue === 'theater' ? (auditorium === '易方达' ? 'same' : 'second') : undefined)
      presence.venue = body.venue
      presence.revision++
      return Response.json({venue:presence.venue, revision:presence.revision})
    }
    const response = await transport(path,init)
    if (path !== '/directory') return response
    const headers = new Headers(init.headers)
    if (!headers.has('x-ework-digital-office')) return response
    expect(headers.get('x-ework-digital-office')).toBe('1')
    const venue = (headers.get('x-ework-digital-venue') ?? 'office') as keyof typeof layouts
    if (venue === 'office') expect(headers.get('x-ework-fukai-single-floor')).toBe('1')
    expect(headers.get('x-ework-single-level')).toBe('1')
    visits.push(venue)
    return Response.json({...await response.json(),digitalOffice:{
      id:'main',name:'测试办公区',organizationId:'same',layout:layouts[venue].layout,presence,
      theaterOrg: headers.get('x-ework-organization') ?? undefined,
      ...(venue==='office' && presence.venue===venue ? {visitors:['reader']} : {}),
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
    let releaseOffice: (() => void) | undefined
    await tab.exposeFunction('officeRequest', async (data: {action:string; venue?:string}) => {
      if (data.action === 'archive') errors.push('unexpected legacy history request')
      const reply=await f.request(data)
      // Delay only the first real roster reply, without racing a network timer.
      if (data.action === 'enter-venue' && data.venue === 'office' && !releaseOffice)
        await new Promise<void>(resolve => { releaseOffice = resolve })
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
    await home.waitFor()
    const legacy = tab.getByRole('button', { name:'旧版记录', includeHidden:true })
    expect(await legacy.count()).toBe(0)
    expect(await tab.locator('dialog.office-archive').count()).toBe(0)
    const back = scene.getByRole('button', {name:'返回小镇', exact:true})
    const original = await view.elementHandle()
    const map = home.locator('#community-map')
    const mapPose = () => map.evaluate((el: HTMLElement) => {
      const matrix = new DOMMatrixReadOnly(getComputedStyle(el).transform)
      return { x: matrix.e, y: matrix.f, scale: matrix.a, width: el.clientWidth, height: el.clientHeight }
    })
    const expectMapCover = async () => {
      expect(await map.isVisible()).toBe(true)
      expect(await home.evaluate((el: HTMLElement) => getComputedStyle(el).opacity)).toBe('1')
      expect(await back.isVisible()).toBe(false)
      expect(await scene.locator('main').evaluate((el: HTMLElement) => el.inert)).toBe(true)
    }
    const enter = async (id: keyof typeof layouts) => {
      await home.waitFor()
      expect(await back.isVisible()).toBe(false)
      expect(await legacy.count()).toBe(0)
      const before = [...moves]
      const preview = home.getByRole('button', {name:'进入' + venuePlans[id].name, exact:true})
      await preview.hover()
      expect(await home.locator('#venue-pin').innerText()).toBe(venuePlans[id].name)
      expect(moves).toEqual(before)
      const firstOffice = id === 'office' && !before.length
      const cancelPose = id === 'theater' && !before.includes('theater') ? await mapPose() : undefined
      if (firstOffice || cancelPose) await tab.emulateMedia({ reducedMotion: 'no-preference' })
      if (firstOffice) {
        // Even when the roster is ready quickly, start the cold GPU work
        // only after the approach has produced visible motion.
        await map.evaluate((el: HTMLElement) => {
          const win = el.ownerDocument.defaultView!
          win.addEventListener('odyssey:venue-ready', () => {
            el.dataset.arrivalScale = String(new DOMMatrixReadOnly(getComputedStyle(el).transform).a)
          }, { once: true })
        })
        try {
          await preview.click()
          await expect.poll(() => !!releaseOffice, { timeout: 30000 }).toBe(true)
          await expect.poll(async () => (await mapPose()).scale, { timeout: 5000 }).toBeGreaterThan(1.04)
          await expectMapCover()
        } finally {
          releaseOffice?.()
        }
      } else if (id === 'mcdonalds') await preview.press('Space')
      else await preview.click()
      if (id === 'theater') {
        const choices = scene.locator('#theater-choice')
        await choices.waitFor()
        expect(await choices.locator(':scope > button').allInnerTexts()).toEqual(['易方达','第二组织'])
        if (cancelPose) {
          await choices.getByRole('button',{name:'取消'}).click()
          await expect.poll(mapPose).toEqual(cancelPose)
          await expectMapCover()
          expect(await home.locator('#venue-error').isVisible()).toBe(false)
          expect(moves).toEqual(before)
          await tab.emulateMedia({ reducedMotion: 'reduce' })
          await preview.click()
        }
        await choices.getByRole('button',{name:auditorium}).click()
      }
      await home.waitFor({state:'hidden'})
      if (firstOffice) {
        expect(Number(await scene.locator('#community-map').getAttribute('data-arrival-scale'))).toBeGreaterThan(1.1)
        await tab.emulateMedia({ reducedMotion: 'reduce' })
      }
      await back.waitFor()
      expect(await scene.locator('#scene-floors').count()).toBe(0)
      expect(await back.innerText()).toBe('返回小镇')
      expect(await tab.locator('header .od-venue-home').count()).toBe(0)
      expect(await back.evaluate((el: HTMLElement) => {
        const { x, y, right, bottom } = el.getBoundingClientRect()
        const clear = [...document.querySelectorAll('#on-air, #cinema-bar')].every(control => {
          const box = control.getBoundingClientRect()
          return !box.width || box.left >= right || box.top >= bottom
        })
        const pills = [el, ...document.querySelectorAll('#cinema-bar, #cinema-bar > button, #on-air')]
          .every(button => {
            const height = button.getBoundingClientRect().height
            return !height || parseFloat(getComputedStyle(button).borderTopLeftRadius) >= height / 2
          })
        return [x,y,clear,pills]
      })).toEqual([13,11,true,true])
      expect(await legacy.count()).toBe(0)
      await scene.locator('#view[data-venue="' + id + '"]').waitFor()
      expect(await view.evaluate((el: Element, prior: Element) => el === prior, original)).toBe(true)
    }
    const go = async (id: keyof typeof layouts) => {
      const before = [...moves]
      await back.click()
      await home.waitFor()
      // A venue's restricted seating cannot hide other eligible organization peers on the map.
      await home.locator('[data-walker="小岚的数字分身"] canvas').waitFor()
      const names = await home.locator('[data-walker]').evaluateAll((els: HTMLElement[]) => els.map(el=>el.dataset.walker))
      expect(names).toEqual(expect.arrayContaining(['小岚的数字分身','翎风的数字分身','小晴的数字分身']))
      expect(names).not.toContain('阿树的数字分身')
      // Refocusing the map must not refresh the departed room's directory
      // between the organization lookup and the next enter-venue request.
      await home.evaluate((el: HTMLElement) => el.ownerDocument.dispatchEvent(new Event('visibilitychange')))
      expect(moves).toEqual(before)
      await enter(id)
    }
    for (const [id, plan] of Object.entries(venuePlans)) {
      expect(await home.locator('button[data-venue="' + id + '"]').getAttribute('aria-label')).toBe('进入' + plan.name)
    }
    expect(await tab.locator('.od-venue-button,.od-presence-button,.od-venue-list,.im-office-voice').count()).toBe(0)
    expect(moves).toEqual([])
    // The last displayed room is preloaded, but the account is elsewhere.
    await enter('office')
    expect(moves).toEqual(['office'])
    const avatar = scene.locator('#speaker-avatar svg')
    await avatar.waitFor()
    const face = await avatar.getAttribute('data-figure')
    const floors = scene.locator('#scene-floors')
    expect(await floors.count()).toBe(0)
    await go('office')
    expect(await floors.count()).toBe(0)
    expect(moves).toEqual(['office'])
    await side.getByRole('log',{name:'聊天记录'}).waitFor()
    expect(await side.locator('button,input,textarea,select,[contenteditable]').count()).toBe(0)
    const check = async (id: string, seat: string, hidden: string[]) => {
      expect(await scene.locator('#recipient, #who, #quick-picker').count()).toBe(0)
      expect(await avatar.getAttribute('data-figure')).toBe(face)
      const picker = scene.locator('#quick-mentions')
      await scene.locator('#quick-at').click()
      await picker.waitFor()
      expect(await picker.locator('[data-id="reader"]').innerText()).toContain('自主发言或工作')
      expect(await picker.locator('[data-id="'+id+'"]').innerText()).toContain(seat)
      for (const other of hidden) expect(await picker.locator('[data-id="'+other+'"]').count()).toBe(0)
      await scene.locator('#message').press('Escape')
      await picker.waitFor({state:'hidden'})
      await scene.locator('#message').fill('')
    }
    await check('u0','D03',['u1'])
    const marker = scene.locator('#owner-mark')
    const follow = scene.locator('#speaker-avatar')
    const toggleSelf = async (focused: boolean) => {
      await marker.waitFor()
      const pin = await marker.boundingBox()
      // The mark floats half a world unit above the head. At close range
      // that distance grows together with the character.
      await tab.mouse.click(pin.x + pin.width / 2, pin.y + pin.height + (focused ? 20 : 66))
      await scene.locator('#speaker-avatar[aria-pressed="' + focused + '"]').waitFor({timeout:3500})
    }
    await scene.locator('#message').fill('点击分身时保留草稿')
    await toggleSelf(true)
    await toggleSelf(false)
    await follow.click()
    await toggleSelf(false)
    expect(await scene.locator('#message').inputValue()).toBe('点击分身时保留草稿')
    await go('mcdonalds')
    expect(await avatar.count()).toBe(0)
    expect(await scene.locator('#composer').isVisible()).toBe(false)
    // A managed venue that is not open to this twin remains viewable.
    expect(await marker.isVisible()).toBe(false)
    expect(moves).toEqual(['office'])
    await go('theater')
    await check('u3','6排9座',['u1','u0'])
    await toggleSelf(true)
    await follow.click()
    expect(await follow.getAttribute('aria-pressed')).toBe('false')
    expect(moves).toEqual(['office','theater'])
    await go('office')
    await check('u0','D03',['u1','u3'])
    expect(moves).toEqual(['office','theater','office'])
    // Returning to the square must not load a different venue's roster.
    expect(visits.filter((id,i) => id !== visits[i-1])).toEqual(['office','mcdonalds','theater','office'])
    // The location changed remotely. Re-entering the same room must read
    // the newest revision before moving, even without a scene rebuild.
    presence.revision++
    presence.venue = 'theater'
    await go('office')
    expect(moves).toEqual(['office','theater','office','office'])
    const teamDraft = scene.locator('#message')
    await teamDraft.fill('测试保留的草稿')
    // An authorized organization with no active twin can still present.
    auditorium = '第二组织'
    layouts.theater.seats = []
    await go('theater')
    const guide = scene.locator('#cinema-guide')
    expect(await scene.locator('#composer').isVisible()).toBe(false)
    expect(await guide.count()).toBe(0)
    await side.locator('#empty').getByText('大家的消息会显示在这里').waitFor()
    expect(await side.locator('#empty .team-faces svg').count()).toBe(3)
    if (process.env.OFFICE_PRESENCE_CAPTURE)
      await tab.screenshot({path:resolve(process.env.OFFICE_PRESENCE_CAPTURE,'empty-theater.png')})
    await scene.locator('#present-media').click()
    await scene.locator('#film-list').waitFor()
    expect(await guide.isVisible()).toBe(false)
    await scene.locator('#film-list .projection-item').filter({hasText:'演讲提纲'}).click()
    const deck = scene.locator('#page-deck')
    await deck.waitFor()
    expect(await guide.isVisible()).toBe(false)
    await scene.locator('#view[data-presenter][data-projection=inside]').waitFor()
    expect(await scene.locator('#lectern-panel #page-deck').isVisible()).toBe(true)
    expect(await scene.locator('#speaker-seat').isVisible()).toBe(false)
    expect(await marker.isVisible()).toBe(false)
    expect(await deck.evaluate((el: HTMLElement) => el.getBoundingClientRect().bottom <= innerHeight)).toBe(true)
    await deck.getByRole('button',{name:'结束放映'}).click()
    await scene.locator('#speaker-exit').click()
    await scene.locator('#view[data-projection=overview]').waitFor()
    await go('office')
    await scene.locator('#composer').waitFor()
    await teamDraft.waitFor()
    expect(await teamDraft.inputValue()).toBe('测试保留的草稿')
    expect(await guide.isVisible()).toBe(false)
    expect(moves).toEqual(['office','theater','office','office','theater','office'])
    expect(f.delivered).toEqual([])
    expect(errors).toEqual([])
    // If the server no longer confirms membership, keep the map open
    // instead of mounting any cast or restoring the last auditorium.
    presence.allowed = ['office']
    await back.click()
    await home.waitFor()
    // A failed entry must also preserve a manually adjusted map.
    const initial = await mapPose()
    await map.evaluate((el: HTMLElement) => el.dispatchEvent(new WheelEvent('wheel', {
      bubbles: true, cancelable: true, deltaY: 90, clientX: 300, clientY: 310,
    })))
    const beforeDenial = await mapPose()
    expect(beforeDenial.width).toBeLessThan(initial.width)
    await tab.emulateMedia({ reducedMotion: 'no-preference' })
    await home.getByRole('button', {name:'进入方达剧院', exact:true}).click()
    await scene.locator('#theater-choice').getByRole('button',{name:auditorium}).click()
    await home.locator('#venue-error').waitFor()
    await expect.poll(mapPose).toEqual(beforeDenial)
    await expectMapCover()
    expect(await scene.locator('#view').getAttribute('data-venue')).toBe('office')
    expect(await side.locator('#room-feed').innerText()).toBe('')
    expect(moves).toEqual(['office','theater','office','office','theater','office'])
    expect(errors).toEqual([expect.stringContaining('所属组织已更新，请重新进入剧院。')])
  } catch (error) {
    console.error({visits, errors, scene:await scene.locator('#view').getAttribute('data-venue',{timeout:2000}).catch(()=>null)})
    throw error
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 540000)

it('keeps the map and venue chat usable when Chromium disables WebGL', async () => {
  const pw = await import(
    process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright'
  )
  const client = await build({
    stdin: { contents: libraryBoot, resolveDir: process.cwd() },
    loader: { '.css': 'text' }, define: { 'process.env.NODE_ENV': '"production"' },
    bundle: true, write: false, format: 'iife', minify: true, target: 'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'), resolve('node_modules/three/LICENSE'))
  const browser = await pw.chromium.launch({
    executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    args: ['--disable-webgl', '--disable-gpu'],
  })
  const f = officeFixture()
  const entries: string[] = []
  const errors: string[] = []
  try {
    const tab = await browser.newPage({ viewport: { width: 1320, height: 922 } })
    tab.setDefaultTimeout(8000)
    tab.on('pageerror', (e: Error) => errors.push(e.message))
    tab.on('console', (m: any) => {
      if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text().slice(0, 180))
    })
    await tab.route('**/*', (r: any) => r.request().url() === 'http://localhost/'
      ? r.fulfill({ contentType: 'text/html; charset=utf-8', body: libraryShell })
      : (errors.push('unexpected request'), r.abort()))
    await tab.exposeFunction('officeRequest', (data: { action: string; venue: string }) => {
      if (data.action === 'enter-venue') entries.push(data.venue)
      return f.request(data)
    })
    await tab.exposeFunction('loadCatalog', async () => [])
    await tab.goto('http://localhost/')
    await tab.addScriptTag({ content: client.outputFiles[0]!.text })
    await tab.evaluate((pages: unknown) => {
      const host = window as any
      host.theater = { connect() { throw Error('2D mode joined the live screening') } }
      host.attach(pages)
    }, pages)
    const scene = tab.frameLocator('[data-digital-office=scene]')
    const home = scene.locator('#venue-home[open]')
    const back = scene.locator('#town-back')
    const field = scene.locator('#message')
    await scene.locator('#view').waitFor({ state: 'attached' })
    expect(await scene.locator('#view').evaluate((v: HTMLCanvasElement) => !v.getContext('webgl2'))).toBe(true)
    await home.locator('.park-ground:not([hidden])').waitFor()
    expect(await scene.locator('#loading').isVisible()).toBe(false)
    expect(await scene.locator('#town-hills, #town-fountain').evaluateAll(
      (els: HTMLElement[]) => els.every(el => !el.offsetWidth))).toBe(true)
    expect(entries).toEqual([])
    await home.locator('#town-board').click()
    await scene.locator('#town-reader[open][data-ready]').waitFor()
    await tab.keyboard.press('Escape')
    await scene.locator('#town-reader').waitFor({ state: 'hidden' })
    const side = tab.frameLocator('[data-digital-office=conversation]')
    const note = '下午三点开始，无需回复'
    const route = ['office', 'mcdonalds', 'library', 'theater', 'office'] as const
    for (const venue of route) {
      const card = home.locator('[data-venue="' + venue + '"]')
      if (venue === 'library') await card.press('Space')
      else await card.click()
      await back.waitFor()
      await scene.locator('#town-2d-room[data-venue="' + venue + '"] canvas').waitFor()
      expect(await home.count()).toBe(0)
      await expect.poll(() => tab.locator('[data-digital-office=scene]').getAttribute('title')).toContain(venuePlans[venue].name)
      if (process.env.OFFICE_PRESENCE_CAPTURE)
        await tab.screenshot({ path: resolve(process.env.OFFICE_PRESENCE_CAPTURE, 'flat-' + venue + '.png') })
      if (entries.length === 1) {
        await field.fill(note)
        await field.press('Enter')
        await expect.poll(() => field.inputValue()).toBe('')
        await side.getByText(note, { exact: true }).waitFor()
        await field.fill('数字富凯草稿')
      } else {
        expect(await field.inputValue()).toBe(venue === 'office' ? '数字富凯草稿' : '')
      }
      if (venue === 'library') {
        await tab.getByRole('button', { name: '查找共享文件' }).click()
        await tab.getByRole('button', { name: '关闭他人共享' }).click()
        await field.waitFor()
        await tab.setViewportSize({ width: 738, height: 922 })
        await tab.getByRole('button', { name: '查找共享文件' }).press('Enter')
        await tab.getByRole('button', { name: '关闭他人共享' }).click()
        await field.waitFor()
        if (process.env.OFFICE_PRESENCE_CAPTURE)
          await tab.screenshot({ path: resolve(process.env.OFFICE_PRESENCE_CAPTURE, 'flat-compact.png') })
        await tab.setViewportSize({ width: 1320, height: 922 })
      }
      await back.click()
      await home.locator('.park-ground:not([hidden])').waitFor()
      await expect.poll(() => side.locator('#room-feed').innerText()).toBe('')
    }
    expect(entries).toEqual(route)
    expect(f.delivered).toEqual([])
    expect(errors).toEqual([])
  } finally {
    f.service.dispose()
    await browser.close()
  }
}, 60000)
