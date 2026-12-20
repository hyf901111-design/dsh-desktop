import { it, expect, vi } from 'vitest'
import { envelopePlan, listEnvelope } from '../src/main/quick-command/list-envelope'
import { inventoryReading, inspectInventoryReading } from '../src/main/quick-command/interface-inventory'
import { recordHint, wantsRecordControl } from '../src/main/quick-command/scene-records'
import { inspectInventory, registerCategoryList } from '../src/preload/integrations/list-inspection'
import { exactStatus } from '../src/preload/command-row-inspection'
import type { InterfaceSnapshot, InterfaceProbe } from '../src/shared/command-interface'
const view: InterfaceSnapshot = {
  token: 'first',
  surface: 'integrations',
  listRevision: 'unchanged',
  fields: { category: ['plugins', 'skills', 'apps', 'mcp'], search: [] },
  selected: { category: 'apps' },
  facts: { search: '已输入搜索词' },
  groups: {
    results: { count: 0, names: [] },
    'category.apps': { count: 2, names: [] },
    'category.mcp': { count: 3, names: [] },
    'category.skills': { count: 1, names: [] },
  },
}
const tasks: InterfaceSnapshot = {
  token: 'initial',
  surface: 'scheduled',
  listRevision: 'first',
  fields: { status: ['all', 'paused', 'enabled', 'completed'], type: ['all', 'global', 'component'], search: [] },
  selected: { status: 'paused', type: 'global' },
  facts: { search: '搜索框为空' },
  taskTotals: { results: 11 },
  groups: { results: { count: 1, names: ['车库温度'], attributes: [['global', 'paused']] } },
}
const signal = new AbortController().signal
it('separates list filters from projections and preserves literal search preconditions', () => {
  const req = '接着只显示全局类型的任务，把状态及名字读出来'
  expect(envelopePlan(req, req, tasks)).toMatchObject({
    steps: [{ field: 'type', value: 'global' }],
    report: '状态及名字',
  })
  expect(envelopePlan('筛选出状态为已完成的任务，其他条件保持原样', undefined, tasks)?.steps).toEqual([
    { field: 'status', value: 'completed' },
  ])
  expect(() => envelopePlan('在当前技能里搜"沙发"相关，别的不要动', undefined, view)).toThrow()
  for (const q of [
    req + '然后发送',
    req.replace('类型', '状态'),
    req.replace('名字', '用时'),
    '小马说' + req,
    '把任务改成已开启，别的不用动',
    req + '算了',
    req + '吗？',
  ])
    expect(listEnvelope(q)).toBeUndefined()
})
it('only indicates a single existing switch with the expected state', () => {
  const q = '麻烦把车库温度任务的状态切换为开启，行吗？'
  expect(wantsRecordControl(q)).toBe(true)
  expect(recordHint(tasks, q, q)).toMatchObject({
    name: '车库温度',
    hint: { index: 0, operation: 'resume' },
    available: true,
  })
  expect(() => recordHint(tasks, q, '帮我把车库温度改成已暂停')).toThrow()
  expect(() => recordHint(view, q)).toThrow(/未修改/)
  for (const s of [q + '先不要动', '他说' + q, '想知道现在是什么状态', q + '算了', '麻烦把筛选条件设为已暂停'])
    expect(wantsRecordControl(s)).toBe(false)
})
it('compares requested counts from one attached owner even when its tab is filtered', async () => {
  const name = '屋顶风速'
  const owner = { isConnected: true } as Element
  const rows = [
    { name, tab: 'mcp' as const, enabled: false },
    { name: '手势', tab: 'apps' as const, enabled: true },
    { name: '讲义', tab: 'apps' as const, enabled: false },
    ...Array.from({ length: 2 }, () => ({ name: '交付', tab: 'mcp' as const, enabled: true })),
  ]
  registerCategoryList(owner, () => rows)
  const lookup: InterfaceProbe = vi.fn(async (input) => {
    const q = input.readInventory
    if (!q || q.kind === 'task') throw Error('unsupported')
    const inventory = inspectInventory(owner, q, (k) => view.groups?.['category.' + k]?.count)
    return { ...view, token: 'read', inventory }
  })
  const q = '麻烦对比应用和MCP类别未启用的项数谁多'
  expect(await inspectInventoryReading(view, q, q, lookup, signal)).toMatch(/未启用.*应用 1 项.*MCP 1 项.*一样多/)
  expect(lookup).toHaveBeenCalledExactlyOnceWith(
    { token: 'first', readInventory: { kind: 'counts', categories: ['apps', 'mcp'] } },
    signal,
  )
  expect(() => inspectInventoryReading(view, q, q.replace('未启用', '已启用'), lookup, signal)).toThrow()
  const request = '帮我看下MCP分类中的屋顶风速的启用状态，别动开关'
  expect(await inspectInventoryReading(view, request, undefined, lookup, signal)).toMatch(/屋顶风速.*未启用/)
  rows[4]!.name = name
  await expect(inspectInventoryReading(view, request, undefined, lookup, signal)).rejects.toThrow(/同名/)
  rows.splice(4, 1)
  await expect(inspectInventoryReading(view, request, undefined, lookup, signal)).rejects.toThrow(/变化/)
  expect(inspectInventory({} as Element, { kind: 'tool', category: 'apps', name }, () => 2)).toBeUndefined()
})
it('requires exact hidden titles, a stable task view, and an explicit population', async () => {
  const q = '再核实一下冰箱除霜这个任务现在是开还是关？'
  const read = async () => ({
    ...tasks,
    inventory: exactStatus(
      ['冰箱除霜', '冰箱除霜成功'],
      '冰箱除霜',
      (k) => k,
      () => ['global', 'enabled'],
    ),
  })
  expect(await inspectInventoryReading(tasks, q, q, read, signal)).toBe('全部任务，冰箱除霜，全局任务、已开启')
  await expect(
    inspectInventoryReading(tasks, q, q, async () => ({ ...(await read()), listRevision: 'later' }), signal),
  ).rejects.toThrow(/变化/)
  for (const s of [
    '当前搜索结果里' + q,
    '算了' + q,
    q + '，然后停用它',
    '只显示已开启的任务',
    '应用里包含巡检的有几条',
    '他让我看看插件中的暴雨状态',
    '想查询刚才这几个的状态',
  ])
    expect(inventoryReading(s)).toBeUndefined()
})

