import {pathToFileURL} from 'node:url'
import {build} from 'esbuild'
import {afterAll,beforeAll,expect,it} from 'vitest'

let browser:any,script:string
const projectId='factory-app-83fab45a-bae3-4eb9-aeb2-94ccc9449e63'
const html=`<style>body{margin:0;padding:32px;font:16px sans-serif}#panel{height:170px;overflow:auto;margin:30px 0}
  #game{display:block;width:60%;height:100px;background:#b4dde7;margin-top:30px}#panel>div{height:300px}</style>
  <button id="toggle" onclick="this.textContent='已启动'">启动游戏</button><div id="panel"><canvas id="game" aria-label="游戏画布"></canvas><div>得分</div></div>`
beforeAll(async()=>{
  const pw=await import(process.env.PLAYWRIGHT_MODULE_PATH?pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href:'playwright')
  browser=await pw.chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH})
  const built=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {mountAppFactory} from './src/preload/app-factory/workspace'
    import {setFactoryProfile} from './src/preload/app-factory/catalog'
    import {WorkspaceSurfaceHost} from './src/preload/workspace-surface-host'
    const project={owner:'author',id:${JSON.stringify(projectId)},name:'游戏预览',html:${JSON.stringify(html)},icon:'',description:'',revision:1,updatedAt:1,board:{items:[],viewport:{x:0,y:0,zoom:1}}}
    window.projectRequest=async method=>method==='list'?[project]:method==='load'?structuredClone(project):method==='readData'?{}:undefined
    window.events=[];window.groups=new Map();window.removed=[]
    document.addEventListener('sherlock:app-factory-preview-mark',e=>{
      const {op,projectId,previewKey,sessionId,id,target,comment}=e.detail
      window.events.push(e.detail)
      if(op==='close')return
      const key=sessionId+'|'+projectId+'|'+previewKey
      const marks=window.groups.get(key)??[];window.groups.set(key,marks)
      const mark=marks.find(m=>m.id===id)
      if(op==='add')marks.push({id,target,ordinal:marks.length+1,comment:'',referenced:true})
      if(op==='comment')mark.comment=comment
      if(op==='remove')window.removed.push(...marks.splice(marks.indexOf(mark),1))
      if(op==='undo' && window.removed.length)marks.push(window.removed.pop())
      window.snapshot={projectId,previewKey,sessionId,marks:structuredClone(marks)}
      document.dispatchEvent(new CustomEvent('sherlock:app-factory-preview-marks',{detail:window.snapshot}))
    })
    window.selectConversation=id=>{document.body.dataset.appFactoryChatSession=id;document.dispatchEvent(new CustomEvent('sherlock:app-factory-session-change',{detail:{sessionId:id}}))}
    setFactoryProfile('author');window.factory=mountAppFactory(document,new WorkspaceSurfaceHost(document),()=> '');window.dispatchEvent(new CustomEvent('odyssey:open-app-factory'))
  `},bundle:true,write:false,format:'iife',loader:{'.css':'text','.svg':'dataurl'},plugins:[{name:'store',setup(ctx){
    ctx.onResolve({filter:/^electron$/},()=>({path:'ipc',namespace:'fixture'}));ctx.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const ipcRenderer={invoke:(_channel,...args)=>window.projectRequest(...args)}'}))
  }}]})
  script=built.outputFiles[0]!.text
})
afterAll(async()=>browser?.close())

async function fixture(){
  const page=await browser.newPage({viewport:{width:1050,height:680}}),errors:string[]=[]
  page.on('pageerror',(e:Error)=>errors.push(e.message));page.setDefaultTimeout(4500)
  await page.route('https://factory.test/',(route:any)=>route.fulfill({contentType:'text/html',body:'<style>body{margin:0}.pI_x6G_centerCol{width:78vw;height:100vh}</style><main class="pI_x6G_centerCol"><div class="wSkVaW_root"></div></main>'}))
  await page.goto('https://factory.test/');await page.addScriptTag({content:script})
  await page.getByRole('button',{name:'最近项目'}).click()
  await page.getByRole('region',{name:'最近项目'}).getByRole('button',{name:'游戏预览'}).click()
  await page.evaluate(()=>(window as any).selectConversation('first'))
  const toggle=page.getByRole('button',{name:'标注应用预览'}),frame=page.frameLocator('iframe')
  return {page,errors,toggle,frame}
}

it('reuses PPT pins and comments against an opaque preview while leaving the live app usable outside marking',async()=>{
  const {page,errors,toggle,frame}=await fixture()
  try{
    const start=frame.locator('#toggle')
    await start.click();expect(await start.textContent()).toBe('已启动')
    await toggle.click();await page.getByRole('button',{name:'点选',exact:true}).click()
    const point=await start.boundingBox()
    await page.mouse.click(point.x+point.width/2,point.y+point.height/2)
    const comment=page.getByRole('textbox',{name:'标注备注'})
    await comment.waitFor();await comment.fill('把按钮移到左上角')
    const snapshot=()=>page.evaluate(()=>(window as any).snapshot)
    const initial=await snapshot()
    expect(initial).toMatchObject({projectId,sessionId:'first',previewKey:expect.stringMatching(/^[a-f0-9]{64}$/),marks:[{ordinal:1,comment:'把按钮移到左上角',target:{path:'index.html',kind:'point',elements:[{tag:'button',selector:'#toggle',text:'已启动'}],anchor:{selector:'#toggle'}}}]})
    expect(await page.locator('.pptxa-pin-number').textContent()).toBe('1')
    await page.evaluate(()=>{
      const w=window as any
      window.fetch=()=>new Promise(resolve=>{w.rejectPreviewTurn=()=>resolve(Response.json({error:'服务暂时不可用'},{status:503}))})
      w.pendingTurn=w.factory.prepare('first','调整按钮').catch((error:Error)=>error.message)
    })
    await expect.poll(()=>page.evaluate(()=>typeof (window as any).rejectPreviewTurn)).toBe('function')
    expect(await page.locator('.od-app-factory').getAttribute('data-generating')).toBeNull()
    expect(await comment.isVisible()).toBe(true)
    await page.evaluate(()=>{(window as any).rejectPreviewTurn()})
    expect(await page.evaluate(()=>(window as any).pendingTurn)).toBe('服务暂时不可用')
    await comment.waitFor();expect(await comment.inputValue()).toBe('把按钮移到左上角')
    await page.getByRole('button',{name:'删除标记',exact:true}).click();await expect.poll(async()=>(await snapshot()).marks.length).toBe(0)
    await page.keyboard.press('Control+z');await expect.poll(async()=>(await snapshot()).marks.length).toBe(1)
    await toggle.click();expect(await page.locator('.pptxa-toolbar,.pptxa-pin,.pptxa-bubble').count()).toBe(0)
    await start.click();expect(await start.textContent()).toBe('已启动')
    await page.getByRole('tab',{name:'原型',exact:true}).click();expect(await toggle.count()).toBe(0)
    await page.evaluate(()=>{const w=window as any;document.dispatchEvent(new CustomEvent('sherlock:app-factory-preview-marks',{detail:{...w.snapshot,revealId:w.snapshot.marks[0].id}}))})
    await comment.waitFor();expect(await comment.inputValue()).toBe('把按钮移到左上角')
    await page.evaluate(()=>{const w=window as any;document.dispatchEvent(new CustomEvent('sherlock:app-factory-preview-marks',{detail:{...w.snapshot,submittedIds:[w.snapshot.marks[0].id]}}))})
    await expect.poll(()=>comment.isVisible()).toBe(false)
    await page.evaluate(()=>(window as any).selectConversation('second'))
    await expect.poll(()=>page.locator('.pptxa-pin').count()).toBe(0)
    await page.evaluate(()=>{const w=window as any;document.dispatchEvent(new CustomEvent('sherlock:app-factory-preview-marks',{detail:{...w.snapshot,sessionId:'first',revealId:'foreign'}}))})
    expect(await page.locator('.pptxa-pin').count()).toBe(0)
    await page.evaluate(()=>(window as any).selectConversation('first'));await expect.poll(()=>page.locator('.pptxa-pin').count()).toBe(1)
    expect(errors).toEqual([])
  }finally{await page.close()}
},20000)

it('captures Canvas rectangles, follows nested scrolling and reprojects their element-relative geometry after resize',async()=>{
  const {page,errors,toggle,frame}=await fixture()
  try{
    await toggle.click();const canvas=frame.locator('#game'),box=await canvas.boundingBox()
    await page.mouse.move(box.x+box.width*.2,box.y+box.height*.4);await page.mouse.down()
    await page.mouse.move(box.x+box.width*.7,box.y+box.height*.8,{steps:4});await page.mouse.up()
    await page.getByRole('textbox',{name:'标注备注'}).fill('这里放置计分牌')
    const mark=await page.evaluate(()=>(window as any).snapshot.marks[0])
    expect(mark.target).toMatchObject({kind:'rect',elements:[{tag:'canvas',selector:'#game',text:'游戏画布'}],anchor:{selector:'#game'}})
    expect(mark.target.anchor.region.width).toBeCloseTo(.5,2)
    await page.getByRole('button',{name:'关闭标注气泡'}).click()
    const verify=async()=>{
      const current=await canvas.boundingBox(),region=await page.locator('.pptxa-region').boundingBox()
      return !!region && Math.abs(region.x-(current.x+current.width*.2))<2 && Math.abs(region.y-(current.y+current.height*.4))<2 && Math.abs(region.width-current.width*.5)<2
    }
    await expect.poll(verify).toBe(true)
    await page.mouse.move(box.x+box.width*.5,box.y+box.height*.7);await page.mouse.wheel(0,25)
    await expect.poll(()=>frame.locator('#panel').evaluate((el:HTMLElement)=>el.scrollTop)).toBeGreaterThan(15)
    await page.setViewportSize({width:880,height:720});await expect.poll(verify).toBe(true)
    const before=await canvas.boundingBox();await page.mouse.move(before.x+12,before.y+50);await page.mouse.down();await page.mouse.move(before.x+65,before.y+76)
    await page.setViewportSize({width:850,height:720});await page.mouse.up()
    expect(await page.evaluate(()=>(window as any).snapshot.marks.length)).toBe(1)
    expect(errors).toEqual([])
  }finally{await page.close()}
},20000)
