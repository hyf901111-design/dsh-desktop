import { Window } from 'happy-dom'
import { mockControlLayout } from './helpers/command-layout'
import { afterEach, expect, it, vi } from 'vitest'
import { clientCommands, type ClientTarget } from '../src/shared/command-navigation'
import { VoiceIntent, confirmedTranscript } from '../src/main/quick-command/voice-intent'
import { CommandExecution } from '../src/main/quick-command/execution'
import { prepareSearchNavigation, runClientControl } from '../src/preload/command-navigation'
import { showSidebarSessionSearch } from '../src/preload/sidebar-session-search'
import { commandNumbers } from '../src/preload/command-numbers'

const targets = (text: string, local = true) => clientCommands(text,local)?.map(s=>s.target)
it('compiles spoken lists, navigation, and explicit blank creation without reinterpreting literal titles',()=>{
  expect(targets('打开笔记，查看最近项目，选第二个')).toEqual([
    'note',{kind:'recent-projects'},{kind:'pick',list:'projects',position:2}
  ])
  expect(targets('搜索会话“财报”，然后打开第一条')).toEqual([
    {kind:'search',query:'财报'},{kind:'pick',list:'search',position:1,query:'财报'}
  ])
  expect(targets('搜索会话第一个')).toEqual([{kind:'search',query:'第一个'}])
  expect(targets('搜索会话“新建空白笔记”')).toEqual([{kind:'search',query:'新建空白笔记'}])
  expect(targets('新建一篇空白笔记，然后收起左侧栏')).toEqual([
    {kind:'blank',app:'note'},{kind:'panel',panel:'left',open:false}
  ])
  expect(targets('打开新建空白笔记这个看板')).toEqual([{kind:'project',app:'research',title:'新建空白笔记'}])
  expect(targets('进入奥德赛的管理我的应用',false)).toEqual([{kind:'factory',page:'manage-apps'}])
  expect(targets('创建新应用')).toEqual([{kind:'factory',page:'app-factory'}])
  expect(targets('打开探索，切换到应用程序，然后关闭探索')).toEqual([
    {kind:'explore',page:'quick'},{kind:'explore',page:'apps'},{kind:'explore',page:'close'}
  ])
  expect(targets('打开管理用量')).toEqual([{kind:'explore',page:'usage'}])
  expect(targets('打开探索页的最近使用')).toEqual([{kind:'explore',page:'recent'}])
  expect(targets('查看最近使用的文件')).toEqual([{kind:'explore',page:'recent'}])
  expect(targets('查看最近使用的会话')).toEqual([{kind:'order',recent:true}])
})

it.each(['第一个','点击第二个','搜索会话“研究，然后打开第一个”','别新建空白表格',
  '打开最近项目，然后删除第一个','搜索会话销售，然后打开第一个项目','显示编号吗？',
  '点击编号3然后付款','点击编号1并发送','输入显示编号','我说打开设置'])('does not infer an incomplete or unrelated action from %s',text=>{
  expect(targets(text)).toBeUndefined()
})

it('routes short follow-ups to the last acknowledged list only, without using the desktop agent',async()=>{
  const go = vi.fn(async (_step:ClientTarget)=>{})
  const rpc = vi.fn()
  const execution=new CommandExecution(rpc,'unused',undefined,undefined,undefined,go,undefined,()=>true)
  const run=(text:string)=>execution.run(text,new AbortController().signal,vi.fn())
  await run('搜索会话财报')
  await run('第二条')
  await run('打开表格，再打开最近项目')
  await run('打开最后一个')
  expect(go.mock.calls.map(c=>c[0])).toEqual([
    {kind:'search',query:'财报'},{kind:'pick',position:2,list:'search',query:'财报'},
    'spreadsheet',{kind:'recent-projects'},{kind:'pick',position:-1,list:'projects'}
  ])
  expect(rpc).not.toHaveBeenCalled()
  execution.dispose()
})

