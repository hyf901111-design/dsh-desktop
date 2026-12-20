import { Window } from 'happy-dom'
import { mockControlLayout } from './helpers/command-layout'
import { afterEach, expect, it, vi } from 'vitest'
import { clientCommands, clientTranscript, type ClientTarget, type CommandDestination } from '../src/shared/command-navigation'
import { CommandController } from '../src/main/quick-command/controller'
import { CommandExecution } from '../src/main/quick-command/execution'
import { VoiceIntent } from '../src/main/quick-command/voice-intent'
import { runClientControl } from '../src/preload/command-navigation'
import { onSidebarAppSession } from '../src/preload/sidebar-app-sessions'

const targets = (words: string, focused = true) => clientCommands(words, focused)?.map(step => step.target)
it.each([
  ['打开研究看板', 'research'], ['在奥德赛里，帮我切换到笔记应用', 'note'],
  ['新建一份表格', 'spreadsheet'], ['新建一个演示文稿', 'presentation'],
  ['去 PPT 首页', 'presentation'], ['返回工作首页', 'home'],
  ['打开图像应用', 'image-factory'], ['切换到聊天', 'messaging'],
  ['进入定时任务', 'scheduled'], ['打开知识库', 'knowledge'], ['进入插件中心', 'plugin'],
  ['打开浏览器', 'browser'], ['请把奥德赛里的看板打开', 'research']
])('binds an imperative to the focused Odyssey window: %s', (words, app) => {
  expect(targets(words)).toEqual([app])
  expect(new VoiceIntent().accept(words, Date.now(), undefined, true, undefined, true)).toBe(words)
})

it('repairs observed Mandarin homophones only for complete spoken client actions', () => {
  const gate = new VoiceIntent()
  const recognized = (text: string) => gate.accept(text, Date.now(), undefined, true, undefined, true)
  expect(recognized('新建当前应用绘画')).toBe('新建当前应用会话')
  expect(recognized('回到工作首页首')).toBe('回到工作首页')
  expect(recognized('收集底部面板')).toBe('收起底部面板')
  expect(recognized('折叠底部面板面')).toBe('折叠底部面板')
  expect(clientTranscript('输入折叠底部面板面',true)).toBe('输入折叠底部面板面')
  expect(recognized('按工作曲显示')).toBe('按工作区显示')
  expect(recognized('把左侧蓝收起来')).toBe('把左侧栏收起来')
  expect(targets(recognized('打开知识库然后切换到经验记忆打开绘画搜索')!)).toEqual([
    'knowledge',{kind:'knowledge',section:'memory'},{kind:'search',query:''}
  ])
  expect(targets('搜索会话打开会话搜索')).toEqual([{kind:'search',query:'打开会话搜索'}])
  expect(recognized('打开奥德赛的绘画搜索。')).toBe('打开奥德赛的会话搜索。')
  expect(recognized('在绘画里搜索按工作曲显示')).toBe('在会话里搜索按工作曲显示')
  expect(recognized('搜索会话新建当前应用绘画')).toBe('搜索会话新建当前应用绘画')
  expect(recognized('打开名为新建当前应用绘画的笔记')).toBe('打开名为新建当前应用绘画的笔记')
  expect(targets('新建当前应用绘画')).toBeUndefined()
  expect(targets('搜索绘画作品')).toBeUndefined()
  expect(targets('打开固收模拟看板六卡生成这个看板。')).toEqual([{kind:'project',app:'research',title:'固收模拟看板六卡生成'}])
})

