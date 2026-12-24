import { expect, it } from 'vitest'
import { classifyResearchCreationRequest as classify } from '../packages/dsh-research-task-runtime/component-delivery-intent.js'
import { classifyResearchCreationRequest as renderer } from '../scripts/lib/research-creation-progress.mjs'
import { workbenchBindings } from '../packages/dsh-research-task-runtime/workbench-bindings.js'

it.each(['做一块出行天气看板','请搭一块市场看板','弄块订阅看板','帮我建一块监控面板'])('recognizes a counter for boards without rewriting the request: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
})
it.each([
 '用世界银行公开数据做一页固定的历史研究工作台，比较历年增速，保留每年的原数。',
 '帮我搭一页能源看板，白天看分时。',
 '请给我做一页天气仪表盘',
 '按公开数据建一页跨境观察工作台，方便看汇率',
 '麻烦弄一页研究看板',
])('accepts direct single page board requests in both entry points: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toMatchObject({kind:'workbench',request:text})
})
it.each([
 '请解释“做一页研究看板”的意思','怎么做一页工作台？','用世界银行数据做一页工作台的截图',
 '帮我做一页PPT介绍研究看板','别做一页工作台','暂时不要用公开数据做一页研究工作台',
 '他说做一页研究看板','昨天做一页研究看板，今天修复现在的加载问题','查看已做完的工作台',
 '做一页使用说明介绍当前工作台','做一页文档讨论监控面板','我需要了解如何做一页研究工作台',
])('keeps plans, explanations and withdrawal out of single page creation: %s',text=>{
 for(const parse of [classify,renderer])expect(parse(text,'research')).toBeFalsy()
})

it('distinguishes a retained collection from reading an existing page',()=>{
 const raw='想在研究看板上读 Physica A（ISSN 0378-4371），按 Crossref 记录回顾 2023 年最后出版的 12 篇文章。标题直接去 DOI，作者和日期也要，保留为历史资料。'
 expect(classify(raw,'research')).toMatchObject({kind:'workbench',request:raw})
 expect(classify(raw,'creation')).toBeFalsy()
 expect(workbenchBindings(raw).map(v=>v.id)).toEqual(['journal-year'])
})
it.each([
 '暂时不要做一块看板','怎么做一块看板？','请解释“做一块监控面板”的意思','做一块看板截图',
 '查看我已经做好的那块看板','想在研究看板上读已有的文章，显示作者和日期，保留为历史资料',
 '我想在研究看板上读论文','我想在研究看板上浏览作者每天更新的新闻，如何显示标题？',
 '想在看板上读财经新闻，先不要每天更新，显示一下标题','我想在研究看板上读现有期刊，帮我看下昨天更新了吗'
])('does not reinterpret inspection, quotation or negation: %s',text=>expect(classify(text,'research')).toBeFalsy())
