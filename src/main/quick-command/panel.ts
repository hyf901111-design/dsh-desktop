import { app, BrowserWindow, globalShortcut, ipcMain, powerMonitor, screen, type Input } from 'electron'
import { createRequire } from 'node:module'
import { monitorWindow } from '../computer/capture-stream'
import type { InspectBrowser } from './target'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import type { ResearchVoiceController } from '../state/research-voice'
import { isTrustedMainWindowEvent, registerTrustedMainWindowHandler } from '../ipc-trust'
import type { Rpc } from '../scheduled/task-runner'
import { CommandController, ManualTakeover, type PlanNavigation } from './controller'
import type { GameTarget } from './game'
import { CommandExecution, type RefreshModels } from './execution'
import { ClientInterface } from './client-interface'
import { watchCommandBrake } from './client-brake'
import { ClientLive } from './client-live'
import type { ScenePulse } from '../../shared/command-live'
import type { InterfaceSnapshot } from '../../shared/command-interface'
import { WorkspaceRunner, type EditorPosition } from './workspace'
import type { WorkHost } from './workspace-host'
import html from './panel.html?raw'
import replyHtml from './reply.html?raw'
import { createReplyOverlay, replyBounds } from './reply-overlay'
import closeHtml from './close.html?raw'
import mark from '../../shared/command-mark.svg?raw'
import { commandBounds, overCommand, rowHeight, closeSize, overlap } from './placement'

