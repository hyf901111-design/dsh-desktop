import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {afterAll, beforeAll, expect, it} from 'vitest'

let browser: any
let script: string

beforeAll(async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin:{resolveDir:process.cwd(), contents:`
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {setFactoryProfile} from './src/preload/app-factory/catalog'
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {mountWindowResize} from './src/preload/window-resize'
      const owner='editor',id='factory-app-83fab45a-bae3-4eb9-aeb2-94ccc9449e63'
      const p={id,owner,name:'项目名称很长的 3D 创建编辑工作台',description:'',icon:'',revision:1,updatedAt:1,
        board:{items:[], viewport:{x:0,y:0,zoom:1}},
        html:'<label>物体名称 <input></label><button>旋转</button>'}
      const records=new Map([[id,p]])
      window.projects=()=>structuredClone([...records.values()])
      window.projectRequest=async (method,owner,id,value)=>{
        if(method==='list')return window.projects()
        if(method==='load')return structuredClone(records.get(id))
        if(method==='versions')return []
        if(method==='readData')return {}
        if(method==='save'){
          if((records.get(id)?.revision??0)!==value.expected)throw Error('版本不符')
          const revision=value.expected+1
          records.set(id,structuredClone({...value.project,revision}))
          return revision
        }
      }
      window.moves=[]
      mountWindowResize(document,gesture=>window.moves.push(gesture))
      window.fetch=async (_,init)=>{
        window.lastTurn=JSON.parse(init.body)
        return new Response('',{headers:{'x-app-turn':crypto.randomUUID()}})
      }
      setFactoryProfile(owner)
      window.factory=mountAppFactory(document,new WorkspaceSurfaceHost(document),()=> '')
      window.dispatchEvent(new CustomEvent('odyssey:open-app-factory'))
    `},bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'dataurl'},
    plugins:[{name:'project-storage',setup(ctx){
      ctx.onResolve({filter:/^electron$/},()=>({path:'ipc',namespace:'test'}))
      ctx.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const ipcRenderer={invoke:(_channel,...args)=>window.projectRequest(...args)}'}))
    }}]
  })
  browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  script = source.outputFiles[0]!.text
})
afterAll(async()=>browser?.close())