it('recognizes the new name and does not reinterpret the game or silently pick a different number',()=>{
  const gate=new VoiceIntent()
  const hear=(words:string)=>gate.accept(words,Date.now(),undefined,true,undefined,true)
  expect(hear('Siren，显示编号')).toBe('显示编号')
  expect(hear('塞壬，停一下')).toBe('停一下')
  expect(hear('打开塞壬之歌')).toBe('打开塞壬之歌')
  expect(hear('如果显示编号呢？')).toBeUndefined()
  expect(targets('点击编号二十三')).toEqual([{kind:'numbers',value:23}])
  expect(targets('显示编号',false)).toBeUndefined()
  expect(confirmedTranscript('点击编号二','点击编号 2。',true)).toBe('点击编号 2。')
  expect(confirmedTranscript('点击编号二','点击编号三',true)).toBeUndefined()
  expect(confirmedTranscript('选第二个','选第三个',true)).toBeUndefined()
  expect(confirmedTranscript('打开笔记','新建空白笔记',true)).toBeUndefined()
})

it('handles unpunctuated Mandarin and contextual homophones without turning other speech into commands',()=>{
  const gate = new VoiceIntent()
  const hear = (text:string,client=true)=>gate.accept(text,Date.now(),undefined,true,undefined,client)
  expect(hear('三人显示编号')).toBeUndefined()
  expect(targets(hear('打开笔记查看最近项目选第二个。')!)).toEqual(targets('打开笔记，查看最近项目，选第二个'))
  expect(targets('打开探索页')).toEqual([{kind:'explore',page:'quick'}])
  expect(targets(hear('搜索绘画财报 ，然后打开第一条。')!)).toEqual(targets('搜索会话财报，然后打开第一条'))
  expect(hear('搜索绘画新笔记')).toBe('搜索会话新笔记')
  expect(hear('搜索绘画作品')).toBe('搜索绘画作品')
  expect(hear('搜索绘画新笔记',false)).toBe('搜索绘画新笔记')
  expect(hear('搜索会话绘画新笔记')).toBe('搜索会话绘画新笔记')
  expect(targets(hear('打开探索业的应用程序')!)).toEqual([{kind:'explore',page:'apps'}])
  expect(targets(hear('打开绘画搜索选第一个。')!)).toEqual([
    {kind:'search',query:''},{kind:'pick',list:'search',query:'',position:1}
  ])
  expect(targets(hear('搜索会话选第一个')!)).toEqual([{kind:'search',query:'选第一个'}])
  expect(hear('三人打开笔记')).toBeUndefined()
  expect(hear('三人显示编号')).toBe('显示编号')
  expect(hear('三人停一下')).toBe('停一下')
})

it('handles object-first panel requests across all sides only in the client',()=>{
  const gate=new VoiceIntent()
  for (const [object,panel] of [['左边那个面板','left'],['右边栏','right'],['下方的工具栏','bottom']]) {
    for (const [verb,open] of [['拉开',true],['关掉',false]] as const) {
      const phrase='麻烦把'+object+'帮我'+verb+'一下吧。'
      expect(targets(phrase)).toEqual([{kind:'panel',panel,open}])
      expect(targets(phrase,false)).toBeUndefined()
      expect(gate.accept(phrase,1000,undefined,true,undefined,true)).toBe(phrase)
    }
  }
})

it('keeps questions and changed intentions out of the desktop fallback and respects dictated text',()=>{
  const gate=new VoiceIntent()
  const hear=(text:string)=>gate.accept(text,1000,undefined,true,undefined,true)
  expect(targets('可以替我看看定时任务吗？')).toEqual(['scheduled'])
  expect(hear('可以替我看看定时任务吗？')).toBeTruthy()
  expect(hear('能告诉我怎么开设置吗')).toBeUndefined()
  expect(hear('打开笔记，等一等，不对')).toBeUndefined()
  expect(hear('打开演示，算了')).toBeUndefined()
  expect(hear('输入“算了不对”')).toBe('输入“算了不对”')
  expect(targets('麻烦把表格关了然后汇款')).toBeUndefined()
  expect(targets('看看搜索会话“财报”')).toBeUndefined()
  expect(targets('打开名为以后再打开设置的笔记')).toBeUndefined()
  expect(targets('请给我来张空白的表格')).toEqual([{kind:'blank',app:'spreadsheet'}])
  expect(targets('我想看下右侧里面的文件')).toEqual([{kind:'tab',tab:'files'}])
  expect(targets('给我看看额度')).toEqual([{kind:'explore',page:'usage'}])
  expect(targets('点一下二十三号按钮')).toEqual([{kind:'numbers',value:23}])
})

