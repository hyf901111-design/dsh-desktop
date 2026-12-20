import { expect, it, vi } from 'vitest'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { ClientLive } from '../src/main/quick-command/client-live'
import { guideIntent } from '../src/main/quick-command/guide-intent'
import type { GuideSlot } from '../src/shared/command-guide'
import type { InterfaceRequest, InterfaceSnapshot } from '../src/shared/command-interface'

it('separates a leading conversational brake from an explicit request to teach, never an action or reported request', () => {
  expect(guideIntent('哎，停一下，教我怎么选任务类型，我自己来。')).toBe('locate')
  expect(guideIntent('能说过滤条件的那个搜索框在哪儿？')).toBe('locate')
  for (const s of [
    '哎，停一下，教我选任务类型，别教了',
    '等一下，切换到插件',
    '他刚才说过，过滤条件的那个搜索框在哪儿？',
  ])
    expect(guideIntent(s), s).toBeUndefined()
})

const order: GuideSlot = { area: 'rail', name: 'order' }
const query: GuideSlot = { area: 'center', name: 'query' }
const file: GuideSlot = { area: 'right', name: 'tab.files' }
function exercise(targets = [order, query, file], answer = '{}',referent?:number,surface:InterfaceSnapshot['surface']='scheduled') {
  const signal = new AbortController().signal
  const live = new ClientLive()
  live.setActive(true)
  live.receive({ serial: 1, changed: ['page'], targets })
  const navigate = vi.fn()
  const model = vi.fn(async (_prompt: string) => answer)
  const probe = vi.fn(async (req: InterfaceRequest): Promise<InterfaceSnapshot> => {
    if (req.change || (!req.readTargets && (!Number.isInteger(req.indicate) || req.token !== 'now')))
      throw Error('unauthorized')
    return {
      surface,
      token: 'now',
      facts: { search: 'private data' },
      fields: { search: ['private query'] },
      ...(req.readTargets ? { targets,...(req.reference?{referent}:{}) } : { indicated: targets[req.indicate!] }),
    }
  })
  const ui = new ClientInterface(probe, navigate, () => true, model, undefined, live)
  const ask = (text: string, local = text, preview?: GuideSlot) => ui.run({ text, local, preview }, signal, () => {})
  return { ask, ui, live, model, navigate, probe }
}
it('uses early speech only to narrow a target, re-observes and indicates it without a click', async () => {
  const t = exercise()
  const preview = t.ui.anticipate('先别点，教我会话排序怎么切换')
  expect(preview).toEqual(order)
  expect(t.probe).not.toHaveBeenCalled()
  expect(t.model).not.toHaveBeenCalled()
  const answer = await t.ask(
    '等一下，别替我点，你把左侧栏的会话排序开关圈给我看',
    '先停一下，教我怎么切换会话分组',
    preview,
  )
  expect(answer).toContain('左侧栏的“会话显示方式”')
  expect(t.probe.mock.calls.map((call) => call[0])).toEqual([{ readTargets: true }, { token: 'now', indicate: 0 }])
  expect(t.navigate).not.toHaveBeenCalled()
})
it('answers from the visible region only, with no dynamic text, route or write', async () => {
  const t = exercise()
  const answer = await t.ask('右边这块现在能看到哪些按钮？')
  expect(answer).toContain('1 个')
  expect(answer).toContain('文件页签')
  expect(answer).not.toContain('private')
  expect(t.probe).toHaveBeenCalledTimes(1)
  expect(t.model).not.toHaveBeenCalled()
  expect(await t.ask('会话分组这个按钮有什么用')).toContain('最近使用')
  expect(t.navigate).not.toHaveBeenCalled()
})
it('rejects a hidden target, duplicate roles, conflicting readings, stale previews and imperative upgrades', async () => {
  const t = exercise([order, query, file, file], '{"i":1}')
  await expect(t.ask('演示的入口在哪里')).rejects.toThrow('没找到')
  await expect(t.ask('圈一下右侧文件页签')).rejects.toThrow('唯一')
  await expect(t.ask('圈一下搜索框', '圈一下会话排序')).rejects.toThrow('唯一')
  await expect(t.ask('圈一下搜索框', undefined, order)).rejects.toThrow('变化')
  await expect(t.ask('打开底部面板', '教我怎么打开底部面板')).rejects.toThrow('确认')
  await expect(t.ask('教我怎么打开底部面板', '打开底部面板')).rejects.toThrow('确认')
  expect(t.model).not.toHaveBeenCalled()
  expect(t.navigate).not.toHaveBeenCalled()
  expect(t.probe.mock.calls.every(([req]) => req.readTargets)).toBe(true)
})
it('allows only an in-bounds, exact index into approved controls from the interpreter', async () => {
  const ask = '哪个按钮能让我把之前的对话按项目归到一块儿？'
  const t = exercise(undefined, '{"i":0}')
  expect(await t.ask(ask)).toContain('会话显示方式')
  expect(t.model.mock.calls[0]?.[0]).not.toContain('private')
  for (const reply of ['{}', '{"i":100}', '{"i":"0"}', '{"i":0,"click":true}']) {
    const t = exercise(undefined, reply)
    await expect(t.ask(ask)).rejects.toThrow()
    expect(t.probe).toHaveBeenCalledTimes(1)
    expect(t.navigate).not.toHaveBeenCalled()
  }
})
it('does not leak extra slot properties or reuse a previous feed after interruption', () => {
  const { ui, live } = exercise()
  const phrase = '会话排序的按钮在哪儿'
  live.receive({ serial: 2, changed: ['controls'], targets: [Object.assign({}, order, { value: 'private' })] })
  expect(ui.anticipate(phrase)).toEqual(order)
  live.receive({ serial: 3, changed: ['modal'], interrupt: 'obscured' })
  expect(ui.anticipate(phrase)).toBeUndefined()
  live.receive({ serial: 4, changed: ['page'], targets: [{ name: '__proto__', area: 'rail' } as any] })
  expect(ui.anticipate(phrase)).toBeUndefined()
})
it('rejects unrelated sentences, payloads, withdrawal, external apps and sensitive actions', () => {
  for (const s of [
    '他说明天教我怎么打开文件',
    '把标题改成教我怎么打开表格',
    '给我圈一下支付按钮',
    '怎么打开电视机',
    '指给我看去哪里填验证码',
    '如果我想问哪个按钮能切换',
    '别标出来',
    '给我指一下算了',
    '教我怎么开微信',
    '打开左侧栏',
    '晚上去哪儿看电影',
    '帮我指一下路',
    '哪个餐馆好吃',
  ])
    expect(guideIntent(s), s).toBeUndefined()
})

