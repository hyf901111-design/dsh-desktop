import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'

const dashboard = `<!doctype html><html class="dashboard" data-theme="dark" data-bs-theme="dark"><head>
  <script>window.firstTheme=[document.documentElement.dataset.odysseyTheme, document.documentElement.dataset.theme, document.documentElement.dataset.bsTheme];
    window.boot=Math.random().toString();
    document.addEventListener('DOMContentLoaded',()=>{ document.documentElement.dataset.theme='light'; document.documentElement.dataset.bsTheme='light' });</script>
  <style>html[data-theme="light"] .panel{background:#f9f9f9} html[data-theme="dark"] .panel{background:#202124}
    html.dark .panel{border-color:white} #add{background-color:rgb(240,82,34)}
    @media (prefers-color-scheme:dark){#media{font-style:italic}}</style></head>
  <body><section class="panel"><label>项目名称<input></label><button id="add">记录</button><output></output>
  <canvas width="2" height="2"></canvas><span id="media">主题</span></section>
  <script>
    const output=document.querySelector('output');output.value=localStorage.getItem('count') || '0';
    document.querySelector('#add').onclick=()=>{output.value=String(Number(output.value)+1);localStorage.setItem('count',output.value)};
    window.addEventListener('odyssey:themechange',e=>{const canvas=document.querySelector('canvas');
      const context=canvas.getContext('2d');context.fillStyle=e.detail.theme==='dark'?'white':'black';context.fillRect(0,0,2,2);
      canvas.dataset.drawn=e.detail.theme})
  </script></body></html>`
const plain = `<!doctype html><style>body{background-color:white;color:#202020}.card{background-color:#fff;color:#303030}
  .muted{color:#777}.brand{color:rgb(23,86,203)} svg path{fill:#888;stroke:#eee}</style>
  <div class="card"><p class="muted">说明</p><b class="brand">品牌</b>
  <svg viewBox="0 0 8 8" width="16"><path d="M0 0h8v8H0z"/></svg></div>`

