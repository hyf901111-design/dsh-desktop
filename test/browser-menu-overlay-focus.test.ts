import {EventEmitter} from 'node:events'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
const mock=vi.hoisted(()=>({popups:[] as any[],views:[] as any[],listeners:new Map<string,Function>(),actions:[] as any[],holdReady:false,cursor:{x:350,y:175}}))
vi.mock('electron',()=>{
 const makeContents=()=>{const wc=Object.assign(new EventEmitter(),{mainFrame:{},isDestroyed:()=>false,isFocused:()=>false,focus:vi.fn(),close:vi.fn(),setWindowOpenHandler:vi.fn(),setZoomFactor:vi.fn(),setBackgroundThrottling:vi.fn(),session:{webRequest:{onHeadersReceived:vi.fn()},setPermissionRequestHandler:vi.fn(),setPermissionCheckHandler:vi.fn()},send:vi.fn((channel:string,value:any)=>{queueMicrotask(()=>{if(channel==='browser-app:menu-state')mock.listeners.get('browser-app:menu-action')?.({sender:wc,senderFrame:wc.mainFrame},{kind:'painted',id:value.id,revision:value.revision,_request:value._request});if(channel==='browser-app:menu-clear')mock.listeners.get('browser-app:menu-action')?.({sender:wc,senderFrame:wc.mainFrame},{kind:'cleared',_clear:value._clear})})}),loadURL:vi.fn(async()=>{if(!mock.holdReady)queueMicrotask(()=>mock.listeners.get('browser-app:menu-action')?.({sender:wc,senderFrame:wc.mainFrame},{kind:'ready'}))})});return wc}
 return{screen:{getCursorScreenPoint:()=>mock.cursor},ipcMain:{on:(name:string,fn:Function)=>mock.listeners.set(name,fn),removeListener:(name:string)=>mock.listeners.delete(name)},BrowserWindow:class extends EventEmitter{
  contentView={setBorderRadius:vi.fn()};webContents=makeContents();visible=false;options:any;bounds:any;getContentBounds=()=>this.bounds;constructor(options:any){super();this.options=options;mock.popups.push(this)}isDestroyed=()=>false;isVisible=()=>this.visible;isFocused=()=>false;setIgnoreMouseEvents=vi.fn();setVibrancy=vi.fn();setBounds=vi.fn((bounds:any)=>{this.bounds=bounds});showInactive=()=>{this.visible=true};hide=()=>{this.visible=false};destroy=vi.fn();focus=vi.fn();moveTop=vi.fn()
 },WebContentsView:class{webContents=makeContents();visible=false;constructor(){mock.views.push(this)}setBackgroundColor=vi.fn();setVisible=(value:boolean)=>{this.visible=value};getVisible=()=>this.visible;setBounds=vi.fn()}}
})
import {createBrowserMenuOverlay} from '../src/main/browser/menu-overlay'
const dispose:(()=>void)[]=[]
beforeEach(()=>{mock.popups=[];mock.views=[];mock.listeners.clear();mock.actions=[];mock.holdReady=false;mock.cursor={x:350,y:175}})
afterEach(()=>{for(const close of dispose.splice(0))close();vi.useRealTimers()})
function fixture(){const parent=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:{getURL:()=> 'http://127.0.0.1:59560/'},getContentBounds:()=>({x:100,y:50,width:900,height:700}),contentView:{addChildView:vi.fn(),removeChildView:vi.fn()}}),overlay=createBrowserMenuOverlay('/menu.cjs',()=>parent as any,value=>mock.actions.push(value));dispose.push(overlay.dispose);return{parent,overlay}}
const state=(patch:any={})=>({id:'material-A',revision:1,material:'menu' as const,html:'<section role="menu" data-native-menu-root><button data-native-control="one" data-native-clickable>打开</button></section>',bounds:{x:200,y:100,width:240,height:120},zoom:1,...patch})
it('forwards pointer movement to the shown non-key popup at its current zoom without taking focus',async()=>{const f=fixture();await f.overlay.show(state({zoom:1.25}));const popup=mock.popups[0];popup.webContents.emit('before-mouse-event',{}, {type:'mouseMove',x:50,y:25});expect(popup.webContents.send).toHaveBeenCalledWith('browser-app:menu-pointer',expect.objectContaining({id:'material-A',revision:1,x:40,y:20}));expect(popup.focus).not.toHaveBeenCalled();popup.webContents.send.mockClear();f.overlay.hide();popup.webContents.emit('before-mouse-event',{}, {type:'mouseMove',x:50,y:25});expect(popup.webContents.send.mock.calls.some(([channel]:any)=>channel==='browser-app:menu-pointer')).toBe(false)})
it('paints a non-key material popup and never focuses either native window or WebContents',async()=>{
 const f=fixture();expect(await f.overlay.show(state())).toBe(true);const popup=mock.popups[0];expect(popup.options).toMatchObject({parent:f.parent,focusable:false,acceptFirstMouse:true,transparent:true,hasShadow:true});expect(popup.visible).toBe(true);expect(popup.focus).not.toHaveBeenCalled();expect(popup.webContents.focus).not.toHaveBeenCalled();expect(f.overlay.isFocused()).toBe(false)
 f.overlay.raise();f.overlay.hide();expect(popup.focus).not.toHaveBeenCalled();expect(popup.webContents.focus).not.toHaveBeenCalled();expect(popup.visible).toBe(false);expect(mock.actions).toEqual([])
})
it('forwards only finite unmodified menu keys with the current scope and never asks the OS to focus',async()=>{
 const f=fixture();await f.overlay.show(state());const popup=mock.popups[0],key=(f.overlay as any).key
 expect(key).toBeTypeOf('function');for(const input of [{type:'keyDown',key:'ArrowDown'},{type:'keyDown',key:'Tab',shift:true},{type:'keyDown',key:' '},{type:'keyDown',key:'Escape'}])expect(key(input)).toBe(true)
 const forwarded=popup.webContents.send.mock.calls.filter(([name]:any)=>name==='browser-app:menu-key').map(([,value]:any)=>value);expect(forwarded).toHaveLength(4);expect(forwarded[0]).toMatchObject({id:'material-A',revision:1,_request:expect.any(Number),key:'ArrowDown'});expect(forwarded[1]).toMatchObject({shiftKey:true});expect(forwarded[2].key).toBe(' ')
 expect(key({type:'keyUp',key:'ArrowDown'})).toBe(true);expect(popup.webContents.send.mock.calls.filter(([name]:any)=>name==='browser-app:menu-key')).toHaveLength(4)
 for(const input of [{type:'keyDown',key:'q'},{type:'keyDown',key:'ArrowDown',meta:true},{type:'keyDown',key:'Enter',control:true},{type:'keyDown',key:'Enter',isComposing:true},{type:'char',key:'Enter'}])expect(key(input)).toBe(false)
 expect(popup.webContents.focus).not.toHaveBeenCalled();f.overlay.hide();expect(key({type:'keyDown',key:'ArrowDown'})).toBe(false)
})
it('retains current sender and request validation for pointer actions from the non-key popup',async()=>{
 const f=fixture();await f.overlay.show(state());const popup=mock.popups[0],wire=popup.webContents.send.mock.calls.find(([name]:any)=>name==='browser-app:menu-state')[1],emit=(patch:any,sender=popup.webContents)=>mock.listeners.get('browser-app:menu-action')!({sender,senderFrame:popup.webContents.mainFrame},{...wire,kind:'click',controlId:'one',...patch})
 emit({id:'old'});emit({_request:wire._request-1});emit({},{});expect(mock.actions).toEqual([]);emit({});expect(mock.actions).toEqual([{id:'material-A',revision:1,kind:'click',controlId:'one'}]);expect(popup.focus).not.toHaveBeenCalled()
})
it('keeps text controls on the existing focusable WCV path instead of a non-key material popup',async()=>{
 const f=fixture();await f.overlay.show(state({html:'<section role="menu"><input data-native-control="query" value="草稿"></section>'}));expect(mock.popups).toHaveLength(0);expect(mock.views).toHaveLength(1);expect(mock.views[0].webContents.focus).toHaveBeenCalledTimes(1);expect((f.overlay as any).key({type:'keyDown',key:'ArrowDown'})).toBe(false)
})
it('cancels a warming material request on Escape so its late ready acknowledgement cannot present it',async()=>{
 mock.holdReady=true;const f=fixture(),pending=f.overlay.show(state());expect((f.overlay as any).key({type:'keyDown',key:'Escape'})).toBe(true);expect(mock.actions).toEqual([{id:'material-A',revision:1,kind:'dismiss'}]);const popup=mock.popups[0];mock.listeners.get('browser-app:menu-action')!({sender:popup.webContents,senderFrame:popup.webContents.mainFrame},{kind:'ready'});expect(await pending).toBe(false);expect(popup.visible).toBe(false);expect(popup.webContents.send.mock.calls.some(([name]:any)=>name==='browser-app:menu-state')).toBe(false)
})
it('dismisses a material menu when the parent really loses key focus and never activates the app again',async()=>{
 const f=fixture();await f.overlay.show(state());f.parent.emit('blur');expect(f.overlay.isShown()).toBe(false);expect(mock.actions).toEqual([{id:'material-A',revision:1,kind:'dismiss'}]);expect(mock.popups[0].focus).not.toHaveBeenCalled();expect(mock.popups[0].webContents.focus).not.toHaveBeenCalled();f.overlay.dispose();expect(f.parent.listenerCount('blur')).toBe(0)
})

