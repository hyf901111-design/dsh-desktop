import {pathToFileURL} from 'node:url'
import {mkdtemp, rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build} from 'esbuild'
import {afterAll, beforeAll, expect, it} from 'vitest'
import {FactoryProjectStore} from '../src/main/app-factory-projects'
import type {ProjectDraft, ProjectInfo, VersionInfo} from '../src/shared/app-factory-projects'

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
      window.factoryHost=new WorkspaceSurfaceHost(document)
      window.factory=mountAppFactory(document,window.factoryHost,()=> '')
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
    <title>创建新应用</title><style>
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

it('keeps drawn ink in its own draft and generation checkpoint when preview or another surface takes over', async () => {
  const {page,errors}=await openFactory()
  const dir=await mkdtemp(join(tmpdir(),'factory-pen-'))
  let store=new FactoryProjectStore(dir)
  try {
    const seed:ProjectDraft=await page.evaluate(()=>(window as any).projects()[0])
    const {id:original,owner}=seed
    const released=crypto.randomUUID()
    store.request('save',owner,original,{project:seed,expected:0,snapshot:{versionId:released,createdAt:1,label:'既有发布',publish:true}})
    await page.exposeFunction('inkStore',(method:string,profile:string,id?:string,value?:unknown)=>store.request(method,profile,id,value))
    const connect=()=>page.evaluate(()=>{ (window as any).projectRequest=(window as any).inkStore })
    await connect()
    const draft=(id=original)=>store.request('load',owner,id) as ProjectDraft
    const list=()=>store.request('list',owner) as ProjectInfo[]
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
    const board=page.getByRole('tab',{name:'原型',exact:true}), preview=page.getByRole('tab',{name:'应用预览'})
    await board.click()
    async function startStroke(offset:number) {
      await page.getByRole('button',{name:'画笔 (P)'}).click()
      const stage=await page.locator('.af-board-stage').boundingBox()
      const x=stage.x+60+offset, y=stage.y+70+offset
      await page.mouse.move(x,y);await page.mouse.down()
      await page.mouse.move(x+36,y+12,{steps:4})
    }
    await page.evaluate(()=>{
      const scope=window as any
      window.fetch=async (_url,init)=>{
        const input=JSON.parse(String(init!.body))
        if(input.op==='ack')return Response.json({ok:true})
        scope.lastTurn=input
        const messages=[{ready:true,key:'ink'}, {requestId:crypto.randomUUID(),args:{op:'save',html:'<p>笔迹预览</p>'}}, {end:true}]
        return new Response(messages.map(message=>JSON.stringify(message)).join('\n')+'\n',
          {headers:{'x-app-turn':crypto.randomUUID()}})
      }
    })
    await startStroke(0);await page.mouse.up()
    await startStroke(25)
    await page.evaluate(()=>(window as any).factory.prepare('session-6f2a9d42-c031-4d78-bafd-577672121e7a','根据原型生成应用'))
    await page.frameLocator('iframe').getByText('笔迹预览').waitFor()
    await page.mouse.up()
    expect((await page.evaluate(()=>(window as any).lastTurn.context.description)).match(/\. 画笔/g)).toHaveLength(2)
    const versions=store.request('versions',owner,original) as VersionInfo[]
    const snapshot=store.request('version',owner,original,versions[0]!.versionId) as ProjectDraft
    expect(snapshot.id).toBe(original)
    expect(snapshot.board.items.map(item=>[item.kind,item.width,item.height])).toEqual([['pen',36,12],['pen',36,12]])
    await board.click()
    expect(await page.locator('[data-kind=pen]').count()).toBe(2)

    await startStroke(50)
    await preview.press('Enter')
    await page.mouse.up()
    await expect.poll(()=>draft().board.items.length).toBe(3)
    await board.click()
    await startStroke(75)
    await page.evaluate(()=>(window as any).factoryHost.close('app-factory'))
    await page.mouse.up()
    await expect.poll(()=>draft().board.items.length).toBe(4)

    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{create:true}})))
    await page.getByRole('button',{name:'绘制参考原型'}).click()
    await expect.poll(()=>list().length).toBe(2)
    expect(await page.locator('[data-kind=pen]').count()).toBe(0)
    await startStroke(0);await page.mouse.up()
    const other=list().find(p=>p.id!==original)!.id
    await expect.poll(()=>draft(other).board.items.length).toBe(1)
    store.close()
    store=new FactoryProjectStore(dir)
    expect(draft().board.items).toHaveLength(4)
    expect(draft(other).board.items).toHaveLength(1)
    expect((store.request('version',owner,original,released) as ProjectDraft).board.items).toHaveLength(0)
    await page.reload()
    await page.addScriptTag({content:script})
    await connect()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
    await board.click()
    expect(await page.locator('[data-kind=pen]').count()).toBe(4)
    expect(errors).toEqual([])
  } finally { await page.close();store.close();await rm(dir,{recursive:true,force:true}) }
},30000)

