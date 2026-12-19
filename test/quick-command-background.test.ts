import {EventEmitter} from 'node:events'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach,expect,it,vi} from 'vitest'
import {CommandController,ManualTakeover} from '../src/main/quick-command/controller'

vi.mock('electron',async()=>{
  const {EventEmitter}=await import('node:events')
  const windows:any[]=[]
  const app=Object.assign(new EventEmitter(),{getPath:vi.fn()})
  const ipcMain=Object.assign(new EventEmitter(),{handle:vi.fn((name,fn)=>ipcMain.on(name,fn))})
  const screen=Object.assign(new EventEmitter(),{
    getDisplayNearestPoint:()=>({bounds:{x:0,width:1200},workArea:{x:0,y:0,width:1200}}),
    getCursorScreenPoint:vi.fn(()=>({x:0,y:400}))
  })
  class BrowserWindow extends EventEmitter {
    webContents=Object.assign(new EventEmitter(),{
      mainFrame:{processId:100,routingId:windows.length},send:vi.fn(),isDestroyed:()=>false,
      setWindowOpenHandler:vi.fn(),focus:vi.fn(),sendInputEvent:vi.fn()
    })
    event={sender:this.webContents,senderFrame:this.webContents.mainFrame}
    visible=false
    focused=false
    destroyed=false
    constructor(readonly options:any) {super();windows.push(this)}
    isFocused=()=>this.focused
    isFocusable=()=>this.options.focusable
    setFocusable=vi.fn((yes:boolean)=>this.options.focusable=yes)
    isVisible=()=>this.visible
    isDestroyed=()=>this.destroyed
    setAlwaysOnTop=vi.fn()
    setVisibleOnAllWorkspaces=vi.fn()
    setPosition=vi.fn()
    setBounds=vi.fn()
    getBounds=()=>this.options
    destroy=()=>{this.destroyed=true}
    showInactive=vi.fn(()=>{this.visible=true})
    show=vi.fn()
    restore=vi.fn()
    moveTop=vi.fn()
    focus=vi.fn()
    loadURL=async()=>{}
  }
  return {app,windows,BrowserWindow,screen,ipcMain,powerMonitor:new EventEmitter(),
    globalShortcut:{register:vi.fn(()=>false),unregister:vi.fn()}}
})
import {registerCommandPanel} from '../src/main/quick-command/panel'

let cleanup=async()=>{}
afterEach(async()=>{await cleanup()})

