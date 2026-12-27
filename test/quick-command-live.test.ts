import { it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { watchCommandBrake } from '../src/main/quick-command/client-brake'
import { ClientLive } from '../src/main/quick-command/client-live'
import { interfacePlan, rejectedSelection } from '../src/main/quick-command/interface-intent'
import { choiceSequence, publicTabPair } from '../src/main/quick-command/choice-sequence'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { CommandController, type CommandView } from '../src/main/quick-command/controller'
import type { InterfaceSnapshot } from '../src/shared/command-interface'
import type { CommandTranscriber } from '../src/main/hosted-composer-voice'
import { PendingBrake } from '../src/main/quick-command/pending-brake'
import { retractedAction } from '../src/shared/spoken-navigation'

it('keeps the verified fixed selector across result hydration only, without suppressing new pulses',()=>{
  const live=new ClientLive()
  live.setActive(true)
  const targets=[{name:'library.memory',area:'center'}] as const
  let serial=0
  live.receive({serial:++serial,changed:['page'],targets:[...targets]})
  const arrival=live.listControlsSequence
  live.receive({serial:++serial,changed:['results']})
  expect(live.sequence).toBeGreaterThan(arrival)
  expect(live.listControlsSequence).toBe(arrival)
  for(const changed of ['modal','page','controls','layout'] as const){
    live.receive({serial:++serial,changed:['results',changed]})
    expect(live.listControlsSequence).toBe(live.sequence)
  }
  live.receive({serial:++serial,changed:['results'],targets:[...targets]})
  expect(live.listControlsSequence).toBe(live.sequence)
  live.receive({serial:++serial,changed:['results'],interrupt:'obscured'})
  expect(live.targets).toEqual([])
  expect(live.listControlsSequence).toBe(live.sequence)
  live.receive({serial:serial+2,changed:['results']})
  expect(live.listControlsSequence).toBe(live.sequence)
  live.setActive(false)
  expect(live.listControlsSequence).toBe(live.sequence)
})

it('wakes even if the notification arrived during a probe, drops duplicates and brakes for a gap', async () => {
  const live = new ClientLive()
  live.setActive(true)
  const signal = new AbortController()
  const first = live.sequence
  live.receive({ serial: 1, changed: ['page'] })
  await live.wait(first, Date.now() + 9000, signal.signal)
  const mark = live.sequence
  live.receive({ serial: 1, changed: ['page'] })
  expect(live.sequence).toBe(mark)
  const wait = live.wait(mark, Date.now() + 9000, signal.signal)
  expect(live.receive({ serial: 3, changed: ['controls'] })).toBe('moved')
  await wait
  const cancelled = live.wait(live.sequence, Date.now() + 9000, signal.signal)
  signal.abort(new Error('stop'))
  await expect(cancelled).rejects.toThrow('stop')
  live.setActive(false)
  const idle = live.sequence
  live.receive({ serial: 4, changed: ['page'] })
  expect(live.sequence).toBe(idle)
})

it('waits for the first actual task count after a page acknowledgment and never reopens the page', async () => {
  const live = new ClientLive()
  live.setActive(true)
  let surface = 'home',
    loaded = false
  const probe = vi.fn(
    async (): Promise<InterfaceSnapshot> => ({
      surface,
      fields: {},
      token: 'T',
      facts: { page: surface === 'home' ? '首页' : '定时任务', ...(loaded ? { count: '列表 17 条' } : {}) },
    }),
  )
  const nav = vi.fn(async () => {
    surface = 'scheduled'
  })
  const client = new ClientInterface(probe, nav, () => true, undefined, undefined, live)
  const text = '打开定时任务，然后告诉我任务总数'
  const running = client.run({ text, local: text }, new AbortController().signal, () => {})
  await vi.waitFor(() => expect(nav).toHaveBeenCalledTimes(1))
  const before = probe.mock.calls.length
  await new Promise((resolve) => setTimeout(resolve, 86))
  expect(probe.mock.calls.length).toBe(before)
  loaded = true
  live.receive({ serial: 1, changed: ['results'] })
  await expect(running).resolves.toContain('17 条')
  expect(nav).toHaveBeenCalledTimes(1)
  expect(probe.mock.calls.length).toBe(before + 1)
})

function control(ui?:ConstructorParameters<typeof CommandController>[7]) {
  let emit!: (value: object, tx?: CommandTranscriber) => void
  let state: CommandView | undefined
  let draws = 0
  let running: AbortSignal | undefined
  const run = vi.fn(async (_text: string, signal: AbortSignal) => {
    running = signal
    await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }))
    return 'late'
  })
  const c = new CommandController(
    {
      startCommand(request, send) {
        emit = (value, tx) => send({ ...request, ...value } as Parameters<typeof send>[0], tx)
        return { ok: true }
      },
      cancel: vi.fn(),
      stop: vi.fn(),
    },
    { run, clientFocused: () => true, dispose: vi.fn() },
    (next) => {
      draws++
      state = next
    },
    undefined,undefined,undefined,undefined,ui
  )
  c.microphone()
  function speak(text: string, tx?: CommandTranscriber) {
    for (let i = 0; i < 6; i++) emit({ type: 'level', level: 0.68 })
    emit({ type: 'utterance', text }, tx)
  }
  return { c, run, emit, speak, state: () => state, running: () => running, draws: () => draws }
}

it('coalesces identical preview drawings but rechecks the visible scene and source on every partial', () => {
  const ui = { anticipate: vi.fn(), run: vi.fn(async () => '已核实') }
  const t=control(ui)
  try {
    const text='打开研究看板'
    t.emit({type:'partial',text})
    const first=t.state()
    expect(first).toMatchObject({partial:text,streaming:false})
    t.emit({type:'partial',text})
    expect(ui.anticipate).toHaveBeenCalledTimes(2)
    expect(t.state()).toBe(first)
    t.emit({type:'partial',text,source:'cloud'})
    const hosted=t.state()
    expect(hosted).toMatchObject({partial:text,streaming:true})
    t.emit({type:'partial',text,source:'cloud'})
    expect(t.state()).toBe(hosted)
    t.emit({type:'partial',text:'打开研究画布',source:'cloud'})
    expect(t.state()).toMatchObject({partial:'打开研究画布',streaming:true})
    expect(ui.anticipate).toHaveBeenCalledTimes(5)
    expect(ui.run).not.toHaveBeenCalled()
  } finally {t.c.dispose()}
})

it('extends the hint lifetime even when a repeated preview does not redraw', () => {
  vi.useFakeTimers()
  const t=control()
  try {
    t.emit({type:'input-incomplete'})
    const first=t.draws()
    vi.advanceTimersByTime(1100)
    t.emit({type:'input-incomplete'})
    // Input loss still resets the level independently of the hint.
    expect(t.draws()-first).toBe(1)
    vi.advanceTimersByTime(520)
    expect(t.state()?.speechHint).toContain('没听清')
    vi.advanceTimersByTime(1100)
    expect(t.state()?.speechHint).toBeUndefined()
  } finally {t.c.dispose();vi.useRealTimers()}
})

it.each(['先停一下', '等一下，我想自己来', 'stop now', '别动了！', '哎，先停一下', '嗯。等一下教我怎么选按钮',
  '算了','算了取消','哎呀算了吧','别点了','取消刚才的操作','不用了，别执行',
  '我说反了','我刚才说错了，别改了','刚才那个说错了','说错了先别操作','取消，保持原样','别做了','别改了',
  '但是不去了','还是不点了','不过，我先不切了','可是不打开了','不去了',
  '别执行','先不用操作','不要执行了','不要动了','先不要再点了','嗯，暂时不用改了','不要弄了吧'])(
  'brakes on explicit partial %s before the cloud final and discards dictated continuations',
  async (phrase) => {
    const t = control()
    try {
      t.speak('打开研究看板')
      await vi.waitFor(() => expect(t.running()?.aborted).toBe(false))
      for (const text of ['停', '暂停', '取消', '他说先停一下', '输入等一下我就来', '把标题改成停一下',
        '帮我算一下','算了几项','统计一下取消数','他说算了','把标题改成不用了','取消筛选','搜索取消刚才的操作',
        '在搜索框里输入我说错了','我说错了几个数字','我说反了吗','他刚才那个说错了','取消已开启的筛选',
        '但是他不去了','但是不去了吗','输入还是不点了','不过我想先看一下','但是不去那儿',
        '不要动','不要动原表','不要动刚才那个高度','他说不要动了','输入不要动了','不要动了吗']) {
        t.emit({ type: 'partial', text })
        expect(t.running()?.aborted).toBe(false)
      }
      t.emit({ type: 'partial', text: phrase, source: 'cloud' })
      expect(t.running()?.aborted).toBe(true)
      expect(t.state()?.running).toBe(false)
      t.speak('打开表格')
      expect(t.run).toHaveBeenCalledTimes(1)
      t.speak('打开定时任务')
      await vi.waitFor(() => expect(t.run).toHaveBeenCalledTimes(2))
      expect(t.run.mock.calls[1]![0]).toContain('定时任务')
    } finally {
      t.c.dispose()
    }
  },
)

it.each(['不要动','先不用改','不要再点','不要动刚改的表格','不要动了吗','不用改小标题'])(
  'leaves room for an object after a negative verb, then rechecks the whole utterance %s', async phrase=>{
    const t=control()
    try {
      t.speak('打开研究看板')
      await vi.waitFor(()=>expect(t.running()?.aborted).toBe(false))
      const task=t.running()
      for(const part of ['不','不要','不要动',phrase]){
        t.emit({type:'partial',text:part})
        expect(task?.aborted).toBe(false)
      }
      t.speak(phrase)
      expect(task?.aborted).toBe(['不要动','先不用改','不要再点'].includes(phrase))
    } finally { t.c.dispose() }
  },
)

it('honours a separate stay-on-page request without cancelling on a literal, a question or a status',async()=>{
  for (const veto of ['坚决不切换页面','不换这个页面了','我不跳转了','别离开当前界面啊','不，切换页面']){
    const t=control()
    try {
      t.speak('打开研究看板')
      await vi.waitFor(()=>expect(t.running()?.aborted).toBe(false))
      const task=t.running()
      for(const text of ['他说不切换页面','在搜索栏输入不换页','打开不跳转页面这个文档','不切换页面吗','知识库不跳转了怎么办','不换页的设置','搜索不跳转页面']){
        expect(retractedAction(text,true),text).toBe(false)
      }
      t.speak(veto)
      expect(task?.aborted,veto).toBe(true)
    } finally { t.c.dispose() }
  }
})

