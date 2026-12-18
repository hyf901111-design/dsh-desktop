import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { factoryManagementIcon } from '../src/preload/app-factory/catalog'
import type { ProjectDraft } from '../src/shared/app-factory-projects'

it('opens the central project directory and edits, manages and confirms deletion for the chosen row', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin: {resolveDir:process.cwd(),contents:`
      import {mountAppFactory} from './src/preload/app-factory/workspace'
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
      import {mountWorkspaceAppWelcome} from './src/preload/workspace-welcome'
      import {ScheduledTaskView} from './src/preload/scheduled/view'
      import {mountNavigationShortcuts} from './src/preload/navigation-shortcuts'
      import {mountHomeAppShortcuts} from './src/preload/home-app-shortcuts'
      import {installKnowledgeSidebar} from './scripts/lib/knowledge-client.mjs'
      import {getFactoryAppListing,setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
      setFactoryProfile('directory-fixture')
      window.installListing=writeFactoryApp
      window.listing=getFactoryAppListing
      const host=new WorkspaceSurfaceHost(document)
      window.navigateBack=()=>host.back()
      window.factory=mountAppFactory(document,host,()=> '')
      window.officeWelcome=mountWorkspaceAppWelcome(document,host,{create:async()=>{},flush:async()=>{}})
      window.addEventListener('sherlock:workspace-app-projects-request',({detail})=>{
        window.dispatchEvent(new CustomEvent('sherlock:workspace-app-projects-reply',{detail:{
          requestId:detail.requestId,loading:false,projects:[{id:'existing',title:'已有项目',workspace:'原工作区',updatedAt:Date.now()}]
        }}))
      })
      document.addEventListener('sherlock:app-factory-chat-scope',event=>{window.scope=event.detail})
      const shortcuts=mountNavigationShortcuts(document,{read:()=>({side:[]}),save:()=>true,open:action=>{
        window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{manage:action==='manage-apps',create:action==='app-factory'}}))
      }})
      new ScheduledTaskView(document,{},host,undefined,{newNote:async()=>{},openFactoryApp:shortcuts.openSidebar}).mount()
      const rightPane = document.querySelector('[data-fixture-right]')
      const home = document.querySelector('.wSkVaW_root')
      document.addEventListener('sherlock:workspace-surface-change', ({detail})=>{
        home.dataset.odysseyPage=detail.active?'conversation':'home'
      })
      const setPanelState = ({open})=>{
        rightPane.dataset.odysseyPanelRight=open?'open':'closed'
        rightPane.querySelector('button').setAttribute('aria-expanded',String(open))
      }
      setPanelState({open:false})
      rightPane.onclick=()=>setPanelState({open:rightPane.dataset.odysseyPanelRight!=='open'})
      installKnowledgeSidebar({service:{
        registerTab:()=>()=>{}, getSnapshot:()=>({sessionId:'empty-workspace-chat'}), setPanelState,
      },document})
      mountHomeAppShortcuts(document, action=>{
        window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{
          detail:{manage:action==='manage-apps',create:action==='app-factory'},
        }))
      })
    `},bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'dataurl'},
    plugins:[{name:'project-store',setup(context) {
      context.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'fixture'}))
      context.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const ipcRenderer={invoke:(_channel,...args)=>window.requestProject(...args)}'}))
    }}]
  })
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const directory = await mkdtemp(join(tmpdir(),'factory-directory-'))
  const store = new FactoryProjectStore(directory), owner = 'directory-fixture'
  const icon = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><circle cx="8" cy="8" r="5"/></svg>')
  function seed(name: string, description: string, released: boolean) {
    const id = 'factory-app-' + randomUUID(), versionId = randomUUID()
    const p: ProjectDraft = {id, owner, name, description, icon, revision:0, html:'<p>项目预览</p>',
      board:{viewport:{x:0,y:0,zoom:1},items:[]},updatedAt:Date.now()}
    store.request('save',owner,id,{project:p,expected:0,snapshot:{versionId,label:'原有版本',createdAt:p.updatedAt,publish:released}})
    return {...p, releaseId:versionId}
  }
  try {
    const draft = seed('项目进度追踪','个人草稿',false)
    const released = seed('项目进度追踪','团队发布版',true)
    const legacy = seed('季度复盘','旧版本项目',true)
    const load = (id: string) => store.request('load',owner,id) as ProjectDraft
    const versions = (id: string) => store.request('versions',owner,id)
    const [draftVersions,releaseVersions,legacyVersions] = [draft,released,legacy].map(p=>versions(p.id))
    const page = await browser.newPage({viewport:{width:1300,height:800}})
    page.setDefaultTimeout(4000)
    const errors: string[] = []
    page.on('pageerror',(error: Error)=>errors.push(error.message))
    page.on('console',(message: {type(): string; text(): string})=>{ if(message.type()==='error')errors.push(message.text()) })
    let delay: Promise<void> | undefined
    await page.exposeFunction('requestProject',async(method:string,account:string,id?:string,value?:unknown,pointer?:string)=>{
      if(method==='load' && id===draft.id)await delay
      return store.request(method,account,id,value,pointer)
    })
    await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',
      body:'<title>EWork Odyssey</title><link rel="icon" href="data:,"><style>body{margin:0}main{position:fixed;inset:14px 270px 20px 90px}</style><aside data-dsh-sidebar-root data-dsh-sidebar-wide="true"><div class="hHd-Xa_newSessionGroup"></div></aside><main class="pI_x6G_centerCol"><section class="wSkVaW_root" data-odyssey-page="home" data-ework-turn-session="empty-workspace-chat"><div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></section></main><aside data-dsh-panel-host data-fixture-right><button>右栏</button></aside>'}))
    await page.route(/^https:\/\/factory\.test\/(?:odyssey-home-[a-z]+-28|figma-check)\.svg$/,(route:any)=>route.fulfill({
      contentType:'image/svg+xml',body:decodeURIComponent(icon.split(',')[1]!)
    }))
    await page.goto('https://factory.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    await page.evaluate((app:unknown)=>(window as any).installListing(app),released)
    const homeTray = page.getByRole('navigation',{name:'应用快捷入口'})
    const rightPane = page.getByRole('button',{name:'右栏',exact:true})
    const manager = page.getByRole('region',{name:'管理我的应用',exact:true})
    const sidebarProjects = () => page.evaluate(() => (window as any).factory.sidebarProjects())
    const sidebarFilter = () => page.evaluate(() => document.documentElement.dataset.sidebarFilter)
    for (const originallyOpen of [false, true]) {
      if (await rightPane.getAttribute('aria-expanded') !== String(originallyOpen)) await rightPane.click()
      await homeTray.getByRole('button',{name:'管理我的应用',exact:true}).click()
      await manager.getByRole('heading',{name:'最近项目',exact:true}).waitFor()
      await expect.poll(sidebarFilter).toBe('manage-apps')
      await manager.locator('li[data-project-id]').nth(2).waitFor()
      const ids = await manager.locator('li[data-project-id]').evaluateAll((nodes:HTMLElement[])=>nodes.map(n=>n.dataset.projectId))
      expect((await sidebarProjects()).map((p:ProjectDraft)=>p.id)).toEqual(ids)
      expect(ids).toHaveLength(3)
      expect(await rightPane.getAttribute('aria-expanded')).toBe('true')
      expect(await manager.locator('.af-directory-topbar button').count()).toBe(0)
      await page.evaluate(()=>(window as any).navigateBack())
      await homeTray.waitFor()
    }
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory')))
    const creator = page.getByRole('region',{name:'创建新应用',exact:true})
    await creator.getByRole('heading',{name:'创建新应用',exact:true}).waitFor()
    await expect.poll(sidebarFilter).toBe('app-factory')
    expect(await sidebarProjects()).toHaveLength(3)
    await creator.getByRole('button',{name:'最近项目'}).click()
    expect(await creator.locator('.af-directory-brand').textContent()).toBe('创建新应用')
    expect(await creator.getByRole('button',{name:'返回「创建新应用」'}).getAttribute('title')).toBe('返回「创建新应用」')
    const recent = page.getByRole('region',{name:'最近项目'})
    const row = (id:string) => recent.locator('li[data-project-id="'+id+'"]')
    const control = (id:string, name:string) => row(id).getByRole('button',{name,exact:true})
    await row(draft.id).getByText('个人草稿',{exact:true}).waitFor()
    await row(legacy.id).getByText('已下架',{exact:true}).waitFor()
    expect(await recent.getByRole('button',{name:'编辑',exact:true}).count()).toBe(3)
    expect(await page.getByRole('dialog').count()).toBe(0)
    expect(await recent.evaluate((el:HTMLElement)=>{
      const parent = el.parentElement!.getBoundingClientRect(), content = el.getBoundingClientRect()
      return content.width===parent.width && content.height===parent.height
    })).toBe(true)
    const evidence = process.env.SHERLOCK_TEST_EVIDENCE_DIR
    if(evidence){ await mkdir(evidence,{recursive:true}); await recent.screenshot({path:join(evidence,'factory-directory-light.png')}) }
    const main = page.locator('main')
    await main.evaluate((el:HTMLElement)=>{el.style.width='565px'})
    await expect.poll(()=>recent.evaluate((el:HTMLElement)=>el.clientWidth)).toBe(565)
    expect(await row(released.id).evaluate((el:HTMLElement)=>{
      const box=(selector:string)=>el.querySelector(selector)!.getBoundingClientRect()
      const identity=box('.af-directory-identity'), state=box('.af-directory-state'), date=box('time'), actions=box('.af-directory-actions')
      return {indent:state.left-identity.left, verticalOffset:state.top-date.top, room:date.right<actions.left, overflow:el.scrollWidth-el.clientWidth}
    })).toMatchObject({indent:0,verticalOffset:0,room:true,overflow:0})
    await row(released.id).locator('.af-directory-open').hover()
    expect(await row(released.id).evaluate((el:HTMLElement)=>getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
    await main.evaluate((el:HTMLElement)=>{el.style.width='264px'})
    await expect.poll(()=>recent.evaluate((el:HTMLElement)=>el.clientWidth)).toBe(264)
    expect(await row(released.id).evaluate((el:HTMLElement)=>{
      const row=el.getBoundingClientRect()
      return [...el.querySelectorAll('button')].every(button=>{
        const b=button.getBoundingClientRect(); return b.width>0 && b.left>=row.left && b.right<=row.right
      }) && el.scrollWidth<=el.clientWidth
    })).toBe(true)
    await page.evaluate(()=>document.body.setAttribute('data-ds-dark-theme',''))
    await expect.poll(()=>recent.evaluate((el:HTMLElement)=>getComputedStyle(el).backgroundColor)).toBe('rgb(30, 30, 30)')
    if(evidence)await recent.screenshot({path:join(evidence,'factory-directory-narrow-dark.png')})
    await main.evaluate((el:HTMLElement)=>el.style.removeProperty('width'))

    // A delayed load for one of two identically named projects cannot open over the other row's confirmation.
    let resume!: () => void
    delay = new Promise(resolve=>{resume=resolve})
    await page.evaluate((id:string)=>(window as any).factory.openSidebarProject(id),draft.id)
    await control(released.id,'删除').click()
    const confirm = page.getByRole('dialog',{name:'删除项目'})
    await confirm.waitFor()
    resume(); delay=undefined
    await confirm.getByRole('button',{name:'取消'}).click()
    expect(await page.getByRole('dialog').count()).toBe(0)
    expect(load(released.id).name).toBe(released.name)

    await control(draft.id,'管理').click()
    const draftForm = page.getByRole('dialog',{name:'项目管理'})
    await draftForm.getByLabel('应用名称').fill('个人进度')
    await draftForm.getByLabel('应用说明').fill('')
    await draftForm.getByRole('group',{name:'图标库',exact:true}).getByRole('button').last().click()
    await draftForm.getByRole('button',{name:'保存'}).click()
    await row(draft.id).getByText('个人进度',{exact:true}).waitFor()
    expect(load(draft.id)).toMatchObject({name:'个人进度',description:'',html:draft.html,board:draft.board})
    expect(load(draft.id).icon).not.toBe(icon)
    expect(versions(draft.id)).toEqual(draftVersions)
    expect(load(released.id)).toMatchObject({name:released.name,icon,description:released.description})

    const listing = () => page.evaluate((id:string)=>(window as any).listing(id),released.id)
    await control(released.id,'管理').click()
    const form = page.getByRole('dialog',{name:'应用管理'})
    await form.getByText('v1',{exact:true}).waitFor()
    await form.getByLabel('应用名称').fill('团队进度')
    await form.getByLabel('应用说明').fill('团队共享说明')
    await form.getByRole('switch',{name:'上架状态'}).click()
    await form.getByRole('button',{name:'保存'}).click()
    await row(released.id).getByText('已下架',{exact:true}).waitFor()
    await row(released.id).getByText('团队共享说明',{exact:true}).waitFor()
    expect(await listing()).toMatchObject({id:released.id,name:'团队进度',listed:false,releaseId:released.releaseId})
    expect(versions(released.id)).toEqual(releaseVersions)
    await control(released.id,'管理').click()
    await form.getByRole('switch',{name:'上架状态'}).click()
    await form.getByRole('button',{name:'保存'}).click()
    await row(released.id).getByText('已上架',{exact:true}).waitFor()

    await control(released.id,'删除').click()
    await confirm.getByText('团队进度',{exact:true}).waitFor()
    const newer = load(released.id)
    store.request('save',owner,released.id,{project:{...newer,description:'另一个窗口刚刚保存的修改'},expected:newer.revision})
    await confirm.getByRole('button',{name:'永久删除'}).click()
    await expect.poll(()=>confirm.getByRole('alert').textContent()).toContain('项目已更新')
    expect((await listing()).listed).toBe(true)
    expect(versions(released.id)).toEqual(releaseVersions)
    await confirm.getByRole('button',{name:'取消'}).click()
    await control(released.id,'删除').click()
    await confirm.getByRole('button',{name:'永久删除'}).click()
    await row(released.id).waitFor({state:'detached'})
    expect(await listing()).toBeUndefined()
    expect(versions(released.id)).toEqual([])
    expect(versions(draft.id)).toEqual(draftVersions)
    expect(versions(legacy.id)).toEqual(legacyVersions)

    expect((await sidebarProjects()).map((p:ProjectDraft)=>p.name)).toEqual(['个人进度','季度复盘'])
    await page.evaluate((id:string)=>(window as any).factory.openSidebarProject(id),draft.id)
    const switcher = page.getByRole('button',{name:'切换项目，个人进度'})
    await switcher.click()
    await page.getByRole('menuitem',{name:'查看全部项目'}).click()
    await recent.getByRole('heading',{name:'最近项目'}).waitFor()
    await page.getByRole('button',{name:'返回编辑器'}).click()
    await switcher.waitFor()
    await page.getByRole('button',{name:'更多',exact:true}).click()
    const sidebarMenu=page.locator('[data-sidebar-more]')
    expect(await sidebarMenu.locator('[aria-current="page"]').allTextContents()).toEqual(['创建新应用'])
    await sidebarMenu.getByRole('menuitem',{name:'管理我的应用',exact:true}).click()
    await manager.getByRole('heading',{name:'最近项目',exact:true}).waitFor()
    expect(await manager.locator('.af-directory-brand').textContent()).toBe('管理我的应用')
    expect(await manager.locator('.af-directory-brand i').evaluate((el:HTMLElement)=>el.style.maskImage)).toContain(factoryManagementIcon)
    const headerLayout = (el: HTMLElement) => {
      const style = getComputedStyle(el)
      return [style.height, style.backgroundColor, style.borderBottomColor, style.gap]
    }
    const managerHeader = await manager.locator('.af-directory-topbar').evaluate(headerLayout)
    await row(draft.id).getByText('个人进度',{exact:true}).waitFor()
    expect(await manager.getByRole('button',{name:'编辑',exact:true}).count()).toBe(2)
    expect(await sidebarMenu.count()).toBe(0)
    if(evidence)await manager.screenshot({path:join(evidence,'factory-manage-apps-dark.png')})
    expect(await manager.locator('.af-directory-topbar button').count()).toBe(0)
    await page.evaluate(()=>(window as any).navigateBack())
    await switcher.waitFor()
    const runSession='session-'+randomUUID(), editSession='session-'+randomUUID()
    store.request('bindConversation',owner,legacy.id,{sessionId:runSession,scope:'published'})
    store.request('bindConversation',owner,draft.id,{sessionId:editSession,scope:'draft'})
    store.request('rememberConversationView',owner,draft.id,{sessionId:editSession,view:'board'})
    await page.evaluate((app:unknown)=>(window as any).installListing(app),legacy)
    const restore = (sessionId:string)=>page.evaluate((id:string)=>{
      const {factory}=window as any
      return factory.conversationLocation(id).then((location:unknown)=>factory.restoreConversation(id,location))
    },sessionId)
    for (const manage of [true, false]) {
      await page.evaluate((manage:boolean)=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{
        detail:{manage,create:!manage}
      })),manage)
      await expect.poll(sidebarFilter).toBe(manage ? 'manage-apps' : 'app-factory')
      if (manage) await row(draft.id).waitFor()
      else await creator.getByRole('heading',{name:'创建新应用'}).waitFor()
      expect(await sidebarProjects()).toMatchObject([
        {id:draft.id, name:'个人进度', draftSessionIds:[editSession]},
        {id:legacy.id, draftSessionIds:[]}
      ])
      await page.evaluate((id:string)=>(window as any).factory.openSidebarProject(id),draft.id)
      await switcher.waitFor()
      expect(await page.evaluate(()=>(window as any).scope)).toMatchObject({scope:'draft',projectId:draft.id,existing:true,createSession:false})
      expect(await page.evaluate(({id,ids}:{id:string;ids:string[]})=>(window as any).factory.conversations(id,ids),
        {id:draft.id,ids:[runSession,editSession]})).toEqual([editSession])
    }
    await restore(runSession)
    await page.getByRole('button',{name:'项目对话，季度复盘'}).waitFor()
    await expect.poll(sidebarFilter).toBe(legacy.id)
    expect(await sidebarProjects()).toEqual([])
    expect(await page.evaluate(()=>(window as any).scope)).toMatchObject({scope:'published',restoreSession:runSession})
    await restore(editSession)
    await page.getByRole('tab',{name:'原型',selected:true}).waitFor()
    expect(await page.evaluate(()=>(window as any).scope)).toMatchObject({scope:'draft',restoreSession:editSession})

    for (const [mode, label] of [['note','笔记'],['spreadsheet','表格'],['presentation','演示'],['research','研究看板']]) {
      await page.evaluate((app: string)=>(window as any).officeWelcome.open(app),mode)
      const welcome = page.locator('.ew-app-welcome')
      await welcome.getByRole('button',{name:'最近项目'}).click()
      const header = welcome.locator('.af-directory-topbar')
      expect(await header.locator('.af-directory-brand').textContent()).toBe(label)
      expect(await header.evaluate(headerLayout)).toEqual(managerHeader)
      await welcome.getByRole('button',{name:/已有项目/}).waitFor()
      const back = header.getByRole('button',{name:'返回欢迎页'})
      expect(await back.boundingBox()).toMatchObject({width:28,height:28})
      await back.click()
      expect(await welcome.getByRole('button',{name:'最近项目'}).evaluate((el:HTMLElement)=>document.activeElement===el)).toBe(true)
    }
    await main.evaluate((el:HTMLElement)=>{el.style.width='264px'})
    await page.evaluate(()=>{
      const {officeWelcome} = window as any
      document.documentElement.dataset.odysseyLocale = 'en'
      officeWelcome.open('presentation')
    })
    const documentDirectory = page.locator('.ew-app-welcome .af-directory-documents')
    await page.locator('.ew-app-welcome').getByRole('button',{name:'Recent projects'}).click()
    await documentDirectory.getByRole('heading',{name:'Recent projects'}).waitFor()
    expect(await documentDirectory.evaluate((el: HTMLElement)=>el.clientWidth>0 && el.scrollWidth<=el.clientWidth)).toBe(true)
    expect(errors).toEqual([])
  } finally { await browser.close(); store.close(); await rm(directory,{recursive:true,force:true}) }
},25000)
