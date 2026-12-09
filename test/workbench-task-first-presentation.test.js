import { expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildResearchTaskPrompt } from '../packages/dsh-research-task-runtime/index.js'
import { registerWorkbenchExecutionPolicy } from '../packages/dsh-research-task-runtime/workbench-execution-policy.js'
import { validateWorkbench, workbenchPanelPrompt, workbenchScopeDeficits } from '../packages/dsh-research-task-runtime/workbench-plan.js'
import { registerWorkbench } from '../packages/dsh-research-task-runtime/workbench.js'
import { eventTrackingWorkbenchPanels, taskManagementWorkbenchPanels } from '../packages/dsh-research-task-runtime/workbench-layout.js'

it('gives the active planner evidence requirements for different visual questions', () => {
  let context
  const dispose = registerWorkbenchExecutionPolicy({
    systemPrompt: { context: value => { context = value; return () => {} } },
    on: () => () => {}
  })
  try {
    const session = { header: {}, events: [{
      type: 'user/message', data: { id: 'human', source: { kind: 'user' },
        content: [{ type: 'text', text: '创建运营分析工作台，比较订单耗时、渠道结构和本月交付进展。' }] }
    }] }
    const prompt = context.text({ agent: { session } })
    expect(prompt).toMatch(/原始样本[^。]*直方图|直方图[^。]*原始样本/u)
    expect(prompt).toMatch(/流量守恒[^。]*桑基图|桑基图[^。]*流量守恒/u)
    expect(prompt).toMatch(/起止[^。]*gantt|gantt[^。]*起止/u)
    expect(prompt).toMatch(/明确指定[^。]*优先/u)
  } finally { dispose() }
})

it('passes rich native choices to the child without locking a generic chart to the placeholder geometry', () => {
  const plan = { title: '交付观察', originalRequest: '创建交付工作台，源数据仅用附件。' }
  const panel = { type: 'chart', title: '处理耗时分布', prompt: '对照附件的逐笔耗时，判断是否存在长尾。' }
  const raw = workbenchPanelPrompt({ ...plan, dataMode: 'simulated', generationMode: 'deferred' }, panel)
  expect(raw).not.toContain('必须输出 chart.line')
  const prompt = buildResearchTaskPrompt({ kind: 'container', parentSessionId: 'parent', canvasNodeId: 'card', prompt: raw })
  expect(prompt).toContain('chart.histogram')
  expect(prompt).toContain('chart.box')

  const source = workbenchPanelPrompt(plan, panel)
  const typed = buildResearchTaskPrompt({ kind: 'container', parentSessionId: 'parent', canvasNodeId: 'card', prompt: source }, { toolSubmission: true })
  expect(typed).toContain('桑基图')
  expect(typed).toContain('component_presentation_schema')

  const specified = workbenchPanelPrompt({ ...plan, originalRequest: '用箱线图展示各组耗时。' },
    { ...panel, prompt: '箱线图展示各组耗时。' })
  expect(specified).toContain('必须输出 chart.box')
})

