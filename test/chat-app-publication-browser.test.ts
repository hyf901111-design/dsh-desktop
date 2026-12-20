import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

it('previews without writes, publishes from a card and then updates the same app from the original conversation',async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {mountChatAppPublication} from './src/preload/app-factory/chat-publication'
    import {setFactoryProfile,listFactoryApps,getFactoryAppListing,unpublishFactoryApp} from './src/preload/app-factory/catalog'
    import * as React from 'react'
    import {createRoot} from 'react-dom/client'
    import {installFactorySidebarTabs} from './scripts/lib/knowledge-client.mjs'
    import {mountFactoryPanelApps,factoryPanelTabs} from './src/preload/app-factory/panel'
    window.routes={}
    setFactoryProfile('owner',window)
    const review=mountChatAppPublication(document,id=>{window.opened=id})
    window.dshDesktop={appFactoryPanelTabs:factoryPanelTabs}
    const host=document.createElement('aside')
    host.style.cssText='width:330px;height:500px'
    document.body.append(host)
    const tabRoot=createRoot(host),registry=new Map(),opened=[]
    window.tabTitles=()=>[...registry.values()].map(d=>d.title())
    window.openTab=()=>{const tab=[...registry.values()][0];opened.push({id:tab.id,type:tab.id,title:tab.title()});tabRoot.render(React.createElement(tab.component,{tab:opened[0],visible:true}))}
    const service={registerTab:d=>{registry.set(d.id,d);return()=>registry.delete(d.id)},getSnapshot:()=>({state:{splits:{kind:'leaf',tabs:opened}}}),
      closeTab:()=>{opened.length=0;tabRoot.render(null)},updateTab:(_,args)=>Object.assign(opened[0],args)}
    installFactorySidebarTabs({document,service,React})
    mountFactoryPanelApps(document)
    const file={kind:'file',value:'timer.html'}
    window.fromCard=()=>review.publish('s1',file)
    window.fromChat=(intent='update',targetName)=>window.routes['app-factory:chat-review'](null,{intent,owner:'owner',sessionId:'s1',sources:[file],targetName})
    window.updateAndPin=()=>window.routes['app-factory:chat-review'](null,{intent:'update',addToPanel:true,owner:'owner',sessionId:'s1',sources:[file]})
    window.fromComponent=()=>review.publish('s1',{kind:'component',value:'widget'})
    window.list=listFactoryApps
    window.listing=getFactoryAppListing
    window.profile=()=>setFactoryProfile('other',window)
    window.unlist=id=>unpublishFactoryApp(id,'owner')
    window.v=1
  `},bundle:true,format:'iife',write:false,loader:{'.svg':'dataurl','.css':'text','.png':'dataurl','.webp':'dataurl'},
    plugins:[{name:'mock-ipc',setup(ctx){
      ctx.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'ipc'}))
      ctx.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:`
        export const ipcRenderer={
          on:(name,listener)=>{window.routes[name]=listener},removeListener:(name)=>{delete window.routes[name]},
          invoke:async(name,...args)=>{
            if(name==='app-factory:chat-prepare'){
              const source=args[3]
              if(window.fail)throw Error('请先补齐页面依赖')
              return {source,name:source.kind==='file'?'番茄钟':'清单',description:'来自对话的本地工具',
                html:'<h1>版本 '+window.v+'</h1><button onclick="this.textContent=2">1</button><button id="store" onclick="localStorage.work=43">保存</button><p><script>document.write(localStorage.getItem("work")||"")</script></p>'}
            }
            if(name==='app-factory:project')return window.store(...args)
            if(name==='app-factory:chat-cancel')return
            throw Error('unknown '+name)
          }
        }
      `}))
    }}]})
  const dir=mkdtempSync(join(tmpdir(),'chat-publish-ui-'))
  const store=new FactoryProjectStore(dir)
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try {
    const page=await browser.newPage({viewport:{width:1120,height:768}})
    const errors:string[]=[]
    page.on('pageerror',(error:Error)=>errors.push(error.message))
    page.setDefaultTimeout(4000)
    await page.exposeFunction('store',(...args:Parameters<FactoryProjectStore['request']>)=>store.request(...args))
    await page.route('https://chat.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<html><meta charset="utf-8"><body><div>原对话</div></body></html>'}))
    await page.goto('https://chat.test/')
    await page.addScriptTag({content:bundle.outputFiles[0]!.text})
    const review=page.locator('dialog[data-chat-publication]')
    const submit=review.locator('button[type=submit]')
    const success=review.locator('[data-chat-success]')
    const start=async()=>{await page.evaluate(()=>{(window as any).fromCard()});await expect.poll(()=>submit.isEnabled()).toBe(true)}
    await page.evaluate(()=>(window as any).fromChat('panel-add'))
    await expect.poll(()=>submit.isEnabled()).toBe(true)
    expect(await review.locator('input[name=rightPanel]').isChecked()).toBe(true)
    expect(await submit.textContent()).toContain('发布并添加')
    await review.getByRole('button',{name:'取消',exact:true}).click()
    expect((await page.evaluate(()=>(window as any).tabTitles()))).toEqual([])
    await start()
    if(process.env.CHAT_APP_REVIEW_OUTPUT){
      await page.screenshot({path:process.env.CHAT_APP_REVIEW_OUTPUT+'/light.png'})
      await page.evaluate(()=>document.body.setAttribute('data-ds-dark-theme',''))
      await page.setViewportSize({width:830,height:610})
      await page.evaluate(()=>new Promise<void>(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
      await page.screenshot({path:process.env.CHAT_APP_REVIEW_OUTPUT+'/dark.png'})
    }
    const frame=review.frameLocator('iframe')
    await frame.getByRole('button',{name:'1'}).click()
    await frame.getByRole('button',{name:'2'}).waitFor()
    expect(store.request('list','owner')).toEqual([])
    await review.getByRole('button',{name:'取消',exact:true}).click()
    expect(store.request('chatLinks','owner','s1')).toEqual([])
    await start()
    expect(await review.locator('input[name=name]').inputValue()).toBe('番茄钟')
    await review.locator('input[name=name]').fill('专注时钟')
    await submit.click()
    await success.waitFor()
    const list=()=>page.evaluate(()=>(window as any).list())
    const apps=await list()
    expect(apps).toHaveLength(1)
    expect(apps[0].name).toBe('专注时钟')
    const id=apps[0].id
    store.request('updateData','owner',id,{scope:'published',change:{op:'set',key:'work',value:'42'}})
    await review.getByRole('button',{name:'完成',exact:true}).click()
    const tabTitles=()=>page.evaluate(()=>(window as any).tabTitles())
    const manage=async(intent:string,targetName?:string)=>{
      await page.evaluate(([intent,name]:string[])=>(window as any).fromChat(intent,name),[intent,targetName])
      await review.locator('[data-chat-management]').waitFor()
    }
    const accept=async()=>{
      await review.locator('[data-chat-confirm]').click()
      await review.waitFor({state:'detached'})
    }
    await page.evaluate(()=>(window as any).updateAndPin())
    await expect.poll(()=>submit.isEnabled()).toBe(true)
    expect(await review.locator('input[name=rightPanel]').isChecked()).toBe(true)
    expect(await review.locator('select[name=target]').inputValue()).toBe(id)
    expect(await submit.textContent()).toContain('发布并添加')
    await review.getByRole('button',{name:'取消',exact:true}).click()
    expect(store.request('versions','owner',id)).toHaveLength(1)
    await manage('panel-add')
    expect(await tabTitles()).toEqual([])
    await review.getByRole('button',{name:'取消',exact:true}).click()
    expect(await tabTitles()).toEqual([])
    await manage('panel-add')
    await accept()
    expect(await tabTitles()).toEqual(['专注时钟'])
    await page.evaluate(()=>(window as any).openTab())
    const panel=page.frameLocator('aside iframe')
    await panel.getByText('版本 1').waitFor()
    await panel.getByText('42').waitFor()
    await panel.getByText('保存').click()
    await expect.poll(()=>store.request('readData','owner',id,{scope:'published'})).toEqual({work:'43'})
    await page.evaluate(()=>{(window as any).v=2;(window as any).fromChat()})
    await frame.getByText('版本 2').waitFor()
    expect(await submit.textContent()).toBe('发布新版本')
    await submit.click()
    await success.waitFor()
    expect(await list()).toMatchObject([{id,name:'专注时钟',icon:apps[0].icon}])
    expect(store.request('versions','owner',id)).toMatchObject([{releaseNumber:2},{releaseNumber:1}])
    expect(store.request('readData','owner',id,{scope:'published'})).toEqual({work:'43'})
    await panel.getByText('版本 2').waitFor()
    await panel.getByText('43').waitFor()
    expect(await tabTitles()).toEqual(['专注时钟'])
    await review.getByRole('button',{name:'打开应用'}).click()
    expect(await page.evaluate(()=>(window as any).opened)).toBe(id)
    await manage('panel-remove')
    await accept()
    await page.locator('aside iframe').waitFor({state:'detached'})
    expect(await tabTitles()).toEqual([])
    expect(await list()).toHaveLength(1)
    await page.evaluate(()=>{(window as any).fromComponent()})
    await expect.poll(()=>submit.isEnabled()).toBe(true)
    expect(await submit.textContent()).toBe('发布到我的应用')
    await review.locator('input[name=rightPanel]').check()
    await submit.click()
    await success.waitFor()
    expect(await list()).toHaveLength(2)
    await review.getByRole('button',{name:'完成',exact:true}).click()
    expect(await tabTitles()).toEqual(['清单'])
    await manage('delete')
    expect(await review.locator('[data-chat-confirm]').isVisible()).toBe(false)
    await review.getByRole('button',{name:'取消',exact:true}).click()
    await manage('delete','清单')
    await review.getByRole('button',{name:'取消',exact:true}).click()
    expect(await list()).toHaveLength(2)
    await manage('delete','清单')
    await accept()
    expect(await list()).toHaveLength(1)
    expect(await tabTitles()).toEqual([])
    expect(store.request('chatLinks','owner','s1')).toHaveLength(1)
    await page.evaluate((id:string)=>{const w=window as any;w.unlist(id);w.v=3;w.fromChat()},id)
    await frame.getByText('版本 3').waitFor()
    await submit.click()
    await success.waitFor()
    expect(await page.evaluate((id:string)=>(window as any).listing(id).listed,id)).toBe(false)
    await review.getByRole('button',{name:'完成',exact:true}).click()
    await manage('panel-add')
    await accept()
    expect(await tabTitles()).toEqual(['专注时钟'])
    await page.evaluate(()=>(window as any).openTab())
    await panel.getByText('版本 3').waitFor()
    await page.evaluate(()=>{(window as any).fail=true;(window as any).fromCard()})
    await review.getByText('请先补齐页面依赖').waitFor()
    expect(await submit.isEnabled()).toBe(false)
    await page.evaluate(()=>(window as any).profile())
    await review.waitFor({state:'detached'})
    await page.locator('aside iframe').waitFor({state:'detached'})
    expect(await tabTitles()).toEqual([])
    expect(errors).toEqual([])
  }finally{await browser.close();store.close();rmSync(dir,{recursive:true,force:true})}
})
