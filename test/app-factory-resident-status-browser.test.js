import {afterAll,beforeAll,expect,it} from 'vitest'
import {build} from 'esbuild'
import {readFileSync,writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {pathToFileURL} from 'node:url'
import {PNG} from 'pngjs'

const require=createRequire(import.meta.url)
const bundle=name=>readFileSync('node_modules/@deepseek-ai/'+name+'/lib/client.js','utf8')
let browser,scripts,styles
beforeAll(async()=>{
  let source=bundle('dsh-client-ui-conversation')
  const pendingBar=require('../scripts/lib/pending-conversation.mjs').EWorkPendingInputBar
  source=source.replace('exports.apply = apply;',`exports.statusFixture={HomeGuideNativeOriginalConversationRoot,ResearchSidebarConversationTab,
    ResidentConversation,ResidentMessages,ConversationSession,InputBar,EWorkPendingInputBar:(conversationController=>(${pendingBar}))({draftImages:()=>[]}),
    ChatView,UserMessageNodeView,AssistantNodeView,registerConversationNodes,installModeWelcomeShortcuts,zh,watchReceipt:deps=>NativeConversationSubmissions.watch(deps),setRoute:value=>eworkResidentChats=value};exports.apply = apply;`)
  const app=await build({entryPoints:['test/fixtures/app-factory-resident-status.jsx'],bundle:true,write:false,format:'iife',platform:'browser',
    outfile:'resident.js',define:{'process.env.NODE_ENV':'"production"'},loader:{'.woff2':'dataurl','.woff':'dataurl','.ttf':'dataurl','.svg':'dataurl'}})
  const trajectory=bundle('dsh-client-ui-trajectory').replace('exports.apply = apply;', 'exports.Boundary = EarlierHistoryBoundary; exports.apply = apply;')
  scripts=[bundle('dsh-client-runtime'),source,trajectory].map(code=>code.split('\n//# sourceMappingURL=')[0]).concat(app.outputFiles.find(file=>file.path.endsWith('.js')).text)
  styles=[require.resolve('@deepseek-ai/dsh-client-ui-theme/styles/design-platform.css'),
    ...['figma-final-shell','figma-home','figma-panels','figma-motion','figma-refinements','figma-reading','spreadsheet/view'].map(file=>'src/preload/'+file+'.css')].map(file=>readFileSync(file,'utf8')).join('\n')
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
},30000)
afterAll(()=>browser?.close())

async function centered(hint){
  await hint.waitFor()
  const layout=await hint.evaluate(el=>{
    const range=document.createRange();range.selectNodeContents(el)
    const label=el.querySelector('.ew-sheet-welcome-content')?.getBoundingClientRect()??range.getBoundingClientRect()
    const host=el.closest('[data-research-conversation-host]'), area=host.getBoundingClientRect()
    const panel=host.closest('aside'),composer=panel.querySelector('[data-research-composer-host]').getBoundingClientRect()
    return {x:Math.abs(label.left+label.width/2-area.left-area.width/2),y:Math.abs(label.top+label.height/2-area.top-area.height/2),
      inside:label.left>=area.left&&label.right<=area.right&&label.top>=panel.querySelector('header').getBoundingClientRect().bottom&&label.bottom<=composer.top,
      overflow:host.scrollHeight-host.clientHeight}
  })
  expect(layout.inside).toBe(true)
  expect(layout.x).toBeLessThanOrEqual(2)
  expect(layout.y).toBeLessThanOrEqual(2)
  expect(layout.overflow).toBeLessThanOrEqual(1)
}
async function withFactoryPane(run){
  const page=await browser.newPage({viewport:{width:1140,height:760},reducedMotion:'reduce'})
  page.setDefaultTimeout(4000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.stack??e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  try{
    await page.route('https://factory-status.test/**',route=>{
      if(new URL(route.request().url()).pathname!=='/')return route.fulfill({json:{ok:true,tasks:[],plans:[]}})
      return route.fulfill({contentType:'text/html;charset=utf-8',body:'<!doctype html><html lang="zh" data-odyssey-locale="zh"><title>创建新应用对话</title><body><nav><button id="create">创建新应用</button><button id="switch">切换项目对话</button></nav><div id="fixture"></div></body></html>'})
    })
    await page.goto('https://factory-status.test/')
    await page.evaluate(()=>{window.descriptors=[];window.__ModuleLoader__={load:descriptor=>window.descriptors.push(descriptor)}})
    for(const script of scripts)await page.addScriptTag({content:script})
    await page.addStyleTag({content:styles+`
      body{margin:0;font-family:system-ui,sans-serif} nav{position:relative;z-index:8;display:grid;justify-items:start;width:max-content}
      #fixture main{width:50vw;height:70vh}
      #odyssey-right-workspace-panel{position:fixed;inset:10px 10px 10px auto;width:min(420px,56vw);display:flex;flex-direction:column;background:#eee;border-radius:16px;overflow:hidden}
      #odyssey-right-workspace-panel>header{box-sizing:border-box;flex:0 0 44px;padding:12px 18px;border-bottom:1px solid #ddd;font-size:13px}
      .panel-body{flex:1;min-height:0}`})
    const pane=page.locator('#odyssey-right-workspace-panel'),status=pane.locator('[data-resident-conversation-status]'),input=pane.locator('textarea')
    const finish=(name,failure)=>page.evaluate(([name,failure])=>window.statusProbe.finish(name,failure),[name,failure])
    const evidence=async name=>{if(process.env.SHERLOCK_TEST_EVIDENCE_DIR)await pane.screenshot({path:process.env.SHERLOCK_TEST_EVIDENCE_DIR+'/'+name+'.png'})}
    await run({page,pane,status,input,finish,evidence})
    expect(errors).toEqual([])
  }catch(error){throw Error([error.message,...errors,await page.locator('body').innerText()].join('\n'),{cause:error})}
  finally{await page.close()}
}

it('centers new app, session switch and native history statuses in the available right pane, then restores the composer and messages',async()=>{
  await withFactoryPane(async({page,pane,status,input,finish,evidence})=>{
    await page.getByRole('button',{name:'创建新应用'}).click()
    await centered(pane.getByRole('status',{name:'正在创建新应用会话…',exact:true}))
    expect(await status.innerText()).toBe('')
    const composerSkeleton=pane.locator('[data-mode-loading-composer]')
    await composerSkeleton.waitFor()
    expect(await composerSkeleton.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)')
    expect(await composerSkeleton.evaluate(el=>el.querySelector('i').getBoundingClientRect().bottom<=el.querySelector('span').getBoundingClientRect().top)).toBe(true)
    await page.emulateMedia({reducedMotion:'no-preference'})
    const shapes=await status.locator('.ew-welcome-placeholder-action > i').evaluateAll(items=>items.map(item=>{
      const style=getComputedStyle(item)
      return [style.maskImage,style.clipPath,style.borderTopLeftRadius,style.animationName,style.backgroundAttachment]
    }))
    expect(shapes).toEqual(Array.from({length:3},()=>['none','none','4px','none','fixed']))
    await page.emulateMedia({reducedMotion:'reduce'})
    await evidence('factory-session-creating')
    await page.setViewportSize({width:480,height:520})
    await centered(status)
    await finish('create','创建服务暂时不可用')
    await centered(pane.getByText('新应用会话创建失败，请在加号菜单重试。'))
    await page.evaluate(()=>window.statusProbe.retry())
    await input.waitFor()
    expect(await status.count()).toBe(0)
    await input.fill('当前会话的草稿')

    // Exercise the native session renderer while its separate composer is visible.
    await page.evaluate(()=>window.statusProbe.reload())
    const loadingHistory = pane.getByRole('status',{name:'载入历史…'})
    await centered(loadingHistory)
    expect(await loadingHistory.innerText()).toBe('')
    for (const width of [250, 336, 480]) {
      await pane.evaluate((el, w) => { el.style.width = w + 'px' }, width)
      const layout = await loadingHistory.evaluate(el => {
        const content=el.querySelector('.ew-sheet-welcome-content').getBoundingClientRect()
        const host=el.closest('[data-research-conversation-host]').getBoundingClientRect()
        return {inset:content.left-host.left,right:host.right-content.right,actions:el.querySelectorAll('.ew-welcome-placeholder-action').length}
      })
      expect(Math.abs(layout.inset-layout.right)).toBeLessThan(2)
      expect(layout.actions).toBe(3)
      await centered(loadingHistory)
      await evidence('history-width-' + width)
    }
    await pane.evaluate(el => el.style.removeProperty('width'))
    expect(await input.inputValue()).toBe('当前会话的草稿')
    await evidence('factory-native-history-narrow')
    await finish('history','暂时无法连接')
    const failedHistory = pane.getByText(/历史加载失败/)
    await failedHistory.waitFor()
    const recovery = pane.getByRole('alert').filter({hasText:'历史加载失败'})
    await centered(recovery)
    expect(await recovery.evaluate(el => getComputedStyle(el, '::before').content)).toBe('none')
    await pane.getByRole('button',{name:'重新加载'}).click()
    expect(await input.inputValue()).toBe('当前会话的草稿')
    const geometry = locator => locator.locator('.ew-sheet-welcome-content').boundingBox()
    await loadingHistory.waitFor()
    const before=await geometry(loadingHistory)
    await finish('history')
    const welcome=pane.locator('[data-mode-welcome="app-factory"]')
    await welcome.waitFor()
    const after=await geometry(welcome)
    for (const key of ['x','y','width','height']) expect(Math.abs(after[key]-before[key]),JSON.stringify({key,before,after})).toBeLessThanOrEqual(2)
    await page.setViewportSize({width:1140,height:760})

    await page.getByRole('button',{name:'切换项目对话'}).click()
    await centered(pane.getByRole('status',{name:'载入历史…'}))
    expect(await status.innerText()).toBe('')
    await evidence('factory-session-switching')
    await finish('switch','连接中断')
    await input.waitFor()
    expect(await input.inputValue()).toBe('当前会话的草稿')
    await page.getByRole('button',{name:'切换项目对话'}).click()
    await centered(status)
    await finish('switch')
    await pane.getByText('原有项目对话',{exact:true}).waitFor()
    expect(await status.count()).toBe(0)
    expect(await input.inputValue()).toBe('')
    await input.fill('在选中的会话继续')
    expect(await input.inputValue()).toBe('在选中的会话继续')
    expect(await page.title()).toBe('创建新应用对话')
    expect(await page.evaluate(()=>document.body.dataset.appFactoryChatSession)).toBe('history')
  })
},25000)

it('uses the native reading column for loading and loaded ordinary conversations', () => withFactoryPane(async ({page, finish}) => {
  await page.evaluate(() => window.statusProbe.readHistory())
  const home = page.locator('main'), loading = home.getByRole('status', {name:'载入历史…'})
  await loading.waitFor()
  for (const width of [380, 640, 900]) {
    await home.evaluate((el, w) => { el.style.width = w + 'px' }, width)
    const layout = await loading.evaluate(el => {
      const status = el.getBoundingClientRect(), column = el.parentElement.getBoundingClientRect()
      return {inset: status.x - column.x, width: status.width, column: column.width,
        bubble:el.querySelector('.ew-history-placeholder-user').getBoundingClientRect().width,
        answer:el.querySelector('.ew-history-placeholder-reply').getBoundingClientRect().width,
        turns:el.querySelectorAll('.ew-history-placeholder-turn').length,
        lines:el.querySelectorAll('.ew-history-placeholder-reply > i').length}
    })
    expect(Math.abs(layout.inset) + Math.abs(layout.width - layout.column)).toBeLessThan(2)
    expect(layout.bubble).toBeCloseTo(Math.min(layout.column * 0.68, 352), 0)
    expect(layout.answer).toBeCloseTo(Math.min(layout.column * 0.88, 608), 0)
    expect(layout).toMatchObject({turns:2,lines:10})
    expect(await loading.innerText()).toBe('')
  }
  await finish('history')
  const bubble = home.locator('.gdEzaW_bubble')
  await bubble.waitFor()
  expect(await bubble.textContent()).toContain('原有项目对话')
  expect(await loading.count()).toBe(0)
  expect(await bubble.evaluate(el => Math.abs(el.getBoundingClientRect().right -
    el.closest('[data-chat-flow]').getBoundingClientRect().right))).toBeLessThan(2)
}), 15000)

it('paints one moving light through the native right panel, including its input placeholder', () =>
  withFactoryPane(async ({page,pane}) => {
    await page.getByRole('button',{name:'创建新应用'}).click()
    const welcome=pane.locator('.ew-welcome-placeholder-action > i').first()
    const input=pane.locator('[data-mode-loading-composer] > i')
    await input.waitFor()
    await pane.evaluate(el=>{
      el.classList.add('t8lSSG_panel')
      el.querySelector('.panel-body').classList.add('t8lSSG_panelBody')
      el.style.background='#242424'
      document.documentElement.dataset.odysseyMotionReady='true'
      document.body.toggleAttribute('data-ds-dark-theme',true)
    })
    const [action,card]=await Promise.all([welcome.boundingBox(),input.boundingBox()])
    const locations=[
      [action.x+action.width/2,action.y+action.height/2],
      [card.x+24,card.y+card.height/2],
      [card.x+card.width-24,card.y+card.height/2]
    ]
    async function pixels() {
      const image=PNG.sync.read(await page.screenshot())
      return locations.map(([x,y])=>image.data[(Math.round(y)*image.width+Math.round(x))*4])
    }
    const base=await pixels()
    async function sample(phase) {
      await page.evaluate(position=>{
        const motions=document.documentElement.getAnimations()
        if(motions.length!==1)throw Error('Expected one shared skeleton animation')
        const [motion]=motions
        motion.pause()
        motion.currentTime=motion.effect.getTiming().duration*position
      },phase)
      return (await pixels()).map((value,index)=>value-base[index])
    }

    await page.emulateMedia({reducedMotion:'no-preference'})
    const first=await sample(0)
    const early=await sample(.15)
    expect(Math.max(first[0], early[0])).toBeGreaterThan(8)
    expect(Math.max(first[1], early[1], first[2], early[2])).toBeGreaterThan(5)
    expect(early[2]).toBeGreaterThan(first[2]+3)

    // When the center is loading too, the same viewport light crosses both panes.
    await page.locator('main').evaluate(el=>{
      const shape=document.createElement('i')
      shape.className='ew-skeleton-block'
      el.append(shape)
    })
    const atCenter=await sample(.61)
    const atRight=await sample(.8)
    expect(atCenter[0]).toBeGreaterThan(atRight[0]+4)
    expect(atRight[2]).toBeGreaterThan(atCenter[2]+4)
    await page.emulateMedia({reducedMotion:'reduce'})
    expect(await pixels()).toEqual(base)
  }))

it('keeps the timeline load action focusable and suppresses its visible tooltip while history is pending', () =>
  withFactoryPane(async ({page}) => {
    await page.evaluate(() => window.statusProbe.trajectoryBoundary(false))
    const action=page.getByRole('button',{name:'Load earlier history',exact:true})
    await action.focus()
    await page.getByText('Click to load earlier history',{exact:true}).waitFor()
    await action.press('Enter')
    const busy=page.getByRole('button',{name:'Loading earlier history',exact:true})
    await busy.waitFor()
    expect(await busy.innerText()).toBe('')
    expect(await busy.evaluate(el => document.activeElement===el)).toBe(true)
    await busy.hover()
    await page.getByText('Click to load earlier history',{exact:true}).waitFor({state:'hidden'})
    expect(await page.getByText('Loading earlier history…',{exact:true}).count()).toBe(0)
    const shape=await busy.locator('[data-history-loading="earlier"]').boundingBox()
    expect(shape.width).toBe(10)
    expect(shape.height).toBe(4)
    await page.evaluate(() => window.statusProbe.trajectoryBoundary(false))
    await action.waitFor()
  }))

it('confines the history glint to the bubbles and reply lines and honors reduced motion in both themes', () =>
  withFactoryPane(async ({page}) => {
    await page.evaluate(() => window.statusProbe.readHistory())
    const status=page.locator('main').getByRole('status',{name:'载入历史…'})
    await status.waitFor()
    expect((await status.boundingBox()).height).toBeGreaterThan(300)
    const bubble=status.locator('.ew-history-placeholder-user').first()
    const reply=status.locator('.ew-history-placeholder-reply > i').first()
    for (const theme of ['light','dark']) {
      await page.evaluate(dark => document.body.toggleAttribute('data-ds-dark-theme',dark),theme==='dark')
      await page.emulateMedia({reducedMotion:'no-preference'})
      const styles=await Promise.all([bubble,reply].map(shape=>shape.evaluate(el=>{
        const s=getComputedStyle(el)
        return {motion:s.animationName,sheen:s.backgroundImage,radius:s.borderTopLeftRadius}
      })))
      expect(styles.map(s=>s.motion)).toEqual(['none','none'])
      expect(styles.map(s=>s.radius)).toEqual(['18px','4px'])
      expect(styles[0].sheen).toContain('radial-gradient')
      for (const time of [0,1200]) {
        await page.evaluate(ms=>{
          const motion=document.documentElement.getAnimations().find(a=>a.animationName==='ework-history-sheen')
          if(!motion)throw Error('Expected the shared skeleton sweep')
          motion.pause();motion.currentTime=ms
        },time)
        if (process.env.SHERLOCK_TEST_EVIDENCE_DIR) await status.screenshot({path:process.env.SHERLOCK_TEST_EVIDENCE_DIR+'/history-'+theme+'-'+time+'.png'})
      }
      await page.emulateMedia({reducedMotion:'reduce'})
      const staticStyles=await Promise.all([bubble,reply].map(shape=>shape.evaluate(el=>{
        const s=getComputedStyle(el)
        return [s.animationName,s.backgroundImage]
      })))
      expect(staticStyles).toEqual([['none','none'],['none','none']])
    }
  }))

it.each([
  { mode:'app-factory', en:'Deploy a GitHub project', zh:'部署 GitHub 项目' },
  { mode:'app-factory-run', en:'Introduce this app', zh:'介绍这个应用' },
])('fits the $mode welcome without scrolling, then scrolls the first real conversation',({mode,en,zh})=>withFactoryPane(async({page,pane,input,finish,evidence})=>{
  await page.getByRole('button',{name:'创建新应用'}).click()
  await pane.getByRole('status',{name:'正在创建新应用会话…'}).waitFor()
  await finish('create')
  if(mode==='app-factory-run')await page.evaluate(()=>{document.body.dataset.appFactoryAppId='factory-app-document-compare'})
  const host=pane.locator('[data-research-conversation-host]'),welcome=host.locator(`[data-mode-welcome="${mode}"]`)
  for(const [width,height,locale] of [[1140,760,'zh'],[800,640,'en'],[480,520,'zh'],[390,460,'en']]){
    await page.setViewportSize({width,height})
    await page.evaluate(lang=>{document.documentElement.dataset.odysseyLocale=lang},locale)
    await welcome.getByRole('button',{name:locale==='en'?en:zh}).waitFor()
    const layout=await host.evaluate(node=>{
      const port=node.getBoundingClientRect(),items=[...node.querySelectorAll('.ew-sheet-welcome :is(h2,p,button)')]
      return {extra:node.scrollHeight-node.clientHeight,extraWidth:node.scrollWidth-node.clientWidth,
        allVisible:items.length===5&&items.every(el=>{
          const r=el.getBoundingClientRect()
          return r.height>0&&r.top>=port.top&&r.bottom<=port.bottom+1&&r.left>=port.left&&r.right<=port.right+1
        }),hits:items.filter(el=>el.tagName==='BUTTON').every(button=>{
          const r=button.getBoundingClientRect()
          return button.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
        })}
    })
    expect(layout, `${locale} ${width}×${height}`).toEqual({extra:0,extraWidth:0,allVisible:true,hits:true})
    await host.hover({position:{x:8,y:8}})
    const before=await host.screenshot()
    await page.mouse.wheel(0,360)
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))))
    expect(await host.evaluate(el=>el.scrollTop)).toBe(0)
    expect((await host.screenshot()).equals(before)).toBe(true)
    if(width===1140||width===390)await evidence(mode+'-welcome-'+locale+'-'+width)
  }
  await page.evaluate(()=>{
    window.clickedPrompts=[]
    window.addEventListener('sherlock:mode-quick-prompt',event=>window.clickedPrompts.push(event.detail.index))
  })
  for(const action of await welcome.getByRole('button').all())await action.click()
  expect(await page.evaluate(()=>window.clickedPrompts)).toEqual([0,1,2])

  const text='请按这些要求创建应用。'.repeat(130)
  await input.fill(text)
  await input.press('Enter')
  await host.getByText(text,{exact:true}).waitFor()
  expect(await welcome.count()).toBe(0)
  expect(await host.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(200)
  await host.hover({position:{x:8,y:8}})
  await page.mouse.wheel(0,-10000)
  await expect.poll(()=>host.evaluate(el=>el.scrollTop)).toBe(0)
  const progress='我已核对输入字段，接下来检查导出按钮。'
  await page.evaluate(text=>window.statusProbe.modelReport(text),progress)
  await host.getByText(progress,{exact:true}).waitFor()
  // Cover the last deferred composer settle and a content resize with the
  // native assistant still streaming; even a one-frame jump interrupts reading.
  const maxScrollWhileReading=await host.evaluate(async node=>{
    let top=node.scrollTop
    const deadline=performance.now()+1250
    while(performance.now()<deadline){
      await new Promise(requestAnimationFrame)
      top=Math.max(top,node.scrollTop)
    }
    return top
  })
  expect(maxScrollWhileReading).toBe(0)
  await page.mouse.wheel(0,180)
  await expect.poll(()=>host.evaluate(el=>el.scrollTop)).toBeGreaterThan(0)
  await input.fill('接着修改')
  expect(await input.inputValue()).toBe('接着修改')
}),25000)

