import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('pages the app tray in fixed-width groups and preserves first-party launch and shortcut interactions on later pages', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({stdin:{resolveDir:process.cwd(),contents:`
    import {mountHomeAppShortcuts} from './src/preload/home-app-shortcuts'
    import {mountNavigationShortcuts} from './src/preload/navigation-shortcuts'
    import {setFactoryProfile, writeFactoryApp, unpublishFactoryApp} from './src/preload/app-factory/catalog'
    import {factoryIconLibrary} from './src/preload/app-factory/icon-library'
    import {normalizeNavigationShortcuts} from './src/shared/navigation-shortcuts'
    const id=n=>'factory-app-44444444-1111-4444-8888-'+String(n).padStart(12,'0')
    window.populate=()=>{for(let n=1;n<=18;n++)writeFactoryApp({id:id(n),name:'工具 '+n,description:'本地应用',icon:factoryIconLibrary[n-1].icon})}
    window.removeApp=n=>unpublishFactoryApp(id(n))
    window.profile=key=>setFactoryProfile(key)
    setFactoryProfile('tray')
    window.opened=[]
    mountHomeAppShortcuts(document,app=>window.opened.push(app))
    let state=normalizeNavigationShortcuts({})
    mountNavigationShortcuts(document,{read:()=>state,save:value=>{state=value;return true},open:app=>window.opened.push(app)})
  `},bundle:true,format:'iife',write:false,loader:{'.css':'text','.svg':'dataurl'}})
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page=await browser.newPage({viewport:{width:1080,height:700},hasTouch:true,reducedMotion:'reduce'})
    page.setDefaultTimeout(4000)
    const errors:string[]=[]
    page.on('pageerror',(e:Error)=>errors.push(e.message))
    await page.route('https://tray.test/',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',body:`
      <title>首页</title><style>body{margin:0;background:#202020;color:#eee}.wSkVaW_composerHero{margin:155px 0 0 95px;width:780px}
      .uV2eYG_card{height:100px;width:100%;border-radius:14px;background:#303030}aside{position:absolute;left:7px;top:50px}</style>
      <body data-ds-dark-theme><main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="home">
      <div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></article></main>
      <aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><div class="hHd-Xa_newSessionGroup"><button data-sidebar-home>首页</button></div></aside></body>`}))
    await page.goto('https://tray.test/')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    const nav=page.getByRole('navigation',{name:'应用快捷入口'})
    const viewport=nav.locator('.home-app-viewport')
    const visible=nav.locator('.home-app-page:not([inert]) button')
    const plus=nav.getByRole('button',{name:'应用工厂'})
    const previous=nav.getByRole('button',{name:'上一页应用',includeHidden:true})
    const next=nav.getByRole('button',{name:'下一页应用',includeHidden:true})
    const groupIndex=()=>nav.locator('.home-app-page').evaluateAll((groups:HTMLElement[])=>groups.findIndex(g=>!g.inert))
    const left=(node:HTMLElement)=>node.getBoundingClientRect().left
    const leftOfPlus=await plus.evaluate(left)
    expect(await previous.isVisible()).toBe(false)
    expect(await next.isVisible()).toBe(false)
    expect(await visible.count()).toBe(9)
    expect(await visible.nth(1).evaluate(left)-await visible.first().evaluate(left)).toBe(60)
    expect(await visible.first().locator('.home-app-shortcut-icon').evaluate((n:HTMLElement)=>n.clientWidth)).toBe(28)
    await page.evaluate(()=>(window as any).populate())
    expect(await previous.isDisabled()).toBe(true)
    expect(await next.isEnabled()).toBe(true)
    const slots=await visible.count()
    const firstLeft=await visible.first().evaluate(left)
    const evidence=process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if(evidence)await mkdir(evidence,{recursive:true})
    expect(await plus.evaluate(left)).toBe(leftOfPlus)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await viewport.evaluate((v:HTMLElement)=>{
      ;(window as any).samples=[]
      v.addEventListener('scroll',()=>(window as any).samples.push(v.scrollLeft))
    })
    await next.click()
    await expect.poll(()=>viewport.evaluate((n:HTMLElement)=>Math.abs(n.scrollLeft-n.clientWidth))).toBeLessThan(1)
    expect(await page.evaluate(()=>(window as any).samples.some((x:number)=>x>0&&x<document.querySelector('.home-app-viewport')!.clientWidth))).toBe(true)
    expect(await visible.first().evaluate(left)).toBe(firstLeft)
    expect(await visible.count()).toBe(slots)
    await next.press('Shift+F10')
    await page.getByRole('menuitem',{name:'快捷管理'}).press('Escape')
    expect(await next.evaluate((button:HTMLElement)=>document.activeElement===button)).toBe(true)
    await next.press('Shift+F10')
    await page.keyboard.press('Enter')
    expect(await next.evaluate((button:HTMLElement)=>document.activeElement===button)).toBe(true)
    await page.keyboard.press('Escape')
    if(evidence)await page.screenshot({path:join(evidence,'home-app-next-page.png')})
    expect(await page.evaluate(()=>(window as any).opened)).toEqual([])
    await page.emulateMedia({reducedMotion:'reduce'})
    await visible.first().press('End')
    const last=nav.getByRole('button',{name:'工具 18',exact:true})
    expect(await last.evaluate((n:HTMLElement)=>n===document.activeElement)).toBe(true)
    expect(await next.isDisabled()).toBe(true)
    expect(await visible.first().evaluate(left)).toBe(firstLeft)
    expect(await visible.count()).toBeLessThan(slots)
    expect(await plus.evaluate(left)).toBe(leftOfPlus)
    await last.hover()
    expect(await last.locator('.home-app-shortcut-tooltip').isVisible()).toBe(true)
    await last.press('Enter')
    expect(await page.evaluate(()=>(window as any).opened.length)).toBe(1)
    if(evidence)await page.screenshot({path:join(evidence,'home-app-last-page.png')})

    // Opening shortcut management on this page keeps both navigation arrows and drag targets usable.
    await last.press('Shift+F10')
    await page.getByRole('menuitem',{name:'快捷管理'}).click()
    await previous.click()
    await next.click()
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
    expect(await visible.count()).toBeLessThan(slots)
    expect(await last.evaluate((n:HTMLElement)=>n===document.activeElement && !n.closest('[inert]'))).toBe(true)
    await page.evaluate(()=>(window as any).removeApp(18))
    expect(await nav.locator(`[data-home-app="${id}"]`).count()).toBe(0)
    await visible.first().press('Home')
    const box=await viewport.boundingBox()
    const cdp=await page.context().newCDPSession(page)
    const y=box.y+box.height/2
    const touch=async(type:string,x:number)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y}]})
    await touch('touchStart',box.x+box.width-12)
    for(let step=1;step<=6;step++)await touch('touchMove',box.x+box.width-12-(box.width-24)*step/6)
    await touch('touchEnd',0)
    await expect.poll(groupIndex).toBeGreaterThan(0)
    expect(await page.evaluate(()=>(window as any).opened.length)).toBe(1)
    await page.evaluate(()=>(window as any).profile('other'))
    expect(await groupIndex()).toBe(0)
    expect(await nav.locator('[data-home-app^="factory-app-"]').count()).toBe(0)
    await page.locator('.uV2eYG_card').evaluate((n:HTMLElement)=>{n.style.width='780px'})
    await expect.poll(()=>next.isVisible()).toBe(false)
    await plus.click()
    expect(await page.evaluate(()=>(window as any).opened.at(-1))).toBe('app-factory')
    expect(errors).toEqual([])
  } finally {await browser.close()}
},20000)
