import { renderTroy } from '../scripts/build-odyssey-troy.mjs'
import { troyAppId } from '../src/shared/builtin-workspace-apps'
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { registerNavigationShortcutPreferences } from '../src/main/navigation-shortcut-preferences'
import type { TrustedWindowEvent } from '../src/main/ipc-trust'

const pageHtml = `<html lang="zh"><body style="margin:0"><aside data-dsh-sidebar-root data-dsh-sidebar-wide="false" style="width:62px">
  <div class="hHd-Xa_newSessionGroup"><button data-sidebar-home>首页</button></div></aside>
  <main class="pI_x6G_centerCol" style="position:absolute;left:64px;right:12px;top:8px;height:calc(100vh - 16px)">
  <article class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero" style="margin:180px auto 0;max-width:560px"><div class="uV2eYG_card"></div></div></article></main></body></html>`
const bootstrap = `
import { mountAppFactory } from './src/preload/app-factory/workspace'
import { WorkspaceSurfaceHost } from './src/preload/workspace-surface-host'
import { mountHomeAppShortcuts } from './src/preload/home-app-shortcuts'
import { mountNavigationShortcuts } from './src/preload/navigation-shortcuts'
import { mountWorkspaceTopbarStyles } from './src/preload/workspace-topbar'
import { mountSessionWorkspaceViewShortcuts, mountWorkspaceViewCustomization } from './src/preload/workspace-view-shortcuts'
import { setFactoryCatalogStorage, setFactoryProfile } from './src/preload/app-factory/catalog'
import { bindCatalogApp, confirmCatalogApp } from './src/preload/command-apps'
import { catalogAppRequest } from './src/shared/command-navigation'
import { pointAtShortcut } from './src/preload/command-pointer'
let key
window.native = (channel, value) => {
  const req = new XMLHttpRequest(); req.open('POST','/ipc',false); req.send(JSON.stringify([channel,value]))
  if(req.status !== 200) throw Error(req.responseText)
  return JSON.parse(req.responseText)
}
setFactoryCatalogStorage({
  read:key=>window.native('app-factory:catalog-read',{key}),
  write:(key,app)=>window.native('app-factory:catalog-write',{key,app}),
  publishRelease:(key,app,expected)=>window.native('app-factory:catalog-publish-release',{key,app,expected}),
  unpublish:(key,id)=>window.native('app-factory:catalog-unpublish',{key,id}),
  saveListing:(key,app,expected)=>window.native('app-factory:catalog-save-listing',{key,app,expected}),
  remove:(key,id)=>window.native('app-factory:catalog-remove',{key,id})
})
const host = new WorkspaceSurfaceHost(document)
window.factory = mountAppFactory(document, host, () => '')
const open = app => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail: {appId: app==='app-factory'?undefined:app}}))
window.sirenLaunch = async words => {
  const entry = bindCatalogApp({kind:'catalog', names:catalogAppRequest(words)})
  if (typeof entry === 'string') return entry
  if (!pointAtShortcut(document, entry.id) || !entry.valid()) return false
  open(entry.id)
  return await confirmCatalogApp(document,host,entry,new AbortController().signal) && entry.id
}
mountHomeAppShortcuts(document,open)
const manager=mountNavigationShortcuts(document,{read:()=>{
  const saved=window.native('navigation-shortcuts:get'); key=saved.key;setFactoryProfile(key);return saved.config
},save:config=>window.native('navigation-shortcuts:set',{key,config}),open})
mountWorkspaceTopbarStyles(document)
mountSessionWorkspaceViewShortcuts(document,()=>host.revealConversation(),open)
mountWorkspaceViewCustomization(document)
window.reloadIdentity=()=>manager.reload()
document.querySelector('[data-sidebar-home]').onclick=()=>host.close('app-factory')
`
async function bundle() {
  return (await build({
    stdin:{contents:bootstrap,resolveDir:process.cwd()}, bundle:true, write:false, format:'iife',
    plugins:[{name:'client-assets',setup(ctx){
      ctx.onResolve({filter:/\?(raw|inline)$/}, a=>({path:resolve(a.resolveDir,a.path.split('?')[0]!),namespace:a.path.endsWith('?raw')?'raw':'inline'}))
      ctx.onLoad({filter:/.*/,namespace:'raw'},async a=>({loader:'text',contents:await readFile(a.path,'utf8')}))
      ctx.onLoad({filter:/.*/,namespace:'inline'},async a=>({loader:'text',contents:'data:image/svg+xml,'+encodeURIComponent(await readFile(a.path,'utf8'))}))
      ctx.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'ipc'}))
      ctx.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:`export const ipcRenderer={invoke:async(channel,...args)=>window.native(channel,args)}`}))
    }}]
  })).outputFiles[0]!.text
}

