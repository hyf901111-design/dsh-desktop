import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {expect,it} from 'vitest'
import type {AppFactoryVerificationPreview} from '../src/preload/app-factory/runtime'

it('reports blocked dependencies and runtime failures to the current preview observation, then resets on repair',async()=>{
  const playwright=await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source=await build({entryPoints:['src/preload/app-factory/runtime.ts'],bundle:true,format:'iife',globalName:'factory',loader:{'.css':'text'},write:false})
  const browser=await playwright.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try{
    const page=await browser.newPage()
    await page.route('https://preview.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<main style="width:640px;height:420px"></main>'}))
    await page.goto('https://preview.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    type Host=Window & {factory:typeof import('../src/preload/app-factory/runtime');preview:AppFactoryVerificationPreview}
    const open=async(html:string,verification=false)=>page.evaluate(({html,verification}:{html:string;verification:boolean})=>{
      const host=window as unknown as Host, root=document.querySelector('main')!
      host.preview?.dispose()
      host.preview=verification?host.factory.openAppFactoryVerificationPreview(root,html,{}):host.factory.mountAppFactoryPreview(root,html)
    },{html,verification})
    const snapshot=()=>page.evaluate(()=>(window as unknown as Host).preview.observe())
    const html='<main>文件已就绪</main><script src="https://cdn.invalid/chart.js?token=private#hidden"></script>'+
      '<script>setTimeout(()=>{throw Error("图表初始化失败")},0);Promise.reject(Error("数据显示失败"));console.log("unrelated private log")</script>'
    for(const verification of [false,true]){
      await open(html,verification)
      await expect.poll(snapshot).toMatchObject({text:'文件已就绪',diagnostics:expect.arrayContaining([
        {kind:'policy',message:expect.stringMatching(/script-src.*cdn\.invalid/)},
        {kind:'script',message:expect.stringContaining('图表初始化失败')},
        {kind:'promise',message:expect.stringContaining('数据显示失败')}
      ])})
      expect(JSON.stringify(await snapshot())).not.toMatch(/token=|#hidden|private log/)
      await open('<button>正常显示</button>',verification)
      expect(await snapshot()).toMatchObject({text:'正常显示',controls:[{label:'正常显示'}]})
      expect(await snapshot()).not.toHaveProperty('diagnostics')
    }
    const immersive='<main class="od-app" style="height:100vh"><button onclick="if(document.fullscreenElement){document.exitFullscreen()}else if(document.fullscreenEnabled){document.documentElement.requestFullscreen()}">全屏</button></main>'
    await open(immersive)
    expect(await snapshot()).toMatchObject({viewport:{width:640,height:420,fullscreenEnabled:true,fullscreen:false}})
    const app=page.frameLocator('iframe')
    expect(await app.locator('.od-app').evaluate((element:HTMLElement)=>{
      const {x,y,width,height}=element.getBoundingClientRect()
      return {x,y,width,height,padding:getComputedStyle(element).padding}
    })).toEqual({x:0,y:0,width:640,height:420,padding:'0px'})
    await app.getByRole('button',{name:'全屏'}).click()
    await expect.poll(snapshot).toMatchObject({viewport:{fullscreen:true}})
    await app.getByRole('button',{name:'全屏'}).click()
    await expect.poll(snapshot).toMatchObject({viewport:{width:640,height:420,fullscreen:false}})
    await open(immersive,true)
    const isolated=await snapshot()
    expect(isolated.viewport).toEqual({width:640,height:420,fullscreenEnabled:false,fullscreen:false})
    expect(await page.evaluate((ref:string)=>(window as unknown as Host).preview.control({kind:'click',ref}),isolated.controls[0]!.ref)).toMatchObject({viewport:{fullscreen:false}})
  }finally{await browser.close()}
},20000)