it.each(['sidebar','shortcut'])('keeps both windows inactive after %s opening, app switching, spoofed replies and close',async origin=>{
  const {BrowserWindow,ipcMain,screen,app,windows,powerMonitor}=await import('electron') as any
  const path=await mkdtemp(join(tmpdir(),'voice-panel-'))
  windows.length=0
  app.getPath.mockReturnValue(path)
  const host=new BrowserWindow({x:0,y:0,width:800,height:500})
  host.focused=origin==='sidebar'
  let shortcut!: (down:boolean)=>void
  let utter!:(text:string)=>void
  const voice:any={
    bindCommandKey:vi.fn(fn=>{shortcut=fn;return true}),cancel:vi.fn(),stop:vi.fn(),commandCloudAvailable:true,
    startCommand:vi.fn((req,send)=>{
      send({...req,type:'state',state:'listening'})
      utter=text=>send({...req,type:'utterance',text},async()=>text)
      return {ok:true,source:'cloud'}
    })
  }
  const rpc=vi.fn(async(method:string)=>{if(method==='workspace.create')return {workspace:{workspaceId:'local'}};throw Error('unexpected external call')})
  const driver={warm:vi.fn(),cool:vi.fn()}
  const panel=registerCommandPanel(()=>host,voice,rpc as any,()=>undefined,async()=>'ready',driver)
  cleanup=async()=>{
    panel.close()
    for (const bus of [ipcMain,screen,app,powerMonitor])bus.removeAllListeners()
    await rm(path,{recursive:true,force:true})
  }
  if(origin==='sidebar')ipcMain.emit('quick-command:toggle',host.event)
  else {
    if(process.platform!=='darwin')return
    shortcut(true)
  }
  await vi.waitFor(()=>expect(windows[1].isVisible()).toBe(true))
  const [,bubble,dismiss]=windows
  expect(bubble.isFocusable()).toBe(false)
  expect(dismiss.isFocusable()).toBe(false)
  expect(bubble.showInactive).toHaveBeenCalledOnce()
  if(origin==='sidebar')ipcMain.emit('quick-command:action',bubble.event,'mic')
  expect(voice.startCommand).toHaveBeenCalledOnce()
  host.focused=false
  const navigations=()=>host.webContents.send.mock.calls.filter(([name]:any)=>name==='quick-command:navigate')
  utter('打开奥德赛的笔记')
  await vi.waitFor(()=>expect(navigations()).toHaveLength(1))
  const [,id,target]=navigations()[0]
  expect(target).toBe('note')
  ipcMain.emit('quick-command:navigated',bubble.event,id,true)
  ipcMain.emit('quick-command:navigated',host.event,'other-id',true)
  expect(ipcMain.listenerCount('quick-command:navigated')).toBe(1)
  ipcMain.emit('quick-command:navigated',host.event,id,true)
  expect(ipcMain.listenerCount('quick-command:navigated')).toBe(0)
  await vi.waitFor(()=>expect(bubble.webContents.send.mock.calls.at(-1)[1]).toMatchObject({running:false,cloudResults:1,error:false}))
  if(origin==='sidebar'){
    utter('帮我查一下右侧当前是什么页签？')
    const observations=()=>host.webContents.send.mock.calls.filter(([name]:any)=>name==='quick-command:interface')
    await vi.waitFor(()=>expect(observations()).toHaveLength(1))
    const [,probe,request]=observations()[0]
    expect(request).toEqual({})
    const result={token:'test',surface:'note',facts:{tab:'右侧当前页签为工作'},fields:{}}
    ipcMain.emit('quick-command:interface-result',bubble.event,probe,result)
    ipcMain.emit('quick-command:interface-result',host.event,'wrong',result)
    expect(ipcMain.listenerCount('quick-command:interface-result')).toBe(1)
    ipcMain.emit('quick-command:interface-result',host.event,probe,result)
    expect(ipcMain.listenerCount('quick-command:interface-result')).toBe(0)
    await vi.waitFor(()=>expect(bubble.webContents.send.mock.calls.at(-1)[1]).toMatchObject({running:false,cloudResults:2,error:false,message:'右侧当前页签为工作'}))
    expect(navigations()).toHaveLength(1)
  }
  utter('打开奥德赛的表格')
  await vi.waitFor(()=>expect(navigations()).toHaveLength(2))
  ipcMain.emit('quick-command:takeover',host.event)
  expect(host.webContents.send).toHaveBeenCalledWith('quick-command:cancel-navigation',navigations()[1][1])
  ipcMain.emit('quick-command:navigated',host.event,navigations()[1][1],true)
  powerMonitor.emit('lock-screen')
  expect(bubble.destroyed && dismiss.destroyed).toBe(true)
  for(const surface of windows)for(const risky of [surface.focus,surface.moveTop,surface.restore,surface.show,surface.webContents.focus,surface.webContents.sendInputEvent,surface.setFocusable])
    expect(risky).not.toHaveBeenCalled()
  expect(rpc.mock.calls.map(([name])=>name)).toEqual(origin==='sidebar'?[]:['workspace.create'])
  if(origin==='sidebar')expect(driver.warm).not.toHaveBeenCalled()
  else expect(driver.warm).toHaveBeenCalled()
})