it('requires the client to own implicit instructions and scopes qualified compound instructions', () => {
  expect(targets('打开浏览器', false)).toBeUndefined()
  expect(targets('打开笔记', false)).toBeUndefined()
  expect(targets('展开底部面板', false)).toBeUndefined()
  expect(targets('打开奥德赛的研究看板，然后展开左侧栏，再按时间顺序显示。', false)).toEqual([
    'research', {kind:'panel',panel:'left',open:true}, {kind:'order',recent:true}
  ])
  expect(targets('请在 EWork Odyssey 里面，打开知识库，再切换到经验记忆', false)).toEqual([
    'knowledge',{kind:'knowledge',section:'memory'}
  ])
  expect(targets('展开左侧栏按工作区显示')).toEqual([
    {kind:'panel',panel:'left',open:true}, {kind:'order',recent:false}
  ])
  expect(targets('搜索对话固收模拟')).toEqual([{kind:'search',query:'固收模拟'}])
  expect(targets('把右侧屏收起来，再切换到按工作区显示')).toEqual([
    {kind:'panel',panel:'right',open:false}, {kind:'order',recent:false}
  ])
  expect(targets('打开插件市场，然后查看技能列表，再打开MCP')).toEqual([
    {kind:'plugin',page:'market/plugin'}, {kind:'plugin',page:'skills'}, {kind:'plugin',page:'mcp'}
  ])
  expect(targets('进入演示，然后打开最近项目，再回到应用首页')).toEqual(['presentation',{kind:'recent-projects'},{kind:'back-to-welcome'}])
  expect(targets('打开演示文稿打开定时任务然后展开底部面板')).toEqual([
    'presentation','scheduled',{kind:'panel',panel:'bottom',open:true}
  ])
  expect(targets('打开聊天打开知识库',false)).toBeUndefined()
  expect(targets('搜索会话打开笔记打开表格')).toEqual([{kind:'search',query:'打开笔记打开表格'}])
  expect(targets('打开名为打开表格的笔记')).toEqual([{kind:'project',app:'note',title:'打开表格'}])
  expect(targets('新建当前应用会话')).toEqual([{kind:'new-session'}])
  expect(targets('打开名为「固收模拟看板六卡生成」的看板')).toEqual([{kind:'project',app:'research',title:'固收模拟看板六卡生成'}])
  expect(targets('搜索会话“研究 A”')).toEqual([{kind:'search',query:'研究 A'}])
})

it.each([
  '打开奥德赛的表格了吗？','刚才他说打开研究看板','如果打开笔记，然后打开图像',
  '不要打开研究看板','请先别收起侧边栏','输入“打开知识库，然后打开浏览器”',
  '打开知识库，然后发送文件','打开笔记然后','打开名为“甲然后打开图像”的看板',
  '打开笔记，然后打开表格，然后打开图像，然后打开研究，然后打开插件，然后打开知识库',
  '搜索会话「昨天，然后打开知识库」','在备忘录中打开表格','切换到外部浏览器','打开聊天并删除会话'
])('never compiles part of a compound or quoted instruction: %s', words => {
  expect(targets(words)).toBeUndefined()
})

function runner(navigate: (target: ClientTarget, signal: AbortSignal) => Promise<void>, focused = () => true) {
  const rpc = vi.fn(), desktop = vi.fn()
  const execution = new CommandExecution(rpc, 'unused', undefined, desktop, undefined, navigate, undefined, focused)
  const stop = new AbortController()
  const run = (s: string) => execution.run(s, stop.signal,vi.fn())
  return { execution, run, rpc, desktop, stop }
}

it('stops at a failed or cancelled step without desktop fallback',async () => {
  for (const cancel of [true,false]) {
    const navigate = vi.fn(async () => {
      if (cancel) stop.abort()
      else throw Error('页面未打开')
    })
    const { run, desktop, rpc, stop, execution } = runner(navigate)
    await expect(run('打开插件，然后展开右侧栏')).rejects.toThrow()
    expect(navigate).toHaveBeenCalledOnce()
    expect(rpc).not.toHaveBeenCalled()
    expect(desktop).not.toHaveBeenCalled()
    execution.dispose()
  }
})

it('executes only final speech, preserves the original client focus through the queue and keeps listening',async () => {
  let emit!: (event:object) => void, release!: () => void
  let focused = true
  const seen: ClientTarget[] = []
  const { execution, desktop, rpc } = runner(async app => {
    seen.push(app)
    if (app === 'research') await new Promise<void>(resolve => { release = resolve })
  }, () => focused)
  const draw = vi.fn()
  const controller = new CommandController({startCommand(req,send) {
    emit = event => send({...req,...event} as Parameters<typeof send>[0])
    return {ok:true}
  },cancel:vi.fn(),stop:vi.fn()}, execution, draw)
  const speak = (text:string, level = .7) => {
    for(let i=0;i<6;i++) emit({type:'level',level})
    emit({type:'utterance',text})
  }
  try {
    controller.microphone()
    emit({type:'partial',text:'打开研究看板'})
    speak('他说要打开研究看板')
    speak('打开研究看板',.005)
    await Promise.resolve()
    expect(seen).toEqual([])
    speak('打开研究看板，然后展开底部面板')
    await vi.waitFor(() => expect(seen).toEqual(['research']))
    speak('切换到目录视图')
    focused = false
    expect(seen).toHaveLength(1)
    release()
    await vi.waitFor(() => expect(seen).toEqual(['research',{kind:'panel',panel:'bottom',open:true},{kind:'order',recent:false}]))
    expect(draw.mock.calls.at(-1)![0]).toMatchObject({speech:'listening',running:false,error:false})
    expect(rpc).not.toHaveBeenCalled()
    expect(desktop).not.toHaveBeenCalled()
  } finally { controller.dispose() }
})

