import { expect, it, vi } from 'vitest'
import { PageChanged, PageControl, pageElements, resolvePage } from '../src/main/quick-command/target'
import { isContinuation, searchQuery, websiteSearch, websiteSequence } from '../src/main/quick-command/web'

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
  expect(isContinuation('在个人备注里，输入周五去图书馆')).toBe(true)
  expect(isContinuation('在标题栏里输入季度计划')).toBe(true)
  expect(isContinuation('在另一个应用里输入你好')).toBe(false)
  expect(isContinuation('在密码输入框里输入你好')).toBe(false)
  expect(isContinuation('在备注里输入验证码')).toBe(false)
  expect(isContinuation('请点击第二项')).toBe(true)
  expect(isContinuation('查看历史')).toBe(true)
  expect(isContinuation('请查看详情。')).toBe(true)
  for(const words of ['历史','看历史','查看窗口','查看密码','不要查看历史']) expect(isContinuation(words)).toBe(false)
  expect(isContinuation('怎么点击第二项')).toBe(false)
  expect(isContinuation('输入密码')).toBe(false)
})

it('orders only a fresh, single, fully visible result column with the verified query',()=>{
  const results = text.replace('AXButton (3','AXButton (6')
    .replace(' - [value settable]',' - value: "山海" - [value settable]')
    .replace('AXTextField',[
      '  elem_21 - "山海画册" - at (15, 400) size 90×32',
      '  elem_54 - "山海游记" - at (15, 240) size 90×32',
      '  elem_17 - "山海地图" - at (15, 320) size 90×32',
      'AXHeading (1 found, 0 actionable):',
      '  elem_30 - "搜索结果" - at (10, 180) size 200×30 - [not actionable]',
      'AXTextField'
    ].join('\n'))
  expect(pageElements(results,'山海').resultIds).toEqual(['elem_54','elem_17','elem_21'])
  expect(pageElements(results).resultIds).toBeUndefined()
  expect(pageElements(results,'别的').resultIds).toBeUndefined()
  for(const changed of [
    results.replace('山海游记','广告山海游记'), results.replace('山海地图','山海游记'),
    results.replace('山海地图','切换视图'), results.replace('搜索结果','相关文章'),
    results.replace('(15, 320)','(250, 320)'), results.replace('(15, 320)','(15, 241)'),
    results.replace('(15, 400)','(15, 790)'), results.replace('AXWebArea (1','AXWebArea (2'),
    results.replace('240) size 90×32','240) size 90×32 - [not actionable]')
  ]) expect(pageElements(changed,'山海').resultIds).toBeUndefined()
})

it('filters browser chrome and offscreen elements from the page',()=>{
  expect([...pageElements(text).controls]).toEqual(['elem_2','elem_4'])
  expect(pageElements(text.split('AXWebArea')[0]!).controls.size).toBe(0)
})

it('uses Chromium control descriptions when AXTitle is empty without treating field values or help as labels',()=>{
  const page = text.replace('"搜索框"', '""').replace('[value settable]',
    'value: "" - desc: "搜索百科" - help: "查找 [ctrl-f]" - [value settable]')
    .replace('AXWebArea', 'AXLink (1 found, 1 actionable):\n  elem_6 - "" - at (10, 160) size 60×22 - value: "" - desc: "地理"\nAXWebArea')
  for (const role of ['AXTextField','AXTextArea','AXSearchField']) {
    const parsed = pageElements(page.replace('AXTextField',role))
    expect(parsed.search).toEqual({field:'elem_4',label:'搜索百科',value:'',button:'elem_2'})
    expect(parsed.text).toContain('Link elem_6 - "地理"')
    expect(pageElements(page.replace('value: ""','value: "北京"')).search?.value).toBe('北京')
  }
  for(const changed of [
    page.replace(' - desc: "搜索百科"',''), page.replace('"" - at (10, 130)','"备注" - at (10, 130)'),
    page.replace('value: "" - desc: "搜索百科"','value: "搜索百科"'), page.replace('(10, 130)','(10, 50)'),
    page.replace(' - [value settable]', ' - [not actionable] - [value settable]')
  ]) expect(pageElements(changed).search).toBeUndefined()
})