it.each([
  ['browser','提取页面表格','保留表头、单位和行列顺序'],
  ['knowledge','汇总要点与来源','注明对应的文件和出处']
])('fits the %s welcome in a new resident chat and restores the timeline after sending',async(mode,label,fragment)=>{
  await withFactoryPane(async({page,pane,input,evidence})=>{
    await page.evaluate(mode=>window.statusProbe.openFromHistory(mode),mode)
    await expect.poll(()=>page.evaluate(()=>document.body.dataset.eworkResidentChatMode)).toBe(mode)
    expect(await pane.locator('[data-mode-welcome]').count()).toBe(0)
    await page.evaluate(()=>window.statusProbe.retry())
    const host=pane.locator('[data-research-conversation-host]'),welcome=host.locator('[data-mode-welcome="'+mode+'"]')
    await welcome.waitFor()
    expect(await pane.locator('[data-mode-welcome]').count()).toBe(1)
    const residentId=await page.evaluate(()=>document.body.dataset.eworkResidentChatSession)
    expect(residentId).toMatch(/^session-/)
    expect(await input.getAttribute('data-odyssey-file-reference-session')).toBe(residentId)
    expect(await welcome.getByRole('button').count()).toBe(3)
    await evidence(mode+'-conversation-welcome')
    await page.setViewportSize({width:480,height:520})
    const layout=await welcome.evaluate(node=>{
      const port=node.closest('[data-research-conversation-host]'),r=port.getBoundingClientRect()
      return {overflow:port.scrollHeight-port.clientHeight,visible:[...node.querySelectorAll('button')].every(button=>{
        const b=button.getBoundingClientRect()
        return b.top>=r.top&&b.bottom<=r.bottom+1&&button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))
      })}
    })
    expect(layout).toEqual({overflow:0,visible:true})
    await welcome.getByRole('button',{name:label}).click()
    await expect.poll(()=>input.inputValue()).toContain(fragment)
    await expect.poll(()=>input.evaluate(node=>node===document.activeElement)).toBe(true)
    await input.fill('补充了细节的指令')
    await input.press('Enter')
    await host.getByText('补充了细节的指令',{exact:true}).waitFor()
    expect(await welcome.count()).toBe(0)
  })
},18000)

