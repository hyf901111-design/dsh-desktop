import { expect, it } from 'vitest'
import { build } from 'esbuild'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { officePages } from '../packages/digital-efund/tools/bundle.mjs'
import { officeFixture } from './digital-office-fixture'

const shell = `<!doctype html><html data-odyssey-theme="dark"><head><style>
html {color-scheme:dark;font:14px -apple-system,sans-serif}
html[data-odyssey-theme="light"] {color-scheme:light}
body {margin:0;background:light-dark(#eee,#262626)}
main {width:calc(100vw - 340px);height:750px;display:flex;position:relative}
header {height:48px;display:flex;align-items:center}
aside {width:340px;position:fixed;right:0;top:0}
aside section {display:flex;height:798px}
</style></head><body data-app-factory-chat-session="session-00000000-0000-0000-0000-000000000001">
<header></header><main></main>
<aside id="odyssey-right-workspace-panel"><section data-research-conversation-panel data-research-active="true"></section></aside>
</body></html>`
const boot = `
import { mountDigitalOffice } from './src/preload/app-factory/digital-office'
import { mountLibraryCatalog } from './src/preload/app-factory/library-catalog'
import { installKnowledgeSidebar } from './scripts/lib/knowledge-client.mjs'
window.dshDesktop = { knowledgeFilePreview(){} }
const service = {
  registerTab(){return ()=>{}}, getSnapshot(){return {sessionId:document.body.dataset.appFactoryChatSession}},
  openTab(tab,scope){window.opened = {tab,scope}}, activateTab(id){window.selected=id},
  setPanelState(state){window.revealed=state.open}
}
installKnowledgeSidebar({service})
window.attach=pages=>{window.office=mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},undefined,(node,active)=>mountLibraryCatalog(node, active, window.loadCatalog))}
`

