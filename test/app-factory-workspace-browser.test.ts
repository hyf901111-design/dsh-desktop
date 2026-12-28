import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { FactoryProjectStore } from '../src/main/app-factory-projects'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'
import { expect, it } from 'vitest'

it('creates a draft from chat, publishes an immutable version before the home plus and reopens it after reload', async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  const source = await build({
    stdin:{contents:`
      import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host';
      import {mountAppFactory} from './src/preload/app-factory/workspace';
      import {mountUiLocalization} from './src/preload/ui-localization';
      import {mountHomeAppShortcuts} from './src/preload/home-app-shortcuts';
      import {setFactoryProfile} from './src/preload/app-factory/catalog';
      import {createResidentConversations} from './scripts/lib/resident-conversations.mjs';
      setFactoryProfile('browser-fixture');
      const host = new WorkspaceSurfaceHost(document);
      window.factory = mountAppFactory(document,host,()=> '');
      mountUiLocalization(document);
      window.dshDesktop={appFactoryConversations:window.factory.conversations,appFactoryBindConversation:window.factory.bindConversation};
      const saved=JSON.parse(localStorage.getItem('native-catalog') || '{}');
      const list={phase:'ready',byId:saved,ids:Object.keys(saved),current:undefined};
      const fetchResource=window.fetch.bind(window);
      window.fetch=(url,init)=>{
        if(url!=='/sherlock/app-factory/turn'||!init?.body)return fetchResource(url,init);
        const {op,sessionId}=JSON.parse(init.body);
        if(op!=='seed-title')return fetchResource(url,init);
        list.byId[sessionId].title='新应用';localStorage.setItem('native-catalog',JSON.stringify(list.byId));
        return Promise.resolve(Response.json({ok:true}));
      };
      const group={workspaceId:'workspace-one',path:'/workspace-one',sessionIds:[...list.ids]};
      const state=value=>({getSnapshot:()=>value,subscribe:()=>()=>{}});
      const workspaces={list:state({phase:'ready',items:[group],recentWorkspaceId:group.workspaceId})};
      const sessions={list:state(list),binding:id=>!list.byId[id]?undefined:{session:{
        open:async()=>{},getSnapshot:()=>({openState:'open',chat:{order:[],nodes:new Map()},queue:[]})
      }},async create({workspaceId,sessionId}){
        if(workspaceId!==group.workspaceId)throw Error('工作区不符');
        list.ids.push(sessionId);list.byId[sessionId]={id:sessionId,blank:true};group.sessionIds.push(sessionId);
        return sessionId;
      },open(id){list.current=id;sync()}};
      const resident=createResidentConversations({sessions,workspaces,isPrivate:()=>true,doc:document,win:window,
        prepare:async()=>{},makeDraft:()=>({}),error:e=>console.error(e)});
      const sync=()=>resident.present(host.current()?.surface==='app-factory'
        ? {mode:'app-factory',owner:list.current,workspaceId:group.workspaceId} : undefined);
      document.addEventListener('sherlock:workspace-surface-change',sync);
      window.factoryNativeList=()=>structuredClone(list);
      window.selectFactoryHistory=(id,location)=>{
        list.current=id;sync()
        return window.factory.restoreConversation(id,location)
      };
      window.addExistingConversation=title=>{
        const id='session-'+crypto.randomUUID();
        list.ids.push(id);list.byId[id]={id,title,blank:false};group.sessionIds.push(id);
        localStorage.setItem('native-catalog',JSON.stringify(list.byId));
        return id;
      };
      mountHomeAppShortcuts(document, app=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{
        detail:{appId:app==='app-factory'?undefined:app,create:app==='app-factory'}})));
      document.querySelector('[data-sidebar-home]').onclick=()=>host.close('app-factory');
    `,resolveDir:process.cwd()}, bundle:true,format:'iife',write:false,
    plugins:[{name:'fixture-assets',setup(context){
      context.onResolve({filter:/\?(raw|inline)$/},a=>({path:resolve(a.resolveDir,a.path.split('?')[0]!),namespace:a.path.endsWith('?raw')?'raw':'inline'}))
      context.onLoad({filter:/.*/,namespace:'raw'},async a=>({contents:await readFile(a.path,'utf8'),loader:'text'}))
      context.onLoad({filter:/.*/,namespace:'inline'},async a=>({contents:'data:image/svg+xml,'+encodeURIComponent(await readFile(a.path,'utf8')),loader:'text'}))
      context.onResolve({filter:/^electron$/},()=>({namespace:'ipc',path:'electron'}))
      context.onLoad({filter:/.*/,namespace:'ipc'},()=>({contents:'export const ipcRenderer={invoke:(channel,...args)=>channel==="app-factory:ai-complete"?window.factoryAiRequest(args[0]):window.factoryRequest(...args)};'}))
    }}]
  })
  const browser = await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const dir=await mkdtemp(resolve(tmpdir(),'od-app-workspace-'))
  let store=new FactoryProjectStore(dir)
  try {
    const page=await browser.newPage({viewport:{width:1400,height:850}})
    await page.exposeFunction('factoryRequest',(method:string,owner:string,id?:string,value?:unknown)=>store.request(method,owner,id,value))
    const invocations: Array<{owner:string; projectId:string; releaseId?:string; prompt:string}> = []
    await page.exposeFunction('factoryAiRequest', (request: typeof invocations[number]) => {
      if (request.owner !== 'browser-fixture' || !store.hasProject(request.owner, request.projectId)) throw Error('The app does not own this project')
      invocations.push(request)
      return { text: '智能建议已生成', model: '验收模型', requestId: 'fixture-generated-app' }
    })
    page.setDefaultTimeout(4500)
    page.on('pageerror',(error:Error)=>console.error(error.message))
    const html='<body><aside data-dsh-sidebar-root><button data-sidebar-home>首页</button></aside><main class="pI_x6G_centerCol" style="position:absolute;left:80px;top:10px;width:950px;height:800px"><div class="wSkVaW_root" data-odyssey-page="home"><div class="wSkVaW_composerHero"><div class="uV2eYG_card"></div></div></div></main></body>'
    await page.route('http://localhost/**',(route:any)=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}))
    async function load() {
      await page.goto('http://localhost/')
      await page.addScriptTag({content:source.outputFiles[0]!.text})
    }
    await load()
    const plus=page.locator('[data-home-app="app-factory"]')
    const artifact=`<!doctype html><form id="timerForm"><label>备注<input></label><button id="timer" type="submit">开始</button></form><script>timer.textContent=localStorage.getItem('state') || '开始';timerForm.onsubmit=e=>{e.preventDefault();localStorage.setItem('state','运行中');timer.textContent='运行中'}<\/script><button type="button" id="advice">智能建议</button><output id="reply"></output><output id="background"></output><script>if(window.odysseyApp.ai)window.odysseyApp.ai.complete('页面自动调用').catch(()=>{background.textContent='等待手动操作'});advice.onclick=async()=>{reply.textContent=(await window.odysseyApp.ai.complete('如何安排下一次专注？')).text}<\/script>`
    await plus.click()
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
    await page.getByRole('heading',{name:'Create new app'}).waitFor()
    await page.getByRole('button',{name:'Get a random idea'}).waitFor()
    await page.getByRole('button',{name:'Sketch a prototype'}).waitFor()
    await page.getByRole('button',{name:'Recent projects'}).click()
    await page.getByRole('heading',{name:'Recent projects'}).waitFor()
    await page.getByText('No projects yet.',{exact:true}).waitFor()
    await page.getByRole('button',{name:'Back to Create new app'}).click()
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'zh' })
    await page.getByRole('button',{name:'绘制参考原型'}).waitFor()
    await page.waitForFunction(()=>!!document.body.dataset.appFactoryChatSession)
    const first=await page.evaluate(()=>(window as any).factoryNativeList())
    expect(first.ids).toEqual([first.current]);expect(first.byId[first.current].title).toBe('新应用')
    await page.evaluate(()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory',{detail:{create:true}})))
    expect(await page.evaluate(()=>(window as any).factoryNativeList().ids)).toEqual(first.ids)
    expect(await page.locator('.af-welcome').getByRole('button').allTextContents()).toEqual(['生成随机灵感','绘制参考原型','最近项目'])
    const primary=page.locator('.af-welcome-primary')
    expect(await primary.locator('svg[aria-hidden=true][fill=currentColor]').count()).toBe(2)
    const boxes=await page.locator('.af-welcome button').evaluateAll((buttons:Element[])=>buttons.map(button=>{
      const {top,width,height}=button.getBoundingClientRect()
      return {top,width,height}
    }))
    expect(boxes).toEqual(Array(3).fill({top:boxes[0].top,width:152,height:34}))
    for (const [theme,fill] of [['dark','rgb(255, 255, 255)'],['light','rgb(0, 0, 0)']]) {
      await page.evaluate((theme:string)=>{document.documentElement.dataset.odysseyTheme=theme},theme)
      await expect.poll(()=>primary.evaluateAll((buttons:Element[])=>buttons.map(b=>getComputedStyle(b).backgroundColor))).toEqual([fill,fill])
    }
    await page.evaluate(()=>{
      document.addEventListener('sherlock:app-factory-show-chat',()=>document.body.dataset.testChatOpened='true',{once:true})
      window.addEventListener('sherlock:mode-quick-prompt',event=>{(window as any).testCreatePrompt=(event as CustomEvent).detail},{once:true})
    })
    await primary.first().click()
    expect(await page.evaluate(()=>document.body.dataset.testChatOpened)).toBe('true')
    expect(await page.evaluate(()=>(window as any).testCreatePrompt)).toMatchObject({mode:'app-factory',action:'random-inspiration',prompt:expect.stringMatching(/^请在左侧应用工作区做一个.+。$/u),sessionId:first.current,pending:false})
    const draws=await primary.first().evaluate((button:HTMLButtonElement)=>{
      const draws:string[]=[(window as any).testCreatePrompt.prompt]
      const record=(event:Event)=>draws.push((event as CustomEvent).detail.prompt)
      window.addEventListener('sherlock:mode-quick-prompt',record)
      for(let i=1;i<100;i++)button.click()
      window.removeEventListener('sherlock:mode-quick-prompt',record)
      return draws
    })
    expect(new Set(draws.slice(0,50)).size).toBe(50)
    expect(new Set(draws.slice(50))).toEqual(new Set(draws.slice(0,50)))
    expect(draws[49]).not.toBe(draws[50])
    await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='en'})
    const english=page.getByRole('button',{name:'Get a random idea'})
    await english.waitFor()
    const idea=await english.evaluate((button:HTMLButtonElement)=>{
      let prompt=''
      window.addEventListener('sherlock:mode-quick-prompt',event=>{prompt=(event as CustomEvent).detail.prompt},{once:true})
      button.click()
      return prompt
    })
    expect(idea).toMatch(/^In the workspace on the left, build .+\.$/)
    await page.evaluate(()=>{document.documentElement.dataset.odysseyLocale='zh'})
    await page.getByRole('button',{name:'生成随机灵感'}).waitFor()
    // An open stream stands in for the model's save call. The real preload, draft
    // store, publication, app catalog, iframe and standard DOM controls run here.
    await page.evaluate(async (artifact:string)=>{
      window.fetch=async (_url,init)=>{
        const input=JSON.parse(String(init!.body))
        if(input.op==='ack'){
          if(input.requestId==='validation')(window as any).verifiedDraft=input
          return Response.json({ok:true})
        }
        if(input.op!=='open')throw Error('unexpected request')
        const messages=[{ready:true,key:'fixture'},{requestId:crypto.randomUUID(),args:{op:'save',html:artifact,title:'专注计时器'}},
          {requestId:'inspection',args:{op:'observe',surface:'test'}},{requestId:'validation',args:{op:'click',ref:'c2',surface:'test'}},{end:true}]
        return new Response(messages.map(o=>JSON.stringify(o)).join('\n')+'\n',{headers:{'x-app-turn':crypto.randomUUID()}})
      }
      await (window as any).factory.prepare(document.body.dataset.appFactoryChatSession,'生成一个计时器')
    },artifact)
    await page.waitForFunction(()=>!!(window as any).verifiedDraft)
    expect(await page.evaluate(()=>(window as any).verifiedDraft.result.text)).toContain('运行中')
    await expect.poll(()=>page.locator('iframe').count()).toBe(1)
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
    await page.getByRole('tab',{name:'App preview'}).waitFor()
    await page.locator('iframe[title="App preview"]').waitFor()
    await page.getByRole('button',{name:'Annotate app preview'}).click()
    const annotationToolbar=page.getByRole('toolbar',{name:'Annotation tools'})
    await annotationToolbar.getByRole('button',{name:'Area'}).waitFor()
    await page.getByRole('button',{name:'Annotate app preview'}).click()
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'zh' })
    const idBeforeTest=await page.locator('body').getAttribute('data-app-factory-project')
    // Troy and the digital office are built-ins with the same ID prefix.
    // Follow this project's ID across renames, unlisting and reload.
    const app=page.locator(`button[data-home-app="${idBeforeTest}"]`)
    const openPublished=async()=>{
      await app.waitFor({state:'attached'})
      if(await app.evaluate((el:HTMLElement)=>!!el.closest('[inert]')))
        await page.locator('[data-home-app-page=next]').click()
      await app.click()
    }
    expect(store.request('readData','browser-fixture',idBeforeTest!,{scope:'draft'})).toEqual({})
    await page.frameLocator('iframe').getByText('开始').click()
    await page.frameLocator('iframe').getByText('运行中').waitFor()
    await page.frameLocator('iframe').getByText('等待手动操作').waitFor()
    expect(invocations).toHaveLength(0)
    await page.frameLocator('iframe').getByRole('button',{name:'智能建议'}).click()
    await page.frameLocator('iframe').getByText('智能建议已生成').waitFor()
    expect(invocations.at(-1)).toMatchObject({owner:'browser-fixture',projectId:idBeforeTest,prompt:'如何安排下一次专注？'})
    expect(invocations.at(-1)?.releaseId).toBeUndefined()
    await page.getByRole('button',{name:'发布应用'}).click()
    await page.locator('input[name=name]').fill('测试专注钟')
    await page.locator('textarea[name=description]').fill('点击开始计时')
    await page.getByRole('button',{name:'发布',exact:true}).click()
    await page.getByRole('button',{name:'打开应用',exact:true}).click()
    await page.frameLocator('iframe').getByText('开始').waitFor()
    await page.frameLocator('iframe').getByRole('button',{name:'智能建议'}).click()
    await page.frameLocator('iframe').getByText('智能建议已生成').waitFor()
    expect(invocations.at(-1)).toMatchObject({owner:'browser-fixture',projectId:idBeforeTest,releaseId:expect.any(String)})
    await page.getByRole('button',{name:'首页',exact:true}).click()
    expect(await page.locator('button[data-home-app]').last().getAttribute('data-home-app')).toBe('app-factory')
    expect(await app.getAttribute('aria-label')).toBe('测试专注钟')
    store.close();store=new FactoryProjectStore(dir)
    await load()
    await openPublished()
    await expect.poll(()=>page.locator('body').getAttribute('data-app-factory-chat-session')).toBe(first.current)
    expect(await page.evaluate(()=>(window as any).factoryNativeList().ids)).toEqual(first.ids)
    await page.frameLocator('iframe').getByRole('button',{name:'开始'}).click()
    expect(await page.frameLocator('iframe').getByText('运行中').textContent()).toBe('运行中')
    expect(await page.locator('iframe').getAttribute('sandbox')).toBe('allow-scripts allow-forms')
    // JS can handle the local submit above, but unhandled requests still never navigate.
    const denied=await page.frameLocator('iframe').locator('body').evaluate((el:HTMLElement)=>new Promise<string>(resolve=>{
      el.ownerDocument.addEventListener('securitypolicyviolation',event=>resolve(event.effectiveDirective),{once:true})
      const form=el.ownerDocument.createElement('form')
      form.action='https://example.invalid/submit'
      el.append(form)
      form.requestSubmit()
    }))
    expect(denied).toBe('form-action')
    await page.getByRole('button',{name:'首页',exact:true}).click()
    await openPublished()
    await page.frameLocator('iframe').getByRole('button',{name:'运行中'}).waitFor()
    const linked=await page.evaluate(()=>(window as any).addExistingConversation('应用运行协作'))
    const currentConversation=()=>page.locator('body').getAttribute('data-app-factory-chat-session')
    await page.getByRole('button',{name:'项目对话，测试专注钟'}).click()
    const conversations=page.getByRole('menu',{name:'项目对话'})
    await conversations.getByRole('menuitem',{name:'关联已有对话'}).click()
    await conversations.getByRole('menuitemradio',{name:/应用运行协作/}).click()
    await expect.poll(currentConversation).toBe(linked)
    await page.getByRole('button',{name:'首页',exact:true}).click()
    expect(await page.evaluate(async ([id,projectId]: [string,string|null])=>{
      let openings=0
      const count=()=>{openings++}
      document.addEventListener('sherlock:app-factory-show-chat',count)
      try {
        const restored=await (window as any).selectFactoryHistory(id,{projectId,view:'run'})
        return {restored,openings}
      } finally {document.removeEventListener('sherlock:app-factory-show-chat',count)}
    },[linked,idBeforeTest])).toEqual({restored:true,openings:0})
    await expect.poll(currentConversation).toBe(linked)
    await page.getByRole('button',{name:'首页',exact:true}).click()
    await plus.click()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('button',{name:/测试专注钟/}).click()
    await expect.poll(currentConversation).toBe(first.current)
    await page.getByRole('button',{name:'版本管理'}).click()
    await page.getByRole('menuitem',{name:/发布 · 测试专注钟/}).waitFor()
    await page.getByRole('menuitem',{name:/对话修改 · 专注计时器/}).click()
    const contentTime = () => page.evaluate((id:string) => JSON.parse(localStorage.getItem('sherlock.sidebar.content-activity.v1') || '{}')[id] ?? 0, first.current)
    const beforeRestore = await contentTime()
    await page.getByRole('button',{name:'恢复此版本'}).click()
    await expect.poll(contentTime).toBeGreaterThan(beforeRestore)
    await page.frameLocator('iframe').getByRole('button',{name:'运行中'}).waitFor()
    expect(await page.locator('.af-project-name').textContent()).toBe('测试专注钟')
    const [restored] = store.request('list','browser-fixture') as {name:string}[]
    expect(restored!.name).toBe('专注计时器')
    await page.getByRole('button',{name:'首页',exact:true}).click()
    expect(await app.getAttribute('aria-label')).toBe('测试专注钟')
    await openPublished()
    await expect.poll(currentConversation).toBe(linked)
    const head=page.locator('.od-app-factory > header')
    const manage=head.getByRole('button',{name:'应用管理',exact:true})
    const details=page.getByRole('dialog',{name:'应用管理',exact:true})
    const listed=details.getByRole('switch',{name:'上架状态'})
    expect(await head.textContent()).toBe('测试专注钟')
    expect(await manage.textContent()).toBe('')
    const headerRect=await head.boundingBox(), controlRect=await manage.boundingBox()
    expect(headerRect.x+headerRect.width-controlRect.x-controlRect.width).toBeLessThan(18)
    const id=await page.locator('body').getAttribute('data-app-factory-app-id')
    const beforeIcon=await head.locator('.af-app-glyph').getAttribute('style')
    await page.frameLocator('iframe').getByLabel('备注').fill('尚未保存的输入')
    await manage.click()
    await details.getByText('v1',{exact:true}).waitFor()
    await details.getByLabel('应用名称').fill('编辑')
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'en' })
    const englishDetails=page.getByRole('dialog',{name:'Manage app',exact:true})
    await englishDetails.getByRole('heading',{name:'Manage app'}).waitFor()
    expect(await englishDetails.getByLabel('App name').inputValue()).toBe('编辑')
    await englishDetails.getByRole('switch',{name:'Listing status'}).waitFor()
    await englishDetails.getByRole('button',{name:'Briefcase',exact:true}).waitFor()
    await page.evaluate(() => { document.documentElement.dataset.odysseyLocale = 'zh' })
    await details.getByLabel('应用名称').waitFor()
    expect(await listed.getAttribute('aria-checked')).toBe('true')
    expect(await details.getByRole('button',{name:/删除/}).count()).toBe(0)
    await details.getByLabel('应用名称').fill('团队专注钟')
    await details.getByLabel('应用说明').fill('团队轮流专注和休息')
    await details.getByRole('group',{name:'图标库',exact:true}).getByRole('button',{pressed:false}).first().click()
    await details.getByRole('button',{name:'保存',exact:true}).click()
    expect(await head.locator('.af-project-name').textContent()).toBe('团队专注钟')
    expect(await head.locator('.af-app-glyph').getAttribute('style')).not.toBe(beforeIcon)
    expect(await page.frameLocator('iframe').getByLabel('备注').inputValue()).toBe('尚未保存的输入')
    await manage.click()
    await details.getByText('v1',{exact:true}).waitFor()
    expect(await details.getByLabel('应用说明').inputValue()).toBe('团队轮流专注和休息')
    await listed.click();await details.getByRole('button',{name:'取消'}).click()
    await manage.click()
    expect(await listed.getAttribute('aria-checked')).toBe('true')
    await listed.click();await details.getByRole('button',{name:'保存',exact:true}).click()
    await head.getByRole('button',{name:'版本管理'}).waitFor()
    expect(await app.count()).toBe(0)
    await manage.click()
    expect(await listed.getAttribute('aria-checked')).toBe('false')
    await listed.click();await details.getByRole('button',{name:'保存',exact:true}).click()
    await page.getByRole('button',{name:'首页',exact:true}).click()
    await load()
    expect(await app.getAttribute('aria-label')).toBe('团队专注钟')
    await openPublished()
    await page.frameLocator('iframe').getByRole('button',{name:'运行中'}).waitFor()
    await expect.poll(currentConversation).toBe(linked)
    await page.getByRole('button',{name:'首页',exact:true}).click()
    await plus.click()
    await page.getByRole('button',{name:'最近项目'}).click()
    await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:/团队专注钟/}).click()
    await expect.poll(currentConversation).toBe(first.current)
    const beforeBoard = await contentTime()
    await page.getByRole('tab',{name:'原型',exact:true}).click()
    const stage = page.getByRole('region',{name:'原型画板'})
    await stage.click({position:{x:150,y:120}})
    expect(await contentTime()).toBe(beforeBoard)
    await stage.press('r')
    await stage.click({position:{x:155,y:125}})
    await expect.poll(contentTime).toBeGreaterThan(beforeBoard)
    await head.getByRole('button',{name:'版本管理'}).click()
    await page.getByRole('menuitem',{name:'删除项目',exact:true}).click()
    await page.getByRole('button',{name:'取消',exact:true}).click()
    await page.getByRole('menuitem',{name:'删除项目',exact:true}).click()
    await page.getByRole('button',{name:'永久删除'}).click()
    await page.getByRole('button',{name:'绘制参考原型'}).waitFor()
    expect(store.request('versions','browser-fixture',id)).toEqual([])
    expect(store.request('load','browser-fixture',id)).toBeUndefined()
    expect(store.request('readData','browser-fixture',id,{scope:'published'})).toEqual({})
    await page.getByRole('button',{name:'首页',exact:true}).click()
    await expect.poll(()=>app.count()).toBe(0)
  } finally { await browser.close(); store.close(); await rm(dir,{recursive:true,force:true}) }
}, 30000)