let win: Window
afterEach(async()=>{await win?.happyDOM.close();vi.restoreAllMocks()})
function page(html: string) {
  win=new Window()
  const doc=win.document as unknown as Document
  mockControlLayout(doc)
  doc.body.innerHTML=html
  return doc
}
const signal=new AbortController().signal
it('does not open an unrelated side tab or invent a project on a landing page',async()=>{
  const doc=page('<section class="wSkVaW_root" data-odyssey-page="home"><nav data-home-app-shortcuts></nav></section><button data-odyssey-panel-entry="right" aria-expanded="false"></button>')
  const click=vi.spyOn(doc.querySelector('button')!,'click')
  const go=vi.fn()
  expect(await runClientControl(doc,{kind:'tab',tab:'work'},signal,go)).toBe(false)
  doc.body.dataset.workspaceSurface='app-welcome'
  expect(await runClientControl(doc,{kind:'panel',panel:'bottom',open:true},signal,go)).toBe(false)
  expect(click).not.toHaveBeenCalled()
  expect(go).not.toHaveBeenCalled()
})

it('requests clarification about ambiguous digits and creation instead of sending them to the desktop',async()=>{
  const rpc = vi.fn(),go = vi.fn()
  const execution=new CommandExecution(rpc,'unused',undefined,undefined,undefined,go,undefined,()=>true)
  await expect(execution.run('选择编号是',signal,vi.fn())).rejects.toThrow('请重说编号')
  await expect(execution.run('新建 even空白演示文稿。',signal,vi.fn())).rejects.toThrow('请重说')
  expect(go).not.toHaveBeenCalled()
  expect(rpc).not.toHaveBeenCalled()
  execution.dispose()
})

it('preserves the key of a numbered sidebar row and checks the active conversation after it opens',async()=>{
  const doc=page('<div data-dsh-sidebar-root><nav data-sidebar-recent-list><div data-sidebar-recent-row><button data-recent-key="session:a">新笔记</button></div><div data-sidebar-recent-row><button data-recent-key="session:b">新笔记</button></div></nav></div>')
  const second=doc.querySelectorAll('button')[1]!
  vi.spyOn(doc,'elementFromPoint').mockReturnValue(second)
  vi.spyOn(second,'getBoundingClientRect').mockReturnValue(new doc.defaultView!.DOMRect(1,140,170,35))
  const tips=commandNumbers(doc)
  expect(tips.show()).toBe(true)
  expect(tips.take(1)).toEqual({kind:'sidebar-row',key:'session:b'})
  second.onclick=()=>second.setAttribute('aria-current','true')
  expect(await runClientControl(doc,{kind:'sidebar-row',key:'session:b'},signal,vi.fn())).toBe(true)
  expect(doc.querySelector('button')!.getAttribute('aria-current')).toBeNull()
})

it('resolves a search ordinal only after the correct final list is ready and that row acknowledges opening',async()=>{
  const doc=page('<dialog class="srb-session-search" open><input type=search value="财报"><div class="srb-session-search-results" aria-busy=true><button data-session-result="a"></button></div></dialog>')
  const list=doc.querySelector('div')!
  const pick={kind:'pick',list:'search',query:'财报',position:2} as const
  const work=runClientControl(doc,pick,signal,vi.fn())
  const row=doc.createElement('button')
  row.dataset.sessionResult='b'
  const click=vi.fn(()=>{
    doc.dispatchEvent(new doc.defaultView!.CustomEvent('sherlock:search-session-opened',{detail:{key:'b'}}))
    doc.querySelector('dialog')!.close()
  })
  row.addEventListener('click',click)
  list.append(row)
  list.setAttribute('aria-busy','false')
  await expect(work).resolves.toBe(true)
  expect(click).toHaveBeenCalledOnce()
  doc.querySelector('dialog')!.open=true
  await expect(runClientControl(doc,{...pick,query:'旧内容'},signal,vi.fn())).resolves.toBe(false)
  await expect(runClientControl(doc,{...pick,position:3},signal,vi.fn())).resolves.toBe(false)
  expect(click).toHaveBeenCalledOnce()
})

