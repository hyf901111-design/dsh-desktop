import {acceptArtifactOutput} from '../packages/dsh-research-task-runtime/artifact-output.js'
import {readTemplateModel} from '../packages/dsh-research-task-runtime/component-template-registry.js'
import {readFileSync} from 'node:fs'
import {expect,it} from 'vitest'
import {panelComposition,composeOutput} from '../packages/dsh-research-task-runtime/workbench-composition.js'
import {compactHostDashboardHtml} from '../packages/dsh-research-task-runtime/html-artifact.js'
import {fundNavScope,fundNavPages} from '../packages/dsh-research-task-runtime/workbench-fund-nav.js'
import {singleBindingPlan,expandWorkbenchBindings} from '../packages/dsh-research-task-runtime/workbench-bindings.js'
import {captureWorkbenchObservedSources} from '../packages/dsh-research-task-runtime/workbench-observed-sources.js'

it('limits the shortcut to fully specified, completed daily fund comparisons',()=>{
 const now=new Date('2025-09-03T10:00:00Z')
 const text='做一页公募基金对比，000001.OF、110022.OF、161725.OF 在 2025 年 8 月这三只基金每天的单位净值，走势和明细联动，带上简称和公告日。缺报留空。'
 const result=fundNavScope(text,now)
 expect(result).toMatchObject({start:'20250801',end:'20250831',codes:['000001.OF','110022.OF','161725.OF']})
 expect(result.allowMissing).toBe(true)
 expect(fundNavScope(text.replace('缺报留空。',''),now).allowMissing).toBe(false)
 expect(fundNavScope('基金 110022 2025Q1 单位净值变化',now)).toBeUndefined()
 expect(fundNavScope(text,new Date('2025-08-31T15:59:59Z'))).toBeUndefined()
 expect(fundNavScope(text,new Date('2025-08-31T16:00:00Z'))).toEqual(result)
 expect(fundNavScope('基金 000001、110011 2025-01-12 到 2025-01-23 单位净值变化。',now)).toMatchObject({start:'20250112',end:'20250123'})
 for(const extra of ['追加累计净值','给我算收益率','加上分红','以沪指为基准','算最大回撤','排个名',
  '两条折线','另外每周五投资','叠在同一张图里','持续更新','用天天基金','用 Wind','跟踪下一季','也要2024年第四季度','只看周一','用 CSV 上传的数据','生成两个独立组件','配色用红色']){
  expect(fundNavScope(text+extra,now),extra).toBeUndefined()
 }
 for(const symbol of ['110022.OF','000001.SH','000001.SZ','000001.HK','上证指数','']){
  const other=text.replace('000001.OF',symbol)
  expect(fundNavScope(other,now),other).toBeUndefined()
 }
})

// Exercise only provider results captured from the current workbench turn.
// Omitted, repeated or interchanged real reads must never create a partial card.
it.runIf(process.env.EWORK_VERIFY_FUND_NAV)('binds each real valuation and its publication date to the requested fund',()=>{
 const {request,rows:events}=JSON.parse(readFileSync(process.env.EWORK_VERIFY_FUND_NAV,'utf8'))
 const schemas=events.filter(e=>e.type==='tool/call').map(e=>e.data)
 const messageId=events.find(e=>e.type==='user/message').data.id
 const observed=captureWorkbenchObservedSources({session:{events},messageId,schemas})
 const reader=observed[0].tool
 const scope=fundNavScope(request)
 const {view,suggestion}=fundNavPages(scope,observed,reader)
 const bound=expandWorkbenchBindings(singleBindingPlan(view,suggestion),request,observed,reader)
 const data=bound.panels[0].artifact
 const output=acceptArtifactOutput(JSON.stringify(data))
 const retained=readTemplateModel(JSON.parse(output))
 // Exercise the same composition pass as the real workbench. An explicit
 // “明细联动” used to replace the linked NAV table with an unrelated rank.
 const layout=panelComposition(bound.panels[0],request,bound.panels)
 expect(layout).toBeUndefined()
 const fallback={rows:['lead','rank: name bar value'],first:'original'}
 const before=composeOutput(output,fallback)
 expect(readTemplateModel(JSON.parse(before)).reading).toEqual(fallback)
 const preview=compactHostDashboardHtml(JSON.parse(before).html)
 expect(preview).not.toContain('data-composition-runtime')
 expect(preview).toContain('data-period-reader-style')
 expect(readTemplateModel({...JSON.parse(before),html:preview}).data).toEqual(data)
 for(const custom of [{...fallback,first:'composed'},{...fallback,metric:2},{...fallback,rows:['matrix']}]){
   const html=compactHostDashboardHtml(JSON.parse(composeOutput(output,custom)).html)
   expect(html).toContain('data-composition-runtime')
   expect(html).not.toContain('data-period-reader-style')
 }
 expect(retained.data.rows).toEqual(data.rows)
 const order=scope.codes
 expect(bound.panels).toHaveLength(1)
 expect(bound.panels[0].dataRequest).toBeUndefined()
 expect(bound.panels[0].dataRefresh).toBeUndefined()
 const received=observed.filter(o=>o.args.api_name==='fund_nav')
 const names=observed.filter(o=>o.args.api_name==='fund_basic')
 const day=s=>s&&s.slice(0,4)+'-'+s.slice(4,6)+'-'+s.slice(6)
 const expected=[...new Set(received.flatMap(o=>o.response.records.map(r=>r.nav_date)))].sort()
 expect(data.rows.map(r=>r[0])).toEqual(expected.map(day))
 for(const [i,code] of order.entries()){
  const name=names.find(o=>o.args.params.ts_code===code).response.records[0]?.name
  expect(data.columns[1+i]).toEqual(code+(name?' '+name:'')+'（元/份）')
  const prices=received.find(o=>o.args.params.ts_code===code).response.records
  if(!prices.length){
   expect(scope.allowMissing).toBe(true)
   expect(suggestion.gap).toContain(code)
   expect(data.note).toContain(suggestion.gap)
   expect(fundNavPages({...scope,allowMissing:false},observed,reader)).toBeUndefined()
  }else expect(name).toBeTruthy()
  for(const [j,date] of expected.entries()){
   const r=prices.find(p=>p.nav_date===date)
   expect(data.rows[j][1+i]).toEqual(r?.unit_nav??null)
   expect(data.rows[j][1+i+order.length]).toEqual(day(r?.ann_date)??null)
  }
 }
 const propose=inputs=>fundNavPages(scope,inputs,reader)
 expect(propose(observed.slice().reverse()).view).toEqual(view)
 for(const item of observed){
  const others=observed.filter(v=>v!==item)
  expect(propose(others).view).toBeUndefined()
  expect(propose(others).pending).toMatchObject([{api_name:item.args.api_name,params:item.args.params}])
  expect(propose([...others,others[0]])).toBeUndefined()
  const swap=others.find(v=>v.args.api_name===item.args.api_name&&v.response.records.length)
  if(swap){
   expect(propose([...others,{...item,response:swap.response}])).toBeUndefined()
  }
  if(!item.response.records.length){
   // An empty response must still have a complete pagination receipt.
   const {pagination,...response}=item.response
   expect(pagination.returned).toBe(0)
   expect(propose([...others,{...item,response}])).toBeUndefined()
   continue
  }
  const partial=structuredClone(item)
  partial.response.records.pop()
  expect(propose([...others,partial])).toBeUndefined()
 }
 expect(fundNavPages(scope,observed,undefined)).toBeUndefined()
})
