import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

it('switches drafts and manages versions from anchored native menus while keeping the workspace interactive', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle = await build({
    stdin: {resolveDir:process.cwd(), contents:`
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {presentationHeader} from './src/preload/presentation/header'
      import shell from './src/preload/figma-refinements.css?raw'
      import menuMaterial from './src/preload/desktop-menu-material.css?raw'
      import presentation from './src/preload/presentation/view.css?raw'
      const style=document.createElement('style'); style.textContent=presentation+shell+menuMaterial; document.head.append(style)
      setFactoryProfile('menu-fixture')
      window.switchAccount=setFactoryProfile; window.listApp=writeFactoryApp
      mountAppFactory(document,new WorkspaceSurfaceHost(document),()=> '')
      presentationHeader(document,{}).paint(document.querySelector('#reference'),{hasDeck:true,writable:true,locked:false,busy:false})
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory'))
    `}, bundle:true, write:false, format:'iife', loader:{'.css':'text','.svg':'dataurl'},
    plugins:[{name:'project-ipc',setup(context) {
      context.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'ipc'}))
      context.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:'export const ipcRenderer={invoke:(_channel,...args)=>window.requestProject(...args)}'}))
    }}]
  })
  const dir = await mkdtemp(join(tmpdir(), 'factory-menu-'))
  const store = new FactoryProjectStore(dir)
  const owner = 'menu-fixture'
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><circle cx="6" cy="6" r="4"/></svg>')
  function seed(name:string, versions:number, released:boolean) {
    const id = 'factory-app-' + randomUUID()
    const project = {id,owner,name,description:name,icon,updatedAt:1760000000000,
      html:'<label>筛选词<input></label><button onpointerdown="event.preventDefault()" onclick="this.textContent=\'已执行\'">执行</button>',
      board:{viewport:{x:0,y:0,zoom:1},items:[]}}
    let releaseId = ''
    for (let i=0; i<versions; i++) {
      releaseId = randomUUID()
      store.request('save',owner,id,{expected:i,project,snapshot:{versionId:releaseId,label:'调整 '+(i+1),
        createdAt:project.updatedAt+i*60000,publish:released && i===0}})
    }
    return {id,name,description:name,icon,releaseId}
  }
  const draft = seed('交互草稿',24,false)
  const listed = seed('上架项目',1,true)
  seed('无目录的历史项目',1,true)
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage({viewport:{width:1250,height:760}})
    page.setDefaultTimeout(4000)
    const errors:string[] = []
    let loads = 0
    page.on('pageerror',(error:Error)=>errors.push(error.message))
    await page.exposeFunction('requestProject',(method:string,account:string,id?:string,value?:unknown)=>{
      if (method === 'load') loads++
      return store.request(method,account,id,value)
    })
    await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html',body:`
      <title>创建新应用</title><style>body{margin:0;--odyssey-font-ui:system-ui}
      main{position:fixed;inset:20px 22% 36px 8%}#reference{position:absolute;right:16px;bottom:8px}</style>
      <body data-ds-dark-theme><main class="pI_x6G_centerCol"><section class="wSkVaW_root"></section></main>
      <aside id="reference"></aside></body>`}))
    await page.goto('https://factory.test/')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    await page.evaluate((entry:unknown)=>(window as any).listApp(entry), listed)
    await page.getByRole('button',{name:'最近项目'}).click()
    const recent = page.getByRole('region',{name:'最近项目'})
    await recent.getByRole('listitem').filter({hasText:'上架项目'}).getByText('已上架',{exact:true}).waitFor()
    await recent.getByRole('listitem').filter({hasText:'无目录的历史项目'}).getByText('已下架',{exact:true}).waitFor()
    await recent.getByRole('button',{name:/交互草稿/}).click()
    const frame = page.frameLocator('.od-app-factory iframe')
    const input = frame.getByLabel('筛选词')
    await input.fill('尚未保存')
    const projects = page.locator('.af-project-switch')
    const history = page.locator('.af-history-button')
    const projectMenu = page.getByRole('menu',{name:'项目切换'})
    const versionMenu = page.getByRole('menu',{name:'版本管理'})
    const focused = (node:HTMLElement) => node === node.ownerDocument.activeElement
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if (evidence) await mkdir(evidence,{recursive:true})

    await projects.press('ArrowDown')
    const newApp = projectMenu.getByRole('menuitem',{name:'创建新应用',exact:true})
    const newBoard = projectMenu.getByRole('menuitem',{name:'新建原型'})
    expect(await projectMenu.getByRole('menuitem',{name:'项目对话',exact:true}).count()).toBe(0)
    expect(await newApp.evaluate(focused)).toBe(true)
    await page.keyboard.press('ArrowDown')
    expect(await newBoard.evaluate(focused)).toBe(true)
    const current = projectMenu.getByRole('menuitemradio',{name:/交互草稿.*草稿/,checked:true})
    await projectMenu.getByRole('menuitemradio',{name:/上架项目.*已上架/}).waitFor()
    await projectMenu.getByRole('menuitemradio',{name:/无目录的历史项目.*已下架/}).waitFor()
    if (evidence) await page.screenshot({path:join(evidence,'factory-project-menu.png')})
    const before = loads
    await current.click()
    expect(await projects.evaluate(focused)).toBe(true)
    expect(await input.inputValue()).toBe('尚未保存')
    expect(loads).toBe(before)
    await projects.click()
    await projects.click()
    expect(await projectMenu.count()).toBe(0)

    const material = (element:HTMLElement) => {
      const css = getComputedStyle(element)
      return [css.backgroundColor,css.borderTopColor,css.borderRadius,css.boxShadow,css.backdropFilter,css.fontSize]
    }
    await page.getByRole('button',{name:'更多演示操作'}).click()
    const reference = await page.locator('.presentation-header-menu').evaluate(material)
    await history.click()
    expect(await versionMenu.evaluate(material)).toEqual(reference)
    expect(await page.locator('.af-shade').count()).toBe(0)
    const save = versionMenu.getByRole('menuitem',{name:'保存当前版本'})
    await versionMenu.getByRole('menuitem',{name:/调整 24/}).waitFor()
    expect(await save.evaluate((el:HTMLElement)=>el.offsetHeight)).toBe(32)
    expect(await versionMenu.locator('time').count()).toBe(24)
    const placement = () => versionMenu.evaluate((menu:HTMLElement)=>{
      const box=menu.getBoundingClientRect(), root=menu.parentElement!.getBoundingClientRect()
      const anchor=menu.parentElement!.querySelector('.af-history-button')!.getBoundingClientRect()
      return {contained:box.left>=root.left && box.right<=root.right && box.bottom<=root.bottom,
        below:box.top-anchor.bottom, aligned:Math.abs(box.right-anchor.right)<1}
    })
    expect(await placement()).toEqual({contained:true,below:4,aligned:true})
    if (evidence) await page.screenshot({path:join(evidence,'factory-version-menu.png')})
    await page.keyboard.press('End')
    expect(await versionMenu.getByRole('menuitem',{name:'删除项目'}).evaluate(focused)).toBe(true)
    await page.keyboard.press('ArrowUp')
    await expect.poll(()=>versionMenu.locator('.af-menu-list').evaluate((n:HTMLElement)=>n.scrollTop)).toBeGreaterThan(0)
    await page.keyboard.press('Home')
    expect(await save.evaluate(focused)).toBe(true)
    await save.click()
    await versionMenu.getByRole('menuitem',{name:/手动保存/}).waitFor()
    expect(await versionMenu.locator('time').count()).toBe(25)
    await page.evaluate(()=>{document.querySelector('main')!.style.cssText='width:264px;height:215px'})
    await expect.poll(()=>versionMenu.evaluate((n:HTMLElement)=>n.parentElement!.clientWidth)).toBe(264)
    await expect.poll(async()=>(await placement()).contained).toBe(true)
    if (evidence) await page.screenshot({path:join(evidence,'factory-version-menu-narrow.png')})
    await page.evaluate(()=>{document.querySelector('main')!.style.cssText=''})
    await frame.getByRole('button',{name:'执行'}).click()
    await frame.getByRole('button',{name:'已执行'}).waitFor()
    await versionMenu.waitFor({state:'detached'})
    expect(await input.inputValue()).toBe('尚未保存')

    await history.press('ArrowDown')
    await versionMenu.getByRole('menuitem',{name:/调整 24/}).click()
    await page.getByRole('dialog',{name:'恢复为草稿'}).waitFor()
    expect(await versionMenu.count()).toBe(0)
    await page.keyboard.press('Escape')
    expect(await history.evaluate(focused)).toBe(true)
    await history.click()
    await page.getByRole('button',{name:'更多演示操作'}).click()
    expect(await versionMenu.count()).toBe(0)
    await projects.click()
    await projectMenu.getByRole('menuitemradio',{name:/上架项目/}).click()
    await expect.poll(()=>page.locator('.af-project-name').textContent()).toBe(listed.name)
    expect(await projectMenu.count()).toBe(0)
    expect((store.request('versions',owner,draft.id) as unknown[]).length).toBe(25)
    await projects.click()
    await page.evaluate(()=>(window as any).switchAccount('different'))
    await projectMenu.waitFor({state:'detached'})
    expect(await page.locator('.od-app-factory').isVisible()).toBe(false)

    const authorSession = 'session-'+randomUUID(), runSession = 'session-'+randomUUID()
    const entries = [{id:authorSession,title:'部署原始仓库',updatedAt:1},{id:runSession,title:'运行时检查地图',updatedAt:2}]
    store.request('bindConversation',owner,listed.id,authorSession)
    await page.evaluate(({owner,appId,entries}:{owner:string;appId:string;entries:unknown})=>{
      (window as any).switchAccount(owner)
      document.addEventListener('sherlock:app-factory-chat-catalog-request',event=>{
        event.preventDefault()
        document.dispatchEvent(new CustomEvent('sherlock:app-factory-chat-catalog',{detail:{requestId:(event as CustomEvent).detail.requestId,entries}}))
      })
      document.addEventListener('sherlock:app-factory-open-chat',event=>{document.body.dataset.appFactoryChatSession=(event as CustomEvent).detail.sessionId})
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId}}))
    },{owner,appId:listed.id,entries})
    await page.getByRole('button',{name:'项目对话，上架项目'}).click()
    const chatMenu = page.getByRole('menu',{name:'项目对话'})
    await chatMenu.getByRole('menuitemradio',{name:/部署原始仓库/}).waitFor()
    await chatMenu.getByRole('menuitem',{name:'关联已有对话'}).click()
    await chatMenu.getByRole('searchbox').fill('地图')
    await chatMenu.getByRole('menuitemradio',{name:/运行时检查地图/}).click()
    await expect.poll(()=>page.locator('body').getAttribute('data-app-factory-chat-session')).toBe(runSession)
    const visibleIds=entries.map(entry=>entry.id)
    expect(await store.request('conversations',owner,listed.id,{visibleIds,scope:'published'})).toEqual([runSession,authorSession])
    expect(await store.request('conversations',owner,listed.id,{visibleIds,scope:'draft'})).toEqual([authorSession])
    expect(errors).toEqual([])
  } finally { await browser.close(); store.close(); await rm(dir,{recursive:true,force:true}) }
}, 25000)
