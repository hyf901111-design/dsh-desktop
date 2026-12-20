import { it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { EventEmitter } from 'node:events'

it('keeps Chinese IME composition and a typed draft separate from speech and model output', async () => {
  const read = path => readFileSync(new URL(path, import.meta.url),'utf8')
  const dom = new JSDOM(read('../src/main/quick-command/panel.html'), {runScripts:'outside-only'})
  const {window} = dom
  const ipc = Object.assign(new EventEmitter(),{send:vi.fn()})
  const mark = {update:vi.fn(), dispose:vi.fn()}
  const createCommandMarkMotion = vi.fn(() => mark)
  const border = {appear:vi.fn(),stop:vi.fn()}
  const createCommandBorder = vi.fn(() => border)
  window.require = id => id === 'electron' ? {ipcRenderer:ipc} : {createCommandMarkMotion,createCommandBorder}
  window.process = {platform:'darwin'}
  window.matchMedia = () => ({matches:false})
  window.eval(read('../src/preload/quick-command.cjs'))
  await new Promise(resolve => window.addEventListener('DOMContentLoaded',resolve,{once:true}))
  try {
    expect(window.document.querySelector('#mic .microphone rect').getAttribute('fill')).toBe('currentColor')
    ipc.emit('quick-command:activate')
    ipc.emit('quick-command:activate')
    expect(border.appear).toHaveBeenCalledOnce()
    const input = window.document.querySelector('input')
    ipc.emit('quick-command:shortcut',{},'Fn + 空格')
    const mic = window.document.querySelector('#mic')
    expect(input.placeholder).toBe('控制电脑')
    expect(mic.title).toContain('Fn + 空格')
    expect(mic.querySelector('#mark')).not.toBeNull()
    const key = (key, isComposing=false) => input.dispatchEvent(new window.KeyboardEvent('keydown',{key,isComposing,bubbles:true}))
    input.value='输入北京'
    input.dispatchEvent(new window.Event('input'))
    key('Enter', true)
    expect(ipc.send).not.toHaveBeenCalled()
    const prior={speech:'listening',level:.3,message:'已在豆包对话框中输入你好'}
    ipc.emit('quick-command:state',{}, {...prior, partial:'',speechHint:'正在聆听…'})
    expect(window.document.querySelector('#status').textContent).toBe('正在聆听…')
    ipc.emit('quick-command:state',{}, {...prior, partial:'点发'})
    expect(input.value).toBe('点发')
    expect(window.document.querySelector('#status').textContent).toBe('')
    expect(window.document.querySelector('#more').hidden).toBe(true)
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:0.2})
    expect(input.value).toBe('打开窗口')
    expect(mic.classList.contains('active')).toBe(true)
    expect(window.document.querySelector('#stop').hidden).toBe(false)
    expect(mark.update).toHaveBeenLastCalledWith('listening',.2)
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:.6})
    expect(mark.update).toHaveBeenLastCalledWith('listening',.6)
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:.6,recognition:'waiting'})
    expect(mic.title).toContain('等待豆包识别结果')
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:.6,recognition:'waiting',streaming:true})
    expect(mic.dataset.source).toBe('streaming')
    expect(mic.title).toContain('流式识别中')
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:.6,recognition:'cloud',cloudResults:1})
    expect(mic.title).toContain('豆包 Seed ASR 已返回 1 次结果')
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'打开窗口',level:.6,recognition:'fallback',cloudResults:1})
    expect(mic.title).toContain('本次使用本机识别')
    expect(mic.dataset.source).toBe('fallback')
    expect(border.stop).toHaveBeenCalledOnce()
    ipc.emit('quick-command:state',{}, {speech:'transcribing',partial:'打开窗口',level:0})
    expect(mark.update).toHaveBeenLastCalledWith('transcribing',0)
    expect(createCommandMarkMotion).toHaveBeenCalledTimes(1)
    expect(input.readOnly).toBe(true)
    key('Escape')
    expect(ipc.send).toHaveBeenCalledWith('quick-command:action','stop',undefined)
    const message = '<img src=x onerror=alert(1)>'
    ipc.emit('quick-command:state',{}, {message,level:0})
    expect(mark.update).toHaveBeenLastCalledWith(undefined,0)
    expect(border.appear).toHaveBeenCalledOnce()
    expect(border.stop).toHaveBeenCalledOnce()
    expect(mic.classList.contains('active')).toBe(false)
    expect(window.document.querySelector('#stop').hidden).toBe(true)
    expect(window.document.querySelector('#status').textContent).toBe('')
    input.value=''
    input.dispatchEvent(new window.Event('input'))
    expect(window.document.querySelector('#status').textContent).toBe(message)
    input.value='输入北京'
    expect(window.document.querySelector('img')).toBe(null)
    expect(input.value).toBe('输入北京')
    key('Enter')
    key('Enter')
    expect(ipc.send.mock.calls.filter(([,action])=>action==='submit')).toEqual([['quick-command:action','submit','输入北京']])
  } finally { window.close() }
})

