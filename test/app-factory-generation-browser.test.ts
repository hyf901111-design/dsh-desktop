import {createServer,type ServerResponse} from 'node:http'
import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {afterAll,beforeAll,expect,it} from 'vitest'
const {registerAppFactory}=await import(new URL('../packages/dsh-research-task-runtime/app-factory.js',import.meta.url).href)

let browser:any, script:string

beforeAll(async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  const result=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {mountAppFactory} from './src/preload/app-factory/workspace'
    import {setFactoryProfile} from './src/preload/app-factory/catalog'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    import {mountWindowResize} from './src/preload/window-resize'
    import {mountWorkspaceDistortionWave} from './src/preload/workspace-distortion-wave'
    import workspaceGlow from './src/preload/workspace-agent-activity.css'
    import {installImageFactoryContext} from './scripts/lib/image-factory-native.mjs'
    const style=document.createElement('style')
    style.textContent=workspaceGlow
    document.head.append(style)
    mountWorkspaceDistortionWave(document)
    const records=new Map(), listeners=new Set()
    window.projectWrites=0
    const state={current:'native-first',byId:{}}
    window.projectRequest=async(method,owner,id,value)=>{
      if(method==='release') return undefined
      if(method==='versions') return []
      if(method==='list') return [...records.values()]
      if(method==='readData') return {}
      if(method==='bindConversation') return true
      if(method==='listAssets') return []
      if(method==='save'){
        if((records.get(id)?.revision??0)!==value.expected)throw Error('revision changed')
        const revision=value.expected+1
        records.set(id,structuredClone({...value.project,revision}))
        window.projectWrites++
        return revision
      }
      return records.get(id)
    }
    const send=async(path,value)=>fetch(path,{method:'POST',body:JSON.stringify(value)}).then(res=>res.json())
    const session={get sessionId(){return state.current},getSnapshot:()=>({running:false}),prompt:content=>send('/native/prompt',{id:state.current,content})}
    const sessions={list:{getSnapshot:()=>state,subscribe:fn=>{listeners.add(fn);return()=>listeners.delete(fn)}},binding:()=>({session})}
    window.chooseSession=id=>{state.current=id;for(const fn of listeners)fn()}
    setFactoryProfile('author')
    window.moveCommands=[]
    mountWindowResize(document,command=>window.moveCommands.push(command))
    const surface=new WorkspaceSurfaceHost(document), factory=mountAppFactory(document,surface,()=> '')
    surface.register('browser',document.createElement('section'))
    window.leaveFactory=()=>surface.open('browser',undefined,'visit')
    window.returnToFactory=()=>surface.back()
    window.dshDesktop={appFactoryPrepare:factory.prepare,appFactoryCancel:factory.cancel}
    const bridge=installImageFactoryContext({sessions,getInput:()=>undefined,getPending:()=>undefined})
    window.openFactory=()=>window.dispatchEvent(new CustomEvent('odyssey:open-app-factory'))
    window.openFactory()
    document.querySelector('#send').onclick=()=>{void bridge.prompt(session,[{type:'text',text:document.querySelector('textarea').value}],'queue').catch(e=>window.failure=e.message)}
    document.querySelector('#stop').onclick=()=>send('/native/stop',{id:state.current})
  `},bundle:true,format:'iife',write:false,loader:{'.css':'text','.svg':'dataurl'},plugins:[{name:'project-storage',setup(ctx){
    ctx.onResolve({filter:/^electron$/},()=>({path:'ipc',namespace:'fixture'}))
    ctx.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:`
      const progress=new Set(),builds=new Map();
      export const ipcRenderer={
        on:(_name,fn)=>progress.add(fn),removeListener:(_name,fn)=>progress.delete(fn),
        async invoke(channel,...args){
          if(channel==='app-factory:deploy'){
            const {jobId}=args[0];
            for(const fn of progress)fn({},jobId,'正在安装仓库锁定的依赖');
            return new Promise((_resolve,reject)=>builds.set(jobId,reject));
          }
          if(channel==='app-factory:deploy-cancel'){
            const jobId=args[0];window.cancelledBuilds=(window.cancelledBuilds||0)+1;
            builds.get(jobId)?.(Error('项目部署已停止。'));builds.delete(jobId);return;
          }
          return window.projectRequest(...args);
        }
      }`}))
  }}]})
  script=result.outputFiles[0]!.text
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
})
afterAll(async()=>browser?.close())

async function fixture(){
  const hooks:Record<string,any>={}, admissions:any[]=[], sessions=new Map<string,any>()
  let route:any,tool:any,number=0
  const dispose=registerAppFactory({
    on:(name:string,fn:any)=>{hooks[name]=fn;return ()=>{}},
    tools:{register:(def:any)=>{tool=def;return ()=>{}},guard:()=>()=>{},schemas:()=>[{name:'app_factory'}]},
    webServer:{register:({handler}:any)=>{route=handler;return ()=>{}}}
  },{isTrustedRequest:()=>true,checkPrivate:()=>{}})
  const end=(item:any,kind='completed')=>{
    if(item.number)hooks['session/event'](item.agent.session,{type:'turn/end',data:{turn:item.number,reason:{kind}}})
    else hooks['agent/inbox/discarded']({agent:item.agent,message:item.message})
  }
  let stream:ServerResponse|undefined, resumed=0, dropSaveReceipt=false, droppedRequest:string|undefined
  const server=createServer(async(req,res)=>{
    if(req.url==='/sherlock/app-factory/turn'){
      const parts:Buffer[]=[]
      for await(const part of req)parts.push(part)
      const data=Buffer.concat(parts),input=JSON.parse(data.toString())
      if(input.op==='open'||input.op==='resume'){
        stream=res
        if(input.op==='resume')resumed++
      }
      if(input.op==='ack'&&dropSaveReceipt){
        dropSaveReceipt=false
        droppedRequest=input.requestId
        stream?.destroy()
        res.destroy()
        return
      }
      if(input.op==='ack' && input.requestId===droppedRequest && !resumed){
        res.writeHead(503).end()
        return
      }
      return route(Object.assign([data],{method:req.method}),res)
    }
    if(req.url?.startsWith('/native/')){
      const parts:Buffer[]=[];for await(const part of req)parts.push(part)
      const body=JSON.parse(Buffer.concat(parts).toString())
      if(req.url==='/native/prompt'){
        let agent=sessions.get(body.id)
        if(!agent){agent={session:{id:body.id,header:{},events:[]}};sessions.set(body.id,agent)}
        const message={id:crypto.randomUUID(),role:'user',source:{kind:'user'},content:body.content}
        admissions.push({agent,message,number:0})
      }else {const active=admissions.filter(item=>item.agent.session.id===body.id).at(-1);if(active)end(active,'aborted')}
      res.end(JSON.stringify({ok:true}));return
    }
    res.writeHead(200,{'content-type':'text/html;charset=utf-8'})
    res.end('<meta charset=utf-8><style>body{margin:0;font:14px system-ui}.pI_x6G_centerCol{width:calc(100vw - 300px);height:100vh}#odyssey-right-workspace-panel{position:fixed;inset:0 0 0 auto;width:280px;display:flex;flex-direction:column;justify-content:flex-end;gap:6px;padding:8px}textarea{height:72px}</style><main class="pI_x6G_centerCol"></main><aside id="odyssey-right-workspace-panel"><textarea aria-label="聊天"></textarea><button id="send">发送</button><button id="stop">停止生成</button></aside>')
  })
  await new Promise<void>(resolve=>server.listen(0,'127.0.0.1',resolve))
  const page=await browser.newPage({viewport:{width:1080,height:680}})
  page.setDefaultTimeout(4000)
  const errors:string[]=[]
  page.on('pageerror',(error:Error)=>errors.push(error.message))
  await page.goto('http://127.0.0.1:'+(server.address() as {port:number}).port)
  await page.addScriptTag({content:script})
  async function start(prompt:string,claim=true) {
    const before=admissions.length
    await page.evaluate(()=>delete (window as any).failure)
    await page.getByLabel('聊天').fill(prompt)
    await page.getByRole('button',{name:'发送',exact:true}).click()
    await expect.poll(async()=>(await page.evaluate(()=>(window as any).failure))??admissions.length).toBe(before+1)
    const item=admissions[before], session=item.agent.session
    if(claim){
      item.number=++number
      hooks['agent/inbox/claimed']({agent:item.agent,message:item.message,turn:item.number})
      session.events.push({type:'user/message',data:item.message})
      await hooks['agent/request-context']({agent:item.agent,turn:item.number,step:1},async()=>({messages:[item.message],tools:[]}))
    }
    return {
      event:(type:string,data:any={})=>hooks['session/event'](session,{type,data:{turn:item.number,step:1,...data}}),
      chunk:(chunk:any,step=1)=>hooks['session/event'](session,{type:'assistant/chunk',data:{turn:item.number,step,chunk}}),
      writeSource:()=>hooks['session/event'](session,{type:'assistant/chunk',data:{turn:item.number,step:1,
        chunk:{type:'tool-call-delta',index:0,id:'source',name:'app_factory',argumentsDelta:'{"op":"save","html":"<!doctype html>'}}}),
      resumeAfterLimit:async()=>{
        const request={messages:[item.message],tools:[{name:'app_factory'}]}
        const {notice}=await hooks['agent/output-limit']({agent:item.agent,turn:item.number,step:1,request,signal:new AbortController().signal},()=>undefined)
        await hooks['agent/request-context']({agent:item.agent,turn:item.number,step:2},async()=>({...request,messages:[item.message,notice]}))
      },
      execute:(args:any)=>tool.execute(args,{agent:item.agent,signal:new AbortController().signal}),
      end:(reason='completed')=>end(item,reason)
    }
  }
  const close=async()=>{await page.close();dispose();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
  return {page,start,close,errors,resumed:()=>resumed,dropSaveReceipt:()=>{dropSaveReceipt=true}}
}

it('locks the whole editor and displays the real HTML and patch through a native chat admission, save acknowledgement and turn end',async()=>{
  const {page,start,close,errors}=await fixture()
  try{
    const layer=page.locator('.af-generation'), code=layer.locator('code'), terminal=layer.locator('.af-generation-terminal')
    const surface=page.locator('.od-app-factory')
    const wave=surface.locator(':scope > [data-workspace-wave-layer] > canvas[data-dw-skip]')
    const waveState=()=>surface.getAttribute('data-workspace-distortion-wave')
    const first=await start('直接创建一个费用工具')
    first.chunk({type:'reasoning-delta',index:0,text:'private thoughts'})
    expect(await layer.count()).toBe(0)
    expect(await page.getByRole('heading',{name:'创建新应用',exact:true}).isVisible()).toBe(true)
    expect(await page.getByRole('toolbar',{name:'原型画板工具'}).count()).toBe(0)
    first.writeSource()
    await layer.getByRole('heading',{name:'正在创建应用'}).waitFor()
    expect(await terminal.isVisible()).toBe(true)
    await wave.waitFor({state:'visible'})
    expect(await wave.evaluate((canvas:HTMLCanvasElement)=>({
      webgl:Boolean(canvas.getContext('webgl2')), hitTest:getComputedStyle(canvas).pointerEvents
    }))).toEqual({webgl:true,hitTest:'none'})
    const locking=await layer.evaluate((el:HTMLElement)=>{
      const box=el.getBoundingClientRect(),root=el.parentElement!,bounds=root.getBoundingClientRect()
      ;(window as any).firstLayer=el;(window as any).firstCode=el.querySelector('code')
      return {covers:box.top===bounds.top&&box.left===bounds.left&&box.width===bounds.width&&box.height===bounds.height,
        inert:root.querySelector<HTMLElement>('.af-header')!.inert&&root.querySelector<HTMLElement>('.af-content')!.inert}
    })
    expect(locking).toEqual({covers:true,inert:true})
    await page.mouse.click(48,20)
    expect(await page.getByRole('menu').count()).toBe(0)
    const blocked=await layer.evaluate((el:HTMLElement)=>{
      const ev=new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:new DataTransfer()})
      return !el.dispatchEvent(ev)
    })
    expect(blocked).toBe(true)
    await page.getByLabel('聊天').fill('尚未发送的新消息')
    await page.keyboard.press('Shift+Tab')
    expect(await page.evaluate(()=>!!document.activeElement?.closest('.af-header,.af-content'))).toBe(false)
    first.chunk({type:'reasoning-delta',index:0,text:'private thoughts'})
    await layer.getByText('模型正在推理').waitFor()
    const prefix='<!doctype html>\n<html lang="zh-CN">\n<body>\n<label>费用'
    const rows=Array.from({length:38},(_,i)=>'      <tr><td>项目 '+(i+1)+'</td><td>'+((i+1)*15)+'.00</td></tr>')
    const html=[prefix+'<input name="amount"></label>','  <table class="od-panel">','    <tbody>',...rows,
      '    </tbody>','  </table>','  <button class="od-primary">核对</button>','</body>','</html>'].join('\n')
    const a=JSON.stringify({op:'save',html:prefix}).slice(0,-2)
    first.chunk({type:'tool-call-delta',index:1,id:'write',name:'app_factory',argumentsDelta:a})
    await expect.poll(()=>code.textContent()).toBe(prefix)
    first.chunk({type:'block-end',index:1,block:{type:'tool-call',id:'write',name:'app_factory',arguments:JSON.stringify({op:'save',html})}})
    await expect.poll(()=>code.textContent()).toBe(html)
    expect(await layer.evaluate((el:HTMLElement)=>el===(window as any).firstLayer&&el.querySelector('code')===(window as any).firstCode)).toBe(true)
    expect(await layer.textContent()).not.toContain('private thoughts')
    for (const size of [{width:1320,height:800},{width:670,height:480},{width:1080,height:680}]) {
      await page.setViewportSize(size)
      const editor=layer.locator('pre')
      await expect.poll(()=>editor.evaluate((el:HTMLElement)=>Math.round(el.getBoundingClientRect().width)),{timeout:4000}).toBe(size.width-300)
      const height=await editor.evaluate((el:HTMLElement)=>el.getBoundingClientRect().height)
      expect(height/size.height).toBeGreaterThan(.78)
      const fontSize=await code.evaluate((el:HTMLElement)=>parseFloat(getComputedStyle(el).fontSize))
      expect(fontSize).toBeGreaterThanOrEqual(12)
      expect(fontSize).toBeLessThanOrEqual(13)
    }
    await expect.poll(()=>layer.locator('pre').evaluate((el:HTMLElement)=>el.scrollHeight-el.scrollTop-el.clientHeight)).toBeLessThan(2)
    const paintedStyle=()=>code.evaluate((el:HTMLElement)=>{
      const style=getComputedStyle(el)
      return {color:style.color,clip:style.backgroundClip,position:style.backgroundPositionX,animation:style.animationName}
    })
    const moving=await paintedStyle()
    expect(moving.clip).toBe('text')
    await expect.poll(async()=>(await paintedStyle()).position).not.toBe(moving.position)
    await page.emulateMedia({reducedMotion:'reduce'})
    expect(await paintedStyle()).toMatchObject({color:'rgb(89, 89, 89)',animation:'none'})
    await expect.poll(waveState).toBe('static')
    expect(await wave.count()).toBe(0)
    expect(await layer.locator('.af-generation-caret').evaluate((el:HTMLElement)=>getComputedStyle(el).animationName)).toBe('none')
    await page.evaluate(()=>document.documentElement.dataset.odysseyTheme='dark')
    await expect.poll(async()=>(await paintedStyle()).color).toBe('rgb(168, 168, 168)')
    await page.evaluate(()=>document.documentElement.dataset.odysseyTheme='light')
    await page.emulateMedia({reducedMotion:'no-preference'})
    if(process.env.APP_FACTORY_GENERATION_SCREENSHOTS){
      await layer.screenshot({path:process.env.APP_FACTORY_GENERATION_SCREENSHOTS+'/light.png'})
      await page.evaluate(()=>document.documentElement.dataset.odysseyTheme='dark')
      await expect.poll(()=>layer.evaluate((el:HTMLElement)=>getComputedStyle(el).colorScheme)).toBe('dark')
      await layer.screenshot({path:process.env.APP_FACTORY_GENERATION_SCREENSHOTS+'/dark.png'})
    }
    expect(await first.execute({op:'save',html,title:'费用核对'})).toEqual({saved:true})
    await layer.getByText('正在保存应用草稿').waitFor()
    expect(await page.getByLabel('聊天').inputValue()).toBe('尚未发送的新消息')
    first.end()
    await expect.poll(()=>layer.getAttribute('data-leaving')).toBe('')
    await layer.waitFor({state:'detached'})
    await expect.poll(waveState,{timeout:5500}).toBeNull()
    await page.frameLocator('iframe').getByLabel('费用').waitFor()
    const discussion=await start('聊聊费用页面还能有哪些功能')
    discussion.chunk({type:'reasoning-delta',index:0,text:'reasoning'})
    await expect(discussion.execute({op:'read_source'})).resolves.toMatchObject({source:expect.stringContaining('费用')})
    discussion.chunk({type:'block-end',index:1,block:{type:'tool-call',id:'read',name:'run_code',
      arguments:JSON.stringify({code:'await app_factory({op:"observe"})'})}})
    await expect(discussion.execute({op:'observe'})).resolves.toMatchObject({text:expect.stringContaining('费用')})
    discussion.chunk({type:'text-delta',index:0,text:'可以添加导出功能'})
    expect(await layer.count()).toBe(0)
    await page.frameLocator('iframe').getByLabel('费用').fill('36')
    expect(await page.frameLocator('iframe').getByLabel('费用').inputValue()).toBe('36')
    discussion.end()
    const updating=await start('将费用改为应付金额')
    await updating.execute({op:'read_source'})
    expect(await layer.count()).toBe(0)
    updating.writeSource()
    await layer.getByRole('heading',{name:'正在修改应用'}).waitFor()
    expect(await layer.locator('.af-generation-backdrop').evaluate((el:HTMLElement)=>getComputedStyle(el).backdropFilter)).toBe('blur(12px)')
    expect(await layer.locator('.ew-welcome-dots').isVisible()).toBe(true)
    expect(await page.frameLocator('iframe').getByLabel('费用').count()).toBe(1)
    await expect.poll(()=>layer.evaluate((el:HTMLElement)=>[getComputedStyle(el).opacity,getComputedStyle(el.querySelector('.af-generation-body')!).opacity])).toEqual(['1','1'])
    const inlineCode=layer.locator('.af-generation-inline-code')
    expect(await inlineCode.textContent()).toBe('<!doctype html>')
    updating.chunk({type:'tool-call-delta',index:0,id:'source',name:'app_factory',
      argumentsDelta:JSON.stringify('\n'+'const counter = 0; '.repeat(30)+'renderCounter()').slice(1,-1)})
    await expect.poll(()=>inlineCode.textContent()).toMatch(/renderCounter\(\)$/)
    await expect.poll(()=>inlineCode.evaluate((el:HTMLElement)=>el.scrollLeft>0 &&
      Math.abs(el.scrollWidth-el.clientWidth-el.scrollLeft)<=1)).toBe(true)
    expect(await inlineCode.evaluate((el:HTMLElement)=>getComputedStyle(el).maskImage)).toMatch(/linear-gradient\(to right, .*12%.*88%/)
    const inlineText=inlineCode.locator('.af-generation-inline-text')
    const sweep=await inlineText.evaluate((el:HTMLElement)=>{
      const animation=el.getAnimations().find(item=>item instanceof CSSAnimation && item.animationName==='af-generation-inline-light-sweep')!
      animation.pause()
      const positions=[350,750].map(time=>{
        animation.currentTime=time
        return getComputedStyle(el).backgroundPositionX
      })
      animation.play()
      return {clip:getComputedStyle(el).backgroundClip,moves:positions[0]!==positions[1]}
    })
    expect(sweep).toEqual({clip:'text',moves:true})
    if (process.env.APP_FACTORY_GENERATION_SCREENSHOTS) await layer.screenshot({path:process.env.APP_FACTORY_GENERATION_SCREENSHOTS+'/preview-writing.png'})
    updating.event('tool/result')
    await expect.poll(()=>layer.getByRole('status').innerText()).toBe('已收到工具结果，等待模型继续')
    expect(await inlineCode.textContent()).toMatch(/renderCounter\(\)$/)
    await expect.poll(()=>inlineText.evaluate((el:HTMLElement)=>getComputedStyle(el).animationName)).toBe('none')
    const strands=layer.locator('.af-generation-strands[data-rendered]')
    await strands.waitFor()
    expect(await layer.locator('.af-generation-glyph').textContent()).toBe('')
    const firstFrame=await strands.screenshot()
    await expect.poll(async()=>firstFrame.equals(await strands.screenshot())).toBe(false)
    expect(await layer.locator('.af-generation-soften').count()).toBe(0)
    if(process.env.APP_FACTORY_GENERATION_SCREENSHOTS)await layer.screenshot({path:process.env.APP_FACTORY_GENERATION_SCREENSHOTS+'/preview-overlay.png'})
    await page.emulateMedia({reducedMotion:'reduce'})
    expect(await layer.locator('.af-generation-backdrop').evaluate((el:HTMLElement)=>getComputedStyle(el).backdropFilter)).toBe('blur(12px)')
    await expect.poll(waveState).toBe('static')
    expect(await wave.count()).toBe(0)
    await page.emulateMedia({reducedMotion:'no-preference'})
    await updating.execute({op:'read_source'})
    await layer.getByText('正在读取现有源码').waitFor()
    expect(await terminal.isVisible()).toBe(false)
    const patch={op:'patch',edits:[{find:'费用',replace:'应付金额'}]}
    updating.chunk({type:'block-end',index:0,block:{type:'tool-call',id:'p',name:'app_factory',arguments:JSON.stringify(patch)}},7)
    expect(await terminal.isVisible()).toBe(false)
    updating.chunk({type:'tool-call-delta',index:0,id:'p',name:'app_factory',argumentsDelta:JSON.stringify(patch)})
    await layer.getByText('正在编写修改片段').waitFor()
    await wave.waitFor({state:'visible'})
    expect(await terminal.isVisible()).toBe(false)
    await updating.execute(patch)
    expect(await layer.getAttribute('data-preview-swap')).toBe('')
    updating.end()
    await expect.poll(()=>layer.getAttribute('aria-hidden')).toBe('true')
    await layer.waitFor({state:'detached'})
    await expect.poll(waveState,{timeout:5500}).toBeNull()
    await page.frameLocator('iframe').getByLabel('应付金额').waitFor()
    await page.getByRole('button',{name:'版本管理'}).click()
    await page.getByRole('menu',{name:'版本管理'}).waitFor()
    expect(errors).toEqual([])
  } finally {await close()}
},20000)

it('replaces truncated code with continuation status until the same editor receives a complete draft',async()=>{
  const {page,start,close}=await fixture()
  try{
    const turn=await start('生成一个小游戏'), layer=page.locator('.af-generation')
    turn.chunk({type:'tool-call-delta',index:0,id:'unfinished',name:'app_factory',argumentsDelta:'{"op":"save","html":"<html>partial'})
    await layer.getByText('<html>partial').waitFor()
    await turn.resumeAfterLimit()
    turn.chunk({type:'reasoning-delta',index:0,text:'private'},2)
    await layer.getByText('正在接续应用任务',{exact:true}).waitFor()
    expect(await layer.locator('code').textContent()).toBe('')
    expect(await page.locator('.af-content').getAttribute('aria-busy')).toBe('true')
    const html='<!doctype html><button>开始游戏</button>'
    await turn.execute({op:'save',html})
    turn.end()
    await layer.waitFor({state:'detached'})
    await page.frameLocator('iframe').getByRole('button',{name:'开始游戏'}).waitFor()
  }finally{await close()}
})

it('hands keyboard focus from the side composer to the app even when a canvas cancels mouse focus',async()=>{
  const {page,start,close}=await fixture()
  try{
    const turn=await start('创建键盘操作的应用')
    await turn.execute({op:'save',html:`<!doctype html>
      <canvas aria-label="游戏画布"></canvas><input aria-label="玩家名称"><output>0</output>
      <script>
        const canvas = document.querySelector('canvas')
        const output = document.querySelector('output')
        canvas.addEventListener('pointerdown', event => event.preventDefault())
        canvas.addEventListener('mousedown', event => event.preventDefault())
        window.addEventListener('keydown', event => {
          if (event.key === 'ArrowRight') output.textContent = Number(output.textContent) + 1
        })
      </script>`})
    turn.end()
    await page.locator('.af-generation').waitFor({state:'detached'})
    const composer=page.getByLabel('聊天'), frame=page.frameLocator('iframe')
    const canvas=frame.getByLabel('游戏画布')
    await canvas.waitFor()
    await composer.fill('保留的草稿')
    expect(await composer.evaluate((input:HTMLElement)=>document.activeElement===input)).toBe(true)
    await canvas.click()
    await expect.poll(()=>page.locator('iframe').evaluate((node:HTMLElement)=>document.activeElement===node)).toBe(true)
    await page.keyboard.press('ArrowRight')
    await expect.poll(()=>frame.locator('output').textContent()).toBe('1')
    const appInput=frame.getByLabel('玩家名称')
    await composer.click()
    await appInput.click()
    await page.keyboard.type('Rogue')
    expect(await appInput.inputValue()).toBe('Rogue')
    await composer.click()
    await page.keyboard.press('End')
    await page.keyboard.type('!')
    expect(await composer.inputValue()).toBe('保留的草稿!')
  }finally{await close()}
})

it('releases a prototype on stop, prompt discard and error, and scopes the overlay to the active session',async()=>{
  const {page,start,close,errors}=await fixture()
  try{
    const layer=page.locator('.af-generation')
    await page.getByRole('button',{name:'绘制参考原型'}).click()
    const history=page.getByRole('button',{name:'版本管理'})
    await history.click()
    await page.getByRole('menu',{name:'版本管理'}).waitFor()
    const drawing=await start('根据原型创建应用')
    expect(await layer.count()).toBe(0)
    drawing.writeSource()
    await layer.getByRole('heading',{name:'正在修改应用'}).waitFor()
    expect(await layer.locator('.af-generation-backdrop').evaluate((el:HTMLElement)=>getComputedStyle(el).backdropFilter)).toBe('blur(12px)')
    expect(await page.getByRole('menu').count()).toBe(0)
    await page.getByRole('button',{name:'停止生成'}).click()
    await layer.waitFor({state:'detached'})
    await start('根据原型生成应用，随后取消排队',false)
    expect(await layer.count()).toBe(0)
    await page.getByRole('button',{name:'停止生成'}).click()
    await layer.waitFor({state:'detached'})
    const failed=await start('从原型生成应用，模拟模型失败')
    failed.end('error')
    await layer.waitFor({state:'detached'})
    const old=await start('在第一会话生成应用')
    old.writeSource()
    await layer.getByText('正在编写应用源码').waitFor()
    old.chunk({type:'reasoning-delta',text:'private',index:0})
    await layer.getByText('模型正在推理').waitFor()
    await page.evaluate(()=>(window as any).chooseSession('native-second'))
    await layer.waitFor({state:'detached'})
    const second=await start('在第二会话生成应用')
    expect(await layer.count()).toBe(0)
    second.end()
    await layer.waitFor({state:'detached'})
    await page.evaluate(()=>(window as any).chooseSession('native-first'))
    await layer.getByText('模型正在推理').waitFor()
    await page.evaluate(()=>(window as any).openFactory())
    await layer.waitFor({state:'detached'})
    old.end()
    await page.getByRole('button',{name:'绘制参考原型'}).click()
    await history.click()
    await page.getByRole('menu',{name:'版本管理'}).waitFor()
    expect(errors).toEqual([])
  } finally {await close()}
},20000)

it('restores in-progress masking when returning from another page and routes background writes to the original draft',async()=>{
  const {page,start,close,errors}=await fixture()
  try{
    await page.getByRole('button',{name:'绘制参考原型'}).click()
    const first=await start('根据原型生成可运行的计数器应用')
    const html='<!doctype html><html><body><button>旧草稿</button></body></html>'
    expect(await first.execute({op:'save',html})).toEqual({saved:true})
    first.end()
    const layer=page.locator('.af-generation')
    await layer.waitFor({state:'detached'})
    await page.frameLocator('iframe').getByText('旧草稿').waitFor()

    const updating=await start('更新计数器')
    updating.writeSource()
    await layer.getByRole('heading',{name:'正在修改应用'}).waitFor()
    const wave=page.locator('.od-app-factory > [data-workspace-wave-layer] > canvas[data-dw-skip]')
    await wave.waitFor({state:'visible'})
    await page.evaluate(()=>(window as any).leaveFactory())
    await layer.waitFor({state:'detached'})
    await wave.waitFor({state:'detached'})
    expect(await updating.execute({op:'patch',edits:[{find:'旧草稿',replace:'新草稿'}]})).toEqual({saved:true})
    expect(await updating.execute({op:'observe',surface:'test'})).toMatchObject({text:'新草稿',viewport:{fullscreenEnabled:false}})
    expect(await layer.count()).toBe(0)
    await page.evaluate(()=>(window as any).returnToFactory())
    await layer.getByRole('heading',{name:'正在修改应用'}).waitFor()
    await wave.waitFor({state:'visible'})
    expect(await layer.locator('.af-generation-backdrop').evaluate((element:HTMLElement)=>getComputedStyle(element).backdropFilter)).toBe('blur(12px)')
    await page.frameLocator('.od-app-factory iframe').getByText('新草稿').waitFor()
    updating.end()
    await layer.waitFor({state:'detached'})
    expect(errors).toEqual([])
  }finally{await close()}
},20000)

it('streams the native build log and stops the pending build when its chat turn ends',async()=>{
  const {page,start,close,errors}=await fixture()
  try{
    const turn=await start('请部署 https://github.com/Example/Folio')
    const layer=page.locator('.af-generation')
    const drag=async(x:number,y:number)=>{
      await page.mouse.move(x,y);await page.mouse.down()
      await page.mouse.move(x+25,y+16,{steps:3});await page.mouse.up()
      return page.evaluate(()=>(window as any).moveCommands.splice(0))
    }
    const outcome=turn.execute({op:'deploy',repository:'Example/Folio'}).then(()=>true,()=>false)
    await layer.getByText('正在构建本地应用').waitFor()
    const top=await layer.boundingBox()
    const x=top.x+top.width/2,y=top.y+24
    expect(await drag(x,y)).toEqual(expect.arrayContaining(['move',{dx:25,dy:16},null]))
    await expect.poll(()=>layer.locator('code').textContent()).toContain('正在安装仓库锁定的依赖')
    expect(await drag(x,y)).toEqual(expect.arrayContaining(['move',{dx:25,dy:16},null]))
    expect(await drag(x,y+100)).toEqual([])
    await page.getByRole('button',{name:'停止生成'}).click()
    await layer.waitFor({state:'detached'})
    await expect.poll(()=>page.evaluate(()=>(window as any).cancelledBuilds)).toBe(1)
    expect(await outcome).toBe(false)
    expect(await page.locator('iframe').count()).toBe(0)
    const next=await start('重新生成一个小游戏')
    expect(await layer.count()).toBe(0)
    next.end()
    await layer.waitFor({state:'detached'})
    expect(errors).toEqual([])
  }finally{await close()}
},15000)

it('keeps the editor usable during admission and accepts a fresh request after returning to the same session',async()=>{
  const {page,start,close,errors}=await fixture()
  try{
    let release!:()=>void
    const gate=new Promise<void>(resolve=>{release=resolve})
    const path='**/sherlock/app-factory/turn'
    await page.route(path,async(route:any)=>{
      await gate
      await route.fulfill({status:403,contentType:'application/json',body:JSON.stringify({error:'请求已拒绝。'})})
    })
    await page.getByLabel('聊天').fill('创建应用')
    await page.getByRole('button',{name:'发送',exact:true}).click()
    const layer=page.locator('.af-generation')
    expect(await page.getByRole('button',{name:'停止生成'}).isEnabled()).toBe(true)
    expect(await layer.count()).toBe(0)
    release()
    await layer.waitFor({state:'detached'})
    await expect.poll(()=>page.evaluate(()=>(window as any).failure)).toBe('请求已拒绝。')
    await page.unroute(path)
    await start('继续')
    await page.evaluate(()=>(window as any).chooseSession('native-second'))
    await layer.waitFor({state:'detached'})
    await page.evaluate(()=>(window as any).chooseSession('native-first'))
    const fresh=await start('重新生成')
    fresh.writeSource()
    await layer.getByText('正在编写应用源码').waitFor()
    fresh.end()
    await layer.waitFor({state:'detached'})
    expect(errors).toEqual([])
  }finally{await close()}
},15000)

it('leaves a silent turn unmasked and shows retry and tool errors after a mutation starts',async()=>{
 const {page,start,close,errors}=await fixture()
 try{
  await page.clock.install()
  const turn=await start('创建一个测试用的行程应用')
  const layer=page.locator('.af-generation')
  await page.clock.fastForward(101000)
  expect(await layer.count()).toBe(0)
  turn.writeSource()
  await layer.getByText('正在编写应用源码').waitFor()
  turn.chunk({type:'reasoning-delta',index:0,text:'private computation'})
  await layer.getByText('模型正在推理').waitFor()
  expect(await layer.innerText()).not.toMatch(/模型更新|上次更新/)
  expect(await layer.innerText()).not.toContain('private computation')
  turn.event('llm/retry')
  await layer.getByText('等待重试模型连接').waitFor()
  turn.event('llm/retry-started')
  await layer.getByText('正在重试模型连接').waitFor()
  turn.event('tool/result',{message:{content:[{type:'tool-result',isError:true}]}})
  await layer.getByText('正在继续处理').waitFor()
  turn.end('aborted')
  await expect.poll(()=>layer.count()).toBe(0)
  expect(errors).toEqual([])
 }finally{await close()}
},25000)

it('reconnects a live modification after a lost save receipt without replaying the write',async()=>{
 const {page,start,close,errors,resumed,dropSaveReceipt}=await fixture()
 try{
  const first=await start('创建测试应用')
  await first.execute({op:'save',html:'<!doctype html><button>旧版</button>'})
  first.end()
  await page.frameLocator('iframe').getByRole('button',{name:'旧版'}).waitFor()
  const updating=await start('修改已有应用')
  updating.writeSource()
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('sherlock:app-factory-session-change',{detail:{}})))
  const layer=page.locator('.af-generation')
  await layer.getByRole('heading',{name:'正在修改应用'}).waitFor()
  const writes=await page.evaluate(()=>(window as any).projectWrites)
  dropSaveReceipt()
  await expect(updating.execute({op:'patch',edits:[{find:'旧版',replace:'新版'}]})).resolves.toEqual({saved:true})
  await expect.poll(resumed).toBe(1)
  expect(await page.evaluate(()=>(window as any).projectWrites)).toBe(writes+1)
  await expect(updating.execute({op:'read_source'})).resolves.toMatchObject({source:expect.stringContaining('新版')})
  updating.end()
  await layer.waitFor({state:'detached'})
  await page.frameLocator('iframe').getByRole('button',{name:'新版'}).waitFor()
  expect(errors).toEqual([])
 }finally{await close()}
},15000)

it('saves a generated icon with the first app and defaults to it when publishing',async()=>{
  const {page,start,close}=await fixture()
  try {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/></svg>'
    const icon = encodeURIComponent(svg)
    const turn = await start('直接创建一个费用核对应用')
    expect(await turn.execute({op:'save',title:'费用核对',html:'<!doctype html><button>核对费用</button>',iconSvg:svg})).toEqual({saved:true})
    turn.end()
    const preview = page.frameLocator('iframe')
    await preview.getByRole('button',{name:'核对费用'}).waitFor()
    const glyph = page.locator('.af-project-switch .af-plus')
    expect(await glyph.getAttribute('style')).toContain(icon)
    await page.getByRole('button',{name:'发布应用',exact:true}).click()
    const publish = page.getByRole('dialog',{name:'发布应用'})
    expect(await publish.locator('.af-publish-avatar i').getAttribute('style')).toContain(icon)
    expect(await publish.getByRole('button',{name:'图标库'}).isVisible()).toBe(true)
    expect(await publish.getByRole('button',{name:'AI 生成'}).isVisible()).toBe(true)
    await publish.getByRole('button',{name:'取消',exact:true}).click()
    const edit = await start('把核对费用改成核对金额')
    await edit.execute({op:'patch',edits:[{find:'核对费用',replace:'核对金额'}],iconSvg:svg.replace('x="5"','x="6"')})
    edit.end()
    await preview.getByRole('button',{name:'核对金额'}).waitFor()
    expect(await glyph.getAttribute('style')).toContain(icon)
  } finally { await close() }
},12000)

it('draws a missing or invalid first icon without delaying the new app or regenerating it on edits',async()=>{
  const {page,start,close}=await fixture()
  try {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3H21V21H3Z"/></svg>'
    const titles: string[] = []
    let finishIcon!: () => void
    const drawing = new Promise<void>(resolve => { finishIcon = resolve })
    await page.route('**/sherlock/app-factory/icon',async (route:any)=>{
      titles.push(route.request().postDataJSON().description)
      await drawing
      await route.fulfill({json:{svg}})
    })
    try {
      const turn = await start('直接创建一个交接清单')
      expect(await turn.execute({op:'save',title:'交接清单',html:'<!doctype html><button>添加任务</button>',iconSvg:'<svg onload="unsafe()"/>'})).toEqual({saved:true})
      turn.end()
      const preview = page.frameLocator('iframe')
      await preview.getByRole('button',{name:'添加任务'}).waitFor()
      await expect.poll(()=>titles).toEqual(['交接清单应用的图标，体现应用的主要用途'])
      await page.getByRole('button',{name:'发布应用',exact:true}).click()
      const publish = page.getByRole('dialog',{name:'发布应用'})
      finishIcon()
      const glyph = page.locator('.af-project-switch .af-plus')
      await expect.poll(()=>glyph.getAttribute('style')).toContain(encodeURIComponent(svg))
      await expect.poll(()=>publish.locator('.af-publish-avatar i').getAttribute('style')).toContain(encodeURIComponent(svg))
      await publish.getByRole('button',{name:'取消',exact:true}).click()
      const edit = await start('把添加任务改成新建任务')
      await edit.execute({op:'patch',edits:[{find:'添加任务',replace:'新建任务'}]})
      edit.end()
      await preview.getByRole('button',{name:'新建任务'}).waitFor()
      expect(await glyph.getAttribute('style')).toContain(encodeURIComponent(svg))
      expect(titles).toHaveLength(1)
    } finally { finishIcon() }
  } finally { await close() }
},12000)
