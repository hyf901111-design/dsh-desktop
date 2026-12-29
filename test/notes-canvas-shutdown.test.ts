import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { installNotesService } from '../src/main/notes/service'
import { NotesStore } from '../src/main/notes/store'
import { CanvasActionBridge, registerCanvasActionHandlers } from '../src/main/state/canvas-action-bridge'

vi.mock('electron', () => ({ BrowserWindow: class {}, dialog: {} }))
const roots: string[] = []
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, {recursive:true, force:true})
})

function fixture() {
  const handlers = new Map<string, (...args: any[]) => any>()
  const ipcMain = {
    handle: (channel:string, fn:(...args:any[]) => any) => handlers.set(channel, fn),
    removeHandler: (channel:string) => handlers.delete(channel)
  }
  const mainFrame = {processId:1, routingId:2}
  const window = {isDestroyed:() => false, webContents:{mainFrame, send:vi.fn()}}
  const event = {sender:window.webContents, senderFrame:mainFrame}
  return {ipcMain, getWindow:() => window, event, handlers}
}

it('revokes canvas actions before the last save but leaves a trusted endpoint until windows close',async () => {
  const {ipcMain, getWindow, event, handlers} = fixture()
  const bridge = new CanvasActionBridge({canRead:() => true, send:vi.fn()})
  const close = registerCanvasActionHandlers({ipcMain, getMainWindow:getWindow, bridge})
  const bind = 'research:canvas-actions:bind', reply = 'research:canvas-actions:reply'
  const input = {sessionId:'session',selectedIds:['card']}
  expect(handlers.get(bind)!(event, input)).toEqual({ok:true})
  const pending = bridge.execute({sessionId:'session',method:'inspect'})
  close.stop()
  await expect(pending).rejects.toThrow('已停止')
  expect(handlers.get(bind)!(event, input)).toEqual({ok:false})
  expect(handlers.get(reply)!(event, {requestId:'late'})).toEqual({ok:false})
  expect(bridge.isAvailable('session')).toBe(false)
  expect(() => handlers.get(bind)!({...event, senderFrame:null}, input)).toThrow()
  close.stop()
  close()
  expect(handlers.size).toBe(0)
})

it('persists the last note and recovery draft while closing without starting new requests',async () => {
  const {ipcMain, getWindow, event, handlers} = fixture()
  const root = mkdtempSync(join(tmpdir(),'closing-notes-'))
  roots.push(root)
  let writable = true
  const close = installNotesService({ipcMain, getWindow, root, canRead:() => true, canWrite:() => writable,
    owner:() => 'local', runtimeUrl:() => undefined, clipboard:() => undefined})
  const call = (method:string, extra:object = {}) => handlers.get('notes:request')!(
    event, method, {sessionId:'session', owner:'local', clientId:'editor', ...extra})
  const content = {title:'保存到退出', blocks:[], yjs:''}
  close.stop()
  expect(await call('component-data-visible', {active:true})).toEqual({ok:false})
  expect(await call('capability-ready')).toMatchObject({editable:false})
  await expect(call('generate')).rejects.toThrow('退出')
  expect(await call('save',{content, revision:0})).toMatchObject({status:'saved'})
  expect(await call('save',{content, revision:0})).toMatchObject({status:'conflict'})
  const draft = {...content, title:'尚未提交的改动'}
  await call('draft',{content:draft,revision:1})
  await expect(call('save',{owner:'old',content,revision:1})).rejects.toThrow('账号')
  writable = false
  await expect(call('save',{content,revision:1})).rejects.toThrow()
  close()
  expect(handlers.size).toBe(0)
  expect(new NotesStore(root).load('local','session')).toMatchObject({
    saved:{title:content.title,revision:1},draft:{title:draft.title,baseRevision:1}
  })
})