it('reads only the requested category and predicate even when qualifying rows are outside the preview', async () => {
  const anchor = { isConnected: true } as Element
  const rows = Array.from({ length: 9 }, (_, i) => ({ tab: 'skills' as const, name: '巡回' + i, enabled: i < 7 }))
  registerCategoryList(anchor, () => rows)
  const state = { ...view, groups: { ...view.groups, 'category.skills': { count: 9, names: [] } } }
  const probe: InterfaceProbe = async ({ readInventory: q }) => {
    if (!q || q.kind === 'task') throw Error()
    return { ...state, inventory: inspectInventory(anchor, q, () => 9) }
  }
  const request = '技能栏里，关着的工具有哪些？'
  expect(await inspectInventoryReading(state, request, request, probe, signal)).toBe(
    '技能分类，未启用 2 项，巡回7、巡回8',
  )
  const more = await inspectInventoryReading(state, '技能里面已启用的条目都列出来', undefined, probe, signal)
  expect(more).toMatch(/7 项.*前 6 项.*巡回5$/)
  expect(more).not.toContain('巡回6')
  expect(inventoryReading('应用跟技能中，没启用的哪边数量更少呢')).toMatchObject({
    query: { kind: 'counts', categories: ['apps', 'skills'] },
    metric: 'off',
    compare: '少',
  })
  expect(() => inspectInventoryReading(state, request, request.replace('关着', '开着'), probe, signal)).toThrow(
    /名称和条件/,
  )
  for (const s of [
    '他说' + request,
    request + '然后启用',
    '技能里关着的和应用里开着的是哪些',
    '技能里有没有关着的，开一下',
    '应用里全部改成已启用的工具',
    '插件里关着的第一条列出来',
  ])
    expect(inventoryReading(s)).toBeUndefined()
})
it('needs all attached counts for an unqualified exact lookup, including duplicates across tabs', async () => {
  const anchor = { isConnected: true } as Element
  const rows = [
    { tab: 'skills' as const, name: '静音快门', enabled: false },
    { tab: 'plugins' as const, name: '静音快门二代', enabled: true },
  ]
  const groups = { ...view.groups }
  for (const k of view.fields.category!)
    groups['category.' + k] = { count: rows.filter((r) => r.tab === k).length, names: [] }
  const state = { ...view, groups }
  registerCategoryList(anchor, () => rows)
  const probe: InterfaceProbe = async ({ readInventory: q }) => {
    if (!q || q.kind !== 'uniqueTool') throw Error()
    return { ...state, inventory: inspectInventory(anchor, q, (k) => groups['category.' + k]?.count) }
  }
  const s = '请核实静音快门现在是否已经启用？'
  expect(await inspectInventoryReading(state, s, s, probe, signal)).toBe('技能分类，静音快门，未启用')
  await expect(inspectInventoryReading(state, s.replace('快门', ''), undefined, probe, signal)).rejects.toThrow(
    /没有查到/,
  )
  rows[1]!.name = '静音快门'
  await expect(inspectInventoryReading(state, s, undefined, probe, signal)).rejects.toThrow(/同名/)
  delete groups['category.apps']
  expect(() => inspectInventoryReading(state, s, s, probe, signal)).toThrow(/变化/)
})

