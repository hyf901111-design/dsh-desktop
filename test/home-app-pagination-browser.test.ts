import { digitalEfundAppId, troyAppId } from '../src/shared/builtin-workspace-apps'
import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('pages the app tray in fixed-width groups and preserves first-party launch and shortcut interactions on later pages', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({stdin:{resolveDir:process.cwd(),contents:`
    import {bindCatalogApp} from './src/preload/command-apps'
    import {catalogAppRequest} from './src/shared/command-navigation'
    import {commandNumbers} from './src/preload/command-numbers'
    import {pointAtShortcut} from './src/preload/command-pointer'
    window.blockedApps=apps=>apps.filter(id=>!pointAtShortcut(document,id))
    import {mountHomeAppShortcuts} from './src/preload/home-app-shortcuts'
    import {mountFloatingSurfaces} from './src/preload/floating-surfaces'
    import {mountNavigationShortcuts} from './src/preload/navigation-shortcuts'
    import {setFactoryProfile, writeFactoryApp, unpublishFactoryApp} from './src/preload/app-factory/catalog'
    import {factoryIconLibrary} from './src/preload/app-factory/icon-library'
    import {normalizeNavigationShortcuts} from './src/shared/navigation-shortcuts'
    const id=n=>'factory-app-44444444-1111-4444-8888-'+String(n).padStart(12,'0')
    window.populate=()=>{for(let n=1;n<=18;n++)writeFactoryApp({id:id(n),name:n===18?'Bruno Simon 3D 作品集':'工具 '+n,description:'本地应用',icon:factoryIconLibrary[n-1].icon})}
    window.removeApp=n=>unpublishFactoryApp(id(n))
    window.catalogChecks=()=>{
      const numbers=commandNumbers(document)
      const app=document.querySelector('[data-home-app="'+id(18)+'"]')
      const shown=numbers.show([app])
      const badge=numbers.take(1)
      const actual=badge && bindCatalogApp(badge)
      const names=catalogAppRequest('打开 Bruno Simon 3D 作品集应用')
      const first=bindCatalogApp({kind:'catalog',names})
      const previous=first.valid()
      writeFactoryApp({id:id(19),name:'Bruno Simon 3D 作品集',description:'测试重名',icon:factoryIconLibrary[0].icon})
      const duplicate=bindCatalogApp({kind:'catalog',names})
      unpublishFactoryApp(id(19))
      return {shown,same:actual.id===id(18)&&first.id===id(18),previous,duplicate,stale:!first.valid()}
    }
    window.profile=key=>setFactoryProfile(key)
    setFactoryProfile('tray')
    window.opened=[]
    mountFloatingSurfaces(document)
    mountHomeAppShortcuts(document,app=>window.opened.push(app))
    let state=normalizeNavigationShortcuts({})
    mountNavigationShortcuts(document,{read:()=>state,save:value=>{state=value;return true},open:app=>window.opened.push(app)})
  `},bundle:true,format:'iife',write:false,loader:{'.css':'text','.svg':'dataurl'}})
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page=await browser.newPage({viewport:{width:1140,height:700},hasTouch:true,reducedMotion:'reduce'})
    page.setDefaultTimeout(4000)
    const errors:string[]=[]
    page.on('pageerror',(e:Error)=>errors.push(e.message))
    page.on('console',(message:{type():string;text():string})=>{if(message.type()==='error')errors.push(message.text())})
    await page.route(/^https:\/\/tray\.test\/odyssey-home-[a-z]+-28\.svg$/,async(route:any)=>{
      const file=new URL(route.request().url()).pathname.slice(1)
      await route.fulfill({contentType:'image/svg+xml',body:await readFile(join('build','brand',file))})
    })
    await page.route('https://tray.test/',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',body:`
      <!doctype html><title>首页</title><link rel="icon" href="data:,"><style>body{margin:0;background:#202020;color:#eee}.wSkVaW_composerHero{margin:155px 0 0 95px;width:780px}
      .uV2eYG_card{height:100px;width:100%;border-radius:14px;background:#303030}aside{position:absolute;left:7px;top:50px}</style>
      <body data-ds-dark-theme><main id="root" class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="home">
      <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></article></main>
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><div class="hHd-Xa_newSessionGroup"><button data-sidebar-home>首页</button></div></aside></body>`}))
    await page.goto('https://tray.test/')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    const nav=page.getByRole('navigation',{name:'应用快捷入口'})
    const viewport=nav.locator('.home-app-viewport')
    const visible=nav.locator('.home-app-page:not([inert]) button')
    const plus=nav.getByRole('button',{name:'创建新应用',exact:true})
    const manage=nav.getByRole('button',{name:'管理我的应用',exact:true})
    const previous=nav.getByRole('button',{name:'上一页应用',includeHidden:true})
    const next=nav.getByRole('button',{name:'下一页应用',includeHidden:true})
    const groupIndex=()=>nav.locator('.home-app-page').evaluateAll((groups:HTMLElement[])=>groups.findIndex(g=>!g.inert))
    const left=(node:HTMLElement)=>node.getBoundingClientRect().left
    const iconPaint=(button:HTMLElement)=>{
      const icon=button.querySelector<HTMLElement>('.home-app-shortcut-icon')!
      const style=getComputedStyle(icon)
      return [button.clientWidth,button.clientHeight,icon.clientWidth,icon.clientHeight,style.opacity,style.transform,
        getComputedStyle(button).backgroundColor,style.backgroundColor]
    }
    // At 780px the games folder occupies a second page. Expand by
    // exactly one cell before checking the full single-row layout.
    await expect.poll(()=>next.isVisible()).toBe(true)
    const folder=nav.getByRole('button',{name:'游戏',exact:true})
    const panel=page.locator('dialog[data-game-folder-panel="home"]')
    const games=panel.locator('button[data-game-app]')
    const gameIds=['odyssey-cyclops','odyssey-sirens','odyssey-ithaca',troyAppId]
    const currentGame=()=>games.evaluateAll((items:HTMLElement[])=>items.find(item=>item===document.activeElement)?.dataset.gameApp)
    const decorated=(root:HTMLElement)=>[root,...root.querySelectorAll('.odyssey-games-icon, section, [data-game-app], [data-game-app] > div')]
      .filter(node=>{
        const style=getComputedStyle(node)
        return style.boxShadow!=='none'||style.textShadow!=='none'||style.outlineStyle!=='none'||style.borderWidth!=='0px'||style.filter.includes('drop-shadow(')
      }).map(node=>node.className||node.tagName)
    await visible.first().press('End')
    expect(await groupIndex()).toBe(1)
    expect(await folder.evaluate((node:HTMLElement)=>node.matches(':focus-visible'))).toBe(true)
    expect(await folder.evaluate(decorated)).toEqual([])
    expect(await folder.evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await folder.press('Enter')
    expect(await games.evaluateAll((items:HTMLElement[])=>items.map(item=>item.dataset.gameApp))).toEqual(gameIds)
    expect(await currentGame()).toBe(gameIds[0])
    await page.keyboard.press('ArrowRight')
    expect(await currentGame()).toBe(gameIds[1])
    expect(await panel.evaluate(decorated)).toEqual([])
    await page.keyboard.press('ArrowDown')
    expect(await currentGame()).toBe(troyAppId)
    await page.keyboard.press('Home')
    expect(await currentGame()).toBe(gameIds[0])
    await page.keyboard.press('Escape')
    await panel.waitFor({state:'detached'})
    expect(await folder.evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true)
    expect(await groupIndex()).toBe(1)
    await folder.press('Home')
    await page.addStyleTag({path:'src/preload/app-factory/town-computer-viewport.css'})
    await page.evaluate(()=>{
      document.documentElement.dataset.townDepth='3'
      document.documentElement.style.setProperty('--town-scale','.625')
    })
    await page.locator('.uV2eYG_card').evaluate((n:HTMLElement)=>{n.style.width='840px'})
    await expect.poll(()=>next.isVisible()).toBe(false)
    expect(await visible.count()).toBe(12)
    expect((await nav.boundingBox())!.width).toBeCloseTo(840 * .625)
    expect(await folder.evaluate(decorated)).toEqual([])
    const folderIcon=folder.locator('.odyssey-games-icon')
    await expect.poll(()=>folderIcon.evaluate((el:HTMLElement)=>getComputedStyle(el).transform)).toBe('none')
    await folder.hover()
    await expect.poll(()=>folderIcon.evaluate((el:HTMLElement)=>getComputedStyle(el).transform)).not.toBe('none')
    expect(await folder.evaluate(decorated)).toEqual([])
    await folder.click()
    const scaledGame=games.first()
    expect((await scaledGame.boundingBox())!.width).toBeCloseTo(await scaledGame.evaluate((el:HTMLElement)=>el.offsetWidth*.625),0)
    await scaledGame.hover()
    expect(await panel.evaluate(decorated)).toEqual([])
    expect(await scaledGame.evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await scaledGame.click()
    await panel.waitFor({state:'detached'})
    expect(await page.evaluate(()=>(window as any).opened.splice(0))).toEqual([gameIds[0]])
    const townIcon=visible.nth(1).locator('.home-app-shortcut-icon')
    await townIcon.hover()
    const hint=page.locator('[data-home-app-tooltip]:popover-open')
    await hint.waitFor()
    const iconBox=(await townIcon.boundingBox())!, hintBox=(await hint.boundingBox())!
    expect(hintBox.x+hintBox.width/2).toBeCloseTo(iconBox.x+iconBox.width/2,1)
    expect(hintBox.width).toBeCloseTo(await hint.evaluate((el:HTMLElement)=>el.offsetWidth*.625),0)
    await visible.nth(1).click()
    expect(await page.evaluate(()=>(window as any).opened.splice(0))).toEqual([digitalEfundAppId])
    await page.mouse.move(0,0)
    await page.evaluate(()=>{
      delete document.documentElement.dataset.townDepth
      document.documentElement.style.removeProperty('--town-scale')
    })
    const leftOfPlus=await plus.evaluate(left)
    expect(await previous.isVisible()).toBe(false)
    expect(await next.isVisible()).toBe(false)
    expect(await visible.count()).toBe(12)
    expect(await visible.nth(1).getAttribute('data-home-app')).toBe(digitalEfundAppId)
    expect(await visible.last().getAttribute('data-home-app')).toBe('games')
    // A click over Chat must dismiss the folder without opening the app underneath.
    const behind=(await visible.first().boundingBox())!
    await folder.click()
    await page.mouse.click(behind.x+behind.width/2,behind.y+behind.height/2)
    await panel.waitFor({state:'detached'})
    expect(await folder.getAttribute('aria-expanded')).toBe('false')
    expect(await page.evaluate(()=>(window as any).opened)).toEqual([])
    for (const [index,name] of ['独眼巨人之窟','塞壬之歌','伊萨卡之战','保卫特洛伊'].entries()) {
      await folder.click()
      await panel.getByRole('button',{name,exact:true}).click()
      await panel.waitFor({state:'detached'})
      expect(await page.evaluate(()=>(window as any).opened.splice(0))).toEqual([gameIds[index]])
    }
    await folder.blur()
    await page.mouse.move(0,0)
    const office = nav.getByRole('button', { name: '易方达小镇', exact: true })
    // The miniature grid has its own glass background but shares the launcher's hit area.
    expect((await folder.evaluate(iconPaint)).slice(0,2)).toEqual((await office.evaluate(iconPaint)).slice(0,2))
    await office.click()
    expect(await page.evaluate(() => (window as any).opened.splice(0))).toEqual([digitalEfundAppId])
    await office.blur()
    // With a paged tray the next arrow takes the last preset's old position.
    await page.mouse.move(0,0)
    const messaging = nav.getByRole('button', { name: '聊天', exact: true })
    expect(await visible.first().getAttribute('data-home-app')).toBe('messaging')
    const mask = await messaging.evaluate((node: HTMLElement) => node.style.getPropertyValue('--home-app-icon'))
    expect(mask).toBe(await page.locator('[data-messaging-entry]').evaluate((node: HTMLElement) => node.style.getPropertyValue('--navigation-glyph')))
    await messaging.press('Enter')
    expect(await page.evaluate(() => (window as any).opened.splice(0))).toEqual(['messaging'])
    await messaging.blur()
    for (const name of ['浏览器', '插件', '定时任务']) {
      const icon = nav.getByRole('button', { name, exact: true }).locator('.home-app-shortcut-icon')
      expect(await icon.evaluate((node: HTMLElement) => getComputedStyle(node).maskImage)).toContain('data:image/svg+xml')
    }
    expect(await visible.nth(1).evaluate(left)-await visible.first().evaluate(left)).toBe(60)
    expect(await visible.first().locator('.home-app-shortcut-icon').evaluate((n:HTMLElement)=>n.clientWidth)).toBe(28)
    const firstLeft=await visible.first().evaluate(left)
    await page.evaluate(()=>(window as any).populate())
    const apps: string[]=await viewport.locator('[data-home-app]').evaluateAll((items:HTMLElement[])=>items.map(n=>n.dataset.homeApp!))
    expect(apps.slice(0, 2)).toEqual(['messaging', digitalEfundAppId])
    expect(apps.filter(app => app === digitalEfundAppId)).toHaveLength(1)
    expect(apps.filter(app=>gameIds.includes(app)||app==='games')).toEqual(['games'])
    expect(apps[apps.indexOf('games')-1]).toBe('presentation')
    expect(await previous.isVisible()).toBe(false)
    expect(await next.isEnabled()).toBe(true)
    expect(await visible.first().evaluate(left)).toBe(firstLeft)
    expect(await manage.evaluate(left)-await next.evaluate(left)).toBe(60)
    expect(await plus.evaluate(left)-await manage.evaluate(left)).toBe(60)
    expect(await next.evaluate(iconPaint)).toEqual(await visible.first().evaluate(iconPaint))
    expect(await next.locator('.home-app-shortcut-icon').evaluate((icon:HTMLElement)=>getComputedStyle(icon).maskImage)).toContain('data:image/svg+xml')
    const slots=await visible.count()
    // All pages stay mounted. Hidden launchers can have on-screen centres
    // under a neighbouring button, especially with narrow split panes.
    const checkRoutes = async () => {
      const index = await groupIndex()
      const before = await page.evaluate(() => (window as any).opened.slice())
      const focus = await page.evaluateHandle(() => document.activeElement)
      expect(await page.evaluate((ids: string[]) => (window as any).blockedApps(ids), apps)).toEqual([])
      expect(await groupIndex()).toBe(index)
      expect(await page.evaluate((before: Element) => before === document.activeElement, focus)).toBe(true)
      await focus.dispose()
      expect(await page.evaluate(() => (window as any).opened)).toEqual(before)
    }
    await checkRoutes()
    const evidence=process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if(evidence)await mkdir(evidence,{recursive:true})
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-first-page.png')})
    await visible.first().hover()
    const appHover=await visible.first().evaluate(iconPaint)
    await next.hover()
    expect(await next.evaluate(iconPaint)).toEqual(appHover)
    const tip=page.locator('[data-home-app-tooltip]:popover-open')
    expect(await tip.count()).toBe(0)
    expect(appHover[6]).toBe('rgba(0, 0, 0, 0)')
    expect(appHover[5]).not.toBe('none')
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-next-hover.png')})
    expect(await plus.evaluate(left)).toBe(leftOfPlus)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await viewport.evaluate((v:HTMLElement)=>{
      ;(window as any).samples=[]
      v.addEventListener('scroll',()=>(window as any).samples.push(v.scrollLeft))
    })
    // A queued scrollend from the previous move may reach the viewport
    // after the next click and before the new animation's first frame.
    await next.evaluate((button: HTMLButtonElement) => {
      button.click()
      button.parentElement!.querySelector('.home-app-viewport')!.dispatchEvent(new Event('scrollend'))
    })
    expect(await groupIndex()).toBe(1)
    await expect.poll(()=>viewport.evaluate((n:HTMLElement)=>Math.abs(n.scrollLeft-n.clientWidth))).toBeLessThan(1)
    expect(await page.evaluate(()=>(window as any).samples.some((x:number)=>x>0&&x<document.querySelector('.home-app-viewport')!.clientWidth))).toBe(true)
    expect(await previous.isVisible()).toBe(true)
    expect(await previous.evaluate(left)).toBe(firstLeft)
    expect(await visible.first().evaluate(left)).toBe(firstLeft+60)
    expect(await visible.count()).toBe(slots-1)
    // Reversing a transition before its first frame still lands on the requested group.
    await nav.evaluate((el:HTMLElement)=>{
      el.querySelector<HTMLButtonElement>('[data-home-app-page=previous]')!.click()
      el.querySelector<HTMLButtonElement>('[data-home-app-page=next]')!.click()
    })
    await expect.poll(()=>viewport.evaluate((n:HTMLElement)=>Math.abs(n.scrollLeft-n.clientWidth))).toBeLessThan(1)
    expect(await groupIndex()).toBe(1)
    await checkRoutes()
    await page.mouse.move(0,0)
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-next-page.png')})
    await next.press('Shift+F10')
    await page.getByRole('menuitem',{name:'快捷管理'}).press('Escape')
    expect(await next.evaluate((button:HTMLElement)=>document.activeElement===button)).toBe(true)
    await next.press('Shift+F10')
    await page.keyboard.press('Enter')
    expect(await next.evaluate((button:HTMLElement)=>document.activeElement===button)).toBe(true)
    await page.keyboard.press('Escape')
    expect(await page.evaluate(()=>(window as any).opened)).toEqual([])
    await page.emulateMedia({reducedMotion:'reduce'})
    await visible.first().press('End')
    const last=nav.getByRole('button',{name:'Bruno Simon 3D 作品集',exact:true})
    expect(await last.evaluate((n:HTMLElement)=>n===document.activeElement)).toBe(true)
    expect(await page.evaluate(() => (window as any).catalogChecks())).toEqual({
      shown:true, same:true, previous:true, duplicate:'duplicate-app', stale:true,
    })
    expect(await next.isVisible()).toBe(false)
    expect(await visible.first().evaluate(left)).toBe(firstLeft+60)
    expect(await visible.count()).toBeLessThanOrEqual(slots)
    expect(await plus.evaluate(left)).toBe(leftOfPlus)
    await last.hover()
    expect(await tip.textContent()).toBe('Bruno Simon 3D 作品集')
    await checkRoutes()
    await last.press('Enter')
    expect(await page.evaluate(()=>(window as any).opened.length)).toBe(1)
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-last-page.png')})

    // Opening shortcut management on this page keeps both navigation arrows and drag targets usable.
    await last.press('Shift+F10')
    await page.getByRole('menuitem',{name:'快捷管理'}).click()
    await previous.click()
    await next.press('Enter')
    expect(await visible.first().evaluate((node:HTMLElement)=>node===document.activeElement)).toBe(true)
    expect(await page.locator('body').getAttribute('data-navigation-editing')).not.toBeNull()
    const id=await last.getAttribute('data-home-app'), slot=page.locator('[data-navigation-slot="0"]')
    const from=await last.boundingBox(),to=await slot.boundingBox()
    await page.mouse.move(from.x+from.width/2,from.y+from.height/2)
    await page.mouse.down()
    await page.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:8})
    await page.mouse.up()
    expect(await slot.getAttribute('data-navigation-app')).toBe(id)
    await page.keyboard.press('Escape')
    await last.focus()
    await page.locator('.uV2eYG_card').evaluate((n:HTMLElement)=>{n.style.width='342px'})
    await expect.poll(()=>nav.evaluate((n:HTMLElement)=>n.clientWidth)).toBe(342)
    await checkRoutes()
    await last.hover()
    await last.press('Escape')
    expect(await tip.count()).toBe(0)
    await page.mouse.move(0,0)
    await visible.first().focus()
    await last.focus()
    await tip.waitFor()
    const painted=await tip.evaluate((el:HTMLElement)=>{
      const r=el.getBoundingClientRect()
      el.style.pointerEvents='auto'
      const left=document.elementFromPoint(r.left+4,r.top+r.height/2)
      const right=document.elementFromPoint(r.right-4,r.top+r.height/2)
      el.style.removeProperty('pointer-events')
      return {bothEdges:left===el&&right===el,fullyVisible:r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth,
        inScroller:!!el.closest('.home-app-viewport')}
    })
    expect(painted).toEqual({bothEdges:true,fullyVisible:true,inScroller:false})
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-narrow-page.png')})
    expect(await visible.count()).toBeLessThan(slots)
    expect(await last.evaluate((n:HTMLElement)=>n===document.activeElement && !n.closest('[inert]'))).toBe(true)
    await page.evaluate(()=>(window as any).removeApp(18))
    expect(await nav.locator(`[data-home-app="${id}"]`).count()).toBe(0)
    await visible.first().press('Home')
    const box=await viewport.boundingBox()
    const cdp=await page.context().newCDPSession(page)
    const y=box.y+box.height/2
    const touch=async(type:string,x:number)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
    const swipeStart=(await next.boundingBox()).x-8
    await touch('touchStart',swipeStart)
    for(let step=1;step<=6;step++)await touch('touchMove',swipeStart-(swipeStart-box.x-12)*step/6)
    await touch('touchEnd',0)
    await expect.poll(groupIndex).toBeGreaterThan(0)
    expect(await page.evaluate(()=>(window as any).opened.length)).toBe(1)
    await page.evaluate(()=>(window as any).profile('other'))
    expect(await groupIndex()).toBe(0)
    expect(await nav.locator('[data-home-app^="factory-app-"],[data-home-app=games]').evaluateAll((items:HTMLElement[])=>items.map(i=>i.dataset.homeApp))).toEqual([digitalEfundAppId,'games'])
    await page.locator('html').evaluate((el:HTMLElement)=>{el.dir='rtl'})
    await next.click()
    await expect.poll(()=>viewport.evaluate((el:HTMLElement)=>Math.abs(el.scrollLeft+el.clientWidth))).toBeLessThan(1)
    await visible.first().press('ArrowLeft')
    expect(await visible.nth(1).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true)
    await page.locator('html').evaluate((el:HTMLElement)=>{el.dir='ltr'})
    await page.evaluate(()=>{
      document.body.removeAttribute('data-ds-dark-theme')
      document.body.style.background='#fff'
      const input=document.querySelector<HTMLElement>('.uV2eYG_card')!
      input.style.background='#f3f3f3'
      input.style.width='206px'
    })
    await expect.poll(()=>nav.evaluate((n:HTMLElement)=>n.clientWidth)).toBe(206)
    await visible.first().press('Home')
    await next.click()
    expect(await visible.count()).toBe(1)
    const buttonBoxes=await Promise.all([previous.boundingBox(),visible.first().boundingBox(),next.boundingBox(),manage.boundingBox(),plus.boundingBox()])
    for(let i=1;i<buttonBoxes.length;i++)expect(buttonBoxes[i-1].x+buttonBoxes[i-1].width).toBeLessThanOrEqual(buttonBoxes[i].x+0.1)
    await page.mouse.move(0,0)
    if(evidence)await nav.screenshot({path:join(evidence,'home-app-compact-light.png')})
    await page.locator('.uV2eYG_card').evaluate((n:HTMLElement)=>{n.style.width='1020px'})
    await expect.poll(()=>next.isVisible()).toBe(false)
    await plus.hover()
    expect(await tip.textContent()).toBe('创建新应用')
    await page.mouse.move(0,0)
    await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='en'})
    await page.getByRole('button',{name:'Games',exact:true}).press('Space')
    await page.keyboard.press('End')
    expect(await currentGame()).toBe(troyAppId)
    await panel.getByRole('button',{name:'Defend Troy',exact:true}).press('Enter')
    await panel.waitFor({state:'detached'})
    expect(await page.evaluate(()=>(window as any).opened.at(-1))).toBe(troyAppId)
    const englishManage=page.getByRole('button',{name:'Manage my apps',exact:true})
    await englishManage.hover()
    expect(await tip.textContent()).toBe('Manage my apps')
    await englishManage.press('Enter')
    expect(await page.evaluate(()=>(window as any).opened.at(-1))).toBe('manage-apps')
    const englishPlus=page.getByRole('button',{name:'Create new app',exact:true})
    await englishPlus.hover()
    expect(await tip.textContent()).toBe('Create new app')
    await englishPlus.click()
    expect(await page.evaluate(()=>(window as any).opened.at(-1))).toBe('app-factory')
    await page.getByRole('button',{name:'Games',exact:true}).click()
    await panel.waitFor()
    await page.evaluate(()=>(window as any).profile('tray'))
    await panel.waitFor({state:'detached'})
    expect(await page.getByRole('navigation',{name:'Apps',exact:true}).locator('.home-app-page').first().getAttribute('inert')).toBeNull()
    expect(await page.evaluate(()=>(window as any).opened.at(-1))).toBe('app-factory')
    expect(errors).toEqual([])
  } finally {await browser.close()}
},20000)
