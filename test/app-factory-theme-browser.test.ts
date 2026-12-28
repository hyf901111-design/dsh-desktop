import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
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
      import {mountWorkspaceTopbarStyles} from './src/preload/workspace-topbar'
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
      setFactoryProfile('theme-fixture')
      mountWorkspaceTopbarStyles(document)
      mountAppFactory(document,new WorkspaceSurfaceHost(document),()=> '')
      window.installListing=writeFactoryApp
      window.openFactory=appId=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId}}))
    ` }, bundle: true, write: false, format:'iife', loader:{'.css':'text','.svg':'dataurl'},
    plugins: [{name:'inline-client-glyphs',setup(context){
      context.onLoad({filter:/\.svg$/},async args=>args.suffix==='?raw' ? {loader:'text',contents:await readFile(args.path,'utf8')} : ({loader:'text',
        contents:'data:image/svg+xml;base64,'+(await readFile(args.path)).toString('base64')}))
    }},{name:'project-ipc',setup(context){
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
    const factory = page.locator('.od-app-factory')
    const paint = (selector:string) => factory.locator(selector).evaluate((node:HTMLElement) => getComputedStyle(node).backgroundColor)
    const headerEdge = () => factory.locator('.af-header').evaluate((node:HTMLElement) => getComputedStyle(node).borderBottomWidth)
    const shellColor = () => factory.evaluate((node:HTMLElement) => [getComputedStyle(node).colorScheme, getComputedStyle(node).backgroundColor])
    const setHostDark = (dark:boolean) => page.evaluate((value:boolean) => document.body.toggleAttribute('data-ds-dark-theme', value), dark)
    const evidence = process.env.SHERLOCK_FACTORY_THEME_SCREENSHOTS
    if (evidence) await mkdir(evidence, {recursive:true})
    async function capture(name:string) { if (evidence) await page.screenshot({path:join(evidence,name+'.png')}) }

    await page.evaluate(()=>(window as any).openFactory())
    await expect.poll(shellColor).toEqual(['light','rgb(255, 255, 255)'])
    expect(await paint('.af-header')).toBe('rgb(255, 255, 255)')
    expect(await paint('.af-welcome-icon')).toBe('rgb(241, 241, 242)')
    expect(await headerEdge()).toBe('0px')
    const welcomeDots = factory.locator('.af-welcome > .ew-welcome-dots')
    expect(await welcomeDots.evaluate((n:HTMLElement)=>getComputedStyle(n).pointerEvents)).toBe('none')
    const dotsEvidence = process.env.WORKSPACE_WELCOME_EVIDENCE
    if (dotsEvidence) {
      await mkdir(dotsEvidence,{recursive:true})
      await factory.screenshot({path:join(dotsEvidence,'app-factory-light.png')})
    }
    await capture('主题聚焦-浅色创建新应用')
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{create:true}})))
    await factory.getByRole('heading',{name:'创建新应用'}).waitFor()
    const welcome = await factory.locator('.af-welcome').elementHandle()
    await setHostDark(true)
    await expect.poll(shellColor).toEqual(['dark','rgb(30, 30, 30)'])
    expect(await headerEdge()).toBe('0px')
    expect(await paint('.af-header')).toBe('rgb(30, 30, 30)')
    expect(await paint('.af-welcome-icon')).toBe('rgb(52, 52, 52)')
    expect(await welcome.evaluate((n:HTMLElement)=>n.isConnected)).toBe(true)
    await capture('主题聚焦-深色创建新应用')
    if (dotsEvidence) await factory.screenshot({path:join(dotsEvidence,'app-factory-dark.png')})
    await page.getByRole('button',{name:'最近项目'}).click()
    expect(await factory.locator('.ew-welcome-dots').count()).toBe(0)
    expect(await paint('.af-directory')).toBe('rgb(30, 30, 30)')
    await setHostDark(false)
    await expect.poll(()=>paint('.af-directory')).toBe('rgb(255, 255, 255)')
    await page.getByRole('button',{name:/运营仪表盘/}).click()
    await factory.getByRole('tab',{name:'原型',exact:true}).click()
    expect(await paint('.af-board-stage')).toBe('rgb(248, 248, 248)')
    await page.setViewportSize({width:1200,height:760})
    const center=page.locator('.pI_x6G_centerCol'), more=factory.getByRole('button',{name:'更多工具'})
    const pane=async(left:number,right:number)=> {
      await center.evaluate((node:HTMLElement,[l,r]:number[])=>{node.style.inset='8px '+r+'px 8px '+l+'px'},[left,right])
      await expect.poll(()=>factory.evaluate((node:HTMLElement)=>node.clientWidth)).toBe(1200-left-right)
    }
    await pane(240,370)
    await more.click()
    if (evidence) await factory.screenshot({path:join(evidence,'画板聚焦-浅色-590像素更多工具.png')})
    await setHostDark(true)
    await expect.poll(()=>paint('.af-header')).toBe('rgb(38, 38, 38)')
    if (evidence) await factory.screenshot({path:join(evidence,'画板聚焦-深色-590像素更多工具.png')})
    await pane(64,8)
    await expect.poll(()=>more.isVisible()).toBe(false)
    if (evidence) await factory.screenshot({path:join(evidence,'画板聚焦-深色-宽工具栏.png')})
    await setHostDark(false)
    await expect.poll(()=>paint('.af-header')).toBe('rgb(255, 255, 255)')
    if (evidence) await factory.screenshot({path:join(evidence,'画板聚焦-浅色-宽工具栏.png')})
    await factory.getByRole('button',{name:'版本管理'}).click()
    const menu = factory.getByRole('menu',{name:'版本管理'})
    const menuColor = () => menu.evaluate((n:HTMLElement)=>getComputedStyle(n).backgroundColor)
    expect(await menuColor()).toBe('rgb(255, 255, 255)')
    await setHostDark(true)
    await expect.poll(menuColor).toBe('rgb(41, 41, 41)')
    expect(await paint('.af-board-stage')).toBe('rgb(27, 27, 27)')
    await menu.press('Escape')
    await setHostDark(false)
    await factory.getByRole('tab',{name:'应用预览'}).click()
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
    expect(await page.evaluate(()=>getComputedStyle(document.body).getPropertyValue('--workspace-editor-surface').trim())).toBe('#262626')
    await expect.poll(()=>paint('.af-header')).toBe('rgb(255, 255, 255)')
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
    await factory.getByRole('button',{name:'应用管理'}).click()
    const details = factory.getByRole('dialog',{name:'应用管理'})
    await details.getByRole('button',{name:'AI 生成'}).click()
    const idea = details.getByRole('textbox',{name:'图标描述'})
    await idea.fill('双栏图形')
    const glyph = () => paint('.af-publish-avatar > i')
    expect(await glyph()).toBe('rgb(255, 255, 255)')
    await page.evaluate(()=>document.documentElement.classList.remove('dark'))
    await expect.poll(glyph).toBe('rgb(21, 24, 27)')
    expect(await paint('.af-publish')).toBe('rgb(255, 255, 255)')
    expect(await paint('[name=iconPrompt]')).toBe('rgb(248, 248, 248)')
    expect(await idea.inputValue()).toBe('双栏图形')
    await capture('主题聚焦-浅色应用管理与AI图标')
    await idea.press('Escape')
    expect(await input.inputValue()).toBe('运行中的过滤条件')

    await page.evaluate((id:string)=>(window as any).openFactory(id),old)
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