let win: Window | undefined
afterEach(async () => { await win?.happyDOM.close(); win = undefined })
function fixture(markup: string) {
  win = new Window()
  const doc = win.document as unknown as Document
  mockControlLayout(doc)
  doc.body.innerHTML = markup
  const signal = new AbortController().signal
  const open = vi.fn(async (app: CommandDestination) => {
    doc.body.dataset.workspaceSurface = 'app-welcome'
    doc.body.dataset.workspaceWelcomeApp = app
  })
  const run = (words:string) => runClientControl(doc, targets(words)![0] as Parameters<typeof runClientControl>[1],signal,open)
  return {doc,run,open}
}

it('waits for a collapsed sidebar to expand, and setting an already selected order or panel never toggles it off',async () => {
  const {doc, run} = fixture('<aside data-dsh-sidebar-root data-dsh-sidebar-wide="false"><button class="hHd-Xa_toggle"></button>' +
    '<button data-sidebar-session-view aria-pressed="true"></button></aside><button data-odyssey-panel-entry="bottom" aria-expanded="false"></button>')
  const rail = doc.querySelector('aside')!
  const transition = vi.fn(() => { setTimeout(() => { rail.dataset.dshSidebarWide = 'true' },10) })
  rail.querySelector('button')!.onclick = transition
  const order = doc.querySelector<HTMLButtonElement>('[data-sidebar-session-view]')!
  order.onclick = () => { expect(rail.dataset.dshSidebarWide).toBe('true'); order.setAttribute('aria-pressed','false') }
  const bottom = doc.querySelector<HTMLButtonElement>('[data-odyssey-panel-entry]')!
  const expand = vi.fn(() => bottom.setAttribute('aria-expanded','true'))
  bottom.onclick = expand
  expect(await run('按工作区显示')).toBe(true)
  expect(await run('展开左侧栏')).toBe(true)
  expect(await run('展开底部面板')).toBe(true)
  expect(await run('展开底部面板')).toBe(true)
  expect(expand).toHaveBeenCalledOnce()
  expect(transition).toHaveBeenCalledOnce()
})

it('opens the resident tab and searches through the native input without opening a search result', async () => {
  const {doc,run} = fixture('<aside data-dsh-sidebar-root><button data-sidebar-session-search></button></aside>' +
    '<button data-odyssey-panel-entry="right" aria-expanded="true"></button><div class="t8lSSG_panel"><div data-odyssey-resident-files-tab></div></div>')
  const tab = doc.querySelector<HTMLElement>('[data-odyssey-resident-files-tab]')!
  tab.addEventListener('sherlock:command-panel-tab', () => tab.setAttribute('aria-selected','true'))
  expect(await run('切换到右侧的文件页签')).toBe(true)
  const input = vi.fn()
  doc.querySelector('aside button')!.addEventListener('click', () => {
    const dialog = doc.createElement('dialog')
    dialog.className = 'srb-session-search'
    dialog.innerHTML = '<input type="search">'
    dialog.querySelector('input')!.oninput = input
    doc.body.append(dialog)
    dialog.showModal()
  })
  expect(await run('搜索会话 测试项目')).toBe(true)
  expect(input).toHaveBeenCalledOnce()
  expect(doc.querySelector('input')!.value).toBe('测试项目')
  expect(await run('打开笔记')).toBe(false)
  expect(await run('关闭会话搜索')).toBe(true)
  expect(doc.querySelector('dialog[open]')).toBeNull()
})