it('keeps the dismiss circle outside the glass input and closes without mounting voice controls', async()=>{
  const read = name=>readFileSync(new URL('../src/main/quick-command/'+name+'.html',import.meta.url),'utf8')
  expect(read('panel')).not.toContain('id="close"')
  const {window}=new JSDOM(read('close'),{runScripts:'outside-only'})
  const close = vi.spyOn(window,'close').mockImplementation(()=>{})
  window.require=()=>({})
  window.eval(readFileSync(new URL('../src/preload/quick-command.cjs',import.meta.url),'utf8'))
  await new Promise(resolve=>window.addEventListener('DOMContentLoaded',resolve,{once:true}))
  window.document.querySelector('button[aria-label="关闭 Siren beta"]').click()
  expect(close).toHaveBeenCalledOnce()
  close.mockRestore()
  window.close()
})

it('makes short replies from an uninterrupted series readable without focusing the input',async()=>{
  const read = name=>readFileSync(new URL(name,import.meta.url),'utf8')
  const {window}=new JSDOM(read('../src/main/quick-command/panel.html'),{runScripts:'outside-only'})
  const ipc=Object.assign(new EventEmitter(),{send:vi.fn()})
  window.require=id=>id==='electron'?{ipcRenderer:ipc}:{
    createCommandMarkMotion:()=>({update:vi.fn(),dispose:vi.fn()}),createCommandBorder:()=>({stop:vi.fn()})}
  window.process={platform:'darwin'}
  window.matchMedia=()=>({matches:false})
  window.eval(read('../src/preload/quick-command.cjs'))
  await new Promise(resolve=>window.addEventListener('DOMContentLoaded',resolve,{once:true}))
  try{
    const doc=window.document,more=doc.querySelector('#more'), full=doc.querySelector('#full')
    const workResults=['演示已保存 · 共 4 页','合计 37']
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'',level:0,message:workResults[0],workResults})
    expect(more.hidden).toBe(false)
    more.click()
    expect(full.textContent).toBe(workResults.join('\n'))
    expect(doc.activeElement).not.toBe(doc.querySelector('input'))
    ipc.emit('quick-command:state',{}, {speech:'listening',partial:'',level:0,message:''})
    expect(full.textContent).toBe('')
    expect(more.hidden).toBe(true)
  } finally{window.close()}
})

it('renders inert desktop replies as plain text without invoking any panel controls', () => {
  const read = path => readFileSync(new URL(path,import.meta.url),'utf8')
  const { window } = new JSDOM(read('../src/main/quick-command/reply.html'), { runScripts:'outside-only' })
  const ipc = Object.assign(new EventEmitter(), {send:vi.fn()})
  window.require = id=>id==='electron'?{ipcRenderer:ipc}:{}
  window.eval(read('../src/preload/quick-command.cjs'))
  window.dispatchEvent(new window.Event('DOMContentLoaded'))
  const reply=window.document.querySelector('[role="status"]')
  ipc.emit('quick-command:reply',{},'<img src=x onerror=alert(1)>')
  expect(reply.textContent).toBe('<img src=x onerror=alert(1)>')
  expect(window.document.querySelector('img,button,input,[tabindex]')).toBeNull()
  expect(window.getComputedStyle(reply).pointerEvents).toBe('none')
  expect(window.getComputedStyle(reply).backgroundColor).toBe('rgb(0, 0, 0)')
  expect(window.getComputedStyle(reply).color).toBe('rgb(255, 255, 255)')
  ipc.emit('quick-command:reply',{},'')
  expect(reply.textContent).toBe('')
  expect(ipc.send).not.toHaveBeenCalled()
  window.close()
})
