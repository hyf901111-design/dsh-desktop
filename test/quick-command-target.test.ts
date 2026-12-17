import { expect, it, vi } from 'vitest'
import { PageChanged, PageControl, pageElements, resolvePage } from '../src/main/quick-command/target'
import { isContinuation, websiteSequence } from '../src/main/quick-command/web'

const site = { url:'https://example.org/' }
const target = { pid:42, windowId:7, document:site.url }
const signal = new AbortController().signal
const text = `Snapshot ID: ps1_abc
AXButton (3 found, 3 actionable):
  elem_1 - "窗口" - at (4, 8) size 12×12
  elem_2 - "搜索" - at (220, 130) size 50×20
  elem_3 - "看不到" - at (80, 840) size 80×40
AXTextField (1 found, 1 actionable):
  elem_4 - "搜索框" - at (10, 130) size 200×20 - [value settable]
AXWebArea (1 found, 0 actionable):
  elem_5 - "页面" - at (0, 100) size 800×700 - [not actionable]`
const shot = (window_id=7) => ({
  screenshots:[{}], data:{content:[{text}],metadata:{target_receipt:{pid:42,window_id}}}
})
const click = {name:'click',arguments:{snapshot:'ps1_abc',on:'elem_2',foreground:true,pid:999}}
function fixture() {
  const pinned = {...target}
  const inspect = vi.fn(async()=>({...target}))
  const control = new PageControl({site,target:pinned},pinned,inspect)
  return {inspect,control}
}

it('splits site and actions only on a direct command and accepts follow-ups with limits', () => {
  for (const input of ['打开 example.org，搜索天气','打开 example.org 然后点击搜索','open example.org and search for news'])
    expect(websiteSequence(input)).toEqual(site)
  for (const input of ['不要打开百度并搜索','如果可以打开百度并搜索','打开 localhost，点击退出','输入“打开百度并搜索”'])
    expect(websiteSequence(input)).toBeUndefined()
  expect(websiteSequence('打开百度搜索天气')?.url).toBe('https://www.baidu.com/')
  expect(isContinuation('在搜索框输入天气，不要提交。')).toBe(true)
  expect(isContinuation('请点击第二项')).toBe(true)
  expect(isContinuation('怎么点击第二项')).toBe(false)
  expect(isContinuation('输入密码')).toBe(false)
})

it('filters browser chrome and offscreen elements from the page',()=>{
  expect([...pageElements(text).controls]).toEqual(['elem_2','elem_4'])
  expect(pageElements(text.split('AXWebArea')[0]!).controls.size).toBe(0)
})

it('pins the read, converts a click to a single AXPress and consumes the snapshot even on error', async()=>{
  const {control} = fixture()
  const run=vi.fn().mockResolvedValueOnce(shot()).mockRejectedValueOnce(Error('uncertain'))
  await control.execute({name:'see',arguments:{window_id:99}},signal,run)
  expect(run.mock.calls[0]![0].arguments).toMatchObject({app_target:'PID:42',window_id:7,fresh:true})
  await expect(control.execute(click,signal,run)).rejects.toThrow('uncertain')
  expect(run.mock.calls[1]![0]).toEqual({name:'action',arguments:{snapshot:'ps1_abc',on:'elem_2',action:'AXPress'}})
  await expect(control.execute(click,signal,run)).rejects.toThrow('snapshot')
  expect(run).toHaveBeenCalledTimes(2)
})

it.each([{pid:10},{windowId:9},{document:'https://example.org/other'}])('stops before acting on a changed target %#', async patch=>{
  const {control,inspect}=fixture()
  const run=vi.fn().mockResolvedValue(shot())
  await control.execute({name:'see'},signal,run)
  inspect.mockResolvedValue({...target,...patch})
  await expect(control.execute(click,signal,run)).rejects.toBeInstanceOf(PageChanged)
  expect(run).toHaveBeenCalledOnce()
})

it('rejects the wrong observation receipt, stale turns and chrome controls',async()=>{
  const {control}=fixture()
  const run=vi.fn().mockResolvedValueOnce(shot(12)).mockResolvedValue(shot())
  await expect(control.execute({name:'see'},signal,run)).rejects.toBeInstanceOf(PageChanged)
  await control.execute({name:'see'},signal,run)
  await expect(control.execute({name:'click',arguments:{snapshot:'ps1_abc',on:'elem_1'}},signal,run)).rejects.toThrow()
  await expect(control.execute(click,AbortSignal.abort(),run)).rejects.toMatchObject({name:'AbortError'})
  expect(run).toHaveBeenCalledTimes(2)
})

it('uses a page scroll instead of sending PageUp to an unknown focused element',async()=>{
  const {control}=fixture()
  const run=vi.fn().mockResolvedValue(shot())
  await control.execute({name:'see'},signal,run)
  await control.execute({name:'press',arguments:{key:'PageUp',snapshot:'ps1_abc'}},signal,run)
  expect(run.mock.calls[1]![0]).toMatchObject({name:'scroll',scrollTarget:target,arguments:{direction:'up',on:'elem_5'}})
})

it('waits for the requested page instead of operating on a similar hostname',async()=>{
  const inspect=vi.fn().mockResolvedValueOnce({...target,document:'https://example.org.example.com/'}).mockResolvedValue(target)
  expect(await resolvePage({site},inspect,signal)).toEqual(target)
  expect(inspect).toHaveBeenCalledTimes(2)
})
