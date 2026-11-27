import { expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildResearchTaskPrompt } from '../packages/dsh-research-task-runtime/index.js'
import { registerWorkbenchExecutionPolicy } from '../packages/dsh-research-task-runtime/workbench-execution-policy.js'
import { validateWorkbench, workbenchPanelPrompt } from '../packages/dsh-research-task-runtime/workbench-plan.js'
import { registerWorkbench } from '../packages/dsh-research-task-runtime/workbench.js'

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

it('preserves a named horizontal bar during the market-to-chart correction', () => {
  const result = validateWorkbench({ requestId: 'horizontal-chart', title: '业务台账', panels: [
    { title: '进件量横向条形图', type: 'market', prompt: '比较各组进件量。' }
  ] })
  expect(result.panels[0]).toMatchObject({ type: 'chart', prompt: expect.stringContaining('chart.horizontal') })
})
