import { it, expect, vi } from 'vitest'
import { EventEmitter } from 'node:events'
import { watchCommandBrake } from '../src/main/quick-command/client-brake'
import { ClientLive } from '../src/main/quick-command/client-live'
import { interfacePlan } from '../src/main/quick-command/interface-intent'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { CommandController, type CommandView } from '../src/main/quick-command/controller'
import type { InterfaceSnapshot } from '../src/shared/command-interface'
import type { CommandTranscriber } from '../src/main/hosted-composer-voice'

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
      state = next
    },
    undefined,undefined,undefined,undefined,ui
  )
  c.microphone()
  function speak(text: string, tx?: CommandTranscriber) {
    for (let i = 0; i < 6; i++) emit({ type: 'level', level: 0.68 })
    emit({ type: 'utterance', text }, tx)
  }
  return { c, run, emit, speak, state: () => state, running: () => running }
}

it.each(['先停一下', '等一下，我想自己来', 'stop now', '别动了！', '哎，先停一下', '嗯。等一下教我怎么选按钮'])(
  'brakes on explicit partial %s before the cloud final and discards dictated continuations',
  async (phrase) => {
    const t = control()
    try {
      t.speak('打开研究看板')
      await vi.waitFor(() => expect(t.running()?.aborted).toBe(false))
      for (const text of ['停', '暂停', '取消', '他说先停一下', '输入等一下我就来', '把标题改成停一下']) {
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
