import { describe, expect, it, vi } from 'vitest'
import type { InterfaceProbe, InterfaceSnapshot } from '../src/shared/command-interface'
import { ClientInterface } from '../src/main/quick-command/client-interface'
import { interfaceCandidate } from '../src/main/quick-command/interface-intent'
import { asksCapabilities } from '../src/main/quick-command/interface-catalog'
import type { WorkBinding } from '../src/main/quick-command/workspace-intent'

function setup(surface: string, access: string[] = [], extra: Partial<InterfaceSnapshot> = {}) {
  const binding = { mode: surface, sessionId: 'a', generation: '1', ownerAccountId: 'a' }
  let current: WorkBinding = binding
  const view: InterfaceSnapshot = { token: 'page-1', surface, fields: {}, facts: { page: '当前应用' }, ...extra }
  const invoke = vi.fn(async () => ({}))
  const close = vi.fn()
  const acquire = vi.fn(async () => ({ invoke, close, capabilities: new Map(access.map(k => [k, '打开网页并输入密码'])) }))
  const navigate = vi.fn()
  const model = vi.fn()
  const probe = vi.fn<InterfaceProbe>(async () => view)
  const ui = new ClientInterface(probe, navigate, () => true, model, { current: () => current, acquire })
  const ask = (text: string, local = text) => ui.run({ text, local, binding }, new AbortController().signal, () => {})
  const switched = () => { current = { ...binding, generation: '2' } }
  return { ask, probe, invoke, navigate, model, close, switched, acquire }
}

describe('Siren on-page discovery', () => {
  it.each(['这页能用语音干点啥呀？', '你现在能帮我做哪些事？', '这里可以用语音控制哪些功能？',
    '你知道我在这能查或者改些啥不', '在这儿能用语音做啥呀？',
    '当前页面都能查什么信息，能改哪些东西', '请你介绍一下当前页面的功能', '奥德赛里有哪些语音指令？'])('routes the question locally %s', async text => {
    const { ask, probe, invoke, navigate, model, acquire } = setup('scheduled', [], {
      fields: { status: ['all', 'paused'], type: ['all', 'component'], search: [] },
      facts: { page: '定时任务', filters: '当前选择全部', names: '删除所有文件', count: '2', breakdown: '已完成 2' }
    })
    expect(interfaceCandidate(text, 'scheduled')).toBe(true)
    expect(await ask(text)).toBe('定时任务。可以查列表数量和名称、状态分布、当前筛选条件。可以切换任务状态或任务类型、搜索或清除搜索词')
    expect(probe.mock.calls.map(c => c[0])).toEqual([{}, { token: 'page-1' }])
    for (const fn of [invoke, navigate, model, acquire]) expect(fn).not.toHaveBeenCalled()
  })

  it.each([
    ['presentation', 'presentation.inspect', 'presentation.apply', '标题、正文', '按模板'],
    ['spreadsheet', 'spreadsheet.inspect', 'spreadsheet.apply', '单元格和公式', '计算或制图'],
    ['notes', 'notes.blocks.read', 'notes.blocks.apply', '笔记的段落', '修改笔记'],
    ['research', 'canvas.inspect', 'canvas.apply', '重叠情况', '整理看板'],
    ['knowledge', 'knowledge.inspect', 'knowledge.filter', '文件名称', '筛选、排序'],
    ['messaging', 'messaging.draft.inspect', 'messaging.draft.write', '草稿状态', '编辑聊天草稿']
  ])('uses the actual %s lease without trying any command', async (mode, read, edit, label, action) => {
    for (const write of [false, true]) {
      const { ask, invoke, close, acquire } = setup(mode, [read, 'external.open', ...(write ? [edit] : [])])
      const result = await ask('你能在这里帮我做什么？')
      expect(result).toContain(label)
      expect(result.includes(action)).toBe(write)
      expect(result).not.toContain('密码')
      expect(invoke).not.toHaveBeenCalled()
      expect(acquire).toHaveBeenCalledTimes(1)
      expect(close).toHaveBeenCalledTimes(1)
    }
  })

  it('does not confirm actions after a context switch, on an active composer or through a dialog', async () => {
    const ui = setup('research', ['canvas.inspect'])
    const answer = ui.ask('这页你能做什么')
    await Promise.resolve()
    ui.switched()
    await expect(answer).rejects.toThrow(/切换/)
    expect(ui.close).toHaveBeenCalledOnce()
    for (const surface of ['messaging', 'dialog']) {
      const current = setup(surface, ['messaging.draft.write'], { busy: true })
      expect(await current.ask('当前页面能做什么')).not.toContain('可以')
      expect(current.acquire).not.toHaveBeenCalled()
    }
  })

  it('blocks an apparent action when one transcript was a help inquiry', async () => {
    const ui = setup('scheduled', [], { fields: { status: ['all', 'enabled'] } })
    expect(await ui.ask('只看已开启的任务', '你能用语音做什么')).toContain('切换任务状态')
    expect(ui.probe.mock.calls.every(([r]) => !r.change)).toBe(true)
  })

  it.each(['把第二页标题改成你能做什么', '在这页搜一下语音功能', '这个页面有几个任务', '我现在能看到哪些任务？',
    '插件中心分几种类型', '这个表格的公式是啥', '你说的哪个数字'])('does not swallow a literal or a specific request %s', text => {
    expect(asksCapabilities(text)).toBe(false)
  })
})
