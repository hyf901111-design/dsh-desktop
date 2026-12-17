import { expect, it, vi } from 'vitest'
import { observeCommandTarget, planApplication, selectWindow } from '../packages/dsh-research-task-runtime/quick-command-observation.js'

const original = '只在后台操作 示例程序 应用（PID 42），输入上海，点击一次确认。'
const line = '1. "示例窗口" [ID: 7, ON-SCREEN, Bounds: 20, 100 540×300, Observation: combined_eligible]'
function fixture({apps, windows, receipt, cache, error, stopped, changed}={}) {
  const controller = new AbortController()
  let current = true
  const execute = vi.fn(async({arguments:{name}})=>{
    const text = {
      app: apps ?? '[info] 示例程序 (PID: 42)',
      window: windows ?? '[ok] Found 1 window for 示例程序 (demo.qa) - PID: 42\nWindows:\n'+line,
      see:'Snapshot ID: ps1_qa'
    }[name]
    if (name===stopped) controller.abort()
    if (name===changed) current=false
    const data = {content:[{type:'text',text}],isError:error===name,metadata:{target_receipt:receipt??{pid:42,window_id:7},used_cache:cache}}
    return {content:[{type:'text',text:JSON.stringify({data})},...(name==='see'?[{type:'image',attachment:{attachmentId:'local'}}]:[])]}
  })
  return {
    run:(text=original,previous)=>observeCommandTarget({tools:{execute}}, {}, controller.signal,text,()=>current,previous),
    calls:()=>execute.mock.calls.map(([input])=>input.arguments.name)
  }
}

it.each(['只在后台操作 示例程序 应用（PID 42），输入上海，点击一次确认。','帮我在示例程序里填写上海','查看示例程序窗口'])('only reads a fresh, uniquely matched target for %s',async text=>{
  const f=fixture()
  expect(await f.run(text)).toHaveLength(2)
  expect(f.calls()).toEqual(['app','window','see'])
})

it.each(['不要看示例程序','请解释“查看示例程序”','查看示例程序，禁止截屏','如果示例程序可用，输入上海','看看当前窗口','查看示例程序里的密码'])('does not inspect any app for %s',async text=>{
  const f=fixture()
  expect(await f.run(text)).toBeUndefined()
  expect(f.calls()).toEqual([])
})

it.each([
  {apps:'[info] 示例程序 (PID: 62)'}, {apps:'[info] 示例程序助手 (PID: 42)'}, {error:'app'}, {error:'window'},
  {windows:'[ok] Found 2 windows for 示例程序 (demo.qa) - PID: 42\nWindows:\n'+line+'\n'+line.replace('1.','2.').replace('ID: 7','ID: 9')},
  {windows:line}, {changed:'window'}
])('skips capture on mismatch, ambiguity, malformed metadata or a replaced turn %#',async opt=>{
  const f=fixture(opt)
  expect(await f.run()).toBeUndefined()
  expect(f.calls()).not.toContain('see')
})

it.each([{cache:true},{receipt:{pid:99,window_id:7}},{receipt:{pid:42,window_id:8}},{error:'see'}])('rejects stale or invalid observations without replay %#',async opt=>{
  const f=fixture(opt)
  expect(await f.run()).toBeUndefined()
  expect(f.calls()).toEqual(['app','window','see'])
})
it('does not silently choose among duplicate app names',async()=>{
  const f=fixture({apps:'[info] 示例程序 (PID: 42)\n[info] 示例程序 (PID: 43)'})
  expect(await f.run('查看示例程序')).toBeUndefined()
  expect(f.calls()).toEqual(['app'])
})
it('propagates cancellation before any subsequent step',async()=>{
  const f=fixture({stopped:'window'})
  await expect(f.run()).rejects.toMatchObject({name:'AbortError'})
  expect(f.calls()).toEqual(['app','window'])
})

it('re-observes the pinned window on a follow-up and never reuses evidence across turns',async()=>{
  const target={pid:42,windowId:7}
  const f=fixture()
  expect(await f.run('点击搜索',target)).toHaveLength(2)
  expect(f.calls()).toEqual(['see'])
  expect(await fixture({changed:'see'}).run('输入文字',target)).toBeUndefined()
  expect(await fixture({cache:true}).run('输入文字',target)).toBeUndefined()
  expect(await f.run('输入密码',target)).toBeUndefined()
  expect(f.calls()).toEqual(['see'])
})

it('requires one complete application name and an exact unique running process before launching',async()=>{
  const app = '[info] 示例程序 (PID: 42)'
  const signal = new AbortController().signal
  const execute=vi.fn()
  const run=(text,output=app,current=()=>true)=>{
    execute.mockResolvedValue({content:[{type:'text',text:JSON.stringify({data:{isError:false,content:[{type:'text',text:output}]}})}]})
    return planApplication({tools:{execute}}, {},signal,text,current)
  }
  for(const text of ['输入打开示例程序','打开示例程序吗？','如果打开示例程序','请在后台打开示例程序','打开示例程序，然后发送',
    '打开示例程序并点击发送','打开终端','打开1Password','打开 terminal','打开 https://example.org','打开/Applications/示例程序.app'])
    expect(await run(text),text).toBeUndefined()
  expect(execute).not.toHaveBeenCalled()
  for (const words of ['打开示例程序','帮我打开示例程序。','请切换到示例程序','启动一下示例程序'])
    expect(await run(words,app+'\n[info] 示例程序浏览器 (PID: 43)')).toMatchObject({
      name:'app',kind:'launch',label:'示例程序',pid:42,args:{action:'launch',name:'PID:42',foreground:true}
    })
  expect(await run('打开示例程序',app+'\n[info] 示例程序 (PID: 43)')).toBeUndefined()
  expect(await run('打开示例',app)).toBeUndefined()
  expect(await run('打开示例程序',app,()=>false)).toBeUndefined()
  expect(execute.mock.calls.every(([input])=>input.arguments.name==='app' && input.arguments.arguments_json==='{"action":"list"}')).toBe(true)
})

it('does not count hidden, minimized, zero-sized or ambiguous windows as a usable launch receipt',()=>{
  const lines='[ok] Found 1 window for 示例程序 - PID: 42\n\nWindows:\n'+line
  const app={pid:42,name:'示例程序'}
  expect(selectWindow(lines,app)).toBe(7)
  for(const changed of [lines.replace('540×300','0×300'),lines.replace('540×300','0×0'),lines.replace('ON-SCREEN','OFF-SCREEN'),
    lines.replace('42','43'),lines.replace('示例程序','别的程序'),lines.replace('1 window','2 windows')+'\n'+line.replace('1.','2.')])
    expect(selectWindow(changed,app)).toBeUndefined()
})