it('uses the open application as a container and never substitutes controls across pages', async () => {
  const { ask, probe } = exercise([{ area: 'rail', name: 'scheduled' }, query, { area: 'center', name: 'type' }])
  expect(await ask('诶，中间的定时任务里，搜索输入框在哪儿啊？先别帮我点。')).toContain('中间工作区的“搜索框”')
  expect(await ask('指下任务里面的那个下拉框，我想自己来')).toContain('任务类型')
  expect(await ask('你帮我指一下能选任务类型的地方在哪', '你帮我指一下能选任物类型的地方在哪儿')).toContain('任务类型')
  await expect(ask('现在知识库的搜索框在哪儿？')).rejects.toThrow('没找到')
  expect(probe.mock.calls.filter(([r]) => r.indicate !== undefined)).toHaveLength(3)
})
it('can reconcile an explanation and a location request but refuses to cross over to activation', async () => {
  const t = exercise()
  expect(await t.ask('会话的显示方式这个按钮有什么用', '会话显示方式的图标在哪里')).toContain('没有点击')
  await expect(t.ask('切换一下会话的显示方式', '会话显示方式的图标在哪里')).rejects.toThrow('确认')
})

it('locates the visible order control by its purpose without waiting on a text model', async () => {
  const t = exercise()
  const answer = await t.ask(
    '侧栏上切换列表展示方式那个按钮在哪儿，有什么用？',
    '左上方那个切换绘画列表展示方式的图标在哪呢',
  )
  expect(answer).toContain('工作区分组')
  expect(t.model).not.toHaveBeenCalled()
  expect(t.navigate).not.toHaveBeenCalled()
})