it('does not open a catalog item when both readers withheld a search on another page', async () => {
  const ui = { anticipate:vi.fn(), run:vi.fn(async () => 'unexpected') }
  const t=control(ui)
  try {
    const text='先打开定时任务将类型选全局任务列表里的检索词换成下月任务等我确认'
    const hosted=vi.fn(async () => text)
    t.speak(text,hosted)
    await vi.waitFor(()=>expect(hosted).toHaveBeenCalledOnce())
    await new Promise(resolve=>setImmediate(resolve))
    expect(t.run).not.toHaveBeenCalled()
    expect(ui.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})

it('carries a complete page switch through two readings with a first-person aside',async()=>{
  const ui={anticipate:vi.fn(),run:vi.fn(async()=>'已核实')}
  for(const [local,spoken] of [
    ['帮我去演示文稿那边吧我来看看','帮我去演示文稿那边吧，我来看看。'],
    ['你帮忙把当前页面切换到知识库现在就做','你帮忙把当前页面切换到知识库，现在就做。'],
    ['嘿搭档赶紧把当前页面切到工作首页吧现在就做','嘿，搭档，赶紧把当前页面切到工作首页吧，现在就做。'],
    ['快点给我切过去看表格呀','快点给我切过去看表格呀。'],
    ['麻烦一下定时任务那儿你帮我开开','麻烦一下，定时任务那儿你帮我开开。'],
    ['给我把研究看板打开现在就去做','给我把研究看板打开，现在就去做。'],
    ['嘿我这想去图像工厂你快给我带过去','嘿，我这想去图像工厂，你快给我带过去。'],
    ['马上去图像工厂我有事要办','马上去图像工厂，我有事要办。']
  ] as const){
    const t=control(ui)
    try{
      t.speak(local,async()=>spoken)
      await new Promise(resolve=>setImmediate(resolve))
      expect(t.run,t.state()?.message ?? spoken).toHaveBeenCalledTimes(1)
      expect(ui.run).not.toHaveBeenCalled()
    } finally { t.c.dispose() }
  }
})

it('keeps a pending navigation cancellable through a clause break and a late objection',async()=>{
  const t=control()
  let done!:(s:string)=>void
  try{
    const phrase='打开笔记'
    t.speak(phrase,async()=>await new Promise<string>(resolve=>{done=resolve}))
    await vi.waitFor(()=>expect(done).toBeTypeOf('function'))
    t.emit({type:'command-onset'})
    t.emit({type:'partial',text:'但'})
    t.emit({type:'partial',text:'但是'})
    done(phrase)
    await new Promise(resolve=>setImmediate(resolve))
    expect(t.run).not.toHaveBeenCalled()
    for(const text of ['但是不','但是不去','但是不去了']) t.emit({type:'partial',text})
    t.speak('但是不去了')
    await new Promise(resolve=>setImmediate(resolve))
    expect(t.run).not.toHaveBeenCalled()
    t.speak('打开研究看板')
    await vi.waitFor(()=>expect(t.run).toHaveBeenCalledOnce())
  }finally{t.c.dispose()}
})

it('bounds a short lead and promotes the same pending result only on real evidence', async () => {
  vi.useFakeTimers()
  try {
    const brake = new PendingBrake()
    brake.lead()
    const first = brake.pending
    expect(first).toBeDefined()
    vi.advanceTimersByTime(155)
    brake.lead()
    brake.sustain()
    expect(brake.pending).toBe(first)
    vi.advanceTimersByTime(26)
    expect(brake.pending).toBeUndefined()
    await first
    brake.lead()
    const next = brake.pending
    vi.advanceTimersByTime(119)
    brake.onset()
    brake.lead()
    vi.advanceTimersByTime(520)
    expect(brake.pending).toBe(next)
    brake.onset()
    vi.advanceTimersByTime(22)
    expect(brake.pending).toBeUndefined()
    await next
    brake.lead()
    const word = brake.pending
    brake.partial('先')
    vi.advanceTimersByTime(740)
    brake.onset()
    expect(brake.pending).toBe(word)
    brake.partial('先搜')
    expect(brake.pending).toBeUndefined()
    await word
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})

it('waits for a possible self-correction only once and frees an independent request immediately', () => {
  vi.useFakeTimers()
  try {
    const brake = new PendingBrake()
    for (const [early, later] of [['我','我刚才'], ['刚才','刚才那个'], ['说','说错'], ['我说','我说说错'],
      ['说错','说错错了'],['说','说反反了'],['刚才那个说','刚才那个说错错'],
      ['但','但是不去'],['不过','不过我先不切'],['可是','可是不打开'],['还是','还是不点']] as const) {
      brake.onset()
      const original = brake.pending
      vi.advanceTimersByTime(420)
      brake.partial(early)
      vi.advanceTimersByTime(655)
      brake.partial(later)
      expect(brake.pending, later).toBe(original)
      vi.advanceTimersByTime(260)
      expect(brake.pending,later).toBeUndefined()
    }
    for (const [start, full] of [['我','我想看看文件'], ['刚才','刚才那张表'], ['别','别的呢'],
      ['我说','我说的是报表'],['刚才那个说','刚才那个说明书'],['我说错','我说错了几个字'],
      ['但','但是把右边栏展开'],['还是','还是打开笔记'],['不过','不过我想先查询']] as const) {
      brake.onset()
      brake.partial(start)
      expect(brake.pending).toBeDefined()
      brake.partial(full)
      expect(brake.pending).toBeUndefined()
    }
    expect(vi.getTimerCount()).toBe(0)
  } finally { vi.useRealTimers() }
})

it('bridges the pause before a correction verb once, even when partials alternate',()=>{
  vi.useFakeTimers()
  const brake=new PendingBrake()
  try {
    for(const [head,verb,echo] of [['我','我说','我说说错'],['刚才','刚才那个说','刚才那个说反反']] as const){
      brake.onset()
      const waiting=brake.pending
      brake.partial(head)
      vi.advanceTimersByTime(602)
      brake.partial(verb)
      for(const word of [echo,head,verb,echo]){
        vi.advanceTimersByTime(155)
        brake.partial(word)
        expect(brake.pending,word).toBe(waiting)
      }
      vi.advanceTimersByTime(300)
      expect(brake.pending).toBeUndefined()
      expect(vi.getTimerCount()).toBe(0)
    }
  }finally{brake.release();vi.useRealTimers()}
})

it('keeps a possible stop brief and lets an unrelated continuation release it',()=>{
  vi.useFakeTimers()
  try {
    const brake=new PendingBrake()
    brake.onset()
    vi.advanceTimersByTime(410)
    brake.partial('憋')
    const held=brake.pending
    expect(held).toBeDefined()
    vi.advanceTimersByTime(610)
    brake.partial('憋坐了')
    expect(brake.pending).toBe(held)
    vi.advanceTimersByTime(300)
    expect(brake.pending).toBeUndefined()
    brake.onset()
    brake.partial('别')
    brake.partial('别的列表里面有几项')
    expect(brake.pending).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  } finally {vi.useRealTimers()}
})

it('only withdraws on a direct change of mind, never on quoted speech, an address or a field name',()=>{
  for(const v of ['爱你别动我改主意了','哎你先不要点，我自己来','请您别动我反悔了','别改，我说错了',
      '等会儿不切了','哎等会，先不看了','等一会儿我不去了，保持原样','爱等会不切了，先停在这儿'])
    expect(retractedAction(v),v).toBe(true)
  for(const v of ['先不去','先不去了解一下吗','我暂时不开会','他说唉先不去了','搜索先不去了','“先不去了”','先不去了这个标题',
      '等会儿','等会儿我想切换到笔记','等会儿不切了吗','搜索等会不切了','“等会不切了”','他说等会儿不切了','等会儿不切了这个标题'])
    expect(retractedAction(v,true),v).toBe(false)
  for(const v of ['哎你别动我','爱你','你别动我的原表','“你别动，我自己来”','他说你别改我反悔了','别点我自己来的那张卡','别动我改主意这个标题','哎，麻烦你帮我打开看板'])
    expect(retractedAction(v),v).toBe(false)
})

it('keeps a called-out stop reversible through speech revisions without delaying a new subject',async()=>{
  for(const words of [
    ['哎','哎你','哎你别','哎你别动我','哎你别动我改','哎你别动我改主意了'],
    ['爱','爱你','爱你别','爱你我','你别动我','你别动我改主意了'],
    ['您','您先','您先别','您先别改我','您先别改我反悔了'],
    ['嗯','嗯请你','嗯请你先','请你先不要','请你先不要点我','请你先不要点我自己来'],
  ]){
    vi.useFakeTimers()
    const t=control()
    try{
      let finish!:(v:string)=>void
      const opening='打开工作首页'
      t.speak(opening,async()=>new Promise<string>(resolve=>{finish=resolve}))
      await vi.advanceTimersByTimeAsync(1)
      t.emit({type:'command-onset'})
      t.emit({type:'command-sustained'})
      finish(opening)
      for (const word of words){
        await vi.advanceTimersByTimeAsync(290)
        t.emit({type:'partial',text:word})
        expect(t.run,word).not.toHaveBeenCalled()
      }
      t.speak(words.at(-1)!)
      await vi.advanceTimersByTimeAsync(2600)
      expect(t.run).not.toHaveBeenCalled()
      t.speak('展开右侧栏')
      await vi.advanceTimersByTimeAsync(1)
      expect(t.run).toHaveBeenCalledOnce()
    }finally{t.c.dispose();vi.useRealTimers()}
  }
})
it('does not start a hold on a vocative or extend it on repetitions, other objects or independent verbs',()=>{
  vi.useFakeTimers()
  const b=new PendingBrake()
  try{
    for(const word of ['爱','哎你','您']){
      b.partial(word)
      expect(b.pending).toBeUndefined()
      b.onset()
      b.partial(word)
      const first=b.pending
      expect(first).toBeDefined()
      vi.advanceTimersByTime(850)
      b.partial(word)
      expect(b.pending).toBe(first)
      vi.advanceTimersByTime(201)
      expect(b.pending).toBeUndefined()
    }
    for(const text of ['你别动我的原表','哎你别的列表','你先查一下这份预算','爱你这首歌','请你打开研究看板','您先不要点左边']){
      b.onset()
      b.partial('你')
      b.partial('你别')
      expect(b.pending).toBeDefined()
      b.partial(text)
      expect(b.pending,text).toBeUndefined()
    }
    b.onset()
    b.partial('爱你别')
    vi.advanceTimersByTime(1250)
    b.partial('爱你别动我改主')
    vi.advanceTimersByTime(200)
    expect(b.pending).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  }finally{b.release();vi.useRealTimers()}
})

it('lets sustained speech and a hesitant first syllable cancel an in-flight navigation before any action',async()=>{
  for(const stop of ['等等','啊，等等','嗯等等刚说的取消','呃等一下刚才说的别做了']){
    const t=control()
    vi.useFakeTimers()
    try{
      let done!:(s:string)=>void
      const first='打开工作首页'
      t.speak(first,async()=>new Promise<string>(r=>{done=r}))
      await vi.advanceTimersByTimeAsync(1)
      t.emit({type:'command-onset'})
      for(let i=0;i<3;i++){
        t.emit({type:'level',level:.45})
        await vi.advanceTimersByTimeAsync(80)
      }
      done(first)
      await vi.advanceTimersByTimeAsync(475)
      expect(t.run).not.toHaveBeenCalled()
      t.emit({type:'partial',text:'嗯'})
      await vi.advanceTimersByTimeAsync(898)
      expect(t.run).not.toHaveBeenCalled()
      t.emit({type:'partial',text:stop})
      t.speak(stop)
      await vi.advanceTimersByTimeAsync(3000)
      expect(t.run,stop).not.toHaveBeenCalled()
      t.speak('展开右侧栏')
      await vi.advanceTimersByTimeAsync(1)
      expect(t.run).toHaveBeenCalledOnce()
    }finally{t.c.dispose();vi.useRealTimers()}
  }
})

it('only stops a pending resumed switch for a whole withdrawal and never renews the pause on repeated words',()=>{
  const brake=new PendingBrake()
  vi.useFakeTimers()
  try{
    for(const [parts,final] of [
      [['我','我看','我看一','我看一下','我看一下诶','我看一下诶先别'],'我看一下，诶先别开'],
      [['先','先别','先别切'],'先别切换'],
      [['我看一下','我看一下先别','我看一下先别动我改主意','我看一下先别动我了主意',
        '我看一下先别改主意了主意','我看一下先别改主意了'],'我看一下先别动我改主意了'],
      [['我看看','我看看你先别开','我看看你先别开我'],'我看看你先别开我改主意了'],
      [['嗯','嗯等','嗯等一会','嗯等一会先','嗯等一会先去'],'嗯，等一会先别去'],
    ] as const){
      brake.cadence(150)
      brake.onset()
      const held=brake.pending
      for(const part of parts){
        brake.partial(part)
        expect(brake.pending,part).toBe(held)
      }
      expect(brake.revisedObjection(final,true),final).toBe(true)
      for(const other of ['我看一下天气','我看一下“先别开”','我看一下先别打开表格','我看看你先别拍我',
        '我看一下先别拍我改主意了吗','等会儿先去','先别切换标题','先别去那里','输入等会先别去','他说我看一下先别开'])
        expect(brake.revisedObjection(other,true),other).toBe(false)
      brake.release()
      expect(brake.revisedObjection(final,true)).toBe(false)
    }
    brake.onset()
    brake.partial('我看一下')
    expect(brake.pending).toBeUndefined()
    brake.cadence(120)
    brake.onset()
    brake.sustain('speech')
    for(let i=0;i<12;i++){
      brake.partial('我看一下你先别开')
      vi.advanceTimersByTime(180)
    }
    expect(brake.pending).toBeUndefined()
    brake.cadence(150)
    brake.onset()
    brake.partial('等会儿先去')
    expect(brake.pending).toBeDefined()
    brake.partial('等会儿先去找昨天的记录')
    expect(brake.pending).toBeUndefined()
  }finally{brake.release();vi.useRealTimers()}
})

it('only holds an objectless request to open the preceding destination through a matching retraction',()=>{
  const brake=new PendingBrake()
  vi.useFakeTimers()
  try{
    for(const final of ['帮我打开一下，艾别开了，我改主意了','请你打开一下，别打开了','替我点开，先不要点开了，算了']){
      brake.cadence(155,true)
      brake.onset()
      brake.sustain('speech')
      expect(brake.revisedObjection(final,true)).toBe(true)
      expect(brake.revisedObjection(final,false)).toBe(false)
      for(const other of [final+'吗',final+'那个页面','刚才他说'+final,'帮我打开一下别人的表格',
        '帮我打开一下别开了这本书','给我打开一下，先别改了','帮我打开一下，别开视频','帮我打开一下，我改主意了']){
        expect(brake.revisedObjection(other,true),other).toBe(false)
      }
      brake.release()
      expect(brake.revisedObjection(final,true)).toBe(false)
    }
    for(const rest of ['文档','上次那个','这条消息','别人的看板','别开生面的作品','我保存的卡片']){
      brake.cadence(155,true)
      brake.onset()
      brake.sustain('speech')
      brake.partial('帮我打开一下')
      expect(brake.pending).toBeDefined()
      brake.partial('帮我打开一下'+rest)
      expect(brake.pending).toBeUndefined()
    }
    // A text-only update or a volume spike does not delay another turn.
    brake.cadence(155,true)
    brake.onset()
    brake.sustain()
    brake.partial('帮我打开')
    expect(brake.pending).toBeUndefined()
    brake.cadence(155)
    brake.onset()
    brake.sustain('speech')
    brake.partial('帮我')
    expect(brake.pending).toBeUndefined()
    brake.cadence(155,true)
    brake.onset()
    brake.sustain('speech')
    for (let i=0;i<12;i++){
      brake.partial('帮我打开一下爱别')
      vi.advanceTimersByTime(200)
    }
    expect(brake.pending).toBeUndefined()
  } finally {brake.release();vi.useRealTimers()}
})

it('waits for the first late word only after sustained voiced frames and bounds the wait from onset', async()=>{
  for(const next of ['stop','new','timeout','volume'] as const){
    const t=control()
    vi.useFakeTimers()
    try{
      let done!:(s:string)=>void
      const first='打开工作首页'
      t.speak(first,async()=>new Promise<string>(r=>{done=r}))
      await vi.advanceTimersByTimeAsync(1)
      t.emit({type:'command-lead'})
      await vi.advanceTimersByTimeAsync(82)
      t.emit({type:'command-onset'})
      done(first)
      for(let i=0;i<4;i++){
        t.emit({type:'level',level:.42})
        await vi.advanceTimersByTimeAsync(65)
      }
      if(next!=='volume')t.emit({type:'command-sustained'})
      await vi.advanceTimersByTimeAsync(698)
      expect(t.run,next).toHaveBeenCalledTimes(next==='volume'?1:0)
      if(next==='volume')continue
      t.emit({type:'command-sustained'})
      if(next==='stop'){
        t.emit({type:'partial',text:'等一'})
        await vi.advanceTimersByTimeAsync(240)
        t.emit({type:'partial',text:'等一下'})
        t.speak('等一下先别操作')
        await vi.advanceTimersByTimeAsync(2200)
        expect(t.run).not.toHaveBeenCalled()
      }else if(next==='new'){
        t.emit({type:'partial',text:'再找一下'})
        await vi.advanceTimersByTimeAsync(2)
        expect(t.run).toHaveBeenCalledOnce()
      }else{
        await vi.advanceTimersByTimeAsync(158)
        expect(t.run).toHaveBeenCalledOnce()
      }
    }finally{t.c.dispose();vi.useRealTimers()}
  }
})

it('keeps a pending control reversible while a cancellation object or overlapping syllable is still forming',async()=>{
  for(const [parts,finish] of [
    [[[0,'取'],[35,'取消'],[708,'取消保'],[222,'取消保持'],[340,'取消保持原']],'取消，保持原样'],
    [[[0,'取'],[35,'取消'],[638,'取消维'],[221,'取消维持'],[333,'取消维持原']],'取消，维持原样'],
    [[[379,'爱'],[784,'爱不'],[206,'等等不'],[12,'等等不去']],'哎等等，不去了，留在这儿。'],
    [[[372,'不'],[350,'如果'],[234,'如果别'],[82,'如果别进']],'如果别进了'],
    [[[232,'不'],[250,'不过'],[203,'不过别'],[132,'不过别切']],'不过别切换了'],
    [[[421,'爱'],[387,'等会儿'],[289,'等会儿不'],[179,'等会儿不切']],'等会儿不切了先停在这儿'],
    [[[402,'哎等'],[269,'哎等会'],[283,'等会我'],[237,'等会我先不点']],'等会我先不点了'],
    [[[324,'爱'],[786,'等会儿'],[216,'等会儿会不'],[18,'爱会不'],[187,'爱会切了']],'等会儿不切了'],
    [[[210,'嗯'],[701,'嗯，等一会'],[440,'会不'],[220,'会开了']],'等一会我先不开了'],
    [[[510,'哎'],[293,'哎先'],[8,'哎先不'],[291,'唉先不去']],'唉，先不去了，保持现在这样。'],
    [[[380,'先'],[419,'先不'],[340,'先不打'],[219,'先不打开']],'先不打开了'],
    [[[186,'我'],[335,'我暂时'],[317,'我暂时不'],[109,'我暂时不切']],'我暂时不切换了，维持原样'],
    [[[416,'不'],[3,'不要'],[560,'不要动']],'不要动了'],
    [[[315,'我'],[604,'我说'],[13,'我说说错'],[183,'我说错'],[130,'我说错']],'我说错了'],
    [[[315,'我'],[598,'我说'],[207,'我说说错'],[112,'我说说错']],'我说错了，先别做'],
    [[[291,'刚才'],[583,'刚才那个说'],[366,'刚才那个说反']],'刚才那个说反了'],
    [[[220,'先'],[332,'先不'],[135,'先不要'],[497,'先不要再']],'先不要再做了'],
    [[[310,'不用'],[577,'不用改']],'不用改了'],
    [[[0,'先'],[195,'先取消'],[560,'先取消刚'],[190,'先取消刚才的']],'先取消刚才的操作'],
    [[[0,'算'],[280,'算了不']],'算了不用了'],
    [[[0,'嗯算了不']],'嗯，算了不用了'],
    [[[0,'算'],[220,'算了不'],[280,'算了不要']],'算了不要切'],
    [[[0,'算啦先'],[320,'算啦先不'],[280,'算啦先不要再']],'算啦先不要再选了'],
    [[[0,'先'],[278,'先等'],[176,'先等一'],[212,'先等一下一']],'先等一下'],
    [[[0,'先停'],[418,'先停一下一']],'先停一下'],
  ] as const){
    const t=control()
    vi.useFakeTimers()
    try{
      const text='打开工作首页'
      let finishVoice!:(s:string)=>void
      t.speak(text,async()=>new Promise<string>(r=>{finishVoice=r}))
      await vi.advanceTimersByTimeAsync(1)
      t.emit({type:'command-onset'})
      finishVoice(text)
      for(const [ms,fragment] of parts){
        await vi.advanceTimersByTimeAsync(ms)
        t.emit({type:'partial',text:fragment})
        await vi.advanceTimersByTimeAsync(1)
        expect(t.run,fragment).not.toHaveBeenCalled()
      }
      await vi.advanceTimersByTimeAsync(70)
      t.emit({type:'partial',text:finish})
      t.speak(finish)
      await vi.advanceTimersByTimeAsync(2300)
      expect(t.run,finish).not.toHaveBeenCalled()
      t.speak('打开表格')
      await vi.advanceTimersByTimeAsync(1)
      expect(t.run).toHaveBeenCalledOnce()
    }finally{t.c.dispose();vi.useRealTimers()}
  }
})

it('cannot prolong a cancellation indefinitely or use a cancellation prefix to suppress a new subject',()=>{
  vi.useFakeTimers()
  const brake=new PendingBrake()
  try {
    for(const [head,independent] of [
      ['哎先不去','哎先不去点别的菜单'],['我暂时不开','我暂时不开会'],['先不改','先不改表头'],
      ['等等不','等等不去看原文吗'],['稍等不切','稍等不切这个标签'],['不过别去','不过别去切换默认账户'],
      ['取消','取消筛选'],['取消保','取消保护模式'],['算了不','算了不少订单'],
      ['等会儿','等会儿找我'],['哎等会我先不改','哎等会我先不改标题'],
      ['先等一下一','先等一下一个任务完成'],['取消刚','取消刚才选中的标签'],
      ['不要','不要动原表'],['不用改','不用改第一列'],['先不要','先不要查表'],
    ] as const){
      brake.onset()
      const held=brake.pending
      brake.partial(head)
      expect(brake.pending,head).toBe(held)
      brake.partial(independent)
      expect(brake.pending,independent).toBeUndefined()
    }
    brake.onset()
    expect(brake.revisedObjection('如果别去了')).toBe(false)
    brake.partial('不')
    brake.partial('如果')
    expect(brake.revisedObjection('如果别去了')).toBe(true)
    for(const s of ['如果别去了吗','如果别去了怎么办','输入如果别去了','他说如果别进了','如果他不去了','如果不去了'])
      expect(brake.revisedObjection(s),s).toBe(false)
    brake.partial('如果我想换页呢')
    expect(brake.pending).toBeUndefined()
    expect(brake.revisedObjection('如果别去了')).toBe(false)
    for(const continuation of ['会不会下雨','等会儿我想切换到表格','请先打开研究看板','哎会改标题','哎会查看']){
      brake.onset()
      brake.partial('嗯，等会儿')
      brake.partial('会不')
      expect(brake.pending).toBeDefined()
      brake.partial(continuation)
      expect(brake.pending,continuation).toBeUndefined()
    }
    brake.partial('等会儿')
    expect(brake.pending).toBeUndefined()
    brake.onset()
    for(const t of ['等会儿','等会儿会不','会不','会','会开了','等会儿','会不']){
      brake.partial(t)
      vi.advanceTimersByTime(200)
      expect(brake.pending,t).toBeDefined()
    }
    vi.advanceTimersByTime(60)
    expect(brake.pending).toBeUndefined()
    brake.onset()
    const held=brake.pending
    for(const text of ['取','取消','取消','取消保','取消保持','取消保持原','取消保','取']){
      brake.partial(text)
      expect(brake.pending,text).toBe(held)
      vi.advanceTimersByTime(160)
    }
    vi.advanceTimersByTime(360)
    expect(brake.pending).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  }finally{brake.release();vi.useRealTimers()}
})

it('caps speech evidence once and frees the earlier result on a normal word',()=>{
  vi.useFakeTimers()
  const brake=new PendingBrake()
  try{
    brake.sustain()
    expect(brake.pending).toBeUndefined()
    brake.onset()
    const first=brake.pending
    for(let i=0;i<8;i++){vi.advanceTimersByTime(100);brake.sustain()}
    expect(brake.pending).toBe(first)
    vi.advanceTimersByTime(120)
    expect(brake.pending).toBeUndefined()
    for(const particle of ['啊','嗯','呃','哎呀']){
      brake.onset()
      brake.partial(particle)
      vi.advanceTimersByTime(760)
      expect(brake.pending).toBeDefined()
      brake.partial(particle+'接下来打开知识库')
      expect(brake.pending).toBeUndefined()
    }
    brake.onset()
    for(let i=0;i<12;i++){brake.partial('嗯');vi.advanceTimersByTime(100)}
    expect(brake.pending).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  }finally{brake.release();vi.useRealTimers()}
})

it('keeps a repeated wait and its object together even as the address is revised',async()=>{
  vi.useFakeTimers()
  const t=control()
  const brake=new PendingBrake()
  try {
    let finish!:(word:string)=>void
    t.speak('回工作首页',async()=>new Promise<string>(resolve=>{finish=resolve}))
    await vi.advanceTimersByTimeAsync(1)
    t.emit({type:'command-onset'})
    t.emit({type:'command-sustained'})
    finish('回工作首页')
    for(const [delay,text] of [[719,'爱'],[293,'爱等'],[398,'爱'],[210,'爱等等'],[2,'爱等等取'],
      [2,'再等等取'],[488,'再等等'],[318,'再等等取消别'],[180,'哎等等取消别'],[102,'哎等等取消别动']] as const){
      await vi.advanceTimersByTimeAsync(delay)
      t.emit({type:'partial',text})
      expect(t.run,text).not.toHaveBeenCalled()
    }
    t.speak('哎等等取消别动')
    await vi.advanceTimersByTimeAsync(2000)
    expect(t.run).not.toHaveBeenCalled()
    t.speak('展开左侧栏')
    await vi.advanceTimersByTimeAsync(10)
    expect(t.run).toHaveBeenCalledOnce()
    for(const phrase of ['先等等，取消','等一等，别执行了','嗯，稍等，先取消，别改。']){
      expect(retractedAction(phrase,false)).toBe(false)
      expect(retractedAction(phrase,true)).toBe(true)
    }
    for(const literal of ['再等等取消筛选','哎等等，先别改第一列','等一等取消保护','他说稍等，取消','“等等取消”','爱等等取消别动']){
      expect(retractedAction(literal,true),literal).toBe(false)
      brake.onset()
      brake.partial('爱等等取')
      brake.partial(literal+'标题')
      expect(brake.pending,literal).toBeUndefined()
    }
    brake.partial('爱等等取')
    expect(brake.pending).toBeUndefined()
    brake.onset()
    const held=brake.pending
    for(let i=0;i<10;i++){
      brake.partial(i%2?'爱等等':'再等等取消别')
      expect(brake.pending).toBe(held)
      vi.advanceTimersByTime(190)
    }
    expect(brake.pending).toBeUndefined()
  }finally{brake.release();vi.useRealTimers()}
})

it('preserves one bounded pause across a repeated correction until the stop has a final object',async()=>{
  vi.useFakeTimers()
  const t=control()
  const brake=new PendingBrake()
  try {
    let finish!:(word:string)=>void
    t.speak('打开工作首页',async()=>new Promise<string>(resolve=>{finish=resolve}))
    await vi.advanceTimersByTimeAsync(1)
    t.emit({type:'command-onset'})
    t.emit({type:'command-sustained'})
    finish('打开工作首页')
    const parts=['不','不对','不对不对','不对不对取','不对不对取消','不对不对取消别','不对不对取消别动']
    for(const text of parts){
      await vi.advanceTimersByTimeAsync(262)
      t.emit({type:'partial',text})
      expect(t.run,text).not.toHaveBeenCalled()
    }
    t.speak('不对不对，取消，别动。')
    await vi.advanceTimersByTimeAsync(2200)
    expect(t.run).not.toHaveBeenCalled()
    t.speak('展开左侧栏')
    await vi.advanceTimersByTimeAsync(5)
    expect(t.run).toHaveBeenCalledOnce()
    for(const literal of ['不对，取消筛选','不对，我要看年报','不对，别动表格','他说不对取消','“不对，取消”']){
      expect(retractedAction(literal,true)).toBe(false)
      brake.onset()
      brake.partial('不对')
      brake.partial(literal)
      expect(brake.pending).toBeUndefined()
    }
    expect(retractedAction('不对，取消')).toBe(false)
    brake.partial('不对')
    expect(brake.pending).toBeUndefined()
    brake.onset()
    for(let i=0;i<20;i++){
      brake.partial(i%2?'不对不对':'不对')
      await vi.advanceTimersByTimeAsync(100)
    }
    expect(brake.pending).toBeUndefined()
  } finally {brake.release();t.c.dispose();vi.useRealTimers()}
})

it('bounds a new onset even with no transcript or many repeated partials',async()=>{
  vi.useFakeTimers()
  try {
    const brake=new PendingBrake()
    expect(brake.pending).toBeUndefined()
    brake.onset()
    const first=brake.pending!
    for(let i=0;i<5;i++){vi.advanceTimersByTime(100);brake.onset()}
    expect(brake.pending).toBe(first)
    vi.advanceTimersByTime(60)
    expect(brake.pending).toBeUndefined()
    await first
    brake.onset()
    const second=brake.pending!
    vi.advanceTimersByTime(460)
    brake.partial('算')
    vi.advanceTimersByTime(240)
    expect(brake.pending).toBe(second)
    brake.partial('算')
    vi.advanceTimersByTime(320)
    expect(brake.pending).toBeUndefined()
    await second
    brake.partial('取')
    brake.partial('取消')
    expect(brake.pending).toBeDefined()
    brake.partial('取消筛选')
    expect(brake.pending).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  } finally {vi.useRealTimers()}
})

it.each(['obscured','moved','manual'] as const)(
  'invalidates a quiet spoken turn before the first preview on %s, then accepts fresh audio',async reason=>{
    const t=control()
    const stale=Object.assign(vi.fn(async()=> '打开研究看板'),{discard:vi.fn()})
    try{
      t.emit({type:'command-onset'})
      t.emit({type:'level',level:.055})
      t.emit({type:'level',level:.069})
      if(reason==='manual')t.c.takeOver()
      else t.c.sceneChanged(reason)
      t.emit({type:'command-sustained'})
      t.emit({type:'partial',text:'打开研究',source:'cloud'})
      t.emit({type:'partial',text:'打开研究看板'})
      t.speak('打开研究看板',stale)
      await new Promise(r=>setImmediate(r))
      expect(stale.discard).toHaveBeenCalledOnce()
      expect(stale).not.toHaveBeenCalled()
      expect(t.run).not.toHaveBeenCalled()
      t.emit({type:'command-onset'})
      t.speak('打开表格',async()=> '打开表格')
      await vi.waitFor(()=>expect(t.run).toHaveBeenCalledOnce())
      expect(t.run.mock.calls[0]?.[0]).toContain('表格')
    }finally{t.c.dispose()}
  })

it.each(['lead','incomplete','stalled','completed'] as const)(
  'does not treat an isolated lead or an ended voice segment as an open turn: %s',async edge=>{
    const t=control()
    try{
      if(edge==='lead')t.emit({type:'command-lead'})
      else{
        t.emit({type:'command-onset'})
        if(edge==='completed')t.emit({type:'utterance',text:'',quoted:true})
        else t.emit({type:edge==='incomplete'?'input-incomplete':'input-stalled'})
      }
      t.c.takeOver()
      t.emit({type:'command-onset'})
      t.speak('打开定时任务',async()=> '打开定时任务')
      await vi.waitFor(()=>expect(t.run).toHaveBeenCalledOnce())
    }finally{t.c.dispose()}
  })

it('discards a late ASR final after a transient overlay, then accepts fresh speech', async () => {
  const t = control()
  let release!: (text: string) => void
  try {
    t.speak('打开研究看板', async () => await new Promise<string>((resolve) => (release = resolve)))
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    t.c.sceneChanged('obscured')
    expect(t.state()?.speechHint).toContain('弹窗')
    release('打开研究看板')
    t.speak('打开定时任务')
    await vi.waitFor(() => expect(t.run).toHaveBeenCalledTimes(1))
    expect(t.run.mock.calls[0]![0]).toContain('定时任务')
  } finally {
    t.c.dispose()
  }
})

it('accepts a read-only teaching continuation after the same phrase has stopped a delayed action', async () => {
  const ui = {
    anticipate: vi.fn(() => ({ name: 'order', area: 'rail' }) as const),
    run: vi.fn(async (_arg: unknown) => '已标出'),
  }
  const t = control(ui)
  try {
    t.speak('打开研究看板')
    await vi.waitFor(() => expect(t.running()?.aborted).toBe(false))
    t.emit({ type: 'partial', text: '等一下' })
    expect(t.running()?.aborted).toBe(true)
    t.emit({ type: 'partial', text: '等一下，教我怎么切换会话分组' })
    t.speak('等一下，教我怎么切换会话分组', async () => '等一下，教我怎么切换会话分组。')
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    expect(ui.run.mock.calls[0]?.[0]).toMatchObject({ readOnly: true, preview: { name: 'order', area: 'rail' } })
    expect(t.run).toHaveBeenCalledTimes(1)
  } finally {
    t.c.dispose()
  }
})

it('stops on two unmodified presses in the same window and never consumes Escape or tracks another window', () => {
  const control = new EventEmitter(),
    other = new EventEmitter()
  const preventDefault = vi.fn(),
    stop = vi.fn()
  let t = 3
  const off = watchCommandBrake(control as unknown as Electron.WebContents, stop, () => t)
  const key = (type = 'keyDown', args = {}, contents = control) =>
    contents.emit('before-input-event', { preventDefault }, { type, key: 'Escape', ...args })
  const release = () => key('keyUp')
  key()
  key('keyDown', { isAutoRepeat: true })
  key('keyDown', { isAutoRepeat: true })
  release()
  key('keyDown', {}, other)
  t += 1010
  key()
  release()
  control.emit('blur')
  key()
  release()
  key('keyDown', { isComposing: true })
  key()
  release()
  key('keyDown', { control: true })
  key()
  release()
  key('keyDown', { key: 'Enter' })
  key()
  release()
  t += 680
  expect(stop).not.toHaveBeenCalled()
  key()
  expect(stop).toHaveBeenCalledTimes(1)
  off()
  expect(control.eventNames()).toEqual([])
  expect(preventDefault).not.toHaveBeenCalled()
})

it('answers a current tab and bottom status separately, and bins view changes by owner even without a pause', async () => {
  const state = {
    surface: 'home',
    token: '1',
    shell: { bottom: true, left: true, right: true, tab: 'files' as const, recent: true },
    fields: {},
    facts: { tab: '当前文件', bottom: '底部已展开', tabs: '打开了工作、文件' },
  }
  expect(interfacePlan('右边看的是哪一页，还有底部面板现在是展开的不？', state)).toEqual({
    facts: ['tab', 'bottom'],
    steps: [],
  })
  expect(interfacePlan('把左侧栏的绘画排列调成按工作分组，麻烦了', state).steps).toEqual([
    { go: { kind: 'order', recent: false } },
  ])
  const steps = [{ go: { kind: 'tab', tab: 'knowledge' } }, { go: { kind: 'panel', panel: 'bottom', open: false } }]
  expect(interfacePlan('请把右侧切回知识库页顺便把底下面板一起收起来，行不？', state).steps).toEqual(steps)
  expect(interfacePlan('麻烦把右侧切回知识库页底部面板也收起来哈', state).steps).toEqual(steps)
  expect(interfacePlan('把底部面板收起来再把右边调到知识库标签页', state).steps).toEqual([...steps].reverse())
  for (const text of [
    '把右边切到文件页签，底部面板展开之后又收起来',
    '把右边切到知识库页然后把右侧屏收起',
    '把右边切回工作页，底下的面板保持原样，再全部删掉',
  ]) {
    expect(() => interfacePlan(text, state), text).toThrow()
  }
})

it('keeps the time of the first partial across streaming recognition for an explicit pointer question', async () => {
  const ui = { anticipate: vi.fn(), run: vi.fn(async (_arg: unknown) => '已标出') }
  const t = control(ui)
  try {
    const start = Date.now()
    t.emit({ type: 'partial', text: '我鼠标指着' })
    const received = Date.now()
    await new Promise((resolve) => setTimeout(resolve, 24))
    t.emit({ type: 'partial', text: '我鼠标指着的这个按钮是干嘛的' })
    t.speak('我鼠标指着的这个按钮是干嘛的', async () => '我鼠标指着的这个按钮是什么用的？')
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    const req = ui.run.mock.calls[0]![0] as { heardAt: number; readOnly: boolean }
    expect(req.readOnly).toBe(true)
    expect(req.heardAt).toBeGreaterThanOrEqual(start)
    expect(req.heardAt).toBeLessThanOrEqual(received)
    expect(t.run).not.toHaveBeenCalled()
  } finally {
    t.c.dispose()
  }
})

it('times a follow-up at the first spoken reference to a mark rather than at an earlier filler or a later final', async () => {
  const ui = { anticipate: vi.fn(), run: vi.fn(async (_arg: unknown) => '已标出') }
  const t = control(ui)
  try {
    t.emit({ type: 'partial', text: '嗯，那' })
    await new Promise((resolve) => setTimeout(resolve, 20))
    const start = Date.now()
    t.emit({ type: 'partial', text: '嗯，那刚才你圈出来的那个' })
    const end = Date.now()
    await new Promise((resolve) => setTimeout(resolve, 20))
    const text = '嗯，那刚才你圈出来的那个怎么用'
    t.emit({ type: 'partial', text })
    t.speak(text, async () => text)
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    const req = ui.run.mock.calls[0]![0] as { heardAt: number; readOnly: boolean }
    expect(req.heardAt).toBeGreaterThanOrEqual(start)
    expect(req.heardAt).toBeLessThanOrEqual(end)
    expect(req.readOnly).toBe(true)
    expect(t.run).not.toHaveBeenCalled()
  } finally {
    t.c.dispose()
  }
})

it('separates a spoken panel conjunction from a location only with two complete opposite edges',async()=>{
  const shell={left:true,right:false}
  const change=vi.fn(async (target:any)=>{shell[target.panel as 'left'|'right']=target.open})
  const ui=new ClientInterface(async()=>({token:'t',surface:'work',shell:{...shell},fields:{},
    facts:{left:shell.left?'左侧展开':'左侧收起',right:shell.right?'右侧展开':'右侧收起'}}),change,()=>true)
  const run=(text:string,local=text)=>ui.run({text,local},new AbortController().signal,()=>{})
  const words='把右侧边栏显示在帮我把左侧栏收起'
  for(const other of ['把右侧边栏显示在右侧栏','把右侧边栏显示在左侧栏里',
    '把右侧边栏显示在帮我把左侧栏','把右侧边栏显示在帮我把左侧栏先别动',
    words+'吗？',words+'再打开网页','他说'+words,'别'+words,words+'，不过算了']){
    await run(other).catch(()=>{})
    expect(change,other).not.toHaveBeenCalled()
  }
  for (const wrong of [words.replace('收起','展开'),words.replace('左','右'),words+'，等一下',words.slice(0,-2)]){
    await run(words,wrong).catch(()=>{})
    expect(change,wrong).not.toHaveBeenCalled()
  }
  await run('把右侧边栏显示在，帮我把左侧栏收起。',words)
  expect(shell).toEqual({left:false,right:true})
  await run('把左边栏展开一下，再替我将右边栏折叠','把左边栏展开一下在替我将右边栏折叠')
  expect(shell).toEqual({left:true,right:false})
  expect(change).toHaveBeenCalledTimes(4)
})

it('reads a shared predicate and rechecks the actual result of the last cross-panel transition without re-executing it', async () => {
  const shell: NonNullable<InterfaceSnapshot['shell']> = {
    left: true,
    right: true,
    bottom: false,
    tab: 'work',
    recent: true,
  }
  const snapshot = async (): Promise<InterfaceSnapshot> => ({
    surface: 'work',
    token: 'stage',
    fields: {},
    shell: { ...shell },
    facts: {
      left: shell.left ? '左侧展开' : '左侧收起',
      right: '右侧展开',
      bottom: shell.bottom ? '底部展开' : '底部收起',
      tab: shell.tab === 'files' ? '文件' : '工作',
      order: '工作区分组',
    },
  })
  const navigate = vi.fn(async (target: any) => {
    if (target.kind === 'panel') shell[target.panel as 'left' | 'right' | 'bottom'] = target.open
    if (target.kind === 'tab') shell.tab = target.tab
    if (target.kind === 'order') shell.recent = target.recent
  })
  const ui = new ClientInterface(snapshot, navigate, () => true)
  const run = (text: string, local = text) => ui.run({ text, local }, new AbortController().signal, vi.fn())
  expect(await run('确认下左侧和右侧是不是都展开，底部面板是开还是关啊？')).toMatch(/左侧展开.*右侧展开.*底部收起/u)
  expect(navigate).not.toHaveBeenCalled()
  const review = '看看刚才改的有没有生效，核对下左侧和右侧选的页签对不对'
  await expect(run(review)).rejects.toThrow(/没有可核对/)
  await run('把右侧屏切换到文件，同时把左侧栏收起来')
  expect(await run(review)).toMatch(/符合.*文件.*左侧收起/)
  shell.tab = 'work'
  expect(await run(review)).toMatch(/不一致.*工作.*左侧收起/)
  expect(navigate).toHaveBeenCalledTimes(2)
  ui.clearChoice()
  await expect(run(review)).rejects.toThrow()
  await run('把左侧栏恢复回来，还有底部面板也展开')
  expect(shell).toMatchObject({ left: true, bottom: true })
  await run('左边会话换成按工作区分组，其他都别动', '左边绘画换成按工作区分组其他都别动')
  expect(shell).toEqual({ left: true, right: true, bottom: true, tab: 'work', recent: false })
  const calls = navigate.mock.calls.length
  for (const t of [
    '左边会话改成按时间排列，先别动',
    '左边会话改成按时间排列，其他都别动，别改了',
    '左边会话先别动',
    '看看刚才改的有没有生效，然后把右边关了，别改',
  ])
    await expect(run(t)).rejects.toThrow()
  expect(navigate).toHaveBeenCalledTimes(calls)
})

it.each([false, true])('waits for the new tab handles and never repeats navigation (target changed: %s)', async moved => {
  const live = new ClientLive()
  live.setActive(true)
  let surface = 'home', loaded = false, selected = 'plugins'
  const changes: string[] = []
  const navigate = vi.fn(async () => { surface = 'integrations' })
  const client = new ClientInterface(async request => {
    if (request.change) {
      expect(request.token).toBe('ready')
      selected = request.change.value
      changes.push(selected)
    }
    return { surface, busy: surface !== 'home' && !loaded, token: loaded ? 'ready' : 'old',
      fields: loaded ? {category:['plugins','skills']} : {}, selected: {category:selected},
      facts: { page: surface, ...(loaded ? {count:'3',filters:selected} : {}) } }
  }, navigate, () => true, undefined, undefined, live)
  const text = '打开插件中心后，再点击技能选项卡'
  const result = client.run({text, local: text}, new AbortController().signal, vi.fn())
  await vi.waitFor(() => expect(navigate).toHaveBeenCalledTimes(1))
  expect(changes).toEqual([])
  loaded = true
  if (moved) surface = 'scheduled'
  live.receive({serial:1,changed:['controls']})
  if (moved) await expect(result).rejects.toThrow()
  else await expect(result).resolves.toContain('skills')
  expect(changes).toEqual(moved ? [] : ['skills'])
  expect(navigate).toHaveBeenCalledTimes(1)
})

it('preserves an agreed page and its choice through speech admission, then checks the new view', async () => {
  let surface = 'home', selected = 'all'
  const visits: string[] = []
  const client = new ClientInterface(async request => {
    if (request.change) {
      expect(surface).toBe('scheduled')
      expect(request.token).toBe('scheduled-token')
      expect(request.change.field).toBe('status')
      selected = request.change.value
    }
    return { surface, token: surface + '-token', fields: surface === 'scheduled' ? {status:['all','paused','completed']} : {},
      selected: {status:selected}, facts: { page: surface, filters: selected } }
  }, async destination => {
    if (typeof destination !== 'string') throw Error('unexpected control')
    surface = destination
    visits.push(destination)
  }, () => true)
  const t = control(client)
  try {
    t.speak('请打开定时任务再点已完成按钮', async () => '打开计划任务，然后点击已完成的标签。')
    await vi.waitFor(() => expect(selected).toBe('completed'))
    expect(visits).toEqual(['scheduled'])
    expect(t.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})

it.each([
  ['切到知识库进入经验记忆那页','切到知识库，进入经验记忆那页。',undefined],
  ['请去插件中心再转到技能这一页','请去插件中心，再转到技能这一页。',undefined],
  ['打开知识库点击经验记忆选项卡。','打开知识库，点击经验记忆选项卡', undefined],
  ['进入知识库在点击文件资料标签。','进入知识库，再点击文件资料标签','进入知识库，再点击文件资料标签'],
  ['进入计划任务在点全部任务按钮。','进入计划任务再点全部任务按钮','进入计划任务再点全部任务按钮'],
  ['打开定时任务 ，然后点击以暂停按钮。','打开定时任务，然后点击已暂停按钮','打开定时任务，然后点击已暂停按钮'],
  ['点击文件资料按钮','点击文件资聊按钮','点击文件资料按钮'],
  ['点击经燕记忆标签','点击经验记忆标签','点击经验记忆标签'],
  ['顺手帮我选中文件资料标签页','顺手帮我选中文键，资料标签页。','顺手帮我选中文件资料标签页'],
  ['请切换到经燕记忆选项卡','请切换到经验记忆选项卡','请切换到经验记忆选项卡'],
  ['能不能替我选择应用这一类','能不能替我选择应用这一类？',undefined],
  ['先切回全部','先切回全部。',undefined],
] as const)('keeps %s and %s on the same verified UI path with a literal witness', async (local, cloud, checked) => {
  const ui = { anticipate: vi.fn(), run: vi.fn(async (_arg: unknown) => '已核实') }
  const t = control(ui)
  try {
    t.speak(local, async () => cloud)
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    const req = ui.run.mock.calls[0]![0]
    expect(req).toMatchObject({ text: checked ?? cloud, local: checked ?? local, readOnly:false })
    expect(t.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})

it.each([
  ['帮我点一下已完成这个标签', '点击已完成标签'],
  ['那就点一下刚才你标出的那个', '点你刚才圈出来的那个'],
  ['点一下我鼠标指着的这个按钮', '点击鼠标指着的这个'],
])('routes the full two-reader control request “%s” to the focused client with its timestamp', async (local, cloud) => {
  const ui = { anticipate: vi.fn(), run: vi.fn(async (_arg: unknown) => '已核实') }
  const t = control(ui)
  try {
    const first = Date.now()
    t.emit({ type: 'partial', text: local })
    const end = Date.now()
    t.speak(local, async () => cloud)
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    const req = ui.run.mock.calls[0]![0] as { heardAt: number }
    expect(req).toMatchObject({ text: cloud, local, readOnly: false })
    expect(req.heardAt).toBeGreaterThanOrEqual(first)
    expect(req.heardAt).toBeLessThanOrEqual(end)
    expect(t.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})

it.each(['wrong status', 'takeover', 'reset after search', 'missing control', 'disputed receipt'])(
  'stops at the first unverified step of a click, search and read request (%s)', async fault => {
    const abort = new AbortController()
    let status = 'all', term = ''
    const changes: string[] = []
    const client = new ClientInterface(async req => {
      if (req.change) {
        changes.push(req.change.field)
        if (req.change.field === 'status') {
          if (fault !== 'wrong status') status = req.change.value
          if (fault === 'takeover') abort.abort()
        }
        if (req.change.field === 'search') {
          term = req.change.value
          if (fault === 'reset after search') status = 'all'
        }
      }
      return {surface:'scheduled', token:'T', selected:{status}, fields:{status:['all','paused'],
        ...(fault==='missing control'?{}:{search:[]})}, searchMatches:fault!=='disputed receipt' && term===req.matchSearch,
        facts:{filters:status,count:'1',names:'东区晨报',search:term?'已输入搜索词':'搜索框为空'}}
    }, async () => {throw Error('unexpected navigation')}, () => true)
    const text = '点击已暂停再搜索晨报然后告诉我名称'
    await expect(client.run({text,local:text},abort.signal,vi.fn())).rejects.toThrow()
    expect(changes).toEqual(fault==='missing control'?[]:fault==='wrong status'||fault==='takeover'?['status']:['status','search'])
  },
)

it('never consumes an incomplete second final as permission for the shorter local click', async()=>{
  const ui = { run: vi.fn(async () => '不应触发') }
  const t = control(ui)
  try {
    t.speak('点击已完成标签',async()=> '点击已完成标签，然后。')
    await vi.waitFor(()=>expect(t.state()?.speechHint).toContain('没听完整'))
    expect(ui.run).not.toHaveBeenCalled()
    expect(t.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})

it('requires the requested list option itself in the current panel before a short switch can race',()=>{
  const live=new ClientLive()
  live.setActive(true)
  const binding={mode:'scheduled',ownerAccountId:'a',sessionId:'s',generation:'1'}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,{current:()=>binding,acquire:vi.fn()},live)
  let serial=0
  for(const [mode,name,text] of [
    ['scheduled','status.paused','然后筛选已暂停的任务'],['scheduled','status.enabled','帮我只看已开启的任务'],
    ['integrations','category.skills','现在切到技能标签'],['knowledge','library.files','现在切到文件资料'],
    ['knowledge','library.memory','再切到经验记忆'],
    ['knowledge','library.memory','然后切一下经验记忆那个标签'],
    ['knowledge','library.files','切换一下文件资料这个页签'],
    ['integrations','category.apps','接着切一下应用选项卡'],
    ['scheduled','status.completed','请切一下已完成标签']
  ] as const){
    const item={area:'center',name} as const
    binding.mode=mode
    live.receive({serial:++serial,changed:['controls'],targets:[item]})
    expect(client.visibleChoice(text),text).toBe(live.sequence)
    for(const bad of ['先别'+text,text+'吗',text+'，算了',text+'然后搜索书籍',text+'并清空搜索框','我只是念'+text])
      expect(client.visibleChoice(bad),bad).toBeUndefined()
    binding.mode=mode==='scheduled'?'knowledge':'scheduled'
    expect(client.visibleChoice(text),text).toBeUndefined()
    binding.mode=mode
    for(const targets of [[item,item],[{...item,area:'right' as const}],[{area:'center',name:'status.all'} as const],[]]){
      live.receive({serial:++serial,changed:['controls'],targets})
      expect(client.visibleChoice(text),text).toBeUndefined()
    }
  }
})

it('binds a literal search reset only to one visible list search box, with no other changes', () => {
  const live = new ClientLive()
  live.setActive(true)
  const binding = {mode:'scheduled', ownerAccountId:'a', sessionId:'s', generation:'1'}
  const port = {current:()=>binding, acquire:vi.fn(), run:vi.fn()}
  const client = new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,port,live)
  const slot = {name:'query',area:'center'} as const
  live.receive({serial:1,changed:['controls'],targets:[slot,{name:'search',area:'rail'}]})
  for (const surface of ['scheduled','integrations'] as const) {
    binding.mode = surface
    const snapshot = {surface,token:'a',facts:{},fields:{search:[]}}
    const owner = surface === 'scheduled' ? '定时任务' : '插件中心'
    const other = surface === 'scheduled' ? '插件中心' : '任务列表'
    for (const text of ['麻烦你清空搜索框里的字','请把搜索框清空','把搜索框里的字清了呗',
      owner+'搜索框里刚刚填的字都给我清干净。','把搜索框中之前输入的内容清掉吧',
      '请清除当前搜索词','现在把搜索关键字清掉','麻烦把搜索栏清空','请把当前的搜索关键词清掉吧',
      '劳驾清掉当前的关键词','请把当前列表的检索词清空','把当前关键字清掉',
      '清除搜索框里的关键词','帮我清掉当前的搜索框内容','清空搜索框']) {
      expect(client.visibleChoice(text),text).toBe(live.sequence)
      expect(interfacePlan(text,snapshot).steps,text).toEqual([{field:'search',value:''}])
    }
    for (const text of ['清空搜索','清空搜索框再点已开启','帮我清空搜索框吗','搜索框是不是空的',
      '清空搜索框和筛选','把标题改成清空搜索框','先别清空搜索框','清空搜索框，算了','删除搜索框',
      other+'搜索框里刚刚填的字都给我清干净','把搜索框里填的字和记录清掉','把搜索框里的字清干净了吗',
      '清空搜索记录','清空搜索词订单','清除搜索词和状态','把关键词清掉','搜索栏清空没','清空列表',
      '清空搜索框里的明细','不要改动清空搜索框这几个字','清空搜索框，搜索周报','清空搜索框里输入的验证码'])
      expect(client.visibleChoice(text),text).toBeUndefined()
  }
  binding.mode = 'note'
  expect(client.visibleChoice('清空搜索框')).toBeUndefined()
  binding.mode = 'scheduled'
  for (const [serial,targets] of [[2,[slot,slot]], [3,[{...slot,area:'right'}]], [4,[]]] as const) {
    live.receive({serial,changed:['controls'],targets:[...targets]})
    expect(client.visibleChoice('清空搜索框')).toBeUndefined()
  }
})

it('binds a full category assignment only to the single matching visible category',()=>{
  const live=new ClientLive()
  live.setActive(true)
  const binding={mode:'integrations',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const port={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,port,live)
  const slot={name:'category.skills',area:'center'} as const
  live.receive({serial:1,changed:['controls'],targets:[slot]})
  for(const phrase of ['帮我把分类改成技能吧，现在就做。','快点把类别调到技能','请将分类设置为技能']){
    expect(client.visibleChoice(phrase),phrase).toBe(live.sequence)
  }
  for(const phrase of ['别把分类换成技能','嘿把类别换成应用','把分类换成技能再搜合同','分类改成技能好吗',
    '把类别设为全局任务','把任务类型换成技能','把分类改成技能然后打开开关','把类别的名字改成技能']){
    expect(client.visibleChoice(phrase),phrase).toBeUndefined()
  }
  live.receive({serial:2,changed:['controls'],targets:[slot,slot]})
  expect(client.visibleChoice('把分类调到技能')).toBeUndefined()
  live.receive({serial:3,changed:['controls'],targets:[slot]})
  binding.mode='scheduled'
  expect(client.visibleChoice('把分类调到技能')).toBeUndefined()
})

it('grounds only a single predeclared rail destination in the current visible scene',()=>{
  const live=new ClientLive()
  live.setActive(true)
  let focused=true
  const binding={mode:'notes',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const port={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>focused,undefined,port,live)
  const slot={name:'note',area:'rail'} as const
  const text='帮我先打开左边的笔记'
  live.receive({serial:1,changed:['controls'],targets:[slot,{...slot,area:'home'}]})
  expect(client.visibleChoice(text)).toBe(live.sequence)
  for(const request of ['打开笔记',text+'然后分享',text+'吗','不要'+text,'打开左侧的新建空白文档',
    '点击左边的最近项目','打开右侧的笔记','打开左侧的插件中心','打开左侧的笔记一号'])
    expect(client.visibleChoice(request),request).toBeUndefined()
  focused=false
  expect(client.visibleChoice(text)).toBeUndefined()
  focused=true
  live.receive({serial:2,changed:['controls'],targets:[slot,slot]})
  expect(client.visibleChoice(text)).toBeUndefined()
  const pair = '劳驾进入知识库接着点一下经验记忆这个页签'
  const owner = { name:'knowledge', area:'rail' } as const
  expect(client.visibleChoice(pair)).toBeUndefined()
  live.receive({serial:3,changed:['controls'],targets:[slot,owner]})
  expect(client.visibleChoice(pair)).toBe(live.sequence)
  expect(client.visibleChoice(pair.replace('经验记忆','技能'))).toBeUndefined()
  expect(client.visibleChoice(pair+'再打开第二项')).toBeUndefined()
  live.receive({serial:4,changed:['controls'],targets:[owner,owner]})
  expect(client.visibleChoice(pair)).toBeUndefined()
})

it('binds a second destination to a named subpage before routing, excluding unqualified launches from local confirmation',()=>{
  for (const [first,second,go,field,value] of [
    ['去知识库','进入文件资料这一页','knowledge','library','files'],
    ['把知识库打开','然后进到经验记忆那页','knowledge','library','memory'],
    ['麻烦打开插件中心','再转到应用那个标签页','plugin','category','apps'],
    ['切到定时任务','回到已开启那一页','scheduled','status','enabled'],
    ['切到插件中心','选分类应用','plugin','category','apps'],
    ['请去插件中心','选分类里的应用','plugin','category','apps'],
    ['去知识库','选标签里那个经验记忆','knowledge','library','memory'],
    ['打开定时任务','选择状态里面的已完成','scheduled','status','completed'],
    ['打开定时任务','选择任务状态已完成','scheduled','status','completed'],
    ['去知识库','点一下标签文件资料','knowledge','library','files'],
    ['先把知识库打开','接着选页签经验记忆','knowledge','library','memory'],
  ] as const) {
    const whole = first+'，'+second
    expect(publicTabPair(whole),whole).toEqual({go,change:{field,value}})
    expect(choiceSequence(whole,first+second)).toEqual({go,change:{field,value}})
    for (const peer of [first,first+'，别'+second,'他说'+whole,whole+'吗？',whole+'然后点击第一项',whole+'算了'])
      expect(()=>choiceSequence(whole,peer),peer).toThrow()
  }
  for (const s of ['去插件中心进入应用','打开知识库进入技能那页','打开知识库进入经验记忆的第二页',
    '去知识库选分类文件资料','去插件中心点状态技能','打开定时任务然后选择分类已开启','去插件中心选分类应用吗',
    '去知识库选标签应用','去插件中心选择任务状态已完成','选分类插件','去插件中心选分类应用再选分类技能',
    '切到知识库再进入已开启那页','打开插件中心进入应用后清空','到定时任务再进入右侧的资料页'])
    expect(publicTabPair(s),s).toBeFalsy()
})

it('streams an unambiguous, visible option prefix early but never promotes it to a click',async()=>{
  const live = new ClientLive()
  live.setActive(true)
  const binding={mode:'scheduled',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const port={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const probe=vi.fn(), navigate=vi.fn()
  let focused=true
  const client=new ClientInterface(probe,navigate,()=>focused,undefined,port,live)
  const desk=vi.fn()
  let emit!:(e:object,tx?:CommandTranscriber)=>void
  let canStream!:(text:string)=>boolean
  let state:CommandView|undefined
  const c=new CommandController({
    startCommand(request,send,gate){
      canStream=gate!
      emit=(e,tx)=>send({...request,...e} as Parameters<typeof send>[0],tx)
      return {ok:true,source:'cloud'}
    },cancel:vi.fn(),stop:vi.fn(),
  },{run:desk,clientFocused:()=>focused,dispose:vi.fn()},next=>{state=next},undefined,undefined,undefined,port,client)
  const prefix='点击已暂'
  try{
    c.microphone()
    live.receive({serial:1,changed:['controls'],targets:[{area:'center',name:'status.paused'}]})
    expect(client.visibleChoice('下一项')).toBeUndefined()
    expect(client.visibleChoice('请选一下已完成标签')).toBeUndefined()
    expect(client.visibleChoice('请选一下已暂停这个标签')).toBe(live.sequence)
    expect(client.visibleChoice('先别选已暂停标签')).toBeUndefined()
    expect(client.visibleChoice('请选一下已暂停标签再搜索项目')).toBeUndefined()
    expect(canStream(prefix)).toBe(false)
    for(let i=0;i<6;i++)emit({type:'level',level:.55})
    emit({type:'partial',text:prefix})
    expect(canStream(prefix)).toBe(true)
    expect(canStream('点击已完')).toBe(false)
    expect(canStream('点击已')).toBe(false)
    for(const phrase of ['小张，帮我点击已暂','他说点击已暂','如果点击已暂','先别点击已暂','点击已暂，算了','点击已暂密码'])
      expect(canStream(phrase),phrase).toBe(false)
    focused=false
    expect(canStream(prefix)).toBe(false)
    expect(client.visibleChoice('现在选已暂停标签')).toBeUndefined()
    focused=true
    live.receive({serial:2,changed:['controls'],targets:[]})
    expect(canStream(prefix)).toBe(false)
    live.receive({serial:3,changed:['controls'],targets:[{area:'center',name:'status.paused'},{area:'center',name:'status.paused'}]})
    expect(canStream(prefix)).toBe(false)
    expect(client.visibleChoice('现在选已暂停标签')).toBeUndefined()
    live.receive({serial:4,changed:['controls'],targets:[{area:'center',name:'status.paused'}]})
    expect(client.visibleChoice('把状态切成已暂停')).toBeUndefined()
    expect(canStream('接下来把状态切成已')).toBe(false)
    expect(canStream('能不能帮我选中已暂')).toBe(true)
    expect(canStream('能不能帮我选中已暂停')).toBe(true)
    expect(canStream('可不可以替我点一下已暂停标')).toBe(true)
    expect(canStream('您能否帮我选择已暂')).toBe(true)
    for (const p of ['能不能帮我选中已完','能不能帮我选中已','你觉得能不能帮我选中已暂',
      '能不能帮我选中已暂密码','能不能先别选中已暂','能不能帮我选中已暂，算了'])
      expect(canStream(p),p).toBe(false)
    expect(canStream('点一下已暂')).toBe(true)
    expect(canStream('替我选一下已暂')).toBe(true)
    expect(canStream('接下来选择已暂')).toBe(true)
    expect(canStream('现在选一下已完')).toBe(false)
    expect(canStream('先别选择已暂')).toBe(false)
    live.receive({serial:5,changed:['controls'],targets:[{area:'center',name:'status.all'}]})
    expect(canStream('能不能帮我选中已暂')).toBe(false)
    expect(canStream('接下来把状态切成已')).toBe(true)
    expect(canStream('接下来把状态切成')).toBe(true)
    for(const phrase of ['帮我把类型先调整到','再把类型先调整到组','把任务类型设置为全局',
      '把任务状态直接切换成已','把状态筛选为已开','请将任务状态先换成已完']){
      expect(client.canStreamChoice(phrase),phrase).toBe(true)
      expect(canStream(phrase),phrase).toBe(true)
      expect(client.visibleChoice(phrase),phrase).toBeUndefined()
    }
    for(const phrase of ['帮我调整到','将任务状态先调整到组','把任务类型设置为已完','把状态选',
      '别把类型先调整到','她说把类型设置为全局','把状态改成已开密码','把任务类型设置为全局，然后'])
      expect(client.canStreamChoice(phrase),phrase).toBe(false)
    expect(canStream('接下来把状态')).toBe(false)
    expect(canStream('接下来把状态切成已，等一下')).toBe(false)
    expect(canStream('接下来把状态切成我')).toBe(false)
    expect(canStream('接下来把状态切成已，密码')).toBe(false)
    expect(canStream('别把状态切成已')).toBe(false)
    expect(client.visibleChoice('接下来把状态切成已')).toBeUndefined()
    expect(client.visibleChoice('把任务类型改成组件任务')).toBe(live.sequence)
    expect(client.visibleChoice('把任务类型改成组件任务然后删除')).toBeUndefined()
    live.receive({serial:6,changed:['controls'],targets:[{area:'center',name:'status.paused'}]})
    expect(canStream('点击已暂停按')).toBe(true)
    const rail={name:'scheduled',area:'rail'} as const
    const edge={name:'right',area:'right'} as const
    const jump='先切去定'
    const show='显示一下右'
    const leads = ['直接跳到定时','马上去定时','赶紧点开定','马上显示一下右侧']
    for(const phrase of [jump,show,...leads])expect(canStream(phrase),phrase).toBe(false)
    live.receive({serial:7,changed:['controls'],targets:[rail,edge]})
    for(const phrase of [jump,'转去计划','跳到定时任',show,'请帮我显示右侧','麻烦显示下右边',...leads]) {
      expect(client.canStreamChoice(phrase),phrase).toBe(true)
      expect(canStream(phrase),phrase).toBe(true)
      expect(client.visibleChoice(phrase),phrase).toBeUndefined()
    }
    for(const phrase of ['先切去','先切去知','先切去定期','显示一下','显示一下左','显示一下一楼',
      '别'+jump,'她说'+jump,show+'吗',show+'侧密码','如果'+show,'稍后再'+jump,'请说'+show,
      '试试看怎么'+jump,show+'，取消','跳到浏览器','转去图','显示右脚','先切去定时任务。然后删除'])
      expect(client.canStreamChoice(phrase),phrase).toBe(false)
    focused=false
    expect(canStream(jump)).toBe(false)
    expect(canStream(show)).toBe(false)
    focused=true
    live.receive({serial:8,changed:['controls'],targets:[rail,rail,edge,edge]})
    for(const phrase of [jump,show])expect(canStream(phrase),phrase).toBe(false)
    live.receive({serial:9,changed:['controls'],targets:[{...rail,area:'center'},{...edge,area:'rail'}]})
    for(const phrase of [jump,show])expect(canStream(phrase),phrase).toBe(false)
    for(const phrase of leads)expect(canStream(phrase),phrase).toBe(false)
    live.receive({serial:10,changed:['controls'],targets:[rail,edge]})
    expect(canStream(show)).toBe(true)
    live.receive({serial:11,changed:['controls'],interrupt:'obscured'})
    for(const phrase of [jump,show,...leads])expect(canStream(phrase),phrase).toBe(false)
    const memory={area:'center',name:'library.memory'} as const
    const starts=['嗯，选中经验','好选中经验','好的，选一下经验','好了选中经验']
    live.receive({serial:12,changed:['controls'],targets:[memory]})
    for(const phrase of starts)expect(canStream(phrase),phrase).toBe(false)
    binding.mode='knowledge'
    for(const phrase of starts){
      expect(canStream(phrase),phrase).toBe(true)
      expect(client.visibleChoice(phrase),phrase).toBeUndefined()
    }
    for(const phrase of ['好选中经','嗯选中文件','好像选中经验','他说好选中经验','好的先别选中经验',
      '嗯，选中经验吗','嗯选中经验，等下','好选中经验密码','嗯选中经验再付款'])
      expect(canStream(phrase),phrase).toBe(false)
    live.receive({serial:13,changed:['controls'],targets:[memory,memory]})
    for(const phrase of starts)expect(canStream(phrase),phrase).toBe(false)
    binding.mode='scheduled'
    const menu={area:'center',name:'type'} as const
    const all={area:'center',name:'status.all'} as const
    const menuPrefix='顺手帮我在那个下拉框里选中'
    const exactMenu='顺手帮我在类型那个下拉框里选中组件任务'
    live.receive({serial:14,changed:['controls'],targets:[all]})
    expect(client.canStreamChoice(menuPrefix)).toBe(false)
    expect(client.visibleChoice(exactMenu)).toBeUndefined()
    live.receive({serial:15,changed:['controls'],targets:[menu,all]})
    for(const phrase of [menuPrefix,menuPrefix+'组件','在任务类型下拉框中选择全局',
      '请将类型下拉菜单调整到组','把那个下拉框切换到全部','类型那个下拉框换成全局','任务类型这个下拉菜单改成组']){
      expect(client.canStreamChoice(phrase),phrase).toBe(true)
      expect(canStream(phrase),phrase).toBe(true)
      expect(client.visibleChoice(phrase),phrase).toBeUndefined()
    }
    expect(client.visibleChoice(exactMenu)).toBe(live.sequence)
    expect(client.visibleChoice('类型那个下拉框换成全局任务')).toBe(live.sequence)
    for(const phrase of ['在那个下拉框里','那个下拉框','在状态下拉框中选全部',menuPrefix+'已完成',
      '那个下拉框切换到全部','类型下拉菜单改成已完成','类型下拉框换成全局任务再停用','他说类型那个下拉框改成组',
      '刚才说'+menuPrefix,menuPrefix+'组件后取消',menuPrefix+'密码','请把类型下拉框清空',
      '别'+menuPrefix,menuPrefix+'什么',menuPrefix+'全局任务吗'])
      expect(client.canStreamChoice(phrase),phrase).toBe(false)
    live.receive({serial:16,changed:['controls'],targets:[menu,menu,all]})
    expect(client.canStreamChoice(menuPrefix)).toBe(false)
    expect(client.visibleChoice(exactMenu)).toBeUndefined()
    live.receive({serial:17,changed:['controls'],targets:[]})
    expect(canStream('点击已暂')).toBe(false)
    expect(canStream('能不能帮我选中已暂')).toBe(false)
    expect(canStream('接下来把状态切成已')).toBe(false)
    emit({type:'utterance',text:prefix},async()=> '点击已暂停按钮')
    await vi.waitFor(()=>expect(state?.turn).toBe(1))
    await new Promise(r=>setImmediate(r))
    expect(probe).not.toHaveBeenCalled()
    expect(navigate).not.toHaveBeenCalled()
    expect(desk).not.toHaveBeenCalled()
    expect(port.run).not.toHaveBeenCalled()
  }finally{c.dispose()}
})

it('warms the next tab only after a recent successful spoken turn in the same visible list',async()=>{
  const live=new ClientLive()
  live.setActive(true)
  const tab={area:'center',name:'library.memory'} as const
  const files={area:'center',name:'library.files'} as const
  const binding={mode:'knowledge',sessionId:'q',generation:'g',ownerAccountId:'o'}
  const host={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,host,live)
  const action=vi.spyOn(client,'run').mockResolvedValue('已核实')
  let emit!:(e:object,tx?:CommandTranscriber)=>void, gate!:(text:string)=>boolean
  const desktop=vi.fn()
  const c=new CommandController({
    startCommand(request,send,canStream){
      emit=(e,tx)=>send({...request,...e} as Parameters<typeof send>[0],tx)
      gate=canStream!
      return {ok:true,source:'cloud'}
    },stop:vi.fn(),cancel:vi.fn()
  },{run:desktop,clientFocused:()=>true,dispose:vi.fn()},()=>{},undefined,undefined,undefined,host,client)
  const levels=()=>{for(let i=0;i<7;i++)emit({type:'level',level:.55})}
  const prefixes=['在点击经验','在点击经验记忆按','在选择经验记忆','现在点击经','再选中文']
  try {
    c.microphone()
    live.receive({serial:1,changed:['controls'],targets:[tab,files]})
    levels()
    for (const p of prefixes) expect(gate(p),p).toBe(false)
    const text='点击文件资料标签'
    emit({type:'partial',text})
    emit({type:'utterance',text},async()=>text)
    await vi.waitFor(()=>expect(action).toHaveBeenCalledOnce())
    levels()
    for (const p of prefixes) {
      expect(gate(p),p).toBe(true)
      expect(client.visibleChoice(p),p).toBeUndefined()
    }
    for(const p of ['在点击经','在点击任务','在点击经验记忆之前','在点击经验吗','我在点击经验',
        '你先别在点击经验','如果在点击经验','他说在点击经验','在点击经验记忆再删除','在点击已暂',
        '好选中经','在点击经验记忆密码']) expect(client.canStreamChoice(p,true),p).toBe(false)
    binding.generation='other'
    expect(gate(prefixes[0]!)).toBe(false)
    binding.generation='g'
    expect(gate(prefixes[0]!)).toBe(true)
    live.receive({serial:2,changed:['controls'],targets:[tab,tab]})
    expect(gate(prefixes[0]!)).toBe(false)
    live.receive({serial:3,changed:['controls'],targets:[tab,files]})
    const time=Date.now()
    const now=vi.spyOn(Date,'now').mockReturnValue(time+13000)
    try {levels();expect(gate(prefixes[0]!)).toBe(false)} finally {now.mockRestore()}
    levels()
    expect(gate(prefixes[0]!)).toBe(true)
    const narration='在点击经验记忆按钮'
    emit({type:'partial',text:narration})
    const transcribe=vi.fn(async()=>narration)
    emit({type:'utterance',text:narration},transcribe)
    await new Promise(r=>setImmediate(r))
    levels()
    expect(gate(prefixes[0]!)).toBe(false)
    expect(transcribe).not.toHaveBeenCalled()
    expect(action).toHaveBeenCalledOnce()
    expect(desktop).not.toHaveBeenCalled()
    expect(host.run).not.toHaveBeenCalled()
  } finally {c.dispose()}
})

function replacementSession(mode:string){
  const live = new ClientLive()
  live.setActive(true)
  const binding={mode,ownerAccountId:'a',sessionId:'s',generation:'g'}
  const port={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,port,live)
  const action=vi.spyOn(client,'run').mockResolvedValue('已切换')
  let emit!:(e:object,tx?:CommandTranscriber)=>void
  const desk=vi.fn()
  const controller=new CommandController({
    startCommand(req,send){
      emit=(e,tx)=>send({...req,...e} as Parameters<typeof send>[0],tx)
      return {ok:true,source:'cloud'}
    },stop:vi.fn(),cancel:vi.fn(),
  },{run:desk,clientFocused:()=>true,dispose:vi.fn()},vi.fn(),undefined,undefined,undefined,port,client)
  let serial=0
  const show=(slots:ClientLive['targets'])=>live.receive({serial:++serial,changed:['controls'],targets:[...slots]})
  const speak=async(local:string,remote:string,change?:()=>void)=>{
    for(let i=0;i<6;i++)emit({type:'level',level:.6})
    emit({type:'partial',text:local})
    emit({type:'utterance',text:local},async()=>{change?.();return remote})
    await (controller as any).recognition?.tail
    await new Promise(resolve=>setTimeout(resolve,5))
  }
  controller.microphone()
  return {controller,port,binding,action,show,speak,desk}
}

it.each([
  ['scheduled','status.paused','status.completed','状态不选已暂停现在改选已完成','状态不选已暂停，现在改选已完成。','已完成'],
  ['integrations','category.plugins','category.skills','分类上我不想选插件了现在给我切回技能','分类上我不想选插件了，现在给我切回技能。','技能'],
  ['knowledge','library.files','library.memory','不选文件资料现在给我点一下经验记忆那个标签','不选文件资料，现在给我点一下经验记忆那个标签。','经验记忆'],
  ['scheduled','status.paused','status.completed','取消已暂停直接选已完成','取消，已暂停，直接选已完成。','已完成'],
  ['integrations','category.plugins','category.skills','取消选中插件改选技能','取消选中插件，改选技能。','技能'],
  ['knowledge','library.files','library.memory','先取消文件资料这一栏还是选择经验记忆','先取消文件资料这一栏，还是选择经验记忆！','经验记忆'],
] as const)('confirms both visible choices on %s before replacing a cancelled selection',async(mode,from,to,words,heard,label)=>{
  const {controller,port,binding,action,show,speak,desk}=replacementSession(mode)
  const targets=[{name:from,area:'center'},{name:to,area:'center'}] as const
  try{
    show(targets)
    await speak(words,heard)
    const text='点击'+label+'标签'
    expect(action).toHaveBeenCalledTimes(1)
    expect(action.mock.calls[0]![0]).toMatchObject({text,local:text,binding})
    action.mockClear()
    for(const other of ['',words.slice(0,-label.length),words.replace(label,'应用'),words+'吗',words+'取消',
      words+'再点插件',words.startsWith('取消')?words.replace('取消','取消选择'):'刚才'+words,words+'别改了']){
      await speak(words,other)
      if(other)await speak(other,words)
    }
    await speak(words,heard,()=>show(targets))
    show([targets[1]])
    await speak(words,heard)
    show([targets[0]])
    await speak(words,heard)
    expect(action).not.toHaveBeenCalled()
    expect(port.run).not.toHaveBeenCalled()
    expect(desk).not.toHaveBeenCalled()
  }finally{controller.dispose()}
})

it.each([
  ['scheduled','status.paused','status.completed','状态先别选已暂停了现在改选已完成'],
  ['integrations','category.plugins','category.skills','分类先点插件呃我说错了换成技能就好']
] as const)('does not stream an explicit withdrawal on %s as a fallback when local review is unavailable',async(mode,from,to,words)=>{
  const {controller,port,action,show,speak,desk}=replacementSession(mode)
  try{
    show([{name:from,area:'center'},{name:to,area:'center'}])
    const send=vi.fn()
    await speak(words,words,send)
    expect(send).not.toHaveBeenCalled()
    for(const run of [action,port.run,desk])expect(run).not.toHaveBeenCalled()
  }finally{controller.dispose()}
})

it('keeps an abandoned label out of single-target matching when no new choice is confirmed',async()=>{
  for(const reset of ['取消已开启的筛选','取消全部筛选条件','取消筛选','在搜索框里输入取消插件'])
    expect(rejectedSelection(reset)).toBe(false)
  const {controller,port,action,show,speak,desk}=replacementSession('scheduled')
  try{
    show([{name:'status.paused',area:'center'},{name:'status.completed',area:'center'},{name:'status.all',area:'center'}])
    for(const words of ['取消已暂停','取消已暂停已完成','取消已暂停直接选已暂停','取消已暂停换到技能',
      '取消已暂停直接选全部','取消已暂停直接选已完成分类','取消已暂停直接选已完成吗','取消已暂停直接选已完成再选全部',
      '取消已暂停这项任务直接选已完成','取消已暂停直接选已完成取消']){
      await speak(words,words)
      expect(action,words).not.toHaveBeenCalled()
    }
    expect(port.run).not.toHaveBeenCalled()
    expect(desk).not.toHaveBeenCalled()
  }finally{controller.dispose()}
})

it('never applies a rejected selection and requires the whole replacement on the same two visible tabs',async()=>{
  const {controller,port,binding,action,show,speak,desk}=replacementSession('integrations')
  const targets=[{name:'category.skills',area:'center'},{name:'category.plugins',area:'center'}] as const
  const words='我不选技能我要你立刻换到插件这一类'
  const heard='我不选技能，我要你立刻换到插件这一类。'
  try{
    show(targets)
    await speak(words,heard)
    expect(action).toHaveBeenCalledTimes(1)
    expect(action.mock.calls[0]![0]).toMatchObject({text:'点击插件标签',local:'点击插件标签',binding})
    action.mockClear()
    const retract='技能哎说岔了我是想让你选择插件'
    const corrected='技能，哎说岔了，我是想让你选择插件。'
    await speak(retract,corrected)
    expect(action).toHaveBeenCalledTimes(1)
    expect(action.mock.calls[0]![0]).toMatchObject({text:'点击插件标签',local:'点击插件标签',binding})
    action.mockClear()
    await speak('插件爱说差了麻烦你换到技能','插件爱说。差了，麻烦你换到技能。')
    expect(action).toHaveBeenCalledTimes(1)
    expect(action.mock.calls[0]![0]).toMatchObject({text:'点击技能标签',local:'点击技能标签',binding})
    action.mockClear()
    for(const peer of ['技能，哎说岔了','技能，哎说岔了，插件','应用，哎说岔了，我是想让你选择插件',
      '技能，哎说岔了，我是想让你选择应用','同事提到'+corrected,corrected+'取消',corrected+'然后停用','']){
      await speak(retract,peer)
      if(peer)await speak(peer,retract)
      expect(action,peer).not.toHaveBeenCalled()
    }
    await speak(retract,corrected,()=>show(targets))
    expect(action).not.toHaveBeenCalled()
    for(const peer of [heard.replace('技能','应用'),heard.replace('插件','应用'),heard.replace('插件','技能'),
      heard.replace('立刻',''),heard.replace('我不','我'),heard+'算了',heard+'请再点应用',
      heard+'可以吗','同事说'+heard,'我不选技能','我没有选技能','点击技能标签','']){
      await speak(words,peer)
      if(peer&&peer!=='点击技能标签')await speak(peer,words)
      expect(action,peer).not.toHaveBeenCalled()
    }
    await speak(words,heard,()=>show(targets))
    show([targets[0]])
    await speak(words,heard)
    show([targets[1]])
    await speak(words,heard)
    show([...targets,targets[1]])
    await speak(words,heard)
    expect(action).not.toHaveBeenCalled()
    expect(port.run).not.toHaveBeenCalled()
    expect(desk).not.toHaveBeenCalled()
  }finally{controller.dispose()}
})

it('requires the same unique library tab before and after evaluating the remote spelling',async()=>{
  const live = new ClientLive()
  live.setActive(true)
  const binding={mode:'knowledge',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const port={current:()=>binding,acquire:vi.fn(),run:vi.fn()}
  const client=new ClientInterface(vi.fn(),vi.fn(),()=>true,undefined,port,live)
  const action=vi.spyOn(client,'run').mockResolvedValue('已切换')
  const tab={name:'library.memory',area:'center'} as const
  const words='然后切到经验记忆按钮'
  const heard='然后切到惊艳记忆按钮'
  let state:CommandView|undefined
  let emit!:(e:object,tx?:CommandTranscriber)=>void
  const desk=vi.fn()
  const controller=new CommandController({
    startCommand(req,send){
      emit=(e,tx)=>send({...req,...e} as Parameters<typeof send>[0],tx)
      return {ok:true,source:'cloud'}
    }, stop:vi.fn(), cancel:vi.fn(),
  },{run:desk,clientFocused:()=>true,dispose:vi.fn()},next=>{state=next},undefined,undefined,undefined,port,client)
  try {
    controller.microphone()
    live.receive({serial:1,changed:['controls'],targets:[tab,tab]})
    expect(client.visibleChoice(words)).toBeUndefined()
    live.receive({serial:2,changed:['controls'],targets:[tab]})
    expect(client.visibleChoice(words)).toBe(live.sequence)
    const speak=(move:boolean)=>{
      const tx:CommandTranscriber=signal=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve(''),{once:true}))
      tx.confirmChoice=async (text,_,accept)=>{
        if (move) live.receive({serial:3,changed:['controls'],targets:[tab]})
        return text===words && !!accept?.(heard)
      }
      for(let i=0;i<6;i++)emit({type:'level',level:.6})
      emit({type:'partial',text:words})
      emit({type:'utterance',text:words},tx)
    }
    speak(true)
    await vi.waitFor(()=>expect(state?.speechHint).toMatch(/页面或任务已变化/))
    expect(action).not.toHaveBeenCalled()
    speak(false)
    await vi.waitFor(()=>expect(action).toHaveBeenCalledTimes(1))
    expect(action.mock.calls[0]![0]).toMatchObject({text:words,local:words,binding})
    expect(state?.recognition).toBe('paired')
    expect(desk).not.toHaveBeenCalled()
    expect(port.run).not.toHaveBeenCalled()
  } finally {controller.dispose()}
})

it('leaves the command queue free after a pause between a page goal and a panel request',async()=>{
  const shell={left:true,right:true}
  const snapshot=async()=>({token:'current',surface:'scheduled',shell:{...shell},fields:{},
    facts:{page:'定时任务',left:'左侧展开',right:shell.right?'右侧展开':'右侧收起'}})
  const change=vi.fn(async(target:any)=>{shell[target.panel as 'left'|'right']=target.open})
  const read=vi.fn(async()=> '[]')
  const ui=new ClientInterface(snapshot,change,()=>true,read)
  const entered=vi.spyOn(ui,'run')
  const t=control(ui)
  try{
    t.speak('要看到主界面',async()=>'要看到主界面。')
    await vi.waitFor(()=>expect(entered).toHaveBeenCalledTimes(1))
    t.speak('能把右手边那个侧栏收了不',async()=>'能把右手边那个侧栏收了不？')
    await vi.waitFor(()=>expect(change).toHaveBeenCalledTimes(1))
    expect(shell).toEqual({left:true,right:false})
    expect(read).not.toHaveBeenCalled()
    expect(t.run).not.toHaveBeenCalled()
  }finally{t.c.dispose()}
})

it('closes exactly the requested side after two complete colloquial readings',async()=>{
  const shell={left:true,right:true}
  const snapshot=async()=>({token:'current',surface:'scheduled',shell:{...shell},fields:{},
    facts:{left:shell.left?'左侧展开':'左侧收起',right:shell.right?'右侧展开':'右侧收起'}})
  const change=vi.fn(async(target:any)=>{shell[target.panel as 'left'|'right']=target.open})
  const ui=new ClientInterface(snapshot,change,()=>true)
  const t=control(ui)
  try{
    for(const [phrase,edge] of [
      ['能把左手边那个侧栏收了不？','left'],
      ['要看全主界面，右手边那条侧栏先缩起来吧。','right'],
      ['左边那一条侧栏给我折回去，现在就收。','left'],
      ['帮我把右侧的面板先合起来，马上就做','right'],
      ['帮忙把左侧边栏收起来呗？现在就做。','left'],
    ] as const){
      shell.left=shell.right=true
      change.mockClear()
      t.speak(phrase.replace(/[，。？]/gu,''),async()=>phrase)
      await vi.waitFor(()=>expect(shell[edge],phrase).toBe(false))
      expect(shell[edge==='left'?'right':'left']).toBe(true)
      expect(change).toHaveBeenCalledTimes(1)
    }
    expect(t.run).not.toHaveBeenCalled()
  }finally{t.c.dispose()}
})

it('requires both pane names and an immediate second imperative across hosted punctuation',async()=>{
  const shell={left:true,right:true}
  const snapshot=async()=>({token:'same',surface:'integrations',shell:{...shell},fields:{},
    facts:{left:shell.left?'左侧展开':'左侧收起',right:shell.right?'右侧展开':'右侧收起'}})
  const change=vi.fn(async(target:any)=>{shell[target.panel as 'left'|'right']=target.open})
  const t=control(new ClientInterface(snapshot,change,()=>true))
  try{
    const local='帮我把右边和左边的边栏都收一下吧'
    t.speak(local+'现在就做',async()=>local+'？现在就做。')
    await vi.waitFor(()=>expect(shell).toEqual({left:false,right:false}))
    expect(change).toHaveBeenCalledTimes(2)
    expect(t.run).not.toHaveBeenCalled()
  }finally{t.c.dispose()}
})

it('opens and closes separate sidebars once when both directions have complete witnesses',async()=>{
  for(const [heard,spoken] of [
    ['把边栏改成右边展开左边收起现在做','把边栏改成右边，展开，左边收起，现在做。'],
    ['把右边栏展开开一下左侧边栏收起来呗','把右边栏展开一下，左侧边栏收起来呗。'],
  ] as const){
    const shell={left:true,right:false}
    const snapshot=async()=>({token:'current',surface:'integrations',shell:{...shell},fields:{},
      facts:{left:shell.left?'左侧展开':'左侧收起',right:shell.right?'右侧展开':'右侧收起'}})
    const change=vi.fn(async(target:any)=>{shell[target.panel as 'left'|'right']=target.open})
    const t=control(new ClientInterface(snapshot,change,()=>true))
    try{
      t.speak(heard,async()=>spoken)
      await vi.waitFor(()=>expect(shell,heard).toEqual({left:false,right:true}))
      expect(change).toHaveBeenCalledTimes(2)
      expect(t.run).not.toHaveBeenCalled()
    }finally{t.c.dispose()}
  }
})

it('keeps a closing request for speed outside a collective sidebar command',async()=>{
  const binding={mode:'scheduled',ownerAccountId:'a',sessionId:'s',generation:'g'}
  const shell={left:true,right:true}
  const snapshot=async()=>({token:'current',surface:'scheduled',shell:{...shell},fields:{},
    facts:{left:shell.left?'左侧展开':'左侧收起',right:shell.right?'右侧展开':'右侧收起'}})
  const change=vi.fn(async(target:any)=>{shell[target.panel as 'left'|'right']=target.open})
  const client=new ClientInterface(snapshot,change,()=>true)
  for(const suffix of ['赶快','快点','快点儿']){
    const phrase='请帮我把左边和右边的边栏都收起来吧，'+suffix
    shell.left=shell.right=true
    const local=phrase.replace('，','')
    const run=(text:string,other=text)=>client.run({text,local:other,binding},new AbortController().signal,vi.fn())
    for(const extra of ['怎么操作','，别收左边了','取消','再打开插件']){
      await run(phrase+extra).catch(()=>{})
      expect(shell,extra).toEqual({left:true,right:true})
    }
    expect(await run(phrase,local)).toContain('左侧收起')
    expect(shell).toEqual({left:false,right:false})
  }
})

it('confirms both sidebars only with two visible toggles in the same scene', async () => {
  const live = new ClientLive()
  live.setActive(true)
  const binding = { mode: 'scheduled', ownerAccountId: 'a', sessionId: 's', generation: 'g' }
  const host = { current: () => binding, acquire: vi.fn(), run: vi.fn() }
  const left = { area: 'rail', name: 'left' } as const
  const right = { area: 'right', name: 'right' } as const
  const shell = { left: true, right: false }
  const snapshot = async () => ({ token: 'current', surface: 'scheduled', shell: { ...shell }, fields: {}, facts: {} })
  const change = vi.fn(async (target: any) => { shell[target.panel as 'left'|'right'] = target.open })
  const client = new ClientInterface(snapshot, change, () => true, undefined, host, live)
  const words = '请收起左侧边栏，接着把右侧栏打开一下'
  live.receive({ serial: 1, changed: ['controls'], targets: [left] })
  expect(client.visibleChoice(words)).toBeUndefined()
  live.receive({ serial: 2, changed: ['controls'], targets: [left, right, right] })
  expect(client.visibleChoice(words)).toBeUndefined()
  live.receive({ serial: 3, changed: ['controls'], targets: [left, {name: 'right', area: 'center'}] })
  expect(client.visibleChoice(words)).toBeUndefined()
  live.receive({ serial: 4, changed: ['controls'], targets: [left, right] })
  for (const text of [words, '把右边栏打开，左边栏收起来', '把左右两侧的面板都收起来']) {
    expect(client.visibleChoice(text), text).toBe(live.sequence)
  }
  for (const text of [
    '把右侧栏展开，左侧栏', '把右侧栏展开，右侧栏收起来', '把右侧栏展开，别收左侧栏',
    '左侧栏收起来，打开右侧知识库页签', '打开左侧栏，收起底部面板', '关闭左侧栏，右侧栏呢',
    '他说' + words, '先别' + words, words + '吗', words + '，算了', words + '再改标题', words + '再读一下结果',
  ]) expect(client.visibleChoice(text), text).toBeUndefined()
  let emit!: (e: object, tx?: CommandTranscriber) => void
  let view: CommandView | undefined
  const desk = vi.fn()
  const controller = new CommandController({
    startCommand(req, send) {
      emit = (e, tx) => send({ ...req, ...e } as Parameters<typeof send>[0], tx)
      return { ok: true, source: 'cloud' }
    },
    stop: vi.fn(), cancel: vi.fn(),
  }, { run: desk, clientFocused: () => true, dispose: vi.fn() }, state => { view = state },
  undefined, undefined, undefined, host, client)
  try {
    controller.microphone()
    const speak = (confirmChoice: NonNullable<CommandTranscriber['confirmChoice']>) => {
      for (let i = 0; i < 6; i++) emit({ type: 'level', level: .6 })
      emit({ type: 'partial', text: words })
      const late: CommandTranscriber = signal => new Promise(resolve =>
        signal.addEventListener('abort', () => resolve(''), { once: true }))
      late.confirmChoice = confirmChoice
      emit({ type: 'utterance', text: words }, late)
    }
    speak(async () => {
      live.receive({ serial: 5, changed: ['controls'], targets: [left, right] })
      return true
    })
    await vi.waitFor(() => expect(view?.speechHint).toMatch(/页面或任务已变化/))
    expect(change).not.toHaveBeenCalled()
    speak(async text => text === words)
    await vi.waitFor(() => expect(change).toHaveBeenCalledTimes(2))
    expect(shell).toEqual({ left: false, right: true })
    expect(view?.recognition).toBe('paired')
    expect(desk).not.toHaveBeenCalled()
    expect(host.run).not.toHaveBeenCalled()
  } finally { controller.dispose() }
})

it('keeps both panel actions together through a single disputed sidebar noun',async()=>{
  const ui={run:vi.fn(async(_request:unknown)=>'已核实')}
  const t=control(ui)
  try{
    const full='把左边栏展开右边栏收起来'
    t.speak('把左边栏展开右边来收起来',async()=>'把左边栏展开，右边栏收起来。')
    await vi.waitFor(()=>expect(ui.run).toHaveBeenCalledOnce())
    expect(ui.run.mock.calls[0]![0]).toMatchObject({text:full,local:full,readOnly:false})
    const second='先把右边栏展开来接着把左侧边栏收起来'
    t.speak(second.replace('侧边栏','侧边来'),async()=>second)
    await vi.waitFor(()=>expect(ui.run).toHaveBeenCalledTimes(2))
    expect(ui.run.mock.calls[1]![0]).toMatchObject({text:second,local:second,readOnly:false})
    const polite='能不能帮我收起一下右边栏'
    t.speak(polite,async()=>polite.replace('右边栏','右边来'))
    await vi.waitFor(()=>expect(ui.run).toHaveBeenCalledTimes(3))
    expect(ui.run.mock.calls[2]![0]).toMatchObject({text:polite,local:polite,readOnly:false})
    expect(t.run).not.toHaveBeenCalled()
  }finally{t.c.dispose()}
})

it('treats a full explicit choice followed by 念给我听 as a choice and guards a plain question', async () => {
  const ui = { run: vi.fn(async (_request: unknown) => '已核实') }
  const t = control(ui)
  try {
    const combined = '去插件中心，点一下应用标签，再把名字念给我听'
    t.speak(combined, async () => combined)
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(1))
    expect(ui.run.mock.calls[0]![0]).toMatchObject({text:combined,local:combined,readOnly:false})
    const plain = '把当前应用列表的名字念给我听'
    t.speak(plain, async () => plain)
    await vi.waitFor(() => expect(ui.run).toHaveBeenCalledTimes(2))
    expect(ui.run.mock.calls[1]![0]).toMatchObject({readOnly:true})
    expect(t.run).not.toHaveBeenCalled()
  } finally { t.c.dispose() }
})
