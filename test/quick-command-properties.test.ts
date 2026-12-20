import { describe, expect, it, vi } from 'vitest'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { interfaceCandidate, interfaceVeto } from '../src/main/quick-command/interface-intent'
import { completedViewGuard, unfinishedViewGuard } from '../src/main/quick-command/interface-speech'
import type { InterfaceSnapshot } from '../src/shared/command-interface'
const initial = () => ({
  token: '1',
  surface: 'home',
  shell: { left: false, right: true, bottom: true, recent: false, tab: 'files' as const },
  fields: {},
  facts: {
    left: '左侧栏已收起',
    right: '右侧屏已展开',
    bottom: '底部面板已展开',
    order: '会话按工作区分组',
    tab: '右侧当前页签为文件',
    tabs: '右侧已打开知识库、文件',
    theme: '浅色主题',
  },
})
function harness(interfere?: (scene: InterfaceSnapshot) => void) {
  let scene: InterfaceSnapshot = initial()
  const navigate = vi.fn(async (go: any) => {
    const a = scene.shell!
    if (go.kind === 'panel') {
      a[go.panel as 'left' | 'right' | 'bottom'] = go.open
      scene.facts[go.panel as 'left'] =
        ({ left: '左侧栏', right: '右侧屏', bottom: '底部面板' } as const)[go.panel as 'left'] +
        (go.open ? '已展开' : '已收起')
    } else if (go.kind === 'tab') {
      a.tab = go.tab
      scene.facts.tab = '右侧当前页签为' + (go.tab === 'files' ? '文件' : '知识库')
    }
    interfere?.(scene)
    scene.token = String(Number(scene.token) + 1)
  })
  const inspect = vi.fn(async (req: any) => {
    if (req.token && scene.token !== req.token) throw Error('expired')
    return structuredClone(scene)
  })
  const ui = new ClientInterface(inspect, navigate, () => true)
  const run = (text: string, local = text, readOnly = false) =>
    ui.run({ text, local, readOnly }, new AbortController().signal, () => {})
  return { navigate, run, inspect, scene }
}
describe('grounded scene properties', () => {
  it('keeps the spoken guard intact from partial speech through each UI effect', async () => {
    const { run, navigate, inspect } = harness()
    const a = '左边展开，下面这块面板收起来，右边先别动'
    const b = '左边展开，下面这块面板收起来，右边先别动哈'
    expect(interfaceCandidate(a, 'work')).toBe(true)
    expect(interfaceVeto(a)).toBe(false)
    const prefix = unfinishedViewGuard(a.slice(0, -1))
    expect(prefix).toBeTruthy()
    expect(completedViewGuard(prefix!, b)).toBe(true)
    expect(completedViewGuard(prefix!, b.split('右边')[0]!)).toBe(false)
    expect(await run(a, b)).toMatch(/左侧栏已展开.*底部面板已收起/)
    expect(navigate.mock.calls.map((x) => x[0])).toEqual([
      { kind: 'panel', panel: 'left', open: true },
      { kind: 'panel', panel: 'bottom', open: false },
    ])
    expect(inspect).toHaveBeenCalledTimes(5)
    expect(await run('帮我把左边收起来，再把右侧屏收起，底部面板照旧')).toMatch(/左侧栏已收起.*右侧屏已收起/)
  })
  it('preflights all subjects and stops the moment an observed guard is no longer true', async () => {
    const a = '左侧栏展开再收起底部面板，右侧屏保持原样'
    const { run, navigate } = harness((s) => {
      s.shell!.tab = 'work'
    })
    await expect(run(a)).rejects.toThrow(/已停止|保留/)
    expect(navigate).toHaveBeenCalledTimes(1)
    for (const other of [
      a.replace('右侧屏', '左边'),
      a.split('，')[0]!,
      a.replace('展开', '关闭'),
      a + '，算了',
      a + '，给老板发过去',
      a + '？',
    ]) {
      const h = harness()
      await expect(h.run(a, other)).rejects.toThrow()
      expect(h.navigate).not.toHaveBeenCalled()
    }
    const h = harness()
    delete h.scene.shell!.right
    await expect(h.run(a)).rejects.toThrow()
    expect(h.navigate).not.toHaveBeenCalled()
  })
  it('resolves a resident tab only with its container and checks every compound destination', async () => {
    const { run, navigate } = harness()
    expect(await run('右侧给我切到知识库，下面那个面板也收起来哈')).toMatch(/右侧当前页签为知识库.*底部面板已收起/)
    expect(navigate).toHaveBeenCalledTimes(2)
    await expect(run('右侧切到文件，底部那栏展开，右侧屏继续保持原样')).rejects.toThrow()
    expect(navigate).toHaveBeenCalledTimes(2)
  })
  it('reports several independent observed properties when speech sounds imperative', async () => {
    const { run, navigate } = harness()
    expect(await run('我确认一下，底部面板是收起的不，右侧还在知识库页面对吧？')).toMatch(
      /底部面板已展开.*右侧当前页签为文件/,
    )
    const q = await run('我看看现在界面是亮的还是暗的，左侧会话是按啥排的呀')
    expect(q).toContain('浅色主题')
    expect(q).toContain('按工作区分组')
    expect(navigate).not.toHaveBeenCalled()
  })
})

describe('grounded panel and tab requests', () => {
  it('executes complete panel descriptions in either direction and ignores retractions', async () => {
    const { run, navigate, scene } = harness()
    expect(await run('把下面这排工具栏先给我藏起来呀')).toContain('底部面板已收起')
    expect(await run('左侧的最近会话列表给我展开一下')).toContain('左侧栏已展开')
    expect(scene.shell).toMatchObject({ left: true, bottom: false, tab: 'files', right: true, recent: false })
    await expect(run('我本来是要展开底部那排控制栏的，还是算了')).rejects.toThrow()
    expect(navigate).toHaveBeenCalledTimes(2)
  })
  it('does not treat a tab of origin or a substring of the requested title as a target', async () => {
    const { run, navigate, scene } = harness()
    for (const raw of [
      '右栏知识库页签切换到便笺页',
      '右侧把工作页签换到文件系统页面',
      '右边切换到私人知识库页签',
      '右侧屏把当前文件页签调到火山工作页',
    ]) {
      await expect(run(raw), raw).rejects.toThrow()
    }
    expect(navigate).not.toHaveBeenCalled()
    expect(scene.shell?.tab).toBe('files')
    expect(await run('右栏文件页签换到知识库页签')).toContain('知识库')
    expect(navigate).toHaveBeenCalledTimes(1)
  })
  it('reads the actual surface and protects grouped properties and compound guards', async () => {
    const { run, navigate, scene } = harness()
    scene.facts.page = '文件列表'
    expect(await run('查一下我们现在是不是在研究看板？')).toBe('文件列表')
    expect(navigate).not.toHaveBeenCalled()
    expect(await run('切到知识库页，底部面板别乱改啊')).toContain('知识库')
    await expect(run('切到文件页，左右两边的面板都不要变')).rejects.toThrow()
    expect(navigate).toHaveBeenCalledTimes(1)
  })
})