// Chromium reaches the actual main-process file handlers through a loopback test bridge.
// Restarting creates a new browser process, a different HTTP origin and fresh store handles.
it('publishes, pins, updates and runs three distinct apps across origins, profiles and keyboard layouts', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const directory = await mkdtemp(join(tmpdir(),'factory-multiapp-'))
  const source = await bundle()
  let owner = 'first'
  let payload = {title:'',html:''}
  let losePublishReply = false
  const start = async () => {
    const frame={processId:1,routingId:1}, webContents={mainFrame:frame}, trusted={webContents,isDestroyed:()=>false}
    const routes = new Map<string,(event:TrustedWindowEvent & {returnValue:unknown},value?:unknown)=>void>()
    const store = new FactoryProjectStore(join(directory,'app-factory'))
    registerNavigationShortcutPreferences({on:(k,v)=>routes.set(k,v)},()=>trusted,directory,()=>owner,
      (key,id,versionId)=>store.pendingReleaseNumber(key,id,versionId))
    const server = createServer(async (req,res)=>{
      try {
        if(req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(pageHtml);return}
        const buffer=[];for await(const chunk of req)buffer.push(chunk)
        const data=JSON.parse(Buffer.concat(buffer).toString('utf8') || 'null')
        if(req.url==='/sherlock/app-factory/turn'){
          if(data.op==='open'){
            res.setHeader('x-app-turn',crypto.randomUUID())
            res.end([{ready:true,key:'fixture'}, {requestId:crypto.randomUUID(),args:{op:'save',...payload}}, {end:true}].map(x=>JSON.stringify(x)).join('\n')+'\n')
          } else res.end('{"ok":true}')
          return
        }
        if(req.url!=='/ipc'){res.statusCode=404;res.end();return}
        const [channel,input]=data
        const event={sender:webContents,senderFrame:frame,returnValue:undefined as unknown}
        if(channel==='app-factory:project')event.returnValue=store.request(input[0],input[1],input[2],input[3],input[4])
        else routes.get(channel)!(event,input)
        if (channel==='app-factory:catalog-publish-release' && event.returnValue===true && losePublishReply) {
          losePublishReply=false
          throw Error('fixture: lost the response after the catalog rename')
        }
        res.end(JSON.stringify(event.returnValue??null))
      } catch(error){res.statusCode=500;res.end(String(error))}
    })
    await new Promise<void>(done=>server.listen(0,'127.0.0.1',done))
    const origin='http://127.0.0.1:'+(server.address() as AddressInfo).port
    const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
    const page=await browser.newPage({viewport:{width:1050,height:760}})
    page.setDefaultTimeout(5000)
    await page.goto(origin)
    await page.addScriptTag({content:source})
    let closed=false
    return {page,origin,close:async()=>{
      if(closed)return
      closed=true
      await browser.close();server.closeAllConnections()
      await new Promise<void>(done=>server.close(()=>done()))
      store.close()
    }}
  }
  let instance = await start()
  try {
    let page = instance.page
    const home=()=>page.getByRole('button',{name:'首页',exact:true}).click()
    const plus=()=>page.locator('[data-home-app=app-factory]').click()
    const revealShortcut=async(id:string)=>{
      const app=page.locator(`[data-home-app="${id}"]`)
      // A resize can already have changed the input width while the previous
      // page groups are still mounted until the ResizeObserver delivers.
      await expect.poll(()=>app.evaluate((button:HTMLElement)=>{
        const tray=button.closest<HTMLElement>('[data-home-app-shortcuts]')!
        const input=tray.parentElement!.querySelector('.uV2eYG_card')!
        return Math.abs(tray.getBoundingClientRect().width-input.getBoundingClientRect().width)
      })).toBeLessThan(1)
      const distance=await app.evaluate((button:HTMLElement)=>{
        const group=button.closest<HTMLElement>('.home-app-page')!
        const groups=[...group.parentElement!.children]
        return groups.indexOf(group)-groups.findIndex(item=>!(item as HTMLElement).inert)
      })
      const arrow=page.locator(distance>0?'[data-home-app-page=next]':'[data-home-app-page=previous]')
      for(let i=0;i<Math.abs(distance);i++){
        await arrow.click()
        // The buttons change inert state before smooth scrolling has finished.
        // Wait for the selected page to land before clicking or focusing its apps.
        await expect.poll(()=>app.evaluate((button:HTMLElement)=>{
          const tray=button.closest<HTMLElement>('.home-app-viewport')!
          const current=tray.querySelector<HTMLElement>('.home-app-page:not([inert])')!
          return Math.abs(current.getBoundingClientRect().left-tray.getBoundingClientRect().left)
        }), {timeout:3000}).toBeLessThan(1)
      }
      expect(await app.evaluate((button:HTMLElement)=>!button.closest('[inert]'))).toBe(true)
      return app
    }
    const quote=(name:string,price:number)=>`<label>份数<input type="number" value="1"></label>
      <button onclick="const quantity=document.querySelector('input').value;localStorage.setItem('quantity',quantity);document.querySelector('output').value='合计 '+quantity*${price}+' 元'">${name}</button><output></output>
      <script>document.querySelector('input').value=localStorage.getItem('quantity')||'1'</script>`
    const examples=[
      {title:'值班日历',button:'查看明日', html:`<output>周一 · 徐峰</output><button onclick="document.querySelector('output').value='周二 · 李林'">查看明日</button>`},
      {title:'报价计算器',button:'计算报价', html:quote('计算报价',25)},
      {title:'会议清单',button:'添加会议', html:`<label>会议名称<input></label><button onclick="const item=document.createElement('li');item.textContent=document.querySelector('input').value;document.querySelector('ul').append(item)">添加会议</button><ul></ul>`}
    ]
    const ids:string[]=[]
    const artifact=async(example:{title:string;button:string;html:string})=>{
      payload={title:example.title,html:'<!doctype html>'+example.html}
      await page.evaluate(()=> (window as any).factory.prepare('session-'+crypto.randomUUID(),'按原型修改'))
      await page.frameLocator('iframe').getByRole('button',{name:example.button}).waitFor()
    }
    const publish=async(name:string,index:number)=>{
      await page.getByRole('button',{name:'发布应用',exact:true}).click()
      await page.getByLabel('应用名称').fill(name)
      await page.getByLabel('应用说明').fill(name+'的工作台')
      await page.locator('.af-publish-library button').nth(index).click()
      await page.getByRole('button',{name:'发布',exact:true}).press('Enter')
      await page.getByRole('button',{name:'打开应用',exact:true}).click()
      await page.getByRole('region',{name,exact:true}).locator('header[data-workspace-app-view]').waitFor()
      await home()
    }
    for (const [index,example] of examples.entries()){
      const title=example.title
      await plus();await artifact(example);await publish(title,index)
      ids.push(await page.locator('[data-home-app-shortcuts]').getByRole('button',{name:title,exact:true,includeHidden:true}).getAttribute('data-home-app'))
    }
    const homeApps=()=>page.locator('button[data-home-app^="factory-app-"]').evaluateAll((nodes:HTMLElement[])=>nodes.map(n=>n.dataset.homeApp))
    expect(await homeApps()).toEqual([troyAppId,...ids])
    expect(await page.locator('button[data-home-app]').last().getAttribute('aria-label')).toBe('创建新应用')
    await page.setViewportSize({width:435,height:730})
    const tray=page.locator('[data-home-app-shortcuts]')
    await expect.poll(()=>tray.locator('.home-app-page').count()).toBeGreaterThan(1)
    expect(await tray.evaluate((n:HTMLElement)=>n.scrollWidth<=n.clientWidth)).toBe(true)
    for (const [i,id] of ids.entries()){
      const app=await revealShortcut(id)
      await app.press('Shift+F10');await page.getByRole('menuitem',{name:'快捷管理'}).press('Enter')
      await app.press('Enter')
      // Select a side slot from the keyboard even when all six are occupied.
      await page.keyboard.press('Home')
      for(let k=0;k<i;k++)await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
      expect(await page.locator(`[data-navigation-slot="${i}"]`).getAttribute('data-navigation-app')).toBe(id)
    }
    const firstSlot=page.locator('[data-navigation-slot="0"]')
    await firstSlot.press('Shift+F10');await page.getByRole('menuitem',{name:'编辑快捷入口'}).press('Enter')
    await firstSlot.press('Enter');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter')
    expect(await firstSlot.getAttribute('data-navigation-app')).toBe(ids[1])
    await page.setViewportSize({width:1050,height:760})
    await page.locator('.eb-workspace-toggle').click()
    await page.locator('[data-workspace-view-customize]').click()
    for(const [i,id] of ids.entries()){
      await page.locator(`.workspace-view-palette [data-workspace-editor-app="${id}"]`).press('Enter')
      await page.keyboard.press('Home')
      for(let k=0;k<i;k++)await page.keyboard.press('ArrowRight')
      await page.keyboard.press('Enter')
    }
    await page.keyboard.press('Escape')
    await firstSlot.click()
    await page.frameLocator('iframe').getByLabel('份数').fill('2')
    await page.frameLocator('iframe').getByRole('button',{name:'计算报价'}).click()
    await home()
    await plus()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/报价计算器/}).click()
    await artifact({title:'高级报价',button:'更新报价',html:quote('更新报价',30)})
    const update=()=>page.locator('.af-header').getByRole('button',{name:'发布新版本',exact:true}).click()
    const confirmation=()=>page.getByRole('dialog',{name:'发布新版本',exact:true})
    const confirm=()=>confirmation().getByRole('button',{name:'发布新版本',exact:true}).click()
    const success=()=>page.getByRole('dialog',{name:'新版本已发布',exact:true})
    await update()
    expect(await confirmation().getByLabel('应用名称').count()).toBe(0)
    await confirmation().getByText(/保持上架/).waitFor()
    const blockedWrite=join(directory,'app-factory-catalog',createHash('sha256').update(owner).digest('hex')+'.json.tmp')
    await mkdir(blockedWrite)
    await confirm()
    await confirmation().getByRole('alert').filter({hasText:/保存失败/}).waitFor()
    await rm(blockedWrite,{recursive:true})
    await confirm()
    await success().getByRole('button',{name:'打开应用'}).click()
    const quoteApp=page.frameLocator('iframe')
    await quoteApp.getByRole('button',{name:'更新报价'}).waitFor()
    expect(await quoteApp.getByLabel('份数').inputValue()).toBe('2')
    expect(await page.locator('.af-project-name').textContent()).toBe('报价计算器')
    const settings=page.getByRole('dialog',{name:'应用管理',exact:true})
    await page.getByRole('button',{name:'应用管理',exact:true}).click()
    await settings.getByText('v2',{exact:true}).waitFor()
    expect(await settings.getByLabel('应用说明').inputValue()).toBe('报价计算器的工作台')
    await settings.getByLabel('应用名称').fill('高级报价')
    await settings.getByRole('button',{name:'保存',exact:true}).click()
    await home()
    expect(await homeApps()).toEqual([troyAppId,...ids])
    expect(await firstSlot.getAttribute('aria-label')).toBe('高级报价')
    const origin=instance.origin
    await instance.close();instance=await start();page=instance.page
    expect(instance.origin).not.toBe(origin)
    expect(await homeApps()).toEqual([troyAppId,...ids])
    expect(await page.locator('[data-navigation-slot="0"]').getAttribute('aria-label')).toBe('高级报价')
    const topIds=()=>page.locator('[data-workspace-native-view^="factory-app-"]').evaluateAll((buttons:HTMLElement[])=>buttons.map(b=>b.dataset.workspaceNativeView))
    expect(await topIds()).toEqual(ids)
    for(const [i,id] of ids.entries()){
      const entry=i===0?await revealShortcut(id):i===1?page.locator(`[data-navigation-app="${id}"]`):page.locator(`[data-workspace-native-view="${id}"]`)
      if(i===2){
        const bar=page.locator('.workspace-home-topbar')
        const views=bar.locator('.eb-workspace-tabs')
        // Inspect a real early animation frame even under parallel test load.
        await bar.locator('.eb-workspace-controls').evaluate((el:HTMLElement)=>el.style.setProperty('--workspace-switch-duration','8s'))
        await bar.getByRole('button',{name:'展开工作区页签'}).click()
        const opening=await views.evaluate(async (nav:HTMLElement)=>{
          const transition=nav.getAnimations().find(a=>(a as CSSTransition).transitionProperty==='width')!
          transition.pause()
          transition.currentTime=100
          await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
          return {width:nav.offsetWidth,full:parseFloat(nav.style.getPropertyValue('--workspace-view-width')),
            more:!nav.querySelector<HTMLButtonElement>('.eb-workspace-overflow')!.hidden}
        })
        expect(opening.width).toBeLessThan(opening.full)
        expect(opening.more).toBe(false)
        await page.keyboard.press('Tab')
        expect(await page.evaluate(()=> (document.activeElement as HTMLElement).dataset.workspaceNativeView)).toBe('chat')
        await views.evaluate((nav:HTMLElement)=>{
          nav.getAnimations().forEach(animation=>animation.finish())
          nav.closest<HTMLElement>('.eb-workspace-controls')!.style.removeProperty('--workspace-switch-duration')
        })
        // A genuinely narrow header still exposes the same destinations through More.
        await page.setViewportSize({width:320,height:760})
        const more=bar.getByRole('button',{name:'更多工作区页签'})
        await more.waitFor({state:'visible'});await more.press('Enter')
        const overflow=page.getByRole('menu',{name:'更多工作区页签'})
        await overflow.getByRole('menuitem',{name:'会议清单'}).waitFor()
        await page.keyboard.press('Escape')
        await page.setViewportSize({width:1050,height:760})
        await bar.getByRole('button',{name:'切换到会议清单'}).waitFor({state:'visible'})
      }
      await entry.press('Enter')
      const frame=page.frameLocator('iframe')
      if(i===1)await frame.getByLabel('份数').fill('3')
      if(i===2)await frame.getByLabel('会议名称').fill('周四评审')
      await frame.getByRole('button',{name:i===1?'更新报价':examples[i]!.button}).click()
      await frame.getByText(['周二 · 李林','合计 90 元','周四评审'][i]!,{exact:true}).waitFor()
      await home()
    }
    const launch = (phrase: string) => page.evaluate((s:string) => (window as any).sirenLaunch(s),phrase)
    expect(await launch('打开报价计算器应用')).toBe('missing-app')
    for (const [i, title] of ['值班日历', '高级报价', '会议清单'].entries()) {
      expect(await launch('打开' + title + '应用')).toBe(ids[i])
      await page.frameLocator('iframe').getByRole('button', {name:i===1?'更新报价':examples[i]!.button}).waitFor()
      await home()
    }
    owner='second';await page.evaluate(()=> (window as any).reloadIdentity())
    await expect.poll(homeApps).toEqual([troyAppId])
    expect(await launch('打开会议清单')).toBe('missing-app')
    await expect.poll(topIds).toEqual([])
    expect(await page.locator('[data-navigation-app^="factory-app-"]').count()).toBe(0)
    owner='first';await page.evaluate(()=> (window as any).reloadIdentity())
    await expect.poll(homeApps).toEqual([troyAppId,...ids])
    const sidebarIds=()=>page.locator('[data-navigation-app^="factory-app-"]').evaluateAll((nodes:HTMLElement[])=>nodes.map(n=>n.dataset.navigationApp))
    await page.locator('[data-navigation-slot="0"]').click()
    await page.getByRole('button',{name:'应用管理',exact:true}).click()
    const details=page.getByRole('dialog',{name:'应用管理',exact:true})
    const listed=details.getByRole('switch',{name:'上架状态'})
    expect(await details.getByLabel('应用名称').inputValue()).toBe('高级报价')
    await details.getByText('v2',{exact:true}).waitFor()
    expect(await details.getByText(/值班日历|会议清单/).count()).toBe(0)
    await details.getByLabel('应用名称').fill('团队报价')
    await details.getByLabel('应用说明').fill('按份数计算团队报价')
    await details.getByRole('group',{name:'图标库',exact:true}).getByRole('button',{pressed:false}).first().click()
    await details.getByRole('button',{name:'保存',exact:true}).click()
    await expect.poll(()=>page.locator('[data-navigation-slot="0"]').getAttribute('aria-label')).toBe('团队报价')
    const head=page.locator('.af-header')
    await head.getByRole('button',{name:'应用管理'}).click()
    await listed.click();await details.getByRole('button',{name:'保存',exact:true}).click()
    await head.getByRole('button',{name:'版本管理'}).waitFor()
    expect(await sidebarIds()).toEqual([ids[0],ids[2]])
    await update()
    await confirmation().getByText(/保持下架/).waitFor()
    losePublishReply=true
    await confirmation().getByRole('button',{name:'发布新版本',exact:true}).evaluate((button:HTMLButtonElement)=>{
      button.click();button.click()
    })
    await success().getByText(/保持下架/).waitFor()
    expect(await success().getByRole('button',{name:'打开应用'}).count()).toBe(0)
    await success().getByRole('button',{name:'完成'}).click()
    expect(await sidebarIds()).toEqual([ids[0],ids[2]])
    await home()
    await expect.poll(homeApps).toEqual([troyAppId,ids[0],ids[2]])
    expect(await launch('打开团队报价')).toBe('missing-app')
    await plus()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/团队报价/}).click()
    await head.getByRole('button',{name:'应用管理'}).click()
    expect(await details.getByLabel('应用名称').inputValue()).toBe('团队报价')
    await details.getByText('v3',{exact:true}).waitFor()
    expect(await listed.getAttribute('aria-checked')).toBe('false')
    await listed.click();await details.getByRole('button',{name:'保存',exact:true}).click()
    await home();await plus()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/值班日历/}).click()
    await head.getByRole('button',{name:'版本管理'}).click()
    await page.getByRole('menuitem',{name:'删除项目',exact:true}).click()
    await page.getByRole('button',{name:'永久删除'}).click()
    await page.getByRole('button',{name:'最近项目'}).waitFor()
    await home()
    await expect.poll(async()=> (await homeApps()).sort()).toEqual([troyAppId,ids[1],ids[2]].sort())
    await expect.poll(topIds).toEqual([ids[2]])
    expect(await sidebarIds()).toEqual([ids[2]])
    await instance.close();instance=await start();page=instance.page
    await expect.poll(async()=> (await homeApps()).sort()).toEqual([troyAppId,ids[1],ids[2]].sort())
    await expect.poll(topIds).toEqual([ids[2]])
    expect(await sidebarIds()).toEqual([ids[2]])
    await (await revealShortcut(ids[1]!)).click()
    await page.frameLocator('iframe').getByRole('button',{name:'更新报价'}).waitFor()
    expect(await page.frameLocator('iframe').getByLabel('份数').inputValue()).toBe('3')
    // Early catalogs removed the entire listing on unpublish. Its release history
    // still distinguishes this project from a brand-new app after a restart.
    await instance.close()
    const catalogFile=join(directory,'app-factory-catalog',createHash('sha256').update(owner).digest('hex')+'.json')
    const legacy=JSON.parse(await readFile(catalogFile,'utf8'))
    legacy.version=2
    legacy.apps=legacy.apps.filter((app:{id:string})=>app.id!==ids[1])
    await writeFile(catalogFile,JSON.stringify(legacy))
    instance=await start();page=instance.page
    await plus()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('listitem').filter({hasText:'已下架'}).getByRole('button',{name:'编辑',exact:true}).click()
    await update()
    await confirmation().getByText(/保持下架/).waitFor()
    await confirm()
    await success().getByText('团队报价',{exact:true}).waitFor()
    expect(await success().getByRole('button',{name:'打开应用'}).count()).toBe(0)
    await success().getByRole('button',{name:'完成'}).click()
    await page.locator('.af-header').getByRole('button',{name:'应用管理'}).click()
    const recovered=page.getByRole('dialog',{name:'应用管理',exact:true})
    await recovered.getByText('v4',{exact:true}).waitFor()
    expect(await recovered.getByRole('switch',{name:'上架状态'}).getAttribute('aria-checked')).toBe('false')
    expect(await recovered.getByLabel('应用说明').inputValue()).toBe('按份数计算团队报价')
    await recovered.getByRole('button',{name:'取消'}).click();await home()
    await expect.poll(homeApps).toEqual([troyAppId,ids[2]])
  } finally {await instance.close();await rm(directory,{recursive:true,force:true})}
},45000)

