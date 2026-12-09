import {expect,it,vi} from 'vitest'
const electron = vi.hoisted(() => ({
 views: [] as any[],
 openExternal: vi.fn(async (_url: string) => {}),
 partition: vi.fn(() => ({
  setPermissionRequestHandler: vi.fn(),
  setPermissionCheckHandler: vi.fn(),
  on: vi.fn()
 }))
}))
vi.mock('electron',()=>({
 app:{isPackaged:false,getAppPath:()=>'/fixture'},
 session: {fromPartition: electron.partition},
 shell: {openExternal: electron.openExternal},
 WebContentsView: class {
  visible = false
  webContents = {
   mainFrame: {frames: []},
   isDestroyed: () => false,
   close: vi.fn(),
   loadURL: vi.fn(async () => {}),
   executeJavaScript: vi.fn(async () => {}),
   setAudioMuted: vi.fn(),
   on: vi.fn(),
   setWindowOpenHandler: vi.fn()
  }
  constructor(public options: unknown) { electron.views.push(this) }
  setBounds = vi.fn()
  setVisible(visible: boolean) { this.visible = visible }
 }
}))
import {ResearchLinkFrameRegistry} from '../src/main/state/research-link-frame'
import {registerResearchYoutubeNative,youtubeNativeBounds} from '../src/main/state/research-youtube-native'

function fixture(platform = 'darwin'){
 const handlers=new Map<string,Function>(), registry=new ResearchLinkFrameRegistry(),mainFrame={processId:1,routingId:2}
 const win:any={isDestroyed:()=>false,isVisible:()=>true,isFocused:()=>true,isMinimized:()=>false,getNativeWindowHandle:()=>Buffer.alloc(8),getContentSize:()=>[1000,800],webContents:{mainFrame,on:vi.fn(),getZoomFactor:()=>1},contentView:{addChildView:vi.fn(),removeChildView:vi.fn()},once:vi.fn(),on:vi.fn()}
 const driver={mount:vi.fn(),place:vi.fn(),state:vi.fn(()=>({loading:false,error:'',image:'',imageRevision:0,loginStatus:'idle'})),login:vi.fn(),reload:vi.fn(),release:vi.fn()}
 const service=registerResearchYoutubeNative({ipcMain:{removeHandler:()=>{},handle:(n:string,f:Function)=>handlers.set(n,f)} as any,getMainWindow:()=>win,registry,driver:platform==='darwin'?driver:undefined,platform,appId:'com.evanarts.sherlock'})
 const event={sender:win.webContents,senderFrame:mainFrame},identity={sessionId:'s',nodeId:'n'},url='https://www.youtube.com/embed/M7lc1UVf-VE?autoplay=0&controls=1&playsinline=1&start=90'
 const call=async(name:string,value:any,source=event)=>handlers.get('research:youtube-native:'+name)!(source,value)
 return {call,registry,driver,win,event,identity,url,service}
}
it('accepts only registered official players from the trusted main frame and never accepts a login URL',async()=>{
 const f=fixture(),update={...f.identity,url:f.url,bounds:{x:100,y:100,width:480,height:270},active:true,reloadToken:0}
 await expect(f.call('update',update)).rejects.toThrow('not authorized')
 f.registry.authorize({...f.identity,url:f.url})
 await expect(f.call('update',update,{...f.event,senderFrame:{processId:3,routingId:4}})).rejects.toThrow()
 await f.call('update',update)
 expect(f.driver.mount).toHaveBeenCalledWith(expect.any(Buffer),JSON.stringify(['s','n']),f.url,'https://com.evanarts.sherlock/')
 expect(f.driver.place).toHaveBeenLastCalledWith(JSON.stringify(['s','n']),100,100,480,270,true)
 f.registry.authorize({...f.identity,url:'https://accounts.google.com/ServiceLogin'})
 await expect(f.call('update',{...update,url:'https://accounts.google.com/ServiceLogin'})).rejects.toThrow('not authorized')
 expect(f.driver.release).toHaveBeenCalledWith(JSON.stringify(['s','n']))
})

it('mounts an isolated official YouTube view on Linux and pauses it when hidden',async()=>{
 const {call,registry,identity,url,win,service}=fixture('linux')
 expect(await call('available',undefined)).toEqual({available:true,loginMode:'browser'})
 registry.authorize({...identity,url})
 const layout={...identity,url,bounds:{x:100,y:100,width:480,height:270},active:true,reloadToken:0}
 await call('update',layout)
 const view=electron.views.at(-1)
 const wc=view.webContents
 expect(win.contentView.addChildView).toHaveBeenCalledWith(view)
 expect(electron.partition).toHaveBeenCalledWith('research-youtube-player')
 expect(view.options.webPreferences).toMatchObject({contextIsolation:true,sandbox:true,webSecurity:true,nodeIntegration:false,autoplayPolicy:'document-user-activation-required'})
 const [document,options]=wc.loadURL.mock.lastCall
 expect(options.baseURLForDataURL).toBe('https://com.evanarts.sherlock/')
 expect(decodeURIComponent(document)).toContain('autoplay=0&amp;controls=1&amp;playsinline=1&amp;start=90')
 expect(decodeURIComponent(document)).toContain('pauseVideo()')
 const fire=(name:string,...args:unknown[])=>wc.on.mock.calls.find(([event]:[string])=>event===name)?.[1](...args)
 fire('page-title-updated',{},'sherlock-youtube:ready')
 await call('update',layout)
 expect(view.visible).toBe(true)
 fire('enter-html-full-screen')
 expect(view.setBounds).toHaveBeenLastCalledWith({x:0,y:0,width:1000,height:800})
 await call('update',layout)
 expect(view.setBounds).toHaveBeenLastCalledWith({x:0,y:0,width:1000,height:800})
 fire('leave-html-full-screen')
 expect(view.setBounds).toHaveBeenLastCalledWith(layout.bounds)
 await call('hide',identity)
 expect(view.visible).toBe(false)
 expect(wc.executeJavaScript).toHaveBeenLastCalledWith('window.sherlockYoutubeSetActive?.(false)')
 win.isFocused=()=>false
 await call('update',layout)
 expect(view.visible).toBe(false)
 service.release(identity)
 expect(win.contentView.removeChildView).toHaveBeenCalledWith(view)
 expect(wc.close).toHaveBeenCalledTimes(1)
})