it('fits an unbound factory draft at the desktop minimum and keeps every prompt reachable in a smaller split',()=>withFactoryPane(async({page,pane,input,evidence})=>{
  await page.setViewportSize({width:800,height:640})
  await page.evaluate(()=>window.statusProbe.openPending())
  await pane.evaluate(el=>el.style.width='280px')
  const host=pane.locator('[data-research-conversation-host]'),welcome=host.locator('[data-mode-welcome="app-factory"]')
  await welcome.waitFor()
  expect(await page.evaluate(()=>document.body.dataset.appFactoryChatSession)).toBeUndefined()
  expect(await host.locator('.Md3f7G_root').count()).toBe(0)
  expect(await host.evaluate(el=>el.scrollHeight-el.clientHeight)).toBe(0)
  await evidence('factory-welcome-pending-min')
  await pane.evaluate(el=>el.style.height='310px')
  expect(await host.evaluate(el=>el.scrollHeight)).toBeGreaterThan(await host.evaluate(el=>el.clientHeight))
  for(const button of await welcome.getByRole('button').all()){
    await button.focus()
    expect(await button.evaluate(el=>{
      const r=el.getBoundingClientRect(),port=el.closest('[data-research-conversation-host]').getBoundingClientRect()
      return r.top>=port.top-1&&r.bottom<=port.bottom+1&&el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
    })).toBe(true)
  }
  // At the native split divider's 8% minimum, the composer and prompts share one scrollport.
  await pane.evaluate(el=>el.style.height='50px')
  const split=pane.locator('.sRp_conversation')
  expect(await split.evaluate(el=>el.clientHeight)).toBeLessThan(20)
  expect(await split.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeGreaterThan(200)
  expect(await host.evaluate(el=>el.scrollHeight-el.clientHeight)).toBe(0)
  await split.hover({position:{x:20,y:2}})
  await page.mouse.wheel(0,-1000)
  await expect.poll(()=>split.evaluate(el=>el.scrollTop)).toBe(0)
  for(const control of [...await welcome.getByRole('button').all(),input]){
    await control.focus()
    await expect.poll(()=>control.evaluate(el=>{
      const r=el.getBoundingClientRect(),port=el.closest('.sRp_conversation').getBoundingClientRect()
      return document.activeElement===el&&r.bottom>port.top&&r.top<port.bottom
    })).toBe(true)
  }
  await pane.evaluate(el=>el.style.removeProperty('height'))
  await input.fill('从未绑定的草稿创建应用')
  await input.press('Enter')
  await host.getByText('从未绑定的草稿创建应用',{exact:true}).waitFor()
  expect(await welcome.count()).toBe(0)
  expect(await page.evaluate(()=>document.body.dataset.appFactoryChatSession)).toBeTruthy()
  expect(await input.isVisible()).toBe(true)
}),20000)

it('acknowledges a real app-panel input before its wire response and never covers it with the welcome page',()=>withFactoryPane(async({page,pane,input,finish,evidence})=>{
 await page.getByRole('button',{name:'创建新应用'}).click()
 await pane.getByRole('status',{name:'正在创建新应用会话…'}).waitFor()
 await finish('create')
 await pane.locator('[data-mode-welcome="app-factory"]').waitFor()
 await page.evaluate(()=>window.statusProbe.holdSend())
 await input.fill('创建一份可编辑的行程表')
 const start=Date.now()
 await input.press('Enter')
 await pane.locator('[data-chat-preparing-send]').waitFor({timeout:1000})
 const preparation=Date.now()-start
 expect(await pane.locator('[data-mode-welcome]').count()).toBe(0)
 await finish('prepare')
 await pane.locator('[data-conversation-live-activity=sending]').waitFor({timeout:1000})
 await evidence('app-panel-sending')
 await finish('ack')
 await pane.locator('[data-conversation-live-activity=pending]').waitFor({timeout:1000})
 expect(await pane.locator('[data-native-submitted-user]').count()).toBe(1)
 expect(await pane.locator('[data-chat-preparing-send]').count()).toBe(0)
 await finish('settled')
 await expect.poll(()=>pane.locator('[data-conversation-live-activity]').count()).toBe(0)
 expect(await pane.getByText('创建一份可编辑的行程表',{exact:true}).count()).toBe(1)
 if(process.env.SHERLOCK_TEST_EVIDENCE_DIR)writeFileSync(process.env.SHERLOCK_TEST_EVIDENCE_DIR+'/app-panel-receipt.json',JSON.stringify({elapsedMs:preparation,origin:'Enter to native composer preparation'}))
}),25000)

it('switches the actual empty homepage from its hero to the submitted message before any host response',()=>withFactoryPane(async({page,finish})=>{
 await page.evaluate(()=>window.statusProbe.home())
 const home=page.locator('main'),input=home.locator('textarea:visible')
 await input.waitFor()
 await page.evaluate(()=>window.statusProbe.holdSend())
 await input.fill('主页第一条独立请求')
 await input.press('Enter')
 await home.locator('[data-chat-preparing-send]').waitFor({state:'attached',timeout:1000})
 expect(await home.locator('[data-chat-preparing-send]').isVisible()).toBe(false)
 await finish('prepare')
 await home.locator('[data-conversation-live-activity=sending]').waitFor({state:'attached',timeout:1000})
 expect(await home.locator('[data-conversation-live-activity=sending]').isVisible()).toBe(false)
 expect(await home.locator('[data-native-submitted-user]').count()).toBe(1)
 await finish('ack')
 await home.locator('[data-conversation-live-activity=pending]').waitFor({timeout:1000})
 await finish('settled')
 await expect.poll(()=>home.locator('[data-conversation-live-activity]').count()).toBe(0)
 expect(await home.getByText('主页第一条独立请求',{exact:true}).count()).toBe(1)
}),25000)
