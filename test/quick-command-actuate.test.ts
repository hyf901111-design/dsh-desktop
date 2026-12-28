import { randomInt } from 'node:crypto'
import { build } from 'esbuild'
import { pathToFileURL } from 'node:url'
import { beforeAll, afterAll, expect, it, vi } from 'vitest'
import { disputedTabSearch, retryChoiceHint } from '../src/main/quick-command/choice-sequence'
import { controlIntent, pairedControl } from '../src/main/quick-command/interface-activation'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { interfaceCandidate } from '../src/main/quick-command/interface-intent'
import { categorySwitch, visibleListSwitch } from '../src/main/quick-command/interface-form'
import type { InterfaceRequest, InterfaceSnapshot } from '../src/shared/command-interface'

let browser: any
let bundle: string
beforeAll(async () => {
  const pw = await import(process.env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(process.env.PLAYWRIGHT_MODULE_PATH).href : 'playwright')
  bundle = (await build({
    write: false, bundle: true, format: 'iife', define: { 'process.env.NODE_ENV': '"production"' },
    loader: { '.svg': 'dataurl', '.css': 'text', '.png': 'dataurl' }, entryPoints: ['test/fixtures/siren-interface-browser.ts'],
  })).outputFiles[0]!.text
  browser = await pw.chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH })
}, 30000)
afterAll(async () => browser?.close())

