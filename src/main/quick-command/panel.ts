import { app, BrowserWindow, globalShortcut, ipcMain, powerMonitor, screen } from 'electron'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import type { ResearchVoiceController } from '../state/research-voice'
import { isTrustedMainWindowEvent, registerTrustedMainWindowHandler } from '../ipc-trust'
import type { Rpc } from '../scheduled/task-runner'
import { CommandController } from './controller'
import { CommandExecution, type RefreshModels } from './execution'
import html from './panel.html?raw'
import mark from '../../shared/command-mark.svg?raw'

export function registerCommandPanel(main: () => BrowserWindow | undefined, voice: ResearchVoiceController,
  rpc: Rpc, owner: () => string | undefined, refreshModels: RefreshModels) {
  let active: { window: BrowserWindow; controller: CommandController; execution: CommandExecution; dispose(): void } | undefined
  function close() { active?.dispose() }

  registerTrustedMainWindowHandler(ipcMain, 'quick-command:toggle', main, () => {
    if (active) return close()
    const parent = main()
    if (!parent || !parent.isFocused()) return
    const contents = parent.webContents
    const area = screen.getDisplayMatching(parent.getBounds()).workArea
    const width = Math.min(420, area.width)
    const window = new BrowserWindow({
      width, height:54, x:area.x + Math.round((area.width - width)/2), y:area.y + 14,
      title:'随声指令', frame:false, show:false, transparent:true, resizable:false,
      minimizable:false, maximizable:false, fullscreenable:false, hasShadow:true, skipTaskbar:true, backgroundColor:'#00000000',
      ...(process.platform === 'darwin' ? {type:'panel', vibrancy:'menu', visualEffectState:'active', roundedCorners:true} : {}),
      webPreferences:{ preload:join(import.meta.dirname, '../preload/quick-command.cjs'),
        sandbox:true, contextIsolation:true, nodeIntegration:false, webSecurity:true, spellcheck:false }
    })
    window.setAlwaysOnTop(true, 'floating')
    window.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen:true, skipTransformProcessType:true})
    window.webContents.setWindowOpenHandler(() => ({action:'deny'}))
    window.webContents.on('will-navigate', event => event.preventDefault())
    const path = join(app.getPath('userData'), 'quick-commands', createHash('sha256').update(owner() || 'local').digest('hex'))
    const execution = new CommandExecution(rpc, path, refreshModels)
    const controller = new CommandController(voice, execution, state => {
      if (!window.isDestroyed()) window.webContents.send('quick-command:state', state)
    })
    const chord = 'Control+Alt+Space'
    let fallback = false
    function navigation(_: unknown, _url: string, inPlace: boolean, top: boolean) {
      if (top && !inPlace) dispose()
    }
    function dispose() {
      if (active?.window !== window) return
      active = undefined
      controller.dispose()
      voice.bindCommandKey()
      if (fallback) globalShortcut.unregister(chord)
      contents.off('did-start-navigation', navigation)
      contents.off('render-process-gone', dispose)
      parent?.off('closed', dispose)
      if (!contents.isDestroyed()) contents.send('quick-command:shown', false)
      if (!window.isDestroyed()) window.destroy()
    }
    active = { window, execution, controller, dispose }
    parent.once('closed', dispose)
    contents.on('did-start-navigation', navigation)
    contents.once('render-process-gone', dispose)
    window.once('closed', dispose)
    window.webContents.once('render-process-gone', dispose)
    void window.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html.replace('<!--mark-->',mark))).then(() => {
      if (active?.window !== window) return
      const hold = voice.bindCommandKey(down => controller.key(down))
      if (!hold) {
        try { fallback = globalShortcut.register(chord, () => controller.microphone()) } catch { /* button remains available */ }
      }
      window.webContents.send('quick-command:shortcut', hold ? '⌃ ⌥ 空格' :
        fallback ? 'Ctrl + Alt + 空格' : '')
      contents.send('quick-command:shown', true)
      window.show()
      window.focus()
      void execution.prepare()
    }).catch(dispose)
  })
  ipcMain.on('quick-command:action', (event, action, value) => {
    if (!active || !isTrustedMainWindowEvent(event, active.window)) return
    const controller = active.controller
    if (action === 'expand') active.window.setSize(active.window.getBounds().width, value === true ? 134 : 54)
    if (action === 'close') close()
    if (action === 'mic') controller.microphone()
    if (action === 'stop') controller.stop()
    if (action === 'submit' && typeof value === 'string') controller.submit(value)
  })
  app.once('before-quit', close)
  powerMonitor.on('lock-screen', close)
  powerMonitor.on('suspend', close)
  return { close, signalFor(id: string, signal: AbortSignal, op?: string) {
    if (!active) throw Error('随声指令已关闭')
    return active.execution.signalFor(id, signal, op)
  }}
}