it('returns bounded results across the mounted tabs for name and status, without entering a search', async () => {
  const anchor = { isConnected: true } as Element
  const rows = [
    { tab: 'apps' as const, name: '招录', enabled: true },
    { tab: 'skills' as const, name: '速录', enabled: false },
    { tab: 'plugins' as const, name: '速记', enabled: false },
    { tab: 'mcp' as const, name: '视频录制', enabled: false },
  ]
  const groups = { ...view.groups }
  for (const k of view.fields.category!) groups['category.' + k] = { count: 1, names: [] }
  const state = { ...view, groups }
  registerCategoryList(anchor, () => rows)
  const probe: InterfaceProbe = async (req) => {
    const q = req.readInventory
    if (!q || q.kind !== 'matchingTools' || req.change || req.token !== 'first') throw Error()
    return { ...state, inventory: inspectInventory(anchor, q, (k) => groups['category.' + k]?.count) }
  }
  const text = '找没启用并且名称含「录」字样的工具有几项？'
  const plain = '查未启用且带录字的插件数量多少？'
  expect(inventoryReading(text)).toEqual({ query: { kind: 'matchingTools', name: '录', enabled: false } })
  expect(await inspectInventoryReading(state, text, plain, probe, signal)).toBe(
    '所有分类中，名称含「录」且未启用的有 2 项。MCP里有视频录制，技能里有速录',
  )
  expect(
    await inspectInventoryReading(state, '帮我搜索包含“速”字样的插件给我看看', undefined, probe, signal),
  ).toContain('2 项。插件里有速记，技能里有速录')
  expect(() => inspectInventoryReading(state, text, plain.replace('未启用', '已启用'), probe, signal)).toThrow(/条件/)
  await expect(
    inspectInventoryReading(
      state,
      text,
      undefined,
      async () => ({ ...state, inventory: { matchesByTab: [] } }),
      signal,
    ),
  ).rejects.toThrow(/变化/)
  rows.pop()
  await expect(inspectInventoryReading(state, text, text, probe, signal)).rejects.toThrow(/变化/)
  for (const q of [
    text.replace('」', '”'),
    text + '再打开它',
    text.replace('没启用', '没有关闭'),
    plain.replace('录', '录或者记'),
    '先别' + text,
    '搜索带“红”字和“蓝”字的插件',
    '搜索带“密码”字的插件',
    '搜索带“白 云”字样的插件',
  ])
    expect(inventoryReading(q)).toBeUndefined()
})
it('keeps existential questions separate from disabled counts and requires an independent verification request', () => {
  expect(inventoryReading('应用里面有没有启用的工具呀？总数是多少？')).toEqual({
    query: { kind: 'members', category: 'apps', enabled: true },
  })
  const report = '他们说技能关着的比应用少'
  expect(inventoryReading(report)).toBeUndefined()
  expect(inventoryReading(report + '，帮我核实一下')).toEqual({
    query: { kind: 'counts', categories: ['skills', 'apps'] },
    metric: 'off',
    compare: '少',
  })
  expect(inventoryReading(report + '，帮我核实一下再启用')).toBeUndefined()
})