it('follows the client theme in draft previews and published releases without resetting forms, storage or canvases', async () => {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
      setFactoryProfile('theme-fixture')
      mountAppFactory(document,new WorkspaceSurfaceHost(document),()=> '')
      window.installListing=writeFactoryApp
      window.openFactory=appId=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId}}))
    ` }, bundle: true, write: false, format:'iife', loader:{'.css':'text','.svg':'dataurl'},
    plugins: [{name:'project-ipc',setup(context){
      context.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'ipc'}))
      context.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:'export const ipcRenderer={invoke:(_channel,...args)=>window.projectRequest(...args)}'}))
    }}]
  })
  const browser = await playwright.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const directory = await mkdtemp(join(tmpdir(), 'factory-themes-'))
  const store = new FactoryProjectStore(directory)
  try {
    const page = await browser.newPage({colorScheme:null})
    page.setDefaultTimeout(4000)
    const errors: string[] = []
    page.on('pageerror', (error:Error) => errors.push(error.message))
    await page.exposeFunction('projectRequest', (method:string,owner:string,id?:string,value?:unknown) =>
      store.request(method,owner,id,value))
    await page.route('https://factory.test/', (route:any) => route.fulfill({contentType:'text/html',body:
      '<main class="pI_x6G_centerCol" style="position:fixed;inset:8px"><article class="wSkVaW_root" data-odyssey-page="home"></article></main>'}))
    await page.goto('https://factory.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    const owner = 'theme-fixture'
    const publish = async (name:string,html:string) => {
      const id = 'factory-app-' + randomUUID(), releaseId = randomUUID()
      const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><circle cx="8" cy="8" r="7"/></svg>')
      const project = {id,owner,name,description:name,icon,html,board:{viewport:{x:0,y:0,zoom:1},items:[]},updatedAt:1}
      store.request('save',owner,id,{project,expected:0,snapshot:{publish:true,versionId:releaseId,createdAt:1,label:'v1'}})
      await page.evaluate((entry:unknown)=>(window as any).installListing(entry),{id,name,description:name,icon,releaseId})
      return id
    }
    const modern = await publish('运营仪表盘',dashboard)
    const old = await publish('历史报表',plain)
    await page.emulateMedia({colorScheme:'dark'})
    expect(await page.evaluate(()=>matchMedia('(prefers-color-scheme:dark)').matches)).toBe(true)
    await page.evaluate(()=>(window as any).openFactory())
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('button',{name:/运营仪表盘/}).click()
    const frame = page.frameLocator('.od-app-factory iframe')
    const root = frame.locator('html')
    const input = frame.getByLabel('项目名称')
    const liveTheme = () => root.evaluate((node:HTMLElement)=>({
      actual:node.dataset.odysseyTheme, alias:node.dataset.theme, bootstrap:node.dataset.bsTheme,
      darkClass:node.classList.contains('dark'), dashboard:node.classList.contains('dashboard'),
      canvas:node.querySelector<HTMLElement>('canvas')?.dataset.drawn
    }))
    const expectTheme = (theme:string) => expect.poll(liveTheme).toEqual({actual:theme,alias:theme,bootstrap:theme,
      darkClass:theme==='dark',dashboard:true,canvas:theme})
    await expectTheme('light')
    expect(await root.evaluate(()=>(window as any).firstTheme)).toEqual(['light','light','light'])
    // Leave DevTools media emulation so Chromium resolves each opaque frame's media queries from its embedding element.
    await page.emulateMedia({colorScheme:null})
    const boot = await root.evaluate(()=>(window as any).boot)
    await frame.getByRole('button',{name:'记录'}).click()
    await input.fill('草稿尚在编辑')
    await page.evaluate(()=>document.body.setAttribute('data-ds-dark-theme',''))
    await expectTheme('dark')
    await expect.poll(()=>frame.locator('#media').evaluate((node:HTMLElement)=>getComputedStyle(node).fontStyle)).toBe('italic')
    expect(await frame.locator('.panel').evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).toBe('rgb(32, 33, 36)')
    expect(await input.evaluate((node:HTMLInputElement)=>[node.value,node===document.activeElement])).toEqual(['草稿尚在编辑',true])
    expect(await root.evaluate(()=>(window as any).boot)).toBe(boot)
    expect(await frame.locator('output').textContent()).toBe('1')
    expect(store.request('readData',owner,modern,{scope:'draft'})).toEqual({count:'1'})
    await page.evaluate(()=>{document.documentElement.dataset.odysseyTheme='light'})
    await expectTheme('light')
    await expect.poll(()=>frame.locator('#media').evaluate((node:HTMLElement)=>getComputedStyle(node).fontStyle)).toBe('normal')
    await page.evaluate(()=>{delete document.documentElement.dataset.odysseyTheme})
    await expectTheme('dark')
    await root.evaluate(()=>location.reload())
    await expect.poll(()=>root.evaluate(()=>(window as any).boot)).not.toBe(boot)
    await expectTheme('dark')
    expect(await root.evaluate(()=>(window as any).firstTheme)).toEqual(['dark','dark','dark'])

    await page.evaluate((id:string)=>(window as any).openFactory(id),modern)
    await page.locator(`[data-workspace-app-view="${modern}"]`).waitFor()
    await expectTheme('dark')
    expect(await frame.locator('output').textContent()).toBe('0')
    await frame.getByRole('button',{name:'记录'}).click()
    await input.fill('运行中的过滤条件')
    await page.evaluate(()=>{document.body.removeAttribute('data-ds-dark-theme');document.documentElement.dataset.theme='light'})
    await expectTheme('light')
    await page.evaluate(()=>document.documentElement.classList.add('dark'))
    await expectTheme('dark')
    expect(await input.inputValue()).toBe('运行中的过滤条件')
    expect(await frame.getByRole('button',{name:'记录'}).evaluate((node:HTMLElement)=>getComputedStyle(node).backgroundColor)).toBe('rgb(240, 82, 34)')
    expect(store.request('readData',owner,modern,{scope:'published'})).toEqual({count:'1'})

    await page.evaluate((id:string)=>{document.documentElement.classList.remove('dark');(window as any).openFactory(id)},old)
    await frame.getByText('品牌').waitFor()
    const colors = () => root.evaluate((node:HTMLElement)=>{
      const paint = (selector:string)=>getComputedStyle(node.querySelector(selector)!)
      return {body:paint('body').backgroundColor,card:paint('.card').backgroundColor,text:paint('.card').color,
        muted:paint('.muted').color,brand:paint('.brand').color,svg:paint('svg path').fill,outline:paint('svg path').stroke}
    })
    const original = {body:'rgb(255, 255, 255)',card:'rgb(255, 255, 255)',text:'rgb(48, 48, 48)',muted:'rgb(119, 119, 119)',
      brand:'rgb(23, 86, 203)',svg:'rgb(136, 136, 136)',outline:'rgb(238, 238, 238)'}
    await expect.poll(colors).toEqual(original)
    await page.evaluate(()=>{document.documentElement.dataset.theme='dark'})
    await expect.poll(colors).toEqual({...original,body:'rgb(30, 30, 30)',card:'rgb(36, 36, 36)',text:'rgb(230, 230, 230)',muted:'rgb(165, 165, 165)'})
    expect(await root.evaluate((node:HTMLElement)=>node.classList.contains('dark'))).toBe(false)
    await page.evaluate(()=>{delete document.documentElement.dataset.theme})
    await expect.poll(colors).toEqual(original)
    expect(store.request('load',owner,old)).toMatchObject({html:plain})
    expect(errors).toEqual([])
  } finally {
    store.close(); await browser.close(); await rm(directory,{recursive:true,force:true})
  }
}, 30000)