it('verifies the document returned by the real create action and never creates on a cancelled command',async()=>{
  const doc=page('<div class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="research"><header data-srb-session-header data-ework-notes-session="new"></header></div></div>')
  const open=vi.fn(async()=>{Object.assign(doc.body.dataset,{workspaceSurface:'app-welcome',workspaceWelcomeApp:'research'})})
  const create=vi.fn(async()=>{delete doc.body.dataset.workspaceSurface;return 'new'})
  const target={kind:'blank',app:'research'} as const
  expect(await runClientControl(doc,target,signal,open,create)).toBe(true)
  expect(await runClientControl(doc,target,AbortSignal.abort(),open,create)).toBe(false)
  expect(create).toHaveBeenCalledExactlyOnceWith('research',signal)
})

it('binds overlay digits to one visible navigation target, not an adjacent button or a replacement',()=>{
  const doc=page('<div data-dsh-sidebar-root><button data-sidebar-home>主页</button><button>发送</button><button data-messaging-entry hidden>聊天</button></div>')
  const first=doc.querySelector('button')!
  const hit=vi.spyOn(doc,'elementFromPoint').mockReturnValue(first)
  vi.spyOn(first,'getBoundingClientRect').mockReturnValue(new doc.defaultView!.DOMRect(41,37,35,36))
  const tips=commandNumbers(doc)
  expect(tips.show()).toBe(true)
  expect(doc.querySelectorAll('[data-siren-numbers] span')).toHaveLength(1)
  expect(tips.take(1)).toBe('home')
  expect(tips.take(1)).toBeUndefined()
  tips.show()
  hit.mockReturnValue(doc.querySelectorAll('button')[1]!)
  expect(tips.take(1)).toBeUndefined()
  hit.mockReturnValue(first)
  tips.show()
  doc.body.dataset.workspaceSurface='messaging'
  expect(tips.take(1)).toBeUndefined()
  tips.show()
  doc.dispatchEvent(new doc.defaultView!.Event('scroll'))
  expect(doc.querySelector('[data-siren-numbers]')).toBeNull()
  tips.show()
  first.textContent='不同的内容'
  expect(tips.take(1)).toBeUndefined()
  tips.show()
  vi.spyOn(Date,'now').mockReturnValue(Date.now()+21_000)
  expect(tips.take(1)).toBeUndefined()
})

function searchWindow(options: Partial<Parameters<typeof showSidebarSessionSearch>[1]> = {}) {
  const doc=page('<aside data-dsh-sidebar-root><button data-sidebar-session-search></button></aside>')
  doc.querySelector('button')!.onclick=()=>{showSidebarSessionSearch(doc,{
    results:()=>[], subscribe:()=>()=>{}, open:vi.fn(), ...options
  })}
  const voice=()=>runClientControl(doc,{kind:'search',query:'Q4'},signal,vi.fn())
  return {doc,voice}
}

it('allows a new destination after an empty Siren search while keeping the search available for correction', async()=>{
  const {doc,voice}=searchWindow()
  expect(await runClientControl(doc,{kind:'search',query:''},signal,vi.fn())).toBe(true)
  expect(await voice()).toBe(true)
  expect(prepareSearchNavigation(doc,{kind:'search',query:'Q5'},signal)).toBe(true)
  expect(prepareSearchNavigation(doc,{kind:'pick',list:'search',position:1},signal)).toBe(true)
  expect(prepareSearchNavigation(doc,'browser',AbortSignal.abort())).toBe(false)
  expect(doc.querySelector('dialog[open]')).not.toBeNull()
  expect(prepareSearchNavigation(doc,'browser',signal)).toBe(true)
  expect(doc.querySelector('dialog[open]')).toBeNull()
})