it('updates hover from the system cursor even when a non-key popup emits no mouse events and stops at hide',async()=>{mock.cursor={x:20,y:20};const f=fixture();await f.overlay.show(state({zoom:1.25}));const popup=mock.popups[0];popup.webContents.send.mockClear();mock.cursor={x:350,y:175};await vi.waitFor(()=>expect(popup.webContents.send).toHaveBeenCalledWith('browser-app:menu-pointer',expect.objectContaining({x:40,y:20})));mock.cursor={x:50,y:50};await vi.waitFor(()=>expect(popup.webContents.send).toHaveBeenCalledWith('browser-app:menu-pointer',expect.objectContaining({x:-1,y:-1})));f.overlay.hide();popup.webContents.send.mockClear();mock.cursor={x:400,y:200};await new Promise(resolve=>setTimeout(resolve,90));expect(popup.webContents.send.mock.calls.some(([channel]:any)=>channel==='browser-app:menu-pointer')).toBe(false);expect(popup.focus).not.toHaveBeenCalled()})

it('scales the Home switcher mask and clears it when the material popup is reused for another menu',async()=>{
 const {overlay}=fixture()
 await overlay.show(state({switcherAnchor:{x:-44,y:20,width:32,height:32},zoom:1.5}))
 const mask=mock.popups[0].contentView.setBorderRadius
 expect(mask).toHaveBeenLastCalledWith(18)
 await overlay.show(state({id:'ordinary-menu'}))
 expect(mock.popups).toHaveLength(1)
 expect(mask).toHaveBeenLastCalledWith(0)
})