it('advertises rich artifact delivery alongside record, schedule, and specialized market views in the create tool', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'task-first-schema-'))
  const tools = new Map()
  const dispose = await registerWorkbench({
    tools: { register: tool => { tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
    webServer: { register: () => () => {} }
  }, {}, { filePath: join(dir, 'plans.json') })
  try {
    const panel = tools.get('research_workbench_create').parameters.properties.panels.items.properties
    expect(panel.type.description).toMatch(/实际字段[^。]*选择/u)
    expect(panel.type.description).toContain('timeline')
    expect(panel.type.description).toContain('gantt')
    expect(panel.artifact.description).toContain('histogram')
    expect(panel.artifact.description).toContain('sankey')
  } finally {
    await dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

function sharedChart({ title = '处理量', prompt, axis = '日期', keys = ['amount'], variant, originalRequest, records }) {
  const fields = [{ key: 'category', label: axis },
    ...[{ key: 'amount', label: '处理量', unit: '件' }, { key: 'target', label: '目标', unit: '件' }].filter(field => keys.includes(field.key))]
  const sharedDatasets = [{ id: 'records', label: '人工台账', fields, asOf: '2026-11-27', note: '台账原值', records }]
  const panel = { type: 'chart', title, prompt,
    view: { dataset: 'records', ...(variant ? { variant } : {}),
      sections: [{ kind: 'records', label: 'category', fields: keys }] } }
  return validateWorkbench({ requestId: 'shared-chart', title: '运营交付', originalRequest, sharedDatasets, panels: [panel] })
}

it('counts chart measures separately from the companies on the category axis', () => {
 const artifact={version:1,type:'chart',variant:'groupedBar',title:'关键财务指标',labels:['甲公司','乙公司','丙公司'],
  series:['营收同比','毛利率','净利同比','现金流同比'].map(name=>({name,values:[1,0,-1]}))}
 const deficits=(prompt,series=artifact.series)=>workbenchScopeDeficits({originalRequest:'',panels:[{title:artifact.title,type:'chart',prompt,artifact:{...artifact,series}}]})
 expect(deficits('四项核心指标横比')).toEqual([])
 expect(deficits('四项核心指标横比',artifact.series.slice(0,3))).toContainEqual(expect.objectContaining({expected:4,actual:3}))
 expect(deficits('四家公司横比')).toContainEqual(expect.objectContaining({expected:4,actual:3}))
})

it('places the actionable filtered register directly after the due and blocked summary', () => {
 const risk={type:'table',title:'风险'}
 const summary={type:'kpi',title:'临期与阻塞'}
 const records={type:'view',title:'交付事项',view:{filters:['lead'],dataset:'backlog',sections:[{kind:'records'}]}}
 const request='项目交付管理，首屏看临期和阻塞，按负责人筛选，再看里程碑和风险。'
 const input={originalRequest:request,panels:[risk,summary,records],sharedDatasets:[{id:'backlog',fields:[{key:'lead',label:'负责人'}]}]}
 expect(taskManagementWorkbenchPanels(input)).toEqual([summary,{...records,layout:'wide'},risk])
 expect(taskManagementWorkbenchPanels({...input,originalRequest:request+'从上到下依次显示风险、汇总和事项。'})).toBe(input.panels)
 expect(taskManagementWorkbenchPanels({...input,tabs:[{name:'周会',panelIndexes:[0,1,2]}]})).toBe(input.panels)
})

it('chooses chronology only for comparable dated observations and preserves explicit or saved variants', () => {
  const records = [
    { id: 'two', category: '2026-11-26', amount: 20 },
    { id: 'one', category: '2026-11-25', amount: 10 }
  ]
  const result = sharedChart({ records })
  expect(result.panels[0].artifact).toMatchObject({ variant: 'line', labels: ['2026-11-25', '2026-11-26'],
    series: [{ name: '处理量', values: [10, 20] }] })
  const authored = sharedChart({ records, variant: 'bar' })
  expect(authored.panels[0].artifact.variant).toBe('bar')
  expect(sharedChart({ records, originalRequest: '只用附件，把每日处理量做成柱状图。' }).panels[0].artifact.variant).toBe('bar')
  expect(sharedChart({ records, prompt: '观察每日处理量趋势。', originalRequest: '把每日处理量做成柱状图。' })
    .panels[0].artifact.variant).toBe('bar')
  const oldPanel = { ...authored.panels[0], prompt: '保留旧图，比较处理量趋势。', view: result.panels[0].view }
  expect(validateWorkbench({ ...authored, panels: [oldPanel] }).panels[0].artifact).toEqual(authored.panels[0].artifact)
  expect(sharedChart({ records: [records[0], { ...records[1], category: '2026-02-31' }] }).panels[0].artifact.variant).toBe('bar')
})

it('uses actual paired same-unit observations to show gaps while keeping a plain comparison simple', () => {
  const records = [
    { id: 'east', category: '华东', amount: 20, target: 18 },
    { id: 'west', category: '华西', amount: 10, target: 16 }
  ]
  const view = { axis: '区域', keys: ['amount', 'target'], records }
  expect(sharedChart({ ...view, title: '各区处理量与目标差距' }).panels[0].artifact)
    .toMatchObject({ variant: 'dumbbell', labels: ['华东', '华西'], detailRows: [['华东', 20, 18], ['华西', 10, 16]] })
  expect(sharedChart({ ...view, title: '各区处理量' }).panels[0].artifact.variant).toBe('bar')
})

it('prioritizes paired distances for benchmark deviation while preserving a requested grouped bar', () => {
  const records = [
    { id: 'tech', category: '科技', amount: 34, target: 25 },
    { id: 'industry', category: '工业', amount: 24, target: 26 }
  ]
  const view = { axis: '行业', keys: ['amount', 'target'], records, title: '组合与基准对比', variant: 'groupedBar' }
  expect(sharedChart({ ...view, originalRequest: '比较组合相对基准偏离。' }).panels[0].artifact.variant).toBe('dumbbell')
  expect(sharedChart({ ...view, originalRequest: '用分组柱状图比较组合相对基准偏离。' }).panels[0].artifact.variant).toBe('groupedBar')
})

it('preserves a named horizontal bar during the market-to-chart correction', () => {
  const result = validateWorkbench({ requestId: 'horizontal-chart', title: '业务台账', panels: [
    { title: '进件量横向条形图', type: 'market', prompt: '比较各组进件量。' }
  ] })
  expect(result.panels[0]).toMatchObject({ type: 'chart', prompt: expect.stringContaining('chart.horizontal') })
})

it('compiles shared industry observations into a bubble chart with per-axis units', () => {
  const result = validateWorkbench({
    requestId: 'industry-bubble', title: '行业对比', dataMode: 'simulated',
    sharedDatasets: [{ id: 'industries', label: '行业记录', fields: [
      { key: 'sector', label: '行业' }, { key: 'growth', label: '营收同比', unit: '%' },
      { key: 'margin', label: '毛利率', unit: '%' }, { key: 'pe', label: '市盈率', unit: '倍' }
    ], records: [{ id: 'a', sector: '设备', growth: -3, margin: 29, pe: 28 }, { id: 'b', sector: '软件', growth: 26, margin: 58, pe: 41 }] }],
    panels: [{ type: 'chart', title: '增长与盈利关系', view: {
      type: 'chart', variant: 'bubble', dataset: 'industries', unit: '%',
      sections: [{ kind: 'records', label: 'sector', fields: ['growth', 'margin', 'pe'] }]
    } }]
  })
  expect(result.panels[0].artifact).toMatchObject({
    variant: 'bubble', xAxis: { label: '营收同比', unit: '%' }, yAxis: { label: '毛利率', unit: '%' },
    sizeLabel: '市盈率', sizeUnit: '倍', points: [{ label: '设备', x: -3, y: 29, size: 28 }, { label: '软件', x: 26, y: 58, size: 41 }]
  })
})

it('accepts a finished event timeline and actionable checklist without repeating the prompt', () => {
  const result = validateWorkbench({ requestId: 'event-timeline', title: '事件追踪', dataMode: 'simulated', panels: [
    { type: 'timeline', title: '事件进展', artifact: { version: 1, type: 'timeline', mode: 'snapshot', title: '事件进展',
      asOf: '2026-11-28', items: [{ id: 'e', title: '说明会', time: '2026-12-03', status: '已确认' }] } },
    { type: 'tasks', title: '跟进行动', artifact: { version: 1, type: 'tasks', mode: 'local', title: '跟进行动',
      asOf: '2026-11-28', items: [{ id: 'a', title: '读说明会材料', completed: false, due: '2026-12-03' }] } },
    { type: 'kpi', title: '6 条节点构成', artifact: { version: 1, type: 'kpi', mode: 'snapshot', title: '6 条节点构成',
      asOf: '2026-11-28', items: [{ label: '总节点', value: 6, unit: '条' }] } }
  ] })
  expect(result.panels.map(panel => panel.artifact.type)).toEqual(['timeline', 'tasks', 'kpi'])
  expect(result.panels[0].artifact.items[0]).toMatchObject({ time: '2026-12-03', status: '已确认' })
  expect(result.panels[1].artifact).toMatchObject({ mode: 'local', items: [{ title: '读说明会材料', completed: false }] })
})

it('gives a repairable error for a missing panel instead of dereferencing it', () => {
  expect(() => validateWorkbench({requestId:'invalid-panel', title:'工作台', panels:[null]})).toThrow('每个面板需要有效的 title')
})

it('prioritizes a short event timeline and its follow-ups unless the request supplies a layout', () => {
  const panels = [
    { type:'markdown', title:'概述' },
    { type:'timeline', title:'关键节点', layout:'wide', artifact:{items:[{}]} },
    { type:'tasks', title:'待办', artifact:{items:[{}]} }
  ]
  const input={panels,originalRequest:'做一个事件追踪工作台，查看还要跟进什么。'}
  expect(eventTrackingWorkbenchPanels(input)).toEqual([
    {...panels[1],layout:'standard'}, {...panels[2],layout:'standard'}, panels[0]
  ])
  expect(eventTrackingWorkbenchPanels({...input,originalRequest:'事件追踪工作台，概述放在最前。'})).toBe(panels)
  expect(eventTrackingWorkbenchPanels({...input,tabs:[{name:'活动',panelIndexes:[0,1,2]}]})).toBe(panels)
})