async function fixture(surface = 'scheduled') {
  const page = await browser.newPage({ viewport: { width: 1320, height: 800 } })
  await page.route('**/*', (route: any) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><body></body>' }))
  await page.goto('https://fixture.test/')
  await page.addScriptTag({ content: bundle })
  await page.evaluate((target: string) => (window as any).land(target), surface)
  if (surface === 'knowledge') await page.locator('.knowledge-file-title').first().waitFor({ timeout: 3500 })
  const state = () => page.evaluate(() => (window as any).state())
  const probe = vi.fn(async (request: InterfaceRequest): Promise<InterfaceSnapshot> => {
    const view = await page.evaluate((req: InterfaceRequest) => (window as any).inspect(req), request)
    if (!view) throw Error('unconfirmed')
    return view
  })
  const navigate = vi.fn(async (action: unknown) => {
    if (typeof action === 'string' && ['plugin', 'scheduled', 'knowledge'].includes(action)) {
      await page.evaluate((to: string) => (window as any).land(to), action === 'plugin' ? 'integrations' : action)
      return
    }
    const ok = await page.evaluate((target: unknown) => (window as any).activate(target), action)
    if (!ok) throw Error('not activated')
    if (typeof ok === 'string' && ['scheduled','plugin','knowledge'].includes(ok))
      await page.evaluate((to: string) => (window as any).land(to), ok === 'plugin' ? 'integrations' : ok)
  })
  const interpret = vi.fn(async () => '{}')
  const ui = new ClientInterface(probe, navigate, () => true, interpret)
  const run = (text: string, local = text, heardAt = Date.now(), readOnly = false) =>
    ui.run({ text, local, heardAt, readOnly }, new AbortController().signal, () => {})
  return { page, state, run, probe, navigate, ui, interpret }
}

it.each([
  ['knowledge','library','再切到经验记忆','memory','现在切到文件资料','files'],
  ['scheduled','status','然后筛选已暂停的任务','paused','帮我只看已开启的任务','enabled'],
  ['integrations','category','现在切到技能标签','skills','切换到应用标签页','apps'],
] as const)('keeps short public switches within the mounted %s page',async(surface,field,a,x,b,y)=>{
  const {page,run,probe,navigate,interpret,state}=await fixture(surface)
  try{
    await run(a,a)
    expect((await probe({})).selected?.[field]).toBe(x)
    await run(a,b).catch(()=>{})
    expect((await probe({})).selected?.[field]).toBe(x)
    await run(b,b)
    expect((await probe({})).selected?.[field]).toBe(y)
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('can act on a previously explained task tab without touching the task or editor', async () => {
  const { page, run, state, interpret } = await fixture()
  try {
    expect(await run('任务里已暂停的入口在哪里？')).toContain('没有点击')
    expect((await state()).filter).toBe('all')
    expect(await run('那就点一下刚才你标出的那个', '点你刚才圈出来的那个')).toContain('已暂停')
    expect(await state()).toMatchObject({ filter: 'paused', focus: 'draft', text: '保留原稿', violations: [] })
    await expect(run('再点它')).rejects.toThrow()
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('uses the exact visible choice instead of expanding a click into a row operation', async () => {
  const { page, run, state, interpret } = await fixture()
  try {
    expect(await run('帮我点一下已完成这个标签', '点击已完成标签')).toContain('已完成')
    expect(await state()).toMatchObject({ filter: 'completed', focus: 'draft', violations: [] })
    expect(await run('顺手切到已开启这一栏', '切换到已开启标签页')).toContain('已开启')
    expect(await state()).toMatchObject({ filter:'enabled',focus:'draft',violations:[] })
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('opens a colloquially named tab only under its explicit owning page', async () => {
  const { page, run, state, probe, navigate, interpret } = await fixture('scheduled')
  try {
    await run('立马帮我把知识库的经验记忆标签翻出来。','帮我把知识库里面的经验记忆标签翻出来')
    expect((await probe({})).selected?.library).toBe('memory')
    await run('哎，快去插件中心，给我瞧瞧应用那个分类吧')
    expect((await probe({})).selected?.category).toBe('apps')
    await run('帮我切到定时任务里的已暂停标签页')
    expect((await state()).filter).toBe('paused')
    expect(navigate.mock.calls.filter(([v]) => typeof v === 'string').map(([v]) => v))
      .toEqual(['knowledge','plugin','scheduled'])
    const count=navigate.mock.calls.length
    const phrase='快把插件中心的技能分类调出来'
    for(const other of [
      '快把插件中心的应用分类调出来','快把知识库的技能分类调出来','切到插件中心',
      phrase+'再搜合同',phrase+'吗？',phrase+'还是算了','同事说'+phrase,'不要'+phrase,
      '快把插件中心的技能分类里的第二个调出来','快把插件中心的技能分类删掉',
    ]) await expect(run(phrase,other),other).rejects.toThrow()
    await expect(run('把知识库的技能分类调出来')).rejects.toThrow()
    await expect(run('去插件中心看看经验记忆标签')).rejects.toThrow()
    expect(navigate).toHaveBeenCalledTimes(count)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it.each([
  ['knowledge','library','顺手替我选回经验记忆那个标签','memory','接下来替我换回文件资料那个标签','files'],
  ['knowledge','library','然后换到经验记忆那一栏','memory','帮忙切换回文件资料这个选项卡','files'],
  ['scheduled','status','给我切回已暂停这个页签','paused','换到已开启那栏','enabled'],
  ['integrations','category','请选回应用这个选项卡','apps','再换回技能那一栏','skills'],
] as const)('commits a spoken return to a visible %s list tab without reading the right panel',async(surface,field,a,x,b,y)=>{
  const {page,run,probe,navigate,interpret,state}=await fixture(surface)
  try{
    for (const [text,id] of [[a,x],[b,y]] as const){
      await run(text,text)
      expect((await probe({})).selected?.[field]).toBe(id)
    }
    expect(interpret).not.toHaveBeenCalled()
    await run(a,b).catch(()=>{})
    expect((await probe({})).selected?.[field]).toBe(y)
    for(const text of ['请不要'+a,'他说“'+a+'”',a+'了吗？',a+'不用了',a+'下方的第二条记录',a+'然后算了']){
      await run(text,text).catch(()=>{})
      expect((await probe({})).selected?.[field],text).toBe(y)
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it.each([
  ['knowledge','library','来吧，帮忙换到经验记忆这一项','memory','麻烦调成文件资料','files'],
  ['knowledge','library','替我把经验记忆这栏打开','memory','赶紧切到文件资料那一个选项','files'],
  ['scheduled','status','请把已开启这个标签打开','enabled','我要看全部这一栏','all'],
  ['scheduled','status','换回，已暂停那一页','paused','劳驾换到已完成选项卡','completed'],
  ['integrations','category','来吧，切换到应用那一页','apps','现在调成技能','skills'],
  ['integrations','category','把 MCP 那一栏打开','mcp','请换到插件那一个选项','plugins'],
] as const)('understands a complete visible %s option with a colloquial role or inverted order',async(surface,field,a,x,b,y)=>{
  const {page,run,probe,navigate,interpret,state}=await fixture(surface)
  try{
    for(const [text,id] of [[a,x],[b,y]] as const){
      expect(visibleListSwitch(text,surface),text).toBe(field+'.'+id)
      await run(text,text)
      expect((await probe({})).selected?.[field],text).toBe(id)
    }
    expect(interpret).not.toHaveBeenCalled()
    await run(a,b).catch(()=>{})
    expect((await probe({})).selected?.[field]).toBe(y)
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('leaves tab questions, arbitrary values, task switches and ambiguous all commands outside the fixed list',()=>{
  for(const text of ['把全部打开','把全部都打开','我要看全部','调成全部','选回全部','把已暂停打开','把已开启的任务打开',
    '请将已暂停那栏全部打开','把插件中心打开','请把文件资料打开','我要看应用','来吧，把应用的文件打开','我要看应用那一页吗',
    '把应用那个标签打开之后呢','切到文件资料这项？','就说换到应用那一页','换到技能分类算了','调成技能文件',
    '搜索栏调成经验记忆','我之前说请调成应用','把搜索词换到技能','把“切换到技能”写上去','切到应用那栏然后开启全部']){
    for(const mode of ['knowledge','scheduled','integrations','note','research']){
      expect(visibleListSwitch(text,mode),text).toBeUndefined()
    }
  }
})

it.each([
  ['integrations','category',[
    ['嘿，搭档，快帮我把技能这个分类给点开呗！','skills'],
    ['应用那栏帮我点下，在分类里面。','apps'],
    ['选分类这儿我要MCP啊。','mcp'],
    ['换个分类，就选插件那个吧。','plugins'],
    ['快，在分类里点技能嘛，就这！','skills'],
  ]],
  ['scheduled','status',[
    ['行，现在任务状态那一栏给我选已完成吧。','completed'],
    ['嘿，助手，快把状态筛选改成已开启吧！','enabled'],
    ['帮我把任务状态筛选成全部吧，就这一个操作。','all'],
  ]],
  ['knowledge','library',[
    ['嘿，搭档，快把经验记忆这个标签给点开呗！','memory'],
    ['嘿助手，快帮我把文件资料这个页签给点开呗！','files'],
  ]],
] as const)('binds addressed selectors to the active %s page without guessing other targets',async(surface,field,steps)=>{
  const {run,probe,page,state}=await fixture(surface)
  try {
    for(const [words,id]of steps) {
      await run(words,words.replace(/[，。！]/gu,''))
      expect((await probe({})).selected?.[field],words).toBe(id)
    }
    const prior=(await probe({})).selected
    const first=steps[0][0]
    for(const other of [steps[1][0],first+'等一下',first+'改天吧',first+'再把第一项打开']) {
      await run(first,other).catch(()=>undefined)
      expect((await probe({})).selected,other).toEqual(prior)
    }
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('binds a spoken tab role to one literal option only in its visible list',()=>{
  expect(visibleListSwitch('麻烦帮我切到技能那一栏','integrations')).toBe('category.skills')
  expect(visibleListSwitch('换到已完成那栏','scheduled')).toBe('status.completed')
  expect(visibleListSwitch('请切到文件资料这个选项卡','knowledge')).toBe('library.files')
  for(const text of ['把标签改名为应用','切到技能这页了吗','告诉我切到技能那栏是什么意思','不要切到技能那个标签',
    '切到应用分类，然后禁用','切换到应用分类还是插件','切到第二栏','切到应用那个标签？','切到应用标签下的搜索框',
    '切到文件资料分类','切到已完成分类','点应用图标','切到插件中心','切到左边应用那一栏','切到技能标签了'])
   for(const scope of ['integrations','knowledge','scheduled'])
    expect(visibleListSwitch(text,scope),text).toBeUndefined()
  for(const scope of ['knowledge','scheduled','note',undefined])
   expect(visibleListSwitch('请切换到应用那个标签',scope)).toBeUndefined()
})

it('switches categories on the mounted page before the next search and leaves explicit launches alone',async()=>{
  const {page,run,state,probe,navigate,interpret}=await fixture('integrations')
  try {
    await run('点MCP标签')
    expect((await probe({})).selected?.category).toBe('mcp')
    const before=navigate.mock.calls.length
    for (const [text,id] of [
      ['请帮我切到插件','plugins'],['请你切换到应用','apps'],
      ['麻烦帮我切到技能那一栏','skills'],['切到MCP页签','mcp'],
      ['请切换到应用这个选项卡','apps'],['再换到插件分类','plugins'],
      ['先换到技能','skills'],['再切回mcp','mcp'],['然后换回插件吧','plugins'],
    ] as const) {
      expect(interfaceCandidate(text,'integrations'),text).toBe(true)
      await run(text,text+'。')
      expect((await probe({})).selected?.category,text).toBe(id)
    }
    await run('然后搜索框填上会议','然后搜索框填上会议。')
    const view=await probe({})
    expect(view.selected?.category).toBe('plugins')
    expect((await probe({token:view.token,matchSearch:'会议'})).searchMatches).toBe(true)
    await expect(run('切到应用','切到插件')).rejects.toThrow()
    expect((await probe({})).selected?.category).toBe('plugins')
    for(const words of ['切换到插件中心','打开插件','切到左侧的插件','切到插件，算了','先别切到技能',
      '别人说切到应用','切到应用吗','切到插件然后禁用','帮我切到插件再打开第二项','切到插件还是技能'])
      expect(categorySwitch(words),words).toBeUndefined()
    expect(interfaceCandidate('请帮我切到插件','scheduled')).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(before)
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it.each([
  ['knowledge','library','memory','选标签经验记忆','选标签，经验记忆。'],
  ['knowledge','library','memory','请选一下页签里面那个经验记忆','请选一下页签里面那个经验记忆。'],
  ['integrations','category','apps','帮我选分类里的应用','帮我选分类里的应用。'],
  ['integrations','category','skills','请从类别那儿挑选技能','请从类别那儿，挑选技能。'],
  ['integrations','category','apps','快我要选应用分类里面的','快，我要选应用，分类里面的。'],
  ['integrations','category','apps','请在分类里把应用点开','请在分类里把应用点开。'],
  ['knowledge','library','memory','帮我挑选经验记忆标签里面的','帮我挑选经验记忆，标签里面的。'],
  ['scheduled','status','paused','点状态里的已暂停','点状态里的已暂停。'],
])('selects the given role and label only inside the active list %s %s %s',async (surface,field,value,local,remote)=>{
  const {run,page,probe,state,navigate,interpret}=await fixture(surface)
  try{
    expect(controlIntent(local)).toMatchObject({names:[field+'.'+value],area:'center'})
    expect(controlIntent(remote)).toMatchObject({names:[field+'.'+value],area:'center'})
    for(const mismatch of [local+'吗？','他说'+local,local+'，等等',local+'再选全部','我不'+local]){
      await expect(run(remote,mismatch)).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    await run(remote,local)
    expect((await probe({})).selected).toMatchObject({[field]:value})
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate.mock.calls[0]![0]).toMatchObject({kind:'visible'})
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it.each(['scheduled','integrations'])('separates the spoken list location from a literal query in %s',async surface=>{
  const {run,page,probe,state}=await fixture(surface)
  try{
    const field=page.locator(surface==='scheduled'?'.st-search input':'.ig-search input[name=query]').first()
    const before=(await probe({})).selected
    for(const [text,term] of [
      ['再搜一下列表里的供应商','供应商'],
      ['搜索当前列表中的活动预算','活动预算'],
      ['帮我查找这个列表里面的邀约','邀约'],
      ['搜索“列表里的账单”','列表里的账单'],
    ]){
      await run(text+'。',text)
      expect(await field.inputValue(),text).toBe(term)
    }
    await expect(run('搜一下列表里的展览','搜一下列表里的展厅')).rejects.toThrow()
    expect(await field.inputValue()).toBe('列表里的账单')
    expect((await probe({})).selected).toMatchObject(before??{})
    expect((await state()).violations).toEqual([])
  }finally{await page.close()}
})

it('binds a fronted option to its exact selector before accepting a trailing selection verb', async () => {
  const {page,run,state,probe,navigate,interpret}=await fixture('integrations')
  try {
    for(const words of ['把应用这个分类选中','把技能那个分类给我选上','把 MCP 这个分类给选上','把已开启那个状态选上'])
      expect(controlIntent(words),words).toBeUndefined()
    await run('把应用这个分类选中','把应用这个分类选中。')
    expect((await probe({})).selected?.category).toBe('apps')
    await run('把MCP那个分类给我选上','把 MCP 那个分类给我选上。')
    expect((await probe({})).selected?.category).toBe('mcp')
    for (const other of ['把应用那个分类选上吗？','把技能这个分类选上','把应用那个状态选上',
      '听说把应用那个分类选上','把应用那个分类选上再打开第二个','把应用那个分类选上不对算了',
      '把应用那个分类选上以后会怎样','把应用那个分类选上了']) {
      await expect(run('把应用那个分类选上',other),other).rejects.toThrow()
    }
    expect((await probe({})).selected?.category).toBe('mcp')
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('checks the visible selector when the speaker appends a demonstrative to a label',async()=>{
  const {page,run,probe,state}=await fixture('integrations')
  try{
    await run('快把分类里技能那项点开','快把分类里技能那项点开')
    expect((await probe({})).selected?.category).toBe('skills')
    await run('请把分类里应用这一项选中。','请把分类里应用这一项选中')
    expect((await probe({})).selected?.category).toBe('apps')
    for(const peer of ['快把分类里技能那项点开','快把分类里插件那项点开吗','快把分类里插件那项点开再停用',
      '不要把分类里插件那项点开','他说快把分类里插件那项点开','快把分类里那项点开']){
      await expect(run('快把分类里插件那项点开',peer),peer).rejects.toThrow()
      expect((await probe({})).selected?.category,peer).toBe('apps')
    }
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('matches a named task filter before the verb without swapping state and type',async()=>{
  const {page,run,probe,state}=await fixture()
  try {
    await run('把组件任务这个类型选中')
    await run('把已开启这个状态选上')
    const text='把任务类型筛选改成全部类型就行。'
    for (const conflict of ['把任务类型筛选改成已暂停','请把任务状态筛选改成全局任务','把任务状态筛选改成全部类型',
        '任务类型给我换成已完成','把任务类型筛选改成全部类型，再把状态改成','请把任务类型筛选改成全部类型吗？']){
      await run(conflict).catch(()=>{})
      await run(conflict,text).catch(()=>{})
      await run(text,conflict).catch(()=>{})
      expect((await probe({})).selected,conflict).toMatchObject({status:'enabled',type:'component'})
    }
    await run(text,text.slice(0,-1))
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'all'})
    await run('任务状态给我换成已完成吧。','任务状态给我换成已完成吧')
    expect((await probe({})).selected).toMatchObject({status:'completed',type:'all'})
    await run('把任务类型筛选设为组件任务，接着状态筛选改成已暂停')
    expect((await probe({})).selected).toMatchObject({status:'paused',type:'component'})
    await run('把任务状态筛选成已开启')
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'component'})
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('checks the task field on a fronted option even for the two all labels',async()=>{
  const {page,run,probe}=await fixture()
  try {
    await run('帮我把组件任务这个类型选中')
    await run('把已开启这个状态选上')
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'component'})
    await expect(run('把全部类型那个状态选上')).rejects.toThrow()
    await expect(run('把已暂停那个任务类型选上')).rejects.toThrow()
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'component'})
  } finally {await page.close()}
})

it('binds each choice to the requested destination, even if the old page is showing a different tab', async () => {
  const { page, run, state, probe, navigate, interpret } = await fixture('integrations')
  try {
    expect(await run('打开定时任务，然后点击已完成的标签', '进入计划任务再点已完成按钮')).toContain('已完成')
    expect((await state()).filter).toBe('completed')
    expect(await run('点击已暂停的标签')).toContain('已暂停')
    expect((await state()).filter).toBe('paused')
    expect(await run('进入知识库，点击经验记忆选项卡')).toContain('经验记忆')
    expect((await probe({})).selected?.library).toBe('memory')
    expect(await run('打开插件中心，点一下技能这个标签')).toContain('技能')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(navigate.mock.calls.filter(([target]) => typeof target === 'string').map(([target]) => target))
      .toEqual(['scheduled', 'knowledge', 'plugin'])
    expect(await state()).toMatchObject({text:'保留原稿', violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('checks the named left shortcut and both clauses before a click followed by a destination choice', async () => {
  const { page, run, probe, navigate, state } = await fixture()
  try {
    const phrase = '请点一下左边的知识库，接着切到经验记忆'
    await expect(run(phrase)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await page.locator('aside').evaluate((side: HTMLElement) => {
      side.setAttribute('data-navigation-rail', '')
      side.insertAdjacentHTML('beforeend', '<button data-navigation-slot data-navigation-app="knowledge">知识库</button>')
    })
    for (const other of [
      '点左边的知识库', '点右边的知识库切到经验记忆', '打开知识库切到经验记忆', '点击左侧的插件中心选应用标签',
      '请点一下左边的知识库，接着切到文件资料', phrase + '算了', phrase + '然后把内容发送出去',
    ]) await expect(run(phrase, other), other).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r]) => r.change)).toBe(false)
    expect(await run(phrase, '轻点一下左边的知识库接着切到经验记忆')).toContain('经验记忆')
    expect((await probe({})).selected?.library).toBe('memory')
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate.mock.calls[0]?.[0]).toMatchObject({kind:'visible'})
    await run('麻烦你点一下左边的知识库，然后点击文件资料那一栏')
    expect((await probe({})).selected?.library).toBe('files')
    expect(navigate).toHaveBeenCalledTimes(2)
    await page.locator('aside').evaluate((side: HTMLElement) => {
      side.insertAdjacentHTML('beforeend', '<button data-navigation-slot data-navigation-app="knowledge">知识库</button>')
    })
    await expect(run(phrase)).rejects.toThrow()
    expect(navigate).toHaveBeenCalledTimes(2)
    expect((await probe({})).selected?.library).toBe('files')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally { await page.close() }
})

it('grounds a full public page and tab pair before launching even when the second verb is a switch',async()=>{
  const {run,page,probe,navigate,state}=await fixture('scheduled')
  try{
    const phrase='帮我打开知识库然后切到经验记忆'
    for(const peer of [phrase+'还是算了',phrase.replace('知识库','插件中心'),phrase.replace('经验记忆','文件资料'),
      phrase.replace('切到','别切到'),phrase+'然后搜文件',phrase.replace('经验记忆','应用'),phrase+'吧？','我说'+phrase])
      await expect(run(phrase,peer),peer).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await run(phrase,'帮我打开知识库，然后切到经验记忆。')
    expect((await probe({})).selected?.library).toBe('memory')
    await run('麻烦回到插件中心然后选中MCP按钮')
    expect((await probe({})).selected?.category).toBe('mcp')
    await run('去定时任务后选已完成这个标签')
    expect((await state()).filter).toBe('completed')
    await run('麻烦帮我进一下插件中心再点一下技能这一栏')
    expect((await probe({})).selected?.category).toBe('skills')
    await run('先调出知识库接着切到文件资料那一栏')
    expect((await probe({})).selected?.library).toBe('files')
    await run('我想去定时任务，然后把状态切成已暂停')
    expect((await state()).filter).toBe('paused')
    await run('请把插件中心打开，然后帮我把分类改成应用')
    expect((await probe({})).selected?.category).toBe('apps')
    await run('麻烦帮我把定时任务打开再帮我只看已开启的任务')
    expect((await state()).filter).toBe('enabled')
    await run('先去插件中心，选分类应用','先去插件中心选分类应用')
    expect((await probe({})).selected?.category).toBe('apps')
    await run('去知识库，选标签经验记忆。','去芝士库选标签经验记忆')
    expect((await probe({})).selected?.library).toBe('memory')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('binds a requested tab switch to the exact public owner without correcting the action or the label', async () => {
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  try {
    const words='去知识库，把标签换成经验记忆。'
    const peer='去芝士库把标签换成经验记忆'
    for(const near of [peer.replace('换成','切到'),peer.replace('标签','分类'),peer.replace('经验记忆','文件资料'),
      peer.replace('经验记忆','经验记意'),peer.replace('芝士库','只是哭'),peer+'取消',peer+'再搜一下北方',peer+'吗？']){
      await expect(run(words,near)).rejects.toThrow()
      await expect(run(near,words)).rejects.toThrow()
    }
    for(const bad of [peer,'打开资料夹把标签页换成经验记忆','去知识库把分类切到技能','去插件中心把页签换成文件资料'])
      await expect(run(bad)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(words,peer)
    expect((await probe({})).selected?.library).toBe('memory')
    await run('请进入知识库，然后将选项卡切换到文件资料','请进入知识库然后将选项卡切换到文件资料')
    expect((await probe({})).selected?.library).toBe('files')
    await run('打开插件中心，把页签换成技能')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('never starts the launch when the trailing click is unknown, unrelated or disputed', async () => {
  const { page, run, navigate, state, probe } = await fixture('knowledge')
  try {
    for (const phrase of ['打开定时任务，然后点击技能标签','打开插件中心，然后点击不认识的标签',
      '打开定时任务，再点刚才你标出的那个','打开定时任务，然后点击已完成标签再发送']) {
      await expect(run(phrase), phrase).rejects.toThrow()
    }
    await expect(run('打开定时任务，点击已完成标签','打开定时任务，点击已暂停标签')).rejects.toThrow()
    await expect(run('打开定时任务，点击已完成标签','打开定时任务')).rejects.toThrow()
    for(const near of ['去知识库选标签技能','去芝士库选标签文件资料','去芝士库点标签经验记忆','去芝士库选标签经验记忆吧？',
      '去芝士库选标签经验记忆然后搜月报','去芝士库选标签经验记忆不对','去只是哭选标签经验记忆','去芝士库选标签经燕记忆']){
      await expect(run('去知识库，选标签经验记忆。',near)).rejects.toThrow()
    }
    await expect(run('去芝士库选标签经验记忆','去芝士库选标签经验记忆')).rejects.toThrow()
    await expect(run('进入资料间，点一下标签经验记忆')).rejects.toThrow()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    expect((await probe({})).selected?.library).toBe('files')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿', violations:[]})
  } finally { await page.close() }
})

it('restricts same-name choices to their numbered hits, and respects a specifically named area', async () => {
  const { page, run, navigate, probe } = await fixture()
  try {
    await page.evaluate(() => {
      const side = document.querySelector('aside')!
      side.insertAdjacentHTML('beforeend','<button data-messaging-entry>聊天</button>')
      document.body.insertAdjacentHTML('beforeend','<div data-home-app-shortcuts style="position:fixed;bottom:8px"><button data-home-app="messaging">聊天</button></div>')
    })
    expect(await run('点击聊天按钮')).toContain('2 个')
    expect(navigate).not.toHaveBeenCalled()
    expect(await page.locator('[data-siren-numbers] span').allTextContents()).toEqual(['1','2'])
    const numbered = (value: number) => page.evaluate((value: number) =>
      (window as any).activate({kind:'numbers',value}),value)
    expect(await numbered(2)).toBe('messaging')
    expect(await numbered(1)).toBeFalsy()
    const before = await probe({resolveControl:{ names:['messaging'], area:'rail' }})
    await page.locator('aside').evaluate((side: HTMLElement) => side.insertAdjacentHTML('beforeend','<button data-messaging-entry>聊天</button>'))
    expect(await page.evaluate((token: string) => (window as any).activate({kind:'visible',token}), before.token)).toBeFalsy()
    await page.locator('aside [data-messaging-entry]').last().evaluate((node: HTMLElement) => node.remove())
    expect(await run('点击左侧栏的聊天按钮')).toContain('左侧栏')
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(probe.mock.calls.at(-1)?.[0]).toEqual({resolveControl:{names:['messaging'],area:'rail'}})
    expect(await run('点击首页上的聊天入口')).toContain('工作首页')
    expect(navigate).toHaveBeenCalledTimes(2)
  } finally { await page.close() }
})

it('binds full built-in page names only to the requested visible rail slot', async () => {
  const {page,run,navigate,probe,state}=await fixture()
  try {
    const ask='麻烦先打开左边的演示文稿'
    await expect(run(ask)).rejects.toThrow()
    await page.locator('aside').evaluate((el: HTMLElement)=>{
      el.setAttribute('data-navigation-rail','')
      el.insertAdjacentHTML('beforeend','<button data-navigation-slot data-navigation-app="presentation">演示</button>')
    })
    for (const peer of ['打开演示文稿','打开右边的演示文稿','先打开左侧的表格',ask+'别动',ask+'再新建一个',ask+'吗？'])
      await expect(run(ask,peer),peer).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(await run(ask,'请点击左侧栏的演示入口')).toContain('左侧栏')
    expect(navigate.mock.calls[0]?.[0]).toMatchObject({kind:'visible'})
    expect(probe.mock.calls.at(-1)?.[0]).toEqual({resolveControl:{names:['presentation'],area:'rail'}})
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('grounds a courtesy request for a left shortcut on both full readings',async()=>{
  const {page,run,ui,navigate,probe,state}=await fixture()
  try {
    const text='能不能帮我点一下左边的聊天'
    for(const peer of [text+'吗','点击左边的聊天','能不能帮我点一下聊天','能不能帮我点一下左边的表格',
      '能不能帮我点一下右边的聊天',text+'先别点',text+'然后发消息',text+'的位置在哪','他问'+text])
      await expect(run(text+'？',peer),peer).rejects.toThrow()
    await expect(ui.run({text},new AbortController().signal,vi.fn())).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await expect(run(text+'？',text)).rejects.toThrow(/对应控件/)
    await page.locator('aside').evaluate((el:HTMLElement)=>
      el.insertAdjacentHTML('beforeend','<button data-messaging-entry>聊天</button>'))
    expect(await run(text+'？',text)).toContain('左侧栏')
    expect(navigate).toHaveBeenCalledOnce()
    expect(probe.mock.calls.at(-1)?.[0]).toEqual({resolveControl:{names:['messaging'],area:'rail'}})
    for (const bad of ['请问能不能帮我点一下左边的聊天','能不能帮我点一下左边的文件','能不能帮我点一下左边的发送',
      '能不能帮我点一下左边的第二个','可不可以给我打开左侧的新建会话','能否替我点击左边聊天和设置'])
      expect(controlIntent(bad),bad).toBeUndefined()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('rejects replacement, action drift, covering layers, replay and mixed requests before activation', async () => {
  const { page, state, probe } = await fixture()
  try {
    const results = await page.evaluate(async () => {
      const api = window as any
      const req = { resolveControl: { names: ['status.paused'] } }
      const activate = (token: string) => api.activate({kind:'visible',token})
      const result = [await api.inspect({...req, change:{field:'status',value:'completed'}})]
      const target = document.querySelector<HTMLButtonElement>('[data-filter="paused"]')!
      const before = await api.inspect(req)
      const parent = target.parentElement!
      const substitute = target.cloneNode(true)
      target.replaceWith(substitute)
      result.push(await activate(before.token))
      parent.replaceChild(target, substitute)
      result.push(await activate(before.token))
      const changed = await api.inspect(req)
      target.style.transform = 'translateX(6px)'
      result.push(await activate(changed.token))
      target.style.transform = ''
      const blocked = await api.inspect(req)
      const layer = document.createElement('dialog')
      document.body.append(layer)
      layer.showModal()
      result.push(await activate(blocked.token))
      layer.remove()
      const expired = await api.inspect(req)
      const time = Date.now
      Date.now = () => time() + 3000
      result.push(await activate(expired.token))
      Date.now = time
      return result
    })
    expect(results.every((value: unknown) => !value)).toBe(true)
    expect((await state()).filter).toBe('all')
    expect(probe).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('can choose a numbered tab but never a task action or the draft send button', async () => {
  const { page, state } = await fixture()
  try {
    const result = await page.evaluate(async () => {
      const api = window as any
      const number = (value: number|string) => api.activate({kind:'numbers',value})
      if (!await number('show')) return
      const badges = [...document.querySelectorAll<HTMLElement>('[data-siren-numbers] span')]
      const hit = (selector: string) => {
        const box = document.querySelector(selector)!.getBoundingClientRect()
        return badges.find(item => Math.abs(item.offsetLeft - (box.right-13)) < 2 && Math.abs(item.offsetTop - (box.top-6)) < 2)
      }
      const chosen = Number(hit('[data-filter=paused]')?.textContent)
      return { row: !!hit('.st-quick-toggle'), send: !!hit('#send'), confirmed: await number(chosen), replay: await number(chosen) }
    })
    expect(result).toEqual({row:false,send:false,confirmed:true,replay:false})
    expect(await state()).toMatchObject({filter:'paused',focus:'draft',violations:[]})
  } finally { await page.close() }
})

it('requires a current pointer, consistent option and complete request across spoken word orders', async () => {
  const {page,run,state,interpret,navigate}=await fixture()
  try {
    await page.evaluate(()=>{(window as any).stopListening=(window as any).listen()})
    await page.locator('[data-filter=paused]').hover()
    const heardAt=Date.now()
    for(const text of [
      '先别点光标停留在的这个按钮',
      '把鼠标刚才现在指向的这个选项改成已暂停',
      '帮我把我鼠标之前所指的按钮切换到已暂停',
      '把鼠标指针现在所指的这个标签切到已完成',
      '帮我点按鼠标刚才指着的那个',
      '点一下指针悬停在的控件，再删除',
    ])await expect(run(text,text,heardAt)).rejects.toThrow()
    const words='鼠标指针现在悬停在的那个页签，帮我点一下，谢谢'
    await expect(run(words,'点击你刚才圈出的那个',heardAt)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({filter:'all',focus:'draft',violations:[]})
    expect(await run(words,'帮我点一下鼠标停留在的那个标签页',heardAt)).toContain('已暂停')
    expect(await state()).toMatchObject({filter:'paused',focus:'draft',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('rejects a pointer that left and returned between the first audio frame and a later result',async()=>{
 const {page,run,state}=await fixture()
 try {
  await page.evaluate(()=>{(window as any).stopListening=(window as any).listen()})
  const start=await state()
  const paused=page.locator('[data-filter=paused]')
  const other=page.locator('[data-filter=completed]')
  await paused.hover()
  const heardAt=Date.now()
  await other.hover()
  await paused.hover()
  const words='点一下我鼠标指着的这个按钮'
  await expect(run(words,words,heardAt)).rejects.toThrow()
  expect(await state()).toMatchObject({filter:start.filter,focus:'draft',violations:[]})
  expect(await run(words,words,Date.now())).toContain('已暂停')
  expect(await state()).toMatchObject({filter:'paused',focus:'draft',violations:[]})
 }finally{await page.close()}
})

it('rechecks a trusted hover and preserves a deliberate mark between two separate capture sessions', async () => {
  const { page, run, state } = await fixture()
  try {
    await page.evaluate(() => { (window as any).stopListening = (window as any).listen() })
    await page.locator('[data-filter=paused]').hover()
    const time = Date.now()
    expect(await run('点一下鼠标指着的这个按钮', '点击鼠标指着的这个', time)).toContain('已暂停')
    await page.locator('[data-filter=completed]').hover()
    await expect(run('点一下鼠标指着的这个按钮',undefined,time-100)).rejects.toThrow()
    expect((await state()).filter).toBe('paused')
    expect(await run('已完成标签在哪里')).toContain('没有点击')
    await page.evaluate(() => { (window as any).stopListening(); (window as any).listen() })
    expect(await run('点它')).toContain('已完成')
    expect(await state()).toMatchObject({filter:'completed',focus:'draft',violations:[]})
  } finally { await page.close() }
})

it('does not act on disputed, read-only or unsafe controls', async () => {
  const { page, run, state, navigate } = await fixture()
  try {
    await expect(run('点一下已暂停按钮','点一下已完成按钮')).rejects.toThrow()
    await expect(run('点一下已暂停按钮',undefined,undefined,true)).rejects.toThrow()
    await expect(run('点击新建任务按钮')).rejects.toThrow()
    await expect(run('点一下鼠标指着的那个')).rejects.toThrow()
    await expect(run('点击文件页签')).rejects.toThrow()
    expect((await state()).filter).toBe('all')
    expect(navigate).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it.each([['integrations', '点一下技能标签', 'category', 'skills'], ['knowledge','点击经验记忆按钮','library','memory']])(
  'uses the same checked activation on %s with no editing intent', async (surface, text, field, value) => {
    const { page, run, state, probe } = await fixture(surface)
    try {
      await run(text)
      expect((await probe({})).selected?.[field as 'library'|'category']).toBe(value)
      expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    } finally { await page.close() }
  })

it('requires a whole imperative and never extracts a click from a quote, question, compound or withdrawal', () => {
  for (const phrase of ['你不要点已暂停标签', '点击已暂停按钮了吗？', '点击已暂停按钮然后发送', '同事说点已暂停按钮',
    '点击“已暂停”按钮', '点刚才你标出来的那个，算了', '点击已完成按钮并卸载', '点一下这个', '我的任务已暂停'])
    expect(controlIntent(phrase), phrase).toBeUndefined()
})

it('resolves spoken follow-ups against the mounted list and keeps choices separate from the right pane', async () => {
  const { page, run, probe, state, interpret } = await fixture('integrations')
  try {
    for (const [speech, value] of [
      ['然后点 MCP 分类', 'mcp'],
      ['麻烦帮我选中插件那个标签', 'plugins'],
      ['劳驾，选一下技能这一栏', 'skills'],
      ['再选应用这个选项', 'apps'],
    ] as const) {
      await run(speech)
      expect((await probe({})).selected?.category, speech).toBe(value)
    }
    for (const text of ['选一下左边的文件资料', '选关闭按钮', '选一下标记的', '然后选一下这个', '选右侧的文件标签'])
      expect(controlIntent(text)).toBeUndefined()
    await expect(run('选一下技能标签','选一下插件标签')).rejects.toThrow()
    expect((await probe({})).selected?.category).toBe('apps')
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({ text: '保留原稿', focus: 'draft', violations: [] })
  } finally { await page.close() }
})

it('switches a named button only inside the mounted list and never treats 全部 as bulk activation',async()=>{
  const {page,run,probe,state,interpret,navigate} = await fixture()
  try {
    await run('切到已暂停按钮')
    expect(await state()).toMatchObject({filter:'paused'})
    await expect(run('切到全部按钮','切到已完成按钮')).rejects.toThrow()
    await expect(run('切到全部按钮','不要切到全部按钮')).rejects.toThrow()
    expect((await probe({})).selected?.status).toBe('paused')
    await run('麻烦切到全部按钮。','麻烦切到全部按钮')
    expect(await state()).toMatchObject({filter:'all', text:'保留原稿',violations:[]})
    for (const text of ['切到所有按钮','切到取消按钮','切到全部按钮然后执行','切到全部按钮吗？',
      '切到全部按钮，先不要','帮我把全部按钮都点一下','切到删除按钮'])
      expect(controlIntent(text),text).toBeUndefined()
    expect(interpret).not.toHaveBeenCalled()
    expect(navigate.mock.calls.map(([target])=>target)).toMatchObject([{kind:'visible'},{kind:'visible'}])
    expect(navigate.mock.calls[0]![0]).not.toEqual(navigate.mock.calls[1]![0])
  } finally {await page.close()}
})

it('scopes a bare switch to 全部 to the visible status tab without clearing unrelated filters',async()=>{
  const {page,run,state,probe,navigate,interpret} = await fixture()
  try {
    await run('把类型切到全局任务')
    await run('搜索夜间')
    await run('点击已暂停标签')
    await expect(run('然后切换到全部','然后切换到全部类型')).rejects.toThrow()
    expect(await state()).toMatchObject({filter:'paused'})
    await run('然后切换到全部。','然后切换到全部')
    expect((await probe({})).selected).toMatchObject({type:'global',status:'all'})
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    expect(navigate.mock.lastCall?.[0]).toMatchObject({kind:'visible'})
    for (const s of ['切到全部类型','切到全部再删除','切到全部吗','接着切到全部？','我没让你切到全部'])
      expect(controlIntent(s),s).toBeUndefined()
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it.each([
  ['scheduled','麻烦一下，选一下全部标签页','麻烦一下选一下全部标签页','status','all','已暂停'],
  ['knowledge','我决定了，点一下经验记忆这个页签','我决定了点一下经验记忆这个页签','library','memory','文件资料'],
  ['integrations','我想好了，点击 MC p 这个选项。','我想好了点击MCP这个选项','category','mcp','技能'],
  ['integrations','你赶紧把技能那个分类给我点开！','你赶紧把技能那个分类给我点开','category','skills','插件'],
  ['scheduled','先把已暂停那一栏选中','先把已暂停那一栏选中','status','paused','已完成'],
])('uses the exact named tab after an introductory phrase or a deferred verb, %s %s',async(surface,text,local,field,value,conflict)=>{
  const {page,run,probe,navigate,interpret,state,ui}=await fixture(surface)
  try {
    if (surface==='scheduled') {
      await run('把类型切到全局任务')
      await run('搜索夜间')
      await run('点击已完成标签')
    }
    const name = field+'.'+value
    navigate.mockClear()
    expect(controlIntent(text)).toEqual({names:[name],area:'center'})
    const other = local.replace(/全部|经验记忆|MCP|技能|已暂停/u,conflict)
    await expect(run(text,other)).rejects.toThrow()
    await expect(run(text,local+'先别动')).rejects.toThrow()
    await expect(ui.run({text},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run(text,local,Date.now(),true)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await run(text,local)
    expect((await probe({})).selected).toMatchObject({[field]:value})
    if(surface==='scheduled'){
      expect((await probe({})).selected).toMatchObject({type:'global'})
      expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    }
    expect(navigate).toHaveBeenCalledOnce()
    expect(navigate.mock.calls[0]?.[0]).toMatchObject({kind:'visible'})
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('keeps conversational choice prefixes off rows, arbitrary names, questions and consequential controls',()=>{
  for (const text of [
    '我想好了点击发送按钮','麻烦一下点击鼠标下面的那个','我想好了点击MCP这个选项吗',
    '麻烦一下点第三个标签','你赶紧把全部按钮点一下','你赶紧把全部分类都点开',
    '我决定了点删除按钮','直接把应用列表里的这个选中','请把应用那个分类点开然后安装',
    '他问麻烦一下选全部标签页','先把文件资料这个分类选中','你赶紧把技能那个分类点开？',
    '我想好了点击MCP这个选项，保持原样','我刚才想好了要点技能分类','先把应用和技能标签点开',
    '把已完成那个分类选中','先把经验记忆标签改成文件资料','麻烦一下，点击全部类型',
  ]) expect(controlIntent(text),text).toBeUndefined()
})

it('requires two matching polite requests for a visible fixed choice, including a final ASR question mark',async()=>{
  const {page,run,ui,state,probe,navigate,interpret} = await fixture('integrations')
  try {
    const words = '您能否替我选中技能这个分类'
    for(const other of [words.replace('技能','应用'),words+'吗',words+'稍等',words+'然后安装','选中技能这个分类'])
      await expect(run(words+'？',other)).rejects.toThrow()
    await expect(ui.run({text:words},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run(words+'？',words,Date.now(),true)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await run(words+'？',words)
    expect((await probe({})).selected?.category).toBe('skills')
    await run('可不可以给我选应用这一类','可不可以给我选应用这一类？')
    expect((await probe({})).selected?.category).toBe('apps')
    for(const s of [words+'吗？',words+'会怎样',words+'然后停用','问他'+words,words+'？再打开',words+'还是应用',
      '你能不能选技能','能不能帮我点发送','能不能替我选鼠标下面的','请问能不能帮我选技能','能不能帮我选左边的文件'])
      expect(controlIntent(s),s).toBeUndefined()
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('shows a requested public tab without interpreting questions, row attributes or names as a selection',async()=>{
  const {page,run,probe,navigate,state,interpret}=await fixture('integrations')
  try {
    for(const [phrase,words,expected] of [
      ['我想看一下应用这一栏里的内容。','我想看一下应用这一栏里的内容','apps'],
      ['让我瞧瞧技能分类里的插件吧','让我瞧瞧技能分类里的插件','skills'],
      ['我想要看看 M C P 这个分类下的工具','我想要看看MCP这个分类下的工具','mcp'],
      ['给我看看插件分类','给我看看插件分类','plugins'],
    ] as const) {
      await run(phrase,words)
      expect((await probe({})).selected?.category).toBe(expected)
    }
    await expect(run('让我看一下应用分类的列表','让我看看技能分类的列表')).rejects.toThrow()
    for(const s of ['看看技能分类有哪些','让我看看应用分类里的权限','看看应用分类里有几个插件',
      '想知道技能分类怎么用','我想看看是否启用了应用分类','我说给我看看应用分类','给我看看插件分类，不要切换',
      '给我看看应用分类还是技能分类','我想看插件分类下的内容吗','给我看看应用','我想看看文件资料分类',
      '我想看看已暂停这个分类','给我看看应用分类下的文件','给我看看经验记忆标签里的插件'])
      expect(controlIntent(s),s).toBeUndefined()
    expect(interpret).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledTimes(4)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
  const library=await fixture('knowledge')
  try {
    await library.run('让我看看经验记忆那一栏里的东西吧')
    expect((await library.probe({})).selected?.library).toBe('memory')
  } finally {await library.page.close()}
})

it('changes just the named search field on the current list after two complete readings', async () => {
  const { page, run, ui, probe, state } = await fixture('integrations')
  const text = '把当前搜索词改成产品目录'
  try {
    await run('把分类调成技能，搜索词填入翻译')
    const field = page.locator('.ig-search input[name=query]')
    probe.mockClear()
    for (const peer of [
      text.replace('目录','木录'), text.replace('当前搜索词','任务类型'), text.replace('改成','删除'),
      text + '再打开第一项', text + '不要了', text + '接着切到应用', text + '还是算了',
      text + '，说说有几个', text + '先等等', text + '并改成合同', text + '吗', '如果' + text,
    ]) await expect(run(text,peer),peer).rejects.toThrow()
    for (const suffix of ['接着切到应用','，再打开第一项','先等等','还是算了','不要了','然后删除','吗？'])
      await expect(run(text + suffix),suffix).rejects.toThrow()
    await expect(ui.run({text,heardAt:Date.now()},new AbortController().signal,()=>{})).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(await field.inputValue()).toBe('翻译')
    await run(text + '。',text)
    expect(await field.inputValue()).toBe('产品目录')
    await run('请把搜索框里的内容换成采购订单')
    expect(await field.inputValue()).toBe('采购订单')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally { await page.close() }
  const tasks = await fixture('scheduled')
  try {
    await tasks.run('把任务状态设为已暂停，搜索词改成夜间')
    await tasks.run('请把现在的关键词设置为晨间纪要。','请把现在的关键词设置为晨间纪要')
    expect(await tasks.page.locator('.st-search input').inputValue()).toBe('晨间纪要')
    expect((await tasks.probe({})).selected?.status).toBe('paused')
  } finally { await tasks.page.close() }
})

it.each(['integrations','scheduled'])('keeps a spoken query and an addressed erasure in the same %s list',async surface=>{
  const {run,page,probe,state,navigate}=await fixture(surface)
  try {
    const name = surface==='scheduled' ? '任务列表' : '插件中心'
    const other = surface==='scheduled' ? '插件中心' : '定时任务'
    const input=page.locator(surface==='scheduled'?'.st-search input':'.ig-search input[name=query]')
    const before=(await probe({})).selected
    const assign='我想要在当前列表里把检索词改成窗口服务'
    for(const peer of [assign+'先不改',assign.replace('服务','客服'),assign.replace('列表','表格')]) {
      await run(assign,peer).catch(()=>undefined)
      expect(await input.inputValue()).not.toBe('窗口服务')
    }
    await run(assign+'。',assign)
    expect(await input.inputValue()).toBe('窗口服务')
    const clear=name+'的搜索框里还有我刚才那几个字，快帮我抹了'
    for (const [a,b=a] of [[clear,clear.replace(name,other)],[clear.replace(name,other)],
      [clear,clear+'再选第一项'],[clear,clear+'等会'],[clear+'吗？'],[clear.replace('快帮我','我刚才')],
      [clear.replace('几个字','几个任务')],[clear.replace('抹了','先别抹了')],['听见他说'+clear]]) {
      await run(a!,b).catch(()=>undefined)
      expect(await input.inputValue(),a).toBe('窗口服务')
    }
    await run('好啦，'+clear+'。','好啦'+clear.replace('，',''))
    expect(await input.inputValue()).toBe('')
    await run('我想在这个列表中把关键词换成春季讲座')
    expect(await input.inputValue()).toBe('春季讲座')
    await run('当前列表的检索栏里面还留着刚刚输入的文字，替我擦掉吧。')
    expect(await input.inputValue()).toBe('')
    expect((await probe({})).selected).toEqual(before)
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it.each(['integrations','scheduled'])('replaces only the current %s list query after a whole spoken request',async surface=>{
  const {run,page,probe,state,ui}=await fixture(surface)
  try {
    const field=page.locator(surface==='scheduled'?'.st-search input':'.ig-search input[name=query]')
    const before=(await probe({})).selected
    for(const [words,value] of [
      ['把当前列表里的检索词改成春季培训。','春季培训'],
      ['麻烦你把列表中的搜索词换成供应商台账好吗？','供应商台账'],
      ['帮我去列表里把关键词改成质检单吧，现在就做。','质检单'],
      ['能不能帮我把列表里的检索词改成预算评审呢？','预算评审'],
      ['帮忙在列表中把巡检记录给搜出来吧，现在就做。','巡检记录'],
      ['给列表里把西区搜了。','西区'],
      ['能帮我把列表里的检索词改成培训纪要吗？谢谢！','培训纪要'],
      ['请把这个列表的查询词设为北站。','北站'],
      ['你把列表里的关键字换成abc-12','abc-12'],
    ] as const) {
      await run(words,words.replace(/[，。？！]/gu,''))
      expect(await field.inputValue(),words).toBe(value)
      expect((await probe({})).selected).toEqual(before)
    }
    const query='帮我把列表里的检索词改成预算评审吧'
    probe.mockClear()
    for (const bad of ['给列表里把南区搜了吗','你在列表里把南区搜了没','给列表里把已完成搜了？',
      '我刚才在列表里把客户服务搜了。','在列表里把早报和晚报搜了。',
      '刚才在这里搜了叶片来着','我上周就把营业记录搜索了呀','我昨天在列表里搜了财务记录来着。',
      '给列表里把新订单搜了不要改','给列表里把新订单搜了然后取消','帮我去列表里把西区搜了再打开']) {
      await run(bad).catch(()=>undefined)
      expect(await field.inputValue(),bad).toBe('abc-12')
    }
    for (const peer of [query.replace('评审','平审'),query.replace('列表','工作表'),query+'不要了',query+'另存为季度',
      query.replace('改成','清空'),query.replace('检索词','联系人'),query.replace('吧',''),query+'等等',query+'再打开第一项']) {
      await expect(run(query,peer),peer).rejects.toThrow()
    }
    await expect(ui.run({text:query,heardAt:Date.now()},new AbortController().signal,()=>{})).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(await field.inputValue()).toBe('abc-12')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('preserves a literal search assignment immediately following a full filter even without a pause',async()=>{
  const {run,page,probe,state}=await fixture('scheduled')
  try{
    const text='请把任务状态设为已开启，搜索词改成晨间纪要。'
    const other=text.replace(/[，。]/gu,'')
    for(const peer of [other.replace('晨间','城建'),other.replace('已开启','已暂停'),
      other.replace('改成晨间纪要',''),other+'接着切到已完成',other.replace('搜索词改成',''),
      other+'然后清空',other+'先不要动',other+'，告诉我有哪些',other.replace('已开启','全局任务')]){
      await expect(run(text,peer),peer).rejects.toThrow()
    }
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(text,other)
    expect((await state()).filter).toBe('enabled')
    expect(await page.locator('.st-search input').inputValue()).toBe('晨间纪要')
    await run('把任务类型调成组件任务，关键词设置为进度周报')
    expect((await probe({})).selected?.type).toBe('component')
    expect(await page.locator('.st-search input').inputValue()).toBe('进度周报')
    expect((await state()).filter).toBe('enabled')
    await run('状态筛选为已暂停，关键词换成采购')
    expect((await state()).filter).toBe('paused')
    expect(await page.locator('.st-search input').inputValue()).toBe('采购')
    await run('把类型设为全局任务然后搜索词改成盘点')
    expect((await probe({})).selected?.type).toBe('global')
    expect(await page.locator('.st-search input').inputValue()).toBe('盘点')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
  const other=await fixture('integrations')
  try{
    await other.run('你把分类调成技能，搜索词填入翻译。','你把分类调成技能搜索词填入翻译')
    expect((await other.probe({})).selected?.category).toBe('skills')
    expect(await other.page.locator('.ig-search input[name=query]').inputValue()).toBe('翻译')
  } finally {await other.page.close()}
})

it('binds an explicitly assigned search term to its named tab and checks the whole operation before switching',async()=>{
  const {run,page,probe,state}=await fixture('integrations')
  const text='在应用分类里把搜索词换成展厅'
  try {
    for(const other of [
      text.replace('应用','插件'),text.replace('展厅','展品'),text.replace('换成','删除'),text+'吗',
      text+'再安装',text+'先别动',text+'并且把名字改为大会',text+'还是算了',text.replace('把搜索词换成','搜'),
    ]) await expect(run(text,other),other).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run('在应用分类里，把搜索词换成展厅。',text)
    expect((await probe({})).selected?.category).toBe('apps')
    const field=page.locator('.ig-search input[name=query]')
    expect(await field.inputValue()).toBe('展厅')
    await run('技能分类下把搜索框里的内容改成翻译')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await field.inputValue()).toBe('翻译')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('checks an explicit category here against the active list and keeps a separate urgency phrase out of the search term',async()=>{
  const {run,state,probe,page,interpret} = await fixture('integrations')
  const show='插件中心这里给我显示技能这一类吧，现在就切。'
  const term='在应用分类里给我搜产品目录，马上。'
  const bare=term.replace(/[，。]/gu,'')
  try{
    await run('把分类改成MCP')
    expect((await probe({})).selected?.category).toBe('mcp')
    probe.mockClear()
    for(const other of [bare.replace('应用','插件'),bare.replace('目录','木录'),bare.replace('马上','现在'),
      bare.replace('马上',''),bare+'安装',bare+'还是算了',bare+'吗',bare.replace('马上','马上全部打开')])
      await expect(run(term,other),other).rejects.toThrow()
    for(const other of [show.replace('技能','应用'),show.replace('现在就切','不要切'),show+'算了',show.replace('插件中心','知识库')])
      await expect(run(show,other),other).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(show,show.replace(/[，。]/gu,''))
    expect((await probe({})).selected?.category).toBe('skills')
    await run('在插件中心里，帮我选应用这一类。')
    expect((await probe({})).selected?.category).toBe('apps')
    await run('插件中心这儿选中插件分类吧')
    expect((await probe({})).selected?.category).toBe('plugins')
    for (const q of ['插件中心这里给我显示技能这一类里的权限','在插件中心这里选应用分类吗','插件中心这里选技能之后安装',
      '他说插件中心这里选应用分类','插件中心这里选技能和应用分类','插件中心这里给我显示技能这一类有哪些'])
      expect(controlIntent(q),q).toBeUndefined()
    await run(term,bare)
    expect((await probe({})).selected?.category).toBe('apps')
    const field=page.locator('.ig-search input[name=query]')
    expect(await field.inputValue()).toBe('产品目录')
    await run('在技能分类里搜马上')
    expect(await field.inputValue()).toBe('马上')
    await run('在技能分类里搜采购马上')
    expect(await field.inputValue()).toBe('采购马上')
    await run('在应用分类里搜目录快点','在应用分类里搜目录，快点。')
    expect(await field.inputValue()).toBe('目录')
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally { await page.close() }
  const tasks=await fixture()
  try {
    await expect(tasks.run(show)).rejects.toThrow()
    expect(tasks.navigate).not.toHaveBeenCalled()
  } finally { await tasks.page.close() }
})

it('requires one intact selector when ASR punctuates a page or a public label',()=>{
  const a='快在插件中心分类里直接点开MCP'
  const b='快在插件。中心。分类里直接点开 MC p。'
  expect(pairedControl(a,b)).toBe(a)
  expect(pairedControl(b,a)).toBe(a)
  for(const [x,y] of [[b,b],[b,a.replace('中心','中。心')],[a,b+'别动'],[a,b.replace('。','？')],
    [a,b.replace(' MC p','应用')],[a,b.replace('点开','删')],['搜索月表','搜索月。表']])
    expect(pairedControl(x!,y!)).toBeUndefined()
})

it('binds conversational selector instructions only to a visible option in its own list',async()=>{
  for (const [mode,field,before,after,a,b] of [
    ['integrations','category','plugins','apps','快在分类里直接点应用','快，再分类里直接点应用。'],
    ['knowledge','library','files','memory','对把标签改成经验记忆吧','对，把标签改成经验记忆吧。'],
  ] as const) {
    const {page,run,probe,navigate,state}=await fixture(mode)
    try {
      for (const other of [b+'先别', '他说'+b, b.replace('。','？'), b.replace(/应用|经验记忆/u,'技能'),
        b.replace(/应用|经验记忆/u,'删除'), b.replace(/应用|经验记忆/u,'文件资料'), b+'然后安装']) {
        await run(a,other).catch(()=>{})
        expect((await probe({})).selected?.[field],other).toBe(before)
      }
      expect(navigate).not.toHaveBeenCalled()
      await run(a,b)
      expect((await probe({})).selected?.[field]).toBe(after)
      expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
      expect(navigate).toHaveBeenCalledTimes(1)
      expect(navigate.mock.calls[0]![0]).toMatchObject({kind:'visible'})
    } finally { await page.close() }
  }
})

it('binds a category-first choice to a complete literal list search with one fully heard operation',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  const a='快！在分类里挑应用，再把列表搜成产品目录。'
  const b='快在分类里挑应用在把列表收成产品目录'
  const query=page.locator('.ig-search input[name=query]')
  try{
    for(const [x,y] of [[b,b],[a,b.replace('目录','库存')],[a,b.replace('应用','技能')],
      [a,b.replace('挑','删')],[a,'快在分类里挑应用'],[a,b+'然后安装'],[a,'他说'+b],
      [a,b+'算了'],[a,b+'好吗'],[b,a.replace('再把','在把')],[a,b.replace('收成','收集')]]){
      await run(x!,y!).catch(()=>{})
      expect((await probe({})).selected?.category,y).toBe('plugins')
      expect(await query.inputValue(),y).toBe('')
    }
    await run(a,b)
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await query.inputValue()).toBe('产品目录')
    await run('在分类里挑技能那个，然后在列表里找找手册。','在分类里挑技能那个然后在列表里找找手册')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await query.inputValue()).toBe('手册')
    await run('快在分类里挑应用，然后在列表搜目录。','快在分类里挑应用然后再列表搜目录')
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await query.inputValue()).toBe('目录')
    await run('帮我把分类改成技能，再在列表里找找排版这个词。','帮我把分类改成技能在列表里找找排版这个词')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await query.inputValue()).toBe('排版')
    await run('帮我把分类改成应用，再在列表里找找目录这个词。','帮我把分类改成应用在列表里找找目录这个词')
    expect(await query.inputValue()).toBe('目录')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
  }finally{await page.close()}
})
it('searches inside a named category or task status only for two complete directed requests', async () => {
  const {page,run,state,probe,navigate,interpret,ui} = await fixture('integrations')
  try {
    const phrase='你能在技能分类里帮我查查排版吗'
    const final=phrase+'？'
    for(const other of [
      phrase.replace('技能','应用'),phrase.replace('排版','排班'),phrase+'然后安装',phrase.replace('帮我','教我'),
      '他说'+phrase,phrase+'，不用切换',phrase.replace('查查','启用'),'技能分类，搜排版',
    ]) await expect(run(final,other),other).rejects.toThrow()
    await expect(run(final,phrase,Date.now(),true)).rejects.toThrow()
    await expect(ui.run({text:phrase},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run('技能分类收排版')).rejects.toThrow()
    await expect(run('帮我在已完成的任务里搜晚报')).rejects.toThrow()
    for(const text of [
      '能在技能分类里面搜索历史吗？','在插件分类里查查有哪些','应用分类搜年度数据然后删除',
      '技能分类查一下版本','在技能分类里搜一下晚报先别动','在技能分类里搜一下口令再安装',
      '在技能分类里搜一下排版怎么办','在插件分类里帮我查查是否可用',
      '在应用分类里搜公报这句话','MCP分类查查数量','技能分类里找找权限','插件分类搜价格',
      '在应用分类里收集资料','你能在技能分类里搜一下工作日吗，算了','在技能分类里搜一下晚报才对',
    ]) {
      await run(text).catch(()=>undefined)
      expect(probe.mock.calls.some(([r])=>r.change),text).toBe(false)
    }
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(final,phrase)
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('排版')
    await run('应用分类，搜展厅。','应用分类收展厅')
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('展厅')
    expect(await run('你在技能分类里找找翻译，看看有哪些。','你在技能分类里找找翻译看看有哪些')).toContain('中英翻译')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
  const tasks=await fixture()
  try {
    await tasks.run('把类型切到全局任务')
    await tasks.run('麻烦在已完成的任务里搜索清点')
    expect((await tasks.probe({})).selected).toMatchObject({status:'completed',type:'global'})
    expect(await tasks.page.locator('.st-search input').inputValue()).toBe('清点')
    expect(await tasks.state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await tasks.page.close()}
})

it('hears an assignment of the current category without treating a report or task edit as a selector',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  try{
    const all=[['技能','skills'],['应用','apps'],['MCP','mcp']] as const
    const [label,id]=all[randomInt(all.length)]!
    const other=label==='技能'?'应用':'技能'
    const field=randomInt(2)?'分类':'类别'
    const text='嘿，快把当前'+field+'改成'+label+'吧！'
    const heard=text.replace(/[，！]/gu,'')
    for(const bad of [heard.replace(label,other),heard.replace(field,'任务状态'),heard+'算了',heard+'吗',
        '别'+heard,'他刚才说'+heard,heard+'然后安装',heard.replace('改成','是')]){
      await run(text,bad).catch(()=>{})
      expect((await probe({})).selected?.category,bad).toBe('plugins')
    }
    for(const bad of ['当前'+field+'是'+label+'吗','告诉我当前'+field,'如果把当前'+field+'改成'+label+'呢',
        '当前任务状态改成已暂停','别把当前'+field+'改成'+label]){
      await run(bad).catch(()=>{})
      expect((await probe({})).selected?.category,bad).toBe('plugins')
    }
    await run(text,heard)
    expect((await probe({})).selected?.category,text).toBe(id)
    for(const [name,key] of [...all,['插件','plugins'] as const]){
      const next='把当前'+field+'换成'+name
      for(const unsafe of [next.replace(field,'任务状态'),next.replace('换成','是'),next+'取消']){
        const selected=(await probe({})).selected?.category
        await run(next,unsafe).catch(()=>{})
        expect((await probe({})).selected?.category,unsafe).toBe(selected)
      }
      await run(next,next+'。')
      expect((await probe({})).selected?.category,next).toBe(key)
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('opens a named list matching a status without opening an item or changing its state',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  try{
    const label=randomInt(2)?'已暂停':'已完成',other=label==='已暂停'?'已完成':'已暂停'
    const lead=randomInt(2)?'帮我去看看':'我要看到'
    const text=lead+'定时任务里状态是'+label+'的'+(randomInt(2)?'那些':'项目')+'。'
    const spoken=text.slice(0,-1)
    for(const bad of [spoken.replace(label,other),spoken.replace('里状态是','里状态改成'),
        '别'+spoken,'他说'+spoken,spoken+'别去了',spoken+'再删除',spoken+'有几条',spoken+'吗']){
      await run(text,bad).catch(()=>{})
      expect(navigate,bad).not.toHaveBeenCalled()
    }
    await run(text,spoken)
    expect(navigate.mock.calls.map(([target])=>target),text).toEqual(['scheduled'])
    expect((await probe({})).selected?.status).toBe(label==='已暂停'?'paused':'completed')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('keeps a named category and its literal term together after a directional preposition',async()=>{
  const {page,run,state,probe,navigate} = await fixture('integrations')
  try {
    const label=randomInt(2)?'技能':'应用', other=label==='技能'?'应用':'技能'
    const term=['图标设计','简历整理','工业制图','段落排版'][randomInt(4)]!
    const text='到'+label+'这个分类里面，帮我查查'+term+'。'
    const heard=text.replace(/[，。]/gu,'')
    const query=page.locator('.ig-search input[name=query]')
    for(const bad of [heard+'吗',heard+'算了',heard+'再安装',heard+'有几个',heard+'能用吗',heard+'不用查了',
        heard.replace(term,'行程表'),heard.replace(label,other),'别'+heard,'他说'+heard,heard.replace('分类','状态'),heard.replace('这个','那个')]){
      await run(text,bad).catch(()=>{})
      expect((await probe({})).selected?.category,bad).toBe('plugins')
      expect(await query.inputValue(),bad).toBe('')
    }
    for(const bad of [heard+'吗',heard+'算了',heard+'再安装',heard+'有几个',heard+'还是算了',heard+'是否已安装',heard+'的用法',
        '别'+heard,'他说'+heard,heard.replace('分类','状态'),heard.replace('查查','看看有没有')]){
      await run(bad).catch(()=>{})
      expect((await probe({})).selected?.category,bad).toBe('plugins')
      expect(await query.inputValue(),bad).toBe('')
    }
    await run(text,heard)
    expect((await probe({})).selected?.category).toBe(label==='技能'?'skills':'apps')
    expect(await query.inputValue()).toBe(term)
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('accepts a literal list keyword assignment under the active files tab only',async()=>{
  const {page,run,probe,navigate,state}=await fixture('knowledge')
  try {
    const term=['展览清单','研发计划','物流报价','期末作业'][randomInt(4)]!
    const phrase='嘿，赶紧在文件资料标签下把列表里的检索词改成'+term+'！'
    const spoken=phrase.replace(/[，！]/gu,'')
    const query=page.locator('.knowledge-search input')
    for(const peer of [spoken+'算了',spoken+'吗',spoken+'然后清空',spoken+'并且发送',spoken.replace('检索词','关键词'),
      spoken.replace('文件资料','经验记忆'),spoken.replace(term,'合同目录'),spoken.replace('改成','换成'),'别'+spoken]){
      await run(phrase,peer).catch(()=>{})
      expect(await query.inputValue(),peer).toBe('')
    }
    for(const bad of [spoken+'吗',spoken+'算了',spoken+'先别改','有人说'+spoken,spoken.replace('文件资料','技能'),
      spoken.replace('检索词','文件名'),spoken.replace('标签下','文件中'),spoken.replace('改成','换成了')+'吗']){
      await run(bad).catch(()=>{})
      expect(await query.inputValue(),bad).toBe('')
    }
    await run(phrase,spoken)
    expect(await query.inputValue()).toBe(term)
    expect((await probe({})).selected?.library).toBe('files')
    expect(navigate).not.toHaveBeenCalled()
    await run('点击经验记忆标签')
    await expect(run(phrase,spoken)).rejects.toThrow()
    expect((await probe({})).selected?.library).toBe('memory')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('allows an explicit search inside the mounted files view without changing knowledge sections',async()=>{
  const {page,run,probe,state,navigate} = await fixture('knowledge')
  try {
    const text='您可以在文件资料这个标签里搜一下预算吗'
    await expect(run(text,text.replace('预算','预览'))).rejects.toThrow()
    await expect(run(text,text.replace('文件资料','经验记忆'))).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(text+'？',text)
    expect((await probe({})).selected?.library).toBe('files')
    expect(await page.locator('.knowledge-search input').inputValue()).toBe('预算')
    expect(probe.mock.calls.filter(([r])=>r.change).map(([r])=>r.change?.field)).toEqual(['search'])
    await run('点击经验记忆标签')
    await expect(run(text+'？',text)).rejects.toThrow()
    expect((await probe({})).selected?.library).toBe('memory')
    expect(navigate.mock.calls).toHaveLength(1)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('resolves a named option before a search and requires the full literal in both readings', async () => {
  const { page, run, probe, state } = await fixture()
  try {
    const request = '麻烦帮我选一下已暂停这个选项，然后在搜索框里输入夜间'
    for (const other of ['选一下已暂停这个选项', request.replace('夜间','晚间'), request.replace('已暂停','已完成')])
      await expect(run(request, other)).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(await run(request, '麻烦帮我选一下已暂停这个选项然后在搜索框里输入夜间')).toContain('已暂停')
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    expect(await state()).toMatchObject({ filter: 'paused', text: '保留原稿', violations: [] })
    await run('先筛选全部的任务')
    expect(await state()).toMatchObject({ filter: 'all', text: '保留原稿', violations: [] })
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
  } finally { await page.close() }
})

it('keeps a spoken continuation bound to an explicit list search field and literal', async () => {
  const { page, run, probe, state, interpret } = await fixture('integrations')
  try {
    const first = '接着在搜索框里输入播客'
    for (const other of [
      '接着在搜索框里输入博客', '接着在搜索框里输入播客，算了', '接着在搜索框里输入播客然后发送',
      '接着在草稿里输入播客', '接着在应用里面的搜索框里输入播客', '接着输入播客',
      '接着在搜索框里输入播客吗？', '接着在搜索框里输入播客别动', '不要在搜索框里输入播客',
    ]) await expect(run(first, other),other).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    for (const tail of ['算了','然后发送','别动','还是先别填','顺便打开设置','等等','吗？']) {
      const result = await run(first+tail).catch(() => undefined)
      if (result !== undefined) expect(result,tail).toBe('搜索框为空')
      expect(probe.mock.calls.some(([r])=>r.change),tail).toBe(false)
    }
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('')
    await run('接着，在搜索框里输入播客。',first)
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('播客')
    await run('接下来帮我在搜索栏填入译文')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('译文')
    expect(await state()).toMatchObject({ text: '保留原稿', violations: [] })
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('checks a redundant spoken role only after two identical full option names', async () => {
  const tab='选一下已开启那一栏'
  const rhyme='选一下，已开启纳依兰。'
  expect(pairedControl(tab,rhyme)).toBe(tab)
  expect(pairedControl(rhyme,tab)).toBe(tab)
  expect(pairedControl('点击经验记忆这一栏','点击经验记忆这衣兰')).toBe('点击经验记忆这一栏')
  for(const peer of ['选一下已开启哪一栏','选一下已开启那一栏吗','选一下已开启纳依兰，不用了',
    '选一下已开启这一栏','选一下已开启那一列','选一下已完成纳依兰','选一下以开启纳依兰',
    '选一下已开启纳依兰再搜索日历','我说选一下已开启纳依兰','选一下已开启那一栏？']){
    expect(pairedControl(tab,peer),peer).toBeUndefined()
  }
  expect(pairedControl('点一下发布那一栏','点一下发布纳一兰')).toBeUndefined()
  expect(pairedControl('搜索应用那一栏','搜索应用纳义栏')).toBeUndefined()
  const exact = '给我选一下技能这个页签'
  const heard = '给我选一下技能，这个夜间。'
  expect(pairedControl(heard, exact)).toBe(exact)
  expect(pairedControl(exact, heard)).toBe(exact)
  expect(pairedControl('点已完成那个按纽','点已完成那个按钮')).toBe('点已完成那个按钮')
  for(const other of [
    '给我选一下技能这个夜间吗？','给我选一下技能这个夜间，算了','给我选一下技能这个夜间然后发送',
    '给我选一下应用这个夜间','给我选一下技能那个夜间','给我选一下技能夜间','给我选一下这个夜间',
    '给我看一下技能这个夜间','给我选一下技能这个标签','如果给我选一下技能这个夜间',
  ]) expect(pairedControl(exact,other),other).toBeUndefined()
  expect(pairedControl('点发布这个按钮','点发布这个按纽')).toBeUndefined()
  expect(pairedControl('搜一下技能这个页签','搜一下技能这个夜间')).toBeUndefined()
  const {page,run,probe,state} = await fixture('integrations')
  try {
    await expect(run(exact+'然后搜索翻译',heard.slice(0,-1)+'然后搜索剪辑')).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(exact+'然后搜索翻译',heard.slice(0,-1)+'然后搜索翻译')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('翻译')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally { await page.close() }
})

it('requires a whole literal choice and identical imperative after a short disputed lead-in',async()=>{
  for(const [surface,field,id,literal,other] of [
    ['scheduled','status','paused','再切到已暂停这个页签。','在切到已暂停这个页签'],
    ['knowledge','library','memory','再选一下经验记忆标签页','在选一下，经验记忆标签页。'],
    ['integrations','category','skills','嗯点一下技能分类','n 点一下，技能分类。']
  ] as const){
    expect(pairedControl(literal,other)).toBe(literal)
    expect(pairedControl(other,literal)).toBe(literal)
    const {page,run,probe,state}=await fixture(surface)
    try {
      const text=pairedControl(other,literal)!
      await run(text,text)
      expect((await probe({})).selected?.[field]).toBe(id)
      expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    } finally {await page.close()}
    for(const changed of [other+'吗',other+'？',other+'取消',other+'再点应用',other+'然后搜月报',
        other.replace(/切到|选一下|点一下/u,'换到'),other.replace(/已暂停|经验记忆|技能/u,'全部'),
        '同事'+other,'别'+other,other.slice(1),other.replace(/这个页签|标签页|分类/u,'')]){
      expect(pairedControl(literal,changed),changed).toBeUndefined()
      expect(pairedControl(changed,literal),changed).toBeUndefined()
    }
  }
  for(const tail of ['点发布按钮','切到聊天','点击第二项','搜一下文件资料标签','点击技能分类并打开','选一下任务名称','打开定时任务','点击左侧的知识库']){
    expect(pairedControl('在'+tail,'再'+tail)).toBeUndefined()
    expect(pairedControl('n '+tail,'嗯'+tail)).toBeUndefined()
  }
})

it('never uses phonetic agreement to invent a control, page, area, click verb or literal value', () => {
  const exact = '点击已暂停按钮'
  for (const phrase of ['点击已完成按钮', '点击以赞停按钮', '点击以暂停按钮吗？', '点击以暂停按钮算了',
    '点击中间以暂停按钮', '打开定时任务再点击以暂停按钮', '输入点击以暂停按钮', '点机已暂停按钮',
    '点击以暂停按钮并发送', '搜索以暂停', '有人说点击以暂停按钮']) {
    expect(pairedControl(phrase, exact), phrase).toBeUndefined()
    expect(pairedControl(exact, phrase), phrase).toBeUndefined()
  }
  expect(pairedControl('点击以暂停按钮', '点击已赞停按钮')).toBeUndefined()
  expect(pairedControl('打开航线计算器', '打开航向计算器')).toBeUndefined()
  expect(pairedControl('点击聊天按钮', '点击聊填按钮')).toBeUndefined()
  expect(controlIntent('点击以暂停按钮')).toBeUndefined()
  const routed = '打开插件中心，再点技能标签'
  expect(pairedControl('打开插件中心载点技能标签。', routed)).toBe(routed)
  for (const changed of ['打开插件中心别点技能标签','打开插件中心在点应用标签','打开插件中心在点右侧技能标签',
    '进入插件中心在点技能标签', '打开插件中心在看技能标签', '打开定时任务在点技能标签','打开插件中心在点技能标签算了'])
    expect(pairedControl(changed, routed), changed).toBeUndefined()
})

it('checks a spoken page and filter before navigating to search, including the literal without a result', async()=>{
  const {page,run,navigate,probe,state,interpret}=await fixture('knowledge')
  try {
    const target='顺手帮我切换到定时任务那一页，筛选已暂停的任务，再帮我搜索框填上夜间'
    for(const other of [target.replace('已暂停','已开启'),target.replace('定时任务','插件中心'),target.replace('夜间',''),target+'先别动'])
      await expect(run(target,other)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    await run(target,target.replace(/，/gu,''))
    expect((await probe({})).selected?.status).toBe('paused')
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    await run('把插件中心调出来，再帮我点击应用选项卡，再帮我搜索框填上目录。','把插件中心调出来再帮我点击应用选项卡再帮我搜索框填上目录')
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('目录')
    expect(navigate.mock.calls.map(([target]) => target)).toEqual(['scheduled','plugin'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})
it('resolves the entire request before leaving, then reads only the selected and searched results', async () => {
  const { page, run, state, probe, navigate, interpret } = await fixture('knowledge')
  try {
    const reply = await run('打开定时任务，点击已暂停标签，搜晨报，再告诉我名字。', '打开定时任务点以暂停再搜索晨报然后告诉我名称')
    expect(reply).toMatch(/已暂停.*1 条.*东区晨报/u)
    expect(reply).not.toContain('西区晨报')
    expect((await probe({})).selected?.status).toBe('paused')
    expect(await page.locator('.st-search input').inputValue()).toBe('晨报')
    const tools = await run('去插件中心帮我点一下技能选项卡，搜排版，然后告诉我有哪些')
    expect(tools).toMatch(/技能.*2 项.*手册排版.*图文排版/u)
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('排版')
    expect(navigate.mock.calls.map(([target]) => target)).toEqual(['scheduled', 'plugin'])
    expect(await state()).toMatchObject({ text: '保留原稿', focus: 'draft', violations: [] })
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('keeps Latin tab spacing separate from a literal and corroborates short task filters before navigating',async()=>{
  const {page,run,navigate,probe,interpret}=await fixture()
  try{
    const plugin='去插件中心， M C P 分类，搜报表。',tasks='去定时任务，状态筛已暂停，搜一下夜间。'
    for(const [raw,heard] of [[plugin,'去插件中心MCP分类搜表格'],[plugin,'去插件中心应用分类搜报表'],
       [plugin,'去插件中心MCP分类搜报表先别动'],[tasks,'去定时任务状态筛已完成搜一下夜间'],
       [tasks,'去定时任务状态下已暂停搜一下间'],[tasks,'去定时任务状态筛已暂停搜一下夜间然后启动']]){
      await expect(run(raw!,heard!)).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(plugin,'去插件中心MCP分类搜报表')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('报表')
    expect((await probe({})).selected).toMatchObject({category:'mcp'})
    await run(tasks,'去定时任务状态筛已暂停搜一下夜间')
    expect((await probe({})).selected).toMatchObject({status:'paused'})
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    expect(navigate.mock.calls.map(([page])=>page)).toEqual(['plugin','scheduled'])
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('verifies a requested page, named scope, search verb and exact keyword before navigating',async()=>{
  const {page,run,probe,state,navigate,interpret}=await fixture()
  try{
    const first='请去插件中心，MCP分类，搜目录。'
    const heard='请去插件中心MCP分类so目录'
    for(const peer of [heard.replace('目录','名录'),heard.replace('MCP','插件'),heard+'然后打开',
      heard.replace('插件中心','定时任务'),heard.replace('请去插件中心',''),heard+'吗']) {
      await expect(run(first,peer),peer).rejects.toThrow()
    }
    for(const t of [heard,'去知识库，文件资料标签搜目录','打开插件中心，已完成的任务里查找清点',
      '去定时任务，技能分类搜排版','去插件中心，应用分类so文档']){
      await expect(run(t),t).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(first,heard)
    expect((await probe({})).selected?.category).toBe('mcp')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('目录')
    await run('切换到定时任务，然后在已完成的任务里搜清点')
    expect((await probe({})).selected?.status).toBe('completed')
    expect(await page.locator('.st-search input').inputValue()).toBe('清点')
    expect(navigate.mock.calls.map(([target])=>target)).toEqual(['plugin','scheduled'])
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('does not drop a leading click or retain row names after a new selection', async () => {
  const { page, run, state, probe, navigate, interpret } = await fixture()
  try {
    expect(await run('点击已暂停在搜索晨报')).toMatch(/已暂停.*1 条/u)
    expect((await probe({})).groups?.results?.names).toEqual(['东区晨报'])
    expect(await run('点击已开启，再告诉我结果的名字')).toMatch(/已开启.*西区晨报/u)
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({ text: '保留原稿', focus: 'draft', violations: [] })
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('declines a partial, conditional or disputed program before the first click, including a literal mismatch', async () => {
  const { page, run, state, probe, navigate, interpret } = await fixture()
  try {
    const before = await probe({})
    for (const phrase of [
      '点击已暂停然后搜', '点击已暂停搜索晨报再点已完成', '点击已暂停搜索晨报再退出', '点击已暂停搜索晨报还是夜报',
      '点技能标签搜索翻译', '打开插件中心点击技能搜索翻译再开通所有插件', '打开定时任务选中已暂停标签再搜晨报然后',
      '打开插件中心点技能然后帮我搜', '打开定时任务选中已开启然后删除全部', '如果打开插件中心点技能搜排版会怎样',
      '打开插件中心点技能搜排版算了', '点击已暂停再搜晨报然后告诉我所有任务的名字', '打开知识库点文件资料再搜晨报',
    ]) await expect(run(phrase), phrase).rejects.toThrow()
    const task = '打开定时任务点击已暂停标签搜晨报再告诉我名字'
    for (const other of ['打开定时任务搜索晨报再告诉我名字', '打开定时任务点已暂停', task.replace('晨报', '尘暴'),
      task.replace('暂停', '完成'), task.replace('点击', '点机'), task.replace('名字', '有几条'), task.replace('再告诉我名字', '')])
      await expect(run(task, other), other).rejects.toThrow()
    await expect(run(task, task, Date.now(), true)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([req]) => req.change)).toBe(false)
    expect((await probe({})).selected).toEqual(before.selected)
    expect(await state()).toMatchObject({ text: '保留原稿', focus: 'draft', violations: [] })
  } finally { await page.close() }
})

it('never applies one task filter when the rest of a spoken selector is unresolved',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture('scheduled')
  const client=new ClientInterface(probe,navigate,()=>true,interpret)
  const ask=(text:string,local=text.replace(/[，。]/gu,''))=>
    client.run({local,text},new AbortController().signal,vi.fn())
  try {
    const before=await probe({})
    for (const words of [
      '状态筛选框换到已暂停，然后把类型筛选框换到',
      '把状态筛选栏调到已暂停，类型改成',
      '请把任务状态筛选框设成已暂停，然后类型筛选栏改为不知道',
      '在任务类型里挑一下，选组件任务再直接打开',
      '从状态里挑一下，选已完成还是算了',
      '替我从任务类型里挑一下，选一下已完成',
      '从任务类型里找一下，选组件任务然后删除第一条',
    ]) {
      await ask(words).catch(()=>{})
      expect((await probe({})).selected,words).toEqual(before.selected)
    }
    expect(probe.mock.calls.some(([q])=>q.change)).toBe(false)
    await ask('任务状态改为已完成，然后类型筛选框换到组件任务')
    expect((await probe({})).selected).toMatchObject({status:'completed',type:'component'})
    await ask('请把任务类型筛选栏改成全部类型，状态筛选框换到已暂停。')
    expect((await probe({})).selected).toMatchObject({status:'paused',type:'all'})
    await ask('从任务类型里挑一下，选一下全局任务')
    await ask('帮我把任务状态筛成全部吧，现在就弄。','帮我把任务状态改成全部吧现在就弄啊')
    expect((await probe({})).selected).toMatchObject({status:'all',type:'global'})
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('uses the whole third reading only on the bound list, for one search field and one of the original terms', async () => {
  const { page, probe, navigate, interpret, state } = await fixture()
  const binding = {mode:'scheduled', ownerAccountId:'A', sessionId:'B', generation:'G'}
  const port = {current: vi.fn(() => binding), acquire: vi.fn()}
  const client = new ClientInterface(probe, navigate, () => true, interpret, port)
  const run = (searchWitness?:string) => client.run({text:'帮我搜一下晨报', local:'帮我搜一下城堡', binding, searchWitness}, new AbortController().signal, vi.fn())
  try {
    await expect(run()).rejects.toThrow()
    await expect(run('展厅')).rejects.toThrow()
    expect(probe.mock.calls.some(([req]) => req.change)).toBe(false)
    await run('晨报')
    expect(await page.locator('.st-search input').inputValue()).toBe('晨报')
    port.current.mockReturnValue({...binding,generation:'other'})
    await expect(run('城堡')).rejects.toThrow()
    expect(await page.locator('.st-search input').inputValue()).toBe('晨报')
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it.each(['scheduled','integrations'] as const)('enforces a recovered search verb strictly within one mounted box (%s)', async mode=>{
  const {page,probe,navigate,state,interpret}=await fixture(mode)
  const binding={mode,ownerAccountId:'A',sessionId:'B',generation:'G'}
  const port={current:vi.fn(()=>binding),acquire:vi.fn()}
  const target={area:'center' as const,name:'query' as const}
  const live={sequence:27,targets:[target],wait:vi.fn()}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,port,live)
  const local='现在查找档案',text='现在查招档案。'
  const submit=(searchScene?:number,searchWitness?:string,readOnly=false)=>
    client.run({text,local,searchScene,searchWitness,binding,readOnly},new AbortController().signal,vi.fn())
  try {
    const before=await probe({})
    for (const [scene,word,read] of [[26,'档案'],[27,'档案',true],[27,'台账'],[undefined,'档案']] as const)
      await expect(submit(scene,word,read)).rejects.toThrow()
    live.targets=[target,target]
    await expect(submit(27,'档案')).rejects.toThrow()
    expect(probe.mock.calls.some(([q])=>q.change)).toBe(false)
    live.targets=[target]
    await submit(27,'档案')
    const after=await probe({})
    expect((await probe({token:after.token,matchSearch:'档案'})).searchMatches).toBe(true)
    expect(after.selected).toEqual(before.selected)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it.each(['scheduled','integrations'] as const)('requires one still visible center box for a witnessed assignment (%s)',async mode=>{
  const {page,probe,navigate,state,interpret}=await fixture(mode)
  const binding={mode,ownerAccountId:'A',sessionId:'B',generation:'G'}
  const port={current:vi.fn(()=>binding),acquire:vi.fn()}
  const target={area:'center' as const,name:'query' as const}
  const live={sequence:23,targets:[target],wait:vi.fn()}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,port,live)
  const local='劳驾搜索框填上播客',text='劳驾搜索框填上波克。'
  const ask=(searchScene?:number,searchWitness?:string,a=local,b=text,readOnly=false)=>
    client.run({local:a,text:b,searchScene,searchWitness,binding,readOnly},new AbortController().signal,vi.fn())
  try{
    const before=await probe({})
    expect(client.visibleChoice(local)).toBe(23)
    for(const [scene,witness,d,h,read] of [
      [23,undefined],[22,'播客'],[undefined,'播客'],[23,'播报'],[23,'播客',local,text,true],
      [23,'播客',local+'先别做',text],[23,'播客',local,text.replace('填上','输入')],
    ] as const)await expect(ask(scene,witness,d,h,read)).rejects.toThrow()
    live.targets=[target,target]
    await expect(ask(23,'播客')).rejects.toThrow()
    live.targets=[]
    await expect(ask(23,'播客')).rejects.toThrow()
    live.targets=[target]
    expect(probe.mock.calls.some(([q])=>q.change)).toBe(false)
    await ask(23,'播客')
    const after=await probe({})
    expect((await probe({token:after.token,matchSearch:'播客'})).searchMatches).toBe(true)
    expect(after.selected).toEqual(before.selected)
    port.current.mockReturnValue({...binding,generation:'elsewhere'})
    await expect(ask(23,'波克')).rejects.toThrow()
    const next=await probe({})
    expect((await probe({token:next.token,matchSearch:'播客'})).searchMatches).toBe(true)
    expect(probe.mock.calls.filter(([q])=>q.change)).toHaveLength(1)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('keeps the same explicit tab and query verb for a short lookup with two spellings',()=>{
  const label='点击已暂停那个标签'
  const left=label+'再帮我查一下合眼'
  const right=label+'，再帮我查一下核验。'
  expect(disputedTabSearch(left,right)).toEqual({control:label,device:'合眼',hosted:'核验'})
  for (const altered of [right.replace('再','然后'),right.replace('帮我',''),right.replace('查一下','搜索'),
    right.replace('已暂停','已完成'),right.replace('核验','校验'),right.replace('。','吗？'),
    right.replace('核验','核验的状态'),right+'别动',right.replace('点击','选择')])
    expect(disputedTabSearch(left,altered),altered).toBeUndefined()
  for (const suffix of ['的权限','然后执行','有没有','的价格吗','算了','几项','的位置','的时间','用法'])
    expect(disputedTabSearch(left+suffix,right.slice(0,-1)+suffix)).toBeUndefined()
  expect(disputedTabSearch('帮我查一下合眼','帮我查一下核验')).toBeUndefined()
})

it('applies the verified lookup only in the original live task scene, preserving all other filters',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture('scheduled')
  const binding={mode:'scheduled',ownerAccountId:'A',sessionId:'B',generation:'G'}
  const port={current:vi.fn(()=>binding),acquire:vi.fn()}
  const live={sequence:32,targets:[{area:'center' as const,name:'status.paused' as const}],wait:vi.fn()}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,port,live)
  const local='点击已暂停那个标签再帮我查一下合眼'
  const text='点击已暂停那个标签，再帮我查一下核验。'
  const ask=(searchScene?:number,searchWitness?:string)=>
    client.run({local,text,searchScene,searchWitness,binding},new AbortController().signal,vi.fn())
  try {
    await expect(ask()).rejects.toThrow(/两种听法/)
    await expect(ask(31,'核验')).rejects.toThrow()
    await expect(ask(32,'校验')).rejects.toThrow()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    await ask(32,'核验')
    expect((await probe({})).selected).toMatchObject({status:'paused',type:'all'})
    expect(await page.locator('.st-search input').inputValue()).toBe('核验')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('revalidates the named tab before accepting a third full hearing on its disputed search term',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture('integrations')
  const binding = {mode:'integrations',ownerAccountId:'A',sessionId:'B',generation:'G'}
  const port = {current:vi.fn(()=>binding),acquire:vi.fn()}
  const live={sequence:5,targets:[{area:'center' as const,name:'category.mcp' as const}],wait:vi.fn()}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,port,live)
  const local='替我点击MCP按钮然后搜报表'
  const text='替我点击 MC p 按钮，然后搜爆表。'
  const speak=(searchWitness:string,searchScene?:number,a=local,b=text)=>
    client.run({local:a,text:b,binding,searchWitness,searchScene},new AbortController().signal,vi.fn())
  try {
    await expect(speak('报表')).rejects.toThrow()
    await expect(speak('报表',4)).rejects.toThrow()
    await expect(speak('报到',5)).rejects.toThrow()
    await expect(speak('报表',5,local.replace('点击','选中'))).rejects.toThrow()
    await expect(speak('报表',5,local.replace('按钮',''),text.replace('按钮',''))).rejects.toThrow()
    await expect(speak('报表',5,'打开插件中心再点技能按钮然后搜报表','打开插件中心再点技能按钮然后搜爆表')).rejects.toThrow()
    live.targets.push(live.targets[0]!)
    await expect(speak('报表',5)).rejects.toThrow()
    live.targets.pop()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    await speak('报表',5)
    expect((await probe({})).selected?.category).toBe('mcp')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('报表')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('repairs only the redundant box noun in a complete option plus literal, with both verbs intact',async()=>{
  const exact = '再帮我点击应用选项卡，再帮我搜索框填上目录。'
  const heard = '再帮我点击应用选项卡再帮我搜索矿填上目录'
  const {page,run,state,probe,navigate,interpret}=await fixture('integrations')
  try {
    for (const b of [heard.replace('填上','上'), heard.replace('应用','插件'), heard.replace('目录','道路'),
      heard.replace('搜索矿','搜索栏'),heard+'等一下',heard+'先别动',heard+'然后删除',heard+'吗？',
      heard.replace('点击','叫他点击'),heard.replace('填上','输入'),heard.replace('矿','里')])
      await expect(run(exact,b),b).rejects.toThrow()
    await expect(run(heard,heard)).rejects.toThrow()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    await run(exact,heard)
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('目录')
    await run('选一下技能标签在搜索筐里输入排版','选一下技能标签，在搜索框里输入排版')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('排版')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('corroborates a disputed keyword field only with the identical verb and one visible spelling',async()=>{
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  const input=page.locator('.st-search input')
  try{
    const first='再把搜索词换成潮汐'
    const device='再把搜索磁换成潮汐'
    for (const other of [device.replace('潮汐','潮夕'),device.replace('换成','改成'),device.replace('磁','窗'),
      device.replace('搜索','检索'),device+'吗',device+'然后清空',device+'先别动','别'+device]){
      await run(first,other).catch(()=>{})
      expect(await input.inputValue(),other).toBe('')
    }
    await expect(run('请把检索词改成社区','请把检索瓷改成社区')).rejects.toThrow()
    await run(first+'。',device)
    expect(await input.inputValue()).toBe('潮汐')
    await expect(run('请把检索词改成潮汐','请把检索瓷改成潮汐')).rejects.toThrow()
    await run('清空搜索框')
    await run('请把检索瓷改成核验','请把检索词改成核验。')
    expect(await input.inputValue()).toBe('核验')
    expect((await probe({})).selected?.status).toBe('all')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('resolves a misheard search-box action only against a literal verb and the same visible term',async()=>{
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  const input=page.locator('.st-search input')
  try {
    const spoken='麻烦搜索框填上潮汐'
    const device='麻烦搜索矿田上潮汐'
    for (const other of [device.replace('潮汐','潮夕'),device.replace('上','入'),device.replace('矿','窗'),
      device.replace('田','点'),device+'吗',device+'然后清空',device+'先别动','不要'+device]){
      await expect(run(spoken,other)).rejects.toThrow()
      expect(await input.inputValue(),other).toBe('')
    }
    await expect(run('请搜索框填上社区','请搜索矿田上社区')).rejects.toThrow()
    await run(spoken+'。',device)
    expect(await input.inputValue()).toBe('潮汐')
    await run('清空搜索框')
    await run('搜索筐填入核验','搜索框填入核验。')
    expect(await input.inputValue()).toBe('核验')
    expect((await probe({})).selected?.status).toBe('all')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('limits a bare lookup to a literal title in the active list and keeps questions read-only',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  try{
    const search=page.locator('.ig-search input[name=query]')
    for(const pair of [
      ['查一下明天的天气'], ['请你查一下地图检索的权限'], ['查一下日历桥接是否安装'],
      ['查一下地图检索','查一下地图检所'], ['查一下地图检索','查一下地图检索先等等'],
      ['能不能告诉我怎么查一下会议记录'], ['查一下会议记录然后删除'], ['查一下产品目录'],
    ]) {
      await run(pair[0]!,pair[1]??pair[0]!).catch(()=>{})
      expect(await search.inputValue(),pair[0]).toBe('')
    }
    await run('请你查一下日历桥接。','请你查一下日历桥接')
    expect(await search.inputValue()).toBe('日历桥接')
    await expect(run('帮我查一下地图检索')).rejects.toThrow()
    expect(await search.inputValue()).toBe('日历桥接')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('accepts a disputed repeat prefix only with literal 再 and one visible whole term in the current filter',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  const search=page.locator('.ig-search input[name=query]')
  try {
    for (const [a,b] of [
      ['在查一下日历','在查一下日历'],['我在查一下日历','再查一下日历'],
      ['在查一下日历','再查一下日力'],['在查一下日历吗','再查一下日历'],
      ['在查一下日历然后安装','再查一下日历然后安装'],['在查一下历桥','再查一下历桥'],
      ['在查一下图书馆','再查一下图书馆'],['在查一下日历的权限','再查一下日历的权限'],
      ['在查一下日历','再查一下日历，不过算了'],
      ['现在查一下日历吗','现在查一下日历'],['我现在查一下日历','我现在查一下日历'],
      ['劳驾查一下日历','劳驾查一下地图'],['然后查一下明天的天气','然后查一下明天的天气'],
      ['然后查一下日历','现在查一下日历'],['接下来查一下历桥','接下来查一下历桥'],
    ] as const) {
      await run(a,b).catch(()=>{})
      expect(await search.inputValue(),a).toBe('')
    }
    await run('在查一下日历。','再查一下日历')
    expect(await search.inputValue()).toBe('日历')
    await run('在查一下地图','再查一下地图').catch(()=>{})
    expect(await search.inputValue()).toBe('日历')
    await run('清空搜索框')
    await run('现在，查一下地图。','现在查一下地图')
    expect(await search.inputValue()).toBe('地图')
    await run('清空搜索框')
    await run('接下来查一下日历','接下来查一下日历')
    expect(await search.inputValue()).toBe('日历')
    await run('清空搜索框')
    await run('再查一下会议记录','在查一下会议记录')
    expect(await search.inputValue()).toBe('会议记录')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('grounds short lookups in one whole word on the selected tool tab without editing other tabs',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  const input=page.locator('.ig-search input[name=query]')
  try {
    await run('现在切到技能标签')
    expect((await probe({})).selected?.category).toBe('skills')
    navigate.mockClear()
    for(const [a,b=a] of [
      ['查一下排版'],['查一下册排'],['查一下日历'],['查一下手册',''],
      ['查一下手册','查一下剪辑'],['查一下手册','在这个列表里查一下手册'],
      ['查一下手册的权限'],['请查一下手册吗'],['查一下剪辑算了'],['查一下剪辑然后打开'],
    ]){
      await run(a!,b!).catch(()=>{})
      expect(await input.inputValue(),a).toBe('')
    }
    await run('麻烦，帮我查一下剪辑。','麻烦帮我查一下剪辑')
    expect(await input.inputValue()).toBe('剪辑')
    await run('查一下手册').catch(()=>{})
    expect(await input.inputValue()).toBe('剪辑')
    await run('清空搜索框')
    await run('请查一下手册')
    expect(await input.inputValue()).toBe('手册')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('allows a short lookup only for a whole term uniquely visible within an explicitly scoped list',async()=>{
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  const field=page.locator('.st-search input')
  try {
    for (const raw of ['请查一下夜间','在这个列表里查一下晨报','请查一下任务状态','在列表里查一下晨报有多少条']){
      await run(raw).catch(()=>{})
      expect(await field.inputValue(),raw).toBe('')
    }
    await run('在这个列表里查一下夜间')
    expect(await field.inputValue()).toBe('夜间')
    await run('清空搜索框')
    expect(navigate).not.toHaveBeenCalled()
    await run('点已暂停标签')
    expect(navigate).toHaveBeenCalledOnce()
    navigate.mockClear()
    for (const [a,b] of [['请查一下区晨'],['查一下西区'],['查一下夜间','查一下潮汐'],['查一下夜间','在列表里查一下夜间'],
      ['查一下夜间的状态'],['查一下核验然后执行'],['帮我查一下夜间，算了'],['查一下全部'],['查一下核验吗']]){
      await run(a!,b??a!).catch(()=>{})
      expect(await field.inputValue(),b??a).toBe('')
    }
    await run('请查一下核验。','请查一下核验')
    expect(await field.inputValue()).toBe('核验')
    expect((await probe({})).selected?.status).toBe('paused')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('takes a fronted keyword from a request for search results without changing the category', async()=>{
  const {page,run,probe,navigate,state,interpret,ui}=await fixture('integrations')
  try{
    const search=page.locator('.ig-search input[name=query]')
    const request='地图的搜索结果帮我显示出来吧'
    const category='我想看到插件分类里包含天气预报的搜索结果'
    await expect(ui.run({text:category},new AbortController().signal,vi.fn())).rejects.toThrow()
    for (const [a,b] of [
      [category,category.replace('预报','预警')],[category,category.replace('插件','技能')],
      [category.replace('插件','应用')],[category.replace('包含','有没有')],[category+'有几条？'],
      [category+'然后打开第二项'],['同事说'+category],[category.replace('天气预报','刚才那个')],
      [category.replace('天气预报','会议还是展览')],[category+'先不搜了'],
      [request,request.replace('地图','日历')],['地图的搜索结果有几条'],
      ['他说地图的搜索结果帮我显示出来'],['你觉得地图的搜索结果能调出来吗'],
      ['别把日历的搜索结果给我调出来'],['我不想看会议的搜索结果给我调出来'],
      [request+'等一下'],['把日历的搜索结果给我调出来然后点第一个'],
      ['微信里日历的搜索结果调出来'],['把搜索结果调出来'],['我的搜索结果给我调出来'],
    ]){
      await run(a!,b??a!).catch(()=>{})
      expect(await search.inputValue(),a).toBe('')
    }
    const reads=interpret.mock.calls.length
    await run('地图的搜索结果，帮我显示出来吧。',request)
    expect(await search.inputValue()).toBe('地图')
    await run('把日历的搜索结果给我调出来','把日历的搜索结果给我调出来')
    expect(await search.inputValue()).toBe('日历')
    await run(category+'。',category)
    expect(await search.inputValue()).toBe('天气预报')
    await run('我要看到插件分类里有铁路的搜索结果。','我要看到插件分类里有铁路的搜索结果')
    expect(await search.inputValue()).toBe('铁路')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).toHaveBeenCalledTimes(reads)
  }finally{await page.close()}
})

it('only clears the current search for an explicit polite reset, keeping the active task tab',async()=>{
  const {page,probe,run,state,navigate}=await fixture()
  const field=page.locator('.st-search input')
  try {
    await run('切换到已完成标签')
    await run('搜索秋季检查')
    expect((await probe({})).selected?.status).toBe('completed')
    expect(await field.inputValue()).toBe('秋季检查')
    navigate.mockClear()
    const ask='能不能顺便把搜索框里的字都清了'
    const request='能帮我把搜索框里的字都清掉吗'
    for (const [a,b] of [
      ['搜索框里的字都清了吗？'], ['能不能告诉我搜索框里的字怎么清？'],
      ['能帮我看看搜索框里的字清了没？'], ['我说的是'+ask+'？'],
      [ask+'，算了先别动'], [ask+'，顺手把任务也清了'],
      ['清空搜索框，再把所有任务都删掉'], ['把任务清了，顺便清空搜索框'],
      [ask+'？', '能不能把任务状态也清掉'],[ask+'？', '搜索框里的字都清了吗？'],
      [request+'？谢谢！',request+'？谢谢你但别改。'],[request+'？谢谢啊！',request+'？删掉任务'],
      [request+'谢谢你，等会再弄'],[request+'？谢谢！',request.replace('搜索框','文档')+'谢谢'],
      ['搜索框里的字清了吗？谢谢！'],['请问搜索框里的字怎么清掉？谢谢！'],
    ]) {
      await run(a!,b??a!).catch(()=>{})
      expect(await field.inputValue(),a).toBe('秋季检查')
    }
    for (const words of [ask,'可以帮我把搜索栏里的内容清空吗','能不能把搜索框里那些字全清掉']) {
      await run('搜索秋季检查')
      await run(words+'？',words)
      expect(await field.inputValue(),words).toBe('')
    }
    for (const other of [request+'谢谢',request+'？谢谢你。',request+'，谢谢啊！']) {
      await run('搜索秋季检查')
      await run(request+'？谢谢！',other)
      expect(await field.inputValue(),other).toBe('')
    }
    expect((await probe({})).selected?.status).toBe('completed')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('binds a polite request to find a term only in a named list, not an information question',async()=>{
  const {page,probe,ui,run,navigate,state}=await fixture()
  const field=page.locator('.st-search input')
  try {
    const ask='能不能帮忙在任务列表里找找海边方案呢'
    await expect(ui.run({text:ask},new AbortController().signal,vi.fn())).rejects.toThrow()
    for (const [a,b] of [[ask,ask.replace('海边','河边')],[ask,ask.replace('任务','插件中心')],
      [ask,ask.replace('方案','方案里的联系人')],[ask,ask+'然后发给我'],[ask.replace('任务','插件中心')],
      [ask.replace('海边方案','有没有西区')],[ask.replace('海边方案','夜间的状态')],
      [ask.replace('海边方案','西区还是东区')],[ask.replace('海边方案','有多少人')],
      ['能不能帮忙在任务列表里找找'],['怎么在列表里找找市集呢'],['你说在列表里找一下计划'],
      ['给我把列表里搜出来那个报表的工具找出来'],['能不能帮我把列表里搜索一下西区，然后点第一个'],
      ['能不能帮我把列表里搜索一下西区的权限吗？'],['能帮我在列表里搜一下有没有会议吗？'],
      ['能不能帮我把列表里搜索一下校对？','能不能帮我把列表里搜索一下核对？'],
      ['请在列表里再搜个词，取消'],['请在列表里再搜个词，计算然后点一下'],
      ['请在列表里再搜个词，排班','请在插件中心列表里再搜个词，排班'],
      ['能帮我在列表里搜索一下刚才那个名字吗？'],['他说在列表里再搜个词报表'],
      ['能不能帮忙在任务列表里找找西区的权限呢'],['请在任务列表里找一下包含晨报的条目，算了']]){
      await run(a!,b??a!).catch(()=>{})
      expect(await field.inputValue(),a).toBe('')
    }
    for (const [a,b,term] of [
      [ask+'？',ask,'海边方案'],
      ['能帮忙在任务列表里找一下秋季报告吗？谢谢！','能帮忙在任务列表里找一下秋季报告吗谢谢','秋季报告'],
      ['麻烦在任务列表里找一下包含晨报的条目吧。','麻烦在任务列表里找一下包含晨报的条目吧','晨报'],
      ['帮我把列表里搜出来东区那条。','帮我把列表里搜出来东区那条','东区'],
      ['给我把列表里搜出来那个展厅的任务找出来。','给我把列表里搜出来那个展厅的任务找出来','展厅'],
      ['帮我把列表里搜索清点那项给找出来呗？','帮我把列表里搜索清点那项给找出来呗','清点'],
      ['能不能帮我把列表里搜索一下西区巡检？','能不能帮我把列表里搜索一下西区巡检','西区巡检'],
      ['可以帮忙在任务列表里搜一下秋季报告吗？','可以帮忙在任务列表里搜一下秋季报告吗','秋季报告'],
      ['给我在列表里再搜个词，账单。','给我在列表里再搜个词账单','账单'],
      ['在当前列表中搜索一个词，花呗。','在当前列表中搜索一个词花呗','花呗'],
      ['现在就到列表里帮我找找三月书单。','现在就到列表里帮我找找三月书单','三月书单'],
      ['麻烦到当前列表里面替我找一下物料清单。','麻烦到当前列表里面替我找一下物料清单','物料清单'],
      ['接着在列表里搜潮汐，给我找出来。','接着在列表里搜潮汐给我找出来','潮汐'],
      ['请在任务列表里搜索一下月结，帮我找出来吧','请在任务列表里搜索一下月结帮我找出来吧','月结'],
      ['给列表里搜海边回访吧。','给列表里搜海边回访吧','海边回访'],
      ['到列表里给我找找社区书吧。','到列表里给我找找社区书吧','社区书吧'],
      ['给列表里搜百度贴吧。','给列表里搜百度贴吧','百度贴吧'],
    ] as const) {
      await run(a,b)
      expect(await field.inputValue(),a).toBe(term)
    }
    expect((await probe({})).selected?.status).toBe('all')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('requires one matching query and an explicit result complement before updating a list',async()=>{
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  const field=page.locator('.st-search input')
  try{
    const phrase='接着在列表里搜项目清单，帮我找出来'
    for(const raw of ['到列表里帮我找找之前的名字','给列表里搜刚才的名字吧',
        '到列表里给我找找他的联系人','接着在列表里搜是不是这份，给我找出来',
        '到列表里帮我找一下夜班然后点击','给列表里搜如果有空吧',
        '给列表里搜项目密码吧','给列表里搜一下米吧','给插件中心列表里搜排班吧',
        '在列表里搜费用给我找出来','请在列表里搜退货权限，帮我找出来',
        '给列表里搜你要是有空吧','先别到列表里帮我找一下早班',
        '在列表里搜明天的报表还是后天的报表，给我找出来']){
      await run(raw,raw).catch(()=>{})
      expect(await field.inputValue(),raw).toBe('')
    }
    for(const other of [phrase.replace('项目','月度'),phrase.replace('项目清单',''),
        phrase.replace('在列表','在插件中心列表'),phrase.replace('找出来','发给他'),
        phrase+'以后再说',phrase+'然后点第一个',phrase+'别动',phrase+'吗？',
        '我只是说'+phrase,'先别'+phrase,phrase.replace('项目清单','哪个项目的价格')]){
      await run(phrase,other).catch(()=>{})
      expect(await field.inputValue(),other).toBe('')
    }
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('keeps an unquoted topic separate from a subsequent explicit list search',async()=>{
  const {page,probe,run,ui,state,navigate,interpret}=await fixture('integrations')
  const field=page.locator('.ig-search input[name=query]')
  try {
    const request='我想看到周报，赶紧在插件中心列表里搜一下'
    const peer=request.replace('，','')
    await expect(ui.run({text:request},new AbortController().signal,vi.fn())).rejects.toThrow()
    for(const [a,b] of [[request,peer.replace('周报','月报')],[request,peer.replace('插件中心','定时任务')],
      [peer.replace('插件中心','定时任务')],[request+'吗'],[request+'然后点第一个'],
      [request.replace('周报','类型和状态')],[request.replace('周报','所有应用')],
      [request.replace('周报','周，报')],[request.replace('周报','周报的任务')],
      [request.replace('周报','含周报的条目')],[request.replace('周报','明天再说')],
      ['同事说'+request],[request+'先别动'],['我想看到周报']]){
      await run(a!,b??a!).catch(()=>{})
      expect(await field.inputValue(),a).toBe('')
    }
    const calls=interpret.mock.calls.length
    await run(request+'。',peer)
    expect(await field.inputValue()).toBe('周报')
    await run('我要找到春季的海岛，请在这个列表中搜索')
    expect(await field.inputValue()).toBe('春季的海岛')
    await run('我想找到会议记录马上在列表里搜一下')
    expect(await field.inputValue()).toBe('会议记录')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).toHaveBeenCalledTimes(calls)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('checks a fronted list predicate against the explicit search clause in both readings', async()=>{
  const {page,run,probe,state,navigate}=await fixture('scheduled')
  const field=page.locator('.st-search input')
  try {
    const request='我要看到包含夜间的条目，立刻在列表里搜索'
    const other=request.replace('，','')
    for (const [a,b] of [[request,other.replace('夜间','夜班')],[request,other.replace('条目','工具')],
      [request,other.replace('夜间','夜，间')], [request,other+'然后打开第一项'],
      ['我不想看到包含夜间的条目，立刻在列表里搜索'],['同事说'+request],
      [request+'吗'],[request+'，取消'],[other.replace('条目','工具')],[other.replace('夜间','验证码')]]) {
      await run(a!,b??a!).catch(()=>{})
      expect(await field.inputValue(),b??a).toBe('')
    }
    await run(request+'。',other)
    expect(await field.inputValue()).toBe('夜间')
    await run('我想找到含有晨报的任务，直接在当前列表中查找。')
    expect(await field.inputValue()).toBe('晨报')
    expect((await probe({})).selected?.status).toBe('all')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('binds a preposed term to the current list and never searches for the result complement',async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  const query=page.locator('.ig-search input[name=query]')
  const phrase='把技能分类里找手册，速速给我搜出来。'
  const peer='把技能分类里找手册速速给我搜出来'
  try{
    await run(phrase,peer).catch(()=>{})
    expect(await query.inputValue()).toBe('')
    expect(navigate).not.toHaveBeenCalled()
    await run('切到技能')
    expect((await probe({})).selected?.category).toBe('skills')
    for(const [x,y] of [[phrase,peer.replace('技能','应用')],[phrase,peer.replace('手册','翻译')],
      [phrase,peer+'吗'],[phrase,peer+'算了'],[phrase,'有人说'+peer],[phrase,'给我搜出来'],
      ...['帮我搜出来','把那个搜出来','在列表里搜出来','把没有的文字搜出来','把手册和翻译搜出来','把找手册搜出来',
        '把技能分类里找手册，先别给我搜出来','点应用再搜出来'].map(t=>[t,t])]){
      await run(x!,y!).catch(()=>{})
      expect(await query.inputValue(),y).toBe('')
      expect((await probe({})).selected?.category).toBe('skills')
    }
    await run(phrase,peer)
    expect(await query.inputValue()).toBe('手册')
    await run('清空搜索框')
    await run('把翻译搜出来吧')
    expect(await query.inputValue()).toBe('翻译')
    await run('搜索“出来”')
    expect(await query.inputValue()).toBe('出来')
    await run('清空搜索框')
    await run('搜索出来这两个字')
    expect(await query.inputValue()).toBe('出来')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})
it('corroborates a scoped search verb without inventing a scope or rewriting a word', async()=>{
  const {page,run,probe,navigate,state}=await fixture('integrations')
  const text='请在这个列表里搜日历'
  const heard='请在这个列表里收日历'
  try {
    for (const [a,b] of [[heard,heard], [text,heard+'取消'], [text,heard.replace('日历','日立')],
      [text,'请收日历'],[text,'别'+heard],[text,text+'并打开'],[text,text+'好吗']]) {
      await run(a!,b!).catch(()=>{})
      expect(await page.locator('.ig-search input[name=query]').inputValue(),b).toBe('')
    }
    await run(text+'。',heard)
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('日历')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('requires the mounted list, literal term and a real search verb for location-prefixed lookups',async()=>{
  const {page,run,probe,navigate}=await fixture('integrations')
  const a='在插件中心列表里直接搜日历', b=a.replace('搜','收')
  const input=page.locator('.ig-search input[name=query]')
  try {
    for(const [text,peer] of [[b,b],[a,b+'记录'],[a,b.replace('插件中心','定时任务')],
      [a,a+'吗'],[a,b.replace('插件中心','当前')],[a,'不要'+a],[a,'在插件中心列表里直接收集日历'],
      [a.replace('插件中心','定时任务'),b.replace('插件中心','定时任务')]]) {
      await run(text!,peer!).catch(()=>{})
      expect(await input.inputValue(),peer).toBe('')
    }
    await run(a+'。',b)
    expect(await input.inputValue()).toBe('日历')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('applies both independently named task fields even when all can refer to either selector', async () => {
  const {page,run,probe,navigate,state}=await fixture('scheduled')
  try {
    const command='状态就设为全部，然后类型换成组件任务'
    await run('状态设为已暂停')
    await run('类型选择全局任务')
    const before=(await probe({})).selected
    expect(before).toMatchObject({status:'paused',type:'global'})
    for (const alt of [command.replace('组件任务','全局任务'),command.replace('状态','类型'),
      command.replace('类型换成','状态换成'),command+'接着点击第一项',command.replace('全部','全部类型'),
      command.replace('组件任务','已完成'),command+'不对，取消']) {
      await run(command,alt).catch(()=>{})
      expect((await probe({})).selected,alt).toEqual(before)
    }
    await run(command,command.replace('，',''))
    expect((await probe({})).selected).toMatchObject({status:'all',type:'component'})
    await run('把类型就改成全部类型，然后状态调整到已开启','把类型就改成全部类型然后状态调整到已开启')
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'all'})
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('binds a list search before a trailing selector including a pause after the role',async()=>{
  const {page,run,probe,navigate,state,interpret}=await fixture('knowledge')
  const first='帮我去定时任务，列表里搜周报，状态给我改成已暂停。'
  const spoken='帮我去定时任务列表里搜周报状态，给我改成已暂停。'
  const peer=first.replace(/[，。]/gu,'')
  try{
    for(const other of [
      peer.replace('周报','日报'),peer.replace('已暂停','已完成'),peer.replace('状态','分类'),
      peer.replace('定时任务','插件中心'),peer.replace('周报','周 报'),peer.replace('周报','周，报'),
      peer.replace('给我改成已暂停',''),peer.replace('周报',''),peer.split('状态')[0]!,peer+'然后执行第一项',
      peer+'等一下','别'+peer,'他刚才说'+peer,peer.replace('状态','这条任务的状态'),
      '去定时任务，状态选已暂停，再搜日报','去定时任务，列表里搜周报，状态不要改成已暂停。'
    ])await expect(run(spoken,other),other).rejects.toThrow()
    for(const bad of [
      '请去定时任务列表里搜周报，把任务本身的状态改成已暂停',
      '去定时任务列表里搜年度任务状态给我改成已完成',
      '去定时任务，列表里搜周报，把任务状态改成已暂停',
      '去定时任务列表里搜采购拖把状态改成已完成',
      '去定时任务列表里搜周报状态改成已完成',
      '去定时任务，列表里搜月报，把这个任务的状态改成已完成',
      '去插件中心，在列表里搜周报，然后把状态切到已暂停',
      '到任务中心，在列表里搜索月报，状态改为已暂停吗？',
      '去插件中心，搜索图表，分类切到应用，再打开它',
      '去定时任务，搜索周报状态，改成已暂停，然后发给同事',
    ])await expect(run(bad,bad),bad).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([p])=>p.change)).toBe(false)
    await run(spoken,peer)
    const input=page.locator('.st-search input')
    expect(await input.inputValue()).toBe('周报')
    expect((await probe({})).selected).toMatchObject({status:'paused'})
    await run('帮我把任务列表里搜一下归档状态，改成已开启吧。','帮我把任务列表里搜一下归档状态改成已开启吧')
    expect(await input.inputValue()).toBe('归档')
    expect((await probe({})).selected).toMatchObject({status:'enabled'})
    await run('打开计划任务，在列表里检索下周报告，然后类型选组件任务。','打开计划任务在列表里检索下周报告然后类型选组件任务')
    expect((await probe({})).selected).toMatchObject({status:'enabled',type:'component'})
    expect(await input.inputValue()).toBe('下周报告')
    await run('去插件中心，搜翻译，分类只看应用。','去插件中心搜翻译分类只看应用')
    expect((await probe({})).selected).toMatchObject({category:'apps'})
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('翻译')
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('distinguishes a named category, a search assignment and an immediate spoken ending',async()=>{
  const {page,run,probe,navigate,state}=await fixture('knowledge')
  const phrase='麻烦带我去插件中心，在技能分类底下把搜索词改成翻译吧，现在就做。'
  const peer=phrase.replace(/[，。]/gu,'')
  try{
    for(const other of [
      peer.replace('技能','应用'),peer.replace('翻译','校对'),peer.replace('翻译','翻，译'),
      peer.replace('现在就做','过会再做'),peer.replace('现在就做','现在别做'),peer+'等会儿',peer+'然后打开',
      peer.replace('去','别去'),peer.replace('翻译',''),peer.replace('插件中心','定时任务'),
      peer.replace('现在就做',''),peer.replace('吧',''),peer.replace('现在就做','立刻执行'),peer+'吗？'
    ])await expect(run(phrase,other),other).rejects.toThrow()
    for(const s of [peer,'听说'+phrase,'如果可以'+phrase,phrase.replace('搜索词','文档名称'),
      peer.replace('现在就做','马上删掉'),peer.replace('现在就做','等会再说'),peer.replace('现在就做','立刻执行'),
      phrase.replace('翻译吧','“翻译吧”'),phrase.replace('翻译吧','百度贴吧'),phrase.replace('分类','状态'),
      phrase.replace('吧，','吧，然后发给人，'),phrase.replace('现在就做','明天就做'),phrase+'别去了'])
      await expect(run(s,s),s).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(phrase,peer)
    const input=page.locator('.ig-search input[name=query]')
    expect(await input.inputValue()).toBe('翻译')
    expect((await probe({})).selected).toMatchObject({category:'skills'})
    await run('去插件中心，分类，改成应用，搜档案。','去插件中心分类改成应用搜档案')
    expect(await input.inputValue()).toBe('档案')
    expect((await probe({})).selected).toMatchObject({category:'apps'})
    await run('带我去定时任务，状态选已完成，把检索词换成巡检呗，马上搜。','带我去定时任务状态选已完成把检索词换成巡检呗马上搜')
    expect(await page.locator('.st-search input').inputValue()).toBe('巡检')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('keeps the named destination, selector and literal query in one navigation request', async () => {
  const {page,run,probe,navigate,state} = await fixture('knowledge')
  try {
    const request='帮我去定时任务，状态选已暂停，把那边列表里的检索词改成下季度。'
    const local=request.replace(/[，。]/gu,'')
    for (const other of [
      local.replace('已暂停','已开启'), local.replace('状态','类型'), local.replace('去','别去'),
      local.replace('定时任务','插件中心'), local.replace('下季度','本季度'), local.replace('下季度','下，季度'),
      local.replace('下季度',''), local.split('把')[0]!,local+'等一下', local+'然后删除',local+'吗？',
      local.replace('把那边','把这边'), '听说'+local,local.replace('改成','保持'),
    ]) await expect(run(request,other),other).rejects.toThrow()
    for (const invalid of ['先把列表里的关键词换成报告，再去定时任务，状态选已暂停',
      '去定时任务，状态改成已暂停，搜索词改成西区，先别改', '去定时任务，状态改成已暂停，检索词设为',
      '去插件中心，任务状态改成全部，搜索词改成地图','前往插件中心，把换成应用，再将关键字改成报表',
      ...['我还没说完','的意思','了没','停停','我只是问问'].map(v=>local+v)])
      await expect(run(invalid),invalid).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(request,local)
    expect(navigate.mock.calls.map(([action])=>action)).toEqual(['scheduled'])
    expect((await probe({})).selected).toMatchObject({status:'paused'})
    expect(await page.locator('.st-search input').inputValue()).toBe('下季度')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    await run('打开插件中心，分类设为应用，再把搜索词换成翻译','打开插件中心分类设为应用再把搜索词换成翻译')
    expect((await probe({})).selected).toMatchObject({category:'apps'})
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('翻译')
  } finally {await page.close()}
})

it('separates a spoken particle from a directed search but preserves named words and conflicting readings', async () => {
  const {page,run,probe,navigate}=await fixture('scheduled')
  try {
    const input=page.locator('.st-search input')
    for(const other of ['您把状态改成已完成再在列表里搜西区','你把状态改成已开启再在列表里搜北区',
      '你把状态改成已开启再在列表里搜西区等一下','你把状态改成已开启再在列表里搜西区吗？'])
      await expect(run('你把状态改成已开启，再在列表里搜西区。',other),other).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run('你把状态改成已开启，再在列表里搜西区。','您把状态改成已开启再在列表里搜西区')
    expect((await probe({})).selected).toMatchObject({status:'enabled'})
    expect(await input.inputValue()).toBe('西区')
    expect(navigate).not.toHaveBeenCalled()
    await run('去定时任务，把状态换成已完成，再搜一下北区嘛。','去定时任务把状态换成已完成再搜一下北区')
    expect(await input.inputValue()).toBe('北区')
    await run('去定时任务，把状态换成已开启，再搜一下百度贴吧。')
    expect(await input.inputValue()).toBe('百度贴吧')
  } finally {await page.close()}
})

it('allows a speech boundary after the switch verb but never inside the search term', async () => {
  const {page,run,probe,navigate,state} = await fixture()
  try {
    const request='麻烦帮我切换到，已暂停，接着查一下夜间。'
    const local='麻烦帮我切换到已暂停接着查一下夜间'
    for (const other of [
      local.replace('已暂停','已开启'), local.replace('接着查一下',''), local.replace('夜间','夜，间'),
      local + '别搜了',local + '先停一下',local.replace('切换到',''),
    ]) await expect(run(request,other),other).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(request, local)
    expect((await state()).filter).toBe('paused')
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    expect(navigate).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('requires a visible left shortcut and two complete readings of a polite navigation, filter and search', async () => {
  const {page,run,probe,navigate,state,ui} = await fixture()
  try {
    const request='能不能帮我打开左侧的插件中心，然后切换到应用分类，再帮我在搜索框里输入日程？'
    const local=request.replace(/[，？]/gu,'')
    await expect(run(request,local)).rejects.toThrow()
    await page.locator('aside').evaluate((el: HTMLElement)=>{
      el.setAttribute('data-navigation-rail','')
      el.insertAdjacentHTML('beforeend','<button data-navigation-slot data-navigation-app="plugin">插件中心</button>')
    })
    for(const other of [request,local.replace('左侧','右侧'),local.replace('应用','技能'),
      local.replace('日程','日历'),local.slice(0,-2),local.replace('能不能帮我',''),
      local+'算了',local+'然后启用',local+'行不行',local.replace('打开','讲讲怎么打开')])
      await expect(run(request,other),other).rejects.toThrow()
    for (const suffix of ['会怎样','是不是','是什么意思','然后点安装','怎么操作','以后','可以吗'])
      await expect(run(request.slice(0,-1)+suffix+'？',local+suffix),suffix).rejects.toThrow()
    await expect(ui.run({text:local},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run(request,local,Date.now(),true)).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    await run(request,local)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate.mock.calls[0]?.[0]).toMatchObject({kind:'visible'})
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('日程')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('keeps a polite page switch, filter and literal search together before leaving the current page',async()=>{
  const {page,run,state,probe,navigate,ui,interpret}=await fixture('knowledge')
  const ask='能不能帮我切到定时任务，然后只看已开启的任务搜索西区？'
  const heard=ask.replace(/[，？]/gu,'')
  try{
    for(const peer of [ask,heard.replace('已开启','已暂停'),heard.replace('西区','东区'),
      heard.replace('定时任务','计划任务'),heard.replace('定时任务然后只看已开启的任务','已开启'),
      heard.replace('然后只看','然后删除'),heard.replace('能不能帮我',''),heard.slice(0,-1)])
      await expect(run(ask,peer),peer).rejects.toThrow()
    for(const suffix of ['等一下','以后','吗','的意思是什么','就算了','然后点击安装','还是东区','再告诉我数量'])
      await expect(run(heard+suffix+'？',heard+suffix),suffix).rejects.toThrow()
    await expect(ui.run({text:heard},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run(ask,heard,Date.now(),true)).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(ask,heard)
    expect((await probe({})).selected?.status).toBe('enabled')
    expect(await page.locator('.st-search input').inputValue()).toBe('西区')
    const second='可不可以替我切换到插件中心，再把分类换成应用，在搜索框里输入翻译。'
    await run(second,second.replace(/[，。]/gu,''))
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('翻译')
    expect(navigate.mock.calls.map(([target])=>target)).toEqual(['scheduled','plugin'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('requires a matching destination, filter and query after a polite page opening',async()=>{
  const {page,run,state,probe,navigate,ui,interpret}=await fixture('knowledge')
  const ask='您能否替我打开计划任务，接着只看已完成的任务，再帮我查找培训？'
  const heard=ask.replace(/[，？]/gu,'')
  try{
    for(const peer of [ask,heard.slice(0,-2),heard.replace('已完成','已暂停'),heard.replace('培训','校历'),
      heard.replace('计划任务','定时任务'),heard.replace('打开','进入'),heard.replace('您能否替我',''),
      heard.replace('只看已完成的任务',''),heard.replace('只看','不要只看'),heard+'还是晨会'])
      await expect(run(ask,peer),peer).rejects.toThrow()
    for (const extra of ['然后删除它','等一下','还要启用','还有几条','是什么意思','算了'])
      await expect(run(heard+extra+'？',heard+extra),extra).rejects.toThrow()
    await expect(run(ask,heard,Date.now(),true)).rejects.toThrow()
    await expect(ui.run({text:heard},new AbortController().signal,vi.fn())).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(ask,heard)
    expect((await probe({})).selected?.status).toBe('completed')
    expect(await page.locator('.st-search input').inputValue()).toBe('培训')
    const next='能不能帮我进入插件中心，分类换成应用，再搜索视频'
    await run(next,next.replace(/，/gu,''))
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('视频')
    expect(navigate.mock.calls.map(([x])=>x)).toEqual(['scheduled','plugin'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('requires two complete requests before treating a polite switch and search as an instruction', async () => {
  const {page,run,state,probe,navigate,ui} = await fixture('integrations')
  const request='能不能帮我切到技能搜索手册'
  const typed='能不能帮我切到技能，搜索手册？'
  try {
    for (const words of [
      request+'吗？',request+'还是算了', request+'然后删除',request+'还是应用',request+'的意思是什么',
      request.replace('技能','应用'),request.replace('搜索','看看'),request.replace('手册','收册'),
      request.replace('能不能帮我','你觉得'), request.slice(0,-2), typed,
    ]) await expect(run(typed,words),words).rejects.toThrow()
    await expect(ui.run({text:request},new AbortController().signal,vi.fn())).rejects.toThrow()
    await expect(run(typed,request,Date.now(),true)).rejects.toThrow()
    for(const tail of ['是否支持','怎么操作','手册然后重置','手册要多久','手册好不好','手册时会怎样','能否启用','手册是什么意思','手册这句话','手册以后','手册能不能下载'])
      await expect(run(request.slice(0,-2)+tail),tail).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(typed,request)
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('手册')
    await run('可不可以帮我切换到应用分类，再查找樱桃。','可不可以帮我切换到应用分类再查找樱桃')
    expect((await probe({})).selected?.category).toBe('apps')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('樱桃')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
    expect(navigate).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('binds a same-page category switch and a spoken 查一下 keyword as one verified sequence', async () => {
  const {page,run,state,probe,navigate,interpret} = await fixture('integrations')
  try {
    const request='麻烦切换到MCP分类接着查一下档案'
    for(const alternative of [
      request.replace('档案','方案'),request.replace('MCP','技能'),request.replace('查一下','说一下'),
      '切到MCP分类',request+'然后安装',request+'还是算了','麻烦切换到MCP分类接着查一下是否启用',
    ]) await expect(run(request,alternative),alternative).rejects.toThrow()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run('麻烦切换到 MC p 分类，接着查一下档案。',request)
    expect((await probe({})).selected?.category).toBe('mcp')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('档案')
    await run('先切到技能，接着在这里搜一下手册','先切到技能接着在这里搜一下手册')
    expect((await probe({})).selected?.category).toBe('skills')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('手册')
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('binds a here or current list qualifier to the filter just selected and rejects a disputed query', async () => {
  const {page,run,state,navigate,probe}=await fixture()
  try {
    await run('现在转到插件中心，再点技能分类，在这里搜一下排版', '现在转到插件中心再点技能分类在这里搜一下排版')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('排版')
    await run('再点应用这个标签，然后查一下目录')
    expect(await page.locator('.ig-search input[name=query]').inputValue()).toBe('目录')
    const n = probe.mock.calls.filter(([req])=>req.change).length
    await expect(run('点插件标签在当前列表里搜地图','点插件标签在当前列表里搜日历')).rejects.toThrow()
    await expect(run('点技能分类然后查一下有几个')).rejects.toThrow()
    await expect(run('点技能分类然后查一下是否启用')).rejects.toThrow()
    expect(probe.mock.calls.filter(([req])=>req.change)).toHaveLength(n)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('checks the destination list before accepting two equal but ambiguous spoken search terms',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture()
  try {
    const binding={mode:'scheduled',ownerAccountId:'A',sessionId:'B',generation:'G'}
    const port={current:()=>binding,acquire:vi.fn()}
    const client=new ClientInterface(probe,navigate,()=>true,interpret,port)
    const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
    const input=page.locator('.st-search input')
    const phrase='然后选一下已完成那一栏然后在这里搜一下轻点'
    const cloud='然后选一下，已完成那一栏，然后在这里搜一下，轻点。'
    await run('点击已开启按钮')
    expect((await state()).filter).toBe('enabled')
    navigate.mockClear()
    probe.mockClear()
    await expect(run(cloud,phrase)).rejects.toThrow(/1「轻点」.*2「清点」/u)
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    expect((await state()).filter).toBe('enabled')
    expect(await input.inputValue()).toBe('')
    await expect(run('用第二个','用第一个')).rejects.toThrow()
    await expect(run(phrase)).rejects.toThrow(/清点/u)
    await probe({})
    await expect(run('用第二个')).rejects.toThrow()
    expect(await input.inputValue()).toBe('')
    // After the stale attempt, 这里 would refer to unconfirmed results.
    await expect(run(phrase)).rejects.toThrow()
    await expect(run('点击已完成标签再搜轻点')).rejects.toThrow(/清点/u)
    expect(await run('用第二个')).toMatch(/所选的「清点」.*已完成/u)
    expect(await input.inputValue()).toBe('清点')
    expect(await page.locator('.st-task-title strong').allTextContents()).toEqual(['展厅清点'])
    await expect(run('点击已暂停按钮再搜页间')).rejects.toThrow(/1「页间」.*2「夜间」/u)
    expect(await input.inputValue()).toBe('清点')
    await run('用第一个')
    expect(await input.inputValue()).toBe('页间')
    expect((await state()).filter).toBe('paused')
    expect(navigate).not.toHaveBeenCalled()
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('answers whether a name exists within the active list without replacing a previous search',async()=>{
  const {page,run,probe,interpret,navigate,state}=await fixture()
  try {
    const input=page.locator('.st-search input')
    await run('搜索晨报')
    const before=await probe({})
    const read=probe.mock.calls.length
    const exact='能不能帮我查一下列表里有没有叫西区的'
    const contains='帮我查一下任务列表里有没有西区'
    for (const s of [exact,contains]) expect(interfaceCandidate(s,'scheduled',true),s).toBe(true)
    expect(await run(exact+'？',exact)).toContain('没有同名')
    expect(await run(contains)).toMatch(/含「西区」.*1 项.*西区晨报/)
    expect(await run('帮我找找列表里有没有叫西区晨报的。')).toMatch(/同名.*1 项/)
    expect(await run('列表里有没有叫展厅清点的？')).toContain('没有同名')
    await expect(run(exact,contains)).rejects.toThrow()
    await expect(run(exact,exact.replace('西区','东区'))).rejects.toThrow()
    await expect(run('帮我查一下插件列表里有没有晨报')).rejects.toThrow()
    expect(await input.inputValue()).toBe('晨报')
    expect((await probe({})).selected).toEqual(before.selected)
    expect(probe.mock.calls.slice(read).some(([request])=>request.change)).toBe(false)
    expect(interpret).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('does not put an unresolved reference in a list or change an earlier filter',async()=>{
  const {page,run,probe,navigate,state}=await fixture()
  try {
    const input=page.locator('.st-search input')
    await run('搜索“清点”')
    for (const [a,b] of [
      ['在定时任务列表里搜这个名字'], ['搜一下那个词'], ['帮我搜索刚才那个'],
      ['在列表里搜上面那个'], ['请查找它'], ['点击已完成标签，再搜这个名字'],
      ['搜索“这个名字”','搜索这个名字'], ['把状态改成已开启，再搜上一个词'],
    ]) {
      await run(a!,b??a!).catch(()=>{})
      expect(await input.inputValue(),a).toBe('清点')
      expect((await probe({})).selected?.status,a).toBe('all')
    }
    await run('搜索“这个名字”')
    expect(await input.inputValue()).toBe('这个名字')
    await run('请搜索那个词这三个字')
    expect(await input.inputValue()).toBe('那个词')
    await run('搜索下一个路口')
    expect(await input.inputValue()).toBe('下一个路口')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('resolves literal searches only against the requested scope and preserves explicit zero results',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture()
  try {
    const binding={mode:'scheduled',ownerAccountId:'A',sessionId:'B',generation:'G'}
    const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
    const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
    const input=page.locator('.st-search input')
    await expect(run('在这里搜一下轻点')).rejects.toThrow(/1「轻点」.*2「清点」/u)
    expect(await input.inputValue()).toBe('')
    await run('用第二个')
    expect(await input.inputValue()).toBe('清点')
    await run('搜索“轻点”')
    expect(await input.inputValue()).toBe('轻点')
    await run('点击已开启标签，再搜轻点')
    expect((await state()).filter).toBe('enabled')
    expect(await input.inputValue()).toBe('轻点')
    await run('点击已完成标签，再搜当月')
    expect(await input.inputValue()).toBe('当月')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('asks about a contextual reading on the requested task list before changing either field',async()=>{
  const {page,probe,navigate,state,interpret}=await fixture('scheduled')
  try {
    const binding={mode:'scheduled',ownerAccountId:'QA',sessionId:'pending',generation:'one'}
    const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
    const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
    const original=await state()
    const field=page.locator('.st-search input')
    await expect(run('先把状态改成已开启，再搜一下校队。','先把状态改成已开启再搜一下校队')).rejects.toThrow(/列表里有相近的关键词.*1「校队」.*2「校对」/u)
    expect((await state()).filter).toBe(original.filter)
    expect(await field.inputValue()).toBe('')
    expect(navigate).not.toHaveBeenCalled()
    await run('用第二个')
    expect((await state()).filter).toBe('enabled')
    expect(await field.inputValue()).toBe('校对')
    await run('搜索“校队”')
    expect(await field.inputValue()).toBe('校队')
    expect(interpret).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('checks a repeated list search against the unique final word of the visible task title', async()=>{
  const {page,probe,navigate,interpret,state}=await fixture('scheduled')
  const binding={mode:'scheduled',ownerAccountId:'A',sessionId:'B',generation:'G'}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
  const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
  const input=page.locator('.st-search input')
  try {
    for (const term of ['晨报呗','借呗','花呗','校对呗','对排班呗','“排班呗”']) {
      await run('在当前列表里搜搜'+term)
      expect(await input.inputValue(),term).toBe(term.replace(/[“”]/gu,''))
      await run('清空搜索框')
    }
    await run('把状态改成已开启')
    await run('快，在列表里搜搜排班呗。','快在列表里搜搜排班呗')
    expect(await input.inputValue()).toBe('排班')
    expect((await probe({})).selected?.status).toBe('enabled')
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally { await page.close() }
})

it('keeps the search term after a spoken repeat when the category and query arrive in separate utterances',async()=>{
  const {page,probe,navigate,interpret}=await fixture('integrations')
  const binding={mode:'integrations',ownerAccountId:'A',sessionId:'B',generation:'G'}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
  const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
  const input=page.locator('.ig-search input[name=query]')
  try{
    await run('哎，把分类改成应用。','嗯把分类改成应用')
    await run('再搜搜看上海数据呗。','再搜搜看上海数据呗')
    expect(await input.inputValue()).toBe('上海数据')
    await run('清空搜索框')
    await run('诶，把分类改成应用，再搜搜看上海数据呗。','诶把分类改成应用再搜搜看上海数据呗')
    expect(await input.inputValue()).toBe('上海数据')
    await run('清空搜索框')
    await run('再搜搜看看板布局吧。','再搜搜看看板布局吧')
    expect(await input.inputValue()).toBe('看板布局')
    await run('清空搜索框')
    await run('再搜搜“看广州天气”')
    expect(await input.inputValue()).toBe('看广州天气')
    expect(interpret).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
  }finally{await page.close()}
})

it('checks a final speech particle against the complete list before entering an unquoted search', async()=>{
  const {page,probe,navigate,interpret,state}=await fixture('integrations')
  const binding={mode:'integrations',ownerAccountId:'A',sessionId:'B',generation:'G'}
  const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
  const run=(text:string,local=text)=>client.run({text,local,binding},new AbortController().signal,vi.fn())
  const input=page.locator('.ig-search input[name=query]')
  try {
    await run('在插件中心那个列表里搜一下会议记录呗。','在插件中心那个列表里搜一下会议记录呗')
    expect(await input.inputValue()).toBe('会议记录')
    await run('清空搜索框')
    await run('请在当前列表里搜一下“会议记录呗”')
    expect(await input.inputValue()).toBe('会议记录呗')
    await run('清空搜索框')
    for (const term of ['借呗','花呗','会议呗','产品目录呗','日历桥接呗呗']) {
      await run('在当前列表里搜一下'+term)
      expect(await input.inputValue(),term).toBe(term)
      await run('清空搜索框')
    }
    await expect(run('在当前列表里搜一下会议记录呗','在当前列表里搜一下日历桥接呗')).rejects.toThrow()
    expect(await input.inputValue()).toBe('')
    expect((await probe({})).selected?.category).toBe('plugins')
    expect(navigate).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('offers a homophone from the target plugin category without clicking it first',async()=>{
  const {page,probe,navigate,interpret}=await fixture('integrations')
  try {
    const binding={mode:'integrations',ownerAccountId:'A',sessionId:'B',generation:'G'}
    const client=new ClientInterface(probe,navigate,()=>true,interpret,{current:()=>binding,acquire:vi.fn()})
    const run=(text:string)=>client.run({text,local:text,binding},new AbortController().signal,vi.fn())
    await expect(run('点技能分类，然后搜博客')).rejects.toThrow(/1「博客」.*2「播客」/u)
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    await run('用第二个')
    expect(await page.locator('.ig-tabs [aria-selected=true]').getAttribute('data-tab')).toBe('skills')
    expect((await probe({})).facts.names).toContain('播客剪辑')
  } finally {await page.close()}
})

it('lets the speaker resolve a search homophone without granting a click on a stale page', async () => {
  const { page, probe, navigate, interpret } = await fixture('integrations')
  const binding = {mode:'integrations', ownerAccountId:'A', sessionId:'B', generation:'G'}
  const port = { current: () => binding, acquire: vi.fn() }
  const client = new ClientInterface(probe, navigate, () => true, interpret, port)
  const run = (text:string, local=text) => client.run({text, local, binding}, new AbortController().signal, vi.fn())
  const first = '打开定时任务点已暂停搜晨报再告诉我名字'
  const second = '打开定时任务点已暂停搜尘暴再告诉我名字'
  try {
    await expect(run(first, second)).rejects.toThrow(/1「晨报」.*2「尘暴」/u)
    expect(client.acceptsChoice('用第一个')).toBe(true)
    await expect(run('用第一个','用第二个')).rejects.toThrow()
    await expect(run(first, second)).rejects.toThrow(/有两种听法/u)
    await probe({}) // a different observation invalidates the old anchor
    await expect(run('用第一个')).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([req]) => req.change)).toBe(false)
    await expect(run(second, first)).rejects.toThrow(/1「尘暴」.*2「晨报」/u)
    expect(await run('用第二个')).toMatch(/已按所选的「晨报」搜索.*已暂停.*东区晨报/u)
    expect(await page.locator('.st-search input').inputValue()).toBe('晨报')
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(interpret).not.toHaveBeenCalled()
  } finally { await page.close() }
})

it('understands count and name requests on either side of the read verb, including no hits', async () => {
  const { page, run, probe, navigate, state, interpret } = await fixture('knowledge')
  try {
    expect(await run('进插件中心，点一下技能分类，搜剪辑，把名字念给我听')).toMatch(/技能.*1 项.*播客剪辑/u)
    expect(await run('点击应用这个标签，再说一下有几项')).toMatch(/应用.*1 项/u)
    expect(await run('打开定时任务，点击已暂停，再查找供应商，看看有几条')).toMatch(/已暂停.*1 条/u)
    expect(await run('点一下已完成的标签，告诉我还剩几条')).toMatch(/已完成.*0 条/u)
    expect((await probe({})).selected?.status).toBe('completed')
    expect(await page.locator('.st-search input').inputValue()).toBe('供应商')
    expect(navigate.mock.calls.map(([go]) => go)).toEqual(['plugin','scheduled'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
    expect(interpret).not.toHaveBeenCalled()
  } finally {await page.close()}
})

it('does not treat a delay, different result owner or an unheard status as a completed list request',async()=>{
  const { page, run, probe, navigate, state } = await fixture('integrations')
  try {
    for (const phrase of [
      '帮我点一下应用标签，改天再说', '点应用标签，再说一下有几项，等等再说',
      '点应用标签，过一会儿再说一下有几项','点击技能按钮搜排版再给我念一下这几个任务的名字',
      '打开定时任务，点击已暂停，然后告诉我这几个工具的名称',
      '打开定时任务之看已暂停的任务','进入计划任务在店已暂停按钮',
      '请打开定时任务，已完成标签再搜索晨报','打开定时任务，点击已暂停，搜索晨报再报告状态和总数',
    ]) await expect(run(phrase), phrase).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
  } finally {await page.close()}
})

it('allows a disputed 一下 only between an identical click and a fixed label, never as a row number or query', async()=>{
  const {page,run,navigate,state,probe}=await fixture()
  try {
    expect(await run('点一下已完成的标签，告诉我还剩几条','点一项已完成的标签告诉我还剩几条')).toContain('1 条')
    const ask='进入插件中心，然后点一下技能，搜一下翻译，把名字念给我听'
    expect(await run(ask.replace('点一下','点以下'),ask)).toMatch(/技能.*中英翻译/u)
    const calls = probe.mock.calls.length
    for(const disputed of [
      ask.replace('点一下','点第一项'), ask.replace('点一下','点一项'), ask.replace('点一下','店一下'),
      ask.replace('点一下','点一项').replace('技能','应用'), ask.replace('点一下','点以下').replace('翻译','排版'),
      ask.replace('点一下','点以下').replace('技能','机能'), ask.replace('点一下','点以下').replace('进入','退出'),
    ]) await expect(run(ask,disputed),disputed).rejects.toThrow()
    await expect(run(ask.replace('点一下','点以下'))).rejects.toThrow()
    expect(probe.mock.calls.slice(calls).some(([req])=>req.change)).toBe(false)
    expect(navigate.mock.calls.map(([target])=>target)).toEqual(['plugin'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
  } finally {await page.close()}
})

it('preserves the first and last syllable of a search across both action boundaries', async () => {
  const {page, run, probe, state} = await fixture()
  try {
    for (const [phrase, term] of [
      ['点击已暂停搜下周告诉我有几条', '下周'],
      ['点击已暂停搜索现在告诉我有几条', '现在'],
      ['点击已暂停搜索项目合并报一下名称', '项目合并'],
      ['点击已暂停，搜下，晨报，再告诉我名字', '晨报'],
      ['点击已暂停搜一下晨报然后告诉我名字', '晨报'],
      ['点击已暂停搜晨报，在告诉我有几条', '晨报'],
    ] as const) {
      await run(phrase)
      expect(await page.locator('.st-search input').inputValue(), phrase).toBe(term)
    }
    const mark = probe.mock.calls.length
    for (const partial of ['点击已暂停搜下', '点击已暂停搜索一下', '点击已暂停搜索下，告诉我有几条'])
      await expect(run(partial), partial).rejects.toThrow()
    await expect(run('点击已暂停搜现在告诉我名字','点击已暂停搜现再告诉我名字')).rejects.toThrow()
    expect(probe.mock.calls.slice(mark).some(([req]) => req.change)).toBe(false)
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('recognizes the actual chat and image surface names without accepting a stale session', async () => {
  for (const [mode, surface] of [['conversation','chat'],['image','image-factory']] as const) {
    const { page, probe, navigate, interpret, state } = await fixture('knowledge')
    try {
      await page.evaluate((pageName: string) => {
        if (pageName === 'chat') {
          delete document.body.dataset.workspaceSurface
          const header = document.createElement('header')
          header.setAttribute('data-srb-session-header', '')
          header.innerHTML = '<button data-conversation-view-id="chat" aria-selected="true">对话</button>'
          document.body.prepend(header)
        } else document.body.dataset.workspaceSurface = pageName
      }, surface)
      expect((await probe({})).surface).toBe(surface)
      const binding = {mode, ownerAccountId:'A', sessionId:'B', generation:'G'}
      let current={...binding,mode:String(mode)}
      const port = { current: () => current, acquire: vi.fn() }
      const client = new ClientInterface(probe,async action=>{
        await navigate(action)
        if(action==='scheduled')current={...binding,mode:'scheduled',sessionId:'tasks',generation:'T'}
      },()=>true,interpret,port)
      const text = '打开定时任务点击已暂停再搜晨报告诉我名字'
      const run = (from: typeof binding) => client.run({text,local:text,binding:from},new AbortController().signal,vi.fn())
      await expect(run({...binding,generation:'stale'})).rejects.toThrow()
      expect(navigate).not.toHaveBeenCalled()
      expect(await run(binding)).toContain('东区晨报')
      expect(navigate.mock.calls.map(([target])=>target)).toEqual(['scheduled'])
      expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
    } finally { await page.close() }
  }
})

it.each(['still on source','changed owner','changed after filter'])('stops a cross-page search on a mismatched binding (%s)',async kind=>{
  const {page,probe,navigate,interpret}=await fixture('knowledge')
  try{
    const origin={ownerAccountId:'A',mode:'knowledge',sessionId:'K',generation:'1'}
    let current={...origin}
    const client=new ClientInterface(async(req)=>{
      const view=await probe(req)
      if(kind==='changed after filter'&&req.change?.field==='status')current.generation='3'
      return view
    },async target=>{
      await navigate(target)
      if(kind!=='still on source')current={mode:'scheduled',ownerAccountId:kind==='changed owner'?'B':'A',sessionId:'T',generation:'2'}
    },()=>true,interpret,{current:()=>current,acquire:vi.fn()})
    const text='打开定时任务点击已暂停再搜晨报告诉我名字'
    await expect(client.run({text,local:text,binding:origin},new AbortController().signal,vi.fn())).rejects.toThrow()
    expect(navigate.mock.calls.map(([to])=>to)).toEqual(['scheduled'])
    const fields=probe.mock.calls.flatMap(([r])=>r.change?[r.change.field]:[])
    expect(fields).toEqual(kind==='changed after filter'?['status']:[])
    expect(await page.locator('.st-search input').inputValue()).toBe('')
  }finally{await page.close()}
})

it('treats two explicit movement verbs as equivalents only for an identical page and tab',async()=>{
  const {page,run,navigate,probe,state,interpret}=await fixture('integrations')
  try{
    const exact='请切去知识库，然后点一下文件资料'
    const alt='请前去知识库然后点一下文件资料'
    for(const bad of [alt.replace('前去','典型'),alt.replace('知识库','插件中心'),alt.replace('文件资料','经验记忆'),
        '刚才说'+alt,'明天'+alt,alt+'吗',alt+'然后删除','如果'+alt+'会怎样',alt+'算了']){
      await expect(run(exact,bad),bad).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    await run(exact,alt)
    expect(navigate.mock.calls.map(([to])=>to)).toEqual(['knowledge'])
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('requires the entire destination and selection before corroborating a task state syllable',async()=>{
  const {page,run,navigate,probe,state,interpret}=await fixture('knowledge')
  try{
    const command='请切换到计划任务，然后只显示已完成的任务'
    const peer='请切换到计划任务然后只显示以完成的任务。'
    for(const bad of [peer.replace('以完成','以暂停'),peer.replace('计划任务','定时任务'),
      peer.replace('以完成','以完呈'),peer.replace('以完成','未完成'),peer.replace('只显示','执行'),
      peer.replace('任务然后','任物然后'),peer.replace('以完成','别完成'),peer+'吗？',
      peer+'别动',peer+'接着查找采购',peer.replace('然后','再')]){
      await expect(run(command,bad),bad).rejects.toThrow()
      await expect(run(bad,command),bad).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([r])=>r.change)).toBe(false)
    expect(await run(command,peer)).toContain('已完成')
    expect(await run('劳驾切换到定时任务，然后筛选以开启的任务。','劳驾切换到定时任务然后筛选已开启的任务')).toContain('已开启')
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
  }finally{await page.close()}
})

it('corroborates one homophone in a fixed destination only with the identical full click', async () => {
  const {page, run, navigate, probe, state, interpret} = await fixture('knowledge')
  try {
    const one = '请打开定时任务，然后点已完成标签'
    const two = '请打开定时任物然后点已完成标签。'
    for (const wrong of [
      one.replace('定时任务','计划任物'), two.replace('请打开','请进入'), two.replace('点','店'),
      two.replace('已完成','以完成'), two.replace('已完成','已暂停'), two.replace('点','别点'),
      two.replace('点','点右侧'), two + '算了', '他说' + two,
      '请打开定时任物然后点已完成标签？', '请打开定时任物然后点已完成标签再搜索项目',
    ]) await expect(run(one,wrong),wrong).rejects.toThrow()
    await expect(run(two,two)).rejects.toThrow()
    await expect(run(one+'搜清点', two.slice(0,-1)+'搜轻点')).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    expect(await run(one,two)).toContain('已完成')
    expect(await run('去插检中心帮我点一下技能选项卡', '去插件中心帮我点一下技能选项卡。')).toContain('技能')
    expect(await run('进入知识库点击经验记忆', '进入知事库点击经验记忆')).toContain('经验记忆')
    expect(navigate.mock.calls.map(([to])=>to)).toEqual(['scheduled','plugin','knowledge'])
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('distinguishes the opening switch from the choice and keeps a spoken name request attached', async () => {
  const {page, run, probe, navigate, state} = await fixture('scheduled')
  try {
    expect(await run('切换到知识库，再点击文件资料选项卡')).toContain('文件资料')
    expect(await run('切到插件中心，选中应用标签，搜产品，告诉我叫什么名字')).toContain('产品目录')
    expect(await run('点击应用这个标签，搜产品，告诉我结果叫什么名字')).toContain('产品目录')
    const mark = probe.mock.calls.length
    for (const phrase of [
      '切到知识库，选中已暂停', '切换到插件中心，点另一个，告诉我叫什么名字',
      '先别切到定时任务点已暂停告诉我叫什么名字', '点击应用这个标签，搜产品，告诉我叫什么名字，然后安装',
      '去插件中心，点一下应用标签，再把名字念给我听，但是别切过去',
    ]) await expect(run(phrase), phrase).rejects.toThrow()
    expect(probe.mock.calls.slice(mark).some(([req])=>req.change)).toBe(false)
    expect(navigate.mock.calls.map(([to])=>to)).toEqual(['knowledge','plugin'])
    expect(await state()).toMatchObject({focus:'draft',text:'保留原稿',violations:[]})
  } finally {await page.close()}
})

it('joins a pause inside a public page name only when the entire other reading confirms it', async () => {
  const {page, run, probe, navigate} = await fixture('integrations')
  try {
    const full = '打开计划任务选中已暂停搜索夜间告诉我有多少条'
    const paused = '打开计划，任务选中，已暂停搜索，夜间告诉我有多少条？'
    for(const other of [
      paused.replace('夜间','夜，间'), paused.replace('夜间','夜间再打开插件中心'),
      paused.replace('选中','别选中'), paused.replace('已暂停','已完成'), paused.replace('计划','计画'),
      paused.replace('夜间','夜间的'), paused.replace('有多少条','名字'),
    ]) await expect(run(full,other),other).rejects.toThrow()
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    expect(await run(paused,full)).toMatch(/已暂停.*1 条/u)
    expect(await page.locator('.st-search input').inputValue()).toBe('夜间')
    expect(navigate.mock.calls.map(([target])=>target)).toEqual(['scheduled'])
  } finally {await page.close()}
})

it('offers a fully spoken retry for matching public options without holding or executing a guessed verb', async () => {
  const { page, run, probe, navigate, state, ui, interpret } = await fixture('integrations')
  try {
    const hint = '未操作，请说「打开定时任务，点击已暂停标签」'
    await expect(run('进入计划任务在店已暂停按钮。', '进入计划任务在点已暂停按钮')).rejects.toThrow(hint)
    await expect(run('打开定时任务之看已暂停的任务。','打开定时任务，之看已暂停的任务')).rejects.toThrow(hint)
    expect(ui.acceptsChoice('用第一个')).toBe(false)
    expect(ui.acceptsChoice('确认')).toBe(false)
    expect(navigate).not.toHaveBeenCalled()
    expect(probe.mock.calls.some(([req])=>req.change)).toBe(false)
    expect(interpret).not.toHaveBeenCalled()
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
    expect(await run('打开定时任务，点击已暂停标签')).toContain('已暂停')
    expect(navigate.mock.calls.map(([target])=>target)).toEqual(['scheduled'])
    expect(await state()).toMatchObject({text:'保留原稿',focus:'draft',violations:[]})
  } finally { await page.close() }
})

it('never echoes private speech or offers a pending action for a conflicting page, choice, cancellation or extra step',()=>{
  const text = '打开定时任务之看已暂停的任务'
  expect(retryChoiceHint(text)).toBeUndefined()
  for (const other of [
    '打开定时任务只看已暂停的任务','打开计划任务之看已暂停的任务','打开定时任务之看已完成的任务',
    '打开知识库之看已暂停的任务', '进入定时任务在店已暂停按钮', '不要'+text, text+'吗', '他说'+text,
    text+'之后发送',text+'搜索财务',text+'念一下名称',text+'算了',text+'？',text+'再点第二个',
    '打开插件中心之看机密项目', '打开定时任务之看已暂停的任务，口令不是这个'
  ]) {
    expect(retryChoiceHint(text,other),other).toBeUndefined()
    expect(retryChoiceHint(other,text),other).toBeUndefined()
  }
  for(const phrase of ['打开插件中心再店技能标签','进入知识库再店文件资料选项卡']){
    expect(retryChoiceHint(phrase,phrase)).toMatch(/^未操作，请说「打开(?:插件中心，点击技能|知识库，点击文件资料)标签」$/u)
  }
})