it('revokes center actions immediately but keeps its native view until the final frame',async()=>{
 const {overlay}=fixture()
 await overlay.show(state({material:undefined,notificationCenter:true}))
 const view=mock.views[0],wc=view.webContents
 const wire=wc.send.mock.calls.find(([name]:any)=>name==='browser-app:menu-state')[1]
 overlay.hide('dismiss')
 expect(overlay.isShown()).toBe(false)
 expect(view.visible).toBe(true)
 expect(wc.send).toHaveBeenLastCalledWith('browser-app:menu-clear',expect.objectContaining({fade:true}))
 mock.listeners.get('browser-app:menu-action')!({sender:wc,senderFrame:wc.mainFrame},{...wire,kind:'click',controlId:'one'})
 expect(mock.actions).toEqual([])
 await overlay.show(state({id:'next',material:undefined}))
 expect(view.visible).toBe(true)
 expect(overlay.isShown()).toBe(true)
})

it.each([
 {notificationCenter:true,reducedMotion:true,reason:'dismiss' as const},
 {notificationCenter:true,reducedMotion:false,reason:undefined},
 {notificationCenter:false,reducedMotion:false,reason:'dismiss' as const},
])('immediately hides other menus, reduced motion and forced clears %o',async({notificationCenter,reducedMotion,reason})=>{
 const {overlay}=fixture()
 await overlay.show(state({material:undefined,notificationCenter,reducedMotion}))
 overlay.hide(reason)
 expect(mock.views[0].visible).toBe(false)
 expect(mock.views[0].webContents.send).toHaveBeenLastCalledWith('browser-app:menu-clear',expect.objectContaining({fade:false}))
})