it('keeps the draft preview and board alive across tab clicks, keyboard navigation and compact layouts', async () => {
  const {page,errors}=await openFactory()
  try {
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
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

it('slides the same view thumb from its current position and keeps its track fixed in a compact header', async () => {
  const {page,errors}=await openFactory()
  try {
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
    const tabs=page.getByRole('tablist',{name:'工作区视图'})
    const thumb=tabs.locator('.af-tab-thumb'), board=tabs.getByRole('tab',{name:'原型'}), preview=tabs.getByRole('tab',{name:'应用预览'})
    const geometry=()=>tabs.evaluate((root:HTMLElement)=>{
      const rect=(selector:string)=>root.querySelector(selector)!.getBoundingClientRect()
      const selected=rect('[aria-selected=true]'), slider=rect('.af-tab-thumb')
      return {track:root.getBoundingClientRect().x,left:slider.x,width:slider.width,target:selected.x,targetWidth:selected.width}
    })
    async function settled() {
      await thumb.evaluate(async (el:HTMLElement)=>{ await Promise.all(el.getAnimations().map(motion=>motion.finished)) })
      const box=await geometry()
      expect(box.left).toBeCloseTo(box.target,1)
      expect(box.width).toBeCloseTo(box.targetWidth,1)
      return box
    }
    const stopAtFrame=(event:string,fraction:number)=>thumb.evaluate((el:HTMLElement,at:{event:string;fraction:number})=>{
      el.parentElement!.addEventListener(at.event,()=>{
        const motion=el.getAnimations()[0]!
        motion.pause()
        motion.currentTime=Number(motion.effect!.getTiming().duration)*at.fraction
      },{once:true})
    },{event,fraction})
    await page.setViewportSize({width:420,height:720})
    await expect.poll(()=>page.locator('.af-header').evaluate((el:HTMLElement)=>el.clientWidth)).toBe(420)
    const left=(await board.boundingBox()).x
    const start=await settled()
    expect(start.left).toBeGreaterThan(left)
    // Freeze the real CSS transition at a repeatable interior frame, then use an
    // actual keyboard gesture to reverse it while the thumb is between buttons.
    await stopAtFrame('click',.26)
    await board.click()
    const middle=(await geometry()).left
    expect(middle).toBeGreaterThan(left+1)
    expect(middle).toBeLessThan(start.left-1)
    expect((await geometry()).track).toBeCloseTo(start.track,1)
    await stopAtFrame('keydown',0)
    await board.press('End')
    expect((await geometry()).left).toBeCloseTo(middle,1)
    await thumb.evaluate((el:HTMLElement)=>el.getAnimations()[0]!.play())
    expect((await settled()).track).toBeCloseTo(start.track,1)
    expect(await thumb.evaluate((el:HTMLElement)=>getComputedStyle(el).backgroundColor)).toBe('rgb(255, 255, 255)')
    await stopAtFrame('click',.26)
    await board.click()
    await page.setViewportSize({width:320,height:720})
    await expect.poll(()=>page.locator('.af-header').evaluate((el:HTMLElement)=>el.clientWidth)).toBe(320)
    const resized=await geometry()
    expect(resized.left).toBeGreaterThan(resized.target+1)
    expect(resized.left).toBeLessThan((await preview.boundingBox()).x-1)
    await thumb.evaluate((el:HTMLElement)=>el.getAnimations()[0]!.play())
    await settled()
    await page.evaluate(()=>document.body.setAttribute('data-ds-dark-theme',''))
    await expect.poll(()=>thumb.evaluate((el:HTMLElement)=>getComputedStyle(el).backgroundColor)).toBe('rgb(60, 60, 60)')
    await page.emulateMedia({reducedMotion:'reduce'})
    await board.press('End')
    expect(await thumb.evaluate((el:HTMLElement)=>el.getAnimations().length)).toBe(0)
    await settled()
    expect(await preview.evaluate((el:HTMLElement)=>el===document.activeElement)).toBe(true)
    await page.getByRole('button',{name:/项目名称很长/}).click()
    await page.getByRole('menuitem',{name:'新建原型'}).click()
    expect(await preview.isDisabled()).toBe(true)
    await board.press('End')
    expect(await board.getAttribute('aria-selected')).toBe('true')
    await settled()
    expect(errors).toEqual([])
  } finally { await page.close() }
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
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/3D/}).click()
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
    await page.getByRole('menuitem',{name:'创建新应用',exact:true}).click()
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
