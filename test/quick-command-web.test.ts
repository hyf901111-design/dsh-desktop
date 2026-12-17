import { expect, it, vi } from 'vitest'
import { commandWebsite } from '../src/main/quick-command/web'
import { CommandExecution } from '../src/main/quick-command/execution'
import { CommandController } from '../src/main/quick-command/controller'
import type { ResearchVoiceEvent } from '../src/shared/research-voice'

it.each([
  ['帮我打开百度网页', 'https://www.baidu.com/'],
  ['打开个百度网页', 'https://www.baidu.com/'],
  ['打开谷歌', 'https://www.google.com/'],
  ['请帮我打开一下百度的首页。', 'https://www.baidu.com/'],
  ['用浏览器打开 B站！', 'https://www.bilibili.com/'],
  ['访问 github.com/Example/Test', 'https://github.com/Example/Test'],
  ['打开 example点com', 'https://example.com/'],
  ['Open https://example.org/a?x=1&y=2#heading', 'https://example.org/a?x=1&y=2#heading']
])('opens only a direct site command %s', (text,url) => {
  expect(commandWebsite(text)).toEqual({url})
})

it('honors an explicit macOS browser and never substitutes the default for it', () => {
  expect(commandWebsite('在谷歌浏览器里打开百度','darwin')).toEqual({url:'https://www.baidu.com/',bundle:'com.google.Chrome'})
  expect(commandWebsite('用 Safari 打开百度','linux')).toBeUndefined()
})

it.each(['取消打开谷歌','如果有时间打开百度','请不要打开百度','打开谷歌吗？','打开 example.com?','打开谷歌浏览器','打开豆包',
  '打开百度然后输入天气','打开 https://example.com/ 并点击登录','打开百度，别打开谷歌','打开文件 report.pdf',
  '打开报告.pdf','打开 config.json','打开 https://user:pass@example.com/','打开 file:///tmp/x','打开 javascript:alert(1)',
  '打开 ftp://example.com','打开 http://127.0.0.1/','打开 https://example.localhost','打开 localhost:8080',
  '打开 https://example.com/\n再打开另一个页面','打开 https://example.com\\@evil.com','打开 https://example.com/，然后登录',
  '帮我把“打开百度网页”输入搜索框','百度','打开刚才的网页','打开 https://192.168.1.1/'])('keeps %s out of direct navigation', text=>{
  expect(commandWebsite(text)).toBeUndefined()
})

it('dispatches final speech and typing once, even with no model, and never retries an uncertain open', async()=>{
  const rpc=vi.fn(), open=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('uncertain'))
  const execution=new CommandExecution(rpc,'unused',undefined,open)
  let speak!: (final:boolean)=>void
  const draw=vi.fn()
  const c=new CommandController({
    startCommand(req,receive){
      speak=final=>receive({...req,type:final?'final':'partial',text:'帮我打开百度网页'} as ResearchVoiceEvent)
      return {ok:true}
    }, stop:()=>({ok:true}), cancel:()=>({ok:true})
  },execution,draw)
  c.microphone()
  speak(false)
  expect(open).not.toHaveBeenCalled()
  speak(true); speak(true)
  await vi.waitFor(()=>expect(open).toHaveBeenCalledTimes(1))
  expect(open.mock.calls[0]![0].url).toBe('https://www.baidu.com/')
  c.submit('打开谷歌')
  await vi.waitFor(()=>expect(draw).toHaveBeenLastCalledWith(expect.objectContaining({error:true,running:false})))
  expect(open).toHaveBeenCalledTimes(2)
  expect(open.mock.calls[1]![0].url).toBe('https://www.google.com/')
  c.submit('打开百度'); c.stop()
  await Promise.resolve()
  expect(open).toHaveBeenCalledTimes(2)
  expect(rpc).not.toHaveBeenCalled()
  c.dispose()
})

it('opens a requested client surface directly and never falls back to other apps on failed navigation',async()=>{
  const rpc=vi.fn(), external=vi.fn()
  const navigate=vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Error('未打开'))
  const execution=new CommandExecution(rpc,'unused',undefined,external,undefined,navigate)
  const open=(s:string)=>execution.run(s,new AbortController().signal,vi.fn())
  expect(await open('打开客户端的浏览器')).toBe('已打开客户端浏览器')
  await expect(open('请帮我进入 EWork的知识库')).rejects.toThrow('未打开')
  expect(navigate.mock.calls.map(([app])=>app)).toEqual(['browser','knowledge'])
  expect(external).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
  execution.dispose()
})

it('only routes explicit, final client destinations',async()=>{
  const {clientDestination}=await import('../src/shared/command-navigation')
  for (const text of ['输入打开客户端的浏览器','打开客户端的浏览器并搜索杭州','如果可以打开客户端的浏览器','打开浏览器','不要打开客户端的浏览器','打开客户端的浏览器吗？'])
    expect(clientDestination(text)).toBeUndefined()
})

it('keeps a direct search in the just-opened client browser and never falls through to external controls',async()=>{
  const rpc=vi.fn(),external=vi.fn(),navigate=vi.fn()
  const exec=new CommandExecution(rpc,'unused',undefined,external,undefined,navigate)
  const run=(s:string)=>exec.run(s,new AbortController().signal,vi.fn())
  await run('打开客户端浏览器')
  await run('搜索星空')
  expect(navigate.mock.calls[1]).toEqual(['browser',expect.any(AbortSignal),'星空'])
  await run('打开客户端浏览器')
  navigate.mockRejectedValueOnce(Error('已切换'))
  await expect(run('打开 example.org')).rejects.toThrow('已切换')
  expect(external).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
  exec.dispose()
})
