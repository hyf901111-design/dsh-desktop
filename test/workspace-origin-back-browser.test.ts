import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {expect,it} from 'vitest'

it('retraces the launch pages of scheduled tasks, plugins and published apps in the sidebar layout',async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const source=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    import {mountWorkspaceTopbarStyles} from './src/preload/workspace-topbar'
    import {ScheduledTaskView} from './src/preload/scheduled/view'
    import {IntegrationView} from './src/preload/integrations/view'
    import {mountAppFactory} from './src/preload/app-factory/workspace'
    import {setFactoryProfile,writeFactoryApp} from './src/preload/app-factory/catalog'
    import navigationCss from './src/preload/navigation-shortcuts.css?raw'
    const style=document.createElement('style');style.textContent=navigationCss;document.head.append(style)
    mountWorkspaceTopbarStyles(document)
    const host=new WorkspaceSurfaceHost(document), releases=new Map()
    const computer={id:'builtin:computer',kind:'plugin',tab:'plugins',name:'电脑控制',description:'桌面操作',source:'EWork 内置',revision:1,enabled:true,status:'已启用'}
    const integrations=new IntegrationView(document,{request:async()=>({type:'snapshot',snapshot:{revision:1,rows:[computer]}})},host)
    const tasks=new ScheduledTaskView(document,{list:async()=>[],workspaces:async()=>[],save(){},action(){}},host)
    integrations.mount();tasks.mount()
    const owner='navigation-test'
    setFactoryProfile(owner)
    window.leaveSurface=()=>host.back()
    mountAppFactory(document,host,()=>'')
    for(const name of ['展馆','资料册']){
      const releaseId=crypto.randomUUID(),id='factory-app-'+crypto.randomUUID()
      const entry={id,name,description:name,releaseId,icon:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h8v8z"/></svg>')}
      writeFactoryApp(entry)
      releases.set(id,{...entry,owner,versionId:releaseId,releaseNumber:1,createdAt:1,html:'<output>'+name+'</output>',board:{items:[]}})
      const shortcut=document.querySelector('[aria-label="打开'+name+'"]')
      shortcut.dataset.navigationApp=id
      shortcut.onclick=()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{appId:id}}))
    }
    window.projectRequest=(method,id)=>method==='readData'?{}:method==='list'?[]:releases.get(id)
    const plugin=document.querySelector('[aria-label=打开插件]'),timer=document.querySelector('[aria-label=打开定时任务]')
    plugin.dataset.navigationApp='plugin';timer.dataset.navigationApp='scheduled'
    plugin.onclick=()=>window.dispatchEvent(new CustomEvent('sherlock:integrations-open'))
    timer.onclick=()=>tasks.open()
    document.querySelector('[aria-label=创建应用]').onclick=()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{create:true}}))
  `},bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'dataurl'},plugins:[{name:'project-store',setup(context){
    context.onResolve({filter:/^electron$/},()=>({path:'electron',namespace:'mock'}))
    context.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
      export const ipcRenderer={invoke:async(channel,method,_owner,id)=>{
        // Mounting the application catalog also loads office sidebar rows.
        if(channel==='app-factory:digital-office-request')return {body:{rows:[]}}
        return window.projectRequest(method,id)
      }}
    `}))
  }}]})
  const browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  try{
    const page=await browser.newPage({viewport:{width:1000,height:680}})
    const errors:string[]=[]
    page.on('pageerror',(error:Error)=>errors.push(error.message))
    page.setDefaultTimeout(3000)
    await page.route('https://navigation.test/',(r:any)=>r.fulfill({contentType:'text/html; charset=utf-8',body:`
      <html lang="zh" data-navigation-sidebar-only><meta charset="utf-8"><style>aside{position:fixed;left:0;top:0;bottom:0;width:110px;display:flex;flex-direction:column;z-index:40}main.pI_x6G_centerCol{position:fixed;inset:8px 8px 8px 120px}</style>
      <aside data-dsh-sidebar-root>${['打开插件','打开定时任务','打开展馆','打开资料册','创建应用'].map(s=>'<button aria-label="'+s+'">'+s+'</button>').join('')}</aside>
      <main class="pI_x6G_centerCol"><article data-odyssey-page="research"><textarea>原会话草稿</textarea></article></main></html>`}))
    await page.goto('https://navigation.test/')
    await page.addScriptTag({content:source.outputFiles[0]!.text})
    const button=(name:string)=>page.getByRole('button',{name,exact:true})
    const back=button('返回上一页')
    // List pages leave through the host. Only detail pages and published
    // apps offer a local back button in the current sidebar layout.
    const leaveList=async()=>{
      expect(await back.count()).toBe(0)
      await page.evaluate(()=>(window as any).leaveSurface())
    }
    expect(errors).toEqual([])
    await button('打开插件').click()
    await page.locator('.ig-chrome').waitFor()
    expect(await back.count()).toBe(0)
    const pluginFilter=page.getByRole('textbox',{name:'搜索插件'})
    await pluginFilter.fill('电脑')
    await page.locator('[data-detail="builtin:computer"]').click()
    const computerDetail=page.getByRole('heading',{name:'电脑控制',exact:true})
    await computerDetail.waitFor()
    await button('打开定时任务').click()
    await page.locator('.st-search input').fill('每周回顾')
    await button('打开展馆').click()
    await page.frameLocator('.od-app-factory iframe').getByText('展馆',{exact:true}).waitFor()
    await button('打开资料册').click()
    await page.frameLocator('.od-app-factory iframe').getByText('资料册',{exact:true}).waitFor()
    const beforeIcon = await back.evaluate((el:HTMLElement)=>{
      const heading=el.nextElementSibling
      return heading?.classList.contains('workspace-app-title') && el.getBoundingClientRect().right<=heading.getBoundingClientRect().left
    })
    expect(beforeIcon).toBe(true)
    await back.press('Enter')
    await page.frameLocator('.od-app-factory iframe').getByText('展馆',{exact:true}).waitFor()
    await back.click()
    expect(await page.locator('.st-search input:visible').inputValue()).toBe('每周回顾')
    await leaveList()
    await computerDetail.waitFor()
    await back.click()
    expect(await pluginFilter.inputValue()).toBe('电脑')
    await leaveList()
    expect(await page.locator('main textarea:visible').inputValue()).toBe('原会话草稿')
    await button('创建应用').click()
    await button('最近项目').click()
    await button('打开展馆').click()
    await page.frameLocator('.od-app-factory iframe').getByText('展馆',{exact:true}).waitFor()
    await back.click()
    await page.locator('.af-directory-back').click()
    await button('绘制参考原型').waitFor()
    expect(errors).toEqual([])
  }finally{await browser.close()}
},18000)