it('opens Linux sign-in and watching in the system browser for the authorized video only',async()=>{
 const {call,registry,identity,url}=fixture('linux')
 electron.openExternal.mockClear()
 await expect(call('login',identity)).rejects.toThrow('not authorized')
 registry.authorize({...identity,url})
 // The official browser fallback also works before the embedded view is ready.
 await expect(call('watch',identity)).resolves.toEqual({opened:true})
 expect(electron.openExternal).toHaveBeenLastCalledWith('https://www.youtube.com/watch?v=M7lc1UVf-VE&t=90s')
 electron.openExternal.mockClear()
 const layout={...identity,url,bounds:{x:100,y:100,width:480,height:270},active:true,reloadToken:0}
 await call('update',layout)
 const wc=electron.views.at(-1).webContents
 const event={url:'https://accounts.google.com/ServiceLogin',frame:{parent:wc.mainFrame},isMainFrame:false,preventDefault:vi.fn()}
 wc.on.mock.calls.find(([name]:[string])=>name==='will-frame-navigate')[1](event)
 expect(event.preventDefault).toHaveBeenCalledOnce()
 expect(electron.openExternal).not.toHaveBeenCalled()
 await expect(call('login',identity)).resolves.toEqual({opened:true})
 const login=new URL(electron.openExternal.mock.lastCall![0])
 const resume=new URL(login.searchParams.get('continue')!)
 expect(login.hostname).toBe('accounts.google.com')
 expect(resume.searchParams.get('next')).toBe('/watch?v=M7lc1UVf-VE&t=90s')
 expect((await call('status',identity)).loginStatus).toBe('idle')
})
it('keeps the player across view changes, scopes login to that player, and releases on removal',async()=>{
 const f=fixture(),update={...f.identity,url:f.url,bounds:{x:100,y:100,width:480,height:270},active:true,reloadToken:0}
 f.registry.authorize({...f.identity,url:f.url});await f.call('update',update)
 await f.call('update',{...update,active:false});expect(f.driver.mount).toHaveBeenCalledTimes(1)
 await f.call('login',f.identity);expect(f.driver.login).toHaveBeenCalledWith(JSON.stringify(['s','n']))
 await f.call('update',{...update,reloadToken:1});await f.call('update',{...update,reloadToken:1});expect(f.driver.reload).toHaveBeenCalledTimes(1)
 f.service.release(f.identity);expect(f.driver.release).toHaveBeenCalledWith(JSON.stringify(['s','n']))
 await expect(f.call('login',f.identity)).rejects.toThrow()
})
it('hides out-of-window and undersized player surfaces and rejects malformed rectangles',async()=>{
 const f=fixture();f.registry.authorize({...f.identity,url:f.url})
 await f.call('update',{...f.identity,url:f.url,bounds:{x:900,y:100,width:480,height:270},active:true,reloadToken:0})
 expect(f.driver.place.mock.calls.at(-1)?.at(-1)).toBe(false)
 await f.call('update',{...f.identity,url:f.url,bounds:{x:100,y:100,width:150,height:150},active:true,reloadToken:0})
 expect(f.driver.place.mock.calls.at(-1)?.at(-1)).toBe(false)
 expect(()=>youtubeNativeBounds({x:0,y:0,width:Infinity,height:200},1)).toThrow()
 expect(()=>youtubeNativeBounds({x:0,y:0,width:480,height:270},NaN)).toThrow()
})
it('reads login progress without moving the player and rejects revoked or untrusted status requests',async()=>{
 const f=fixture();f.registry.authorize({...f.identity,url:f.url})
 await f.call('update',{...f.identity,url:f.url,bounds:{x:100,y:100,width:480,height:270},active:true,reloadToken:0})
 f.driver.place.mockClear();f.driver.mount.mockClear()
 expect(await f.call('status',f.identity)).toEqual({loading:false,error:'',loginStatus:'idle',loginTrace:''})
 expect(f.driver.place).not.toHaveBeenCalled();expect(f.driver.mount).not.toHaveBeenCalled()
 await expect(f.call('status',f.identity,{...f.event,senderFrame:{processId:3,routingId:4}})).rejects.toThrow()
 f.registry.release(f.identity)
 await expect(f.call('status',f.identity)).rejects.toThrow('not authorized')
})
