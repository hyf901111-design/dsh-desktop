import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {afterAll,beforeAll,expect,it} from 'vitest'

let browser,bundle
beforeAll(async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const result=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    import {createWorkspaceConversationExit} from './scripts/lib/workspace-conversation-exit.mjs'
    const host=new WorkspaceSurfaceHost(document),app=document.createElement('section')
    app.innerHTML='<textarea>未保存的合成草稿</textarea>'
    host.register('image-factory',app)
    host.open('image-factory')
    let current='image-session',project=null,revision=0
    const logs=[],frames=[],gates={},chatIntents=[]
    window.addEventListener('sherlock:conversation-initial-chat',e=>chatIntents.push(e.detail))
    const gate=name=>new Promise((resolve,reject)=>{gates[name]={resolve,reject}})
    const list={getSnapshot:()=>({current})}
    const sessions={list,create:()=>gate('create'),open:id=>{if(window.failOpen)throw Error('选择失败');current=id;logs.push(['open',id])},clear:()=>{current=undefined;logs.push(['clear'])}}
    const workspaces={list:{getSnapshot:()=>({items:[{workspaceId:'project',sessionIds:['image-session']}]})},connectWorkspace:(id,canReuse,allows)=>{logs.push(['connect',id,canReuse('new'),allows]);return gate('connect')},refresh:async()=>logs.push(['refresh'])}
    window.dshDesktop={standaloneConversationDirectory:async()=>'/synthetic'}
    window[Symbol.for('sherlock:conversation-permission-default')]={prepareReuse:()=>gate('permission')}
    window[Symbol.for('sherlock:initial-chat-reuse')]={canReuse:id=>id==='new'}
    const exit=createWorkspaceConversationExit({sessions,workspaces},()=>project)
    const begin=create=>{const id=++revision;exit(create,project,()=>id===revision)}
    document.querySelector('[data-sidebar-chat-entry]').onclick=()=>begin(true)
    document.querySelector('[data-sidebar-home]').onclick=()=>begin(false)
    document.querySelector('[data-dsh-sidebar-root]').addEventListener('sherlock:sidebar-show-home',e=>{e.preventDefault();begin(false)})
    document.addEventListener('sherlock:conversation-exit-save',e=>{
      e.preventDefault()
      gate('save').then(()=>({ok:true}),err=>({ok:false,error:String(err)})).then(result=>document.dispatchEvent(new CustomEvent('sherlock:conversation-exit-saved',{detail:{requestId:e.detail.requestId,...result}})))
    })
    const root=document.querySelector('article'),old=document.querySelector('#old')
    function paint(id,mode='home'){
      root.dataset.odysseyPage=mode
      if(id)root.dataset.eworkTurnSession=id;else delete root.dataset.eworkTurnSession
      root.textContent=mode==='home'?'对话首页':'目标会话'
    }
    function sample(){
      const hit=document.elementFromPoint(250,180)
      frames.push({old:old.isConnected&&hit===old,app:app.contains(hit),covered:document.querySelector('main').hasAttribute('data-workspace-conversation-covered')})
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
    window.stage={host,logs,frames,gates,chatIntents,paint,project:value=>project=value,home:()=>document.querySelector('aside').dispatchEvent(new CustomEvent('sherlock:sidebar-show-home',{cancelable:true})),existing:()=>{document.dispatchEvent(new CustomEvent('sherlock:history-session-selected'));sessions.open('existing');paint('existing','conversation')},waitFrames:(n=3)=>new Promise(resolve=>{let i=0;const frame=()=>++i===n?resolve():requestAnimationFrame(frame);requestAnimationFrame(frame)})}
  `},bundle:true,write:false,format:'iife'})
  bundle=result.outputFiles[0].text
})
afterAll(async()=>{await browser?.close()})
async function fixture(){
  const page=await browser.newPage()
  await page.route('https://app.test/',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<style>aside{position:absolute;top:0;left:0;z-index:2} main{position:fixed;inset:40px 0 0} article,#old{display:block;height:100%} section{position:fixed;background:white}</style><aside data-dsh-sidebar-root><button class="hHd-Xa_newSession" data-sidebar-chat-entry>新建对话</button><button data-sidebar-home>主页</button><button role="row">历史</button></aside><p data-navigation-status></p><main class="pI_x6G_centerCol"><article class="wSkVaW_root" data-odyssey-page="conversation" data-ework-turn-session="image-session"><div id="old">旧消息</div></article></main>`}))
  await page.goto('https://app.test/')
  await page.addScriptTag({content:bundle})
  return page
}
async function gate(page,name,value,fail=false){
  await page.waitForFunction(key=>!!window.stage.gates[key],name)
  await page.evaluate(([key,value,fail])=>window.stage.gates[key][fail?'reject':'resolve'](value),[name,value,fail])
}
it.each(['standalone','project','compact','global'])('keeps old messages out of every painted frame when returning from the image workspace via %s',async route=>{
  const page=await fixture()
  try{
    if(route==='project')await page.evaluate(()=>window.stage.project('project'))
    if(route==='global')await page.evaluate(()=>window.stage.home())
    else await page.locator(route==='compact'?'[data-sidebar-home]':'[data-sidebar-chat-entry]').click()
    await page.evaluate(()=>window.stage.waitFrames())
    expect(await page.locator('section textarea').inputValue()).toBe('未保存的合成草稿')
    await gate(page,'save')
    if(route==='standalone')await gate(page,'create','new')
    if(route==='project'){await gate(page,'permission',false);await gate(page,'connect','new')}
    await page.waitForFunction(()=>!window.stage.host.current())
    await page.evaluate(()=>window.stage.waitFrames(4))
    expect(await page.locator('main').getAttribute('data-workspace-conversation-covered')).toBe('')
    expect(await page.evaluate(()=>window.stage.frames.filter(frame=>frame.covered).length)).toBeGreaterThanOrEqual(3)
    await page.evaluate(()=>window.stage.paint('wrong'))
    await page.evaluate(()=>window.stage.waitFrames())
    expect(await page.locator('main').getAttribute('data-workspace-conversation-covered')).toBe('')
    const target=['compact','global'].includes(route)?undefined:'new'
    await page.evaluate(target=>window.stage.paint(target),target)
    await page.waitForFunction(()=>!document.querySelector('[data-workspace-conversation-covered]'))
    expect(await page.getByText('对话首页').isVisible()).toBe(true)
    expect(await page.evaluate(()=>window.stage.chatIntents)).toEqual(target ? [{sessionId:target,newChat:true}] : [])
    expect(await page.evaluate(()=>window.stage.frames.some(frame=>frame.old))).toBe(false)
    if(route==='project')expect(await page.evaluate(()=>window.stage.logs)).toEqual([['connect','project',true,false],['open','new'],['refresh']])
  }finally{await page.close()}
})
it.each(['save','create','open','history','edit'])('retains the draft or newer explicit navigation after %s interrupts Home',async mode=>{
  const page=await fixture()
  try{
    await page.locator('[data-sidebar-chat-entry]').click()
    if(mode==='save')await gate(page,'save','草稿保存失败',true)
    else{
      await gate(page,'save')
      if(mode==='history'){await page.locator('[role=row]').click();await page.evaluate(()=>window.stage.existing())}
      if(mode==='edit')await page.locator('section textarea').fill('继续编辑')
      if(mode==='open')await page.evaluate(()=>window.failOpen=true)
      await gate(page,'create',mode==='create'?'创建失败':'new',mode==='create')
    }
    await page.evaluate(()=>window.stage.waitFrames())
    if(mode==='history')expect(await page.evaluate(()=>window.stage.logs)).toEqual([['open','existing']])
    else if(mode==='edit'){
      expect(await page.locator('section textarea').inputValue()).toBe('继续编辑')
      expect(await page.evaluate(()=>window.stage.logs)).toEqual([])
      expect(await page.evaluate(()=>window.stage.host.current()?.surface)).toBe('image-factory')
    }else{
      expect(await page.locator('section').isVisible()).toBe(true)
      expect(await page.locator('section textarea').inputValue()).toBe('未保存的合成草稿')
      expect(await page.locator('[data-navigation-status]').textContent()).toMatch(/失败/)
      expect(await page.evaluate(()=>window.stage.logs)).toEqual([])
      expect(await page.evaluate(()=>window.stage.frames.some(frame=>frame.old))).toBe(false)
    }
  }finally{await page.close()}
})

it('returns Back to a Home launch after the image app selected its own session, and shows native open errors',async()=>{
  const page=await fixture()
  try{
    await page.evaluate(()=>{
      const {host,paint}=window.stage
      host.revealConversation()
      paint(undefined)
      host.open('image-factory')
      paint('image-session','conversation')
      host.back()
    })
    await gate(page,'save')
    await page.waitForFunction(()=>window.stage.logs.some(([name])=>name==='clear'))
    expect(await page.locator('main').getAttribute('data-workspace-conversation-covered')).toBe('')
    await page.evaluate(()=>window.stage.paint(undefined))
    await page.waitForFunction(()=>!document.querySelector('[data-workspace-conversation-covered]'))
    await page.evaluate(()=>window.stage.host.open('image-factory'))
    await page.locator('[data-sidebar-chat-entry]').click()
    await gate(page,'save')
    await gate(page,'create','target')
    await page.evaluate(()=>{window.stage.paint('target','conversation');document.querySelector('article').insertAdjacentHTML('beforeend','<p class="Md3f7G_openError">加载失败</p>')})
    await page.getByText('加载失败').waitFor()
    expect(await page.locator('main').getAttribute('data-workspace-conversation-covered')).toBeNull()
  }finally{await page.close()}
})