it('checks complete on-screen guide labels phonetically without substituting a parent or an unavailable sibling', async () => {
  const slots: GuideSlot[] = [
    { name: 'status.completed', area: 'center' },
    { name: 'status.paused', area: 'center' },
    { name: 'scheduled', area: 'rail' },
  ]
  const t = exercise(slots)
  const answer = await t.ask('任务里已暂停的入口在哪里？', '任务里以暂停的入口在哪里？')
  expect(answer).toContain('已暂停')
  expect(t.model).not.toHaveBeenCalled()
  await expect(t.ask('任务里已暂停的入口在哪里？', '任务里已完成的入口在哪里？')).rejects.toThrow()
  expect(t.navigate).not.toHaveBeenCalled()
})

it('grounds a question about a pointer or an earlier mark locally, never by prompting the model', async () => {
  const t = exercise(undefined, '{"i":2}', 1)
  const reply = await t.ask('我鼠标现在指的这个是干什么用的呀', '鼠标指着的这个是干嘛的？')
  expect(reply).toMatch(/搜索框.*没有点击/)
  expect(t.probe.mock.calls[0]?.[0]).toMatchObject({ readTargets: true, reference: { kind: 'hover' } })
  expect(await t.ask('刚才你圈出来的那个怎么用啊')).toContain('搜索框')
  expect(t.probe.mock.calls[2]?.[0]).toMatchObject({ readTargets: true, reference: { kind: 'highlight' } })
  await expect(t.ask('鼠标指着的这个是什么功能', '你刚才圈起来的那个怎么用')).rejects.toThrow()
  await expect(t.ask('我鼠标指着的文件页签是干嘛用的')).rejects.toThrow()
  expect(t.model).not.toHaveBeenCalled()
  expect(t.navigate).not.toHaveBeenCalled()
  expect(t.probe.mock.calls.some(([p]) => p.change)).toBe(false)
})
it('will not substitute an available role for a vanished anchor', async () => {
  const t = exercise([query], '{"i":0}')
  await expect(t.ask('鼠标指着的这个搜索框是干嘛的')).rejects.toThrow(/鼠标/)
  expect(t.probe).toHaveBeenCalledTimes(1)
  expect(t.model).not.toHaveBeenCalled()
  expect(guideIntent('同事说鼠标指着的开关干嘛用的')).toBeUndefined()
  expect(guideIntent('你帮我点下鼠标停在的这里')).toBeUndefined()
})

