import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('matches the native header action surface and workspace settings glyph on a published app', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin:{resolveDir:process.cwd(),contents:`
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {mountWorkspaceTopbarStyles} from './src/preload/workspace-topbar'
      import {mountSessionWorkspaceViewShortcuts} from './src/preload/workspace-view-shortcuts'
      import {presentationHeader} from './src/preload/presentation/header'
      import shellStyles from './src/preload/figma-refinements.css?raw'
      import sheetStyles from './src/preload/spreadsheet/view.css?raw'
      const style=document.createElement('style');style.textContent=shellStyles+sheetStyles;document.head.append(style)
      const id='factory-app-12345678-0000-4000-8000-000000000001',owner='button-fixture'
      const entry={id,name:'应用示例',description:'测试',releaseId:id.slice(12),
        icon:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="8" r="4"/></svg>')}
      setFactoryProfile(owner);writeFactoryApp(entry)
      const release={...entry,owner,hideBackButton:true,versionId:entry.releaseId,releaseNumber:1,createdAt:1,label:'v1',html:'<p>应用示例</p>',board:{items:[]}}
      window.projectRequest=async method=>method==='readData'?{}:release
      window.openWithDefaultNavigation=()=>{
        delete release.hideBackButton
        window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:id}}))
      }
      const host=new WorkspaceSurfaceHost(document)
      mountAppFactory(document,host,()=> '')
      mountWorkspaceTopbarStyles(document)
      mountSessionWorkspaceViewShortcuts(document,()=>host.revealConversation(),()=>{},()=>{})
      presentationHeader(document,{}).paint(document.querySelector('[data-ework-presentation-actions]'),{hasDeck:true,writable:true,locked:false,busy:false})
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:id}}))
    `}, bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'dataurl'},
    plugins:[{name:'project-ipc',setup(context){
      context.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'ipc'}))
      context.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:'export const ipcRenderer={invoke:(_channel,method)=>window.projectRequest(method)}'}))
    }}]
  })
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page = await browser.newPage()
    await page.route('https://factory.test/', (route:any)=>route.fulfill({contentType:'text/html',body:`
      <style>main{position:fixed;inset:12px 12px 12px 124px}body{--dsw-alias-label-primary:#222}body[data-ds-dark-theme]{--dsw-alias-label-primary:#eee}</style>
      <aside data-srb-session-header><div data-ework-presentation-actions></div></aside>
      <main class="pI_x6G_centerCol"><section class="wSkVaW_root" data-odyssey-page="home"></section></main>`}))
    await page.goto('https://factory.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    const header = page.locator('.af-header.workspace-app-topbar')
    const manage = header.getByRole('button',{name:'应用管理'})
    const reference = page.getByRole('button',{name:'更多演示操作'})
    await manage.waitFor()
    expect(await header.locator('[data-workspace-origin-back]').count()).toBe(0)
    const add = header.getByRole('button',{name:'新建应用会话'})
    const rightGap = (node:HTMLElement) => node.parentElement!.getBoundingClientRect().right - node.getBoundingClientRect().right
    expect(await manage.evaluate(rightGap)).toBeLessThanOrEqual(16)
    await page.evaluate(()=>{document.body.dataset.eworkActiveConversationMode='app-factory'})
    await add.waitFor()
    const actionGap = () => header.evaluate((el:HTMLElement)=>{
      const gear=el.querySelector('.af-manage-button')!.getBoundingClientRect()
      return el.querySelector('.workspace-session-add')!.getBoundingClientRect().left-gear.right
    })
    expect(await add.evaluate(rightGap)).toBeLessThanOrEqual(16)
    expect(await actionGap()).toBe(8)
    await header.getByRole('button',{name:'展开工作区页签'}).click()
    expect(await actionGap()).toBe(8)
    await page.evaluate(()=>{delete document.body.dataset.eworkActiveConversationMode})
    await add.waitFor({state:'detached'})
    expect(await manage.evaluate(rightGap)).toBeLessThanOrEqual(16)
    const icon = (node:HTMLElement) => [getComputedStyle(node).maskImage,node.clientWidth,node.clientHeight]
    const shape = (node:HTMLElement) => [node.offsetWidth,node.offsetHeight,getComputedStyle(node).borderRadius,getComputedStyle(node).color]
    const nativeGear = await header.locator('.eb-workspace-edit > i').evaluate(icon)
    expect(nativeGear[0]).not.toBe('none')
    expect(await manage.locator('i').evaluate(icon)).toEqual(nativeGear)
    expect(await manage.textContent()).toBe('')
    expect(await manage.getAttribute('title')).toBe('应用管理')
    for (const dark of [false,true]) {
      await page.evaluate((dark:boolean)=>document.body.toggleAttribute('data-ds-dark-theme',dark),dark)
      await page.mouse.move(0,0)
      expect(await manage.evaluate(shape)).toEqual(await reference.evaluate(shape))
      expect((await manage.evaluate(shape)).slice(0,3)).toEqual([30,30,'7px'])
      const background = (node:HTMLElement)=>getComputedStyle(node).backgroundColor
      const normal = await reference.evaluate(background)
      expect(normal).not.toBe('rgba(0, 0, 0, 0)')
      expect(await manage.evaluate(background)).toBe(normal)
      await reference.hover()
      const hover = await reference.evaluate(background)
      await manage.hover()
      expect(await manage.evaluate(background)).toBe(hover)
      expect(hover).not.toBe(normal)
    }
    await manage.press('Enter')
    await page.getByRole('dialog',{name:'应用管理'}).waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog',{name:'应用管理'}).waitFor({state:'detached'})
    expect(await manage.evaluate((node:HTMLElement)=>node===document.activeElement)).toBe(true)
    await page.evaluate(()=>(window as any).openWithDefaultNavigation())
    await header.getByRole('button',{name:'返回上一页'}).waitFor()
    await manage.waitFor()
  } finally { await browser.close() }
}, 15000)
