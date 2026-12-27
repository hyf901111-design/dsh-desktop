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
window.addEventListener('sherlock:knowledge-open', event => window.management=event.detail.section)
window.attach=pages=>{window.office=mountDigitalOffice(document.querySelector('main'),pages,()=>true,window.officeRequest,undefined,{
 topbar:document.querySelector('header'),mount:()=>({theme(){},dispose(){}})
},undefined,(node,active)=>mountLibraryCatalog(node, active, {
    received: window.loadCatalog,
    receipts: window.loadReceipts,
    withdraw: window.withdrawShare,
    add: file => window.addShare(file.name, file.size),
    publish: window.publishShare,
  }))}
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
    {id:'a'.repeat(32),name:'学习笔记与参考资料汇编第十二册 · 模型培训说明.pptx',owner:'同事',category:'培训资料与内部工作参考手册（第二版）'},
    {id:'c'.repeat(32),name:'信息设计与可视化.docx',owner:'小北',category:'产品设计'},
    {id:'e'.repeat(32),name:'指标字典.xlsx',owner:'小岚',category:'数据分析'},
  ]
  const additions: string[] = [], publications: string[] = []
  const receipts = [{id:'own',shareId:'entry',name:'本机说明.txt',category:'业务流程'}]
  const withdrawals:string[] = []
  let loads = 0, pause = false, resume: (()=>void)|undefined
  let delayImport = false, finishImport: (() => void)|undefined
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
    await tab.exposeFunction('loadReceipts',async()=>receipts)
    await tab.exposeFunction('withdrawShare',async(id:string,key:string)=>{
      withdrawals.push(id+' '+key)
      receipts.pop()
    })
    await tab.exposeFunction('addShare',async(name:string,size:number)=>{
      additions.push(name)
      if (delayImport) await new Promise<void>(resolve=>{finishImport=resolve})
      return { id: String(additions.length), name, size }
    })
    await tab.exposeFunction('publishShare',async(id:string, category:string)=>{
      publications.push(id+' '+category)
      if (publications.length === 1) throw Error('暂时无法上传，请重试。')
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
    const trigger=tab.getByRole('button',{name:'查找共享文件'})
    const dialog=tab.getByRole('dialog',{name:'他人共享'})
    await trigger.waitFor()
    await scene.locator('#owner-mark').waitFor()
    expect(presence.venue).toBe('library')
    // An unsolicited frame request cannot trigger a catalog read.
    await view.evaluate(()=>(window as any).digitalOffice?.library?.(0))
    await capture('day-one')
    expect(loads).toBe(0)
    // Include all four double-sided banks and the three arched wall bays.
    await view.press('0')
    await view.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    // Probe geometry without granting catalog access. Only a real click
    // may resolve folder labels, and the labels stay outside the 3D frame.
    const spots = await view.evaluate((canvas:HTMLCanvasElement) => {
      const result: Record<string,{x:number;y:number}> = {}
      for(let y=80;y<innerHeight-80;y+=12) for(let x=12;x<innerWidth-12;x+=14){
        canvas.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:x,clientY:y,bubbles:true}))
        const slot = canvas.dataset.libraryShelf
        if (slot && !result[slot]) result[slot]={x,y}
        if (Object.keys(result).length === 9) return result
      }
      return result
    })
    expect(loads).toBe(0)
    expect(Object.keys(spots).sort()).toEqual(['-1','-2','0','1','2','3','4','5','6'])
    const tip = tab.locator('.af-library-tip')
    await view.hover({position:spots['0']})
    await tip.waitFor()
    expect(await tip.innerText()).toBe('浏览书架')
    expect(loads).toBe(0)
    await capture('shelf')
    const shelves = tab.getByRole('dialog',{name:'共享书架'})
    const covers = shelves.getByRole('group',{name:'共享分类'}).getByRole('button')
    const activeSlots = () => covers.evaluateAll((els:HTMLElement[])=>els.map(el=>el.getAttribute('aria-label')))
    await tab.emulateMedia({reducedMotion:'no-preference'})
    await view.click({position:spots['0']})
    await scene.locator('#view[data-projection=moving]').waitFor()
    expect(await shelves.isVisible()).toBe(false)
    await covers.first().waitFor()
    expect(await view.getAttribute('data-projection')).toBe('inside')
    expect(await scene.locator('html').getAttribute('data-reading-shelf')).toBe('0')
    expect(await dialog.isVisible()).toBe(false)
    expect(new Set(await activeSlots())).toEqual(new Set(files.map(row=>row.category)))
    expect(await shelves.innerText()).not.toContain('业务流程')
    await capture('case')
    await shelves.getByRole('button',{name:'行业研究'}).click()
    const reports = shelves.getByRole('group',{name:'按共享人分组'})
    await reports.getByText('季度研究简报.pdf').waitFor()
    expect(await reports.innerText()).not.toContain('信息设计与可视化')
    const sharer = reports.getByRole('button',{name:/小岚/})
    await sharer.click()
    expect(await reports.getByText('季度研究简报.pdf').isVisible()).toBe(false)
    await sharer.click()
    await reports.getByText('季度研究简报.pdf').click()
    await expect.poll(()=>tab.evaluate(()=>(window as any).selected)).toBe('knowledge-file:'+id)
    await tab.locator('#odyssey-right-workspace-panel').click()
    expect(await shelves.isVisible()).toBe(true)
    expect(await view.evaluate(()=>document.body.innerText.includes('季度研究简报') || document.body.innerText.includes('行业研究'))).toBe(false)
    await capture('folder')
    await shelves.getByRole('button',{name:'返回书架'}).click()
    await covers.first().waitFor()
    await shelves.getByRole('button',{name:'离开书架'}).click()
    await scene.locator('#view[data-projection=moving]').waitFor()
    await scene.locator('#view[data-projection=overview]').waitFor()
    await tab.emulateMedia({reducedMotion:'reduce'})
    for (let slot=1;slot<=6;slot++) {
      await view.click({position:spots[slot]})
      await covers.first().waitFor()
      expect(await scene.locator('html').getAttribute('data-reading-shelf')).toBe(String(slot))
      expect(new Set(await activeSlots())).toEqual(new Set(files.map(row=>row.category)))
      if (slot === 5) await capture('arch')
      await shelves.getByRole('button',{name:'离开书架'}).click()
      await scene.locator('#view[data-projection=overview]').waitFor()
    }
    // Reflow the shelf on a narrow split. Only the visible page is interactive
    // and a revoked share disappears from the already open folder.
    const beforeShelves = files
    files = [...files, ...Array.from({length:9},(_,i)=>({
      category:'档案'+i, name:'索引'+i+'.pdf', id:'shelf'+i, owner:'共享人'+i,
    }))]
    await view.click({position:spots['2']})
    await covers.first().waitFor()
    expect(await covers.count()).toBe(8)
    await tab.setViewportSize({width:720,height:880})
    await expect.poll(()=>covers.count()).toBe(4)
    await capture('narrow-case')
    const indexes = new Set<string>()
    for (let i=0;i<4;i++) {
      for (const name of await activeSlots()) indexes.add(name)
      if (i<3) await shelves.getByRole('button',{name:'下一排'}).click()
    }
    expect(indexes).toEqual(new Set(files.map(row=>row.category)))
    expect(await covers.count()).toBe(1)
    await covers.first().click()
    await reports.waitFor()
    await tab.keyboard.press('Escape')
    await covers.first().waitFor()
    await covers.first().click()
    await reports.waitFor()
    files=[]
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-access-changed')))
    await shelves.getByText('暂时没有他人共享的文件').waitFor()
    expect(await reports.count()).toBe(0)
    files=beforeShelves
    await shelves.getByRole('button',{name:'刷新他人共享'}).click()
    await covers.first().waitFor()
    expect(new Set(await activeSlots())).toEqual(new Set(files.map(row=>row.category)))
    await shelves.getByRole('button',{name:'离开书架'}).click()
    await scene.locator('#view[data-projection=overview]').waitFor()
    await tab.setViewportSize({width:1320,height:900})
    await expect.poll(async()=>(await view.boundingBox()).width).toBe(980)
    // The counter still opens the complete searchable ledger.
    await view.click({position:spots['-1']})
    const choices=dialog.locator('.library-results button')
    await choices.first().waitFor()
    await dialog.getByRole('button',{name:'行业研究',exact:true}).click()
    expect(await choices.count()).toBe(1)
    expect(await choices.first().innerText()).toContain('季度研究简报.pdf')
    const folders=dialog.getByRole('group',{name:'书架'}).getByRole('button')
    expect(new Set(await folders.allTextContents())).toEqual(new Set(['全部',...files.map(row=>row.category)]))
    await dialog.getByRole('button',{name:'全部',exact:true}).click()
    expect(await choices.count()).toBe(4)
    await scene.locator('html[data-reading-desk]').waitFor({state:'attached'})
    expect(await dialog.evaluate((n:HTMLElement)=>Array.from(n.querySelectorAll('*')).every(node=>
      !/Songti|SimSun|宋体|Georgia|(^|[ ,])serif/i.test(getComputedStyle(node).fontFamily)))).toBe(true)
    await capture('results')
    const input=dialog.getByRole('textbox')
    const original=files
    files=[...files,...Array.from({length:8},(_,i)=>({id:'sheet'+i,name:'翻页测试 '+i+'.pdf',category:'数据分析',owner:'小岚'}))]
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-catalog')))
    await dialog.getByRole('button',{name:'下一页'}).click()
    expect(await choices.count()).toBe(5)
    await input.press('PageDown')
    expect(await choices.count()).toBe(2)
    await capture('folio')
    await dialog.getByRole('button',{name:'上一页'}).click()
    expect(await choices.count()).toBe(5)
    files=original
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-catalog')))
    await dialog.getByText('季度研究简报.pdf').waitFor()
    await input.fill('小岚 季度')
    await input.press('ArrowDown')
    await tab.keyboard.press('Enter')
    const result=await tab.evaluate(()=>({opened:(window as any).opened,active:(window as any).selected,right:(window as any).revealed}))
    expect(result).toMatchObject({opened:{scope:{sessionId:'session-00000000-0000-0000-0000-000000000001'},
      tab:{type:'editor',path:'knowledge/'+id+'/季度研究简报.pdf', meta:{fileId:id,sherlockPanel:'right'}}},active:'knowledge-file:'+id,right:true})
    expect(await tab.locator('[data-digital-office=conversation]').count()).toBe(1)
    expect(await view.evaluate(()=>document.body.textContent!.includes('季度研究简报'))).toBe(false)
    await tab.locator('#odyssey-right-workspace-panel').click()
    expect(await dialog.isVisible()).toBe(true)
    await tab.evaluate(()=>document.documentElement.dataset.odysseyTheme='light')
    await tab.setViewportSize({width:720,height:880})
    await input.fill('')
    await choices.nth(1).click()
    expect(await tab.evaluate(()=>(window as any).selected)).toBe('knowledge-file:'+'a'.repeat(32))
    expect(await dialog.evaluate((node:HTMLElement)=>node.scrollWidth<=node.clientWidth)).toBe(true)
    await capture('narrow')
    await dialog.getByRole('button',{name:'行业研究',exact:true}).click()
    files=[{id:'1'.repeat(32),name:'目录新文件.pdf',category:'A新目录',owner:'小齐'},...files]
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-catalog')))
    await dialog.getByRole('button',{name:'A新目录',exact:true}).waitFor()
    expect(await choices.count()).toBe(1)
    expect(await choices.first().innerText()).toContain('季度研究简报')
    files=files.slice(3)
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-shared-access-changed')))
    await dialog.getByText('信息设计与可视化.docx').waitFor()
    expect(await choices.count()).toBe(2)
    expect(await dialog.getByRole('button',{name:'全部',exact:true}).getAttribute('aria-pressed')).toBe('true')
    expect(await dialog.innerText()).not.toContain('行业研究')
    await input.fill('信息')
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-account-changed')))
    await trigger.press('Enter')
    await dialog.getByText('信息设计与可视化.docx').waitFor()
    expect(await input.inputValue()).toBe('')
    await input.press('Escape')
    await trigger.waitFor()
    await scene.locator('html:not([data-reading-desk])').waitFor({state:'attached'})
    await tab.setViewportSize({width:1320,height:900})
    await expect.poll(async()=>(await view.boundingBox()).width).toBe(980)
    await view.hover({position:spots['-2']})
    await tip.filter({hasText:'上传共享'}).waitFor()
    await view.click({position:spots['-2']})
    const upload=tab.getByRole('dialog',{name:'上传共享'})
    await upload.waitFor()
    const picker=upload.locator('input[type=file]')
    const publish=upload.getByRole('button',{name:'共享文件',exact:true})
    expect(await publish.isDisabled()).toBe(true)
    const file={name:'本机说明.txt',mimeType:'text/plain',buffer:Buffer.from('fixture')}
    await picker.setInputFiles(file)
    await upload.getByText(file.name).waitFor()
    expect(await publish.isDisabled()).toBe(true)
    await upload.getByRole('button',{name:'业务流程'}).click()
    await capture('share')
    await publish.evaluate((button:HTMLButtonElement)=>button.click())
    expect(additions).toEqual([])
    await publish.click()
    await upload.getByRole('alert').waitFor()
    expect(additions).toEqual([file.name])
    expect(publications).toEqual(['1 业务流程'])
    await publish.click()
    await upload.getByText(/1 份文件已同步/).waitFor()
    expect(additions).toEqual([file.name])
    expect(publications).toEqual(['1 业务流程','1 业务流程'])
    expect(await view.evaluate(()=>document.body.textContent!.includes('本机说明.txt'))).toBe(false)
    await upload.getByRole('button',{name:'我的共享',exact:true}).click()
    const register=tab.getByRole('dialog',{name:'我的共享'})
    await register.getByRole('button',{name:/本机说明/}).click()
    const retract=register.getByRole('button',{name:'撤回共享'})
    await retract.evaluate((button:HTMLButtonElement)=>button.click())
    expect(withdrawals).toEqual([])
    await capture('register')
    await retract.click()
    await register.getByText(/已撤回共享/).waitFor()
    expect(withdrawals).toEqual(['own entry'])
    await register.getByRole('button',{name:'在知识库中查看'}).click()
    expect(await tab.evaluate(()=>(window as any).management)).toBe('shared')
    files=[]
    await trigger.press('Enter')
    await dialog.getByText('暂时没有他人共享的文件').waitFor()
    expect(await folders.count()).toBe(0)
    expect(await choices.count()).toBe(0)
    expect(await dialog.innerText()).not.toContain('本机说明')
    await capture('empty')
    await dialog.getByRole('button',{name:'上传共享'}).click()
    // Reading or typing in the right pane during an upload must not
    // silently abandon the rest of a batch.
    await picker.setInputFiles([file, file, {...file, name:'第二份.txt'}])
    await upload.getByText('已跳过重复选择的文件。').waitFor()
    await upload.getByRole('button',{name:'行业研究'}).click()
    delayImport=true
    await upload.getByRole('button',{name:'共享 2 份文件'}).click()
    await expect.poll(()=>!!finishImport).toBe(true)
    await tab.locator('#odyssey-right-workspace-panel').click()
    expect(await upload.isVisible()).toBe(true)
    await view.click({position:{x:5,y:5}})
    expect(await upload.getAttribute('aria-busy')).toBe('true')
    delayImport=false
    finishImport!()
    finishImport=undefined
    await upload.getByText(/2 份文件已同步/).waitFor()
    expect(publications.slice(-2)).toEqual(['2 行业研究','3 行业研究'])
    await upload.getByRole('button',{name:'完成'}).click()
    await trigger.waitFor()
    await tab.getByRole('button',{name:'上传共享',exact:true}).press('Enter')
    await picker.setInputFiles(file)
    await upload.getByRole('button',{name:'行业研究'}).click()
    delayImport=true
    await publish.click()
    await expect.poll(()=>!!finishImport).toBe(true)
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-identity-changed')))
    await trigger.waitFor()
    finishImport!()
    pause=true
    await trigger.press('Enter')
    await dialog.getByText('正在加载他人共享…').waitFor()
    await expect.poll(()=>!!resume).toBe(true)
    await tab.evaluate(()=>document.dispatchEvent(new Event('sherlock:knowledge-identity-changed')))
    await trigger.waitFor()
    resume!()
    await tab.getByRole('button',{name:'返回大厅'}).click()
    await home.waitFor()
    expect(await tab.locator('.af-library').count()).toBe(0)
    expect(publications).toHaveLength(4)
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
