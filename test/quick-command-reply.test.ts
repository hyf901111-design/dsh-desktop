import { expect, it, vi, afterEach } from 'vitest'
import { EventEmitter } from 'node:events'
import { CommandController } from '../src/main/quick-command/controller'
import { createReplyOverlay, replyBounds } from '../src/main/quick-command/reply-overlay'
import { briefReply } from '../src/main/quick-command/reply'

afterEach(() => {
  vi.useRealTimers()
})
const area = { x: -1650, y: 40, width: 1650, height: 950 }
const pointer = { x: -1400, y: 100 }
it('keeps the newest answer brief and preserves caveats, numbers, preview and manual confirmation', () => {
  const say = (line: string, error = false, w = 560) => briefReply({ line, client: true, error }, w)
  const retry = '未操作，请说「打开定时任务，点击已暂停标签」'
  expect(say(retry,true,360)).toBe(retry)
  expect(say('当前列表共 6 条。已开启全局任务 1 条。')).toBe('已开启全局任务 1 条')
  const list = '当前选择应用。共 3 项。场记，已启用。影集，未启用。用印，已启用'
  expect(say(list)).toBe('共 3 项 · 场记、用印 已启用 · 影集 未启用')
  expect(say(list + '。未能刷新')).toContain('未能刷新')
  expect(say(list.replace('共 3', '共 4'))).not.toContain('场记、用印')
  expect(say(list.replace('场记', '海上打捞计划'.repeat(5)))).toBe('共 3 项，已启用 2 项，未启用 1 项')
  const scoped = '按全部任务统计，组件任务 3 条（当前筛选结果内 0 条），藏品布展、灯光联调、借调登记'
  expect(say(scoped)).toBe('全部范围 · 组件任务 3 条（筛选内 0 条）· 藏品布展、灯光联调、借调登记')
  expect(say('已准备修改预览，请在文档中确认')).toContain('预览')
  expect(say('所有文件，按更新时间降序。当前列表共 84 个文件。PDF 28 份。Excel 28 份。各组相同，相差 0 份')).toMatch(/PDF 28 份.*Excel 28 份.*相差 0 份/)
  expect(say('上周生产。本周生产。'+'材料一二三四五六七八'.repeat(5)+'。平均 145.8 万')).toContain('平均 145.8 万')
  expect(say('会话生成，有搜索词。共 45 个文件，前 5 个为甲、乙、丙、丁、戊')).toBe('会话生成，有搜索词。共 45 个文件')
  expect(say('第 4 项「订单核对」，组件任务、已暂停。已标出「继续」按钮，需要你点击确认，尚未执行', true)).toMatch(
    /订单核对.*已标出.*继续.*等你确认/,
  )
  expect(say('已标出任务范围，控制列表中包含的类型。没有点击')).toBe('已标出任务范围，未点击')
  expect(say('S3：未保存\u2069\n请重试', true)).toBe('S3：未保存 请重试')
  expect(say('第 3 页已保存。' + '核对'.repeat(60) + '。未能核对第 4 页', true)).toMatch(/未能核对/)
  expect(say('第 1 项「核验」，组件任务、已完成')).toMatch(/核验.*已完成/)
  expect(say('a'.repeat(480), false, 300).length).toBeLessThan(48)
  for (const raw of ['Error: broken', '/Users/test/token', '{"ok":false}', '收到 https://example.test?a=2']) {
    expect(say(raw, true)).toBe('没能完成，请查看 Siren 面板')
  }
})

it('keeps the requested axis, both intact measurements and the decision on a compact reply', () => {
  const line = '沉浸课，宽 416、高 251 像素。走读课，宽 372、高 272 像素。走读课最高，相差 21 像素'
  const input = { line, client: true }
  expect(briefReply(input)).toBe('走读课更高，相差 21 像素 · 沉浸课 251，走读课 272')
  expect(briefReply(input, 248)).toBe('走读课更高，相差 21 像素')
  expect(briefReply({ ...input, line: line.replace('21 像素', '22 像素') })).not.toContain('更高')
  expect(briefReply({ ...input, line: line + '。未能核对新增内容', error: true })).not.toContain('更高')
  expect(briefReply({ client: true, line: '数量待核，现有材料 123456789 份' }, 190)).not.toMatch(/\d…/u)
})

