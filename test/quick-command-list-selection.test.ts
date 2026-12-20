import { expect, it, vi } from 'vitest'
import type { InterfaceSnapshot } from '../src/shared/command-interface'
import { envelopePlan, listEnvelope } from '../src/main/quick-command/list-envelope'
import { listProjection } from '../src/main/quick-command/list-selection'
import { inspectHiddenName } from '../src/main/quick-command/scene-records'
import { inspectNames } from '../src/preload/command-row-inspection'
import { batchWitness } from '../src/main/quick-command/interface-batch'

function tools(): InterfaceSnapshot {
  return {
    surface: 'integrations',
    token: 'first',
    fields: { category: ['mcp', 'apps', 'plugins', 'skills'], search: [] },
    selected: { category: 'skills' },
    facts: { search: '搜索框为空' },
    groups: {
      results: { count: 2, names: ['气象联动', '潮汐走势'], attributes: [['off'], ['on']] },
      on: { count: 1, names: ['潮汐走势'] },
      off: { count: 1, names: ['气象联动'] },
    },
  }
}
function tasks(): InterfaceSnapshot {
  return {
    surface: 'scheduled',
    token: 'open',
    fields: { type: ['all', 'global', 'component'], status: ['all', 'enabled', 'paused', 'completed'], search: [] },
    selected: { type: 'all', status: 'paused' },
    facts: { search: '搜索框为空' },
  }
}
it('retains only the chosen control and checks mutually exclusive fields on the live owner', () => {
  const q = '给我只看组件任务，别把全局任务包含在内'
  const a = tasks()
  const plan = envelopePlan(q, q.replace('，', ''), a)!
  expect(plan.steps).toEqual([{ field: 'type', value: 'component' }])
  const change = plan.steps[0]!
  const receipt = { ...a, selected: { type: 'component', status: 'paused' } }
  expect(batchWitness(plan.steps, a)(receipt, change)).toBe(true)
  expect(batchWitness(plan.steps, a)({ ...receipt, selected: { type: 'component', status: 'all' } }, change)).toBe(
    false,
  )
  expect(() => envelopePlan(q, q, tools())).toThrow()
  expect(() => envelopePlan(q, q.replace('组件任务', '全局任务'), a)).toThrow()
  expect(listEnvelope('只看全局任务，别把全局任务算进去')).toBeUndefined()
  expect(listEnvelope('只看组件任务，别把已暂停的任务算进去')).toBeUndefined()
})
it('changes the tab with a guard, never a switch or a protected search', () => {
  const text = '把当前类别选中应用，MCP的开关别动'
  expect(envelopePlan(text, text, tools())?.steps).toEqual([{ field: 'category', value: 'apps' }])
  const other = '切换到插件分类，其他分类都不要改'
  expect(envelopePlan(other, other, tools())?.steps).toEqual([{ field: 'category', value: 'plugins' }])
  expect(() => envelopePlan(text, other, tools())).toThrow()
  const filtered = tools()
  filtered.facts.search = '已输入搜索词'
  expect(() => envelopePlan(text, text, filtered)).toThrow(/搜索/)
  expect(envelopePlan('把当前的搜索词清除，切回默认页签', undefined, filtered)?.steps).toEqual([
    { field: 'search', value: '' },
    { field: 'category', value: 'plugins' },
  ])
})
it('treats a named search context as a requirement and consumes every guard', () => {
  const q = '在技能分类下查找含有“补给”的条目，别的不用管'
  const t = '在搜索框里检索「南线」，别清掉当前的过滤条件'
  expect(envelopePlan(q, q, tools())?.steps).toEqual([{ field: 'search', value: '补给' }])
  expect(envelopePlan(t, t, tasks())?.steps).toEqual([{ field: 'search', value: '南线' }])
  expect(() => envelopePlan(q, q.replace('补给', '天气'), tools())).toThrow()
  expect(() => envelopePlan(q.replace('技能', '应用'), undefined, tools())).toThrow()
  for (const raw of [
    '他说' + q,
    '切到应用类别，算了，其他分类都别改',
    '别' + t,
    q + '，然后关闭所有应用',
    t.replace('「南线」', '「南 线」'),
    q.replace('补给', '支付'),
    t.replace('当前的过滤条件', '剩下的东西'),
    q + '吗？',
  ])
    expect(listEnvelope(raw)).toBeUndefined()
})
it('keeps totals and per-item states together and distinguishes absence from a failed lookup', () => {
  const a = tools()
  expect(listProjection(a, '看一下技能里有多少工具，分别的状态如何？')).toMatch(
    /共 2 项.*气象联动，未启用.*潮汐走势，已启用/,
  )
  const some = '技能类别里有没有未启用的插件？'
  expect(listProjection(a, some)).toBe('有，未启用 1 项')
  expect(() => listProjection(a, some, some.replace('未启用', '已启用'))).toThrow()
  expect(() => listProjection(a, some.replace('技能', '应用'))).toThrow()
  expect(listProjection(a, '技能分类里有没有叫雪花的插件？')).toBeUndefined()
  const empty = tools()
  empty.groups!.off = { count: 0, names: [] }
  empty.groups!.on = { count: 2, names: ['气象联动', '潮汐走势'] }
  expect(listProjection(empty, some)).toBe('没有，未启用 0 项')
  a.groups!.results!.count = 11
  expect(() => listProjection(a, '技能里面有几项工具，各自的开关')).toThrow(/缩小/)
})
it('only returns the unique exact match from the owning category on a token-bound read', async () => {
  const view = tools()
  view.facts.search = '已输入搜索词'
  const rows = ['气象联动', '潮汐走势', '温盐传感', '温盐传感备份']
  const check = (names: string[]) =>
    inspectNames(
      names,
      '温盐传感',
      '筛选',
      (s) => s,
      (s) => rows.indexOf(s) < 2,
      () => ['off'],
    )
  expect(
    inspectNames(
      rows,
      '温盐传感',
      '筛选',
      (s) => s,
      (s) => rows.indexOf(s) < 2,
    ).exact,
  ).toBeUndefined()
  const probe = vi.fn(async () => ({ ...view, matchedNames: check(rows) }))
  const read = '温盐传感那个技能现在是启用的状态吗'
  const signal = new AbortController().signal
  expect(await inspectHiddenName(view, read, read, probe, signal)).toMatch(/搜索结果之外.*温盐传感，未启用/)
  expect(probe).toHaveBeenCalledWith({ token: 'first', readName: '温盐传感', describeName: true }, signal)
  expect(() => inspectHiddenName(view, read, read.replace('温盐', '盐温'), probe, signal)).toThrow()
  expect(inspectHiddenName(view, '关闭温盐传感这个技能', undefined, probe, signal)).toBeUndefined()
  const duplicates = check([...rows, '温盐传感'])
  expect(duplicates.exact?.attributes).toBeUndefined()
  await expect(
    inspectHiddenName(view, read, read, async () => ({ ...view, matchedNames: duplicates }), signal),
  ).rejects.toThrow(/同名/)
  await expect(
    inspectHiddenName(
      view,
      read,
      read,
      async () => ({ ...view, selected: { category: 'apps' }, matchedNames: check(rows) }),
      signal,
    ),
  ).rejects.toThrow(/变化/)
})