export function registerCommandPanel(main: () => BrowserWindow | undefined, voice: ResearchVoiceController,
  rpc: Rpc, owner: () => string | undefined, refreshModels: RefreshModels, driver: {warm():void; cool():void},
  planNavigation?: PlanNavigation, work?:WorkHost) {
  let active: { window: BrowserWindow; controller: CommandController; execution: CommandExecution; dispose(): void } | undefined
  function close() { active?.dispose() }

  let locked = false
  let focusedGame:string|undefined
  ipcMain.on('quick-command:takeover', event => {
    const host=main()
    if (active && host && isTrustedMainWindowEvent(event,host)) active.controller.takeOver()
  })
  ipcMain.on('quick-command:game-focus',(event,id:unknown)=>{
    const host=main()
    if (host && isTrustedMainWindowEvent(event,host))
      focusedGame=typeof id==='string' && /^[a-f0-9-]{36}$/.test(id) ? id : undefined
  })
  ipcMain.on('quick-command:game-rejected',(event,id:unknown)=>{
    const host=main()
    if (host && focusedGame && id===focusedGame && isTrustedMainWindowEvent(event,host))
      active?.controller.gameRejected()
  })
  const bound = process.platform === 'darwin' && voice.bindCommandKey(down => {
    if (locked) return
    if (active) active.controller.key(down)
    else if (down) show(true)
  })
  registerTrustedMainWindowHandler(ipcMain, 'quick-command:toggle', main, () => active ? close() : show(false))
  function show(listen: boolean) {
    const parent = main()
    if (!parent || parent.isDestroyed() || parent.webContents.isDestroyed() || (!listen && !parent.isFocused())) return
    const contents = parent.webContents
    const host = parent
    const openedFromClient = parent.isFocused()
    if(!openedFromClient)driver.warm()
    let anchor: ReturnType<typeof commandBounds> | undefined
    let location = ''
    const placement = () => {
      const host = parent.getBounds()
      const display = screen.getDisplayNearestPoint({
        x:host.x+Math.floor(host.width/2), y:host.y+Math.floor(host.height/2)
      })
      const {x,y,width,height} = display.workArea
      const key = [display.id,x,y,width,height].join('/')
      if (!anchor || key!==location) {
        anchor=commandBounds(display,screen.getCursorScreenPoint())
        location=key
      }
      return anchor
    }
    const {width,x,y} = placement()
    const webPreferences = { preload:join(import.meta.dirname, '../preload/quick-command.cjs'),
      sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, spellcheck:false }
    const window = new BrowserWindow({
      width, height:rowHeight, x, y,
      title:'Siren beta', frame:false, show:false, transparent:true, resizable:false, acceptFirstMouse:true,
      focusable:false,
      minimizable:false, maximizable:false, fullscreenable:false, hasShadow:true, skipTaskbar:true, backgroundColor:'#00000000',
      ...(process.platform === 'darwin' ? {type:'panel', enableLargerThanScreen:true, vibrancy:'menu', visualEffectState:'active', roundedCorners:true} : {}),
      webPreferences
    })
    // Float over the native material without clipping the circle or taking keyboard focus.
    const dismiss = new BrowserWindow({
      parent:window, width:closeSize, height:closeSize, x:x-overlap, y:y-overlap, show:false,
      frame:false, transparent:true, backgroundColor:'#00000000', hasShadow:false,
      roundedCorners:false, enableLargerThanScreen:true, focusable:false, acceptFirstMouse:true, movable:false,
      minimizable:false, maximizable:false, fullscreenable:false, resizable:false, skipTaskbar:true,
      webPreferences
    })
    function alignDismiss() {
      if (window.isDestroyed() || dismiss.isDestroyed()) return
      const rect = window.getBounds()
      dismiss.setPosition(rect.x - overlap, rect.y - overlap, false)
    }
    // Native window placement can be constrained to the old display while
    // showing a panel, particularly when displays have different scale factors.
    let reposition: ReturnType<typeof setTimeout> | undefined
    let hoverCheck: ReturnType<typeof setTimeout> | undefined
    function checkHover() {
      clearTimeout(hoverCheck)
      hoverCheck = undefined
      if (window.isDestroyed() || dismiss.isDestroyed() || !window.isVisible()) return
      const visible = dismiss.isVisible()
      if (!overCommand(window.getBounds(), screen.getCursorScreenPoint(), visible)) {
        if (visible) dismiss.hide()
        return
      }
      if (!visible) {
        alignDismiss()
        dismiss.showInactive()
      }
      // The non-key child may consume mouse-leave events. Only monitor the
      // pointer during a hover, including the small overhang above the capsule.
      hoverCheck = setTimeout(checkHover, 100)
    }
    window.webContents.on('before-mouse-event', (_, input) => {
      if (!hoverCheck && (input.type === 'mouseMove' || input.type === 'mouseEnter')) checkHover()
    })
    function place() {
      if (active?.window !== window || parent?.isDestroyed() || window.isDestroyed()) return
      const target = placement()
      const current = window.getBounds()
      if (current.x !== target.x || current.y !== target.y || current.width !== target.width)
        window.setBounds({...target, height:current.height}, false)
      alignDismiss()
      checkHover()
    }
    function schedulePlacement() {
      clearTimeout(reposition)
      reposition = setTimeout(place, 100)
    }
    function follow(emitter: NodeJS.EventEmitter, ...events: string[]) {
      for (const event of events) emitter.on(event, schedulePlacement)
      return () => { for (const event of events) emitter.off(event, schedulePlacement) }
    }
    const unfollowHost = follow(parent,'move','resize','restore','enter-full-screen','leave-full-screen')
    const unfollowDisplays = follow(screen,'display-added','display-removed','display-metrics-changed')
    if (process.platform !== 'darwin') window.on('move', alignDismiss)
    window.on('resize', alignDismiss)
    for (const surface of [window, dismiss]) {
      surface.setAlwaysOnTop(true, 'floating')
      surface.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen:true, skipTransformProcessType:true})
      surface.webContents.setWindowOpenHandler(() => ({action:'deny'}))
      surface.webContents.on('will-navigate', event => event.preventDefault())
    }
    const path = join(app.getPath('userData'), 'quick-commands', createHash('sha256').update(owner() || 'local').digest('hex'))
    const inspect: InspectBrowser | undefined = process.platform !== 'darwin' ? undefined : async options => {
      const native = join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(),'build'), 'native','computer-launch.node')
      return createRequire(import.meta.url)(native).browserTarget(options)
    }
    const foreground = () => !host.isDestroyed() && (host.isFocused() ||
      openedFromClient && !window.isDestroyed() && window.isFocused())
    const execution = new CommandExecution(rpc, path, refreshModels, async ({url,bundle},signal) => {
      signal.throwIfAborted()
      if (process.platform !== 'darwin') throw Error('此平台不支持在后台打开外部浏览器')
      await promisify(execFile)('/usr/bin/open', ['-g', ...(bundle ? ['-b',bundle] : []), url], {signal, timeout:5000})
    }, inspect, async (app,signal,address) => {
      const id = randomUUID()
      const wait = AbortSignal.any([signal, AbortSignal.timeout(5000)])
      wait.throwIfAborted()
      const ack = 'quick-command:navigated'
      await new Promise<void>((resolve,reject)=>{
        const cleanup = () => {
          ipcMain.off(ack, received)
          wait.removeEventListener('abort', abort)
        }
        function received(event: Electron.IpcMainEvent, request: unknown, ok: unknown) {
          if (request !== id || !isTrustedMainWindowEvent(event, host)) return
          cleanup()
          if (ok === true) resolve()
          else if (ok === 'interrupted') reject(new ManualTakeover('检测到手动操作，已让出控制，请完成后再说'))
          else if (ok === 'no-profile') reject(Error('请先登录，再打开当前账号的应用'))
          else if (ok === 'missing-app') reject(Error('当前账号没有找到同名应用，请核对应用列表里的完整名称'))
          else if (ok === 'duplicate-app') reject(Error('有多个匹配的应用，请说「打开名为…的应用」，或在首页显示编号后选择'))
          else if (ok === 'changed') reject(Error('应用目录或当前页面已变化，请重新指定应用'))
          else if (ok === 'obscured') reject(Error('当前有弹窗或入口被遮挡，请先处理后再试'))
          else if (typeof app === 'object' && app.kind === 'catalog') reject(Error('尚未确认应用加载完成，请查看当前页面'))
          else if (typeof app === 'object' && app.kind === 'visible') reject(Error('未能核实控件和操作结果，请检查当前页面后重新指定'))
          else if (typeof app === 'object' && app.kind === 'numbers') reject(Error('未找到可操作的编号，请在当前界面重新说「显示编号」'))
          else if (typeof app === 'object' && app.kind === 'project') reject(Error('未能打开唯一匹配的项目，请在最近项目中核对名称'))
          else if (typeof app === 'object' && app.kind === 'pick') reject(Error('未打开该项，请核对当前列表和序号'))
          else if (typeof app === 'object' && app.kind === 'blank') reject(Error('未确认新建成功，请先查看当前应用'))
          else if (typeof app === 'object' && app.kind === 'panel' && app.panel === 'bottom')
            reject(Error('当前页面无法切换底部面板。请先打开项目，或说「新建空白看板，展开底部面板」'))
          else if (typeof app === 'object' && app.kind === 'tab' && app.tab === 'work')
            reject(Error('当前页面未找到右侧工作页签。请先打开会话，或说「打开会话搜索」'))
          else reject(Error(typeof app === 'string' ? '客户端页面未打开，请检查当前工作区' : '当前页面无法完成此操作，请检查工作区'))
        }
        function abort() {
          cleanup()
          if (!contents.isDestroyed()) contents.send('quick-command:cancel-navigation',id)
          reject(Error('未确认页面已打开，请检查客户端'))
        }
        ipcMain.on(ack, received)
        wait.addEventListener('abort', abort, {once:true})
        try { contents.send('quick-command:navigate',id,app,address) }
        catch { abort() }
      })
    // A panel opened from Odyssey keeps its explicit client context across
    // focus changes. Global shortcuts still follow the foreground application.
    // Online voice must not inherit that permission after losing focus.
    }, monitorWindow, ():boolean => foreground() || !listen && openedFromClient && !host.isDestroyed() &&
        !window.isDestroyed() && !controller.handlingOnline)
    let metering = false, speaking = false
    function bindGame():GameTarget|undefined {
      if (locked || contents.isDestroyed() || host.isDestroyed()) return
      if (host.isFocused() && focusedGame) {
        const id=focusedGame
        const current=()=>!locked && focusedGame===id && !contents.isDestroyed() && !host.isDestroyed() && host.isFocused()
        return {title:'独眼巨人',current,send(action){
          if (!current()) return false
          contents.send('quick-command:game',id,action)
          return true
        },close(){}}
      }
      if (process.platform!=='darwin') return
      const native = join(app.isPackaged ? process.resourcesPath : join(app.getAppPath(),'build'), 'native','computer-launch.node')
      try {
        const {gameInput}=createRequire(import.meta.url)(native)
        if (!gameInput?.({op:'bind'})) return
        return {title:'WASD',current:()=>!locked && gameInput({op:'current'}),
          send(action){
            if (action.kind==='release') return gameInput({op:'up'})
            return action.kind==='keys' && gameInput({op:'keys',codes:action.keys.join(','),ms:action.ms})
          },
          close(){gameInput({op:'close'})}}
      } catch { return }
    }
    const workspace=work && new WorkspaceRunner({...work,
      async create(mode,signal){
        const app={notes:'笔记',presentation:'演示文稿',spreadsheet:'表格'}[mode]
        await execution.run('新建空白'+app,signal,()=>{},undefined,true)
      },
      async editor(binding,signal,probe){
        const id=randomUUID()
        const wait=AbortSignal.any([signal,AbortSignal.timeout(7000)])
        wait.throwIfAborted()
        if(locked||host.isDestroyed()||main()!==host||contents.isDestroyed())throw Error('当前窗口已切换')
        const channel='quick-command:editor-result'
        return new Promise<EditorPosition>((resolve,reject)=>{
          function cleanup(){
            ipcMain.off(channel,receive)
            wait.removeEventListener('abort',abort)
          }
          function receive(event:Electron.IpcMainEvent,request:string,value?:EditorPosition){
            if(request!==id||!isTrustedMainWindowEvent(event,host))return
            cleanup()
            if(value&&!locked&&main()===host)resolve(value)
            else reject(new ManualTakeover('编辑器忙或检测到手动操作，已让出控制'))
          }
          function abort(){
            cleanup()
            if(!contents.isDestroyed())contents.send('quick-command:cancel-navigation',id)
            reject(Error('未确认当前文档，请稍后重试'))
          }
          ipcMain.on(channel,receive)
          wait.addEventListener('abort',abort,{once:true})
          try{contents.send('quick-command:editor',id,binding.mode,binding.sessionId,binding.generation,probe)}
          catch{abort()}
        })
      }
    })
    const live = new ClientLive()
    let watch: string | undefined
    let inFlight = false
    function armPointer(active: boolean) {
      if (inFlight === active) return
      inFlight = active
      if (!contents.isDestroyed()) contents.send('quick-command:in-flight', active)
    }
    function observeScene(enabled: boolean) {
      if (!!watch === enabled) return
      live.setActive(enabled)
      watch = enabled ? randomUUID() : undefined
      if (!contents.isDestroyed()) contents.send('quick-command:observe', watch)
    }
    function onScene(event: Electron.IpcMainEvent, id: string, pulse: ScenePulse) {
      if (!watch || watch !== id || main() !== host || !isTrustedMainWindowEvent(event, host)) return
      const reason = live.receive(pulse)
      if (reason && execution.clientFocused()) controller.sceneChanged(reason)
    }
    ipcMain.on('quick-command:scene', onScene)
    const clientUI=new ClientInterface(async(request,signal)=>{
      const id=randomUUID()
      const wait=AbortSignal.any([signal,AbortSignal.timeout(3200)])
      wait.throwIfAborted()
      const current=()=>!locked && main()===host && !host.isDestroyed() && !contents.isDestroyed() && execution.clientFocused()
      if(!current())throw Error('当前窗口已切换')
      const channel='quick-command:interface-result'
      return new Promise<InterfaceSnapshot>((resolve,reject)=>{
        function cleanup(){
          ipcMain.off(channel,receive)
          wait.removeEventListener('abort',abort)
        }
        function receive(event:Electron.IpcMainEvent,requestId:string,value?:InterfaceSnapshot|'interrupted'){
          if(requestId!==id||!isTrustedMainWindowEvent(event,host))return
          cleanup()
          if(value==='interrupted')reject(new ManualTakeover('检测到手动操作，已让出控制'))
          else if(value&&current())resolve(value)
          else reject(Error('未能核对当前控件，请检查页面是否切换或被遮挡'))
        }
        function abort(){
          cleanup()
          if(!contents.isDestroyed())contents.send('quick-command:cancel-navigation',id)
          reject(Error('未确认界面状态，已停止操作'))
        }
        ipcMain.on(channel,receive)
        wait.addEventListener('abort',abort,{once:true})
        try{contents.send('quick-command:interface',id,request)}
        catch{abort()}
      })
    },(target,signal)=>execution.control(target,signal),execution.clientFocused,planNavigation,work,live)
    const replies = createReplyOverlay(BrowserWindow, window, host, webPreferences, replyHtml, () => {
      const display = screen.getDisplayMatching(window.getBounds())
      return replyBounds(display.workArea, screen.getCursorScreenPoint())
    })
    const controller = new CommandController(voice, execution, state => {
      if (state.partial && !speaking && !state.running && !execution.clientFocused()) driver.warm()
      speaking = !!state.partial
      if (active?.window === window) {
        observeScene(!!(state.speech || state.running || state.recognition))
        armPointer(state.running || !!state.partial || state.speech === 'transcribing')
      }
      // The sidebar receives only the capture phase and normalized volume.
      if (active?.window === window && !contents.isDestroyed() && (state.speech || metering)) {
        contents.send('quick-command:meter', state.speech, state.level)
        metering = !!state.speech
      }
      if (!window.isDestroyed()) window.webContents.send('quick-command:state', state)
    },bindGame,()=>{
      execution.clearContext()
      if (!contents.isDestroyed()) contents.send('quick-command:clear-numbers')
    },planNavigation,workspace,clientUI,replies.notify)
    const chord = 'Control+Alt+Space'
    let fallback = false
    function navigation(_: unknown, _url: string, inPlace: boolean, top: boolean) {
      if (top && !inPlace) { focusedGame=undefined; dispose() }
    }
    const leaveOnline = () => {
      if (controller.handlingOnline) controller.takeOver('已切换窗口，已停止在线指令')
    }
    const escapeOnline = (_event:unknown, key:Input) => {
      if (controller.handlingOnline && key.type==='keyDown' && key.key==='Escape' &&
          !key.isComposing && !key.isAutoRepeat && !key.alt && !key.control && !key.meta && !key.shift)
        controller.stop()
    }
    // The panel deliberately stays unfocused. Listen to this window only
    // and leave its usual Escape handling intact.
    parent.on('blur',leaveOnline)
    window.on('blur',leaveOnline)
    contents.on('before-input-event',escapeOnline)
    const unwatchParent=watchCommandBrake(contents,dispose)
    const unwatchCommand=watchCommandBrake(window.webContents,dispose)
    function dispose() {
      if (active?.window !== window) return
      active = undefined
      unwatchParent()
      unwatchCommand()
      parent?.off('blur',leaveOnline)
      window.off('blur',leaveOnline)
      contents.off('before-input-event',escapeOnline)
      clearTimeout(reposition)
      clearTimeout(hoverCheck)
      unfollowHost()
      unfollowDisplays()
      ipcMain.off('quick-command:scene',onScene)
      observeScene(false)
      armPointer(false)
      replies.close()
      controller.dispose()
      driver.cool()
      if (fallback) globalShortcut.unregister(chord)
      contents.off('did-start-navigation', navigation)
      contents.off('render-process-gone', dispose)
      parent?.off('closed', dispose)
      if (!contents.isDestroyed()) {
        if (metering) contents.send('quick-command:meter', undefined, 0)
        contents.send('quick-command:shown', false)
      }
      if (!dismiss.isDestroyed()) dismiss.destroy()
      if (!window.isDestroyed()) window.destroy()
    }
    active = { window, execution, controller, dispose }
    parent.once('closed', dispose)
    contents.on('did-start-navigation', navigation)
    contents.once('render-process-gone', dispose)
    dismiss.once('closed', dispose)
    dismiss.webContents.once('render-process-gone', dispose)
    window.once('closed', dispose)
    window.on('blur', () => {
      if (!window.isDestroyed() && window.isFocusable()) window.setFocusable(false)
    })
    window.webContents.once('render-process-gone', dispose)
    const dataUrl = (markup:string) => 'data:text/html;charset=utf-8,' + encodeURIComponent(markup)
    void Promise.all([
      window.loadURL(dataUrl(html.replace('<!--mark-->',mark))),
      dismiss.loadURL(dataUrl(closeHtml))
    ]).then(() => {
      if (active?.window !== window) return
      if (!bound && process.platform !== 'darwin') {
        try { fallback = globalShortcut.register(chord, () => controller.microphone()) } catch { /* button remains available */ }
      }
      window.webContents.send('quick-command:shortcut', bound ? 'Fn + 空格' :
        fallback ? 'Ctrl + Alt + 空格' : '', voice.commandCloudAvailable)
      contents.send('quick-command:shown', true)
      // Loading the renderer can take long enough for the user to move.
      // Sample once at reveal, then keep it stable on host resizes.
      anchor = undefined
      place()
      window.showInactive()
      if (listen) controller.microphone()
      window.webContents.send('quick-command:activate')
      place()
      schedulePlacement()
      if(!execution.clientFocused())void execution.prepare()
    }).catch(dispose)
  }
  ipcMain.on('quick-command:action', (event, action, value) => {
    if (!active || !isTrustedMainWindowEvent(event, active.window)) return
    const controller = active.controller
    if (action === 'expand') active.window.setSize(active.window.getBounds().width, value === true ? rowHeight + 98 : rowHeight)
    if (action === 'close') close()
    // Only a deliberate click in the editable text field can opt into
    // keyboard input. No voice event, acknowledgement or retry can do it.
    if (action === 'edit' && !active.window.isFocusable()) {
      active.window.setFocusable(true)
      active.window.focus()
    }
    if (action === 'online') {
      const host=main()
      if (!locked && host && !host.isDestroyed() && (host.isFocused() || active.window.isFocused()))
        controller.onlinePhrase()
    }
    if (action === 'mic') controller.microphone()
    if (action === 'stop') controller.stop()
    if (action === 'submit' && typeof value === 'string') controller.submit(value)
  })
  app.once('before-quit', () => {
    locked = true
    if (bound) voice.bindCommandKey()
    close()
  })
  powerMonitor.on('lock-screen', () => { locked = true; close() })
  powerMonitor.on('unlock-screen', () => { locked = false })
  powerMonitor.on('suspend', close)
  return { close, runTool(id: string, signal: AbortSignal, input: unknown, run: (signal: AbortSignal, input: unknown) => Promise<unknown>) {
    if (!active) throw Error('Siren beta 已关闭')
    return active.execution.runTool(id, signal, input, run)
  }}
}