class Surface extends EventEmitter {
  static last: Surface
  visible = true
  destroyed = false
  focused = true
  showInactive = vi.fn(() => {
    this.visible = true
  })
  hide = vi.fn(() => {
    this.visible = false
  })
  destroy = vi.fn(() => {
    this.destroyed = true
    this.emit('closed')
  })
  setIgnoreMouseEvents = vi.fn()
  setBounds = vi.fn()
  setAlwaysOnTop = vi.fn()
  setVisibleOnAllWorkspaces = vi.fn()
  isVisible = () => this.visible
  isDestroyed = () => this.destroyed
  isFocused = () => this.focused
  webContents = Object.assign(new EventEmitter(), {
    send: vi.fn(),
    setWindowOpenHandler: vi.fn(),
    isDestroyed: this.isDestroyed,
  })
  loadURL = async () => {}
  constructor(public options?: any) {
    super()
    if (options) this.visible = options.show
    Surface.last = this
  }
}
function mount() {
  const panel = new Surface(),
    host = new Surface()
  panel.focused = false
  const view = createReplyOverlay(Surface as any, panel as any, host as any, {}, '<!doctype html>', () =>
    replyBounds(area, pointer),
  )
  return { panel, host, view, surface: Surface.last }
}
it('floats on the control display, avoids a parked pointer, never focuses and ignores every input event', async () => {
  const b = replyBounds(area, pointer)
  expect(b.x + b.width / 2).toBe(area.x + area.width / 2)
  const next = replyBounds(area, { x: b.x + 30, y: b.y + 55 })
  expect(next.y + next.height).toBeLessThan(b.y)
  const { view, host, surface } = mount()
  vi.useFakeTimers()
  expect(surface.options).toMatchObject({ show: false, focusable: false, acceptFirstMouse: false, skipTaskbar: true })
  expect(surface.setIgnoreMouseEvents).toHaveBeenCalledWith(true)
  view.notify({ line: '已撤回', client: true })
  view.notify({ line: '没有点击', client: true })
  expect(surface.showInactive).not.toHaveBeenCalled()
  await Promise.resolve()
  expect(surface.webContents.send.mock.calls).toEqual([['quick-command:reply', '没有点击']])
  expect(surface.showInactive).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1100)
  view.notify({ line: '2 项', client: true })
  vi.advanceTimersByTime(1000)
  expect(surface.visible).toBe(true)
  vi.advanceTimersByTime(3000)
  expect(surface.visible).toBe(false)
  view.notify({ line: '新结果', client: true })
  host.focused = false
  host.emit('blur')
  view.notify({ line: '用户内容', client: true })
  expect(surface.visible).toBe(false)
  expect(JSON.stringify(surface.webContents.send.mock.calls)).not.toContain('用户内容')
  view.close()
  expect(host.listenerCount('blur')).toBe(0)
  expect(surface.destroy).toHaveBeenCalledTimes(1)
})

it('never reopens after disposal or replays a receipt that expired before the first frame', async () => {
  const { view, surface } = mount()
  vi.useFakeTimers()
  view.notify({ line: '文件内容', client: true })
  vi.advanceTimersByTime(6000)
  await Promise.resolve()
  surface.webContents.emit('render-process-gone')
  view.notify({ line: '不会再出现', client: true })
  expect(surface.showInactive).not.toHaveBeenCalled()
  expect(surface.destroy).toHaveBeenCalledTimes(1)
})

it('waits for a receipt, clears cancelled results and treats a display failure separately', async () => {
  vi.useFakeTimers()
  const notify = vi.fn()
  let finish!: (s: string) => void
  const executor = {
    run: vi.fn(() => new Promise<string>((r) => (finish = r))),
    dispose: vi.fn(),
    clientFocused: () => true,
  }
  const c = new CommandController(
    {} as any,
    executor,
    vi.fn(),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    notify,
  )
  c.submit('切到笔记')
  await vi.advanceTimersByTimeAsync(250)
  expect(notify).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(201)
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ progress: true }))
  c.takeOver()
  finish('旧内容')
  await vi.advanceTimersByTimeAsync(1)
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ line: expect.stringContaining('手动') }))
  expect(JSON.stringify(notify.mock.calls)).not.toContain('旧内容')
  c.submit('切到演示')
  await vi.advanceTimersByTimeAsync(1)
  notify.mockImplementationOnce(() => {
    throw Error('dropped screen')
  })
  finish('已切换到演示')
  await vi.advanceTimersByTimeAsync(800)
  expect(notify).toHaveBeenLastCalledWith({ line: '已切换到演示', client: true })
  expect(executor.run).toHaveBeenCalledTimes(2)
  c.dispose()
})

it('keeps the selected scope, count and result names in the short response, without losing warnings', () => {
  const say=(line:string, w=560, error=false)=>briefReply({line,client:true,error},w)
  const search='定时任务。当前选择已暂停、全部类型。当前列表共 1 条任务。已输入搜索词。名称为东区晨报'
  expect(say(search)).toBe('已暂停 · 搜索结果 1 条 · 东区晨报')
  expect(say('插件中心。当前选择技能。当前列表共 2 项。已输入搜索词。名称为手册排版、图文排版',390))
    .toBe('技能 · 搜索结果 2 项 · 手册排版、图文排版')
  expect(say('当前选择已开启、组件任务。当前列表共 0 条任务。已输入搜索词'))
    .toBe('已开启、组件任务 · 搜索结果 0 条')
  expect(say('当前选择全部、全部类型。当前列表共 36 条任务。前 6 项为晨报、夕报、海报、报告、消息、通讯'))
    .toContain('36 条 · 前 6 项')
  expect(say(search+'。未能确认同一页')).toContain('未能确认同一页')
  expect(say('只完成部分操作，已停止。'+search,560,true)).toContain('已停止')
  expect(say(search.replace('东区晨报','东区晨报、另一条'))).not.toContain('1 条 · 东区晨报、另一条')
  expect(say(search.replace('东区晨报','https://example.com/path'))).not.toContain('example.com')
})

it('keeps both exact alternatives visible when a keyword needs clarification', () => {
  const words='关键词有两种听法。1「晨报」 2「尘暴」。请说“用第一个”或“用第二个”，暂未修改'
  const say=(line:string,w:number)=>briefReply({line,client:true,error:true},w)
  expect(say(words.replace('关键词有两种听法','列表里有相近的关键词'),440)).toMatch(/1「晨报」.*2「尘暴」/u)
  expect(say(words,560)).toMatch(/1「晨报」.*2「尘暴」.*用第一个.*用第二个/u)
  expect(say(words,300)).toMatch(/待选.*1「晨报」.*2「尘暴」/u)
  expect(say(words.replace('晨报','晨报'.repeat(10)),240)).not.toContain('1「')
  expect(say(words.replace('晨报','secret'),560)).not.toContain('secret')
})