it('reads live choices by key and requires an independent, fully specified view change', async () => {
  const { ask, ui, probe, navigate, model } = exercise([{ area: 'center', name: 'type' }], '{}', 0)
  const run = probe.getMockImplementation()!
  probe.mockImplementation(async (req) => {
    const view = await run(req)
    if (req.indicate !== undefined)
      view.control = { field: 'type', selected: 'component', options: ['all', 'global', 'component'] }
    return view
  })
  expect(await ask('我鼠标指着的这个框现在选的啥，还有哪些可以选？')).toMatch(
    /当前为组件任务.*全部类型、全局任务、组件任务.*没有点击/,
  )
  const request = '那就把刚才你圈出来的那个换成全局任务吧'
  const heardAt = Date.now()
  const act = (text: string, local = text, readOnly = false) =>
    ui.run({ text, local, readOnly, heardAt }, new AbortController().signal, () => {})
  probe.mockClear()
  await expect(act(request, request, true)).rejects.toThrow()
  await expect(act(request, request.replace('全局', '组件'))).rejects.toThrow()
  await expect(act(request, '把鼠标指着的这个换成全局任务')).rejects.toThrow()
  for (const line of [
    '点一下刚才你标出的那个',
    '别把刚才你标出来的这个设为组件任务',
    '刚才你圈出来的那个切到全局任务，再删除一条',
    '鼠标指的这个按钮设为全局任务',
    '同事说把鼠标指着的这个换成组件任务',
    '把刚才圈出来的这个下拉框换成已暂停',
    '他们说把刚才圈出来的那个调成组件任务',
    '把刚才你圈出来的那个改成组建任务哦，先别动',
    '把刚才你圈出来的那个改成组建人物',
  ]) {
    await expect(act(line)).rejects.toThrow()
  }
  expect(probe).not.toHaveBeenCalled()
  probe.mockImplementation(async (req) => ({
    surface: 'scheduled',
    token: 'fresh',
    facts: {},
    fields: { type: ['global', 'component'] },
    selected: { type: req.change?.value ?? 'component' },
  }))
  const homophone = '把刚才你圈出来的那个改成组建任务'
  expect(await act(homophone, homophone.replace('组建', '组件'))).toContain('当前已是组件任务')
  expect(probe.mock.calls.at(-1)?.[0].change).toEqual({ field: 'type', value: 'component' })
  probe.mockClear()
  expect(await act(request)).toContain('已选择全局任务')
  expect(probe.mock.calls.map(([q]) => q)).toEqual([
    {},
    {
      token: 'fresh',
      requirePoint: { kind: 'highlight', heardAt },
      change: { field: 'type', value: 'global' },
    },
  ])
  expect(navigate).not.toHaveBeenCalled()
  expect(model).not.toHaveBeenCalled()
})

it('locates an inactive search input independently of file tabs, with no navigation, activation or text', async () => {
  const t = exercise([query, file, { area: 'rail', name: 'scheduled' }])
  const text = '找一下位置，别激活，找到定时任务搜任务的输入框'
  expect(guideIntent(text)).toBe('locate')
  expect(await t.ask(text, text.replace(/，/gu, ''))).toMatch(/已标出.*搜索框/)
  expect(t.navigate).not.toHaveBeenCalled()
  expect(t.model).not.toHaveBeenCalled()
  expect(t.probe.mock.calls.some(([r]) => !!r.change)).toBe(false)
})

it.each([
  ['integrations', '插件中心的添加按钮在哪里？我自己来。', 'integrations.add', 'category.plugins'],
  ['integrations', '技能市场的入口在哪？', 'integrations.market.skills', 'integrations.market.plugins'],
  ['scheduled', '在哪里能建一个新的定时任务？新建任务按钮帮我标一下', 'scheduled.create', 'scheduled'],
  ['knowledge', '知识库里筛选文件的按钮在哪里', 'knowledge.filter', 'knowledge'],
  ['knowledge', '文件上传入口在哪里？', 'knowledge.add', 'tab.files'],
] as const)('grounds a toolbar action in its live owner %s %s', async (surface, text, target, parent) => {
  const slots: GuideSlot[] = [
    { area: 'center', name: parent },
    { area: 'center', name: target },
  ]
  const t = exercise(slots, '{"i":0}', undefined, surface)
  expect(guideIntent(text)).toBe('locate')
  expect(t.ui.anticipate(text)).toEqual(slots[1])
  await expect(t.ask(text)).resolves.toMatch(/没有点击/u)
  expect(t.probe.mock.calls.at(-1)?.[0]).toEqual({ token: 'now', indicate: 1 })
  expect(t.model).not.toHaveBeenCalled()
  const hidden = exercise(slots.slice(0, 1), '{"i":0}', undefined, surface)
  await expect(hidden.ask(text)).rejects.toThrow()
  expect(hidden.probe).toHaveBeenCalledOnce()
  expect(hidden.model).not.toHaveBeenCalled()
})
