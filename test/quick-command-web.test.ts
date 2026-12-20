import { expect, it, vi } from 'vitest'
import { commandWebsite } from '../src/main/quick-command/web'
import { CommandExecution } from '../src/main/quick-command/execution'
import { CommandController } from '../src/main/quick-command/controller'
import type { ResearchVoiceEvent } from '../src/shared/research-voice'

it.each([
  ['把浏览器切到百度','https://www.baidu.com/'],
  ['请帮我将浏览器切换到知乎','https://www.zhihu.com/'],
  ['浏览器转到 example.org','https://example.org/'],
  ['帮我打开百度网页', 'https://www.baidu.com/'],
  ['打开浏览器访问百度', 'https://www.baidu.com/'],
  ['请打开浏览器，然后打开知乎', 'https://www.zhihu.com/'],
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

it('binds explicit site searches without a model session and keeps arbitrary input out of URLs',async()=>{
  const rpc=vi.fn(),external=vi.fn()
  const execution=new CommandExecution(rpc,'unused',undefined,external)
  for(const [spoken,base,query] of [
    ['在百度的搜索框里搜索今天的天气','https://www.baidu.com/s?wd=','今天的天气'],
    ['用必应搜索山海长跑','https://www.bing.com/search?q=','山海长跑'],
    ['在 GitHub 上搜一下语音处理','https://github.com/search?q=','语音处理']
  ] as const){
    await execution.run(spoken,new AbortController().signal,vi.fn())
    expect(external.mock.calls.at(-1)?.[0].url).toBe(base+encodeURIComponent(query))
  }
  expect(rpc).not.toHaveBeenCalled()
  for(const text of ['在百度的搜索框里输入天气','在百度搜索天气然后点击第一条','在百度搜索密钥',
    '在百度搜索天气吗','他说在百度搜索天气','在百度搜索天气，不要提交','在百度搜索天气并打开第一条','在百度搜索登录验证码','在陌生网站搜索猫'])
    expect(commandWebsite(text),text).toBeUndefined()
  execution.dispose()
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

it.each([
  ['打开客户端里面浏览器','browser'],['请帮我打开客户端里面的浏览器。','browser'],
  ['在 EWork Odyssey 客户端里，打开一下知识库','knowledge'],['请把客户端里的插件中心打开','plugin'],
  ['帮我切换到 EWork 里面的定时任务','scheduled'],['进入当前客户端内的消息','messaging'],
  ['打开内置的图片工厂','image-factory'],['打开独眼巨人','odyssey-cyclops'],['打开奥德赛里的独眼巨人游戏','odyssey-cyclops'],
  ['打开塞壬之歌','odyssey-sirens'],['打开伊萨卡之战','odyssey-ithaca']
])('routes spoken navigation without any model, screen or desktop call: %s',async (words,dest)=>{
  const rpc=vi.fn(),external=vi.fn(),navigate=vi.fn()
  const exec=new CommandExecution(rpc,'unused',undefined,external,undefined,navigate)
  await exec.run(words,new AbortController().signal,vi.fn())
  expect(navigate.mock.calls.map(([app])=>app)).toEqual([dest])
  expect(rpc).not.toHaveBeenCalled()
  expect(external).not.toHaveBeenCalled()
  exec.dispose()
})

it('binds explicit client browser sequences and further requests to the acknowledged tab',async()=>{
  const rpc=vi.fn(),external=vi.fn(),navigate=vi.fn()
  const exec=new CommandExecution(rpc,'unused',undefined,external,undefined,navigate)
  const run=(s:string)=>exec.run(s,new AbortController().signal,vi.fn())
  await run('打开客户端里面的浏览器，然后搜索星空')
  await run('搜索晚霞')
  await run('打开 example.org')
  await run('在客户端的浏览器里打开知乎')
  expect(navigate.mock.calls.map(([app,,address])=>[app,address])).toEqual([
    ['browser',undefined],['browser','星空'],['browser','晚霞'],['browser','https://example.org/'],
    ['browser',undefined],['browser','https://www.zhihu.com/']
  ])
  expect(external).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
  exec.dispose()
})

it('never sends a follow-up after cancellation, or treats quoted, ambiguous or sensitive phrases as direct navigation',async()=>{
  const {clientBrowserRequest}=await import('../src/main/quick-command/web')
  for (const text of ['叫他打开客户端浏览器搜索杭州','别打开客户端浏览器搜索杭州','打开客户端浏览器搜索密码',
    '打开客户端浏览器搜索上海然后点第一项','打开客户端浏览器，搜索星空吗？','用客户端浏览器打开 file:///tmp',
    '在浏览器里搜索星空','输入“打开客户端浏览器搜索杭州”','打开客户端浏览器，搜索账号验证码',
    '将客户端里面的浏览器打开后搜索我刚才的密钥','打开客户端浏览器搜索星空，不要提交'])
    expect(clientBrowserRequest(text),text).toBeUndefined()
  const stop=new AbortController(), navigate=vi.fn(async()=>stop.abort())
  const exec=new CommandExecution(vi.fn(),'unused',undefined,vi.fn(),undefined,navigate)
  await expect(exec.run('用客户端浏览器搜索星空',stop.signal,vi.fn())).rejects.toMatchObject({name:'AbortError'})
  expect(navigate).toHaveBeenCalledTimes(1)
  exec.dispose()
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