it('uses the existing center new action and avoids the create button on a blank welcome',async () => {
  const {doc,run} = fixture('<button data-workspace-new-session="research"></button><button data-workspace-app-create></button>')
  const create = vi.fn()
  doc.querySelector('[data-workspace-app-create]')!.addEventListener('click',create)
  doc.querySelector('button')!.onclick = () => Object.assign(doc.body.dataset,{workspaceSurface:'app-welcome',workspaceWelcomeApp:'research'})
  expect(await run('新建一个会话')).toBe(true)
  expect(await run('新建一个会话')).toBe(true)
  expect(create).not.toHaveBeenCalled()
})

it('opens only one complete, exact title match in the requested app catalog',async () => {
  const {doc,run} = fixture('<button data-workspace-app-recent></button><div class="pI_x6G_centerCol"><div class="wSkVaW_root" data-odyssey-page="research">' +
    '<header data-srb-session-header data-ework-notes-session="first"></header></div></div>')
  const view = doc.defaultView!
  const projects = [{id:'first',title:'ABC'}, {id:'other',title:'Abc'}]
  view.addEventListener('sherlock:workspace-app-projects-request',event => {
    const {mode,requestId} = (event as CustomEvent).detail
    expect(mode).toBe('research')
    view.dispatchEvent(new view.CustomEvent('sherlock:workspace-app-projects-reply',{detail:{requestId,projects,loading:false}}))
  })
  const navigate = vi.fn(async () => { delete doc.body.dataset.workspaceSurface })
  onSidebarAppSession(doc,navigate)
  expect(await run('打开名为ＡＢＣ的研究看板')).toBe(false)
  expect(await run('打开名为AB的研究看板')).toBe(false)
  expect(navigate).not.toHaveBeenCalled()
  projects.pop()
  expect(await run('打开名为ＡＢＣ的研究看板')).toBe(true)
  expect(navigate).toHaveBeenCalledExactlyOnceWith('research','first')
})

it('discards dependent navigation after failure but keeps a separately spoken destination',async()=>{
  let speak!: (text:string)=>void, reject!: (e:Error)=>void
  const run=vi.fn(async(text:string)=> {
    if(text==='打开最近项目')return new Promise<string>((_,fail)=>{reject=fail})
    return '完成'
  })
  const c=new CommandController({startCommand(req,send){
    speak=text=>send({...req,type:'utterance',text})
    return {ok:true}
  },cancel:vi.fn(),stop:vi.fn()},{run,clientFocused:()=>true,dispose:vi.fn()},vi.fn())
  c.microphone()
  speak('打开最近项目')
  await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
  speak('第一项')
  speak('新建空白的')
  speak('返回工作主页')
  reject(Error('没有项目'))
  await vi.waitFor(()=>expect(run.mock.calls.map(args=>args[0])).toEqual(['打开最近项目','返回工作主页']))
  c.dispose()
})

it('keeps late cloud navigation after a failed action without replaying dependent voice input',async()=>{
  let speak!: (text:string,read:()=>Promise<string>)=>void
  let fail!: (e:Error)=>void
  let release!: (text:string)=>void
  const run=vi.fn(async(text:string)=>{
    if (text==='打开最近项目') return new Promise<string>((_,reject)=>{fail=reject})
    return '完成'
  })
  const draw=vi.fn()
  const c=new CommandController({startCommand(req,send){
    speak=(text,read)=>send({...req,type:'utterance',text},read)
    return {ok:true,source:'cloud'}
  },cancel:vi.fn(),stop:vi.fn()},{run,clientFocused:()=>true,dispose:vi.fn()},draw)
  try {
    c.microphone()
    speak('打开最近项目',async()=>'打开最近项目')
    await vi.waitFor(()=>expect(run).toHaveBeenCalledOnce())
    speak('新建空白表格',()=>new Promise<string>(resolve=>{release=resolve}))
    speak('打开插件中心',async()=>'打开插件中心')
    await vi.waitFor(()=>expect(release).toBeDefined())
    fail(Error('项目列表加载失败'))
    await vi.waitFor(()=>expect(draw.mock.calls.at(-1)?.[0].error).toBe(true))
    release('新建空白表格')
    await vi.waitFor(()=>expect(run.mock.calls.map(call=>call[0])).toEqual(['打开最近项目','打开插件中心']))
    expect(draw.mock.calls.at(-1)?.[0]).toMatchObject({cloudResults:3,error:false})
  } finally { c.dispose() }
})