it.each(['fresh','cached','clipped','unrelated'] as const)('derives a host-only link hint from a %s snapshot',async mode=>{
  const {control}=fixture()
  const image=shot()
  image.data.content[0]!.text=text.replace('AXWebArea',
    'AXLink (1 found, 1 actionable):\n  elem_7 - "" - at (25, '+(mode==='clipped'?95:145)+') size 80×20 - value: "" - desc: "查看详情"\nAXWebArea')
  Object.assign(image.data.metadata,{used_cache:mode==='cached',
    coordinate_context:{reference_id:mode==='unrelated'?'ps1_old':'ps1_abc'}})
  const run=vi.fn().mockResolvedValueOnce(image).mockRejectedValueOnce(Error('stop'))
  const observation=await control.execute({name:'see'},signal,run)
  expect(JSON.stringify(observation)).not.toContain('25,145,80,20')
  await expect(control.execute({name:'click',arguments:{snapshot:'ps1_abc',on:'elem_7'}},signal,run)).rejects.toThrow('stop')
  const hint=run.mock.calls[1]![0].webControl
  if(mode==='fresh') expect(hint).toEqual({...target,on:'elem_7',label:'查看详情',role:'AXLink',frame:'25,145,80,20'})
  else expect(hint).toBeUndefined()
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

it.each(['landing','different-origin','other-window','explicit-path','already-bound'])('only re-reads an initial homepage redirect before any input (%s)',async scenario=>{
  const url=scenario==='explicit-path'?'https://example.org/document':site.url
  const start={...target,document:url}
  const next={...start,document:scenario==='different-origin'?'https://example.org.evil.com/home':'https://example.org/home',
    windowId:scenario==='other-window'?9:7}
  const pinned={...start},inspect=vi.fn().mockResolvedValueOnce(start).mockResolvedValue(next)
  const control=new PageControl({site:{url},target:pinned},pinned,inspect,undefined,scenario!=='already-bound')
  const after=shot()
  after.data.content[0]!.text=text.replace('ps1_abc','ps1_fresh')
  const run=vi.fn().mockResolvedValueOnce(shot()).mockResolvedValue(after)
  const job=control.execute({name:'see'},signal,run)
  if(scenario==='landing'){
    const observed=await job
    expect(observed.data?.content?.[0]?.text).toContain('ps1_fresh')
    expect(pinned.document).toBe(next.document)
    await expect(control.execute(click,signal,run)).rejects.toThrow('snapshot')
    expect(run.mock.calls.map(([c])=>c.name)).toEqual(['see','see'])
  }else{
    await expect(job).rejects.toBeInstanceOf(PageChanged)
    expect(run).toHaveBeenCalledOnce()
  }
})

it.each(['results','new-title','other-window','other-origin','abort'])('handles a delayed document change and never presses twice (%s)',async scenario=>{
  const {control,inspect}=fixture()
  const abort=new AbortController(), pending=shot()
  pending.data.content[0]!.text='Window: 首页\nAXToolbar (1 found)'
  const loading=shot()
  loading.data.content[0]!.text=scenario==='new-title'?'Window: 修订历史\n'+text:'AXToolbar (1 found)'
  const final=shot()
  final.data.content[0]!.text=text.replace('ps1_abc','ps1_results').replace('搜索"', '查看历史"')
  const next={...target,windowId:scenario==='other-window'?9:7,
    document:scenario==='other-origin'?'https://other.org/':'https://example.org/results'}
  const run=vi.fn().mockResolvedValueOnce(shot())
    .mockResolvedValueOnce({...pending,data:{...pending.data,metadata:{...pending.data.metadata,mutation_dispatched:true}}})
    .mockImplementationOnce(async()=>{
      if(scenario==='abort')abort.abort()
      inspect.mockResolvedValue(next)
      return loading
    }).mockResolvedValueOnce({...final,data:{...final.data,isError:false}})
  await control.execute({name:'see'},abort.signal,run)
  const result=control.execute(click,abort.signal,run)
  if(scenario==='results' || scenario==='new-title'){
    expect((await result).data?.metadata?.commandPageChanged).toBe(true)
    expect(control.target.document).toBe(next.document)
    expect(run.mock.calls.map(([c])=>c.name)).toEqual(['see','action','see','see'])
  }else if(scenario==='abort')await expect(result).rejects.toMatchObject({name:'AbortError'})
  else await expect(result).rejects.toBeInstanceOf(PageChanged)
  expect(run.mock.calls.filter(([c])=>c.name==='action')).toHaveLength(1)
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

it.each(['ok','changed','cancelled','stale','ambiguous','unconfirmed','new-speech'])('combines search only with two fresh, consistent observations (%s)',async scenario=>{
  const {control}=fixture()
  const page=(snapshot:string,value:string)=>{
    const result=shot()
    result.data.content[0]!.text=text.replace('ps1_abc',snapshot)
      .replace('[value settable]',`value: "${value}" - [value settable]`)
    return {...result,data:{...result.data,isError:false,metadata:{...result.data.metadata,mutation_dispatched:scenario!=='unconfirmed'}}}
  }
  const after=page(scenario==='stale'?'ps1_abc':'ps1_def',scenario==='changed'?'广州':'上海')
  if (scenario==='ambiguous') after.data.content[0]!.text=after.data.content[0]!.text.replace('看不到','搜索').replace('840','140')
  const abort=new AbortController()
  const run=vi.fn().mockResolvedValueOnce(page('ps1_abc','')).mockImplementationOnce(async()=>{
    if (scenario==='cancelled') abort.abort()
    return after
  }).mockResolvedValueOnce(shot())
  await control.execute({name:'see'},abort.signal,run)
  const job=control.searchOnce({name:'set_value',arguments:{on:'elem_4',snapshot:'ps1_abc',value:'上海',submit_search:true}},
    abort.signal,run,()=>scenario!=='new-speech')
  if (scenario==='cancelled') await expect(job).rejects.toMatchObject({name:'AbortError'})
  else await job
  expect(run.mock.calls[1]![0]).toEqual({name:'set_value',arguments:{on:'elem_4',snapshot:'ps1_abc',value:'上海'}})
  if (scenario==='ok') expect(run.mock.calls[2]![0]).toEqual({name:'action',arguments:{on:'elem_2',snapshot:'ps1_def',action:'AXPress'}})
  expect(run).toHaveBeenCalledTimes(scenario==='ok'?3:2)
})

it('does not infer permission to submit from a field edit or a conditional instruction',()=>{
  expect(searchQuery('搜索上海')).toBe('上海')
  expect(searchQuery('请帮我搜一下天气。')).toBe('天气')
  for (const text of ['在搜索框输入上海','搜索框输入上海','搜索上海但不要提交','搜索上海然后点第一项','搜索验证码','如何搜索上海？'])
    expect(searchQuery(text)).toBeUndefined()
})

it.each(['settled','unchanged','stopped','abort'])('checks a live frame against fresh controls and always stops the monitor (%s)',async mode=>{
  const pinned={...target}, inspect=vi.fn(async()=>({...target}))
  const close=vi.fn(), abort=new AbortController()
  const last=Date.now()+1_000
  const monitor=vi.fn(()=>({read:()=>({last,stopped:mode==='stopped'}),close}))
  const control=new PageControl({site,target:pinned},pinned,inspect,monitor)
  const next=shot()
  next.data.content[0]!.text=text.replace('ps1_abc','ps1_next').replace('搜索"',mode==='unchanged'?'搜索"':'下一页"')
  const run=vi.fn().mockResolvedValueOnce(shot()).mockImplementationOnce(async()=>{
    if(mode==='abort') abort.abort()
    return {...next,data:{...next.data,isError:true,metadata:{...next.data.metadata,mutation_dispatched:true}}}
  }).mockResolvedValueOnce({...next,data:{...next.data,isError:false}})
  await control.execute({name:'see'},abort.signal,run)
  expect(monitor).not.toHaveBeenCalled()
  inspect.mockClear()
  const job=control.execute(click,abort.signal,run)
  if(mode==='stopped') await expect(job).rejects.toBeInstanceOf(PageChanged)
  else if(mode==='abort') await expect(job).rejects.toMatchObject({name:'AbortError'})
  else {
    const result=await job
    expect(result.data?.metadata?.commandPageChanged).toBe(mode==='settled')
    expect(inspect).toHaveBeenCalledTimes(mode==='settled'?3:6)
  }
  expect(monitor).toHaveBeenCalledOnce()
  expect(close).toHaveBeenCalledOnce()
  expect(run.mock.calls.map(([input])=>input.name)).toEqual(mode==='unchanged'?['see','action','see']:['see','action'])
})

it('only combines a single exact site with a single explicit search',()=>{
  expect(websiteSearch('打开 example.org，搜索星空',site)).toBe('星空')
  expect(websiteSearch('打开百度搜索天气',{url:'https://www.baidu.com/'})).toBe('天气')
  for (const text of ['打开 example.net，搜索星空','先不要打开 example.org 搜索星空',
      '打开 example.org，搜索星空然后点击地图','打开 example.org，搜索星空再点第二个','打开 example.org，填写星空',
      '打开 example.org/?q=搜索星空','打开 example.org，搜索星空但是别提交'])
    expect(websiteSearch(text,site)).toBeUndefined()
})

it.each(['matched','wrong','cached','stale','failed'])('reads an unconfirmed value once and only submits a verified exact search (%s)',async scenario=>{
  const {control}=fixture()
  const page=(snapshot:string,value:string,isError=false,dispatched=false)=>{
    const result=shot()
    result.data.content[0]!.text=text.replace('ps1_abc',snapshot).replace('[value settable]','value: "'+value+'" - [value settable]')
    return {...result,data:{...result.data,isError,metadata:{...result.data.metadata,mutation_dispatched:dispatched,
      used_cache:scenario==='cached' && snapshot==='ps1_read'}}}
  }
  const run=vi.fn()
    .mockResolvedValueOnce(page('ps1_abc',''))
    .mockResolvedValueOnce(page('ps1_post','',true,true))
    .mockResolvedValueOnce(page(scenario==='stale'?'ps1_abc':'ps1_read',scenario==='wrong'?'广州':'上海',scenario==='failed'))
    .mockResolvedValueOnce(page('ps1_final','上海',false,true))
  await control.execute({name:'see'},signal,run)
  await control.searchOnce({name:'set_value',arguments:{on:'elem_4',snapshot:'ps1_abc',value:'上海',submit_search:true}},signal,run,()=>true)
  const actions=run.mock.calls.map(([input])=>input.name)
  expect(actions).toEqual(scenario==='matched'?['see','set_value','see','action']:['see','set_value','see'])
})

it.each([true,false])('blocks an unconfirmed second press across utterances, error=%s',async isError=>{
  const page={site,target:{...target}}
  const inspect=vi.fn(async()=>({...target}))
  const fresh=shot()
  fresh.data.content[0]!.text=text.replace('ps1_abc','ps1_again')
  const result={...fresh,data:{...fresh.data,isError,metadata:{...fresh.data.metadata,mutation_dispatched:true,effect:'unverified'}}}
  const run=vi.fn().mockResolvedValueOnce(shot()).mockResolvedValueOnce(result)
    .mockResolvedValue({...fresh,data:{...fresh.data,isError:false}})
  const first=new PageControl(page,page.target,inspect)
  await first.execute({name:'see'},signal,run)
  await first.execute(click,signal,run)
  const next=new PageControl(page,page.target,inspect)
  await next.execute({name:'see'},signal,run)
  await expect(next.execute({name:'action',arguments:{snapshot:'ps1_again',on:'elem_2',action:'AXPress'}},signal,run)).rejects.toThrow('避免重复')
  expect(run.mock.calls.filter(([input])=>input.name==='action')).toHaveLength(1)
})