it.each(['manual','edited','results','busy','error','second dialog'])('preserves %s search state instead of switching underneath a dialog',async mode=>{
  const {doc,voice}=searchWindow({
    results:()=>mode==='results'?[{area:'workspaces',key:'1',title:'Q4',time:1}]:[],
    searchHistory:mode==='busy'||mode==='error'?async()=>{throw Error('offline')}:undefined,
  })
  if(mode==='manual')doc.querySelector('button')!.click()
  expect(await voice()).toBe(true)
  if(mode==='edited') {
    const field=doc.querySelector('input')!
    field.value='changed'
    field.dispatchEvent(new doc.defaultView!.Event('input'))
    field.value='Q4'
  }
  if(mode==='error')await vi.waitFor(()=>expect(doc.querySelector('.srb-session-search-results')?.getAttribute('aria-busy')).toBe('false'))
  if(mode==='second dialog')doc.body.appendChild(doc.createElement('dialog')).showModal()
  expect(prepareSearchNavigation(doc,'browser',signal)).toBe(false)
  expect(doc.querySelector('.srb-session-search[open]')).not.toBeNull()
})

function blankWelcome(app: string) {
  const mode = app === 'note' ? 'notes' : app
  const doc = page('<section class="ew-app-welcome" data-workspace-surface="app-welcome">' +
    '<header data-workspace-welcome-view="'+mode+'"></header>' +
    '<button data-workspace-app-create><span></span></button>' +
    '<div id="ew-app-welcome-recent" hidden></div></section>')
  Object.assign(doc.body.dataset,{workspaceSurface:'app-welcome',workspaceWelcomeApp:app})
  const button = doc.querySelector('button')!
  vi.spyOn(button,'getBoundingClientRect').mockReturnValue(new doc.defaultView!.DOMRect(40,60,120,40))
  vi.spyOn(doc,'elementFromPoint').mockReturnValue(button.querySelector('span'))
  return doc
}

it.each(['research','note','spreadsheet','presentation'])('creates exactly once on a visible %s welcome without switching apps',async app=>{
  const doc = blankWelcome(app)
  const open = vi.fn()
  const create = vi.fn(async()=>{
    delete doc.body.dataset.workspaceSurface
    doc.body.innerHTML = '<div class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="'+app+'">' +
      '<header data-srb-session-header data-ework-notes-session="new"></header></div></div>'
    if (app==='note') doc.body.dataset.workspaceSurface='notes'
    return 'new'
  })
  expect(await runClientControl(doc,{kind:'blank',app:'current'},signal,open,create)).toBe(true)
  expect(create).toHaveBeenCalledExactlyOnceWith(app,signal)
  expect(open).not.toHaveBeenCalled()
})

it.each(['session','list','masked','hidden','wrong app','mismatch','busy','search','disabled','unmounted'])('refuses shorthand creation with %s',async state=>{
  const doc = blankWelcome('presentation')
  const root = doc.querySelector('section')!
  const open = vi.fn(),create = vi.fn()
  if (state==='session') doc.body.dataset.workspaceWelcomeSession='occupied'
  if (state==='list') doc.querySelector<HTMLElement>('#ew-app-welcome-recent')!.hidden=false
  if (state==='masked') vi.mocked(doc.elementFromPoint).mockReturnValue(doc.body)
  if (state==='hidden') root.hidden=true
  if (state==='wrong app') doc.body.dataset.workspaceWelcomeApp='browser'
  if (state==='mismatch') doc.body.dataset.workspaceWelcomeApp='note'
  if (state==='busy') root.setAttribute('aria-busy','true')
  if (state==='disabled') doc.querySelector('button')!.disabled=true
  if (state==='unmounted') root.remove()
  if (state==='search') doc.body.insertAdjacentHTML('beforeend','<dialog class="srb-session-search" open></dialog>')
  expect(await runClientControl(doc,{kind:'blank',app:'current'},signal,open,create)).toBe(false)
  expect(create).not.toHaveBeenCalled()
  expect(open).not.toHaveBeenCalled()
})