it.each(['manual-interruption','renderer-refusal','no-partial'])('drops pending speech, latent cloud results and an unfinished phrase at %s without losing the next utterance',async mode=>{
  const feed=new EventEmitter(),clear=vi.fn(),draw=vi.fn()
  let reject!:(error:Error)=>void,deliver!:(text:string)=>void
  const run=vi.fn(async(text:string,_signal:AbortSignal)=>{
    if(text==='打开笔记')return new Promise<string>((_,fail)=>{reject=fail})
    return '完成'
  })
  const voice={startCommand:vi.fn((req,send)=>{
    send({...req,type:'state',state:'listening'})
    feed.on('phrase',(text,read)=>send({...req,type:'utterance',text},read))
    feed.on('partial',text=>send({...req,type:'partial',text}))
    feed.on('finishing',()=>send({...req,type:'state',state:'transcribing'}))
    return {ok:true as const,source:'cloud' as const}
  }),cancel:vi.fn(),stop:vi.fn()}
  const controller=new CommandController(voice,{run,clearContext:clear,clientFocused:()=>true,dispose:vi.fn()},draw)
  try{
    controller.microphone()
    feed.emit('phrase','打开笔记',async()=>'打开笔记')
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    feed.emit('phrase','打开管理用量',async()=>'打开管理用量')
    feed.emit('phrase','新建空白表格',()=>new Promise<string>(resolve=>{deliver=resolve}))
    await vi.waitFor(()=>expect(deliver).toBeDefined())
    if(mode==='no-partial')feed.emit('finishing')
    else feed.emit('partial','打开会话')
    if(mode!=='renderer-refusal'){
      controller.takeOver()
      reject(Error('old server reply'))
    }else reject(new ManualTakeover())
    await vi.waitFor(()=>expect(clear).toHaveBeenCalled())
    expect(run.mock.calls[0]![1].aborted).toBe(true)
    deliver('新建空白表格')
    const stale=Object.assign(vi.fn(async()=>'打开会话搜索'),{discard:vi.fn()})
    feed.emit('phrase','打开会话搜索',stale)
    expect(stale.discard).toHaveBeenCalledOnce()
    expect(stale).not.toHaveBeenCalled()
    feed.emit('phrase','打开插件中心',async()=>'打开插件中心')
    await vi.waitFor(()=>expect(run.mock.calls.map(([text])=>text)).toEqual(['打开笔记','打开插件中心']))
    expect(draw.mock.calls.at(-1)?.[0]).toMatchObject({running:false,error:false,speech:'listening',message:'完成'})
    expect(voice.startCommand).toHaveBeenCalledOnce()
    expect(voice.cancel).not.toHaveBeenCalled()
  }finally{controller.dispose()}
})