async function openFactory() {
  const page = await browser.newPage({viewport:{width:1280,height:800}})
  page.setDefaultTimeout(4000)
  const errors:string[]=[]
  page.on('pageerror',(error:Error)=>errors.push(error.message))
  await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',body:`
    <title>应用工厂</title><style>
    body{margin:0}.pI_x6G_centerCol{width:100vw;height:100vh}
    [data-dsh-panel-host]{position:fixed;right:10px;top:8px;z-index:40}
    #odyssey-right-workspace-panel{position:fixed;bottom:0;right:0}
    </style><main class="pI_x6G_centerCol"><div class="wSkVaW_root"></div></main>
    <aside id="odyssey-right-workspace-panel"><textarea aria-label="对话"></textarea></aside>
    <aside data-dsh-panel-host hidden><button aria-label="展开侧边栏" onclick="this.parentElement.hidden=true">◧</button></aside>`}))
  await page.goto('https://factory.test/')
  await page.addScriptTag({content:script})
  return {page,errors}
}

it('keeps the draft preview and board alive across tab clicks, keyboard navigation and compact layouts', async () => {
  const {page,errors}=await openFactory()
  try {
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('dialog',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
    const input=page.frameLocator('iframe').getByLabel('物体名称')
    await input.fill('旋转中的圆柱')
    const tabs=page.locator('.af-tabs button'), preview=tabs.nth(1), board=tabs.first()
    await preview.click()
    expect(await input.inputValue()).toBe('旋转中的圆柱')
    await board.click()
    await page.getByRole('button',{name:'放大',exact:true}).click()
    await preview.click()
    expect(await input.inputValue()).toBe('旋转中的圆柱')
    const panel=page.getByRole('tabpanel',{name:'应用预览',exact:true})
    expect(await panel.isVisible()).toBe(true)
    await preview.press('ArrowLeft')
    expect(await board.getAttribute('aria-selected')).toBe('true')
    expect(await board.evaluate((n:HTMLElement)=>n===document.activeElement)).toBe(true)
    expect(await page.getByRole('button',{name:'重置为 100%'}).innerText()).toContain('125%')
    await board.press('End')
    expect(await input.inputValue()).toBe('旋转中的圆柱')
    expect(await preview.getAttribute('aria-selected')).toBe('true')
    const header=page.locator('.af-header')
    for(const width of [1200,640,420,320,240]){
      await page.setViewportSize({width,height:700})
      await expect.poll(()=>header.evaluate((node:HTMLElement)=>Math.round(node.getBoundingClientRect().width))).toBe(width)
      const geometry=await header.evaluate((node:HTMLElement)=>{
        const rect=(selector:string)=>node.querySelector(selector)!.getBoundingClientRect()
        const head=node.getBoundingClientRect(), project=rect('.af-project-switch'), tabs=rect('.af-tabs'), actions=rect('.af-tools')
        return { fits:head.left<=project.left && project.right<=tabs.left && tabs.right<=actions.left && actions.right<=head.right,
          center:Math.abs((tabs.left+tabs.right-head.left-head.right)/2)}
      })
      expect(geometry.fits).toBe(true)
      if(width>=640)expect(geometry.center).toBeLessThan(2)
    }
    await header.getByRole('button',{name:'版本管理'}).press('Enter')
    await page.getByRole('menu',{name:'版本管理'}).waitFor()
    await page.keyboard.press('Escape')
    await header.getByRole('button',{name:'发布应用'}).press('Enter')
    await page.getByRole('dialog',{name:'发布应用'}).waitFor()
    expect(errors).toEqual([])
  }finally{await page.close()}
},20000)

it('opens an independent empty project from the sidebar or the project menu, and sends header drags to the client', async () => {
  const {page,errors}=await openFactory()
  try {
    const drag=async (x:number,y:number)=>{
      await page.mouse.move(x,y);await page.mouse.down()
      await page.mouse.move(x+32,y+20,{steps:3});await page.mouse.up()
    }
    const commands=()=>page.evaluate(()=>(window as any).moves.slice())
    await drag(400,31)
    expect(await commands()).toEqual(expect.arrayContaining(['move',{dx:32,dy:20},null]))

    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('dialog',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
    await page.frameLocator('iframe').getByLabel('物体名称').fill('原项目')
    const previous=await page.evaluate(()=>(window as any).projects())
    const trigger=page.locator('.af-project-switch')
    const panel=page.locator('[data-dsh-panel-host]')
    await panel.evaluate((node:HTMLElement)=>{node.dataset.odysseyPanelRight='closed';node.hidden=false})
    const reopen=panel.getByRole('button',{name:'展开侧边栏'})
    expect(await reopen.evaluate((b:HTMLElement)=>{const r=b.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===b})).toBe(true)
    await reopen.click()
    expect(await page.getByRole('dialog').count()).toBe(0)
    expect(await page.frameLocator('iframe').getByLabel('物体名称').inputValue()).toBe('原项目')
    await panel.evaluate((node:HTMLElement)=>{delete node.dataset.odysseyPanelRight})
    await trigger.click()
    await page.getByRole('menuitem',{name:'新建应用'}).click()
    await page.getByRole('heading',{name:'创建新应用'}).waitFor()
    await expect.poll(()=>page.getByLabel('对话').evaluate((n:HTMLElement)=>n===document.activeElement)).toBe(true)
    expect(await page.evaluate(()=>(window as any).projects())).toEqual(previous)
    expect((await commands()).filter((x:unknown)=>x==='move')).toHaveLength(1)

    // Starting over a second time via More must not leave an abandoned empty draft.
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{create:true}})))
    await page.evaluate(()=>(window as any).factory.prepare('new-session','创建一份新应用'))
    const {records,turn}=await page.evaluate(()=>({records:(window as any).projects(),turn:(window as any).lastTurn.context}))
    expect(records).toHaveLength(2)
    expect(records[0]).toEqual(previous[0])
    expect(turn).toMatchObject({id:records[1].id,title:'未命名应用',html:'',mode:'author'})
    expect(turn.id).not.toBe(previous[0].id)
    expect(records[1].board.items).toEqual([])
    expect(errors).toEqual([])
  }finally{await page.close()}
},20000)