it('runs built-in Troy in the central workspace and controls its live game from the dedicated conversation', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const directory = await mkdtemp(join(tmpdir(),'factory-troy-'))
  const store = new FactoryProjectStore(join(directory,'app-factory'))
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:['--enable-unsafe-swiftshader']})
  try {
    const page = await browser.newPage({viewport:{width:1120,height:800}})
    page.setDefaultTimeout(15000)
    const owner='fresh-profile',sessionId='session-'+crypto.randomUUID()
    const playerOrders:string[]=[]
    let action:{op:string;ref?:string}={op:'observe'}
    const replies:Array<{error?:string;result:{controls:Array<{ref:string;label:string}>}}>=[]
    const contexts:unknown[]=[]
    await page.route('https://troy.test/**',async(route:any)=>{
      const request=route.request()
      const path=new URL(request.url()).pathname
      if(path==='/')return route.fulfill({contentType:'text/html; charset=utf-8',body:pageHtml})
      const data=request.postDataJSON()
      if(path==='/sherlock/app-factory/turn'){
        if(data.op==='open'){
          contexts.push(data.context)
          return route.fulfill({headers:{'x-app-turn':crypto.randomUUID()},body:[
            {ready:true,key:'fixture'},{requestId:crypto.randomUUID(),args:action},{end:true}
          ].map(x=>JSON.stringify(x)).join('\n')+'\n'})
        }
        if(data.op==='ack')replies.push(data)
        return route.fulfill({json:{ok:true}})
      }
      if(path!=='/ipc')return route.abort()
      const [channel,input]=data
      try {
        if(channel==='app-factory:troy')return route.fulfill({json:renderTroy()})
        if(channel==='app-factory:troy-night'){
          const [profile,job]=input
          if(profile!==owner)return route.fulfill({json:{status:403}})
          if(job.kind==='ready')return route.fulfill({json:{status:200}})
          if(job.kind==='text'){
            const query=JSON.parse(job.body)
            if(query.玩家&&query.战况?.场景==='夜袭特洛伊'){
              playerOrders.push(query.玩家)
              const plan={阶段:[{触发:'立即',任务:[{对象:'奥德修斯',行动:'收弓'}]}]}
              return route.fulfill({json:{status:200,body:JSON.stringify({plan})}})
            }
          }
          return route.fulfill({json:{status:503}})
        }
        if(channel==='app-factory:catalog-read')return route.fulfill({json:[]})
        if(channel==='navigation-shortcuts:get')return route.fulfill({json:{key:owner,config:{side:[],top:[]}}})
        if(channel==='app-factory:project')return route.fulfill({json:await store.request(input[0],input[1],input[2],input[3],input[4])??null})
        return route.fulfill({json:null})
      } catch(e){return route.fulfill({status:500,body:String(e)})}
    })
    await page.goto('https://troy.test/')
    await page.addScriptTag({content:await bundle()})
    await page.evaluate((id:string)=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:id}})),troyAppId)
    const game=page.frameLocator('iframe')
    await game.locator('#start').waitFor()
    expect(await page.locator('body').getAttribute('data-app-factory-conversation-scope')).toBe('published')
    expect(await page.locator('body').getAttribute('data-app-factory-project')).toBe(troyAppId)
    const turn=async(prompt:string,ref?:string)=>{
      const i=replies.length
      action=ref?{op:'click',ref}:{op:'observe'}
      await page.evaluate(([id,text]:string[])=>(window as any).factory.prepare(id,text),[sessionId,prompt])
      await expect.poll(()=>replies.length,{timeout:5000}).toBe(i+1)
      expect(contexts[i]).toMatchObject({id:troyAppId,mode:'run',html:''})
      expect(replies[i]!.error).toBeUndefined()
      return replies[i]!.result.controls
    }
    const cover=await turn('现在能做什么？')
    const play=cover.find(c=>c.label.includes('开始游戏'))
    expect(play).toBeDefined()
    await turn('开始守城',play!.ref)
    const skip=(await turn('现在演到哪了')).find(c=>c.label.includes('跳过'))
    expect(skip).toBeDefined()
    await turn('跳过开场',skip!.ref)
    await game.locator('#pause').waitFor()
    const battlefield=await turn('查看战况')
    const pause=battlefield.find(c=>c.label.includes('暂停战斗'))
    expect(pause).toBeDefined()
    await turn('先暂停',pause!.ref)
    await expect.poll(()=>game.locator('#pause').getAttribute('aria-label')).toContain('继续战斗')
    const paused=await turn('找个空的塔位')
    const site=paused.find(c=>/号塔位.*空地/.test(c.label))
    expect(site).toBeDefined()
    const choices=await turn('打开建造菜单',site!.ref)
    const tower=choices.find(c=>c.label.includes('建造阿波罗箭楼'))
    expect(tower).toBeDefined()
    await turn('在这里建一座箭楼',tower!.ref)
    const number=site!.label.split('号塔位')[0]
    await expect.poll(()=>game.locator('#sites').getByRole('button',{name:number+'号塔位'}).first().getAttribute('aria-label')).toContain('箭楼')
    const log=(await turn('看看还能选哪些章节')).find(c=>c.label.includes('选择章节'))
    expect(log).toBeDefined()
    await turn('打开选章',log!.ref)
    const chapters=(await turn('查看章节')).filter(c=>/^第.章 /.test(c.label))
    expect(chapters.map(c=>c.label.split(' ').slice(0,2).join(' '))).toEqual(['第一章 兵临城下','第二章 夜袭特洛伊','第三章 城破之夜'])
    await turn('选择木马夜袭',chapters[1]!.ref)
    const raid=(await turn('查看潜入操作')).find(c=>c.label.includes('潜入城中'))
    expect(raid).toBeDefined()
    await turn('开始夜袭',raid!.ref)
    await game.locator('#skipRaid').waitFor()
    expect(await game.locator('#orderText').isVisible()).toBe(false)
    await game.locator('#skipRaid').click()
    await game.locator('#orderText').waitFor()
    expect(await game.locator('#roster button').count()).toBe(6)
    expect(await game.locator('#roster button').first().textContent()).toContain('奥德修斯')
    expect(await game.locator('html').evaluate((node:HTMLElement)=>node.hasAttribute('data-cloud'))).toBe(true)
    expect(await game.locator('meta[http-equiv="Content-Security-Policy" i]').getAttribute('content')).toContain("connect-src 'none'")
    const order='奥德修斯，先把弓收起来'
    await game.locator('#orderText').fill(order)
    await game.locator('#orderText').press('Enter')
    await expect.poll(()=>playerOrders).toEqual([order])
    await game.locator('#roster button').first().click()
    await expect.poll(()=>game.locator('#statsLine').textContent()).toContain('已收弓')
    await game.locator('#close').click()
    await game.locator('#pause').click()
    await game.locator('#paused').click()
    await game.locator('#pause').click()
    await game.locator('#backTitle').click()
    await game.locator('#select').click()
    const final=(await turn('再次选择章节')).find(c=>c.label.startsWith('第三章 城破之夜'))
    expect(final).toBeDefined()
    await turn('选择城破之夜',final!.ref)
    const enter=(await turn('看看选中的章节')).find(c=>c.label.includes('进入战场'))
    expect(enter).toBeDefined()
    await turn('进入战场',enter!.ref)
    await game.getByRole('button',{name:'跳过城破之夜开场'}).click()
    await expect.poll(()=>game.locator('#pause').getAttribute('aria-label')).toContain('第三章 城破之夜 第1/5波 待撤离户数20')
    expect(store.request('conversationLocation',owner,sessionId)).toEqual({projectId:troyAppId,view:'run'})
    expect(store.request('load',owner,troyAppId)).toBeFalsy()
  } finally {
    await browser.close()
    store.close()
    await rm(directory,{recursive:true,force:true})
  }
},60000)