it('accepts late answers only for a read-only inspection of the same active document', async()=>{
  vi.useFakeTimers()
  const feed=new EventEmitter(),run=vi.fn(async(text:string)=>text)
  const voice={startCommand:vi.fn((req,send)=>{
    send({...req,type:'state',state:'listening'})
    feed.on('phrase',(text,read)=>send({...req,type:'utterance',text},read))
    return {ok:true as const,source:'cloud' as const}
  }),stop:vi.fn(),cancel:vi.fn()}
  const binding={mode:'presentation',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const workspace={current:()=>binding,run:vi.fn(async()=> '已核对')}
  const controller=new CommandController(voice,{clientFocused:()=>true,run,dispose:vi.fn()},vi.fn(),undefined,undefined,undefined,workspace)
  try{
    controller.microphone()
    const words='帮我检查第三页的标题和正文是否重叠'
    for(const reply of [words,'打开表格','把标题改成新的名字']){
      feed.emit('phrase',words,()=>new Promise(resolve=>setTimeout(()=>resolve(reply),3600)))
      await vi.advanceTimersByTimeAsync(3800)
    }
    expect(workspace.run).toHaveBeenCalledTimes(1)
    expect(workspace.run).toHaveBeenCalledWith(expect.objectContaining({readOnly:true,text:words}),expect.anything(),expect.anything())
    expect(run).not.toHaveBeenCalled()
  }finally{controller.dispose();vi.useRealTimers()}
})

it('skips a stale cloud turn and dependent picks but preserves the next independent request', async()=>{
  vi.useFakeTimers()
  const feed=new EventEmitter(),clear=vi.fn(),run=vi.fn(async(text:string)=>text)
  const voice={startCommand:vi.fn((req,send)=>{
    send({...req,type:'state',state:'listening'})
    feed.on('phrase',(text,read)=>send({...req,type:'utterance',text},read))
    return {ok:true as const, source:'cloud' as const}
  }),stop:vi.fn(),cancel:vi.fn()}
  const controller=new CommandController(voice,{clientFocused:()=>true,clearContext:clear,run,dispose:vi.fn()},vi.fn())
  let respond!:(text:string)=>void, first!:AbortSignal
  try {
    controller.microphone()
    feed.emit('phrase','打开会话搜索',(signal:AbortSignal)=>new Promise(resolve=>{first=signal;respond=resolve}))
    await vi.advanceTimersByTimeAsync(1100)
    feed.emit('phrase','打开第二项',async()=>'打开第二项')
    await vi.advanceTimersByTimeAsync(1100)
    feed.emit('phrase','调出知识库',async()=>'调出知识库')
    await vi.advanceTimersByTimeAsync(810)
    expect(first.aborted).toBe(true)
    expect(clear).toHaveBeenCalled()
    expect(run.mock.calls.map(([text])=>text)).toEqual(['调出知识库'])
    respond('打开会话搜索')
    await vi.advanceTimersByTimeAsync(5000)
    expect(run).toHaveBeenCalledTimes(1)
  } finally {controller.dispose();vi.useRealTimers()}
})

it('bounds a short voice follow-up to the same spoken subject, lifetime and workbook',async()=>{
  vi.useFakeTimers()
  const feed=new EventEmitter(),run=vi.fn(async(text:string)=>text)
  const voice={startCommand:vi.fn((req,send)=>{
    send({...req,type:'state',state:'listening'})
    feed.on('phrase',(text,read)=>send({...req,type:'utterance',text},read))
    return {ok:true as const,source:'cloud' as const}
  }),stop:vi.fn(),cancel:vi.fn()}
  let binding={mode:'spreadsheet',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const workspace={current:()=>binding,run:vi.fn(async()=> '已核对')}
  const controller=new CommandController(voice,{clientFocused:()=>true,run,dispose:vi.fn()},vi.fn(),undefined,undefined,undefined,workspace)
  try{
    controller.microphone()
    const ask=async(text:string,cloud=text)=>{
      const audio=vi.fn(async()=>cloud)
      feed.emit('phrase',text,audio)
      await vi.advanceTimersByTimeAsync(1800)
      return audio
    }
    const question='哪个车间库存最高还有多少件'
    expect(await ask(question)).not.toHaveBeenCalled()
    const opening='给我在右边新加一列，叫库存，用公式算每个车间的产出减去报废。'
    await ask(opening)
    await ask(question,'哪个车间库存最高？还有多少件？')
    expect(workspace.run).toHaveBeenCalledTimes(2)
    expect(workspace.run).toHaveBeenLastCalledWith(expect.objectContaining({readOnly:true,binding}),expect.anything(),expect.anything())
    expect(await ask('哪个货架余量最低还有几件')).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30001)
    expect(await ask(question)).not.toHaveBeenCalled()
    await ask(opening)
    binding={...binding,generation:'different'}
    expect(await ask(question)).not.toHaveBeenCalled()
    expect(workspace.run).toHaveBeenCalledTimes(3)
    const ranked='刚才算的静利润最低的组叫什么，剩下几元？'
    expect(await ask(ranked)).not.toHaveBeenCalled()
    await ask('右边加一列叫净利润用公式算每组收入减去支出')
    await ask(ranked,ranked.replace('静','净'))
    expect(workspace.run).toHaveBeenLastCalledWith(expect.objectContaining({local:ranked,readOnly:true,binding}),expect.anything(),expect.anything())
    const protectedRead='这几个组的收入合计有多少元？先别改数据。'
    await ask(protectedRead)
    expect(workspace.run).toHaveBeenLastCalledWith(expect.objectContaining({text:protectedRead,binding}),expect.anything(),expect.anything())
    expect(await ask(protectedRead+'然后发给群')).not.toHaveBeenCalled()

    const confirmed='在表的右侧再添一列余量，拿库存减掉损耗，每一行都要有公式。'
    const heard=confirmed.replace('再添','在天').replaceAll('，','')
    expect(await ask(heard,confirmed)).toHaveBeenCalled()
    expect(workspace.run).toHaveBeenLastCalledWith(expect.objectContaining({text:confirmed,local:heard,binding,readOnly:false}),expect.anything(),expect.anything())
    const count=workspace.run.mock.calls.length
    await ask(heard.replace('每一行','每一列'),confirmed)
    await ask(heard.replace('在天','别添'),confirmed)
    await ask(heard.replace('在天','随便'),confirmed)
    await ask(heard.replace('库存','销量'),confirmed)
    expect(workspace.run).toHaveBeenCalledTimes(count)
    expect(run).not.toHaveBeenCalled()
  }finally{controller.dispose();vi.useRealTimers()}
})