it('opens public shelves by a real pointer tap and reads only explicit choices in the session’s native right tab', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const client = await build({
    stdin:{contents:boot,resolveDir:process.cwd()},loader:{'.css':'text'},define:{'process.env.NODE_ENV':'"production"'},
    format:'iife',bundle:true,write:false,minify:true,target:'chrome120',
  })
  const pages = await officePages(resolve('packages/digital-efund'),resolve('node_modules/three/LICENSE'))
  const f = officeFixture()
  const read = f.account.messagingRequest.bind(f.account)
  const presence = { venue:'office',revision:0,allowed:['office','library'] }
  f.account.messagingRequest = async (path, init) => {
    if (path === '/digital-office/presence') {
      const value = JSON.parse(String(init.body))
      expect(value).toEqual({venue:'library',revision:presence.revision})
      presence.venue = value.venue
      return Response.json({venue:'library', revision:++presence.revision})
    }
    const response = await read(path,init)
    if (path !== '/directory') return response
    const library = new Headers(init.headers).get('x-ework-digital-venue') === 'library'
    const seats = library ? [{userId:'u0',floor:1,deskId:'reading-a2'}] : []
    if (library === (presence.venue === 'library')) seats.push({userId:'reader',floor:1,deskId:library?'reading-a1':'director'})
    return Response.json({...await response.json(), digitalOffice:{
      id:'main',name:'演练',organizationId:'same',layout:library?'library-v1':'efund-v1',seats,presence,
    }})
  }
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:['--enable-unsafe-swiftshader']})
  const tab = await browser.newPage({ viewport:{width:1320,height:900},reducedMotion:'reduce' })
  const errors: string[] = []
  tab.on('pageerror',(e:Error)=>errors.push(e.message))
  const capture = async (name:string) => {
    if (process.env.OFFICE_CAPTURE) await tab.screenshot({path:resolve(process.env.OFFICE_CAPTURE,'library-'+name+'.png')})
  }
  const id = 'b'.repeat(32)
  let files = [
    {id,name:'季度研究简报.pdf',owner:'小岚',category:'行业研究'},
    {id:'a'.repeat(32),name:'学习笔记与参考资料汇编第十二册 · 模型培训说明.pptx',owner:'我的共享',category:'技术文档'},
    {id:'c'.repeat(32),name:'信息设计与可视化.docx',owner:'小北',category:'产品设计'},
    {id:'e'.repeat(32),name:'指标字典.xlsx',owner:'小岚',category:'数据分析'},
  ]
  let loads = 0, pause = false, resume: (()=>void)|undefined
  try {
    tab.setDefaultTimeout(20000)
    await tab.route('**/*',(r:any)=>r.request().url()==='http://localhost/'?
      r.fulfill({contentType:'text/html; charset=utf-8',body:shell}):(errors.push('unexpected outgoing request'),r.abort()))
    await tab.exposeFunction('officeRequest',(data:{action:string})=>f.request(data))
    await tab.exposeFunction('loadCatalog',async()=>{
      loads++
      if(pause) await new Promise<void>(resolve=>{resume=resolve})
      return files
    })
    await tab.goto('http://localhost/')
    await tab.addScriptTag({content:client.outputFiles[0]!.text})
    await tab.evaluate((pages:any)=>(window as any).attach(pages),pages)
    const scene=tab.frameLocator('iframe[data-digital-office="scene"]')
    const home=scene.locator('#venue-home[open]')
    await scene.locator('#view[data-ready]').waitFor()
    await home.locator('#venue-strip img[data-selected]').press('End')
    await home.locator('#venue-strip img[data-preview="library"][data-selected]').click()
    await home.waitFor({state:'hidden'})
    const view=scene.locator('#view[data-venue="library"]')
    const trigger=tab.getByRole('button',{name:'查找公共文件'})
    const dialog=tab.getByRole('dialog',{name:'公共知识库'})
    await trigger.waitFor()
    await scene.locator('#owner-mark').waitFor()
    expect(presence.venue).toBe('library')
    // An unsolicited frame request cannot trigger a catalog read.
    await view.evaluate(()=>(window as any).digitalOffice?.library?.(0))
    await capture('day-one')
    expect(loads).toBe(0)
    // Probe with hover only, then send a real Playwright click to the canvas.
    const at = await view.evaluate((canvas:HTMLCanvasElement) => {
      const tip=document.getElementById('library-shelf')!
      for(let y=120;y<canvas.height && y<innerHeight-90;y+=12) for(let x=100;x<innerWidth*.58;x+=14){
        canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:x,clientY:y}))
        if(!tip.hidden && tip.textContent==='行业研究') return {x,y}
      }
    })
    expect(at).toBeDefined()
    await view.click({position:at})
    await dialog.getByText('季度研究简报.pdf',{exact:true}).waitFor()
    expect(await dialog.getByRole('button',{name:'行业研究',exact:true}).getAttribute('aria-pressed')).toBe('true')
    const choices=dialog.locator('.library-results button')
    expect(await choices.count()).toBe(1)
    await dialog.getByRole('button',{name:'全部',exact:true}).click()
    expect(await choices.count()).toBe(4)
    await capture('results')
    const input=dialog.getByRole('textbox')
    await input.fill('小岚 季度')
    await input.press('ArrowDown')
    await tab.keyboard.press('Enter')
    const result=await tab.evaluate(()=>({opened:(window as any).opened,active:(window as any).selected,right:(window as any).revealed}))
    expect(result).toMatchObject({opened:{scope:{sessionId:'session-00000000-0000-0000-0000-000000000001'},
      tab:{type:'editor',path:'knowledge/'+id+'/季度研究简报.pdf', meta:{fileId:id,sherlockPanel:'right'}}},active:'knowledge-file:'+id,right:true})
    expect(await tab.locator('[data-digital-office=conversation]').count()).toBe(1)
    expect(await view.evaluate(()=>document.body.textContent!.includes('季度研究简报'))).toBe(false)
    await tab.evaluate(()=>document.documentElement.dataset.odysseyTheme='light')
    await tab.setViewportSize({width:720,height:880})
    await input.fill('')
    await choices.nth(1).click()
    expect(await tab.evaluate(()=>(window as any).selected)).toBe('knowledge-file:'+'a'.repeat(32))
    expect(await dialog.evaluate((node:HTMLElement)=>node.scrollWidth<=node.clientWidth)).toBe(true)
    await capture('narrow')
    files=files.slice(2)
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-access-changed')))
    await dialog.getByText('信息设计与可视化.docx').waitFor()
    expect(await choices.count()).toBe(2)
    await input.fill('信息')
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-account-changed')))
    await trigger.click()
    await dialog.getByText('信息设计与可视化.docx').waitFor()
    expect(await input.inputValue()).toBe('')
    await input.press('Escape')
    await trigger.waitFor()
    pause=true
    await trigger.click()
    await dialog.getByText('正在查找公共文件…').waitFor()
    await expect.poll(()=>!!resume).toBe(true)
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-identity-changed')))
    await trigger.waitFor()
    resume!()
    await tab.getByRole('button',{name:'返回大厅'}).click()
    await home.waitFor()
    expect(await tab.locator('.af-library').count()).toBe(0)
    expect(errors).toEqual([])
    expect(f.delivered).toHaveLength(0)
  } catch(error) {
    await capture('error')
    if(errors.length) console.error(errors)
    throw error
  } finally {
    await browser.close()
    f.service.dispose()
  }
},105000)
